// Chế độ "Nghe mẫu" (đặc tả mục 7e): app đánh bài ở tempo đã chọn, con trỏ chạy, nốt đang vang sáng lên.
// Không nhận phím, không chấm điểm. Có thể gửi nốt ra MIDI Out để đàn tự phát tiếng.

import { audioEngine } from '../audio/AudioEngine.ts';
import { Playback, SongClock, type AudioEvent } from '../audio/playback.ts';
import type { Hand, Lesson } from '../data/types.ts';
import { countInLabels, PULSE_BEATS, pulseOf, quarterMs, type ExpectedNote, type HandId, type Timeline } from '../engine/timeline.ts';
import { openMidiOut, type MidiOutSink } from '../midi/midiOut.ts';
import { buildAudioEvents } from './events.ts';

export type ListenConfig = {
  bpm: number;
  /** Tay app đánh (tay kia tô xám, không phát). */
  hand: Hand;
  metronome: boolean;
  /** Cổng MIDI Out để gửi nốt (null = chỉ phát trên máy). */
  midiOutId: string | null;
  /** Khi gửi MIDI Out vẫn phát tiếng nốt trên máy. */
  midiOutLocal: boolean;
};

export type ListenView = {
  phase: 'loading' | 'count-in' | 'playing' | 'paused' | 'finished';
  countLabel: number | null;
  measure: number;
  pass: number;
  /** Đang gửi ra MIDI Out (tên cổng), null nếu không gửi. */
  midiOut: string | null;
  /** Có bật gửi MIDI Out nhưng không mở được cổng. */
  midiOutFailed: boolean;
};

type Listener = {
  onView: (v: ListenView) => void;
  /** Mỗi khung hình: vị trí con trỏ và các nốt đang vang. */
  onFrame: (beat: number, sounding: readonly ExpectedNote[]) => void;
  /** Tiếng click metronome hoặc đếm vào vừa vang (`accent`: phách đầu ô). */
  onBeat?: (accent: boolean) => void;
  onFinish: () => void;
};

const START_LEAD_MS = 150;
/** Tiếp tục sau khi tạm dừng: chờ chừng này rồi chạy tiếp (không đếm vào). */
const RESUME_LEAD_MS = 350;
const END_MARGIN_MS = 600;

export class ListenSession {
  private readonly clock: SongClock;
  private readonly events: AudioEvent[];
  private readonly notes: ExpectedNote[];
  /** Số ms mỗi nốt đen. */
  private readonly beatMs: number;
  /** Số nốt đen mỗi đơn vị phách (pulse). */
  private readonly pulseBeats: number;
  private readonly countLabels: number[];
  private playback: Playback | null = null;
  private midiOut: MidiOutSink | null = null;
  private raf = 0;
  private playIndex = -1;
  private pausedAt = 0;
  private view: ListenView;
  private unsubs: (() => void)[] = [];
  private disposed = false;

  constructor(
    lesson: Lesson,
    private readonly timeline: Timeline,
    private readonly cfg: ListenConfig,
    private readonly listener: Listener,
  ) {
    const hands = new Set<HandId>(cfg.hand === 'both' ? ['rh', 'lh'] : [cfg.hand]);
    this.beatMs = quarterMs(cfg.bpm, pulseOf(lesson));
    this.pulseBeats = PULSE_BEATS[pulseOf(lesson)];
    this.notes = timeline.expected.filter((e) => hands.has(e.hand));
    this.events = buildAudioEvents(lesson, timeline, { bpm: cfg.bpm, autoHands: hands, metronome: cfg.metronome, countIn: true });
    this.countLabels = countInLabels(lesson);
    this.clock = new SongClock(audioEngine.ensure());
    const first = timeline.played[0];
    this.view = { phase: 'loading', countLabel: null, measure: first?.measure ?? 1, pass: 1, midiOut: null, midiOutFailed: false };
  }

