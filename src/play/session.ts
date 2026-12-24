// Một lượt chơi theo tempo: đếm vào, chạy đồng hồ AudioContext, nhận phím, chấm điểm, báo kết quả.
// Lặp đoạn: đoạn được chơi đi lại mãi trên cùng một đồng hồ (mỗi vòng thêm nốt vào bộ ghép nốt),
// chấm điểm từng vòng, tới khi bấm dừng.

import { audioEngine } from '../audio/AudioEngine.ts';
import { Playback, SongClock, type AudioEvent } from '../audio/playback.ts';
import type { Difficulty, Hand, Lesson } from '../data/types.ts';
import { describeBeat, formatTrace } from '../engine/debugLog.ts';
import { LoopPlan } from '../engine/loop.ts';
import { Matcher, type NoteResult, type StrayPress } from '../engine/matcher.ts';
import { computeScore, type ScoreSummary } from '../engine/score.ts';
import {
  beatLabel,
  buildTimeline,
  countInBeats,
  countInPulses,
  PULSE_BEATS,
  PULSE_NAME,
  pulseOf,
  quarterMs,
  type ExpectedNote,
  type HandId,
  type Meter,
  type Timeline,
} from '../engine/timeline.ts';
import { inputHub } from '../midi/inputHub.ts';
import { midiService } from '../midi/MidiService.ts';
import type { NoteEvent } from '../midi/parse.ts';
import { solfegeName } from '../music/notes.ts';
import { describeNote, isPerfect } from '../render/feedback.ts';
import { debugLog } from './debugLog.ts';
import { buildAudioEvents } from './events.ts';

export type SessionConfig = {
  /** Tempo theo đơn vị phách của bài (pulse). */
  bpm: number;
  hand: Hand;
  difficulty: Difficulty;
  /** Bấm sai là chốt sai (xem MatcherOptions). */
  strictWrong: boolean;
  metronome: boolean;
  singleStaffLhOctaves: 1 | 2;
  latencyOffsetMs: number;
  /** Phát tiếng tay app đánh thay (khi tập riêng một tay). */
  autoHandAudible: boolean;
  /**
   * Lặp đoạn: `timeline` là dòng thời gian của đoạn, chơi đi lại tới khi gọi stop().
   * `meter`: nhịp và ô lấy đà của đoạn (cho đếm vào và nhãn phách).
   */
  loop?: { countInBetween: boolean; meter: Meter };
  /** Chế độ gỡ lỗi: ghi lý do chấm từng phím vào nhật ký. */
  debug?: boolean;
  /** Chờ người chơi bấm một phím đàn rồi mới đếm vào (để kịp đặt tay); phím đó không tính. */
  waitForKey?: boolean;
};

export type PauseReason = 'user' | 'hidden' | 'midi-lost';

export type SessionView = {
  phase: 'loading' | 'prep' | 'count-in' | 'playing' | 'paused' | 'finished';
  /** Nhãn phách đang đếm vào (1, 2, 3…), chỉ có khi đếm vào. */
  countLabel: number | null;
  /** Số giây chuẩn bị còn lại, chỉ có khi đang chuẩn bị. */
  pauseReason: PauseReason | null;
  /** Ô đang chơi và lượt. */
  measure: number;
  pass: number;
  /** Lặp đoạn: vòng đang chơi (từ 1). */
  round: number;
};

export type SessionResult = {
  summary: ScoreSummary;
  results: NoteResult[];
  strays: StrayPress[];
  /** Phách tuyệt đối của mỗi nốt lạc (để vẽ lại ở màn kết quả). */
  strayBeats: Map<number, number>;
  timeline: Timeline;
  hands: Set<HandId>;
};

/** Điểm một vòng lặp đoạn. */
export type RoundScore = { round: number; summary: ScoreSummary };

