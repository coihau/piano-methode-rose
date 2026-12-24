import { describe, expect, it } from 'vitest';
import type { Lesson } from '../data/types.ts';
import {
  buildLoopTimeline,
  clampRange,
  defaultLoopRange,
  errorSpan,
  LoopPlan,
  loopMeter,
  loopOrder,
} from './loop.ts';
import { Matcher } from './matcher.ts';
import { countInLabels, type HandId } from './timeline.ts';

function lesson(partial: Partial<Lesson> & Pick<Lesson, 'measures' | 'systemBreaks'>): Lesson {
  return { id: 'test', level: 3, page: 0, number: 0, title: 'test', time: '4/4', key: 'C', staves: 'grand', defaultBpm: 60, ...partial };
}

// 4 ô, lặp cả bài; mỗi ô tay phải một nốt tròn khác nhau, tay trái dấu lặng.
const L = lesson({
  systemBreaks: [4],
  repeatEnd: [4],
  hardSections: [[2, 3]],
  measures: [
    { rh: 'C5/w', lh: 'R/m' },
    { rh: 'D5/w', lh: 'R/m' },
    { rh: 'E5/w', lh: 'R/m' },
    { rh: 'F5/w', lh: 'R/m' },
  ],
});
const both = new Set<HandId>(['rh', 'lh']);

describe('Chọn đoạn', () => {
  it('đưa đoạn về trong bài và đảo nếu chọn ngược', () => {
    expect(clampRange(L, { from: 3, to: 9 })).toEqual({ from: 3, to: 4 });
    expect(clampRange(L, { from: 3, to: 1 })).toEqual({ from: 1, to: 3 });
    expect(clampRange(L, { from: 0, to: 2 })).toEqual({ from: 1, to: 2 });
    expect(clampRange({ ...L, pickupBeats: 2 }, { from: 0, to: 2 })).toEqual({ from: 0, to: 2 });
  });

  it('mặc định là đoạn khó đầu tiên, không có thì 4 ô đầu', () => {
    expect(defaultLoopRange(L)).toEqual({ from: 2, to: 3 });
    expect(defaultLoopRange({ systemBreaks: [8] })).toEqual({ from: 1, to: 4 });
    expect(defaultLoopRange({ systemBreaks: [2] })).toEqual({ from: 1, to: 2 });
    expect(defaultLoopRange({ systemBreaks: [8], pickupBeats: 2 })).toEqual({ from: 0, to: 3 });
  });

  it('đoạn chơi các ô theo đường chơi của bài, kể cả lượt lặp', () => {
    expect(loopOrder(L, { from: 3, to: 4 })).toEqual([
      { measure: 3, pass: 1 },
      { measure: 4, pass: 1 },
      { measure: 3, pass: 2 },
      { measure: 4, pass: 2 },
    ]);
    const tl = buildLoopTimeline(L, { singleStaffLhOctaves: 1 }, { from: 2, to: 3 });
    expect(tl.played.map((p) => [p.measure, p.startBeat])).toEqual([
      [2, 0],
      [3, 4],
    ]);
    expect(tl.totalBeats).toBe(8);
    expect(tl.expected.map((e) => [e.midi, e.startBeat, e.isLast])).toEqual([
      [74, 0, false],
      [76, 4, true],
    ]);
  });

  it('đoạn đi theo đường chơi của bài: D.C. quay lại, tới FIN là hết vòng', () => {
    const dc = lesson({
      systemBreaks: [4],
      fine: 2,
      daCapo: 4,
      measures: ['C5/w', 'D5/w', 'E5/w', 'F5/w'].map((rh) => ({ rh, lh: 'R/m' })),
    });
    const order = (from: number, to: number) =>
      buildLoopTimeline(dc, { singleStaffLhOctaves: 1 }, { from, to }).played.map((p) => `${p.measure}.${p.pass}`);
    expect(order(1, 4)).toEqual(['1.1', '2.1', '3.1', '4.1', '1.2', '2.2']);
    // Quay về ô 1 (trước đầu đoạn) thì bỏ qua tới khi vào lại đoạn.
    expect(order(2, 4)).toEqual(['2.1', '3.1', '4.1', '2.2']);
    // Đi tiếp qua ô cuối đoạn là hết vòng, không chờ D.C.
    expect(order(1, 3)).toEqual(['1.1', '2.1', '3.1']);
  });

  it('đoạn có dấu lặp thì chơi cả lượt lặp', () => {
    const rep = lesson({
      systemBreaks: [6],
      repeatEnd: [4],
      measures: ['C5/w', 'D5/w', 'E5/w', 'F5/w', 'G5/w', 'A5/w'].map((rh) => ({ rh, lh: 'R/m' })),
    });
    const order = (from: number, to: number) =>
      buildLoopTimeline(rep, { singleStaffLhOctaves: 1 }, { from, to }).played.map((p) => p.measure);
    expect(order(3, 6)).toEqual([3, 4, 3, 4, 5, 6]);
    expect(order(5, 6)).toEqual([5, 6]);
  });

  it('đếm vào của đoạn chỉ có lấy đà khi đoạn bắt đầu ở ô lấy đà', () => {
    const p = { time: '4/4' as const, pickupBeats: 2 };
    expect(countInLabels(loopMeter(p, { from: 0, to: 3 }))).toEqual([1, 2, 3, 4, 1, 2]);
    expect(countInLabels(loopMeter(p, { from: 1, to: 3 }))).toEqual([1, 2, 3, 4]);
  });

  it('luyện đoạn sai: từ ô lỗi đầu tới ô lỗi cuối', () => {
    expect(errorSpan([5, 3, 7, 3])).toEqual({ from: 3, to: 7 });
    expect(errorSpan([0])).toEqual({ from: 0, to: 0 });
    expect(errorSpan([])).toBeNull();
  });
});

