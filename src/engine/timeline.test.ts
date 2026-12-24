import { describe, expect, it } from 'vitest';
import { buildTimeline, measurePlayOrder, playedMeasureCount } from './timeline.ts';
import {
  beatLabel,
  countInBeats,
  countInLabels,
  countInPulses,
  PULSE_BEATS,
  pulseGrid,
  pulseOf,
  quarterMs,
} from './timeline.ts';
import { buildAudioEvents, countInMs } from '../play/events.ts';
import type { Lesson, Measure } from '../data/types.ts';

/** "1 2 3 1' 2'": dấu ' đánh dấu lượt thứ hai trở đi. */
const seq = (l: Parameters<typeof measurePlayOrder>[0]) =>
  measurePlayOrder(l)
    .map((p) => String(p.measure) + "'".repeat(p.pass - 1))
    .join(' ');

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

const m = (rh: string, extra: Partial<Measure> = {}): Measure => ({ rh, ...extra });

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

  it('repeatTimes: "4 lần"', () => {
    expect(seq({ systemBreaks: [3], repeatEnd: [3], repeatTimes: { 3: 4 } })).toBe(
      "1 2 3 1' 2' 3' 1'' 2'' 3'' 1''' 2''' 3'''",
    );
  });

  it('lặp về đầu bài có lấy đà: chơi lại cả ô lấy đà', () => {
    expect(seq({ systemBreaks: [2], pickupBeats: 1, repeatEnd: [2] })).toBe("0 1 2 0' 1' 2'");
  });

  it('có repeatStart tường minh thì lấy đà không lặp lại', () => {
    expect(seq({ systemBreaks: [2], pickupBeats: 1, repeatStart: [1], repeatEnd: [2] })).toBe("0 1 2 1' 2'");
  });

  it('volta 1./2. theo passes', () => {
    expect(
      seq({
        systemBreaks: [4],
        repeatEnd: [2],
        volta: [
          { measures: [2], passes: [1] },
          { measures: [3], passes: [2] },
        ],
      }),
    ).toBe("1 2 1' 3 4");
  });

  it('volta nhiều ô trong một khung', () => {
    expect(
      seq({
        systemBreaks: [8],
        repeatStart: [1],
        repeatEnd: [6],
        volta: [
          { measures: [5, 6], passes: [1] },
          { measures: [7], passes: [2] },
        ],
      }),
    ).toBe("1 2 3 4 5 6 1' 2' 3' 4' 7 8");
  });

  it('volta + repeatTimes tường minh 2 lần', () => {
    expect(
      seq({
        systemBreaks: [4],
        repeatEnd: [2],
        repeatTimes: { 2: 2 },
        volta: [
          { measures: [2], passes: [1] },
          { measures: [3], passes: [2] },
        ],
      }),
    ).toBe("1 2 1' 3 4");
  });

  it('D.S. al Fine', () => {
    expect(seq({ systemBreaks: [4], fine: 2, segno: 1, dalSegno: 4 })).toBe("1 2 3 4 1' 2'");
  });

  it('D.S. al Coda', () => {
    expect(seq({ systemBreaks: [8], segno: 1, toCoda: 4, dalSegno: 6, coda: 7 })).toBe(
      "1 2 3 4 5 6 1' 2' 3' 4' 7 8",
    );
  });

  it('D.C. al Coda', () => {
    expect(seq({ systemBreaks: [6], daCapo: 5, toCoda: 3, coda: 6 })).toBe("1 2 3 4 5 1' 2' 3' 6");
  });

  it('D.C. không lặp lại đoạn có dấu lặp, chỉ chơi khung volta cuối', () => {
    expect(
      seq({
        systemBreaks: [4],
        repeatEnd: [2],
        daCapo: 4,
        volta: [
          { measures: [2], passes: [1] },
          { measures: [3], passes: [2] },
        ],
      }),
    ).toBe("1 2 1' 3 4 1'' 3' 4'");
  });

  it('playedMeasureCount không tính ô lấy đà', () => {
    expect(playedMeasureCount({ systemBreaks: [2], pickupBeats: 1, repeatEnd: [2] })).toBe(4);
    expect(playedMeasureCount({ systemBreaks: [3], repeatEnd: [3], repeatTimes: { 3: 4 } })).toBe(12);
  });
});

