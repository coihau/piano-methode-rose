import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { audioEngine } from '../../audio/AudioEngine.ts';
import { getLesson, hasNotes } from '../../data/index.ts';
import type { Lesson } from '../../data/types.ts';
import { buildTimeline, type HandId } from '../../engine/timeline.ts';
import { PlaySession, type SessionResult, type SessionView } from '../../play/session.ts';
import { SheetFeedback } from '../../render/feedback.ts';
import type { SheetLayout } from '../../render/sheet.ts';
import { getLastBpm, getLatencyOffsetMs, recordScore } from '../../storage/storage.ts';
import { LessonSwitcher } from '../components/LessonSwitcher.tsx';
import { SheetView } from '../components/SheetView.tsx';
import { useMidi, useSettings } from '../hooks.ts';
import { href, navigate } from '../router.ts';
import { NotFound } from './NotFound.tsx';
import { Results } from './Results.tsx';

const HAND_LABEL = { both: 'cả hai tay', rh: 'tay phải', lh: 'tay trái' } as const;
const DIFF_LABEL = { easy: 'dễ', medium: 'vừa', hard: 'khó' } as const;
const PAUSE_TEXT = {
  user: 'Đã tạm dừng.',
  hidden: 'Đã tạm dừng vì bạn chuyển sang tab hoặc cửa sổ khác.',
  'midi-lost': 'Đã tạm dừng vì mất kết nối với đàn. Cắm lại cáp rồi bấm Tiếp tục.',
} as const;

export function Play({ lessonId }: { lessonId: string }) {
  const lesson = getLesson(lessonId);
  if (!lesson || !hasNotes(lesson)) return <NotFound />;
  return <PlayRun key={lessonId} lesson={lesson} />;
}

