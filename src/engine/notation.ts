// Đọc cú pháp nốt của dữ liệu bài học (đặc tả mục 9). Thuần TS.
//
//   C5/q@1|5   nốt Đô5 nốt đen, ngón 1 tay phải, ngón 5 tay trái (khuông đơn)
//   (D5/q ...  mở dấu luyến; ... E5/q)  đóng dấu luyến
//   F#4/h!     dấu thăng nhắc (vẽ trong ngoặc)
//   R/q R/h R/m  dấu lặng đen, trắng, cả ô

import { parsePitch } from '../music/notes.ts';
import type { Lesson, TimeSig } from '../data/types.ts';

export type DurationCode = 'w' | 'h.' | 'h' | 'q' | 'm';

export const DURATION_BEATS: Record<Exclude<DurationCode, 'm'>, number> = { w: 4, 'h.': 3, h: 2, q: 1 };

export type NoteItem = {
  kind: 'note';
  pitch: string; // như trong dữ liệu, ví dụ "F#4"
  midi: number;
  duration: DurationCode;
  beats: number;
  startBeat: number; // tính từ đầu ô
  finger?: number; // khuông đôi: ngón của tay khuông này; khuông đơn: ngón tay phải
  fingerLh?: number; // khuông đơn: ngón tay trái
  slurStart: boolean;
  slurEnd: boolean;
  courtesy: boolean;
};

export type RestItem = {
  kind: 'rest';
  duration: DurationCode;
  beats: number;
  startBeat: number;
};

export type Item = NoteItem | RestItem;

export class NotationError extends Error {}

const TOKEN_RE = /^(\(?)(R|[A-G](?:#|b)?-?\d)\/(w|h\.|h|q|m)(!?)(?:@(\d)(?:\|(\d))?)?(\)?)$/;

export function beatsPerMeasure(time: TimeSig): number {
  return Number(time.split('/')[0]);
}

/** Đọc một chuỗi nốt của một khuông trong một ô. `measureBeats` dùng cho dấu lặng cả ô. */
export function parseVoice(text: string, measureBeats: number): Item[] {
  const items: Item[] = [];
  let beat = 0;
  // Cho phép viết "( C5/q" hoặc "E5/q )" có dấu cách.
  const tokens = text.replace(/\(\s+/g, '(').replace(/\s+\)/g, ')').trim().split(/\s+/).filter(Boolean);
  for (const token of tokens) {
    const m = TOKEN_RE.exec(token);
    if (!m) throw new NotationError(`Không đọc được "${token}"`);
    const [, open, pitch, duration, bang, f1, f2, close] = m;
    const dur = duration as DurationCode;
    if (pitch === 'R') {
      if (open || close || bang || f1) throw new NotationError(`Dấu lặng không có luyến/ngón/dấu nhắc: "${token}"`);
      const beats = dur === 'm' ? measureBeats : DURATION_BEATS[dur];
      items.push({ kind: 'rest', duration: dur, beats, startBeat: beat });
      beat += beats;
      continue;
    }
    if (dur === 'm') throw new NotationError(`"/m" chỉ dùng cho dấu lặng cả ô: "${token}"`);
    const midi = parsePitch(pitch);
    if (midi === null) throw new NotationError(`Cao độ sai: "${token}"`);
    const beats = DURATION_BEATS[dur];
    items.push({
      kind: 'note',
      pitch,
      midi,
      duration: dur,
      beats,
      startBeat: beat,
      ...(f1 ? { finger: Number(f1) } : {}),
      ...(f2 ? { fingerLh: Number(f2) } : {}),
      slurStart: open === '(',
      slurEnd: close === ')',
      courtesy: bang === '!',
    });
    beat += beats;
  }
  return items;
}

export type ParsedMeasure = {
  /** Số ô trong sách; ô lấy đà là 0. */
  number: number;
  beats: number;
  rh: Item[];
  lh: Item[]; // khuông đơn: rỗng
};

/** Đọc toàn bộ nốt của bài. measures[0] là ô lấy đà nếu bài có `pickupBeats`. */
export function parseLesson(lesson: Lesson): ParsedMeasure[] {
  const full = beatsPerMeasure(lesson.time);
  const offset = lesson.pickupBeats ? 0 : 1;
  return lesson.measures.map((m, i) => {
    const number = i + offset;
    const beats = number === 0 ? lesson.pickupBeats! : full;
    const where = `${lesson.id}, ô ${number}`;
    try {
      return {
        number,
        beats,
        rh: parseVoice(m.rh, beats),
        lh: lesson.staves === 'grand' ? parseVoice(m.lh ?? '', beats) : [],
      };
    } catch (err) {
      throw new NotationError(`${where}: ${(err as Error).message}`);
    }
  });
}

/** Tổng số phách của một khuông. */
export function voiceBeats(items: Item[]): number {
  return items.reduce((sum, it) => sum + it.beats, 0);
}
