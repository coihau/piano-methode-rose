import { useState } from 'react';
import { getLesson, hasNotes, writtenMeasureCount } from '../../data/index.ts';
import type { Difficulty, Hand, PlayMode } from '../../data/types.ts';
import { BPM_MAX, BPM_MIN, rampStartBpm, TIMING_WINDOW_MS } from '../../engine/config.ts';
import { clampRange, defaultLoopRange, type LoopRange } from '../../engine/loop.ts';
import { playedMeasureCount, pulseOf, PULSE_NAME } from '../../engine/timeline.ts';
import { audioEngine } from '../../audio/AudioEngine.ts';
import { initialBpm } from '../../play/tempo.ts';
import { keyName } from '../../music/notes.ts';
import { getBestScore, getLoopRange, setLastBpm, setLoopRange } from '../../storage/storage.ts';
import { LessonSwitcher } from '../components/LessonSwitcher.tsx';
import { LoopRangeField } from '../components/LoopRangeField.tsx';
import { MidiOutField } from '../components/MidiOutField.tsx';
import { START_CHOICES } from '../components/PlaySettings.tsx';
import { Segmented } from '../components/Segmented.tsx';
import { SheetWidthField } from '../components/SheetWidthField.tsx';
import { SheetZoomField } from '../components/SheetZoomField.tsx';
import { useSettings } from '../hooks.ts';
import { href, navigate } from '../router.ts';
import { NotFound } from './NotFound.tsx';

const HANDS: { value: Hand; label: string }[] = [
  { value: 'both', label: 'Cả hai tay' },
  { value: 'rh', label: 'Tay phải' },
  { value: 'lh', label: 'Tay trái' },
];

const MODES: { value: PlayMode; label: string; hint: string }[] = [
  {
    value: 'tempo',
    label: 'Theo tempo',
    hint: 'Sheet chạy đều theo tempo, đánh sai hay lỡ vẫn chạy tiếp. Có chấm điểm.',
  },
  {
    value: 'wait',
    label: 'Chờ đúng nốt',
    hint: 'Con trỏ dừng ở mỗi nốt cho tới khi bạn bấm đúng. Chỉ đếm số lần bấm sai.',
  },
  {
    value: 'loop',
    label: 'Lặp đoạn',
    hint: 'Chọn vài ô để tập đi tập lại, chấm như theo tempo. Có điểm từng vòng, không lưu điểm cao.',
  },
  {
    value: 'listen',
    label: 'Nghe mẫu',
    hint: 'App đánh bài ở tempo đã chọn, nốt sáng theo con trỏ. Không chấm điểm.',
  },
];

const DIFFICULTIES: { value: Difficulty; label: string }[] = [
  { value: 'easy', label: 'Dễ' },
  { value: 'medium', label: 'Vừa' },
  { value: 'hard', label: 'Khó' },
];


function clampBpm(n: number): number {
  return Math.min(BPM_MAX, Math.max(BPM_MIN, Math.round(n)));
}