type Listener = {
  onView: (v: SessionView) => void;
  /** Kết quả một nốt thay đổi. `e` là nốt trên sheet (lặp đoạn: nốt trong đoạn, mang key của vòng). */
  onNote: (e: ExpectedNote, r: NoteResult, strays: readonly StrayPress[]) => void;
  /** Phím bấm lạc (sai nốt hoặc nốt thừa) tại phách `beat` trên sheet. */
  onStray: (s: StrayPress, beat: number) => void;
  /** Sắp vào một ô chơi (để xóa đánh dấu cũ của ô đó). */
  onEnterMeasure: (playIndex: number) => void;
  /**
   * Con trỏ vừa nhảy về để chơi lại (dấu lặp, D.C., vòng lặp đoạn mới) và đang ở ô `playIndex`:
   * xóa đánh dấu của lượt trước trên cả sheet.
   */
  onJumpBack: (playIndex: number) => void;
  /** Mỗi khung hình: vị trí con trỏ (phách trên sheet theo thứ tự chơi). */
  onFrame: (beat: number) => void;
  /** Tiếng click metronome hoặc đếm vào vừa vang (`accent`: phách đầu ô). */
  onBeat?: (accent: boolean) => void;
  onFinish: (result: SessionResult) => void;
  /** Lặp đoạn: chấm xong một vòng (mọi vòng đã chấm, theo thứ tự). */
  onRound?: (rounds: readonly RoundScore[]) => void;
};

const START_LEAD_MS = 150;
/** Tập riêng một tay (app đánh tay kia): chờ tải tiếng piano tối đa chừng này rồi vẫn bắt đầu. */
const PIANO_WAIT_MS = 1500;
const END_MARGIN_MS = 400;
const SOURCE_NAME: Record<NoteEvent['source'], string> = {
  midi: 'đàn MIDI',
  keyboard: 'bàn phím máy tính',
  screen: 'bàn phím trên màn hình',
};
const HANDS_NAME = { both: 'cả hai tay', rh: 'tay phải', lh: 'tay trái' } as const;
const DIFF_NAME = { easy: 'dễ', medium: 'vừa', hard: 'khó' } as const;
const PHASE_NAME = { loading: 'tải', prep: 'chờ bấm phím để bắt đầu', paused: 'tạm dừng', finished: 'đã xong' } as const;

export class PlaySession {
  readonly timeline: Timeline;
  readonly hands: Set<HandId>;
  /** Số ms mỗi nốt đen (phách của dòng thời gian). */
  readonly beatMs: number;
  /** Số nốt đen mỗi đơn vị phách (pulse). */
  private readonly pulseBeats: number;
  private matcher!: Matcher;
  private readonly clock: SongClock;
  private playback: Playback | null = null;
  private readonly events: AudioEvent[];
  private readonly meter: Meter;
  private readonly autoHands: Set<HandId>;
  private readonly countInBeats: number;
  /** Lặp đoạn (null ở chế độ theo tempo). */
  private readonly plan: LoopPlan | null;
  /** Vòng cuối đã thêm nốt và âm thanh. */
  private appendedRound = 0;
  private readonly rounds: RoundScore[] = [];
  /** Lặp đoạn: vòng đang hiện trên sheet của mỗi ô trong đoạn (thay đổi muộn của vòng trước thì không vẽ). */
  private readonly shownRound: number[] = [];
  private view: SessionView;
  private raf = 0;
  private viewPos = '';
  private clearPos = '';
  /** Vị trí chơi (vòng × số ô của đoạn + chỉ số trong `played`) của lần nhảy về gần nhất; nốt trước đó không vẽ nữa. */
  private shownFrom = 0;
  private pausedAt = 0;
  /** Đang chờ bấm phím đàn để bắt đầu đếm vào (đồng hồ chưa chạy). */
  private waitingKey = false;
  private strayBeats = new Map<number, number>();
  private unsubs: (() => void)[] = [];
  private disposed = false;

  constructor(
    private readonly lesson: Lesson,
    private readonly cfg: SessionConfig,
    private readonly listener: Listener,
    timeline?: Timeline,
  ) {
    this.timeline = timeline ?? buildTimeline(lesson, { singleStaffLhOctaves: cfg.singleStaffLhOctaves });
    this.hands = new Set<HandId>(cfg.hand === 'both' ? ['rh', 'lh'] : [cfg.hand]);
    this.meter = cfg.loop?.meter ?? lesson;
    this.beatMs = quarterMs(cfg.bpm, pulseOf(this.meter));
    this.pulseBeats = PULSE_BEATS[pulseOf(this.meter)];
    this.autoHands = new Set<HandId>(cfg.hand === 'both' || !cfg.autoHandAudible ? [] : [cfg.hand === 'rh' ? 'lh' : 'rh']);
    this.countInBeats = countInBeats(this.meter);
    this.plan = cfg.loop ? new LoopPlan(this.timeline, cfg.loop.countInBetween ? this.countInBeats : 0) : null;
    this.events = this.plan ? this.roundEvents(0) : this.baseEvents(true);
    this.clock = new SongClock(audioEngine.ensure());
    const first = this.timeline.played[0];
    this.view = {
      phase: 'loading',
      countLabel: null,
      pauseReason: null,
      measure: first?.measure ?? 1,
      pass: 1,
      round: 1,
    };
  }

