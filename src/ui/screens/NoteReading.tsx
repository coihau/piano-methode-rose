import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  judgeReading,
  pickQuestion,
  READING_HINT_AFTER,
  READING_ROUND,
  summarizeReading,
  type ReadingAnswer,
  type ReadingClefOption,
  type ReadingOptions,
  type ReadingQuestion,
  type ReadingSummary,
} from '../../engine/reading.ts';
import type { NoteEvent } from '../../midi/parse.ts';
import { solfegeName } from '../../music/notes.ts';
import { drawReadingNote } from '../../render/readingStaff.ts';
import { getReadingBest, getReadingOptions, recordReadingBest, setReadingOptions } from '../../storage/storage.ts';
import { PianoKeyboard } from '../components/PianoKeyboard.tsx';
import { Segmented } from '../components/Segmented.tsx';
import { useHeldNotes, useInputEvents } from '../hooks.ts';

const CLEFS: { value: ReadingClefOption; label: string }[] = [
  { value: 'treble', label: 'Khóa Sol' },
  { value: 'bass', label: 'Khóa Fa' },
  { value: 'both', label: 'Cả hai' },
];
/** Bấm đúng thì giữ màu xanh chừng này (ms) rồi sang nốt sau. */
const NEXT_DELAY_MS = 700;
const BAD_FLASH_MS = 450;

const seconds = (ms: number) => `${(ms / 1000).toFixed(1).replace('.', ',')} giây`;

type Status = 'idle' | 'ok' | 'bad';
type Done = { summary: ReadingSummary; newBest: boolean };

