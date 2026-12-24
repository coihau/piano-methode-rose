// Một lượt chơi ở chế độ "Chờ đúng nốt": không có đồng hồ, con trỏ đứng ở thời điểm đang chờ
// cho tới khi bấm đủ nốt. Tập riêng tay thì app đánh tay kia khi bạn bấm xong mỗi thời điểm.

import { audioEngine } from '../audio/AudioEngine.ts';
import type { Hand } from '../data/types.ts';
import { describeBeat, octaveHint, waitingList } from '../engine/debugLog.ts';
import type { StrayPress } from '../engine/matcher.ts';
import { quarterMs, type ExpectedNote, type HandId, type Timeline } from '../engine/timeline.ts';
import { buildWaitSteps, WaitTracker, type WaitStep } from '../engine/wait.ts';
import { inputHub } from '../midi/inputHub.ts';
import { solfegeName } from '../music/notes.ts';
import { debugLog } from './debugLog.ts';

/** Con trỏ trượt tới thời điểm kế tiếp trong chừng này (ms). */
const CURSOR_GLIDE_MS = 180;
/** Tập riêng một tay (app đánh tay kia): chờ tải tiếng piano tối đa chừng này rồi vẫn bắt đầu. */
const PIANO_WAIT_MS = 1500;

export type WaitConfig = {
  /** Tempo theo đơn vị phách của bài (pulse), cho tay app đánh thay. */
  bpm: number;
  hand: Hand;
  /** Phát tiếng tay app đánh thay (khi tập riêng một tay). */
  autoHandAudible: boolean;
  /** Chế độ gỡ lỗi: ghi lý do chấm từng phím vào nhật ký. */
  debug?: boolean;
};

export type WaitView = {
  measure: number;
  pass: number;
  wrong: number;
  finished: boolean;
};

export type WaitResult = {
  wrong: number;
  notesWithErrors: number;
  total: number;
  ms: number;
  /** Ô có bấm sai, nhiều nhất trước. */
  worst: { measure: number; count: number }[];
};

type Listener = {
  onView: (v: WaitView) => void;
  /** Thời điểm đang chờ và các nốt của nó chưa bấm (để gợi ý phím). */
  onStep: (step: WaitStep | undefined, pending: ExpectedNote[]) => void;
  /** Bấm đúng một nốt; `wrongBefore` là số lần bấm sai trước đó khi chờ nốt này. */
  onHit: (e: ExpectedNote, wrongBefore: number) => void;
  onWrong: (stray: StrayPress, beat: number, paired: ExpectedNote) => void;
  onEnterMeasure: (playIndex: number) => void;
  /** Vừa nhảy về để chơi lại (dấu lặp, D.C.) ở ô `playIndex`: xóa đánh dấu của lượt trước trên cả sheet. */
  onJumpBack: (playIndex: number) => void;
  onCursor: (beat: number) => void;
  onFinish: (r: WaitResult) => void;
};

type AutoNote = { startBeat: number; endBeat: number; midi: number };

export class WaitSession {
  readonly tracker: WaitTracker;
  private readonly autoNotes: AutoNote[];
  private readonly beatMs: number;
  private unsub: (() => void) | null = null;
  private raf = 0;
  private playIndex = -1;
  private cursorBeat = 0;
  private startedAt: number | null = null;
  private strayId = 0;
  private disposed = false;
  private view: WaitView;

  constructor(
    private readonly timeline: Timeline,
    private readonly cfg: WaitConfig,
    private readonly listener: Listener,
  ) {
    const hands = new Set<HandId>(cfg.hand === 'both' ? ['rh', 'lh'] : [cfg.hand]);
    this.tracker = new WaitTracker(buildWaitSteps(timeline.expected, hands));
    const otherHand = cfg.hand === 'both' || !cfg.autoHandAudible ? [] : timeline.expected.filter((e) => !hands.has(e.hand));
    this.autoNotes = [...otherHand, ...timeline.accompaniment];
    this.beatMs = quarterMs(cfg.bpm, timeline.pulse);
    this.view = { measure: timeline.played[0]?.measure ?? 1, pass: 1, wrong: 0, finished: false };
  }

  /** Gọi trong thao tác của người dùng (để AudioContext được phép chạy). */
  async start(): Promise<void> {
    audioEngine.ensure();
    // Chỉ cần tiếng piano cho tay app đánh thay; không có thì bắt đầu ngay, mẫu tải tiếp ở nền.
    if (this.autoNotes.length) await audioEngine.waitPiano(PIANO_WAIT_MS);
    else void audioEngine.loadPiano().catch(() => undefined);
    if (this.disposed) return;
    if (this.cfg.debug) {
      const hand = { both: 'cả hai tay', rh: 'tay phải', lh: 'tay trái' }[this.cfg.hand];
      debugLog.log(
        'info',
        `Bắt đầu chờ đúng nốt, ${hand}: ${this.tracker.steps.length} thời điểm phải bấm. Chế độ này không chấm nhịp và trường độ, chỉ xét cao độ.`,
      );
    }
    this.unsub = inputHub.subscribe((ev) => {
      if (ev.type === 'on') this.onPress(ev.midi, ev.time);
    });
    // Nốt của tay app đánh thay nằm trước thời điểm chờ đầu tiên (ví dụ tay kia vào trước).
    const first = this.tracker.current;
    if (first) {
      const lead = this.autoNotes.filter((e) => e.startBeat < first.beat);
      if (lead.length) this.playAuto(lead[0].startBeat, first.beat);
    }
    this.arrive();
  }