  /** Gọi trong thao tác của người dùng (để AudioContext được phép chạy). */
  async start(): Promise<void> {
    audioEngine.ensure();
    const [, out] = await Promise.all([audioEngine.loadPiano().catch(() => undefined), openMidiOut(this.cfg.midiOutId)]);
    if (this.disposed) {
      out?.allNotesOff();
      return;
    }
    this.midiOut = out;
    this.setView({ midiOut: out?.name ?? null, midiOutFailed: !!this.cfg.midiOutId && !out });
    const onVisibility = () => document.hidden && this.pause();
    document.addEventListener('visibilitychange', onVisibility);
    this.unsubs.push(() => document.removeEventListener('visibilitychange', onVisibility));
    this.runFrom(-this.countLabels.length * this.pulseBeats * this.beatMs, START_LEAD_MS, this.events);
  }

  pause(): void {
    if (this.view.phase !== 'playing' && this.view.phase !== 'count-in') return;
    this.pausedAt = Math.max(0, this.clock.nowMs());
    this.playback?.stop();
    cancelAnimationFrame(this.raf);
    this.setView({ phase: 'paused', countLabel: null });
  }

  /** Tiếp tục từ chỗ dừng; nốt đang vang lúc dừng được đánh lại cho hết phần còn lại. */
  resume(): void {
    if (this.view.phase !== 'paused') return;
    audioEngine.ensure();
    const at = this.pausedAt;
    const rest: AudioEvent[] = [];
    for (const e of this.events) {
      if (e.ms >= at) rest.push(e);
      else if (e.kind === 'note' && e.endMs > at + 100) rest.push({ ...e, ms: at });
    }
    rest.sort((a, b) => a.ms - b.ms);
    this.runFrom(at, RESUME_LEAD_MS, rest);
  }

  dispose(): void {
    this.disposed = true;
    this.playback?.stop();
    this.midiOut?.allNotesOff();
    cancelAnimationFrame(this.raf);
    for (const u of this.unsubs) u();
    this.unsubs = [];
  }

  private runFrom(fromMs: number, leadMs: number, events: AudioEvent[]): void {
    this.clock.anchor(fromMs, leadMs);
    this.playback = new Playback(this.clock, events, {
      midiOut: this.midiOut,
      webAudioNotes: !this.midiOut || this.cfg.midiOutLocal,
    });
    this.playback.start(fromMs);
    const endMs = this.timeline.totalBeats * this.beatMs;
    const loop = () => {
      const now = this.clock.nowMs();
      const beat = now / this.beatMs;
      if (now < 0) {
        // Đếm ngược số phách còn lại tới lúc vào bài.
        const left = -Math.floor(beat / this.pulseBeats + 1e-6);
        const label = left >= 1 && left <= this.countLabels.length ? left : null;
        if (this.view.phase !== 'count-in' || this.view.countLabel !== label) this.setView({ phase: 'count-in', countLabel: label });
      } else if (this.view.phase !== 'playing') {
        this.setView({ phase: 'playing', countLabel: null });
      }
      const click = this.playback?.takeClick(now);
      if (click) this.listener.onBeat?.(click.accent);
      const b = Math.max(0, beat);
      this.trackMeasure(b);
      this.listener.onFrame(b, now < 0 ? [] : this.notes.filter((e) => e.startBeat <= b && b < e.endBeat));
      if (now > endMs + END_MARGIN_MS) {
        this.finish();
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
      this.setView({ measure: played[idx].measure, pass: played[idx].pass });
    }
  }

  private finish(): void {
    this.playback?.stop();
    for (const u of this.unsubs) u();
    this.unsubs = [];
    this.setView({ phase: 'finished', countLabel: null });
    this.listener.onFinish();
  }

  private setView(patch: Partial<ListenView>): void {
    this.view = { ...this.view, ...patch };
    this.listener.onView(this.view);
  }
}
