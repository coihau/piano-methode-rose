import { describe, expect, it } from 'vitest';
import { splitSystemSpan, voltaLabel } from './sheetSigns.ts';

describe('sheetSigns', () => {
  it('nhãn khung volta theo số lượt', () => {
    expect(voltaLabel([1])).toBe('1.');
    expect(voltaLabel([2])).toBe('2.');
    expect(voltaLabel([2, 1, 2])).toBe('1, 2.');
  });

  it('chia hairpin theo dòng nhạc', () => {
    const bounds = (s: number) => (s === 0 ? { x0: 30, x1: 500 } : s === 1 ? { x0: 30, x1: 480 } : undefined);
    expect(splitSystemSpan(0, 100, 0, 220, bounds)).toEqual([{ system: 0, x1: 100, x2: 220 }]);
    expect(splitSystemSpan(0, 400, 1, 140, bounds)).toEqual([
      { system: 0, x1: 400, x2: 500 },
      { system: 1, x1: 30, x2: 140 },
    ]);
    expect(splitSystemSpan(1, 300, 0, 100, bounds)).toEqual([]);
    expect(splitSystemSpan(0, 200, 0, 100, bounds)).toEqual([]);
  });
});