describe('buildTimeline', () => {
  const opts = { singleStaffLhOctaves: 1 as const };

  it('khuông đơn mặc định: tay trái thấp hơn theo tùy chọn 1/2 quãng tám', () => {
    const l = lesson({
      time: '2/4',
      systemBreaks: [2],
      measures: [m('C5/q@1|5 D5/q@2|4'), m('C5/h@3|2')],
    });
    const t1 = buildTimeline(l, opts);
    expect(t1.expected.map((e) => [e.hand, e.midi, e.finger])).toEqual([
      ['rh', 72, 1],
      ['lh', 60, 5],
      ['rh', 74, 2],
      ['lh', 62, 4],
      ['rh', 72, 3],
      ['lh', 60, 2],
    ]);
    const t2 = buildTimeline(l, { singleStaffLhOctaves: 2 });
    expect(t2.expected.filter((e) => e.hand === 'lh').map((e) => e.midi)).toEqual([48, 50, 48]);
    expect(t1.totalBeats).toBe(4);
    expect(t1.beatsPerMeasure).toBe(2);
    expect(t1.pulse).toBe('q');
  });

  it('single theo ô: đổi tay giữa bài, chỉ tay đang chọn', () => {
    const l = lesson({
      time: '2/4',
      staves: 'single',
      systemBreaks: [2],
      measures: [
        m('C5/q@1 D5/q@2', { single: { rh: 0, lh: null } }),
        m('C4/h@|5', { single: { rh: null, lh: 0 } }),
      ],
    });
    const tl = buildTimeline(l, opts);
    expect(tl.expected.map((e) => [e.hand, e.midi, e.finger])).toEqual([
      ['rh', 72, 1],
      ['rh', 74, 2],
      ['lh', 60, 5],
    ]);
  });

  it('single lệch quãng tám: {rh:12, lh:0} đánh cả hai tay', () => {
    const l = lesson({
      time: '2/4',
      staves: 'single',
      single: { rh: 12, lh: 0 },
      systemBreaks: [1],
      measures: [m('C5/q@1|5 D5/q@2|4')],
    });
    const tl = buildTimeline(l, opts);
    expect(tl.expected.map((e) => [e.hand, e.midi, e.finger])).toEqual([
      ['rh', 84, 1],
      ['lh', 72, 5],
      ['rh', 86, 2],
      ['lh', 74, 4],
    ]);
  });

  it('hợp âm: mỗi cao độ một nốt; nốt hoa mỹ và lặng (kể cả lặng ẩn) không sinh nốt', () => {
    const l = lesson({
      time: '2/4',
      staves: 'single',
      single: { rh: 0, lh: null },
      systemBreaks: [2],
      measures: [m('gD5/8 C4+E4/q R/8 S/8'), m('R/h')],
    });
    const tl = buildTimeline(l, opts);
    expect(tl.expected).toHaveLength(2);
    expect(tl.expected.map((e) => [e.noteId, e.head, e.midi, e.hand, e.startBeat, e.endBeat])).toEqual([
      ['m1-rh-1', 0, 60, 'rh', 0, 1],
      ['m1-rh-1', 1, 64, 'rh', 0, 1],
    ]);
  });

  it('dấu nối qua vạch: nốt đầu kéo tới hết chuỗi, nốt sau không bấm lại', () => {
    const l = lesson({
      time: '2/4',
      staves: 'single',
      single: { rh: 0, lh: null },
      systemBreaks: [2],
      measures: [m('C5/h~'), m('C5/h')],
    });
    const tl = buildTimeline(l, opts);
    expect(tl.expected).toHaveLength(1);
    expect(tl.expected[0]).toMatchObject({
      noteId: 'm1-rh-0',
      midi: 72,
      startBeat: 0,
      endBeat: 4,
      tied: ['m2-rh-0'],
      isLast: true,
    });
  });

  it('dấu nối chỉ một số cao độ của hợp âm', () => {
    const l = lesson({
      time: '2/4',
      staves: 'grand',
      systemBreaks: [2],
      measures: [m('R/h', { lh: 'A3+D4/h~' }), m('R/h', { lh: 'A3+C#4/h' })],
    });
    const tl = buildTimeline(l, opts);
    const byMidi = new Map(tl.expected.map((e) => [e.midi, e]));
    expect(byMidi.get(57)).toMatchObject({ startBeat: 0, endBeat: 4, tied: ['m2-lh-0'] });
    expect(byMidi.get(62)).toMatchObject({ startBeat: 0, endBeat: 2 });
    expect(byMidi.get(62)!.tied).toBeUndefined();
    expect(byMidi.get(61)).toMatchObject({ startBeat: 2, endBeat: 4, measure: 2 });
    expect(tl.expected).toHaveLength(3);
  });

  it('hai bè rh2/lh2 cùng khuông', () => {
    const l = lesson({
      time: '4/4',
      staves: 'grand',
      systemBreaks: [1],
      measures: [m('S/w', { rh2: 'C5/w', lh: 'C3/w', lh2: 'G3/w' })],
    });
    const tl = buildTimeline(l, opts);
    expect(tl.expected.map((e) => [e.voice, e.hand, e.midi])).toEqual([
      ['rh2', 'rh', 72],
      ['lh', 'lh', 48],
      ['lh2', 'lh', 55],
    ]);
  });

  it('phần duet (Thầy): đệm theo thứ tự chơi (có lặp), không nằm trong nốt chấm', () => {
    const l = lesson({
      kind: 'duet',
      time: '2/4',
      staves: 'single',
      single: { rh: 0, lh: null },
      systemBreaks: [2],
      repeatEnd: [2],
      measures: [m('C5/q D5/q'), m('E5/q F5/q')],
      duet: {
        label: 'Thầy',
        studentLabel: 'Trò',
        staves: 'grand',
        measures: [{ rh: 'C4+E4/q G3/q', lh: 'C3/h' }, { rh: 'G4/q F4/q', lh: 'G2/h' }],
      },
    });
    const tl = buildTimeline(l, opts);
    expect(tl.expected.map((e) => e.midi)).toEqual([72, 74, 76, 77, 72, 74, 76, 77]);
    expect(tl.duet).not.toBeNull();
    expect(tl.accompaniment).toHaveLength(14);
    expect(tl.accompaniment.slice(0, 4).map((a) => [a.measure, a.midi, a.startBeat, a.endBeat])).toEqual([
      [1, 60, 0, 1],
      [1, 64, 0, 1],
      [1, 48, 0, 2],
      [1, 55, 1, 2],
    ]);
    expect(tl.accompaniment[4]).toMatchObject({ measure: 2, startBeat: 2, midi: 67 });
    expect(tl.accompaniment[5]).toMatchObject({ measure: 2, startBeat: 2, midi: 43 });
    expect(tl.accompaniment[6]).toMatchObject({ measure: 2, startBeat: 3, midi: 65 });
  });

  it('phần duet khuông đơn: đánh đúng cao độ viết, một lần', () => {
    const l = lesson({
      kind: 'duet',
      time: '2/4',
      staves: 'single',
      single: { rh: 0, lh: null },
      systemBreaks: [1],
      measures: [m('C5/q D5/q')],
      duet: { staves: 'single', measures: [{ rh: 'C4/q D4/q' }] },
    });
    const tl = buildTimeline(l, opts);
    expect(tl.expected.map((e) => e.midi)).toEqual([72, 74]);
    expect(tl.accompaniment.map((a) => a.midi)).toEqual([60, 62]);
  });

  it('đổi nhịp giữa bài và partialLastBeats', () => {
    const l = lesson({
      time: '2/4',
      systemBreaks: [3],
      pickupBeats: 1,
      partialLastBeats: 1,
      measures: [m('C4/q'), m('C4/q D4/q'), m('C4/q. D4/q.', { time: '3/4' }), m('C4/q')],
    });
    const tl = buildTimeline(l, opts);
    expect(tl.played.map((p) => [p.measure, p.beats, p.time, p.startBeat])).toEqual([
      [0, 1, '2/4', 0],
      [1, 2, '2/4', 1],
      [2, 3, '3/4', 3],
      [3, 1, '3/4', 6],
    ]);
    expect(tl.totalBeats).toBe(7);
  });
});

