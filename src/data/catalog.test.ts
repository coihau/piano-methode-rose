// Đối chiếu dữ liệu với bảng 29 bài (đặc tả mục 10).
import { describe, expect, it } from 'vitest';
import { getLevel, lessons, lessonsOfGroup, lessonsOfLevel, nextLesson, prevLesson, writtenMeasureCount } from './index.ts';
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

const byId = new Map(lessons.map((l) => [l.id, l]));

describe('danh mục toàn sách (v2)', () => {
  it('id đúng quy ước, không trùng id', () => {
    const ids = lessons.map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const l of lessons) expect(l.id).toBe(`l${l.level}-p${String(l.page).padStart(2, '0')}-${String(l.number).padStart(2, '0')}`);
  });

  it('số bài của toàn bộ sách', () => {
    expect(lessonsOfLevel(0)).toHaveLength(2);
    expect(lessonsOfLevel(1)).toHaveLength(53);
    expect(lessonsOfLevel(2)).toHaveLength(28);
    expect(lessonsOfLevel(3)).toHaveLength(29);
    expect(lessonsOfLevel(4)).toHaveLength(52);
    expect(lessonsOfLevel(5)).toHaveLength(42);
    expect(lessonsOfLevel(6)).toHaveLength(58);
    expect(lessons).toHaveLength(264);
  });

  it('bài trước và bài sau đi theo thứ tự trong cùng trình độ', () => {
    for (const level of [0, 1, 2, 3, 4, 5, 6]) {
      const list = lessonsOfLevel(level);
      expect(prevLesson(list[0].id)).toBeUndefined();
      expect(nextLesson(list[list.length - 1].id)).toBeUndefined();
      for (let i = 1; i < list.length; i++) {
        expect(prevLesson(list[i].id)?.id).toBe(list[i - 1].id);
        expect(nextLesson(list[i - 1].id)?.id).toBe(list[i].id);
      }
    }
  });

  it('các trình độ đã bật trong levels.json có trang và nhóm phủ mọi bài', () => {
    for (const level of [0, 1, 2, 3, 4, 5, 6]) {
      const info = getLevel(level)!;
      expect(info.available, `level ${level}`).toBe(true);
      expect(info.pages, `level ${level}`).toBeDefined();
      const [from, to] = info.pages!;
      const list = lessonsOfLevel(level);
      for (const l of list) {
        expect(l.page, l.id).toBeGreaterThanOrEqual(from);
        expect(l.page, l.id).toBeLessThanOrEqual(to);
      }
      if (info.groups) {
        for (const l of list) {
          expect(
            info.groups.some((g) => l.page >= g.pages[0] && l.page <= g.pages[1]),
            `${l.id} không thuộc nhóm nào của level ${level}`,
          ).toBe(true);
        }
      }
    }
  });

  it('nhóm không để bài nào bị lặp giữa hai nhóm cùng trang', () => {
    for (const level of [0, 1, 2, 3, 4, 5, 6]) {
      const info = getLevel(level)!;
      for (const l of lessonsOfLevel(level)) {
        const hit = info.groups!.filter((g) => l.page >= g.pages[0] && l.page <= g.pages[1]);
        expect(hit.length, `${l.id} thuộc ${hit.map((g) => g.id).join(', ')}`).toBe(1);
      }
    }
  });

  const noteModules = import.meta.glob('../../.work/notes/T*.md', {
    eager: true,
    query: '?raw',
    import: 'default',
  }) as Record<string, string>;

  function catalogRows(md: string): Record<string, string>[] {
    const lines = md.split(/\r?\n/);
    const hi = lines.findIndex((l) => l.startsWith('|') && /\bid\b/.test(l) && /nhịp/.test(l));
    if (hi < 0) return [];
    const hdr = lines[hi].split('|').slice(1, -1).map((s) => s.trim());
    const rows: Record<string, string>[] = [];
    for (const line of lines.slice(hi + 2)) {
      if (!line.startsWith('|')) break;
      const cells = line.split('|').slice(1, -1).map((s) => s.trim());
      const row: Record<string, string> = {};
      hdr.forEach((h, i) => (row[h] = cells[i] ?? ''));
      if (/^l\d+-p\d+-\d+$/.test(row.id ?? '')) rows.push(row);
    }
    return rows;
  }

  function parseTime(raw: string): string | null {
    const m = raw.match(/\d+\/\d+/);
    if (m) return m[0];
    if (/gạch/.test(raw)) return '2/2';
    if (/^C\b/.test(raw)) return '4/4';
    return null;
  }

  function parseKey(raw: string): string | null {
    return raw.match(/^([A-G](?:#|b)?m?)/)?.[1] ?? null;
  }

  function parseStaves(raw: string): string | null {
    if (/^đôi\b/.test(raw)) return 'grand';
    if (/^(đơn|Trò: đơn)\b/.test(raw)) return 'single';
    return null;
  }

  function parseMeasureColumn(raw: string, pickupAware: boolean): number | null {
    const segs = raw.split('+').map((s) => s.trim());
    let sum = 0;
    let any = false;
    for (const s of segs) {
      if (pickupAware && /lấy đà/.test(s)) continue;
      const m = s.match(/^\d+/);
      if (m) {
        sum += Number(m[0]);
        any = true;
      } else if (!pickupAware) return null;
    }
    return any ? sum : null;
  }

  function parseBreaks(raw: string): number[] | null {
    const m = raw.match(/^\s*\[?([\d\s,+]+)/);
    if (!m) return null;
    const ns = m[1].split(/[+,\s]+/).filter(Boolean).map(Number);
    return ns.length ? ns : null;
  }

  it('đối chiếu bảng danh mục trong .work/notes/T*.md với dữ liệu (nếu có ghi chú)', () => {
    const files = Object.keys(noteModules).sort();
    if (!files.length) return;
    for (const f of files) {
      const rows = catalogRows(noteModules[f]);
      for (const row of rows) {
        const l = byId.get(row.id);
        if (!l) continue;
        const time = parseTime(row['nhịp'] ?? '');
        if (time) expect(l.time, `${row.id} nhịp`).toBe(time);
        const key = parseKey(row['giọng'] ?? '');
        if (key) expect(l.key, `${row.id} giọng`).toBe(key);
        const staves = parseStaves(row['khuông'] ?? '');
        if (staves) expect(l.staves, `${row.id} khuông`).toBe(staves);
        const written = parseMeasureColumn(row['ô viết'] ?? '', true);
        if (written !== null) expect(writtenMeasureCount(l), `${row.id} ô viết`).toBe(written);
        const breaks = parseBreaks(row['ô mỗi dòng'] ?? '');
        if (breaks) expect(l.systemBreaks, `${row.id} ô mỗi dòng`).toEqual(breaks);
        const kind = row.kind?.match(/^[a-z]+/)?.[0];
        if (kind && l.kind) expect(l.kind, `${row.id} kind`).toBe(kind);
        const played = parseMeasureColumn(row['ô chơi'] ?? '', true);
        if (played !== null) {
          const n = playedMeasureCount(l);
          const ok = played === n || (l.pickupBeats !== undefined && played === n + 1);
          expect(ok, `${row.id} ô chơi: bảng ghi ${played}, dữ liệu cho ${n}`).toBe(true);
        }
      }
    }
  });
});
