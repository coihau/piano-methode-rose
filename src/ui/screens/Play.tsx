import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { audioEngine } from '../../audio/AudioEngine.ts';
import { getLesson, hasNotes, nextLesson, prevLesson } from '../../data/index.ts';
import type { Hand, Lesson } from '../../data/types.ts';
import { upcomingNotes } from '../../engine/hints.ts';
import { buildLoopTimeline, clampRange, defaultLoopRange, loopMeter, type LoopRange } from '../../engine/loop.ts';
import type { NoteResult, StrayPress } from '../../engine/matcher.ts';
import { buildTimeline, PULSE_NAME, type ExpectedNote, type HandId } from '../../engine/timeline.ts';
import { isTyping } from '../../midi/keyboardSim.ts';
import { inputHub } from '../../midi/inputHub.ts';
import { pickOutputId } from '../../midi/midiOut.ts';
import { debugLog } from '../../play/debugLog.ts';
import { ListenSession, type ListenView } from '../../play/listenSession.ts';
import { PlaySession, type RoundScore, type SessionResult, type SessionView } from '../../play/session.ts';
import { applyTempoRamp, initialBpm, type RampOutcome } from '../../play/tempo.ts';
import { WaitSession, type WaitResult, type WaitView } from '../../play/waitSession.ts';
import { SheetFeedback } from '../../render/feedback.ts';
import type { SheetLayout } from '../../render/sheet.ts';
import { centeredScrollLeft, systemScrollTop } from '../../render/sheetScroll.ts';
import { getLatencyOffsetMs, getLoopRange, recordScore, setLastBpm, setLoopRange } from '../../storage/storage.ts';
import { DebugPanel } from '../components/DebugPanel.tsx';
import { HintKeyboard, hintMap, hintSignature } from '../components/HintKeyboard.tsx';
import { LessonSwitcher } from '../components/LessonSwitcher.tsx';
import { LoopRounds } from '../components/LoopRounds.tsx';
import type { KeyHint } from '../components/PianoKeyboard.tsx';
import { PlaySettings, type RunSettings } from '../components/PlaySettings.tsx';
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
const MODE_NAME = { tempo: 'theo tempo', wait: 'chờ đúng nốt', loop: 'lặp đoạn', listen: 'theo tempo' } as const;
const HAND_CHOICES: { value: Hand; label: string }[] = [
  { value: 'both', label: 'Hai tay' },
  { value: 'rh', label: 'Tay phải' },
  { value: 'lh', label: 'Tay trái' },
];

const measureName = (m: number) => (m === 0 ? 'ô lấy đà' : `ô ${m}`);
const rangeName = ({ from, to }: LoopRange) => (from === to ? measureName(from) : `${measureName(from)}–${to}`);

export function Play({ lessonId }: { lessonId: string }) {
  const lesson = getLesson(lessonId);
  if (!lesson || !hasNotes(lesson)) return <NotFound />;
  return <PlayRun key={lessonId} lesson={lesson} />;
}

