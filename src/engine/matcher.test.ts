// Kiểm thử bộ chấm điểm bằng chuỗi sự kiện MIDI giả (đặc tả mục 11).
import { describe, expect, it } from 'vitest';
import type { Difficulty, Lesson } from '../data/types.ts';
import { parseMidiMessage } from '../midi/parse.ts';
import { timingWindowMs } from './config.ts';
import { Matcher } from './matcher.ts';
import { computeScore } from './score.ts';
import { buildTimeline, countInLabels, type ExpectedNote, type HandId } from './timeline.ts';

function lesson(partial: Partial<Lesson> & Pick<Lesson, 'measures' | 'systemBreaks'>): Lesson {
  return {
    id: 'test',
    level: 3,
    page: 0,
    number: 0,
    title: 'test',
    time: '4/4',
    key: 'C',
    staves: 'grand',
    defaultBpm: 60,
    ...partial,
  };
}

type Setup = { bpm?: number; difficulty?: Difficulty; hands?: HandId[]; lhOctaves?: 1 | 2; strictWrong?: boolean };

function setup(l: Lesson, s: Setup = {}) {
  const bpm = s.bpm ?? 60;
  const tl = buildTimeline(l, { singleStaffLhOctaves: s.lhOctaves ?? 1 });
  const m = new Matcher(tl.expected, {
    bpm,
    difficulty: s.difficulty ?? 'medium',
    hands: new Set(s.hands ?? ['rh', 'lh']),
    strictWrong: s.strictWrong,
  });
  const beatMs = 60000 / bpm;
  const ms = (e: ExpectedNote) => ({ start: e.startBeat * beatMs, end: e.endBeat * beatMs });
  const endMs = tl.totalBeats * beatMs;
  return { tl, m, beatMs, ms, endMs };
}

/** Đánh đúng mọi nốt: bấm đúng lúc, nhả trước điểm kết thúc 30 ms. */
type Ev = { t: number; on: boolean; midi: number };

function playPerfect(ctx: ReturnType<typeof setup>, skip: (e: ExpectedNote) => boolean = () => false, extra: Ev[] = []) {
  const events: Ev[] = [...extra];
  for (const e of ctx.tl.expected) {
    if (skip(e)) continue;
    const { start, end } = ctx.ms(e);
    events.push({ t: start, on: true, midi: e.midi }, { t: end - 30, on: false, midi: e.midi });
  }
  events.sort((a, b) => a.t - b.t || (a.on ? 1 : -1));
  for (const ev of events) (ev.on ? ctx.m.noteOn(ev.midi, ev.t) : ctx.m.noteOff(ev.midi, ev.t));
  ctx.m.finish(ctx.endMs + 1000);
}

const SIMPLE = lesson({
  systemBreaks: [2],
  measures: [
    { rh: 'C5/q D5/q E5/q F5/q', lh: 'C3/h G3/h' },
    { rh: 'G5/h R/h', lh: 'C3/w' },
  ],
});

