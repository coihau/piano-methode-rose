// Lưu trên localStorage. Mọi truy cập đều bọc try/catch: chế độ ẩn danh, bị chặn site data
// hoặc hết dung lượng thì app vẫn chạy, chỉ là không nhớ được.

import type { Difficulty, Hand, PlayMode } from '../data/types.ts';
import type { LoopRange } from '../engine/loop.ts';
import { betterReading, type ReadingOptions } from '../engine/reading.ts';

const PREFIX = 'pmr.v1.';

function storage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export function loadJSON<T>(key: string, fallback: T): T {
  try {
    const raw = storage()?.getItem(PREFIX + key);
    if (raw == null) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function saveJSON(key: string, value: unknown): void {
  try {
    storage()?.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    // bỏ qua: không lưu được thì thôi
  }
}

// ---- Điểm cao nhất theo bài và tay ----

type BestScores = Record<string, Partial<Record<Hand, number>>>;

export function getBestScore(lessonId: string, hand: Hand): number | undefined {
  return loadJSON<BestScores>('bestScores', {})[lessonId]?.[hand];
}

/** Ghi điểm nếu cao hơn điểm cũ. Trả về true nếu là kỷ lục mới. */
export function recordScore(lessonId: string, hand: Hand, score: number): boolean {
  const all = loadJSON<BestScores>('bestScores', {});
  const prev = all[lessonId]?.[hand];
  if (prev !== undefined && prev >= score) return false;
  all[lessonId] = { ...all[lessonId], [hand]: score };
  saveJSON('bestScores', all);
  return true;
}

// ---- Tempo lần trước theo bài ----

export function getLastBpm(lessonId: string): number | undefined {
  return loadJSON<Record<string, number>>('lastBpm', {})[lessonId];
}

export function setLastBpm(lessonId: string, bpm: number): void {
  const all = loadJSON<Record<string, number>>('lastBpm', {});
  all[lessonId] = bpm;
  saveJSON('lastBpm', all);
}

// ---- Đoạn lặp theo bài (số ô viết) ----

export function getLoopRange(lessonId: string): LoopRange | undefined {
  const r = loadJSON<Record<string, LoopRange>>('loopRange', {})[lessonId];
  return r && Number.isFinite(r.from) && Number.isFinite(r.to) ? r : undefined;
}

export function setLoopRange(lessonId: string, range: LoopRange): void {
  const all = loadJSON<Record<string, LoopRange>>('loopRange', {});
  all[lessonId] = { from: range.from, to: range.to };
  saveJSON('loopRange', all);
}

// ---- Thiết bị MIDI đã chọn ----

export type SavedDevice = { id: string; name: string };

export function getSavedDevice(): SavedDevice | null {
  return loadJSON<SavedDevice | null>('midiDevice', null);
}

export function setSavedDevice(device: SavedDevice | null): void {
  saveJSON('midiDevice', device);
}

// ---- Độ lệch đã cân chỉnh (ms, trừ vào thời điểm bấm khi chấm) ----

export function getLatencyOffsetMs(): number {
  return loadJSON<number>('latencyOffsetMs', 0);
}

export function setLatencyOffsetMs(ms: number): void {
  saveJSON('latencyOffsetMs', ms);
}

// ---- Thiết lập chung ----

export type Settings = {
  hand: Hand;
  mode: PlayMode;
  difficulty: Difficulty;
  metronome: boolean;
  showFingering: boolean;
  strictWrong: boolean; // bấm sai là chốt sai: nốt đỏ ngay, bấm lại đúng không tính (mặc định tắt)
  keyboardHint: boolean; // bàn phím gợi ý phím sắp bấm dưới sheet
  tempoRamp: boolean; // tempo tăng dần: bắt đầu 60% tempo gợi ý, đạt từ 90 điểm thì tăng 5%
  playOwnNotes: boolean; // phát tiếng cho nốt người chơi bấm (mặc định tắt: đàn tự có tiếng)
  keyboardSim: boolean; // giả lập đàn bằng bàn phím máy tính
  singleStaffLhOctaves: 1 | 2; // khuông đơn: tay trái thấp hơn 1 hay 2 quãng tám
  autoHandAudible: boolean; // tập riêng một tay: phát tiếng tay app đánh thay
  loopCountIn: boolean; // lặp đoạn: đếm vào giữa các vòng
  midiOut: boolean; // nghe mẫu: gửi nốt ra MIDI Out để đàn phát tiếng
  midiOutId: string | null; // cổng MIDI Out đã chọn
  midiOutLocal: boolean; // khi gửi MIDI Out vẫn phát tiếng trên máy (mặc định tắt, tránh hai tiếng)
  debug: boolean; // chế độ gỡ lỗi: nhật ký giải thích vì sao mỗi phím bấm được tính đúng hay sai
  muted: boolean; // màn chơi: tắt âm thanh của app
  sheetPage: number; // cỡ trang A4 (%), xem SHEET_PAGE trong render/sheet.ts
  startOnKey: boolean; // theo tempo, lặp đoạn: chờ bấm một phím đàn rồi mới đếm vào
};

export const DEFAULT_SETTINGS: Settings = {
  hand: 'both',
  mode: 'tempo',
  difficulty: 'medium',
  metronome: true,
  showFingering: true,
  strictWrong: false,
  keyboardHint: true,
  tempoRamp: false,
  playOwnNotes: false,
  keyboardSim: false,
  singleStaffLhOctaves: 1,
  autoHandAudible: true,
  loopCountIn: true,
  midiOut: false,
  midiOutId: null,
  midiOutLocal: false,
  debug: false,
  startOnKey: true,
  sheetPage: 100,
  muted: false,
};

export function getSettings(): Settings {
  const saved = loadJSON<Partial<Settings>>('settings', {});
  // Bỏ hai thanh cũ (cỡ sheet, chiều ngang sheet) đã thay bằng cỡ trang.
  const { sheetZoom: _zoom, sheetWidth: _width, ...rest } = (saved && typeof saved === 'object' ? saved : {}) as Partial<
    Settings & { sheetZoom: number; sheetWidth: number }
  >;
  return { ...DEFAULT_SETTINGS, ...rest };
}

export function setSettings(settings: Settings): void {
  saveJSON('settings', settings);
}

// ---- Luyện đọc nốt ----

export function getReadingOptions(): ReadingOptions {
  const saved = loadJSON<Partial<ReadingOptions>>('readingOptions', {});
  return {
    clef: saved.clef === 'bass' || saved.clef === 'both' ? saved.clef : 'treble',
    sharps: saved.sharps === true,
  };
}

export function setReadingOptions(opts: ReadingOptions): void {
  saveJSON('readingOptions', opts);
}

export type ReadingBest = { firstTry: number; avgMs: number };
const readingKey = (o: ReadingOptions) => `${o.clef}${o.sharps ? '-fsharp' : ''}`;

export function getReadingBest(opts: ReadingOptions): ReadingBest | undefined {
  return loadJSON<Record<string, ReadingBest>>('readingBest', {})[readingKey(opts)];
}

/** Ghi kỷ lục nếu lượt này tốt hơn. Trả về true nếu là kỷ lục mới. */
export function recordReadingBest(opts: ReadingOptions, result: ReadingBest): boolean {
  const all = loadJSON<Record<string, ReadingBest>>('readingBest', {});
  if (!betterReading(result, all[readingKey(opts)])) return false;
  all[readingKey(opts)] = result;
  saveJSON('readingBest', all);
  return true;
}
