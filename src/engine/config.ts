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
