// Đối chiếu dữ liệu với bảng 29 bài (đặc tả mục 10).
import { describe, expect, it } from 'vitest';
import { getLevel, lessonsOfGroup, lessonsOfLevel, writtenMeasureCount } from './index.ts';
import { parseLesson, voiceBeats } from '../engine/notation.ts';
import { playedMeasureCount } from '../engine/timeline.ts';

// trang-bài | nhịp | giọng | khuông | ô viết | ô mỗi dòng | ô chơi
const TABLE = `
26-1 4/4 C single 8 8 16
26-2 4/4 C single 8 8 16
26-3 3/4 C single 10 10 20
26-4 3/4 C grand 16 8+8 24
26-5 3/4 C grand 8 8 16
27-1 3/4 C grand 24 8+8+8 24
27-2 4/4 C grand 16 7+9 16
28-1 4/4 C single 8 8 8
28-2 4/4 C single 8 8 8
28-3 4/4 C grand 16 8+8 24
28-4 4/4 C grand 16 8+8 24
28-5 4/4 C grand 8 8 16
29-1 4/4 C grand 11 5+6 11
29-2 4/4 G grand 16 5+6+5 24
30-1 4/4 C single 5 5 9
30-2 4/4 C single 5 5 9
30-3 4/4 C single 8 8 16
30-4 3/4 G grand 16 8+8 24
30-5 4/4 G single 16 8+8 32
30-6 4/4 G grand 8 8 8
31-1 4/4 G grand 18 5+5+8 18
31-2 3/4 G grand 16 7+9 16
32-1 4/4 C grand 8 8 8
32-2 3/4 C grand 16 8+8 24
32-3 2/4 C grand 10 10 10
32-4 4/4 C grand 8 8 8
32-5 4/4 G grand 8 8 8
33-1 4/4 C grand 16 8+8 16
33-2 4/4 C grand 19 5+7+7 19
`
  .trim()
  .split('\n')
  .map((line) => {
    const [pn, time, key, staves, written, breaks, played] = line.split(' ');
    const [page, number] = pn.split('-').map(Number);
    return {
      page,
      number,
      time,
      key,
      staves,
      written: Number(written),
      breaks: breaks.split('+').map(Number),
      played: Number(played),
    };
  });

const level3 = lessonsOfLevel(3);

describe('danh mục trình độ 3', () => {
  it('đủ 29 bài, id đúng quy ước', () => {
    expect(level3).toHaveLength(29);
    for (const l of level3) expect(l.id).toBe(`l3-p${l.page}-${String(l.number).padStart(2, '0')}`);
  });

  it.each(TABLE)('trang $page bài $number khớp bảng', (row) => {
    const l = level3.find((x) => x.page === row.page && x.number === row.number);
    expect(l).toBeDefined();
    if (!l) return;
    expect(l.time).toBe(row.time);
    expect(l.key).toBe(row.key);
    expect(l.staves).toBe(row.staves);
    expect(l.systemBreaks).toEqual(row.breaks);
    expect(writtenMeasureCount(l)).toBe(row.written);
    expect(playedMeasureCount(l)).toBe(row.played);
    if (l.measures.length) expect(l.measures).toHaveLength(row.written + (l.pickupBeats ? 1 : 0));
  });

  it('chỉ bài 33-2 có ô lấy đà 2 phách', () => {
    expect(level3.filter((l) => l.pickupBeats).map((l) => [l.id, l.pickupBeats])).toEqual([['l3-p33-02', 2]]);
  });

  it('4 nhóm trang chứa đủ mọi bài', () => {
    const level = getLevel(3)!;
    expect(level.groups!.map((g) => g.title)).toEqual(['Quãng 6', 'Dấu chấm dôi', 'Dấu thăng', 'Dấu lặng']);
    expect(level.groups!.map((g) => lessonsOfGroup(3, g).length)).toEqual([7, 7, 8, 7]);
  });

  it('đoạn khó nằm trong bài', () => {
    for (const l of level3) {
      for (const [a, b] of l.hardSections ?? []) {
        expect(a).toBeGreaterThanOrEqual(1);
        expect(b).toBeGreaterThanOrEqual(a);
        expect(b).toBeLessThanOrEqual(writtenMeasureCount(l));
      }
    }
  });

  describe.each(level3.filter((l) => l.measures.length > 0).map((l) => [l.id, l] as const))('dữ liệu nốt %s', (_, l) => {
    const parsed = parseLesson(l);

    it('mỗi ô trên mỗi khuông đủ số phách (ô lấy đà đủ số phách lấy đà)', () => {
      for (const m of parsed) {
        expect(voiceBeats(m.rh), `ô ${m.number} tay phải`).toBe(m.beats);
        if (l.staves === 'grand') expect(voiceBeats(m.lh), `ô ${m.number} tay trái`).toBe(m.beats);
      }
    });

    it('cao độ trong khoảng F#2–A5', () => {
      for (const m of parsed)
        for (const it of [...m.rh, ...m.lh])
          if (it.kind === 'note') {
            expect(it.midi, `ô ${m.number} ${it.pitch}`).toBeGreaterThanOrEqual(42);
            expect(it.midi, `ô ${m.number} ${it.pitch}`).toBeLessThanOrEqual(81);
          }
    });

    it('giọng Sol trưởng không có Fa thường', () => {
      if (l.key !== 'G') return;
      for (const m of parsed)
        for (const it of [...m.rh, ...m.lh]) if (it.kind === 'note') expect(it.midi % 12, `ô ${m.number}`).not.toBe(5);
    });

    it('dấu luyến mở và đóng khớp nhau trên mỗi khuông', () => {
      for (const staff of ['rh', 'lh'] as const) {
        let open = false;
        for (const m of parsed)
          for (const it of m[staff]) {
            if (it.kind !== 'note') continue;
            if (it.slurStart) {
              expect(open, `ô ${m.number}: mở luyến khi luyến trước chưa đóng`).toBe(false);
              open = true;
            }
            if (it.slurEnd) {
              expect(open, `ô ${m.number}: đóng luyến chưa mở`).toBe(true);
              open = false;
            }
          }
        expect(open).toBe(false);
      }
    });

    it('khuông đơn: số ngón ghi theo dạng phải|trái hoặc không ghi', () => {
      if (l.staves !== 'single') return;
      for (const m of parsed)
        for (const it of m.rh) if (it.kind === 'note' && it.finger) expect(it.fingerLh, `ô ${m.number}`).toBeDefined();
    });
  });

  it('tempo mặc định trong khoảng 40–160', () => {
    for (const l of level3) {
      expect(l.defaultBpm).toBeGreaterThanOrEqual(40);
      expect(l.defaultBpm).toBeLessThanOrEqual(160);
    }
  });
});
