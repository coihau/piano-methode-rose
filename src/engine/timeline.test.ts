import { describe, expect, it } from 'vitest';
import { measurePlayOrder } from './timeline.ts';

/** "1 2 3 1' 2'": dấu ' đánh dấu lượt thứ hai trở đi. */
const seq = (l: Parameters<typeof measurePlayOrder>[0]) =>
  measurePlayOrder(l)
    .map((p) => String(p.measure) + "'".repeat(p.pass - 1))
    .join(' ');

describe('measurePlayOrder', () => {
  it('không lặp', () => {
    expect(seq({ systemBreaks: [3] })).toBe('1 2 3');
  });

  it('lặp cả bài', () => {
    expect(seq({ systemBreaks: [3], repeatEnd: [3] })).toBe("1 2 3 1' 2' 3'");
  });

  it('lặp ô 1–4 rồi ô 5 (trang 30 bài 1)', () => {
    expect(seq({ systemBreaks: [5], repeatEnd: [4] })).toBe("1 2 3 4 1' 2' 3' 4' 5");
  });

  it('hai đoạn lặp (trang 30 bài 5)', () => {
    const order = measurePlayOrder({ systemBreaks: [8, 8], repeatStart: [9], repeatEnd: [8, 16] });
    expect(order.map((p) => p.measure)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 9, 10, 11, 12, 13, 14, 15, 16,
    ]);
  });

  it('D.C. al FIN', () => {
    expect(seq({ systemBreaks: [2, 2], fine: 2, daCapo: 4 })).toBe("1 2 3 4 1' 2'");
  });

  it('ô lấy đà là ô 0', () => {
    expect(seq({ systemBreaks: [2], pickupBeats: 2 })).toBe('0 1 2');
  });
});