/** Trò chơi luyện đọc nốt: nhìn nốt trên khuông, bấm đúng phím đó (đúng cả quãng tám). */
export default function NoteReading() {
  const [opts, setOpts] = useState<ReadingOptions>(getReadingOptions);
  const [q, setQ] = useState<ReadingQuestion>(() => pickQuestion(opts, null));
  const [answers, setAnswers] = useState<ReadingAnswer[]>([]);
  const [wrongTries, setWrongTries] = useState(0);
  const [status, setStatus] = useState<Status>('idle');
  const [message, setMessage] = useState<string | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const { held } = useHeldNotes();
  const staff = useRef<HTMLDivElement>(null);
  const noteGroup = useRef<SVGGElement | null>(null);
  // Trạng thái đọc trong lúc nhận phím (không chờ React vẽ lại).
  const game = useRef({ q, answers: [] as ReadingAnswer[], wrong: 0, shownAt: 0, locked: false });
  const timers = useRef<number[]>([]);

  const clearTimers = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  };
  useEffect(() => clearTimers, []);

  useLayoutEffect(() => {
    if (!staff.current || done) return;
    noteGroup.current = drawReadingNote(staff.current, q);
    game.current.shownAt = performance.now();
  }, [q, done]);

  useEffect(() => {
    noteGroup.current?.classList.toggle('ok', status === 'ok');
    noteGroup.current?.classList.toggle('bad', status === 'bad');
  }, [status, q]);

  const ask = (next: ReadingQuestion) => {
    Object.assign(game.current, { q: next, wrong: 0, locked: false });
    setQ(next);
    setWrongTries(0);
    setStatus('idle');
    setMessage(null);
  };

  const restart = (o: ReadingOptions) => {
    clearTimers();
    game.current.answers = [];
    setAnswers([]);
    setDone(null);
    ask(pickQuestion(o, null));
  };

  const changeOpts = (patch: Partial<ReadingOptions>) => {
    const o = { ...opts, ...patch };
    setOpts(o);
    setReadingOptions(o);
    restart(o);
  };

  const onEvent = useCallback(
    (ev: NoteEvent) => {
      const g = game.current;
      if (ev.type !== 'on' || g.locked || done) return;
      const verdict = judgeReading(g.q.midi, ev.midi);
      if (verdict === 'right') {
        g.locked = true;
        g.answers = [...g.answers, { ...g.q, wrongTries: g.wrong, ms: Math.max(0, ev.time - g.shownAt) }];
        setAnswers(g.answers);
        setStatus('ok');
        setMessage(`Đúng, đây là ${solfegeName(g.q.midi)}.`);
        timers.current.push(
          window.setTimeout(() => {
            if (g.answers.length < READING_ROUND) {
              ask(pickQuestion(opts, g.q));
              return;
            }
            const summary = summarizeReading(g.answers);
            const newBest = recordReadingBest(opts, { firstTry: summary.firstTry, avgMs: summary.avgMs });
            setDone({ summary, newBest });
          }, NEXT_DELAY_MS),
        );
        return;
      }
      g.wrong++;
      setWrongTries(g.wrong);
      setStatus('bad');
      setMessage(
        verdict === 'octave'
          ? `Đúng tên nốt nhưng sai quãng tám: bạn bấm ${solfegeName(ev.midi)}.`
          : `Chưa đúng: bạn bấm ${solfegeName(ev.midi)}.`,
      );
      timers.current.push(window.setTimeout(() => setStatus((s) => (s === 'bad' ? 'idle' : s)), BAD_FLASH_MS));
    },
    [opts, done],
  );
  useInputEvents(onEvent);

  const firstTry = answers.filter((a) => a.wrongTries === 0).length;
  const avgMs = answers.length ? answers.reduce((s, a) => s + a.ms, 0) / answers.length : 0;
  const best = getReadingBest(opts);
  const hint = !done && status !== 'ok' && wrongTries >= READING_HINT_AFTER;

  return (
    <main className="page reading-page">
      <h1 className="page-title">Luyện đọc nốt</h1>
      <p className="reading-lede">
        Nhìn nốt trên khuông rồi bấm đúng phím đó trên đàn, đúng cả quãng tám. Mỗi lượt {READING_ROUND} nốt.
      </p>

      <div className="reading-options">
        <Segmented label="Khóa nhạc" value={opts.clef} options={CLEFS} onChange={(v) => changeOpts({ clef: v })} />
        <label className="switch">
          <input type="checkbox" checked={opts.sharps} onChange={(e) => changeOpts({ sharps: e.target.checked })} />
          <span>Thêm Fa thăng</span>
        </label>
        <button type="button" className="btn" onClick={() => restart(opts)}>
          Lượt mới
        </button>
      </div>

      <div className="reading-main">
        <section className={`reading-card${done ? ' finished' : ''}`} aria-label="Nốt cần bấm">
          <div ref={staff} className="sheet reading-staff" hidden={!!done} />
          {done ? (
            <div className="reading-done">
              <p className="reading-done-score">
                {done.summary.firstTry}/{done.summary.total}
                <small>nốt đúng ngay lần đầu</small>
              </p>
              <p>
                Trung bình {seconds(done.summary.avgMs)} mỗi nốt.{done.newBest && ' Kỷ lục mới của bạn!'}
              </p>
              {done.summary.missed.length > 0 && (
                <p className="reading-missed">
                  Nốt hay sai:{' '}
                  {done.summary.missed
                    .slice(0, 5)
                    .map((m) => `${solfegeName(m.midi)} (${m.count} lần)`)
                    .join(', ')}
                  .
                </p>
              )}
              <button type="button" className="btn primary" onClick={() => restart(opts)}>
                Chơi lượt mới
              </button>
            </div>
          ) : (
            <p className={`reading-message${status === 'bad' ? ' bad' : status === 'ok' ? ' ok' : ''}`} aria-live="polite">
              {message ?? 'Bấm phím của nốt này.'}
              {hint && ` Gợi ý: đây là nốt ${solfegeName(q.midi)}, phím được tô trên bàn phím ảo.`}
            </p>
          )}
        </section>

        <dl className="reading-stats">
          <div>
            <dt>Câu</dt>
            <dd>
              {Math.min(answers.length + (done ? 0 : 1), READING_ROUND)}/{READING_ROUND}
            </dd>
          </div>
          <div>
            <dt>Đúng ngay lần đầu</dt>
            <dd>{firstTry}</dd>
          </div>
          <div>
            <dt>Trung bình mỗi nốt</dt>
            <dd>{answers.length ? seconds(avgMs) : '–'}</dd>
          </div>
          <div>
            <dt>Kỷ lục của bạn</dt>
            <dd>{best ? `${best.firstTry}/${READING_ROUND}, ${seconds(best.avgMs)}` : '–'}</dd>
          </div>
        </dl>
      </div>

      <PianoKeyboard from={36} to={84} held={held} marked={hint ? q.midi : undefined} playable className="hinting" />
      <p className="piano-hint">Chưa có đàn? Bấm chuột hoặc chạm vào bàn phím ảo, hoặc bật “Dùng bàn phím máy tính thay đàn”.</p>
    </main>
  );
}
