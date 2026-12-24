// Một lượt chơi theo tempo: đếm vào, chạy đồng hồ AudioContext, nhận phím, chấm điểm, báo kết quả.

import { audioEngine } from '../audio/AudioEngine.ts';
import { Playback, SongClock, type AudioEvent } from '../audio/playback.ts';
import type { Difficulty, Hand, Lesson } from '../data/types.ts';
import { Matcher, type MatchChange, type NoteResult, type StrayPress } from '../engine/matcher.ts';
import { computeScore, type ScoreSummary } from '../engine/score.ts';
import { beatLabel, buildTimeline, countInLabels, type HandId, type Timeline } from '../engine/timeline.ts';
import { inputHub } from '../midi/inputHub.ts';
import { midiService } from '../midi/MidiService.ts';
import { buildAudioEvents } from './events.ts';

export type SessionConfig = {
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
};

export type PauseReason = 'user' | 'hidden' | 'midi-lost';

export type SessionView = {
  phase: 'loading' | 'count-in' | 'playing' | 'paused' | 'finished';
  /** Nhãn phách đang đếm vào (1, 2, 3…), chỉ có khi đếm vào. */
  countLabel: number | null;
  pauseReason: PauseReason | null;
  /** Ô đang chơi và lượt. */
  measure: number;
  pass: number;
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

type Listener = {
  onView: (v: SessionView) => void;
  onMatch: (change: MatchChange, matcher: Matcher, strayBeat?: number) => void;
  /** Bắt đầu một ô chơi mới (để xóa đánh dấu cũ của ô đó). */
  onEnterMeasure: (playIndex: number) => void;
  /** Mỗi khung hình: vị trí con trỏ (phách tuyệt đối). */
  onFrame: (beat: number) => void;
  onFinish: (result: SessionResult) => void;
};

const START_LEAD_MS = 150;
const END_MARGIN_MS = 400;

export class PlaySession {
  readonly timeline: Timeline;
  readonly hands: Set<HandId>;
  readonly beatMs: number;
  private matcher!: Matcher;
  private readonly clock: SongClock;
  private playback: Playback | null = null;
  private readonly events: AudioEvent[];
  private readonly countInBeats: number;
  private view: SessionView;
  private raf = 0;
  private playIndex = -1;
  private pausedAt = 0;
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
    this.beatMs = 60000 / cfg.bpm;
    const autoHands = new Set<HandId>(
      cfg.hand === 'both' || !cfg.autoHandAudible ? [] : [cfg.hand === 'rh' ? 'lh' : 'rh'],
    );
    this.events = buildAudioEvents(lesson, this.timeline, {
      bpm: cfg.bpm,
      autoHands,
      metronome: cfg.metronome,
      countIn: true,
    });
    this.countInBeats = countInLabels(lesson).length;
    this.clock = new SongClock(audioEngine.ensure());
    this.view = { phase: 'loading', countLabel: null, pauseReason: null, measure: this.timeline.played[0]?.measure ?? 1, pass: 1 };
  }

  /** Gọi trong thao tác của người dùng (để AudioContext được phép chạy). */
  async start(): Promise<void> {
    audioEngine.ensure();
    try {
      await audioEngine.loadPiano();
    } catch {
      // không tải được tiếng piano: vẫn chơi được với tiếng click
    }
    if (this.disposed) return;
    this.resetMatcher();
    this.unsubs.push(
      inputHub.subscribe((ev) => {
        if (this.view.phase !== 'count-in' && this.view.phase !== 'playing') return;
        const t = this.clock.perfToSongMs(ev.time) - this.cfg.latencyOffsetMs;
        if (ev.type === 'on') this.matcher.noteOn(ev.midi, t);
        else this.matcher.noteOff(ev.midi, t);
      }),
      midiService.onLost(() => this.pause('midi-lost')),
    );
    const onVisibility = () => document.hidden && this.pause('hidden');
    document.addEventListener('visibilitychange', onVisibility);
    this.unsubs.push(() => document.removeEventListener('visibilitychange', onVisibility));
    this.runFrom(-this.countInBeats * this.beatMs, this.events);
  }

  pause(reason: PauseReason): void {
    if (this.view.phase !== 'playing' && this.view.phase !== 'count-in') return;
    this.pausedAt = Math.max(0, this.clock.nowMs());
    this.playback?.stop();
    cancelAnimationFrame(this.raf);
    this.setView({ phase: 'paused', pauseReason: reason, countLabel: null });
  }

  /** Tiếp tục sau khi tạm dừng: đếm vào 1 ô rồi chạy tiếp từ chỗ dừng. */
  resume(): void {
    if (this.view.phase !== 'paused') return;
    audioEngine.ensure();
    const bpm = this.timeline.beatsPerMeasure;
    const resumeAt = this.pausedAt;
    const firstBeat = Math.ceil(resumeAt / this.beatMs - 1e-6);
    const leadClicks: AudioEvent[] = [];
    for (let i = bpm; i >= 1; i--) {
      const b = firstBeat - i;
      leadClicks.push({ kind: 'click', ms: b * this.beatMs, accent: beatLabel(this.lesson, b) === 1 });
    }
    const rest = this.events.filter((e) => e.ms >= resumeAt);
    this.runFrom(leadClicks[0].ms, [...leadClicks, ...rest], resumeAt);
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

  private resetMatcher(): void {
    this.strayBeats = new Map();
    this.matcher = new Matcher(this.timeline.expected, {
      bpm: this.cfg.bpm,
      difficulty: this.cfg.difficulty,
      hands: this.hands,
      strictWrong: this.cfg.strictWrong,
      onChange: (change) => {
        let beat: number | undefined;
        if (change.type === 'stray') {
          const s = this.matcher.getStrays()[change.id];
          beat = s.time / this.beatMs;
          this.strayBeats.set(s.id, beat);
        }
        this.listener.onMatch(change, this.matcher, beat);
      },
    });
  }

  /** Neo đồng hồ để vị trí `fromMs` rơi vào lúc sắp tới rồi chạy. `musicAt` là lúc nhạc thật sự tiếp tục. */
  private runFrom(fromMs: number, events: AudioEvent[], musicAt = 0): void {
    this.clock.anchor(fromMs, START_LEAD_MS);
    this.playback = new Playback(this.clock, events);
    this.playback.start(fromMs);
    const countBeats = events.filter((e) => e.kind === 'click' && e.ms < musicAt);
    const loop = () => {
      const now = this.clock.nowMs();
      if (now < musicAt) {
        const passed = countBeats.filter((e) => e.ms <= now);
        const last = passed[passed.length - 1];
        const label = last ? beatLabel(this.lesson, Math.round(last.ms / this.beatMs)) : null;
        if (this.view.phase !== 'count-in' || this.view.countLabel !== label) this.setView({ phase: 'count-in', countLabel: label, pauseReason: null });
      } else if (this.view.phase !== 'playing') {
        this.setView({ phase: 'playing', countLabel: null, pauseReason: null });
      }
      this.matcher.advance(now - this.cfg.latencyOffsetMs - 60);
      const beat = Math.max(0, now / this.beatMs);
      this.trackMeasure(beat);
      this.listener.onFrame(now < 0 ? 0 : beat);
      if (now > this.timeline.totalBeats * this.beatMs + 2 * this.matcher.windowMs + END_MARGIN_MS) {
        this.finish(now);
        return;
      }
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  private trackMeasure(beat: number): void {
    const played = this.timeline.played;
    let idx = this.playIndex < 0 ? 0 : this.playIndex;
    while (idx + 1 < played.length && played[idx + 1].startBeat <= beat) idx++;
    if (idx !== this.playIndex) {
      this.playIndex = idx;
      this.listener.onEnterMeasure(idx);
      this.setView({ measure: played[idx].measure, pass: played[idx].pass });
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
    this.listener.onFinish({
      summary: computeScore(results, strays),
      results,
      strays,
      strayBeats: this.strayBeats,
      timeline: this.timeline,
      hands: this.hands,
    });
  }

  private setView(patch: Partial<SessionView>): void {
    this.view = { ...this.view, ...patch };
    this.listener.onView(this.view);
  }
}
