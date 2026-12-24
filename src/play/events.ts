// Danh sách âm thanh cần phát cho một lượt chơi: tiếng đếm vào, metronome, các nốt app tự đánh, phần đệm (bản 2 người đàn).

import type { AudioEvent } from '../audio/playback.ts';
import {
  countInLabels,
  countInPulses,
  PULSE_BEATS,
  pulseGrid,
  pulseOf,
  quarterMs,
  type HandId,
  type Meter,
  type Timeline,
} from '../engine/timeline.ts';

export type EventOptions = {
  /** Tempo theo đơn vị phách của bài (pulse). */
  bpm: number;
  /** Tay app tự đánh. */
  autoHands: ReadonlySet<HandId>;
  metronome: boolean;
  countIn: boolean;
  /** Đánh phần của Thầy (bản 2 người đàn). Mặc định có. */
  accompaniment?: boolean;
};

/** `meter`: nhịp, đơn vị phách và ô lấy đà (lặp đoạn truyền nhịp của đoạn). */
export function buildAudioEvents(meter: Meter, tl: Timeline, opts: EventOptions): AudioEvent[] {
  const pulse = pulseOf(meter);
  const beatMs = quarterMs(opts.bpm, pulse);
  const step = PULSE_BEATS[pulse];
  const events: AudioEvent[] = [];
  if (opts.countIn) {
    const labels = countInLabels(meter);
    labels.forEach((label, i) => {
      events.push({ kind: 'click', ms: (i - labels.length) * step * beatMs, accent: label === 1 });
    });
  }
  if (opts.metronome) {
    for (const c of pulseGrid({ played: tl.played, pulse })) events.push({ kind: 'click', ms: c.beat * beatMs, accent: c.label === 1 });
  }
  for (const e of tl.expected) {
    if (!opts.autoHands.has(e.hand)) continue;
    events.push({ kind: 'note', ms: e.startBeat * beatMs, endMs: e.endBeat * beatMs - 20, midi: e.midi, velocity: 80 });
  }
  if (opts.accompaniment !== false) {
    for (const a of tl.accompaniment) {
      events.push({ kind: 'note', ms: a.startBeat * beatMs, endMs: a.endBeat * beatMs - 20, midi: a.midi, velocity: 70 });
    }
  }
  return events.sort((a, b) => a.ms - b.ms);
}

/** Thời gian đếm vào (ms). */
export function countInMs(meter: Meter, bpm: number): number {
  const pulse = pulseOf(meter);
  return countInPulses(meter) * PULSE_BEATS[pulse] * quarterMs(bpm, pulse);
}
