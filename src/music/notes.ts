// Cao độ: MIDI ↔ tên nốt khoa học ("F#4") ↔ tên kiểu Đô Rê Mi ("Fa#4"). Đô giữa = C4 = MIDI 60.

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

/** "F#4" → 66. Trả về null nếu sai cú pháp. */
export function parsePitch(text: string): number | null {
  const m = PITCH_RE.exec(text);
  if (!m) return null;
  const acc = m[2] ?? '';
  const alter = acc.startsWith('#') ? acc.length : -acc.length;
  return pitchToMidi({ step: m[1] as Step, alter, octave: Number(m[3]) });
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
