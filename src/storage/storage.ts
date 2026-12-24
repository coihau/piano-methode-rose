// Lưu trên localStorage. Mọi truy cập đều bọc try/catch: chế độ ẩn danh, bị chặn site data
// hoặc hết dung lượng thì app vẫn chạy, chỉ là không nhớ được.

import type { Difficulty, Hand, PlayMode } from '../data/types.ts';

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
  playOwnNotes: boolean; // phát tiếng cho nốt người chơi bấm (mặc định tắt: đàn tự có tiếng)
  keyboardSim: boolean; // giả lập đàn bằng bàn phím máy tính
  singleStaffLhOctaves: 1 | 2; // khuông đơn: tay trái thấp hơn 1 hay 2 quãng tám
};

export const DEFAULT_SETTINGS: Settings = {
  hand: 'both',
  mode: 'tempo',
  difficulty: 'medium',
  metronome: true,
  showFingering: true,
  strictWrong: false,
  playOwnNotes: false,
  keyboardSim: false,
  singleStaffLhOctaves: 1,
};

export function getSettings(): Settings {
  const saved = loadJSON<Partial<Settings>>('settings', {});
  return { ...DEFAULT_SETTINGS, ...(saved && typeof saved === 'object' ? saved : {}) };
}

export function setSettings(settings: Settings): void {
  saveJSON('settings', settings);
}
