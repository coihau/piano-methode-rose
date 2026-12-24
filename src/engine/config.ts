// Mọi ngưỡng chấm điểm ở một chỗ (đặc tả mục 8).

import type { Difficulty } from '../data/types.ts';

/** Mức cửa sổ "đúng nhịp" theo độ khó (ms). */
export const TIMING_WINDOW_MS: Record<Difficulty, number> = {
  easy: 250,
  medium: 180,
  hard: 110,
};

/** W không vượt quá tỉ lệ này của độ dài một phách. */
export const TIMING_WINDOW_MAX_BEAT_FRACTION = 0.4;

/** W = min(mức, 40% phách). Lệch ≤ W là đúng nhịp; W–2W là sớm/muộn. */
export function timingWindowMs(difficulty: Difficulty, bpm: number): number {
  const beatMs = 60000 / bpm;
  return Math.min(TIMING_WINDOW_MS[difficulty], TIMING_WINDOW_MAX_BEAT_FRACTION * beatMs);
}

/** Nhả sớm hơn điểm kết thúc quá max(150 ms, 25% trường độ) là "ngắn". */
export const SHORT_MIN_MS = 150;
export const SHORT_DURATION_FRACTION = 0.25;

/** Giữ quá điểm kết thúc hơn max(200 ms, 30% phách) là "dài" (không áp dụng nốt cuối bài). */
export const LONG_MIN_MS = 200;
export const LONG_BEAT_FRACTION = 0.3;

export const SCORE_PITCH_ON_TIME = 0.7;
export const SCORE_PITCH_EARLY_LATE = 0.4;
export const SCORE_DURATION_OK = 0.3;
export const PENALTY_EXTRA_NOTE = 0.5;

export const BPM_MIN = 40;
export const BPM_MAX = 160;

/** Tempo tăng dần: bắt đầu ở 60% tempo gợi ý của bài, mỗi lần đạt từ 90 điểm thì tăng 5% (ít nhất 2), tới tempo gợi ý. */
export const TEMPO_RAMP_START = 0.6;
export const TEMPO_RAMP_STEP = 0.05;
export const TEMPO_RAMP_MIN_STEP_BPM = 2;
export const TEMPO_RAMP_MIN_SCORE = 90;

export function rampStartBpm(target: number): number {
  return Math.min(BPM_MAX, Math.max(BPM_MIN, Math.round(target * TEMPO_RAMP_START)));
}

/** Tempo lần sau khi đạt đủ điểm; null nếu đã tới (hoặc vượt) tempo gợi ý. */
export function nextRampBpm(bpm: number, target: number): number | null {
  if (bpm >= target) return null;
  return Math.min(target, Math.max(bpm + TEMPO_RAMP_MIN_STEP_BPM, Math.round(bpm * (1 + TEMPO_RAMP_STEP))));
}
