import { describe, expect, it } from 'vitest';
import l26 from '../data/level3/l3-p26-01.json';
import type { Lesson } from '../data/types.ts';
import { describeBeat, formatTrace, type DebugLine } from './debugLog.ts';
import { Matcher } from './matcher.ts';
import { buildTimeline, type HandId } from './timeline.ts';

const lesson = l26 as Lesson;
const BPM = 60; // 1 phách = 1000 ms; độ khó vừa: W = 180 ms

function run(hands: HandId[], presses: [number, number][], opts: { strictWrong?: boolean } = {}): DebugLine[] {
  const tl = buildTimeline(lesson, { singleStaffLhOctaves: 1 });
  const lines: DebugLine[] = [];
  const m: Matcher = new Matcher(tl.expected, {
    bpm: BPM,
    difficulty: 'medium',
    hands: new Set(hands),
    ...opts,
    onTrace: (tr) => lines.push(formatTrace(tr, { windowMs: m.windowMs, where: (ms) => describeBeat(ms / 1000, tl.played) })),
  });
  for (const [midi, t] of presses) {
    m.noteOn(midi, t);
    m.noteOff(midi, t + 900);
  }
  m.advance(2500);
  return lines;
}

describe('Gỡ lỗi chấm nốt', () => {
  it('vị trí trong bài theo ô và phách', () => {
    const tl = buildTimeline(lesson, { singleStaffLhOctaves: 1 });
    expect(describeBeat(0, tl.played)).toBe('ô 1 phách 1,00');
    expect(describeBeat(5.5, tl.played)).toBe('ô 2 phách 2,50');
    expect(describeBeat(-1, tl.played)).toContain('đếm vào');
  });

  it('bấm đúng: ghi lệch bao nhiêu và đúng nhịp hay sớm/muộn', () => {
    const lines = run(['rh'], [
      [72, 30],
      [74, 1250],
    ]);
    expect(lines[0]).toMatchObject({ level: 'ok' });
    expect(lines[0].text).toContain('ĐÚNG');
    expect(lines[0].text).toContain('+30 ms');
    expect(lines[0].text).toContain('đúng nhịp');
    const late = lines.find((l) => l.text.startsWith('Bấm Rê5'))!;
    expect(late.level).toBe('warn');
    expect(late.text).toContain('MUỘN');
  });

  it('hai tay nhưng chỉ đánh tay phải: nốt tay trái bị chốt bỏ lỡ', () => {
    const lines = run(['rh', 'lh'], [[72, 0]]);
    const missed = lines.find((l) => l.text.startsWith('Đô4 tay trái ở ô 1 phách 1,00'))!;
    expect(missed.level).toBe('bad');
    expect(missed.text).toContain('BỎ LỠ');
  });

  it('tay trái lệch quãng tám: tính sai nốt và gợi ý xem cài đặt quãng tám', () => {
    const lines = run(['rh', 'lh'], [
      [72, 0],
      [48, 10],
    ]);
    const wrong = lines.find((l) => l.text.startsWith('Bấm Đô3'))!;
    expect(wrong.level).toBe('bad');
    expect(wrong.text).toContain('SAI NỐT');
    expect(wrong.text).toContain('cần Đô4 (60)');
    expect(wrong.text).toContain('thấp hơn Đô4 (tay trái) đúng 1 quãng tám');
    const closed = lines.find((l) => l.text.startsWith('Đô4 tay trái ở ô 1 phách 1,00'))!;
    expect(closed.text).toContain('chốt SAI');
  });

  it('đúng cao độ nhưng quá xa nốt: nói rõ lệch bao nhiêu so với giới hạn 2W', () => {
    const lines = run(['rh'], [[72, 500]]);
    const extra = lines.find((l) => l.text.startsWith('Bấm Đô5'))!;
    expect(extra.text).toContain('Đô5 tay phải ở ô 1 phách 1,00: đã chốt bỏ lỡ: đúng cao độ nhưng lệch +500 ms, quá ±360 ms');
  });

  it('nhả sớm: tính ngắn và ghi ngưỡng', () => {
    const tl = buildTimeline(lesson, { singleStaffLhOctaves: 1 });
    const lines: DebugLine[] = [];
    const m: Matcher = new Matcher(tl.expected, {
      bpm: BPM,
      difficulty: 'medium',
      hands: new Set<HandId>(['rh']),
      onTrace: (tr) => lines.push(formatTrace(tr, { windowMs: m.windowMs, where: (ms) => describeBeat(ms / 1000, tl.played) })),
    });
    m.noteOn(72, 0);
    m.noteOff(72, 300);
    const short = lines.find((l) => l.text.includes('NGẮN'))!;
    expect(short.text).toContain('ngưỡng 250 ms');
  });

  it('bấm sai là tính sai luôn: bấm lại đúng thì ghi là không tính', () => {
    const lines = run(['rh'], [
      [71, 0],
      [72, 20],
    ], { strictWrong: true });
    expect(lines.some((l) => l.text.includes('đã chốt sai vì bấm nhầm trước đó'))).toBe(true);
  });
});
