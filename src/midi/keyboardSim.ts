// Giả lập đàn bằng bàn phím máy tính, để phát triển và thử khi không có đàn.
// Dùng event.code nên không phụ thuộc kiểu gõ (Telex/VNI vẫn chạy).

import { inputHub } from './inputHub.ts';

// Hàng dưới: Z = Đô của quãng gốc; hàng trên: Q = Đô quãng gốc + 1.
const LOWER: Record<string, number> = {
  KeyZ: 0, KeyS: 1, KeyX: 2, KeyD: 3, KeyC: 4, KeyV: 5, KeyG: 6, KeyB: 7, KeyH: 8, KeyN: 9,
  KeyJ: 10, KeyM: 11, Comma: 12, KeyL: 13, Period: 14, Semicolon: 15, Slash: 16,
};
const UPPER: Record<string, number> = {
  KeyQ: 12, Digit2: 13, KeyW: 14, Digit3: 15, KeyE: 16, KeyR: 17, Digit5: 18, KeyT: 19,
  Digit6: 20, KeyY: 21, Digit7: 22, KeyU: 23, KeyI: 24, Digit9: 25, KeyO: 26, Digit0: 27, KeyP: 28,
};

export const KEY_OFFSETS: Record<string, number> = { ...LOWER, ...UPPER };

const MIN_BASE = 24; // C1
const MAX_BASE = 72; // C5
export const DEFAULT_BASE = 48; // Z = Đô3, Q = Đô4 (Đô giữa)

type Listener = (base: number) => void;

class KeyboardSim {
  private enabled = false;
  private base = DEFAULT_BASE;
  private down = new Map<string, number>(); // code → midi đang bấm
  private listeners = new Set<Listener>();

  private onKeyDown = (e: KeyboardEvent) => {
    if (isTyping(e.target) || e.ctrlKey || e.altKey || e.metaKey) return;
    if (e.code === 'BracketLeft' || e.code === 'BracketRight') {
      if (!e.repeat) this.shift(e.code === 'BracketLeft' ? -12 : 12);
      e.preventDefault();
      return;
    }
    const offset = KEY_OFFSETS[e.code];
    if (offset === undefined) return;
    e.preventDefault();
    if (e.repeat || this.down.has(e.code)) return;
    const midi = this.base + offset;
    this.down.set(e.code, midi);
    inputHub.emit({ type: 'on', midi, velocity: 90, channel: 0, time: e.timeStamp, source: 'keyboard' });
  };

  private onKeyUp = (e: KeyboardEvent) => {
    const midi = this.down.get(e.code);
    if (midi === undefined) return;
    this.down.delete(e.code);
    inputHub.emit({ type: 'off', midi, velocity: 0, channel: 0, time: e.timeStamp, source: 'keyboard' });
  };

  private onBlur = () => this.releaseAll();

  setEnabled(on: boolean): void {
    if (on === this.enabled) return;
    this.enabled = on;
    if (on) {
      window.addEventListener('keydown', this.onKeyDown);
      window.addEventListener('keyup', this.onKeyUp);
      window.addEventListener('blur', this.onBlur);
    } else {
      window.removeEventListener('keydown', this.onKeyDown);
      window.removeEventListener('keyup', this.onKeyUp);
      window.removeEventListener('blur', this.onBlur);
      this.releaseAll();
    }
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  getBase(): number {
    return this.base;
  }

  shift(semitones: number): void {
    this.releaseAll();
    this.base = Math.min(MAX_BASE, Math.max(MIN_BASE, this.base + semitones));
    for (const fn of this.listeners) fn(this.base);
  }

  onBaseChange(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  private releaseAll(): void {
    const now = performance.now();
    for (const midi of this.down.values()) {
      inputHub.emit({ type: 'off', midi, velocity: 0, channel: 0, time: now, source: 'keyboard' });
    }
    this.down.clear();
  }
}

const TEXT_INPUT_TYPES = new Set(['text', 'number', 'search', 'email', 'password', 'url', 'tel']);

/** Đang gõ chữ trong ô nhập: phím tắt không được bắt. */
export function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target instanceof HTMLInputElement) return TEXT_INPUT_TYPES.has(target.type);
  return target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable;
}

export const keyboardSim = new KeyboardSim();
