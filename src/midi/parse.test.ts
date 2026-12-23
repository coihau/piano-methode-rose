import { describe, expect, it } from 'vitest';
import { parseMidiMessage } from './parse.ts';

describe('parseMidiMessage', () => {
  it('note-on thường', () => {
    expect(parseMidiMessage([0x90, 60, 100], 12.5)).toEqual({
      type: 'on', midi: 60, velocity: 100, channel: 0, time: 12.5, source: 'midi',
    });
  });

  it('note-on velocity 0 là note-off', () => {
    expect(parseMidiMessage([0x90, 60, 0], 1)).toMatchObject({ type: 'off', midi: 60 });
  });

  it('note-off 0x80', () => {
    expect(parseMidiMessage([0x80, 67, 64], 1)).toMatchObject({ type: 'off', midi: 67 });
  });

  it('đọc đúng kênh', () => {
    expect(parseMidiMessage([0x93, 48, 70], 1)).toMatchObject({ type: 'on', channel: 3 });
    expect(parseMidiMessage([0x8f, 48, 0], 1)).toMatchObject({ type: 'off', channel: 15 });
  });

  it('bỏ qua pedal CC64 và các CC khác', () => {
    expect(parseMidiMessage([0xb0, 64, 127], 1)).toBeNull();
    expect(parseMidiMessage([0xb0, 64, 0], 1)).toBeNull();
    expect(parseMidiMessage([0xb0, 7, 100], 1)).toBeNull();
  });

  it('bỏ qua active sensing, clock, pitch bend', () => {
    expect(parseMidiMessage([0xfe], 1)).toBeNull();
    expect(parseMidiMessage([0xf8], 1)).toBeNull();
    expect(parseMidiMessage([0xe0, 0, 64], 1)).toBeNull();
  });
});
