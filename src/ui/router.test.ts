import { describe, expect, it } from 'vitest';
import { href, parseHash } from './router.ts';

describe('parseHash', () => {
  it('các route', () => {
    expect(parseHash('')).toEqual({ name: 'levels' });
    expect(parseHash('#/')).toEqual({ name: 'levels' });
    expect(parseHash('#/level/3')).toEqual({ name: 'level', level: 3 });
    expect(parseHash('#/lesson/l3-p26-01')).toEqual({ name: 'setup', lessonId: 'l3-p26-01' });
    expect(parseHash('#/play/l3-p26-01')).toEqual({ name: 'play', lessonId: 'l3-p26-01' });
    expect(parseHash('#/midi-test')).toEqual({ name: 'midi-test' });
    expect(parseHash('#/can-chinh')).toEqual({ name: 'calibrate' });
    expect(parseHash('#/doc-not')).toEqual({ name: 'reading' });
    expect(parseHash('#/level/abc')).toEqual({ name: 'not-found' });
    expect(parseHash('#/khong-co')).toEqual({ name: 'not-found' });
  });

  it('khứ hồi với href', () => {
    expect(parseHash(href.setup('l3-p33-02'))).toEqual({ name: 'setup', lessonId: 'l3-p33-02' });
    expect(parseHash(href.level(3))).toEqual({ name: 'level', level: 3 });
  });
});
