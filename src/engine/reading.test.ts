import { describe, expect, it } from 'vitest';
import { betterReading, judgeReading, pickQuestion, readingPool, summarizeReading } from './reading.ts';

describe('Luyện đọc nốt', () => {
  it('tầm nốt theo trình độ 3, Fa thăng khi bật', () => {
    expect(readingPool('treble', false)[0]).toBe(60);
    expect(readingPool('treble', false).at(-1)).toBe(81);
    expect(readingPool('bass', false)).toEqual([43, 45, 47, 48, 50, 52, 53, 55, 57, 59, 60]);
    expect(readingPool('bass', true)).toContain(42);
    expect(readingPool('treble', true).filter((m) => m % 12 === 6)).toEqual([66, 78]);
  });

  it('không hỏi lại đúng nốt vừa hỏi', () => {
    let prev = pickQuestion({ clef: 'treble', sharps: false }, null, () => 0);
    for (let i = 0; i < 50; i++) {
      const q = pickQuestion({ clef: 'treble', sharps: false }, prev, () => 0);
      expect(q.midi).not.toBe(prev.midi);
      prev = q;
    }
  });

  it('cả hai khóa: chọn khóa ngẫu nhiên', () => {
    expect(pickQuestion({ clef: 'both', sharps: false }, null, () => 0.1).clef).toBe('treble');
    expect(pickQuestion({ clef: 'both', sharps: false }, null, () => 0.9).clef).toBe('bass');
  });

  it('chấm: đúng, đúng tên sai quãng tám, sai', () => {
    expect(judgeReading(67, 67)).toBe('right');
    expect(judgeReading(67, 55)).toBe('octave');
    expect(judgeReading(67, 79)).toBe('octave');
    expect(judgeReading(67, 69)).toBe('wrong');
  });

  it('tổng kết lượt và so kỷ lục', () => {
    const s = summarizeReading([
      { midi: 60, clef: 'treble', wrongTries: 0, ms: 1000 },
      { midi: 62, clef: 'treble', wrongTries: 2, ms: 4000 },
      { midi: 60, clef: 'treble', wrongTries: 1, ms: 3000 },
    ]);
    expect(s).toEqual({ total: 3, firstTry: 1, avgMs: 8000 / 3, missed: [{ midi: 62, count: 2 }, { midi: 60, count: 1 }] });
    expect(betterReading({ firstTry: 18, avgMs: 2000 }, { firstTry: 17, avgMs: 1000 })).toBe(true);
    expect(betterReading({ firstTry: 18, avgMs: 2000 }, { firstTry: 18, avgMs: 1900 })).toBe(false);
    expect(betterReading({ firstTry: 1, avgMs: 1 })).toBe(true);
  });
});