  /** Gọi trong thao tác của người dùng (để AudioContext được phép chạy). */
  async start(): Promise<void> {
    audioEngine.ensure();
    // Chỉ cần tiếng piano khi app đánh thay tay kia; chấm hai tay thì bắt đầu ngay, mẫu tải tiếp ở nền.
    if (this.autoHands.size) await audioEngine.waitPiano(PIANO_WAIT_MS);
    else void audioEngine.loadPiano().catch(() => undefined);
    if (this.disposed) return;
    this.resetMatcher();
    this.ensureRounds(1);
    if (this.cfg.debug) this.logHeader();
    const countStart = -this.countInBeats * this.beatMs;
    this.unsubs.push(
      inputHub.subscribe((ev) => {
        if (this.waitingKey && ev.type === 'on') {
          this.waitingKey = false;
          if (this.cfg.debug) debugLog.log('info', `Phím vào ${solfegeName(ev.midi)}: bắt đầu đếm vào (phím này không tính).`);
          this.runFrom(countStart, this.events);
          return;
        }
        const phase = this.view.phase;
        if (phase !== 'count-in' && phase !== 'playing') {
          if (this.cfg.debug && ev.type === 'on') {
            debugLog.log('info', `Phím vào ${solfegeName(ev.midi)} (MIDI ${ev.midi}): bỏ qua vì lượt chơi đang ${PHASE_NAME[phase]}.`);
          }
          return;
        }
        const t = this.clock.perfToSongMs(ev.time) - this.cfg.latencyOffsetMs;
        if (this.cfg.debug && ev.type === 'on') this.logInput(ev, t);
        if (ev.type === 'on') this.matcher.noteOn(ev.midi, t);
        else this.matcher.noteOff(ev.midi, t);
      }),
      midiService.onLost(() => this.pause('midi-lost')),
    );
    const onVisibility = () => document.hidden && this.pause('hidden');
    document.addEventListener('visibilitychange', onVisibility);
    this.unsubs.push(() => document.removeEventListener('visibilitychange', onVisibility));
    if (this.cfg.waitForKey) {
      this.waitingKey = true;
      this.setView({ phase: 'prep', countLabel: null });
    } else {
      this.runFrom(countStart, this.events);
    }
  }

  pause(reason: PauseReason): void {
    const phase = this.view.phase;
    if (phase !== 'playing' && phase !== 'count-in' && phase !== 'prep') return;
    // Đang chờ bấm phím thì đồng hồ chưa chạy: tiếp tục là đếm vào rồi chơi từ đầu, không chờ phím nữa.
    this.pausedAt = this.waitingKey ? 0 : Math.max(0, this.clock.nowMs());
    this.waitingKey = false;
    this.playback?.stop();
    cancelAnimationFrame(this.raf);
    this.setView({ phase: 'paused', pauseReason: reason, countLabel: null });
  }

  /** Tiếp tục sau khi tạm dừng: đếm vào (4 phách, nhịp x/8 trọn một ô) rồi chạy tiếp từ chỗ dừng. */
  resume(): void {
    if (this.view.phase !== 'paused') return;
    audioEngine.ensure();
    const resumeAt = this.pausedAt;
    const step = this.pulseBeats;
    const firstPulse = Math.ceil(resumeAt / (this.beatMs * step) - 1e-6);
    const leadClicks: AudioEvent[] = [];
    for (let i = countInPulses(this.meter); i >= 1; i--) {
      const b = (firstPulse - i) * step;
      leadClicks.push({ kind: 'click', ms: b * this.beatMs, accent: this.labelAt(b) === 1 });
    }
    const rest = this.events.filter((e) => e.ms >= resumeAt);
    this.runFrom(leadClicks[0].ms, [...leadClicks, ...rest], resumeAt);
  }

  /** Lặp đoạn: dừng hẳn. Vòng đang chơi dở không được chấm. */
  stop(): void {
    if (this.view.phase === 'finished') return;
    this.playback?.stop();
    cancelAnimationFrame(this.raf);
    for (const u of this.unsubs) u();
    this.unsubs = [];
    this.setView({ phase: 'finished', countLabel: null, pauseReason: null });
  }