function PlayRun({ lesson }: { lesson: Lesson }) {
  const { settings } = useSettings();
  const { status } = useMidi();
  const [run, setRun] = useState(0);
  const [view, setView] = useState<SessionView | null>(null);
  const [result, setResult] = useState<SessionResult | null>(null);
  const [needsGesture, setNeedsGesture] = useState(() => audioEngine.context?.state !== 'running');
  const [layoutReady, setLayoutReady] = useState(false);
  const session = useRef<PlaySession | null>(null);
  const feedback = useRef<SheetFeedback | null>(null);
  const layoutRef = useRef<SheetLayout | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const currentSystem = useRef(-1);
  const bpm = getLastBpm(lesson.id) ?? lesson.defaultBpm;
  const lhOctaves = settings.singleStaffLhOctaves;
  const hands = useMemo(
    () => new Set<HandId>(settings.hand === 'both' ? ['rh', 'lh'] : [settings.hand]),
    [settings.hand],
  );
  const timeline = useMemo(() => buildTimeline(lesson, { singleStaffLhOctaves: lhOctaves }), [lesson, lhOctaves]);

  const scrollToSystem = useCallback((system: number) => {
    const layout = layoutRef.current;
    const box = scroller.current;
    const sys = layout?.systems[system];
    if (layout && box && sys) box.scrollTo({ top: Math.max(0, sys.top * layout.scale - 8), behavior: 'smooth' });
  }, []);

  const onLayout = useCallback(
    (layout: SheetLayout) => {
      layoutRef.current = layout;
      feedback.current?.dispose();
      feedback.current = new SheetFeedback(layout, lesson, timeline, {
        hands,
        singleStaffLhOctaves: lhOctaves,
        strictWrong: settings.strictWrong,
      });
      setLayoutReady(true);
    },
    [lesson, timeline, hands, lhOctaves, settings.strictWrong],
  );

  // Mỗi lượt chơi là một PlaySession mới; thiết lập được chốt lúc bắt đầu.
  useEffect(() => {
    if (!layoutReady || needsGesture) return;
    currentSystem.current = -1;
    feedback.current?.clearAll();
    const s = new PlaySession(
      lesson,
      {
        bpm,
        hand: settings.hand,
        difficulty: settings.difficulty,
        strictWrong: settings.strictWrong,
        metronome: settings.metronome,
        singleStaffLhOctaves: lhOctaves,
        latencyOffsetMs: getLatencyOffsetMs(),
        autoHandAudible: true,
      },
      {
        onView: setView,
        onMatch: (change, matcher, strayBeat) => {
          const fb = feedback.current;
          if (!fb) return;
          // Bấm nhầm: chấm xanh thoáng qua ở cao độ đã bấm; nốt trong bài chưa đổi màu để còn bấm lại
          // (bật "bấm sai là tính sai luôn" thì nốt đỏ ngay).
          if (change.type === 'stray') fb.flashPress(matcher.getStrays()[change.id], strayBeat ?? 0);
          const key = change.type === 'note' ? change.key : matcher.getStrays()[change.id].pairedKey;
          if (key === undefined) return;
          const r = matcher.getResult(key)!;
          fb.showNote(timeline.expected[key], r, matcher.getStrays());
          if (r.status === 'hit') fb.glowHit(timeline.expected[key]);
        },
        onEnterMeasure: (playIndex) => feedback.current?.clearMeasure(timeline.played[playIndex].measure),
        onFrame: (beat) => {
          const sys = feedback.current?.setCursor(beat);
          if (sys != null && sys !== currentSystem.current) {
            currentSystem.current = sys;
            scrollToSystem(sys);
          }
        },
        onFinish: (res) => {
          feedback.current?.hideCursor();
          recordScore(lesson.id, settings.hand, res.summary.score);
          setResult(res);
        },
      },
      timeline,
    );
    session.current = s;
    // Chỉ lúc dev: cho script kiểm thử đầu cuối đọc được đồng hồ của lượt chơi.
    if (import.meta.env.DEV) (window as unknown as { __pmrSession?: PlaySession }).__pmrSession = s;
    void s.start();
    return () => {
      s.dispose();
      if (session.current === s) session.current = null;
    };
    // Chỉ chạy lại khi bắt đầu lượt mới; đổi thiết lập giữa chừng không ảnh hưởng lượt đang chơi.
  }, [layoutReady, needsGesture, run]);

  const restart = () => {
    audioEngine.ensure();
    setResult(null);
    setView(null);
    setRun((r) => r + 1);
  };

  const phase = view?.phase ?? 'loading';
  const midiOk = status.kind === 'connected' || settings.keyboardSim;

  return (
    <main className="play-page">
      <header className="play-head">
        <button type="button" className="btn ghost" onClick={() => navigate(href.setup(lesson.id))}>
          Thoát
        </button>
        <LessonSwitcher current={lesson} target="play" onOpen={() => session.current?.pause('user')} />
        <div className="play-title">
          <h1>{lesson.title}</h1>
          <p>
            {bpm} nốt đen mỗi phút, {HAND_LABEL[settings.hand]}, độ khó {DIFF_LABEL[settings.difficulty]}
            {settings.strictWrong && ', bấm sai là tính sai luôn'}
            {view &&
              phase !== 'loading' &&
              !result &&
              `. ${view.measure === 0 ? 'Ô lấy đà' : `Ô ${view.measure}`}${view.pass > 1 ? `, lượt ${view.pass}` : ''}`}
          </p>
        </div>
        <div className="play-controls">
          {(phase === 'playing' || phase === 'count-in') && (
            <button type="button" className="btn" onClick={() => session.current?.pause('user')}>
              Tạm dừng
            </button>
          )}
          {phase === 'paused' && (
            <button type="button" className="btn primary" onClick={() => session.current?.resume()}>
              Tiếp tục
            </button>
          )}
          {!result && (
            <button type="button" className="btn" onClick={restart}>
              Chơi lại
            </button>
          )}
        </div>
      </header>

      {!midiOk && !result && (
        <p className="play-warning">
          Chưa nối đàn. Bấm nút trạng thái đàn ở góc phải trên để kết nối, hoặc bật “Dùng bàn phím máy tính thay đàn”.
        </p>
      )}
      {phase === 'paused' && view?.pauseReason && <p className="play-warning">{PAUSE_TEXT[view.pauseReason]}</p>}

      {result && (
        <Results
          lesson={lesson}
          result={result}
          feedback={feedback.current}
          hand={settings.hand}
          onReplay={restart}
          onShowMeasure={(m) => {
            const geom = layoutRef.current?.measures.get(m);
            if (geom) scrollToSystem(geom.system);
          }}
        />
      )}

      <div className="sheet-area">
        <div className="sheet-scroller" ref={scroller}>
          <SheetView
            lesson={lesson}
            timeline={timeline}
            showFingering={settings.showFingering}
            grayHand={settings.hand === 'both' ? null : settings.hand === 'rh' ? 'lh' : 'rh'}
            onLayout={onLayout}
          />
        </div>
        {phase === 'count-in' && view?.countLabel != null && (
          <div className="count-in" aria-live="assertive">
            {view.countLabel}
          </div>
        )}
        {needsGesture && (
          <div className="gesture-overlay">
            <button
              type="button"
              className="btn primary big"
              onClick={() => {
                audioEngine.ensure();
                setNeedsGesture(false);
              }}
            >
              Bắt đầu
            </button>
          </div>
        )}
      </div>
    </main>
  );
}