function PlayRun({ lesson }: { lesson: Lesson }) {
  const { settings, update } = useSettings();
  const { status, outputs } = useMidi();
  const [run, setRun] = useState(0);
  const [view, setView] = useState<SessionView | null>(null);
  const [result, setResult] = useState<SessionResult | null>(null);
  const [ramp, setRamp] = useState<RampOutcome | null>(null);
  const [waitView, setWaitView] = useState<WaitView | null>(null);
  const [waitResult, setWaitResult] = useState<WaitResult | null>(null);
  const [rounds, setRounds] = useState<readonly RoundScore[]>([]);
  const [loopStopped, setLoopStopped] = useState(false);
  const [waitStarted, setWaitStarted] = useState(false);
  const [listenView, setListenView] = useState<ListenView | null>(null);
  const [hints, setHints] = useState<ReadonlyMap<number, KeyHint>>(NO_HINTS);
  const [needsGesture, setNeedsGesture] = useState(() => audioEngine.context?.state !== 'running');
  const [layoutReady, setLayoutReady] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [loopRange, setLoopRangeState] = useState<LoopRange>(() =>
    clampRange(lesson, getLoopRange(lesson.id) ?? defaultLoopRange(lesson)),
  );
  const session = useRef<PlaySession | null>(null);
  const listen = useRef<ListenSession | null>(null);
  const feedback = useRef<SheetFeedback | null>(null);
  const layoutRef = useRef<SheetLayout | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const currentSystem = useRef(-1);
  const hintSig = useRef('');
  // Tempo chốt lúc bắt đầu mỗi lượt (tempo tăng dần có thể đổi tempo cho lượt sau).
  const [bpm, setBpm] = useState(() => initialBpm(lesson, settings.tempoRamp));
  // Nút "Nghe mẫu" trên màn chơi: nghe tạm, không đổi chế độ đã lưu; bấm "Tự đánh" là về chế độ đang tập.
  const [listenOverride, setListenOverride] = useState(false);
  const mode = listenOverride ? 'listen' : settings.mode;
  const waitMode = mode === 'wait';
  const loopMode = mode === 'loop';
  const listenMode = mode === 'listen';
  const lhOctaves = settings.singleStaffLhOctaves;
  const hands = useMemo(
    () => new Set<HandId>(settings.hand === 'both' ? ['rh', 'lh'] : [settings.hand]),
    [settings.hand],
  );
  // Lặp đoạn: dòng thời gian của đoạn (một vòng), con trỏ và đánh dấu đều tính trong đoạn.
  const timeline = useMemo(
    () =>
      loopMode
        ? buildLoopTimeline(lesson, { singleStaffLhOctaves: lhOctaves }, loopRange)
        : buildTimeline(lesson, { singleStaffLhOctaves: lhOctaves }),
    [lesson, lhOctaves, loopMode, loopRange],
  );

  const scrollToSystem = useCallback((system: number) => {
    const layout = layoutRef.current;
    const box = scroller.current;
    if (!layout || !box) return;
    const top = systemScrollTop(layout.systems, system, layout.scale, box.clientHeight, box.scrollTop);
    if (top !== null && top !== box.scrollTop) box.scrollTo({ top, behavior: 'smooth' });
  }, []);

  // Khung xanh quanh trang giấy nháy theo tiếng click (metronome, đếm vào). Trang dài hơn khung thì khung ôm phần
  // trang đang thấy, để lúc nào cũng thấy đủ bốn cạnh.
  const beatFrame = useRef<HTMLDivElement>(null);
  const pulseBeat = useCallback((accent: boolean) => {
    const el = beatFrame.current;
    const box = scroller.current;
    const paper = box?.querySelector('.sheet > svg');
    if (!el || !box || !paper) return;
    const area = (el.offsetParent ?? box).getBoundingClientRect();
    const b = box.getBoundingClientRect();
    const p = paper.getBoundingClientRect();
    const gap = 4;
    const viewL = b.left + box.clientLeft;
    const viewT = b.top + box.clientTop;
    const left = Math.max(p.left - gap, viewL);
    const top = Math.max(p.top - gap, viewT);
    const right = Math.min(p.right + gap, viewL + box.clientWidth);
    const bottom = Math.min(p.bottom + gap, viewT + box.clientHeight);
    if (right <= left || bottom <= top) return;
    el.style.left = `${left - area.left}px`;
    el.style.top = `${top - area.top}px`;
    el.style.width = `${right - left}px`;
    el.style.height = `${bottom - top}px`;
    el.classList.remove('pulse', 'accent');
    void el.offsetWidth; // chạy lại animation
    el.classList.add('pulse');
    if (accent) el.classList.add('accent');
  }, []);

  /** Phách con trỏ đang đứng (cho chấm bấm phím lúc chưa chơi). */
  const cursorBeat = useRef(0);
  const moveCursor = useCallback(
    (beat: number) => {
      cursorBeat.current = beat;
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
      const box = scroller.current;
      if (box) {
        requestAnimationFrame(() => {
          box.scrollLeft = centeredScrollLeft(box.scrollWidth, box.clientWidth);
        });
      }
      setLayoutReady(true);
    },
    [lesson, timeline, hands, lhOctaves, settings.strictWrong],
  );

  // Mỗi lượt chơi là một phiên mới; thiết lập được chốt lúc bắt đầu.
  useEffect(() => {
    if (!layoutReady || needsGesture) return;
    currentSystem.current = -1;
    feedback.current?.clearAll();
    // Đưa con trỏ và sheet về đầu bài (đầu đoạn khi lặp đoạn) ngay, kể cả lúc còn chờ bấm phím để bắt đầu.
    moveCursor(0);
    hintSig.current = '';
    setHints(NO_HINTS);
    if (settings.debug) debugLog.clear();

    if (listenMode) {
      const inputName = status.kind === 'connected' ? status.device.name : undefined;
      const l = new ListenSession(
        lesson,
        timeline,
        {
          bpm,
          hand: settings.hand,
          metronome: settings.metronome,
          midiOutId: settings.midiOut ? pickOutputId(outputs, settings.midiOutId, inputName) : null,
          midiOutLocal: settings.midiOutLocal,
        },
        {
          onView: setListenView,
          onFrame: (beat, sounding) => {
            moveCursor(beat);
            feedback.current?.setSounding(sounding);
            showHints(sounding);
          },
          onBeat: pulseBeat,
          onFinish: () => {
            feedback.current?.hideCursor();
            feedback.current?.setSounding([]);
            showHints([]);
          },
        },
      );
      listen.current = l;
      void l.start();
      return () => {
        l.dispose();
        feedback.current?.setSounding([]);
        if (listen.current === l) listen.current = null;
      };
    }

    if (waitMode) {
      const strays: StrayPress[] = [];
      const lastWrong = new Map<number, number>();
      const w = new WaitSession(
        timeline,
        { bpm, hand: settings.hand, autoHandAudible: settings.autoHandAudible, debug: settings.debug },
        {
          onView: setWaitView,
          onStep: (_, pending) => showHints(pending),
          onHit: (e, wrongBefore) => {
            setWaitStarted(true);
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
            setWaitStarted(true);
            strays.push(stray);
            lastWrong.set(paired.key, stray.id);
            const fb = feedback.current;
            if (!fb) return;
            fb.flashPress(stray, beat);
            if (settings.strictWrong) fb.showNote(paired, { key: paired.key, status: 'pending', wrongPressId: stray.id }, strays);
          },
          onEnterMeasure: (playIndex) => feedback.current?.clearMeasure(timeline.played[playIndex].measure),
          onJumpBack: (playIndex) => feedback.current?.clearAllExcept(timeline.played[playIndex].measure),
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
        autoHandAudible: settings.autoHandAudible,
        debug: settings.debug,
        waitForKey: settings.startOnKey,
        ...(loopMode ? { loop: { countInBetween: settings.loopCountIn, meter: loopMeter(lesson, loopRange) } } : {}),
      },
      {
        onView: setView,
        // Bấm nhầm: chấm xanh thoáng qua ở cao độ đã bấm; nốt trong bài chưa đổi màu để còn bấm lại
        // (bật "bấm sai là tính sai luôn" thì nốt đỏ ngay).
        onStray: (stray, beat) => feedback.current?.flashPress(stray, beat),
        onNote: (e, r, strays) => {
          const fb = feedback.current;
          if (!fb) return;
          fb.showNote(e, r, strays);
          if (r.status === 'hit') fb.glowHit(e);
        },
        onEnterMeasure: (playIndex) => feedback.current?.clearMeasure(timeline.played[playIndex].measure),
        onJumpBack: (playIndex) => feedback.current?.clearAllExcept(timeline.played[playIndex].measure),
        onFrame: (beat) => {
          moveCursor(beat);
          showHints(upcomingNotes(timeline.expected, hands, beat));
        },
        onBeat: pulseBeat,
        onRound: setRounds,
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
    setRounds([]);
    setLoopStopped(false);
    setWaitStarted(false);
    setListenView(null);
    setBpm(initialBpm(lesson, settings.tempoRamp));
    setRun((r) => r + 1);
  };

  // Tắt âm chỉ áp dụng trên màn chơi; rời màn chơi thì bật lại.
  useEffect(() => {
    audioEngine.setMuted(settings.muted);
  }, [settings.muted]);
  useEffect(() => () => audioEngine.setMuted(false), []);

  // Phím cách: chơi lại từ đầu (lúc chưa bắt đầu thì như bấm "Bắt đầu").
  const spaceAction = useRef<() => void>(() => {});
  spaceAction.current = needsGesture
    ? () => {
        audioEngine.ensure();
        setNeedsGesture(false);
      }
    : restart;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.repeat || e.ctrlKey || e.altKey || e.metaKey || isTyping(e.target)) return;
      e.preventDefault();
      // Bỏ focus khỏi nút đang chọn để lúc nhả phím cách trình duyệt không bấm luôn nút đó.
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      spaceAction.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const switchMode = (m: typeof mode) => {
    setListenOverride(false);
    update({ mode: m });
    restart();
  };

  const startListen = () => {
    setListenOverride(true);
    restart();
  };

  /** Thôi nghe mẫu: về chế độ đang tập (nếu chế độ đã lưu cũng là nghe mẫu thì về theo tempo). */
  const backToPractice = () => {
    if (listenOverride) {
      setListenOverride(false);
      restart();
    } else {
      switchMode('tempo');
    }
  };
  const practiceMode = listenOverride && settings.mode !== 'listen' ? settings.mode : 'tempo';
  const practiceName = MODE_NAME[practiceMode];

  // Đổi tay được chấm ngay trên màn chơi: lượt đang chơi dừng, bắt đầu lại với tay mới.
  const switchHand = (h: Hand) => {
    if (h === settings.hand) return;
    update({ hand: h });
    restart();
  };

  const practiceErrors = (range: LoopRange) => {
    const r = clampRange(lesson, range);
    setLoopRange(lesson.id, r);
    setLoopRangeState(r);
    switchMode('loop');
  };

  const stopLoop = () => {
    session.current?.stop();
    feedback.current?.hideCursor();
    showHints([]);
    setLoopStopped(true);
  };

  const showMeasure = (m: number) => {
    const geom = layoutRef.current?.measures.get(m);
    if (geom) scrollToSystem(geom.system);
  };

  // Theo tempo và lặp đoạn dùng PlaySession; chờ đúng nốt và nghe mẫu có phiên riêng.
  const timed = !waitMode && !listenMode;
  const phase = listenMode ? (listenView?.phase ?? 'loading') : (view?.phase ?? 'loading');
  const finished = waitMode ? !!waitResult : listenMode ? phase === 'finished' : loopMode ? loopStopped : !!result;
  const notStarted = needsGesture || (!finished && (waitMode ? !waitStarted : phase === 'loading' || phase === 'prep'));
  const arrowNav = useRef(false);
  arrowNav.current = finished || notStarted;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      if (e.repeat || e.ctrlKey || e.altKey || e.metaKey || isTyping(e.target)) return;
      if (e.target instanceof HTMLElement && e.target.closest('input, textarea, select, [contenteditable="true"], .lesson-drawer')) return;
      if (!arrowNav.current || showSettings || document.querySelector('.lesson-drawer')) return;
      const next = e.key === 'ArrowRight' ? nextLesson(lesson.id) : prevLesson(lesson.id);
      if (!next) return;
      e.preventDefault();
      navigate(href.play(next.id));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lesson.id, showSettings]);
  const midiOk = status.kind === 'connected' || settings.keyboardSim;
  const where = waitMode ? waitView : listenMode ? (phase !== 'loading' ? listenView : null) : view && phase !== 'loading' ? view : null;
  const countLabel = listenMode ? listenView?.countLabel : view?.countLabel;
  const handText = HAND_LABEL[settings.hand];
  const pulseName = PULSE_NAME[timeline.pulse];
  const subtitle = waitMode
    ? `Chờ đúng nốt, ${handText}`
    : listenMode
      ? `Nghe mẫu, ${bpm} ${pulseName} mỗi phút, ${handText}${listenView?.midiOut ? `, gửi ra ${listenView.midiOut}` : ''}`
      : `${loopMode ? `Lặp ${rangeName(loopRange)}, ` : ''}${bpm} ${pulseName} mỗi phút, ${handText}, độ khó ${DIFF_LABEL[settings.difficulty]}`;
  const duetNote = lesson.duet
    ? `Bài 2 người đàn: app đánh phần ${lesson.duet.label ?? 'Thầy'} (đệm), bạn đánh phần ${lesson.duet.studentLabel ?? 'Trò'}.`
    : null;

  // Chưa chơi (chưa bắt đầu, đang chuẩn bị, tạm dừng): bấm phím vẫn hiện chấm xanh thoáng qua trên sheet.
  const idle = !finished && (needsGesture || (timed && (phase === 'loading' || phase === 'prep' || phase === 'paused')));
  const idleRef = useRef(idle);
  idleRef.current = idle;
  useEffect(
    () =>
      inputHub.subscribe((ev) => {
        if (ev.type === 'on' && idleRef.current) feedback.current?.flashIdle(ev.midi, cursorBeat.current);
      }),
    [],
  );

  const pause = () => (listenMode ? listen.current?.pause() : session.current?.pause('user'));

  // Mở bảng tùy chỉnh thì tạm dừng lượt đang chơi.
  const openSettings = () => {
    pause();
    setShowSettings(true);
  };

  const applySettings = (newBpm: number, patch: Partial<RunSettings>) => {
    setLastBpm(lesson.id, newBpm);
    if (Object.keys(patch).length) update(patch);
    if (patch.mode) setListenOverride(false);
    setShowSettings(false);
    restart();
  };
  const resume = () => (listenMode ? listen.current?.resume() : session.current?.resume());

  return (
    <main className="play-page">
      <div className="play-main">
      <header className="play-head">
        <div className="play-title">
          {lesson.section && <p className="play-section">{lesson.section}</p>}
          <h1>
            {lesson.title}
            {lesson.label ? ` (${lesson.label})` : ''}
          </h1>
          {lesson.subtitle && <p className="play-subtitle">{lesson.subtitle}</p>}
          {duetNote && <p className="play-duet">{duetNote}</p>}
          <p>
            {subtitle}
            {settings.strictWrong && !listenMode && ', bấm sai là tính sai luôn'}
            {where &&
              !finished &&
              `. ${where.measure === 0 ? 'Ô lấy đà' : `Ô ${where.measure}`}${where.pass > 1 ? `, lượt ${where.pass}` : ''}`}
            {loopMode && view && !finished && phase !== 'loading' && `, vòng ${view.round}`}
            {waitMode && waitView && !finished && waitView.wrong > 0 && `. Đã bấm sai ${waitView.wrong} lần`}
          </p>
        </div>
      </header>

      {showSettings && (
        <PlaySettings
          lesson={lesson}
          settings={listenOverride ? { ...settings, mode } : settings}
          bpm={bpm}
          onApply={applySettings}
          onInstant={update}
          onClose={() => setShowSettings(false)}
        />
      )}

      {!midiOk && !listenMode && (
        <p className={`play-warning${finished ? ' play-warning-hidden' : ''}`} aria-hidden={finished}>
          Chưa nối đàn. Bấm nút trạng thái đàn ở góc phải trên để kết nối, hoặc bật “Dùng bàn phím máy tính thay đàn”.
        </p>
      )}
      {timed && phase === 'paused' && view?.pauseReason && <p className="play-warning">{PAUSE_TEXT[view.pauseReason]}</p>}
      {listenMode && phase === 'paused' && <p className="play-warning">Đã tạm dừng.</p>}
      {listenMode && listenView?.midiOutFailed && (
        <p className="play-warning">Không mở được cổng MIDI Out, đang phát tiếng trên máy.</p>
      )}

      <div className="sheet-area">
        <div className="sheet-scroller" ref={scroller}>
          <SheetView
            lesson={lesson}
            timeline={timeline}
            showFingering={settings.showFingering}
            pageSize={settings.sheetPage}
            grayHand={settings.hand === 'both' ? null : settings.hand === 'rh' ? 'lh' : 'rh'}
            onLayout={onLayout}
          />
        </div>
        <div className="beat-frame" ref={beatFrame} aria-hidden="true" />
        {timed && phase === 'prep' && (
          <div className="prep-overlay" aria-live="polite">
            <span className="prep-text">Đặt tay vào vị trí rồi bấm một phím đàn bất kỳ để bắt đầu đếm 4-3-2-1 (phím này không tính).</span>
          </div>
        )}
        {!waitMode && phase === 'count-in' && countLabel != null && (
          <div className="count-in" aria-live="assertive">
            {countLabel}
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
              {listenMode ? 'Nghe' : 'Bắt đầu'}
            </button>
          </div>
        )}
        {(result || waitResult || (loopMode && loopStopped) || (listenMode && finished)) && (
          <div className="play-results-panel">
            {result && (
              <Results
                lesson={lesson}
                result={result}
                feedback={feedback.current}
                hand={settings.hand}
                ramp={ramp}
                onReplay={restart}
                onShowMeasure={showMeasure}
                onPracticeErrors={practiceErrors}
              />
            )}
            {waitResult && (
              <WaitResults
                lesson={lesson}
                result={waitResult}
                onReplay={restart}
                onTempoMode={() => switchMode('tempo')}
                onShowMeasure={showMeasure}
              />
            )}
            {loopMode && loopStopped && (
              <LoopRounds
                rounds={rounds}
                stopped
                onAgain={restart}
                onTempoMode={() => switchMode('tempo')}
                onSetup={() => navigate(href.setup(lesson.id))}
              />
            )}
            {listenMode && finished && (
              <section className="results listen-done" aria-label="Đã nghe xong">
                <p className="wait-summary">Đã nghe hết bài. Giờ thử tự đánh nhé.</p>
                {lesson.tip && <p className="lesson-tip">{lesson.tip}</p>}
                <div className="results-side">
                  <div className="results-actions">
                    <button type="button" className="btn primary" onClick={backToPractice}>
                      Tự đánh ({practiceName})
                    </button>
                    <button type="button" className="btn" onClick={restart}>
                      Nghe lại
                    </button>
                    {practiceMode !== 'wait' && (
                      <button type="button" className="btn" onClick={() => switchMode('wait')}>
                        Chờ đúng nốt
                      </button>
                    )}
                    {practiceMode !== 'tempo' && (
                      <button type="button" className="btn" onClick={() => switchMode('tempo')}>
                        Tập theo tempo
                      </button>
                    )}
                  </div>
                </div>
              </section>
            )}
          </div>
        )}
      </div>

      {settings.keyboardHint && !finished && (
        <HintKeyboard
          hints={hints}
          expected={timeline.expected}
          idle={timed && (phase === 'paused' || phase === 'prep' || phase === 'loading')}
        />
      )}
      {settings.debug && !listenMode && <DebugPanel />}
      </div>

      <aside className="play-side" aria-label="Điều khiển">
        <button type="button" className="btn ghost" onClick={() => navigate(href.setup(lesson.id))}>
          Thoát
        </button>
        <LessonSwitcher current={lesson} target="play" onOpen={pause} />
        {loopMode && !loopStopped && (
          <LoopRounds
            rounds={rounds}
            stopped={false}
            onAgain={restart}
            onTempoMode={() => switchMode('tempo')}
            onSetup={() => navigate(href.setup(lesson.id))}
          />
        )}
        <div className="play-controls">
          <div className="segmented small" role="radiogroup" aria-label={listenMode ? 'Tay app đánh' : 'Tay được chấm'}>
            {HAND_CHOICES.map((h) => (
              <button
                key={h.value}
                type="button"
                role="radio"
                aria-checked={settings.hand === h.value}
                className={settings.hand === h.value ? 'checked' : undefined}
                title={listenMode ? undefined : 'Chỉ chấm tay này; bạn vẫn đánh cả hai tay được, phím tay kia được bỏ qua.'}
                onClick={() => switchHand(h.value)}
              >
                {h.label}
              </button>
            ))}
          </div>
          {!waitMode && (phase === 'playing' || phase === 'count-in' || phase === 'prep') && (
            <button type="button" className="btn" onClick={pause}>
              Tạm dừng
            </button>
          )}
          {!waitMode && phase === 'paused' && (
            <button type="button" className="btn primary" onClick={resume}>
              Tiếp tục
            </button>
          )}
          {loopMode && !finished && phase !== 'loading' && (
            <button type="button" className="btn" onClick={stopLoop}>
              Dừng
            </button>
          )}
          {listenMode ? (
            <button type="button" className="btn" onClick={backToPractice} title={`Về tập ${practiceName}`}>
              Tự đánh
            </button>
          ) : (
            <button type="button" className="btn" onClick={startListen} title="App đánh mẫu cả bài, nốt sáng theo con trỏ">
              Nghe mẫu
            </button>
          )}
          <button
            type="button"
            className={`btn${settings.muted ? ' active' : ''}`}
            aria-pressed={settings.muted}
            title={settings.muted ? 'Đang tắt tiếng của app (piano, metronome)' : 'Tắt tiếng của app (piano, metronome)'}
            onClick={() => update({ muted: !settings.muted })}
          >
            {settings.muted ? 'Bật âm' : 'Tắt âm'}
          </button>
          <button
            type="button"
            className={`btn${showSettings ? ' active' : ''}`}
            aria-expanded={showSettings}
            onClick={() => (showSettings ? setShowSettings(false) : openSettings())}
          >
            Tùy chỉnh
          </button>
          {!finished && (
            <button type="button" className="btn" onClick={restart} title="Phím tắt: phím cách" aria-keyshortcuts="Space">
              {listenMode ? 'Nghe lại' : 'Chơi lại'}
            </button>
          )}
        </div>
      </aside>
    </main>
  );
}
