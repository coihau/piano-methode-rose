import { describe, expect, it } from 'vitest';
import { beatsPerMeasure, NotationError, parseDuet, parseLesson, parseVoice, voiceBeats } from './notation.ts';
import type { Lesson, Measure } from '../data/types.ts';

function lesson(patch: Partial<Lesson> = {}): Lesson {
  return {
    id: 'l1-p11-01',
    level: 1,
    page: 11,
    number: 1,
    title: 'Test',
    time: '4/4',
    key: 'C',
    staves: 'single',
    defaultBpm: 60,
    measures: [],
    systemBreaks: [1],
    ...patch,
  };
}

const measure = (rh: string, extra: Partial<Measure> = {}): Measure => ({ rh, ...extra });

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
    expect(parseVoice('C3/q@|5', 4)[0]).toMatchObject({ fingers: [undefined], fingersLh: [5] });
    const rest = parseVoice('C3/q@|5', 4)[0];
    expect(rest.kind === 'note' && rest.finger).toBeUndefined();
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

  it('đủ trường độ w. w h. h q. q 8. 8 16. 16 32', () => {
    const expected: [string, number][] = [
      ['w.', 6],
      ['w', 4],
      ['h.', 3],
      ['h', 2],
      ['q.', 1.5],
      ['q', 1],
      ['8.', 0.75],
      ['8', 0.5],
      ['16.', 0.375],
      ['16', 0.25],
      ['32', 0.125],
    ];
    for (const [d, beats] of expected) {
      const [it] = parseVoice(`C4/${d}`, 8);
      expect(it, d).toMatchObject({ kind: 'note', duration: d, beats });
    }
  });

  it('lặng thường R/… và lặng ẩn S/… (không vẽ, không chơi)', () => {
    expect(parseVoice('R/8 R/16 R/q.', 1)).toMatchObject([
      { kind: 'rest', duration: '8', beats: 0.5 },
      { kind: 'rest', duration: '16', beats: 0.25 },
      { kind: 'rest', duration: 'q.', beats: 1.5 },
    ]);
    const hidden = parseVoice('S/q S/h', 3);
    expect(hidden).toMatchObject([
      { kind: 'rest', duration: 'q', beats: 1, hidden: true },
      { kind: 'rest', duration: 'h', beats: 2, hidden: true },
    ]);
    expect('hidden' in parseVoice('R/q', 1)[0]).toBe(false);
    expect(() => parseVoice('S/q~', 1)).toThrow(NotationError);
  });

  it('hợp âm và số ngón theo từng cao độ, bỏ trống được', () => {
    expect(parseVoice('C4+E4+G4/q@1+3+5', 1)[0]).toMatchObject({
      pitches: ['C4', 'E4', 'G4'],
      midis: [60, 64, 67],
      fingers: [1, 3, 5],
      finger: 1,
      beats: 1,
    });
    expect(parseVoice('C4+E4+G4/q@1++5', 1)[0]).toMatchObject({ fingers: [1, undefined, 5] });
    expect(parseVoice('C4+E4/q@1+3|5+3', 1)[0]).toMatchObject({ fingers: [1, 3], fingersLh: [5, 3] });
    expect(() => parseVoice('C4+E4+G4/q@1+3', 1)).toThrow(NotationError);
  });

  it('cờ ! > * ^ _', () => {
    const [it] = parseVoice('C5/q!>*^_', 1);
    expect(it).toMatchObject({
      courtesy: true,
      articulations: ['accent', 'staccato', 'fermata', 'tenuto'],
    });
    expect(parseVoice('R/q^', 1)[0]).toMatchObject({ articulations: ['fermata'] });
    expect(() => parseVoice('R/q>', 1)).toThrow(NotationError);
  });

  it('dấu nối ~ trong cùng ô', () => {
    const [a, b] = parseVoice('C5/h~ C5/q', 3);
    expect(a).toMatchObject({ tie: true, tieStart: [true] });
    expect(b).toMatchObject({ tieEnd: [true] });
  });

  it('liên ba 3{…}: 3 nốt trong thời gian của 2', () => {
    const items = parseVoice('C5/q 3{D5/8 E5/8 F5/8} G5/q', 3);
    expect(items.map((i) => i.beats)).toEqual([1, 1 / 3, 1 / 3, 1 / 3, 1]);
    expect(items.slice(1, 4).map((i) => i.startBeat)).toEqual([1, 1 + 1 / 3, 1 + 2 / 3]);
    expect(items[1].tuplet).toEqual({ group: 0, index: 0, count: 3, actual: 3, normal: 2 });
    expect(items[3].tuplet).toEqual({ group: 0, index: 2, count: 3, actual: 3, normal: 2 });
    expect(Array.from(new Set(items.slice(1, 4).map((i) => i.tuplet!.group)))).toEqual([0]);
    expect(voiceBeats(items)).toBeCloseTo(3, 9);
    expect(() => parseVoice('3{C5/8 D5/8', 1)).toThrow(NotationError);
    expect(() => parseVoice('3{3{C5/8 D5/8 E5/8}}', 1)).toThrow(NotationError);
  });

  it('liên ba có dấu lặng', () => {
    const items = parseVoice('3{C5/8 R/8 E5/8}', 1);
    expect(items.map((i) => i.kind)).toEqual(['note', 'rest', 'note']);
    expect(voiceBeats(items)).toBeCloseTo(1, 9);
  });

  it('nốt hoa mỹ g…: không tính phách, không chấm', () => {
    const items = parseVoice('gD5/8 C5/q D5/q', 2);
    expect(items[0]).toMatchObject({ kind: 'note', grace: true, beats: 0, midi: 74, startBeat: 0 });
    expect(items[1]).toMatchObject({ kind: 'note', grace: false, beats: 1, startBeat: 0, midi: 72 });
    expect(items[2].startBeat).toBe(1);
    expect(voiceBeats(items)).toBe(2);
    expect(() => parseVoice('gD5/8~', 1)).toThrow(NotationError);
  });

  it('luyến lồng nhau và vắt qua ô', () => {
    const nested = parseVoice('(C5/q (D5/q) E5/q)', 3);
    expect(nested[0]).toMatchObject({ slurStart: true, slurEnd: false });
    expect(nested[1]).toMatchObject({ slurStart: true, slurEnd: true });
    expect(nested[2]).toMatchObject({ slurStart: false, slurEnd: true });
    const l = lesson({ systemBreaks: [2], measures: [measure('(C5/q D5/q E5/q F5/q)'), measure('G5/w)')] });
    const parsed = parseLesson(l);
    expect(parsed[0].rh[0].kind === 'note' && parsed[0].rh[0].slurStart).toBe(true);
    expect(parsed[1].rh[0].kind === 'note' && parsed[1].rh[0].slurEnd).toBe(true);
  });
});

