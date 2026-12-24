// Kiểm tra mọi bài của mọi trình độ theo hợp đồng dữ liệu (docs/DU-LIEU-V2.md mục 8).
import { describe, expect, it } from 'vitest';
import { lessons, levels } from './index.ts';
import { checkLesson, expectedLessonId } from './validate.ts';
import type { Lesson } from './types.ts';

const byLevel = new Map<number, number>();
for (const l of lessons) byLevel.set(l.level, (byLevel.get(l.level) ?? 0) + 1);

describe('dữ liệu toàn sách', () => {
  it('không trùng id, id đúng quy ước', () => {
    const ids = lessons.map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const l of lessons) expect(l.id, `${l.id}`).toBe(expectedLessonId(l));
  });

  it('mọi bài đều thuộc một trình độ đã khai báo', () => {
    const known = new Set(levels.map((x) => x.level));
    for (const l of lessons) expect(known.has(l.level), `${l.id}: level ${l.level}`).toBe(true);
  });

  const warns: string[] = [];
  it.each(lessons.map((l) => [l.id, l] as const))('%s không có lỗi', (_, lesson) => {
    const issues = checkLesson(lesson);
    for (const i of issues) if (i.level === 'warn') warns.push(`${lesson.id}: ${i.text}`);
    const errors = issues.filter((i) => i.level === 'error').map((i) => i.text);
    expect(errors).toEqual([]);
  });

  it('in cảnh báo (không fail)', () => {
    if (warns.length) console.warn(`Cảnh báo dữ liệu (${warns.length}):\n${warns.join('\n')}`);
    expect(true).toBe(true);
  });
});

function baseLesson(patch: Partial<Lesson> = {}): Lesson {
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
    measures: [{ rh: 'C4/w' }],
    systemBreaks: [1],
    ...patch,
  };
}

const errorsOf = (l: Lesson) => checkLesson(l).filter((i) => i.level === 'error').map((i) => i.text);
const warnsOf = (l: Lesson) => checkLesson(l).filter((i) => i.level === 'warn').map((i) => i.text);

describe('checkLesson', () => {
  it('bài hợp lệ không có lỗi', () => {
    expect(checkLesson(baseLesson())).toEqual([]);
  });

  it('bắt lỗi id, trường lạ, timeSymbol', () => {
    expect(errorsOf(baseLesson({ id: 'l1-p11-1' })).some((t) => t.includes('quy ước'))).toBe(true);
    expect(errorsOf(baseLesson({ ...{}, foo: 1 } as Partial<Lesson>)).some((t) => t.includes('trường lạ'))).toBe(true);
    expect(errorsOf(baseLesson({ timeSymbol: 'C', time: '3/4' })).some((t) => t.includes('timeSymbol'))).toBe(true);
  });

  it('bắt lỗi số phách từng bè, kể cả rh2/lh2 và ô lấy đà/partialLastBeats', () => {
    expect(errorsOf(baseLesson({ measures: [{ rh: 'C4/h' }] })).some((t) => t.includes('2 phách, cần 4'))).toBe(true);
    const l = baseLesson({
      staves: 'grand',
      systemBreaks: [1],
      measures: [{ rh: 'C4/w', rh2: 'E4/h', lh: 'C3/w' }],
    });
    expect(errorsOf(l).some((t) => t.includes('bè rh2'))).toBe(true);
    const pickup = baseLesson({ time: '2/4', pickupBeats: 1, partialLastBeats: 1, systemBreaks: [2], measures: [{ rh: 'C4/q' }, { rh: 'C4/h' }, { rh: 'C4/q' }] });
    expect(checkLesson(pickup).filter((i) => i.level === 'error')).toEqual([]);
    const badPartial = baseLesson({ time: '2/4', pickupBeats: 1, partialLastBeats: 3, systemBreaks: [2], measures: [{ rh: 'C4/q' }, { rh: 'C4/h' }, { rh: 'C4/q' }] });
    expect(errorsOf(badPartial).some((t) => t.includes('partialLastBeats'))).toBe(true);
  });

  it('bắt lỗi cao độ ngoài A0–C8, ngón ngoài 1–5, hợp âm trùng nốt, tie thiếu nốt kế', () => {
    expect(errorsOf(baseLesson({ measures: [{ rh: 'C9/w' }], systemBreaks: [1] })).some((t) => t.includes('A0–C8'))).toBe(true);
    expect(errorsOf(baseLesson({ measures: [{ rh: 'C4/w@6' }] })).some((t) => t.includes('ngón 6'))).toBe(true);
    expect(errorsOf(baseLesson({ measures: [{ rh: 'C4+C4/w' }] })).some((t) => t.includes('trùng nốt'))).toBe(true);
    expect(errorsOf(baseLesson({ measures: [{ rh: 'C4/w~' }], systemBreaks: [1] })).some((t) => t.includes('dấu nối'))).toBe(true);
  });

  it('đủ ô theo systemBreaks; duet phải song song 1–1', () => {
    expect(errorsOf(baseLesson({ measures: [{ rh: 'C4/w' }], systemBreaks: [2] })).some((t) => t.includes('systemBreaks'))).toBe(true);
    const duet = baseLesson({
      kind: 'duet',
      duet: { staves: 'grand', measures: [{ rh: 'C4/w', lh: 'C3/w' }] },
    });
    expect(checkLesson(duet).filter((i) => i.level === 'error')).toEqual([]);
    const badDuet = baseLesson({
      kind: 'duet',
      duet: { staves: 'grand', measures: [{ rh: 'C4/w', lh: 'C3/h' }] },
    });
    expect(errorsOf(badDuet).some((t) => t.includes('phần đệm'))).toBe(true);
    const mismatch = baseLesson({
      kind: 'duet',
      duet: { staves: 'grand', measures: [] },
    });
    expect(errorsOf(mismatch).some((t) => t.includes('duet có 0 ô'))).toBe(true);
  });

  it('hardSections: phần tử thứ 3 là số lần ≥ 1', () => {
    expect(checkLesson(baseLesson({ hardSections: [[1, 1, 2]] }))).toEqual([]);
    expect(errorsOf(baseLesson({ hardSections: [[1, 1, 0]] })).some((t) => t.includes('hardSections'))).toBe(true);
  });

  it('nốt trái hóa biểu chỉ cảnh báo; giọng thứ dùng hóa biểu giọng trưởng', () => {
    const tr = baseLesson({ key: 'F', measures: [{ rh: 'B4/w' }] });
    expect(errorsOf(tr)).toEqual([]);
    expect(warnsOf(tr).some((t) => t.includes('trái hóa biểu F'))).toBe(true);
    const dm = baseLesson({ key: 'Dm', measures: [{ rh: 'Bb4/w' }] });
    expect(errorsOf(dm)).toEqual([]);
    expect(warnsOf(dm)).toEqual([]);
  });
});
