import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { audioEngine } from '../../audio/AudioEngine.ts';
import { getLesson, hasNotes } from '../../data/index.ts';
import type { Lesson } from '../../data/types.ts';
import { upcomingNotes } from '../../engine/hints.ts';
import type { NoteResult, StrayPress } from '../../engine/matcher.ts';
import { buildTimeline, type ExpectedNote, type HandId } from '../../engine/timeline.ts';
import { PlaySession, type SessionResult, type SessionView } from '../../play/session.ts';
import { applyTempoRamp, initialBpm, type RampOutcome } from '../../play/tempo.ts';
import { WaitSession, type WaitResult, type WaitView } from '../../play/waitSession.ts';
import { SheetFeedback } from '../../render/feedback.ts';
import type { SheetLayout } from '../../render/sheet.ts';
import { getLatencyOffsetMs, recordScore } from '../../storage/storage.ts';
import { HintKeyboard, hintMap, hintSignature } from '../components/HintKeyboard.tsx';
import { LessonSwitcher } from '../components/LessonSwitcher.tsx';
import type { KeyHint } from '../components/PianoKeyboard.tsx';
import { SheetView } from '../components/SheetView.tsx';
import { useMidi, useSettings } from '../hooks.ts';
import { href, navigate } from '../router.ts';
import { NotFound } from './NotFound.tsx';
import { Results } from './Results.tsx';
import { WaitResults } from './WaitResults.tsx';

const HAND_LABEL = { both: 'cả hai tay', rh: 'tay phải', lh: 'tay trái' } as const;
const DIFF_LABEL = { easy: 'dễ', medium: 'vừa', hard: 'khó' } as const;
const PAUSE_TEXT = {
  user: 'Đã tạm dừng.',
  hidden: 'Đã tạm dừng vì bạn chuyển sang tab hoặc cửa sổ khác.',
  'midi-lost': 'Đã tạm dừng vì mất kết nối với đàn. Cắm lại cáp rồi bấm Tiếp tục.',
} as const;
const NO_HINTS: ReadonlyMap<number, KeyHint> = new Map();

export function Play({ lessonId }: { lessonId: string }) {
  const lesson = getLesson(lessonId);
  if (!lesson || !hasNotes(lesson)) return <NotFound />;
  return <PlayRun key={lessonId} lesson={lesson} />;
}

