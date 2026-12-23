import { describe, expect, it } from 'vitest';
import { NotationError, parseVoice } from './notation.ts';

describe('parseVoice', () => {
  it('nốt, trường độ, ngón, luyến', () => {
    const items = parseVoice('(C5/q@1 D5/h.@2 E5/q)', 4);
    expect(items).toMatchObject([
      { kind: 'note', midi: 72, beats: 1, startBeat: 0, finger: 1, slurStart: true, slurEnd: false },
      { kind: 'note', midi: 74, beats: 3, startBeat: 1, finger: 2 },
      { kind: 'note', midi: 76, beats: 1, startBeat: 4, slurEnd: true },
    ]);
  });

  it('số ngón hai tay của khuông đơn', () => {
    expect(parseVoice('G5/q@5|1', 4)[0]).toMatchObject({ finger: 5, fingerLh: 1 });
  });

  it('dấu lặng; R/m là lặng cả ô theo số phách của ô', () => {
    expect(parseVoice('R/m', 3)).toEqual([{ kind: 'rest', duration: 'm', beats: 3, startBeat: 0 }]);
    expect(parseVoice('R/m', 2)[0].beats).toBe(2);
    expect(parseVoice('R/q R/h C5/q', 4).map((i) => i.startBeat)).toEqual([0, 1, 3]);
  });

  it('dấu thăng nhắc và cao độ có thăng', () => {
    expect(parseVoice('F#4/h!@3', 4)[0]).toMatchObject({ midi: 66, courtesy: true, finger: 3 });
  });

  it('luyến viết tách bằng dấu cách', () => {
    const items = parseVoice('( C5/q D5/q )', 2);
    expect(items[0]).toMatchObject({ slurStart: true });
    expect(items[1]).toMatchObject({ slurEnd: true });
  });

  it('báo lỗi cú pháp', () => {
    expect(() => parseVoice('C5/x', 4)).toThrow(NotationError);
    expect(() => parseVoice('C5/m', 4)).toThrow(NotationError);
    expect(() => parseVoice('R/q@1', 4)).toThrow(NotationError);
    expect(() => parseVoice('H5/q', 4)).toThrow(NotationError);
  });
});
