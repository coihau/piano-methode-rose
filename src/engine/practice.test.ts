import { describe, expect, it } from 'vitest';
import l26 from '../data/level3/l3-p26-01.json';
import type { Lesson } from '../data/types.ts';
import { nextRampBpm, rampStartBpm } from './config.ts';
import { upcomingNotes } from './hints.ts';
import { Matcher } from './matcher.ts';
import { buildTimeline, type HandId } from './timeline.ts';
import { buildWaitSteps, WaitTracker } from './wait.ts';

function lesson(partial: Partial<Lesson> & Pick<Lesson, 'measures' | 'systemBreaks'>): Lesson {
  return { id: 'test', level: 3, page: 0, number: 0, title: 'test', time: '4/4', key: 'C', staves: 'grand', defaultBpm: 60, ...partial };
}

// Tay phải: Đô5 Rê5 (đen), Mi5 (trắng); tay trái: Đô3+Sol3 hai nốt trắng liền nhau, dấu lặng ở ô 2.
const L = lesson({
  systemBreaks: [2],
  measures: [
    { rh: 'C5/q@1 D5/q E5/h', lh: 'C3/h@5 G3/h' },
    { rh: 'G5/w', lh: 'R/w' },
  ],
});
const both = new Set<HandId>(['rh', 'lh']);

describe('Chờ đúng nốt', () => {
  const tl = buildTimeline(L, { singleStaffLhOctaves: 1 });

  it('mỗi thời điểm có nốt mới là một bước; dấu lặng và nốt đang ngân không tạo bước', () => {
    const steps = buildWaitSteps(tl.expected, both);
    expect(steps.map((s) => [s.beat, s.notes.map((e) => e.midi)])).toEqual([
      [0, [72, 48]],
      [1, [74]],
      [2, [76, 55]],
      [4, [79]],
    ]);
  });

  it('tập riêng tay: chỉ chờ nốt của tay đó', () => {
    expect(buildWaitSteps(tl.expected, new Set<HandId>(['lh'])).map((s) => s.beat)).toEqual([0, 2]);
  });

  it('bấm đủ các nốt (thứ tự tự do) thì sang bước sau; bấm sai được đếm và gán cho nốt chờ gần nhất', () => {
    const w = new WaitTracker(buildWaitSteps(tl.expected, both));
    expect(w.press(48)).toMatchObject({ type: 'hit', stepDone: false });
    expect(w.press(48)).toEqual({ type: 'ignored' });
    const wrong = w.press(71);
    expect(wrong).toMatchObject({ type: 'wrong', midi: 71 });
    expect(wrong.type === 'wrong' && wrong.paired.midi).toBe(72);
    expect(w.press(72)).toMatchObject({ type: 'hit', stepDone: true });
    expect(w.current?.beat).toBe(1);
    // Bấm lại Đô3 đang ngân: không thuộc bước này, tính là bấm sai.
    expect(w.press(48)).toMatchObject({ type: 'wrong' });
    w.press(74);
    w.press(76);
    w.press(55);
    expect(w.press(79)).toMatchObject({ type: 'hit', stepDone: true });
    expect(w.finished).toBe(true);
    expect(w.press(60)).toEqual({ type: 'ignored' });
    expect(w.wrongCount).toBe(2);
    expect(w.notesWithErrors()).toBe(2);
    expect(w.wrongByMeasure()).toEqual([{ measure: 1, count: 2 }]);
  });

  it('chấm một tay nhưng đánh cả hai tay: phím tay kia được bỏ qua, không tính sai', () => {
    const single = buildTimeline(l26 as Lesson, { singleStaffLhOctaves: 1 });
    const w = new WaitTracker(buildWaitSteps(single.expected, new Set<HandId>(['rh'])));
    // Ô 1: Đô Rê Mi Fa, tay trái thấp hơn 1 quãng tám; tay trái có lúc bấm trước, có lúc bấm sau tay phải.
    expect(w.press(60)).toMatchObject({ type: 'ignored', otherHand: { midi: 60, hand: 'lh' } });
    expect(w.press(72)).toMatchObject({ type: 'hit', stepDone: true });
    expect(w.press(74)).toMatchObject({ type: 'hit', stepDone: true });
    expect(w.press(62)).toMatchObject({ type: 'ignored' });
    expect(w.press(76)).toMatchObject({ type: 'hit' });
    expect(w.press(64)).toMatchObject({ type: 'ignored' });
    // Phím không thuộc tay nào ở đây vẫn là sai.
    expect(w.press(53)).toMatchObject({ type: 'wrong' });
    expect(w.wrongCount).toBe(1);
  });

  it('theo tempo, chấm một tay nhưng đánh cả hai tay: phím tay kia không thành sai hay thừa', () => {
    const single = buildTimeline(l26 as Lesson, { singleStaffLhOctaves: 1 });
    const m = new Matcher(single.expected, { bpm: 60, difficulty: 'medium', hands: new Set<HandId>(['rh']) });
    for (const e of single.expected) m.noteOn(e.midi, e.startBeat * 1000 + (e.hand === 'lh' ? 25 : 0));
    m.finish(single.totalBeats * 1000 + 1000);
    expect(m.getResults().every((r) => r.status === 'hit')).toBe(true);
    expect(m.getStrays()).toHaveLength(0);
  });

  it('nốt chờ mang số ngón trong sách', () => {
    const steps = buildWaitSteps(tl.expected, both);
    expect(steps[0].notes.map((e) => e.finger)).toEqual([1, 5]);
    expect(steps[1].notes[0].finger).toBeUndefined();
  });
});

describe('Gợi ý phím theo tempo', () => {
  const tl = buildTimeline(L, { singleStaffLhOctaves: 1 });
  const midis = (beat: number) => upcomingNotes(tl.expected, both, beat).map((e) => e.midi);

  it('mỗi tay hiện nốt gần nhất chưa qua', () => {
    expect(midis(-2)).toEqual([72, 48]);
    expect(midis(0.1)).toEqual([72, 48]);
    expect(midis(0.5)).toEqual([74, 55]);
    expect(midis(2.5)).toEqual([79]);
    expect(midis(4.5)).toEqual([]);
  });
});

describe('Tempo tăng dần', () => {
  it('bắt đầu ở 60% tempo gợi ý, không dưới 40', () => {
    expect(rampStartBpm(80)).toBe(48);
    expect(rampStartBpm(50)).toBe(40);
  });

  it('mỗi lần tăng 5%, ít nhất 2, dừng ở tempo gợi ý', () => {
    expect(nextRampBpm(48, 80)).toBe(50);
    expect(nextRampBpm(100, 160)).toBe(105);
    expect(nextRampBpm(79, 80)).toBe(80);
    expect(nextRampBpm(80, 80)).toBeNull();
    expect(nextRampBpm(90, 80)).toBeNull();
  });
});