function PlayRun({ lesson }: { lesson: Lesson }) {
  const { settings, update } = useSettings();
  const { status } = useMidi();
  const [run, setRun] = useState(0);
  const [view, setView] = useState<SessionView | null>(null);
  const [result, setResult] = useState<SessionResult | null>(null);
  const [ramp, setRamp] = useState<RampOutcome | null>(null);
  const [waitView, setWaitView] = useState<WaitView | null>(null);
  const [waitResult, setWaitResult] = useState<WaitResult | null>(null);
  const [hints, setHints] = useState<ReadonlyMap<number, KeyHint>>(NO_HINTS);
  const [needsGesture, setNeedsGesture] = useState(() => audioEngine.context?.state !== 'running');
  const [layoutReady, setLayoutReady] = useState(false);
  const session = useRef<PlaySession | null>(null);
  const feedback = useRef<SheetFeedback | null>(null);
  const layoutRef = useRef<SheetLayout | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const currentSystem = useRef(-1);
  const hintSig = useRef('');
  // Tempo chốt lúc bắt đầu mỗi lượt (tempo tăng dần có thể đổi tempo cho lượt sau).
  const [bpm, setBpm] = useState(() => initialBpm(lesson, settings.tempoRamp));
  const waitMode = settings.mode === 'wait';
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

  const moveCursor = useCallback(
    (beat: number) => {
      const sys = feedback.current?.setCursor(beat);
      if (sys != null && sys !== currentSystem.current) {
        currentSystem.current = sys;
        scrollToSystem(sys);
      }
    },
    [scrollToSystem],
  );

  const showHints = useCallback((notes: readonly ExpectedNote[]) => {
    const sig = hintSignature(notes);
    if (sig === hintSig.current) return;
    hintSig.current = sig;
    setHints(notes.length ? hintMap(notes) : NO_HINTS);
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

  // Mỗi lượt chơi là một phiên mới; thiết lập được chốt lúc bắt đầu.
  useEffect(() => {
    if (!layoutReady || needsGesture) return;
    currentSystem.current = -1;
    feedback.current?.clearAll();
    hintSig.current = '';
    setHints(NO_HINTS);

    if (waitMode) {
      const strays: StrayPress[] = [];
      const lastWrong = new Map<number, number>();
      const w = new WaitSession(
        timeline,
        { bpm, hand: settings.hand, autoHandAudible: true },
        {
          onView: setWaitView,
          onStep: (_, pending) => showHints(pending),
          onHit: (e, wrongBefore) => {
            const fb = feedback.current;
            if (!fb) return;
            // "Bấm sai là tính sai luôn": nốt đã bấm sai thì bấm lại đúng vẫn đỏ.
            const failed = settings.strictWrong && wrongBefore > 0;
            const r: NoteResult = failed
              ? { key: e.key, status: 'wrong', wrongPressId: lastWrong.get(e.key) }
              : { key: e.key, status: 'hit', timing: 'on-time' };
            fb.showNote(e, r, strays);
            if (!failed) fb.glowHit(e);
          },
          onWrong: (stray, beat, paired) => {
            strays.push(stray);
            lastWrong.set(paired.key, stray.id);
            const fb = feedback.current;
            if (!fb) return;
            fb.flashPress(stray, beat);
            if (settings.strictWrong) fb.showNote(paired, { key: paired.key, status: 'pending', wrongPressId: stray.id }, strays);
          },
          onEnterMeasure: (playIndex) => feedback.current?.clearMeasure(timeline.played[playIndex].measure),
          onCursor: moveCursor,
          onFinish: (res) => {
            feedback.current?.hideCursor();
            setWaitResult(res);
          },
        },
      );
      // Chỉ lúc dev: cho script kiểm thử đầu cuối đọc được trạng thái chờ.
      if (import.meta.env.DEV) (window as unknown as { __pmrWait?: WaitSession }).__pmrWait = w;
      void w.start();
      return () => w.dispose();
    }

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
          moveCursor(beat);
          showHints(upcomingNotes(timeline.expected, hands, beat));
        },
        onFinish: (res) => {
          feedback.current?.hideCursor();
          showHints([]);
          recordScore(lesson.id, settings.hand, res.summary.score);
          setRamp(settings.tempoRamp ? applyTempoRamp(lesson, bpm, res.summary.score) : null);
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
    setRamp(null);
    setView(null);
    setWaitResult(null);
    setWaitView(null);
    setBpm(initialBpm(lesson, settings.tempoRamp));
    setRun((r) => r + 1);
  };

  const phase = view?.phase ?? 'loading';
  const finished = waitMode ? !!waitResult : !!result;
  const midiOk = status.kind === 'connected' || settings.keyboardSim;
  const where = waitMode ? waitView : view && phase !== 'loading' ? view : null;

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
            {waitMode
              ? `Chờ đúng nốt, ${HAND_LABEL[settings.hand]}`
              : `${bpm} nốt đen mỗi phút, ${HAND_LABEL[settings.hand]}, độ khó ${DIFF_LABEL[settings.difficulty]}`}
            {settings.strictWrong && ', bấm sai là tính sai luôn'}
            {where &&
              !finished &&
              `. ${where.measure === 0 ? 'Ô lấy đà' : `Ô ${where.measure}`}${where.pass > 1 ? `, lượt ${where.pass}` : ''}`}
            {waitMode && waitView && !finished && waitView.wrong > 0 && `. Đã bấm sai ${waitView.wrong} lần`}
          </p>
        </div>
        <div className="play-controls">
          {!waitMode && (phase === 'playing' || phase === 'count-in') && (
            <button type="button" className="btn" onClick={() => session.current?.pause('user')}>
              Tạm dừng
            </button>
          )}
          {!waitMode && phase === 'paused' && (
            <button type="button" className="btn primary" onClick={() => session.current?.resume()}>
              Tiếp tục
            </button>
          )}
          {!finished && (
            <button type="button" className="btn" onClick={restart}>
              Chơi lại
            </button>
          )}
        </div>
      </header>

      {!midiOk && !finished && (
        <p className="play-warning">
          Chưa nối đàn. Bấm nút trạng thái đàn ở góc phải trên để kết nối, hoặc bật “Dùng bàn phím máy tính thay đàn”.
        </p>
      )}
      {!waitMode && phase === 'paused' && view?.pauseReason && (
        <p className="play-warning">{PAUSE_TEXT[view.pauseReason]}</p>
      )}

      {result && (
        <Results
          lesson={lesson}
          result={result}
          feedback={feedback.current}
          hand={settings.hand}
          ramp={ramp}
          onReplay={restart}
          onShowMeasure={(m) => {
            const geom = layoutRef.current?.measures.get(m);
            if (geom) scrollToSystem(geom.system);
          }}
        />
      )}
      {waitResult && (
        <WaitResults
          lesson={lesson}
          result={waitResult}
          onReplay={restart}
          onTempoMode={() => {
            update({ mode: 'tempo' });
            restart();
          }}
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
        {!waitMode && phase === 'count-in' && view?.countLabel != null && (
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

      {settings.keyboardHint && !finished && <HintKeyboard hints={hints} expected={timeline.expected} />}
    </main>
  );
}
