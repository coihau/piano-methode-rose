// Nhật ký của chế độ gỡ lỗi: các phiên chơi ghi vào, bảng nhật ký trên màn hình chơi đọc ra.

import type { DebugLevel, DebugLine } from '../engine/debugLog.ts';

export type DebugEntry = DebugLine & { id: number; clock: string };

/** Giữ chừng này dòng gần nhất. */
const MAX_ENTRIES = 3000;

function clockText(d: Date): string {
  const p = (n: number, w = 2) => String(n).padStart(w, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}.${p(d.getMilliseconds(), 3)}`;
}

class DebugLog {
  private entries: DebugEntry[] = [];
  private nextId = 0;
  private listeners = new Set<() => void>();

  push(line: DebugLine): void {
    this.entries.push({ ...line, id: this.nextId++, clock: clockText(new Date()) });
    if (this.entries.length > MAX_ENTRIES) this.entries.splice(0, this.entries.length - MAX_ENTRIES);
    this.notify();
  }

  log(level: DebugLevel, text: string): void {
    this.push({ level, text });
  }

  clear(): void {
    this.entries = [];
    this.notify();
  }

  getAll(): readonly DebugEntry[] {
    return this.entries;
  }

  toText(): string {
    return this.entries.map((e) => `${e.clock} [${e.level}] ${e.text}`).join('\n');
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  private notify(): void {
    for (const fn of this.listeners) fn();
  }
}

export const debugLog = new DebugLog();