describe('parseLesson (phiên bản 2)', () => {
  it('đổi nhịp, đổi giọng, đổi khóa, đổi single theo ô', () => {
    const l = lesson({
      time: '4/4',
      key: 'C',
      staves: 'single',
      systemBreaks: [6],
      measures: [
        measure('R/m', { time: '3/4' }),
        measure('R/m', { key: 'G' }),
        measure('R/m', { clef: { rh: 'bass' } }),
        measure('R/m', { single: { rh: 0, lh: null } }),
        measure('R/m'),
        measure('R/m', { single: { rh: null, lh: 0 } }),
      ],
    });
    const p = parseLesson(l);
    expect(p.map((m) => m.beats)).toEqual([3, 3, 3, 3, 3, 3]);
    expect(p.map((m) => m.time)).toEqual(['3/4', '3/4', '3/4', '3/4', '3/4', '3/4']);
    expect(p.map((m) => m.key)).toEqual(['C', 'G', 'G', 'G', 'G', 'G']);
    expect(p.map((m) => m.clefs.rh)).toEqual(['treble', 'treble', 'bass', 'bass', 'bass', 'bass']);
    expect(p.map((m) => m.single)).toEqual([
      { rh: 0, lh: -12 },
      { rh: 0, lh: -12 },
      { rh: 0, lh: -12 },
      { rh: 0, lh: null },
      { rh: 0, lh: null },
      { rh: null, lh: 0 },
    ]);
    expect(p.map((m) => m.singleDefault)).toEqual([true, true, true, false, false, false]);
  });

  it('đổi khóa giữa ô bằng %bass/%treble (giữ cho ô sau)', () => {
    const l = lesson({
      systemBreaks: [3],
      measures: [
        measure('C4/q %bass C3/q D3/q E3/q'),
        measure('C3/h E3/h'),
        measure('%treble C5/w', { clef: { rh: 'treble' } }),
      ],
    });
    const p = parseLesson(l);
    expect(p[0].clefs.rh).toBe('treble');
    expect(p[0].rh[1].clefChange).toBe('bass');
    expect(p[0].rh[0].clefChange).toBeUndefined();
    expect(p[1].clefs.rh).toBe('bass');
    expect(p[1].rh[0].clefChange).toBeUndefined();
    expect(p[2].clefs.rh).toBe('treble');
  });

  it('ô lấy đà và partialLastBeats', () => {
    const l = lesson({
      time: '2/4',
      pickupBeats: 1,
      partialLastBeats: 1,
      systemBreaks: [2],
      measures: [measure('C4/q'), measure('C4/h'), measure('C4/q')],
    });
    const p = parseLesson(l);
    expect(p.map((m) => [m.number, m.beats])).toEqual([
      [0, 1],
      [1, 2],
      [2, 1],
    ]);
  });

  it('bè thứ hai rh2/lh2 với lặng ẩn S/…', () => {
    const l = lesson({
      staves: 'grand',
      systemBreaks: [2],
      measures: [
        measure('S/w', { rh2: 'C5/w@1~', lh: 'R/w', lh2: 'G3/w@5~' }),
        measure('C5/w', { rh2: 'C5/w', lh: 'R/w', lh2: 'G3/w' }),
      ],
    });
    const p = parseLesson(l);
    expect(p[0].rh).toMatchObject([{ kind: 'rest', hidden: true }]);
    expect(p[0].rh2).toMatchObject([{ kind: 'note', midi: 72, finger: 1, tie: true, tieStart: [true] }]);
    expect(p[0].lh2).toMatchObject([{ kind: 'note', midi: 55, finger: 5, tie: true, tieStart: [true] }]);
    expect(p[1].rh2[0]).toMatchObject({ tieEnd: [true] });
    expect(p[1].lh2[0]).toMatchObject({ tieEnd: [true] });
  });

  it('dấu nối qua vạch nhịp, kể cả hợp âm đảo thứ tự và bỏ qua nốt hoa mỹ', () => {
    const l = lesson({
      staves: 'grand',
      systemBreaks: [5],
      measures: [
        measure('C5/h~', { lh: 'C4+E4/h~' }),
        measure('C5/h', { lh: 'E4+C4/h' }),
        measure('C5/q~', { lh: 'A3+D4/h~' }),
        measure('gD5/8 C5/q. R/8', { lh: 'A3+C#4/h' }),
        measure('C5/w', { lh: 'R/w' }),
      ],
    });
    const p = parseLesson(l);
    expect(p[0].rh[0]).toMatchObject({ tieStart: [true] });
    expect(p[1].rh[0]).toMatchObject({ tieEnd: [true] });
    expect(p[2].rh[0]).toMatchObject({ tie: true, tieStart: [true] });
    expect(p[3].rh[1]).toMatchObject({ midi: 72, tieEnd: [true] });
    expect(p[0].lh[0]).toMatchObject({ tieStart: [true, true] });
    expect(p[1].lh[0]).toMatchObject({ tieEnd: [true, true] });
    expect(p[2].lh[0]).toMatchObject({ pitches: ['A3', 'D4'], tieStart: [true, false] });
    expect(p[3].lh[0]).toMatchObject({ tieEnd: [true, false] });
  });

  it('dấu nối không khớp cao độ thì không nối', () => {
    const l = lesson({ systemBreaks: [2], measures: [measure('C5/h~'), measure('D5/h')] });
    const p = parseLesson(l);
    expect(p[0].rh[0]).toMatchObject({ tie: true, tieStart: [false] });
    expect(p[1].rh[0]).toMatchObject({ tieEnd: [false] });
  });

  it('hiệu lực khóa theo khuông và khuông đơn dùng khóa rh', () => {
    const l = lesson({
      staves: 'single',
      clefs: { rh: 'bass' },
      systemBreaks: [1],
      measures: [measure('C3/w')],
    });
    expect(parseLesson(l)[0].clefs).toEqual({ rh: 'bass', lh: 'bass' });
  });

  it('beatsPerMeasure', () => {
    expect(beatsPerMeasure('4/4')).toBe(4);
    expect(beatsPerMeasure('6/8')).toBe(3);
    expect(beatsPerMeasure('3/8')).toBe(1.5);
    expect(beatsPerMeasure('2/2')).toBe(4);
    expect(beatsPerMeasure('3/2')).toBe(6);
  });
});

describe('parseDuet', () => {
  it('đọc phần Thầy song song, kế thừa nhịp/giọng của bài', () => {
    const l = lesson({
      kind: 'duet',
      staves: 'single',
      systemBreaks: [2],
      measures: [measure('C5/q D5/q'), measure('E5/q F5/q', { key: 'G' })],
      duet: {
        label: 'Thầy',
        studentLabel: 'Trò',
        staves: 'grand',
        measures: [{ rh: 'C4+E4/q G3/q', lh: 'C3/h' }, { rh: 'G4/q F4/q', lh: 'G2/h' }],
      },
    });
    const d = parseDuet(l)!;
    expect(d).toHaveLength(2);
    expect(d[0].rh).toHaveLength(2);
    expect(d[0].lh).toHaveLength(1);
    expect(d[0].key).toBe('C');
    expect(d[1].key).toBe('G');
    expect(d.map((m) => m.time)).toEqual(['4/4', '4/4']);
    expect(parseDuet(lesson())).toBeNull();
  });
});
