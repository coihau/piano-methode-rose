// Gộp mọi nguồn nốt (đàn MIDI, giả lập bàn phím) thành một luồng chung và theo dõi phím đang giữ.

import type { NoteEvent } from './parse.ts';

type Listener = (ev: NoteEvent) => void;

class InputHub {
  private listeners = new Set<Listener>();
  private held = new Set<number>();

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  emit(ev: NoteEvent): void {
    if (ev.type === 'on') this.held.add(ev.midi);
    else this.held.delete(ev.midi);
    for (const fn of this.listeners) fn(ev);
  }

  /** Nhả mọi phím đang giữ (khi mất kết nối, mất focus cửa sổ…). */
  releaseAll(source: NoteEvent['source'], time: number): void {
    for (const midi of [...this.held]) {
      this.emit({ type: 'off', midi, velocity: 0, channel: 0, time, source });
    }
  }

  heldNotes(): ReadonlySet<number> {
    return this.held;
  }
}

export const inputHub = new InputHub();