describe('pulse, metronome, đếm vào', () => {
  it('pulseOf: mặc định theo nhịp, ghi đè được', () => {
    expect(pulseOf({ time: '4/4' })).toBe('q');
    expect(pulseOf({ time: '3/4' })).toBe('q');
    expect(pulseOf({ time: '6/8' })).toBe('8');
    expect(pulseOf({ time: '3/8' })).toBe('8');
    expect(pulseOf({ time: '2/2' })).toBe('h');
    expect(pulseOf({ time: '3/2' })).toBe('h');
    expect(pulseOf({ time: '4/4', pulse: '8' })).toBe('8');
    expect(pulseOf({ time: '4/4', pulse: 'q.' })).toBe('q.');
  });

  it('quarterMs theo đơn vị phách', () => {
    expect(quarterMs(60, 'q')).toBe(1000);
    expect(quarterMs(120, '8')).toBe(1000);
    expect(quarterMs(60, 'h')).toBe(500);
    expect(quarterMs(60, 'q.')).toBeCloseTo(666.6667, 3);
    expect(PULSE_BEATS).toEqual({ q: 1, '8': 0.5, 'q.': 1.5, h: 2 });
  });

  it('số tiếng đếm vào', () => {
    expect(countInPulses({ time: '4/4' })).toBe(4);
    expect(countInPulses({ time: '2/2' })).toBe(4);
    expect(countInPulses({ time: '6/8' })).toBe(6);
    expect(countInPulses({ time: '3/8' })).toBe(3);
    expect(countInBeats({ time: '4/4' })).toBe(4);
    expect(countInBeats({ time: '6/8' })).toBe(3);
    expect(countInBeats({ time: '2/2' })).toBe(8);
    expect(countInMs({ time: '6/8' }, 120)).toBe(3000);
  });

  it('nhãn phách đếm vào và nhãn phách có lấy đà', () => {
    expect(countInLabels({ time: '4/4' })).toEqual([1, 2, 3, 4]);
    expect(countInLabels({ time: '4/4', pickupBeats: 1 })).toEqual([4, 1, 2, 3]);
    expect(countInLabels({ time: '6/8' })).toEqual([1, 2, 3, 4, 5, 6]);
    expect(countInLabels({ time: '6/8', pickupBeats: 0.5 })).toEqual([6, 1, 2, 3, 4, 5]);
    expect(beatLabel({ time: '6/8', pickupBeats: 0.5 }, 0)).toBe(6);
    expect(beatLabel({ time: '6/8', pickupBeats: 0.5 }, 0.5)).toBe(1);
    expect(beatLabel({ time: '6/8', pickupBeats: 0.5 }, 2.5)).toBe(5);
    expect(beatLabel({ time: '2/2' }, 0)).toBe(1);
    expect(beatLabel({ time: '2/2' }, 2)).toBe(2);
  });

  it('pulseGrid cho 6/8 có ô lấy đà nửa phách', () => {
    const l = lesson({
      time: '6/8',
      pickupBeats: 0.5,
      systemBreaks: [2],
      measures: [
        m('C4/8'),
        m('C4/8 D4/8 E4/8 F4/8 G4/8 A4/8'),
        m('R/m'),
      ],
    });
    const tl = buildTimeline(l, { singleStaffLhOctaves: 1 });
    expect(tl.pulse).toBe('8');
    const grid = pulseGrid(tl);
    expect(grid).toHaveLength(13);
    expect(grid.slice(0, 7)).toEqual([
      { beat: 0, label: 6 },
      { beat: 0.5, label: 1 },
      { beat: 1, label: 2 },
      { beat: 1.5, label: 3 },
      { beat: 2, label: 4 },
      { beat: 2.5, label: 5 },
      { beat: 3, label: 6 },
    ]);
    expect(grid[7]).toEqual({ beat: 3.5, label: 1 });
  });

  it('pulseGrid cho 2/2 (đơn vị trắng)', () => {
    const l = lesson({ time: '2/2', systemBreaks: [1], measures: [m('C4/h E4/h')] });
    const tl = buildTimeline(l, { singleStaffLhOctaves: 1 });
    expect(tl.pulse).toBe('h');
    expect(pulseGrid(tl)).toEqual([
      { beat: 0, label: 1 },
      { beat: 2, label: 2 },
    ]);
  });
});

