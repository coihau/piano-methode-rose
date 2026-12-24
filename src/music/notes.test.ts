import { describe, expect, it } from 'vitest';
import {
  isBlackKey,
  KEY_FIFTHS,
  keyName,
  keyPitchClasses,
  keySignatureAlters,
  midiToPitch,
  parsePitch,
  scientificName,
  solfegeName,
} from './notes.ts';
import type { Key } from '../data/types.ts';

describe('tên nốt', () => {
  it('Đô giữa là C4 = 60', () => {
    expect(parsePitch('C4')).toBe(60);
    expect(solfegeName(60)).toBe('Đô4');
    expect(scientificName(60)).toBe('C4');
  });

  it('các mốc trong đặc tả', () => {
    expect(parsePitch('C5')).toBe(72); // khóa Sol, khe 3
    expect(parsePitch('C3')).toBe(48); // khóa Fa, khe 2
    expect(parsePitch('G2')).toBe(43); // khóa Fa, dòng 1
    expect(parsePitch('F#2')).toBe(42);
    expect(parsePitch('A5')).toBe(81);
  });

  it('tên Đô Rê Mi', () => {
    expect(solfegeName(67)).toBe('Sol4');
    expect(solfegeName(69)).toBe('La4');
    expect(solfegeName(66)).toBe('Fa#4');
    expect(solfegeName(71)).toBe('Si4');
    expect(solfegeName(62, false)).toBe('Rê');
  });

  it('khứ hồi MIDI ↔ tên', () => {
    for (let m = 21; m <= 108; m++) expect(parsePitch(scientificName(m))).toBe(m);
  });

  it('phím đen', () => {
    expect([60, 61, 62, 63, 64, 65, 66].map(isBlackKey)).toEqual([false, true, false, true, false, false, true]);
  });

  it('cú pháp sai trả về null', () => {
    expect(parsePitch('H4')).toBeNull();
    expect(parsePitch('C')).toBeNull();
    expect(parsePitch('c4')).toBeNull();
  });

  it('quãng tám âm và dấu giáng', () => {
    expect(midiToPitch(11)).toEqual({ step: 'B', alter: 0, octave: -1 });
    expect(parsePitch('Bb3')).toBe(58);
  });

  it('tên giọng và hóa biểu giọng thứ dùng chung giọng trưởng tương ứng', () => {
    expect(keyName('C')).toBe('Đô trưởng');
    expect(keyName('Bb')).toBe('Si giáng trưởng');
    expect(keyName('F#m')).toBe('Fa thăng thứ');
    expect(keyName('Gm')).toBe('Sol thứ');
    expect(keyName('Dm')).toBe('Rê thứ');
    expect(keySignatureAlters('D')).toEqual({ F: 1, C: 1 });
    expect(keySignatureAlters('Bb')).toEqual({ B: -1, E: -1 });
    const pairs: [Key, Key][] = [
      ['C', 'Am'],
      ['G', 'Em'],
      ['D', 'Bm'],
      ['F', 'Dm'],
      ['Bb', 'Gm'],
      ['Eb', 'Cm'],
    ];
    for (const [major, minor] of pairs) {
      expect(KEY_FIFTHS[minor], minor).toBe(KEY_FIFTHS[major]);
      expect([...keyPitchClasses(minor)].sort(), minor).toEqual([...keyPitchClasses(major)].sort());
    }
    expect(keyPitchClasses('D')).toEqual(new Set([2, 4, 6, 7, 9, 11, 1]));
    expect(keyPitchClasses('F#m')).toEqual(new Set([9, 11, 1, 2, 4, 6, 8]));
    expect(keyPitchClasses('Gm')).toEqual(new Set([10, 0, 2, 3, 5, 7, 9]));
  });
});
