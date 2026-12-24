// Hash routing tối giản (GitHub Pages không có rewrite cho SPA).

import { useSyncExternalStore } from 'react';

export type Route =
  | { name: 'levels' }
  | { name: 'level'; level: number }
  | { name: 'setup'; lessonId: string }
  | { name: 'play'; lessonId: string }
  | { name: 'midi-test' }
  | { name: 'calibrate' }
  | { name: 'reading' }
  | { name: 'proof'; lessonId?: string } // chỉ lúc dev
  | { name: 'not-found' };

export function parseHash(hash: string): Route {
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  if (parts.length === 0) return { name: 'levels' };
  const [head, arg] = parts;
  if (head === 'level' && arg && /^\d+$/.test(arg)) return { name: 'level', level: Number(arg) };
  if (head === 'lesson' && arg) return { name: 'setup', lessonId: arg };
  if (head === 'play' && arg) return { name: 'play', lessonId: arg };
  if (head === 'midi-test') return { name: 'midi-test' };
  if (head === 'can-chinh') return { name: 'calibrate' };
  if (head === 'doc-not') return { name: 'reading' };
  if (head === 'proof') return { name: 'proof', lessonId: arg };
  return { name: 'not-found' };
}

export const href = {
  levels: () => '#/',
  level: (level: number) => `#/level/${level}`,
  setup: (lessonId: string) => `#/lesson/${encodeURIComponent(lessonId)}`,
  play: (lessonId: string) => `#/play/${encodeURIComponent(lessonId)}`,
  midiTest: () => '#/midi-test',
  calibrate: () => '#/can-chinh',
  reading: () => '#/doc-not',
};

export function navigate(hash: string): void {
  window.location.hash = hash;
}

function subscribe(cb: () => void): () => void {
  window.addEventListener('hashchange', cb);
  return () => window.removeEventListener('hashchange', cb);
}

export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash);
  return parseHash(hash);
}