describe('buildAudioEvents', () => {
  it('đếm vào, metronome, tay app đánh và phần đệm duet', () => {
    const l = lesson({
      time: '2/4',
      staves: 'single',
      single: { rh: 0, lh: null },
      systemBreaks: [1],
      measures: [m('C4/q D4/q')],
    });
    const tl = buildTimeline(l, { singleStaffLhOctaves: 1 });
    const ev = buildAudioEvents(l, tl, {
      bpm: 60,
      autoHands: new Set(['rh']),
      metronome: true,
      countIn: true,
    });
    const clicks = ev.flatMap((e) => (e.kind === 'click' ? [[e.ms, e.accent] as [number, boolean]] : []));
    expect(clicks.filter(([ms]) => ms < 0)).toEqual([
      [-4000, true],
      [-3000, false],
      [-2000, true],
      [-1000, false],
    ]);
    expect(clicks.filter(([ms]) => ms >= 0).map(([ms]) => ms)).toEqual([0, 1000]);
    expect(ev.flatMap((e) => (e.kind === 'note' ? [[e.midi, e.ms, e.endMs]] : []))).toEqual([
      [60, 0, 980],
      [62, 1000, 1980],
    ]);

    const duet = lesson({
      kind: 'duet',
      time: '2/4',
      staves: 'single',
      single: { rh: 0, lh: null },
      systemBreaks: [1],
      measures: [m('C5/q D5/q')],
      duet: { staves: 'grand', measures: [{ rh: 'C4+E4/q G3/q', lh: 'C3/h' }] },
    });
    const dtl = buildTimeline(duet, { singleStaffLhOctaves: 1 });
    const withAcc = buildAudioEvents(duet, dtl, { bpm: 60, autoHands: new Set(), metronome: false, countIn: false });
    expect(withAcc.flatMap((e) => (e.kind === 'note' ? [e.midi] : []))).toEqual([60, 64, 48, 55]);
    const noAcc = buildAudioEvents(duet, dtl, {
      bpm: 60,
      autoHands: new Set(),
      metronome: false,
      countIn: false,
      accompaniment: false,
    });
    expect(noAcc).toEqual([]);
  });
});
