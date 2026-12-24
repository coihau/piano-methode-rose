import type { Lesson } from '../data/types.ts';
import { nextRampBpm, rampStartBpm, TEMPO_RAMP_MIN_SCORE } from '../engine/config.ts';
import { getLastBpm, setLastBpm } from '../storage/storage.ts';

/** Tempo khi mở bài: lần trước bạn đặt; chưa có thì tempo gợi ý (bật tempo tăng dần thì 60% tempo gợi ý). */
export function initialBpm(lesson: Lesson, tempoRamp: boolean): number {
  return getLastBpm(lesson.id) ?? (tempoRamp ? rampStartBpm(lesson.defaultBpm) : lesson.defaultBpm);
}

export type RampOutcome = { bpm: number; target: number; next: number | null; passed: boolean };

/** Tempo tăng dần sau một lượt theo tempo: đạt đủ điểm thì lưu tempo mới cho lần sau. */
export function applyTempoRamp(lesson: Lesson, bpm: number, score: number): RampOutcome {
  const target = lesson.defaultBpm;
  const passed = score >= TEMPO_RAMP_MIN_SCORE;
  const next = passed ? nextRampBpm(bpm, target) : null;
  if (next !== null) setLastBpm(lesson.id, next);
  return { bpm, target, next, passed };
}