export function LessonSetup({ lessonId }: { lessonId: string }) {
  const lesson = getLesson(lessonId);
  const { settings, update } = useSettings();
  const [bpm, setBpm] = useState(() => (lesson ? initialBpm(lesson, settings.tempoRamp) : 72));
  const [loopRange, setLoopRangeState] = useState<LoopRange>(() =>
    lesson ? clampRange(lesson, getLoopRange(lesson.id) ?? defaultLoopRange(lesson)) : { from: 1, to: 1 },
  );

  if (!lesson) return <NotFound />;

  const changeBpm = (n: number) => {
    const v = clampBpm(n);
    setBpm(v);
    setLastBpm(lesson.id, v);
  };
  const ready = hasNotes(lesson);
  const mode = MODES.find((m) => m.value === settings.mode) ?? MODES[0];
  // Chờ đúng nốt không có đồng hồ: không chấm nhịp, không metronome. Nghe mẫu không nhận phím.
  // Tempo tăng dần chỉ ở chế độ theo tempo.
  const waitMode = settings.mode === 'wait';
  const listenMode = settings.mode === 'listen';
  const scored = settings.mode === 'tempo' || settings.mode === 'loop';
  const changeLoopRange = (r: LoopRange) => {
    setLoopRangeState(r);
    setLoopRange(lesson.id, r);
  };
  const written = writtenMeasureCount(lesson);
  const played = playedMeasureCount(lesson);
  const pulseName = PULSE_NAME[pulseOf(lesson)];
  const kindName =
    lesson.kind === 'duet'
      ? 'Bài 2 người đàn'
      : lesson.kind === 'scale'
        ? 'Âm giai'
        : lesson.kind === 'piece'
          ? 'Bài trình diễn'
          : lesson.kind === 'exercise'
            ? 'Bài tập'
            : null;
  const duetLabel = lesson.duet?.label ?? 'Thầy';
  const studentLabel = lesson.duet?.studentLabel ?? 'Trò';

  return (
    <main className="page setup-page">
      <div className="setup-grid">
        <section className="lesson-card" aria-labelledby="lesson-title">
          <div className="setup-nav">
            <a className="back" href={href.level(lesson.level)}>
              Trình độ {lesson.level}
            </a>
            <LessonSwitcher current={lesson} target="setup" />
          </div>
          {lesson.section && <p className="lesson-section">{lesson.section}</p>}
          <p className="lesson-source">
            Trang {lesson.page}
            {lesson.pageEnd && lesson.pageEnd !== lesson.page ? `–${lesson.pageEnd}` : ''}, bài {lesson.number}
            {lesson.label ? ` (${lesson.label})` : ''}
          </p>
          <h1 id="lesson-title" className="page-title">
            {lesson.title}
          </h1>
          {lesson.subtitle && <p className="lesson-subtitle">{lesson.subtitle}</p>}
          {lesson.expression && <p className="expression">{lesson.expression}</p>}
          {lesson.duet && (
            <p className="lesson-duet">
              Bài 2 người đàn: app đánh phần {duetLabel} (đệm), bạn đánh phần {studentLabel}.
            </p>
          )}

          <dl className="facts">
            <div>
              <dt>Nhịp</dt>
              <dd>{lesson.time}</dd>
            </div>
            <div>
              <dt>Giọng</dt>
              <dd>{keyName(lesson.key)}</dd>
            </div>
            <div>
              <dt>Khuông</dt>
              <dd>{lesson.staves === 'single' ? 'Khuông đơn, hai tay đọc chung' : 'Khuông đôi'}</dd>
            </div>
            {kindName && (
              <div>
                <dt>Loại</dt>
                <dd>{kindName}</dd>
              </div>
            )}
            <div>
              <dt>Số ô</dt>
              <dd>
                {written} ô{lesson.pickupBeats ? ` và ô lấy đà ${lesson.pickupBeats} phách` : ''}
                {played !== written && `, chơi ${played} ô kể cả phần lặp`}
              </dd>
            </div>
            {lesson.hardSections && (
              <div>
                <dt>Đoạn khó</dt>
                <dd>{lesson.hardSections.map(([a, b]) => `ô ${a}–${b}`).join(', ')}</dd>
              </div>
            )}
          </dl>

          <table className="best-table">
            <caption>Điểm cao nhất</caption>
            <tbody>
              {HANDS.map((h) => (
                <tr key={h.value}>
                  <th scope="row">{h.label}</th>
                  <td>{getBestScore(lesson.id, h.value) ?? '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {lesson.tip && <p className="lesson-tip">{lesson.tip}</p>}
        </section>

        <section className="setup-form" aria-label="Thiết lập">
          <div className="field tempo-field">
            <label htmlFor="bpm-range" className="legend">
              Tempo
            </label>
            <div className="tempo-row">
              <button type="button" className="btn step" onClick={() => changeBpm(bpm - 4)} aria-label="Chậm hơn">
                −
              </button>
              <output className="tempo-value" htmlFor="bpm-range">
                {bpm}
                <small>{pulseName} mỗi phút</small>
              </output>
              <button type="button" className="btn step" onClick={() => changeBpm(bpm + 4)} aria-label="Nhanh hơn">
                +
              </button>
              {settings.mode === 'tempo' && (
                <label className="switch ramp-switch">
                  <input
                    type="checkbox"
                    checked={settings.tempoRamp}
                    onChange={(e) => {
                      update({ tempoRamp: e.target.checked });
                      // Bật khi đang ở tempo gợi ý thì lùi về 60% để có chỗ tăng dần.
                      if (e.target.checked && bpm >= lesson.defaultBpm) changeBpm(rampStartBpm(lesson.defaultBpm));
                    }}
                  />
                  <span>Tempo tăng dần</span>
                  <small>
                    {!settings.tempoRamp
                      ? 'Bắt đầu chậm, đạt từ 90 điểm thì tự tăng tempo.'
                      : bpm < lesson.defaultBpm
                        ? `Đạt từ 90 điểm thì tăng 5%, tới ${lesson.defaultBpm}.`
                        : 'Đã tới tempo gợi ý của bài. '}
                    {settings.tempoRamp && bpm >= lesson.defaultBpm && (
                      <button type="button" className="link" onClick={() => changeBpm(rampStartBpm(lesson.defaultBpm))}>
                        Tập lại từ {rampStartBpm(lesson.defaultBpm)}
                      </button>
                    )}
                  </small>
                </label>
              )}
            </div>
            <input
              id="bpm-range"
              type="range"
              min={BPM_MIN}
              max={BPM_MAX}
              value={bpm}
              onChange={(e) => changeBpm(Number(e.target.value))}
            />
            {bpm !== lesson.defaultBpm && (
              <button type="button" className="link" onClick={() => changeBpm(lesson.defaultBpm)}>
                Về tempo gợi ý của bài ({lesson.defaultBpm})
              </button>
            )}
          </div>

          <Segmented
            label="Chế độ"
            value={settings.mode}
            options={MODES}
            onChange={(v) => update({ mode: v })}
            hint={mode.hint}
          />

          {settings.mode === 'loop' && (
            <LoopRangeField
              lesson={lesson}
              range={loopRange}
              onChange={changeLoopRange}
              countIn={settings.loopCountIn}
              onCountIn={(on) => update({ loopCountIn: on })}
            />
          )}

          <div className="form-pair">
            <Segmented
              label="Tay"
              value={settings.hand}
              options={HANDS}
              onChange={(v) => update({ hand: v })}
              hint={
                settings.hand === 'both'
                  ? undefined
                  : listenMode
                    ? 'App chỉ đánh tay này; tay còn lại tô xám.'
                    : 'Tay còn lại tô xám, không chấm; app đánh thay.'
              }
            />
            {scored && (
              <Segmented
                label="Độ khó chấm"
                value={settings.difficulty}
                options={DIFFICULTIES}
                onChange={(v) => update({ difficulty: v })}
                hint={`Lệch tối đa ±${TIMING_WINDOW_MS[settings.difficulty]} ms vẫn là đúng nhịp.`}
              />
            )}
          </div>

          {scored && (
            <Segmented
              label="Bắt đầu đếm vào (4-3-2-1)"
              value={settings.startOnKey ? 'key' : 'now'}
              options={START_CHOICES}
              onChange={(v) => update({ startOnKey: v === 'key' })}
              hint="Khi bấm phím đàn: đặt tay xong bấm một phím bất kỳ để bắt đầu đếm; phím đó không tính."
            />
          )}

          {lesson.staves === 'single' && (
            <Segmented
              label="Khuông đơn: tay trái đánh thấp hơn tay phải"
              value={String(settings.singleStaffLhOctaves) as '1' | '2'}
              options={[
                { value: '1', label: 'Một quãng tám' },
                { value: '2', label: 'Hai quãng tám' },
              ]}
              onChange={(v) => update({ singleStaffLhOctaves: v === '2' ? 2 : 1 })}
            />
          )}

          {listenMode && <MidiOutField />}

          <div className="field switches">
            {settings.hand !== 'both' && !listenMode && (
              <label className="switch">
                <input
                  type="checkbox"
                  checked={settings.autoHandAudible}
                  onChange={(e) => update({ autoHandAudible: e.target.checked })}
                />
                <span>Phát tiếng tay app đánh thay</span>
                <small>{settings.autoHandAudible ? 'Nghe tay kia để giữ nhịp.' : 'Tắt: chỉ nghe tiếng đàn của bạn.'}</small>
              </label>
            )}
            {!waitMode && (
              <label className="switch">
                <input
                  type="checkbox"
                  checked={settings.metronome}
                  onChange={(e) => update({ metronome: e.target.checked })}
                />
                <span>Metronome</span>
              </label>
            )}
            <label className="switch">
              <input
                type="checkbox"
                checked={settings.showFingering}
                onChange={(e) => update({ showFingering: e.target.checked })}
              />
              <span>Hiện số ngón</span>
            </label>
            <SheetZoomField value={settings.sheetZoom} onChange={(sheetZoom) => update({ sheetZoom })} />
            <SheetWidthField value={settings.sheetWidth} onChange={(sheetWidth) => update({ sheetWidth })} />
            <label className="switch">
              <input
                type="checkbox"
                checked={settings.keyboardHint}
                onChange={(e) => update({ keyboardHint: e.target.checked })}
              />
              <span>Bàn phím gợi ý</span>
              <small>{listenMode ? 'Phím app đang đánh sáng lên.' : 'Phím sắp bấm sáng lên, kèm số ngón.'}</small>
            </label>
            {!listenMode && (
              <label className="switch">
                <input
                  type="checkbox"
                  checked={settings.strictWrong}
                  onChange={(e) => update({ strictWrong: e.target.checked })}
                />
                <span>Bấm sai là tính sai luôn</span>
                <small>
                  {settings.strictWrong ? 'Bấm nhầm là nốt đỏ, bấm lại không tính.' : 'Tắt: bấm nhầm vẫn bấm lại được.'}
                </small>
              </label>
            )}
            {!listenMode && (
              <label className="switch">
                <input type="checkbox" checked={settings.debug} onChange={(e) => update({ debug: e.target.checked })} />
                <span>Chế độ gỡ lỗi</span>
                <small>
                  {settings.debug
                    ? 'Hiện nhật ký dưới sheet: mỗi phím bấm được tính đúng hay sai và vì sao.'
                    : 'Tắt: không hiện nhật ký chấm nốt.'}
                </small>
              </label>
            )}
          </div>

          <div className="start-row">
            <button
              type="button"
              className="btn primary big"
              disabled={!ready}
              onClick={() => {
                // Mở âm thanh ngay trong thao tác bấm (chính sách tự phát âm thanh của Chrome).
                audioEngine.ensure();
                void audioEngine.loadPiano().catch(() => undefined);
                navigate(href.play(lesson.id));
              }}
            >
              {listenMode ? 'Nghe' : 'Bắt đầu'}
            </button>
            {!ready && <p className="hint">Bài này đang được chép nốt từ sách, chưa chơi được.</p>}
          </div>
        </section>
      </div>
    </main>
  );
}
