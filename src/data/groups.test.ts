import { describe, expect, it } from 'vitest';
import { getLevel, lessonsOfGroup } from './index.ts';

describe('lessonsOfGroup', () => {
  it('lọc theo trang', () => {
    const g = getLevel(1)!.groups![0];
    expect(lessonsOfGroup(1, g).length).toBeGreaterThan(0);
  });

  it('lọc thêm theo ids và sections', () => {
    const base = { id: 'x', title: 'x', pages: [58, 58] as [number, number] };
    expect(lessonsOfGroup(6, base)).toHaveLength(7);
    expect(lessonsOfGroup(6, { ...base, ids: ['l6-p58-01', 'l6-p58-06'] }).map((l) => l.id)).toEqual([
      'l6-p58-01',
      'l6-p58-06',
    ]);
    expect(lessonsOfGroup(6, { ...base, sections: ['Các bài tập về cách thế ngón tay'] }).map((l) => l.number)).toEqual([
      6, 7,
    ]);
  });
});
