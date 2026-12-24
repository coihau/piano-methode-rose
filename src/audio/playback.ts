// Lên lịch âm thanh theo đồng hồ AudioContext (lookahead scheduler): timer 25 ms chỉ để "thức dậy",
// mọi âm thanh được hẹn giờ chính xác bằng thời gian của AudioContext, không dựa vào setInterval để giữ nhịp.

import type { MidiOutSink } from '../midi/midiOut.ts';
import { audioEngine } from './AudioEngine.ts';

export type AudioEvent =
  | { kind: 'click'; ms: number; accent: boolean }
  | { kind: 'note'; ms: number; endMs: number; midi: number; velocity: number };

const TICK_MS = 25;
const LOOKAHEAD_S = 0.12;

export class SongClock {
  /** Giờ AudioContext (giây) ứng với mốc 0 ms của bài. */
  private zero = 0;
  constructor(readonly ctx: AudioContext) {}

  /** Đặt đồng hồ để vị trí `songMs` rơi vào lúc `leadMs` nữa. */
  anchor(songMs: number, leadMs: number): void {
    this.zero = this.ctx.currentTime + leadMs / 1000 - songMs / 1000;
  }

  nowMs(): number {
    return (this.ctx.currentTime - this.zero) * 1000;
  }

  ctxTime(songMs: number): number {
    return this.zero + songMs / 1000;
  }

  /**
   * Đổi mốc performance.now() (timeStamp của sự kiện MIDI/bàn phím) sang ms của bài.
   * getOutputTimestamp cho biết mẫu âm nào đang phát ra loa tại một thời điểm performance,
   * nên phím bấm khớp với tiếng click nghe được sẽ khớp với đúng phách.
   */
  perfToSongMs(perfMs: number): number {
    const ts = this.ctx.getOutputTimestamp?.();
    let ctxTime: number;
    if (ts && ts.contextTime !== undefined && ts.performanceTime !== undefined && ts.performanceTime > 0) {
      ctxTime = ts.contextTime + (perfMs - ts.performanceTime) / 1000;
    } else {
      ctxTime = this.ctx.currentTime - (this.ctx.outputLatency || 0) + (perfMs - performance.now()) / 1000;
    }
    return (ctxTime - this.zero) * 1000;
  }

  /** Ngược lại: giờ AudioContext (giây) → mốc performance.now() lúc âm thanh đó ra loa (để hẹn giờ gửi MIDI Out). */
  ctxToPerfMs(ctxTime: number): number {
    const ts = this.ctx.getOutputTimestamp?.();
    if (ts && ts.contextTime !== undefined && ts.performanceTime !== undefined && ts.performanceTime > 0) {
      return ts.performanceTime + (ctxTime - ts.contextTime) * 1000;
    }
    return performance.now() + (ctxTime - this.ctx.currentTime + (this.ctx.outputLatency || 0)) * 1000;
  }
}

export type PlaybackOptions = {
  /** Phát tiếng nốt bằng Web Audio (mặc định có). Tiếng click luôn phát trên máy. */
  webAudioNotes?: boolean;
  /** Gửi nốt ra MIDI Out (nghe mẫu). */
  midiOut?: MidiOutSink | null;
};

export class Playback {
  private timer: ReturnType<typeof setInterval> | null = null;
  private idx = 0;
  /** Sự kiện đầu tiên chưa tới vị trí hiện tại (cho nháy nhịp trên màn hình). */
  private seen = 0;
  private readonly events: AudioEvent[];
  /** Note-off chờ gửi ra MIDI Out, cũng hẹn giờ theo lookahead để dừng là hủy được. */
  private midiOffs: { midi: number; at: number }[] = [];

  constructor(
    private readonly clock: SongClock,
    events: readonly AudioEvent[], // sắp theo ms
    private readonly opts: PlaybackOptions = {},
  ) {
    this.events = [...events];
  }

  /** Thêm sự kiện vào sau các sự kiện đã có (lặp đoạn: thêm vòng sau khi đang chạy). */
  append(events: readonly AudioEvent[]): void {
    this.events.push(...events);
  }

  /** Bắt đầu phát từ vị trí `fromMs` (bỏ qua sự kiện trước đó). */
  start(fromMs: number): void {
    this.stop();
    this.idx = this.events.findIndex((e) => e.ms >= fromMs);
    if (this.idx < 0) this.idx = this.events.length;
    this.seen = this.idx;
    this.tick();
    this.timer = setInterval(() => this.tick(), TICK_MS);
  }

  /**
   * Tiếng click vừa vang tới vị trí `nowMs` (ms theo đồng hồ bài) kể từ lần gọi trước, để nháy nhịp trên màn hình.
   * Không có, hoặc đã quá cũ (tab bị treo), thì null.
   */
  takeClick(nowMs: number): { accent: boolean } | null {
    let last: AudioEvent | null = null;
    while (this.seen < this.events.length && this.events[this.seen].ms <= nowMs) {
      const e = this.events[this.seen++];
      if (e.kind === 'click') last = e;
    }
    return last?.kind === 'click' && nowMs - last.ms < 150 ? { accent: last.accent } : null;
  }

  stop(): void {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    audioEngine.cancelScheduled();
    this.midiOffs = [];
    this.opts.midiOut?.allNotesOff();
  }

  private tick(): void {
    const ctx = this.clock.ctx;
    const horizon = ctx.currentTime + LOOKAHEAD_S;
    const out = this.opts.midiOut;
    if (out && this.midiOffs.length) {
      const due = this.midiOffs.filter((o) => o.at <= horizon);
      this.midiOffs = this.midiOffs.filter((o) => o.at > horizon);
      for (const o of due) out.noteOff(o.midi, this.clock.ctxToPerfMs(o.at));
    }
    while (this.idx < this.events.length) {
      const e = this.events[this.idx];
      const when = this.clock.ctxTime(e.ms);
      if (when > horizon) break;
      this.idx++;
      if (when < ctx.currentTime - 0.05) continue; // đã trễ (tab bị treo): bỏ qua
      const at = Math.max(when, ctx.currentTime);
      if (e.kind === 'click') {
        audioEngine.click(at, e.accent);
        continue;
      }
      const until = this.clock.ctxTime(e.endMs);
      if (this.opts.webAudioNotes !== false) audioEngine.scheduleNote(e.midi, e.velocity, at, until);
      if (out) {
        out.noteOn(e.midi, e.velocity, this.clock.ctxToPerfMs(at));
        this.midiOffs.push({ midi: e.midi, at: until });
      }
    }
  }
}