  dispose(): void {
    this.disposed = true;
    this.playback?.stop();
    cancelAnimationFrame(this.raf);
    for (const u of this.unsubs) u();
    this.unsubs = [];
  }

  getView(): SessionView {
    return this.view;
  }

  getRounds(): readonly RoundScore[] {
    return this.rounds;
  }

  private baseEvents(countIn: boolean): AudioEvent[] {
    return buildAudioEvents(this.meter, this.timeline, {
      bpm: this.cfg.bpm,
      autoHands: this.autoHands,
      metronome: this.cfg.metronome,
      countIn,
    });
  }

  /** Âm thanh của một vòng lặp đoạn: có đếm vào trước vòng đầu, và trước mọi vòng nếu bật đếm vào giữa các vòng. */
  private roundEvents(round: number): AudioEvent[] {
    const plan = this.plan!;
    const offset = plan.roundStart(round) * this.beatMs;
    return this.baseEvents(round === 0 || plan.gapBeats > 0).map((e) =>
      e.kind === 'click' ? { ...e, ms: e.ms + offset } : { ...e, ms: e.ms + offset, endMs: e.endMs + offset },
    );
  }

  /** Lặp đoạn: thêm nốt và âm thanh cho tới vòng `upTo` (luôn đi trước vòng đang chơi một vòng). */
  private ensureRounds(upTo: number): void {
    const plan = this.plan;
    if (!plan) return;
    while (this.appendedRound < upTo) {
      const r = ++this.appendedRound;
      this.matcher.append(plan.roundNotes(r));
      const events = this.roundEvents(r);
      this.events.push(...events);
      this.playback?.append(events);
    }
  }

  /** Nhãn phách (1…n) của phách tuyệt đối `beat`; lặp đoạn thì tính trong vòng. */
  private labelAt(beat: number): number {
    return beatLabel(this.meter, this.plan ? this.plan.localBeat(beat) : beat);
  }

  private noteFor(key: number): ExpectedNote {
    return this.plan ? this.plan.localNote(key) : this.timeline.expected[key];
  }

  /** Vị trí chơi của nốt `key`: tăng dần theo thứ tự chơi, kể cả qua các vòng lặp đoạn. */
  private playPos(key: number): number {
    if (!this.plan) return this.timeline.expected[key].playIndex;
    return this.plan.roundOfKey(key) * this.timeline.played.length + this.plan.localNote(key).playIndex;
  }

  /** Gỡ lỗi: vị trí trong bài của thời điểm `ms` (đồng hồ bài); lặp đoạn thì kèm vòng. */
  private where(ms: number): string {
    const beat = ms / this.beatMs;
    if (!this.plan) return describeBeat(beat, this.timeline.played);
    const round = this.plan.roundAt(beat);
    return `vòng ${round + 1} ${describeBeat(this.plan.localBeat(beat), this.timeline.played)}`;
  }

  private logHeader(): void {
    const { cfg, lesson } = this;
    const W = Math.round(this.matcher.windowMs);
    const parts = [
      `Bắt đầu ${lesson.title} (${lesson.id})${this.plan ? ', lặp đoạn' : ''}: ${cfg.bpm} ${PULSE_NAME[pulseOf(this.meter)]} mỗi phút (1 phách = ${Math.round(this.beatMs * this.pulseBeats)} ms)`,
      `chấm ${HANDS_NAME[cfg.hand]}, độ khó ${DIFF_NAME[cfg.difficulty]}: lệch trong ±${W} ms là đúng nhịp, tới ±${2 * W} ms là sớm/muộn, xa hơn thì không ghép`,
      `độ trễ cân chỉnh ${cfg.latencyOffsetMs} ms (trừ vào lúc bấm)`,
      ...(lesson.staves === 'single'
        ? [`khuông đơn: tay phải đánh đúng cao độ viết, tay trái thấp hơn ${cfg.singleStaffLhOctaves} quãng tám`]
        : []),
      `bấm sai là tính sai luôn: ${cfg.strictWrong ? 'bật' : 'tắt'}`,
      `${this.timeline.expected.filter((e) => this.hands.has(e.hand)).length} nốt phải bấm${this.plan ? ' mỗi vòng' : ''}`,
    ];
    debugLog.log('info', `${parts.join('; ')}.`);
  }

