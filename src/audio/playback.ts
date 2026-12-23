// Lên lịch âm thanh theo đồng hồ AudioContext (lookahead scheduler): timer 25 ms chỉ để "thức dậy",
// mọi âm thanh được hẹn giờ chính xác bằng thời gian của AudioContext, không dựa vào setInterval để giữ nhịp.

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
}

export class Playback {
  private timer: ReturnType<typeof setInterval> | null = null;
  private idx = 0;

  constructor(
    private readonly clock: SongClock,
    private readonly events: readonly AudioEvent[], // sắp theo ms
  ) {}

  /** Bắt đầu phát từ vị trí `fromMs` (bỏ qua sự kiện trước đó). */
  start(fromMs: number): void {
    this.stop();
    this.idx = this.events.findIndex((e) => e.ms >= fromMs);
    if (this.idx < 0) this.idx = this.events.length;
    this.tick();
    this.timer = setInterval(() => this.tick(), TICK_MS);
  }

  stop(): void {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    audioEngine.cancelScheduled();
  }

  private tick(): void {
    const ctx = this.clock.ctx;
    const horizon = ctx.currentTime + LOOKAHEAD_S;
    while (this.idx < this.events.length) {
      const e = this.events[this.idx];
      const when = this.clock.ctxTime(e.ms);
      if (when > horizon) break;
      this.idx++;
      if (when < ctx.currentTime - 0.05) continue; // đã trễ (tab bị treo): bỏ qua
      const at = Math.max(when, ctx.currentTime);
      if (e.kind === 'click') audioEngine.click(at, e.accent);
      else audioEngine.scheduleNote(e.midi, e.velocity, at, this.clock.ctxTime(e.endMs));
    }
  }
}