describe('Các vòng lặp', () => {
  const seg = buildLoopTimeline(L, { singleStaffLhOctaves: 1 }, { from: 2, to: 3 });

  it('vòng sau vào liền hoặc sau phần đếm vào', () => {
    const tight = new LoopPlan(seg, 0);
    expect([tight.roundStart(0), tight.roundStart(1), tight.roundStart(2)]).toEqual([0, 8, 16]);
    expect(tight.roundAt(-2)).toBe(0);
    expect(tight.roundAt(7.9)).toBe(0);
    expect(tight.roundAt(8)).toBe(1);

    const gap = new LoopPlan(seg, 4);
    expect([gap.roundStart(1), gap.roundStart(2)]).toEqual([12, 24]);
    // Phách 8–12 là đếm vào của vòng 2.
    expect(gap.roundAt(7.9)).toBe(0);
    expect(gap.roundAt(8)).toBe(1);
    expect(gap.localBeat(9)).toBe(-3);
    expect(gap.localBeat(13)).toBe(1);
  });

  it('nốt của mỗi vòng nối tiếp key và phách; nốt trên sheet giữ key của vòng', () => {
    const plan = new LoopPlan(seg, 4);
    const r1 = plan.roundNotes(1);
    expect(r1.map((e) => [e.key, e.midi, e.startBeat, e.pass])).toEqual([
      [2, 74, 12, 2],
      [3, 76, 16, 2],
    ]);
    expect(plan.roundOfKey(3)).toBe(1);
    expect(plan.localNote(3)).toMatchObject({ key: 3, midi: 76, startBeat: 4, noteId: seg.expected[1].noteId, pass: 2 });
  });

  it('chấm từng vòng trên một bộ ghép nốt chung', () => {
    const plan = new LoopPlan(seg, 0);
    const bpm = 60;
    const beatMs = 1000;
    const m = new Matcher(plan.roundNotes(0), { bpm, difficulty: 'medium', hands: both });
    m.append(plan.roundNotes(1));
    // Vòng 1: đánh đúng cả hai nốt, nhả trước khi hết nốt 30 ms.
    m.noteOn(74, 0);
    m.noteOff(74, 4 * beatMs - 30);
    m.noteOn(76, 4 * beatMs);
    // Nốt cuối vòng còn giữ lúc vòng 2 bắt đầu: bấm lại Rê5 ở đầu vòng 2 vẫn ghép được.
    m.noteOn(74, 8 * beatMs + 20);
    // Vòng 2: bỏ lỡ Mi5, bấm thừa một nốt.
    m.noteOn(60, 13 * beatMs);
    m.advance(8 * beatMs + 2 * m.windowMs + 400);
    m.settle((k) => plan.roundOfKey(k) === 0, 8 * beatMs + 2 * m.windowMs + 400);
    m.advance(Infinity);

    const r0 = plan.roundScore(0, m.getResults(), m.getStrays(), beatMs);
    expect(r0).toMatchObject({ score: 100, total: 2, hits: 2, extras: 0 });
    const r1 = plan.roundScore(1, m.getResults(), m.getStrays(), beatMs);
    expect(r1).toMatchObject({ total: 2, hits: 1, missed: 1, extras: 1 });
  });

  it('nốt thừa lúc đếm vào giữa hai vòng tính cho vòng sau', () => {
    const plan = new LoopPlan(seg, 4);
    const m = new Matcher(plan.roundNotes(0), { bpm: 60, difficulty: 'medium', hands: both });
    m.append(plan.roundNotes(1));
    m.noteOn(60, 10_000);
    m.advance(Infinity);
    expect(plan.roundScore(0, m.getResults(), m.getStrays(), 1000).extras).toBe(0);
    expect(plan.roundScore(1, m.getResults(), m.getStrays(), 1000).extras).toBe(1);
  });
});
