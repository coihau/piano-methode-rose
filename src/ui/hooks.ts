import { createContext, useContext, useEffect, useState, useSyncExternalStore } from 'react';
import { inputHub } from '../midi/inputHub.ts';
import { keyboardSim } from '../midi/keyboardSim.ts';
import { midiService, type MidiSnapshot } from '../midi/MidiService.ts';
import type { NoteEvent } from '../midi/parse.ts';
import type { Settings } from '../storage/storage.ts';

export function useMidi(): MidiSnapshot {
  return useSyncExternalStore(midiService.subscribe, midiService.getSnapshot);
}

/** Tập phím đang giữ (từ mọi nguồn) và sự kiện nốt gần nhất. */
export function useHeldNotes(): { held: ReadonlySet<number>; last: NoteEvent | null } {
  const [state, setState] = useState<{ held: ReadonlySet<number>; last: NoteEvent | null }>(() => ({
    held: new Set(inputHub.heldNotes()),
    last: null,
  }));
  useEffect(
    () =>
      inputHub.subscribe((ev) => {
        setState((prev) => ({ held: new Set(inputHub.heldNotes()), last: ev.type === 'on' ? ev : prev.last }));
      }),
    [],
  );
  return state;
}

export function useInputEvents(fn: (ev: NoteEvent) => void): void {
  useEffect(() => inputHub.subscribe(fn), [fn]);
}

export function useSimBase(): number {
  const [base, setBase] = useState(keyboardSim.getBase());
  useEffect(() => keyboardSim.onBaseChange(setBase), []);
  return base;
}

export type SettingsApi = { settings: Settings; update: (patch: Partial<Settings>) => void };

export const SettingsContext = createContext<SettingsApi | null>(null);

export function useSettings(): SettingsApi {
  const api = useContext(SettingsContext);
  if (!api) throw new Error('SettingsContext chưa được cung cấp');
  return api;
}
