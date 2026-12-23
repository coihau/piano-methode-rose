// Thứ tự chơi các ô nhịp: dấu lặp, D.C., FIN và ô lấy đà. Thuần TS.

import type { Lesson } from '../data/types.ts';

export type PlayedMeasure = {
  /** Số ô viết trong sách, đánh từ 1; ô lấy đà là 0. */
  measure: number;
  /** Lượt thứ mấy đi qua ô này (1, 2…). */
  pass: number;
};

type RepeatInfo = Pick<Lesson, 'pickupBeats' | 'repeatStart' | 'repeatEnd' | 'fine' | 'daCapo'> & {
  systemBreaks: number[];
};

/** Ô bắt đầu của đoạn lặp kết thúc ở ô `end`: dấu mở lặp gần nhất phía trước, nếu không có thì ngay sau dấu kết lặp trước đó (hoặc đầu bài). */
function repeatStartFor(end: number, starts: number[], ends: number[]): number {
  const prevEnd = Math.max(0, ...ends.filter((e) => e < end));
  const candidates = starts.filter((s) => s <= end && s > prevEnd);
  return candidates.length ? Math.max(...candidates) : prevEnd + 1;
}

export function measurePlayOrder(lesson: RepeatInfo): PlayedMeasure[] {
  const total = lesson.systemBreaks.reduce((a, b) => a + b, 0);
  const starts = lesson.repeatStart ?? [];
  const ends = lesson.repeatEnd ?? [];
  const order: PlayedMeasure[] = [];
  const passes = new Map<number, number>();
  const takenRepeats = new Set<number>();
  let dcTaken = false;

  if (lesson.pickupBeats) order.push({ measure: 0, pass: 1 });

  let m = 1;
  while (m <= total) {
    const pass = (passes.get(m) ?? 0) + 1;
    passes.set(m, pass);
    order.push({ measure: m, pass });
    if (order.length > 10 * total + 10) throw new Error('Vòng lặp vô hạn khi tính thứ tự ô');

    if (dcTaken && lesson.fine === m) break;
    // Sau D.C. không lặp lại các đoạn có dấu lặp (quy ước thông thường).
    if (!dcTaken && ends.includes(m) && !takenRepeats.has(m)) {
      takenRepeats.add(m);
      m = repeatStartFor(m, starts, ends);
      continue;
    }
    if (!dcTaken && lesson.daCapo === m) {
      dcTaken = true;
      m = 1;
      continue;
    }
    m++;
  }
  return order;
}

/** Số ô chơi (không tính ô lấy đà). */
export function playedMeasureCount(lesson: RepeatInfo): number {
  return measurePlayOrder(lesson).filter((p) => p.measure > 0).length;
}