describe('Matcher và điểm', () => {
  it('đánh hoàn hảo được 100', () => {
    const ctx = setup(SIMPLE);
    playPerfect(ctx);
    const s = computeScore(ctx.m.getResults(), ctx.m.getStrays());
    expect(s).toMatchObject({ score: 100, total: 8, hits: 8, onTime: 8, durationOk: 8, extras: 0 });
    expect(s.pitchRate).toBe(1);
  });

  it('sai một nốt: chấm đỏ đi cặp, nốt trong bài tính là sai, không trừ thêm', () => {
    const ctx2 = setup(SIMPLE);
    const d5 = ctx2.tl.expected.find((e) => e.midi === 74)!;
    const { start, end } = ctx2.ms(d5);
    // bấm Rê#5 thay cho Rê5
    playPerfect(ctx2, (e) => e === d5, [
      { t: start + 20, on: true, midi: 75 },
      { t: end - 30, on: false, midi: 75 },
    ]);
    const strays = ctx2.m.getStrays();
    expect(strays).toHaveLength(1);
    expect(strays[0]).toMatchObject({ kind: 'wrong', hand: 'rh', midi: 75 });
    const paired = ctx2.m.getResult(strays[0].pairedKey!)!;
    expect(paired.status).toBe('wrong');
    const s = computeScore(ctx2.m.getResults(), strays);
    expect(s.extras).toBe(0);
    expect(s.wrong).toBe(1);
    expect(s.score).toBe(Math.round((100 * 7) / 8));
  });

  it('nốt thừa (kể cả bấm trong lúc dấu lặng) bị trừ 0,5', () => {
    const ctx = setup(SIMPLE);
    const restStart = 6 * ctx.beatMs; // ô 2, phách 3: tay phải đang lặng
    playPerfect(ctx, undefined, [
      { t: restStart + 100, on: true, midi: 84 },
      { t: restStart + 300, on: false, midi: 84 },
    ]);
    const strays = ctx.m.getStrays();
    expect(strays).toHaveLength(1);
    expect(strays[0]).toMatchObject({ kind: 'extra', hand: 'rh' });
    const s = computeScore(ctx.m.getResults(), strays);
    expect(s.score).toBe(Math.round((100 * (8 - 0.5)) / 8));
  });

  it('bỏ lỡ: quá 2W chưa ghép thì thành bỏ lỡ', () => {
    const ctx = setup(SIMPLE);
    const first = ctx.tl.expected[0];
    const W = ctx.m.windowMs;
    ctx.m.advance(2 * W - 1);
    expect(ctx.m.getResult(first.key)!.status).toBe('pending');
    ctx.m.advance(2 * W + 1);
    expect(ctx.m.getResult(first.key)!.status).toBe('missed');
    // bấm muộn hơn 2W: không ghép được, thành nốt thừa
    ctx.m.noteOn(first.midi, 2 * W + 5);
    expect(ctx.m.getStrays()[0].kind).toBe('extra');
  });

  it('sớm / muộn: lệch ≤ W đúng nhịp, W–2W sớm hoặc muộn', () => {
    const ctx = setup(SIMPLE, { bpm: 60, difficulty: 'medium' });
    const W = ctx.m.windowMs;
    expect(W).toBe(180);
    const [c5, c3, d5, , e5] = ctx.tl.expected; // 0: C5, 1: C3, 2: D5, 3: E5?, theo thứ tự thời gian
    ctx.m.noteOn(c5.midi, -W); // sớm đúng W: vẫn đúng nhịp
    ctx.m.noteOn(c3.midi, W + 20); // muộn
    ctx.m.noteOn(d5.midi, ctx.ms(d5).start - (W + 50)); // sớm
    expect(ctx.m.getResult(c5.key)).toMatchObject({ status: 'hit', timing: 'on-time' });
    expect(ctx.m.getResult(c3.key)).toMatchObject({ status: 'hit', timing: 'late' });
    expect(ctx.m.getResult(d5.key)).toMatchObject({ status: 'hit', timing: 'early' });
    expect(e5).toBeDefined();
  });

  it('nhả sớm là "ngắn"', () => {
    const ctx = setup(SIMPLE);
    const c3 = ctx.tl.expected.find((e) => e.midi === 48)!; // Đô3 nốt trắng, dài 2000 ms
    ctx.m.noteOn(48, 0);
    ctx.m.noteOff(48, 2000 - 501); // ngưỡng max(150, 25% × 2000) = 500
    expect(ctx.m.getResult(c3.key)!.release).toBe('short');
    const ctx2 = setup(SIMPLE);
    ctx2.m.noteOn(48, 0);
    ctx2.m.noteOff(48, 2000 - 499);
    expect(ctx2.m.getResult(c3.key)!.release).toBe('ok');
  });

  it('giữ sang dấu lặng là "dài", chốt ngay khi đang giữ', () => {
    const ctx = setup(SIMPLE);
    const g5 = ctx.tl.expected.find((e) => e.midi === 79)!; // Sol5 nốt trắng ô 2, tiếp theo là dấu lặng
    const { start, end } = ctx.ms(g5);
    ctx.m.noteOn(79, start);
    const thr = Math.max(200, 0.3 * ctx.beatMs); // 300 ms
    ctx.m.advance(end + thr - 1);
    expect(ctx.m.getResult(g5.key)!.release).toBeUndefined();
    ctx.m.advance(end + thr + 1);
    expect(ctx.m.getResult(g5.key)!.release).toBe('long');
    ctx.m.noteOff(79, end + 900);
    expect(ctx.m.getResult(g5.key)!.release).toBe('long');
  });

  it('nốt cuối bài không bị tính "dài"', () => {
    const ctx = setup(SIMPLE);
    const c3w = ctx.tl.expected.find((e) => e.midi === 48 && e.measure === 2)!;
    expect(c3w.isLast).toBe(true);
    ctx.m.noteOn(48, ctx.ms(c3w).start);
    ctx.m.advance(ctx.endMs + 2000);
    ctx.m.noteOff(48, ctx.endMs + 2000);
    expect(ctx.m.getResult(c3w.key)!.release).toBe('ok');
  });

  it('khuông đơn: mỗi nốt viết là hai nốt phải bấm, tay trái thấp hơn 1 quãng tám', () => {
    const single = lesson({ staves: 'single', systemBreaks: [1], measures: [{ rh: 'C5/q@1|5 D5/q E5/q F5/q' }] });
    const ctx = setup(single);
    expect(ctx.tl.expected.map((e) => `${e.hand}${e.midi}`)).toEqual([
      'rh72', 'lh60', 'rh74', 'lh62', 'rh76', 'lh64', 'rh77', 'lh65',
    ]);
    expect(ctx.tl.expected[0].noteId).toBe(ctx.tl.expected[1].noteId);
    // Tay trái bấm sai Rê4 thay Đô4: được gán đúng tay trái
    ctx.m.noteOn(72, 0);
    ctx.m.noteOn(62, 10);
    expect(ctx.m.getStrays()[0]).toMatchObject({ hand: 'lh', kind: 'wrong', pairedKey: 1 });
    // hai quãng tám
    const ctx2 = setup(single, { lhOctaves: 2 });
    expect(ctx2.tl.expected[1].midi).toBe(48);
    playPerfect(ctx2);
    expect(computeScore(ctx2.m.getResults(), ctx2.m.getStrays()).score).toBe(100);
  });

  it('chỉ chấm một tay: nốt của tay kia không tính, bấm tay kia không bị trừ', () => {
    const ctx = setup(SIMPLE, { hands: ['rh'] });
    expect(ctx.m.getResults()).toHaveLength(5);
    playPerfect(ctx); // đánh cả hai tay
    const s = computeScore(ctx.m.getResults(), ctx.m.getStrays());
    expect(s.score).toBe(100);
    expect(ctx.m.getStrays()).toHaveLength(0);
  });

  it('dấu lặp và D.C.: mọi lượt đều phải bấm, mỗi lượt có mã riêng', () => {
    const dc = lesson({
      time: '3/4',
      systemBreaks: [2, 2],
      fine: 2,
      daCapo: 4,
      measures: [
        { rh: 'C5/h.', lh: 'C3/h.' },
        { rh: 'D5/h.', lh: 'G3/h.' },
        { rh: 'E5/h.', lh: 'C3/h.' },
        { rh: 'F5/h.', lh: 'G3/h.' },
      ],
    });
    const ctx = setup(dc);
    expect(ctx.tl.played.map((p) => `${p.measure}.${p.pass}`)).toEqual(['1.1', '2.1', '3.1', '4.1', '1.2', '2.2']);
    expect(ctx.tl.expected).toHaveLength(12);
    expect(ctx.tl.totalBeats).toBe(18);
    const secondC5 = ctx.tl.expected.find((e) => e.midi === 72 && e.pass === 2)!;
    expect(secondC5.startBeat).toBe(12);
    playPerfect(ctx);
    expect(computeScore(ctx.m.getResults(), ctx.m.getStrays()).score).toBe(100);

    const rep = lesson({ systemBreaks: [2], repeatEnd: [2], measures: [{ rh: 'C5/w', lh: 'C3/w' }, { rh: 'D5/w', lh: 'G3/w' }] });
    const r = setup(rep);
    expect(r.tl.expected).toHaveLength(8);
    // chỉ đánh lượt 1: lượt 2 bị bỏ lỡ
    playPerfect(r, (e) => e.pass === 2);
    const s = computeScore(r.m.getResults(), r.m.getStrays());
    expect(s.missed).toBe(4);
    expect(s.score).toBe(50);
  });

  it('lấy đà: ô 0 bắt đầu ở phách 0, ô 1 sau đó 2 phách; đếm vào 1 ô rồi 1–2', () => {
    const pickup = lesson({
      pickupBeats: 2,
      systemBreaks: [1],
      measures: [
        { rh: 'E5/q E5/q', lh: 'R/q R/q' },
        { rh: 'C5/h E5/h', lh: 'R/m' },
      ],
    });
    const ctx = setup(pickup);
    expect(ctx.tl.played.map((p) => [p.measure, p.startBeat])).toEqual([[0, 0], [1, 2]]);
    expect(ctx.tl.expected.map((e) => e.startBeat)).toEqual([0, 1, 2, 4]);
    expect(countInLabels(pickup)).toEqual([1, 2, 3, 4, 1, 2]);
    expect(countInLabels({ time: '2/4' })).toEqual([1, 2, 1, 2]);
    expect(countInLabels({ time: '3/4' })).toEqual([1, 2, 3]);
    playPerfect(ctx);
    expect(computeScore(ctx.m.getResults(), ctx.m.getStrays()).score).toBe(100);
  });

  it('note-on velocity 0 được coi là note-off khi chấm', () => {
    const ctx = setup(SIMPLE);
    const c3 = ctx.tl.expected.find((e) => e.midi === 48)!;
    const feed = (bytes: number[], t: number) => {
      const ev = parseMidiMessage(bytes, t)!;
      if (ev.type === 'on') ctx.m.noteOn(ev.midi, ev.time);
      else ctx.m.noteOff(ev.midi, ev.time);
    };
    feed([0x90, 48, 80], 0);
    feed([0x90, 48, 0], 600); // nhả quá sớm
    expect(ctx.m.getResult(c3.key)).toMatchObject({ status: 'hit', release: 'short', releaseTime: 600 });
  });

  it('đổi tempo thì cửa sổ thay đổi đúng: W = min(mức, 40% phách)', () => {
    expect(timingWindowMs('medium', 60)).toBe(180);
    expect(timingWindowMs('medium', 160)).toBeCloseTo(150); // 40% × 375 ms
    expect(timingWindowMs('easy', 120)).toBe(200); // 40% × 500 ms
    expect(timingWindowMs('hard', 120)).toBe(110);
    const fast = setup(SIMPLE, { bpm: 160 });
    expect(fast.m.windowMs).toBeCloseTo(150);
    const first = fast.tl.expected[0];
    fast.m.noteOn(first.midi, 160); // muộn 160 ms > W = 150
    expect(fast.m.getResult(first.key)!.timing).toBe('late');
    const slow = setup(SIMPLE, { bpm: 60 });
    slow.m.noteOn(first.midi, 160); // ≤ W = 180
    expect(slow.m.getResult(first.key)!.timing).toBe('on-time');
  });

  it('bấm sai rồi bấm lại đúng: nốt đúng được tính, nốt sai thành nốt thừa', () => {
    const ctx = setup(lesson({ systemBreaks: [1], measures: [{ rh: 'C5/w', lh: 'R/m' }] }));
    ctx.m.noteOn(74, -30);
    expect(ctx.m.getStrays()[0].kind).toBe('wrong');
    ctx.m.noteOff(74, 0);
    ctx.m.noteOn(72, 40);
    expect(ctx.m.getStrays()[0]).toMatchObject({ kind: 'extra' });
    expect(ctx.m.getStrays()[0].pairedKey).toBeUndefined();
    expect(ctx.m.getResult(0)).toMatchObject({ status: 'hit' });
    expect(ctx.m.getResult(0)!.wrongPressId).toBeUndefined();
  });

  it('bấm sai là chốt sai: bấm lại đúng không được tính, nốt vẫn là sai nốt', () => {
    const ctx = setup(lesson({ systemBreaks: [1], measures: [{ rh: 'C5/w', lh: 'R/m' }] }), { strictWrong: true });
    ctx.m.noteOn(74, -30);
    ctx.m.noteOff(74, 0);
    ctx.m.noteOn(72, 40);
    ctx.m.noteOff(72, 3900);
    expect(ctx.m.getStrays()).toHaveLength(1);
    expect(ctx.m.getStrays()[0]).toMatchObject({ kind: 'wrong', pairedKey: 0 });
    expect(ctx.m.getResult(0)).toMatchObject({ status: 'pending', wrongPressId: 0 });
    ctx.m.finish(5000);
    expect(ctx.m.getResult(0)).toMatchObject({ status: 'wrong' });
    expect(computeScore(ctx.m.getResults(), ctx.m.getStrays()).wrong).toBe(1);
  });

  it('mỗi nốt chờ chỉ nhận một nốt sai đi cặp', () => {
    const ctx = setup(lesson({ systemBreaks: [1], measures: [{ rh: 'C5/w', lh: 'R/m' }] }));
    ctx.m.noteOn(74, 0);
    ctx.m.noteOn(76, 20);
    expect(ctx.m.getStrays().map((s) => s.kind)).toEqual(['wrong', 'extra']);
  });
});
