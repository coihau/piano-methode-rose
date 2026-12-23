// Tính điểm (đặc tả mục 8). Thuần TS.

import {
  PENALTY_EXTRA_NOTE,
  SCORE_DURATION_OK,
  SCORE_PITCH_EARLY_LATE,
  SCORE_PITCH_ON_TIME,
} from './config.ts';
import type { NoteResult, StrayPress } from './matcher.ts';

export type ScoreSummary = {
  /** 0–100. */
  score: number;
  /** Số nốt phải bấm (mọi lượt lặp). */
  total: number;
  hits: number;
  onTime: number;
  durationOk: number;
  missed: number;
  wrong: number;
  extras: number;
  /** Tỉ lệ 0–1: cao độ = ghép được / N; nhịp và trường độ tính trên số nốt ghép được. */
  pitchRate: number;
  rhythmRate: number;
  durationRate: number;
};

export function notePoints(r: NoteResult): number {
  if (r.status !== 'hit') return 0;
  const pitch = r.timing === 'on-time' ? SCORE_PITCH_ON_TIME : SCORE_PITCH_EARLY_LATE;
  return pitch + (r.release === 'ok' ? SCORE_DURATION_OK : 0);
}

export function computeScore(results: readonly NoteResult[], strays: readonly StrayPress[]): ScoreSummary {
  const total = results.length;
  const hits = results.filter((r) => r.status === 'hit');
  const extras = strays.filter((s) => s.kind === 'extra').length;
  const points = results.reduce((sum, r) => sum + notePoints(r), 0);
  const raw = Math.max(0, points - PENALTY_EXTRA_NOTE * extras);
  const onTime = hits.filter((r) => r.timing === 'on-time').length;
  const durationOk = hits.filter((r) => r.release === 'ok').length;
  return {
    score: total ? Math.round((100 * raw) / total) : 0,
    total,
    hits: hits.length,
    onTime,
    durationOk,
    missed: results.filter((r) => r.status === 'missed').length,
    wrong: results.filter((r) => r.status === 'wrong').length,
    extras,
    pitchRate: total ? hits.length / total : 0,
    rhythmRate: hits.length ? onTime / hits.length : 0,
    durationRate: hits.length ? durationOk / hits.length : 0,
  };
}
