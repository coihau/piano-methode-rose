// Cao độ: MIDI ↔ tên nốt khoa học ("F#4") ↔ tên kiểu Đô Rê Mi ("Fa#4"). Đô giữa = C4 = MIDI 60.
// Kèm hóa biểu: số dấu thăng/giáng và tên giọng.

import type { Key } from '../data/types.ts';

export type Step = 'C' | 'D' | 'E' | 'F' | 'G' | 'A' | 'B';

const STEP_SEMITONE: Record<Step, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

export const SOLFEGE: Record<Step, string> = {
  C: 'Đô',
  D: 'Rê',
  E: 'Mi',
  F: 'Fa',
  G: 'Sol',
  A: 'La',
  B: 'Si',
};

// Trình độ 3 chỉ dùng dấu thăng, nên phím đen luôn được gọi theo tên thăng.
const PITCH_CLASS: { step: Step; alter: 0 | 1 }[] = [
  { step: 'C', alter: 0 },
  { step: 'C', alter: 1 },
  { step: 'D', alter: 0 },
  { step: 'D', alter: 1 },
  { step: 'E', alter: 0 },
  { step: 'F', alter: 0 },
  { step: 'F', alter: 1 },
  { step: 'G', alter: 0 },
  { step: 'G', alter: 1 },
  { step: 'A', alter: 0 },
  { step: 'A', alter: 1 },
  { step: 'B', alter: 0 },
];

export type Pitch = { step: Step; alter: number; octave: number };

export function midiToPitch(midi: number): Pitch {
  const pc = ((midi % 12) + 12) % 12;
  return { ...PITCH_CLASS[pc], octave: Math.floor(midi / 12) - 1 };
}

export function pitchToMidi({ step, alter, octave }: Pitch): number {
  return (octave + 1) * 12 + STEP_SEMITONE[step] + alter;
}

const PITCH_RE = /^([A-G])(#{1,2}|b{1,2})?(-?\d)$/;

/** "Bb4" → { step: 'B', alter: -1, octave: 4 } (giữ cách viết thăng/giáng). Trả về null nếu sai cú pháp. */
export function parsePitchName(text: string): Pitch | null {
  const m = PITCH_RE.exec(text);
  if (!m) return null;
  const acc = m[2] ?? '';
  const alter = acc.startsWith('#') ? acc.length : -acc.length;
  return { step: m[1] as Step, alter, octave: Number(m[3]) };
}

/** "F#4" → 66. Trả về null nếu sai cú pháp. */
export function parsePitch(text: string): number | null {
  const p = parsePitchName(text);
  return p ? pitchToMidi(p) : null;
}

export function isBlackKey(midi: number): boolean {
  return PITCH_CLASS[((midi % 12) + 12) % 12].alter !== 0;
}

/** 67 → "Sol4", 66 → "Fa#4". */
export function solfegeName(midi: number, withOctave = true): string {
  const { step, alter, octave } = midiToPitch(midi);
  return `${SOLFEGE[step]}${alter ? '#' : ''}${withOctave ? octave : ''}`;
}

/** 66 → "F#4". */
export function scientificName(midi: number): string {
  const { step, alter, octave } = midiToPitch(midi);
  return `${step}${alter ? '#' : ''}${octave}`;
}

// ---- Hóa biểu ----

/** Số dấu thăng (dương) hoặc giáng (âm) của hóa biểu. */
export const KEY_FIFTHS: Record<Key, number> = {
  C: 0, G: 1, D: 2, A: 3, E: 4, B: 5, 'F#': 6, 'C#': 7, F: -1, Bb: -2, Eb: -3, Ab: -4, Db: -5, Gb: -6, Cb: -7,
  Am: 0, Em: 1, Bm: 2, 'F#m': 3, 'C#m': 4, 'G#m': 5, 'D#m': 6, 'A#m': 7,
  Dm: -1, Gm: -2, Cm: -3, Fm: -4, Bbm: -5, Ebm: -6, Abm: -7,
};

const SHARP_ORDER: Step[] = ['F', 'C', 'G', 'D', 'A', 'E', 'B'];
const FLAT_ORDER: Step[] = ['B', 'E', 'A', 'D', 'G', 'C', 'F'];

/** Bậc nào bị hóa biểu thăng (+1) hay giáng (−1). Ví dụ 'D' → { F: 1, C: 1 }. */
export function keySignatureAlters(key: Key): Partial<Record<Step, number>> {
  const n = KEY_FIFTHS[key] ?? 0;
  const out: Partial<Record<Step, number>> = {};
  if (n > 0) for (const s of SHARP_ORDER.slice(0, n)) out[s] = 1;
  if (n < 0) for (const s of FLAT_ORDER.slice(0, -n)) out[s] = -1;
  return out;
}

/** Các lớp cao độ (0–11) thuộc âm giai của hóa biểu (7 nốt, không tính nốt hóa bất thường). */
export function keyPitchClasses(key: Key): Set<number> {
  const alters = keySignatureAlters(key);
  const steps: Step[] = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
  return new Set(steps.map((s) => (((STEP_SEMITONE[s] + (alters[s] ?? 0)) % 12) + 12) % 12));
}

/** 'C' → "Đô trưởng", 'F#m' → "Fa thăng thứ", 'Bb' → "Si giáng trưởng". */
export function keyName(key: Key): string {
  const minor = key.endsWith('m');
  const tonic = minor ? key.slice(0, -1) : key;
  const acc = tonic[1] === '#' ? ' thăng' : tonic[1] === 'b' ? ' giáng' : '';
  return `${SOLFEGE[tonic[0] as Step]}${acc} ${minor ? 'thứ' : 'trưởng'}`;
}
