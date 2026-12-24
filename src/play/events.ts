// Danh sách âm thanh cần phát cho một lượt chơi: tiếng đếm vào, metronome, các nốt app tự đánh.

import type { AudioEvent } from '../audio/playback.ts';
import type { Lesson } from '../data/types.ts';
import { beatLabel, countInLabels, type HandId, type Timeline } from '../engine/timeline.ts';

export type EventOptions = {
  bpm: number;
  /** Tay app tự đánh. */
  autoHands: ReadonlySet<HandId>;
  metronome: boolean;
  countIn: boolean;
};

/** `lesson`: chỉ cần nhịp và ô lấy đà (lặp đoạn truyền nhịp của đoạn). */
export function buildAudioEvents(lesson: Pick<Lesson, 'time' | 'pickupBeats'>, tl: Timeline, opts: EventOptions): AudioEvent[] {
  const beatMs = 60000 / opts.bpm;
  const events: AudioEvent[] = [];
  if (opts.countIn) {
    const labels = countInLabels(lesson);
    labels.forEach((label, i) => {
      events.push({ kind: 'click', ms: (i - labels.length) * beatMs, accent: label === 1 });
    });
  }
  if (opts.metronome) {
    for (let b = 0; b < tl.totalBeats; b++) {
      events.push({ kind: 'click', ms: b * beatMs, accent: beatLabel(lesson, b) === 1 });
    }
  }
  for (const e of tl.expected) {
    if (!opts.autoHands.has(e.hand)) continue;
    events.push({ kind: 'note', ms: e.startBeat * beatMs, endMs: e.endBeat * beatMs - 20, midi: e.midi, velocity: 80 });
  }
  return events.sort((a, b) => a.ms - b.ms);
}

/** Thời gian đếm vào (ms). */
export function countInMs(lesson: Lesson, bpm: number): number {
  return countInLabels(lesson).length * (60000 / bpm);
}