  private logInput(ev: NoteEvent, t: number): void {
    const offset = this.cfg.latencyOffsetMs ? `, đã trừ độ trễ ${this.cfg.latencyOffsetMs} ms` : '';
    debugLog.log(
      'info',
      `Phím vào: ${solfegeName(ev.midi)} (MIDI ${ev.midi}), lực ${ev.velocity}, kênh ${ev.channel + 1}, từ ${SOURCE_NAME[ev.source]}; giờ bài ${Math.round(t)} ms = ${this.where(t)}${offset}.`,
    );
  }

  private resetMatcher(): void {
    this.strayBeats = new Map();
    const plan = this.plan;
    this.matcher = new Matcher(plan ? plan.roundNotes(0) : this.timeline.expected, {
      bpm: this.cfg.bpm,
      pulse: pulseOf(this.meter),
      difficulty: this.cfg.difficulty,
      hands: this.hands,
      strictWrong: this.cfg.strictWrong,
      ...(this.cfg.debug
        ? {
            onTrace: (tr) =>
              debugLog.push(formatTrace(tr, { windowMs: this.matcher.windowMs, where: (ms) => this.where(ms) })),
          }
        : {}),
      onChange: (change) => {
        let key: number | undefined;
        if (change.type === 'stray') {
          const s = this.matcher.getStrays()[change.id];
          const beat = s.time / this.beatMs;
          this.strayBeats.set(s.id, beat);
          if (plan) {
            const local = s.pairedKey === undefined ? s : { ...s, pairedKey: plan.localKey(s.pairedKey) };
            this.listener.onStray(local, Math.max(0, plan.localBeat(beat)));
          } else {
            this.listener.onStray(s, beat);
          }
          key = s.pairedKey;
        } else {
          key = change.key;
        }
        if (key === undefined) return;
        // Ô đã sang vòng mới thì không vẽ thay đổi muộn của vòng trước (vẫn tính vào điểm vòng đó).
        if (plan && plan.roundOfKey(key) < (this.shownRound[plan.localNote(key).playIndex] ?? 0)) return;
        if (this.playPos(key) < this.shownFrom) return;
        this.listener.onNote(this.noteFor(key), this.matcher.getResult(key)!, this.matcher.getStrays());
      },
    });
  }

