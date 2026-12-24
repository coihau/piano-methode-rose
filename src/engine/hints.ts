// Nốt gợi ý trên bàn phím ở chế độ theo tempo.

import type { ExpectedNote, HandId } from './timeline.ts';

/** Nốt vừa tới lúc bấm vẫn được gợi ý thêm chừng này phách cho kịp nhìn. */
export const HINT_KEEP_BEATS = 0.15;

/** Với mỗi tay được chấm: các nốt ở thời điểm gần nhất chưa qua (tính tới phách `beat`). */
export function upcomingNotes(expected: readonly ExpectedNote[], hands: ReadonlySet<HandId>, beat: number): ExpectedNote[] {
  const out: ExpectedNote[] = [];
  for (const hand of hands) {
    let at: number | null = null;
    for (const e of expected) {
      if (e.hand !== hand) continue;
      if (at === null) {
        if (e.startBeat <= beat - HINT_KEEP_BEATS) continue;
        at = e.startBeat;
      }
      if (e.startBeat > at + 1e-6) break;
      out.push(e);
    }
  }
  return out;
}