  dispose(): void {
    this.disposed = true;
    this.unsub?.();
    cancelAnimationFrame(this.raf);
    if (this.autoNotes.length) audioEngine.allNotesOff();
  }

  private onPress(midi: number, time: number): void {
    const step = this.tracker.current;
    if (!step) return;
    this.startedAt ??= time;
    const waiting = this.tracker.pending();
    const r = this.tracker.press(midi);
    if (this.cfg.debug) this.logPress(midi, r, waiting);
    if (r.type === 'hit') {
      this.listener.onHit(r.note, this.tracker.wrongFor(r.note.key));
      if (!r.stepDone) {
        this.listener.onStep(step, this.tracker.pending());
        return;
      }
      const next = this.tracker.current;
      this.playAuto(step.beat, next ? next.beat : Infinity);
      if (next) this.arrive();
      else this.finish(time);
    } else if (r.type === 'wrong') {
      const stray: StrayPress = { id: this.strayId++, midi, time, hand: r.paired.hand, kind: 'wrong', pairedKey: r.paired.key };
      this.listener.onWrong(stray, step.beat, r.paired);
      this.setView({ wrong: this.tracker.wrongCount });
    }
  }

  private logPress(midi: number, r: ReturnType<WaitTracker['press']>, waiting: readonly ExpectedNote[]): void {
    const key = `Bấm ${solfegeName(midi)} (MIDI ${midi})`;
    if (r.type === 'hit') {
      const more = r.stepDone ? 'đủ nốt, sang thời điểm sau' : `còn chờ ${waitingList(this.tracker.pending())}`;
      debugLog.log('ok', `${key}: ĐÚNG ${solfegeName(r.note.midi)} ô ${r.note.measure}; ${more}.`);
    } else if (r.type === 'wrong') {
      debugLog.log(
        'bad',
        `${key}: SAI, đang chờ ${waitingList(waiting)}; tính lỗi cho ${solfegeName(r.paired.midi)} (gần cao độ nhất).${octaveHint(midi, waiting)}`,
      );
    } else if (r.otherHand) {
      const hand = r.otherHand.hand === 'rh' ? 'tay phải' : 'tay trái';
      debugLog.log('info', `${key}: bỏ qua, là nốt ${hand} ô ${r.otherHand.measure} (tay này đang không chấm).`);
    } else {
      debugLog.log('info', `${key}: bỏ qua (đã bấm nốt này ở thời điểm đang chờ, hoặc đã hết bài).`);
    }
  }

  /** Tới thời điểm đang chờ: báo các ô vừa vào, trượt con trỏ, gợi ý phím. */
  private arrive(): void {
    const step = this.tracker.current;
    if (!step) return;
    while (this.playIndex < step.playIndex) {
      this.playIndex++;
      this.listener.onEnterMeasure(this.playIndex);
      const played = this.timeline.played;
      if (this.playIndex > 0 && played[this.playIndex].measure <= played[this.playIndex - 1].measure) {
        this.listener.onJumpBack(this.playIndex);
      }
    }
    const p = this.timeline.played[step.playIndex];
    if (p) this.setView({ measure: p.measure, pass: p.pass });
    this.glideTo(step.beat);
    this.listener.onStep(step, this.tracker.pending());
    if (this.cfg.debug) {
      debugLog.log('info', `Chờ ${describeBeat(step.beat, this.timeline.played)}: ${waitingList(this.tracker.pending())}.`);
    }
  }

  private glideTo(beat: number): void {
    cancelAnimationFrame(this.raf);
    const from = this.cursorBeat;
    const t0 = performance.now();
    const frame = () => {
      const k = Math.min(1, (performance.now() - t0) / CURSOR_GLIDE_MS);
      this.cursorBeat = from + (beat - from) * (1 - (1 - k) * (1 - k));
      this.listener.onCursor(this.cursorBeat);
      if (k < 1) this.raf = requestAnimationFrame(frame);
    };
    // Lần đầu (hoặc lùi lại khi lặp/D.C.) thì nhảy thẳng tới.
    if (this.playIndex <= 0 || beat < from) {
      this.cursorBeat = beat;
      this.listener.onCursor(beat);
    } else {
      this.raf = requestAnimationFrame(frame);
    }
  }

  /** Phát các nốt tay app đánh thay có phách bắt đầu trong [from, to), tính từ bây giờ theo tempo. */
  private playAuto(from: number, to: number): void {
    const ctx = audioEngine.context;
    if (!ctx || !this.autoNotes.length) return;
    const now = ctx.currentTime;
    for (const e of this.autoNotes) {
      if (e.startBeat < from || e.startBeat >= to) continue;
      const on = now + ((e.startBeat - from) * this.beatMs) / 1000;
      const off = now + ((e.endBeat - from) * this.beatMs - 20) / 1000;
      audioEngine.noteOn(e.midi, 80, on);
      audioEngine.noteOff(e.midi, off);
    }
  }

  private finish(time: number): void {
    this.unsub?.();
    this.unsub = null;
    this.setView({ finished: true });
    this.listener.onStep(undefined, []);
    if (this.cfg.debug) debugLog.log('info', `Hết bài: bấm sai ${this.tracker.wrongCount} lần.`);
    this.listener.onFinish({
      wrong: this.tracker.wrongCount,
      notesWithErrors: this.tracker.notesWithErrors(),
      total: this.tracker.steps.reduce((n, s) => n + s.notes.length, 0),
      ms: this.startedAt === null ? 0 : time - this.startedAt,
      worst: this.tracker.wrongByMeasure(),
    });
  }

  private setView(patch: Partial<WaitView>): void {
    this.view = { ...this.view, ...patch };
    this.listener.onView(this.view);
  }
}