  /** Neo đồng hồ để vị trí `fromMs` rơi vào lúc sắp tới rồi chạy. `musicAt` là lúc nhạc thật sự tiếp tục. */
  private runFrom(fromMs: number, events: AudioEvent[], musicAt = 0): void {
    this.clock.anchor(fromMs, START_LEAD_MS);
    this.playback = new Playback(this.clock, events);
    this.playback.start(fromMs);
    const countBeats = events.filter((e) => e.kind === 'click' && e.ms < musicAt);
    const plan = this.plan;
    const loop = () => {
      const now = this.clock.nowMs();
      const beat = now / this.beatMs;
      // Đếm ngược số phách còn lại tới lúc vào bài. Lặp đoạn: phần đếm vào giữa hai vòng cũng hiện số đếm.
      const between = !!plan && now >= musicAt && plan.roundAt(beat) > 0 && plan.localBeat(beat) < 0;
      if (now < musicAt || between) {
        let label: number | null;
        if (between) {
          label = -Math.floor(plan.localBeat(beat) / this.pulseBeats + 1e-6);
        } else {
          const passed = countBeats.filter((e) => e.ms <= now);
          const last = passed[passed.length - 1];
          label = last ? Math.ceil((musicAt - last.ms) / (this.beatMs * this.pulseBeats) - 1e-6) : null;
        }
        if (this.view.phase !== 'count-in' || this.view.countLabel !== label) {
          this.setView({ phase: 'count-in', countLabel: label, pauseReason: null });
        }
      } else if (this.view.phase !== 'playing') {
        this.setView({ phase: 'playing', countLabel: null, pauseReason: null });
      }
      const click = this.playback?.takeClick(now);
      if (click) this.listener.onBeat?.(click.accent);
      const t = now - this.cfg.latencyOffsetMs;
      this.matcher.advance(t - 60);
      this.trackMeasure(Math.max(0, beat));
      if (plan) {
        this.scoreRounds(t - 60);
        this.listener.onFrame(Math.max(0, plan.localBeat(Math.max(0, beat))));
      } else {
        this.listener.onFrame(Math.max(0, beat));
        if (now > this.timeline.totalBeats * this.beatMs + 2 * this.matcher.windowMs + END_MARGIN_MS) {
          this.finish(now);
          return;
        }
      }
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  /** Vòng và ô (chỉ số trong `played`) ở phách `beat`. Lúc đếm vào giữa hai vòng thì vẫn là ô cuối của vòng trước. */
  private position(beat: number): { round: number; index: number } {
    const played = this.timeline.played;
    let round = 0;
    let local = beat;
    if (this.plan) {
      round = this.plan.roundAt(beat);
      local = this.plan.localBeat(beat);
      if (local < 0 && round > 0) return { round: round - 1, index: played.length - 1 };
    }
    let index = 0;
    while (index + 1 < played.length && played[index + 1].startBeat <= local) index++;
    return { round, index };
  }

  private trackMeasure(beat: number): void {
    // Xóa đánh dấu cũ của ô sớm hơn 2W, để nốt bấm sớm ở đầu ô không bị xóa mất.
    const lead = (2 * this.matcher.windowMs) / this.beatMs;
    const c = this.position(beat + lead);
    const cKey = `${c.round}:${c.index}`;
    if (cKey !== this.clearPos) {
      this.clearPos = cKey;
      this.shownRound[c.index] = c.round;
      this.listener.onEnterMeasure(c.index);
    }
    const v = this.position(beat);
    const vKey = `${v.round}:${v.index}`;
    if (vKey !== this.viewPos) {
      const prev = this.viewPos ? this.viewPos.split(':').map(Number) : null;
      this.viewPos = vKey;
      const played = this.timeline.played;
      const p = played[v.index];
      // Nhảy về chơi lại: xóa đánh dấu lượt trước (ô đang vào đã xóa sớm hơn, giữ nốt bấm sớm của lượt mới).
      if (prev && (v.round > prev[0] || p.measure <= played[prev[1]].measure)) {
        this.shownFrom = v.round * played.length + v.index;
        this.listener.onJumpBack(v.index);
      }
      this.setView({ measure: p.measure, pass: p.pass, round: v.round + 1 });
      this.ensureRounds(v.round + 1);
    }
  }

  /** Lặp đoạn: chấm các vòng đã qua hết cửa sổ ghép nốt (tính tới thời điểm `t` đã chốt của bộ ghép nốt). */
  private scoreRounds(t: number): void {
    const plan = this.plan!;
    for (;;) {
      const r = this.rounds.length;
      const end = (plan.roundStart(r) + plan.segmentBeats) * this.beatMs + 2 * this.matcher.windowMs + END_MARGIN_MS;
      if (t <= end) return;
      this.matcher.settle((k) => plan.roundOfKey(k) === r, t);
      this.rounds.push({ round: r + 1, summary: plan.roundScore(r, this.matcher.getResults(), this.matcher.getStrays(), this.beatMs) });
      if (this.cfg.debug) debugLog.log('info', `Chấm xong vòng ${r + 1}: ${this.rounds[r].summary.score} điểm.`);
      this.listener.onRound?.([...this.rounds]);
    }
  }

  private finish(now: number): void {
    this.playback?.stop();
    this.matcher.finish(now);
    this.setView({ phase: 'finished', countLabel: null });
    for (const u of this.unsubs) u();
    this.unsubs = [];
    const results = this.matcher.getResults();
    const strays = [...this.matcher.getStrays()];
    const summary = computeScore(results, strays);
    if (this.cfg.debug) this.logSummary(summary, results, strays);
    this.listener.onFinish({
      summary,
      results,
      strays,
      strayBeats: this.strayBeats,
      timeline: this.timeline,
      hands: this.hands,
    });
  }

  private logSummary(s: ScoreSummary, results: readonly NoteResult[], strays: readonly StrayPress[]): void {
    debugLog.log(
      'info',
      `Hết bài: ${s.score} điểm. ${s.total} nốt: ${s.hits} bấm đúng (${s.onTime} đúng nhịp, ${s.durationOk} đủ trường độ), ${s.wrong} sai nốt, ${s.missed} bỏ lỡ; ${s.extras} nốt thừa.`,
    );
    const bad = results.filter((r) => !isPerfect(r));
    if (!bad.length) return;
    debugLog.log('info', `Các nốt chưa hoàn hảo (${bad.length}):`);
    for (const r of bad) {
      const e = this.timeline.expected[r.key];
      debugLog.log(r.status === 'hit' ? 'warn' : 'bad', `${describeNote(e, r, strays)} (${this.where(e.startBeat * this.beatMs)}).`);
    }
  }

  private setView(patch: Partial<SessionView>): void {
    this.view = { ...this.view, ...patch };
    this.listener.onView(this.view);
  }
}
