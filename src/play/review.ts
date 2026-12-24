// Chọn kết quả để hiện ở màn Kết quả: "tệ nhất mọi lượt" hoặc từng lượt; danh sách lỗi.

import type { NoteResult, StrayPress } from '../engine/matcher.ts';
import type { ExpectedNote, HandId, Timeline } from '../engine/timeline.ts';
import { describeNote, describeStray, isPerfect } from '../render/feedback.ts';

export function severity(r: NoteResult): number {
  if (r.status === 'missed') return 5;
  if (r.status === 'wrong') return 4;
  if (r.status !== 'hit') return 0;
  return (r.timing !== 'on-time' ? 2 : 0) + (r.release && r.release !== 'ok' ? 1 : 0);
}

export function maxPass(tl: Timeline): number {
  return Math.max(1, ...tl.played.map((p) => p.pass));
}

/**
 * Kết quả hiện trên sheet. `pass = 'worst'`: mỗi nốt (theo tay, theo cao độ trong hợp âm) lấy lượt tệ nhất.
 * `pass = n`: mỗi ô lấy lượt n, ô không có lượt n thì lấy lượt cuối của ô đó.
 */
export function pickResults(
  tl: Timeline,
  results: readonly NoteResult[],
  pass: number | 'worst',
): { e: ExpectedNote; r: NoteResult }[] {
  const byKey = new Map(results.map((r) => [r.key, r]));
  const chosen = new Map<string, { e: ExpectedNote; r: NoteResult }>();
  const lastPass = new Map<number, number>();
  for (const p of tl.played) lastPass.set(p.measure, Math.max(lastPass.get(p.measure) ?? 0, p.pass));
  for (const e of tl.expected) {
    const r = byKey.get(e.key);
    if (!r) continue;
    const slot = `${e.noteId}|${e.hand}|${e.head}`; // hợp âm: mỗi cao độ một kết quả
    if (pass === 'worst') {
      const cur = chosen.get(slot);
      if (!cur || severity(r) > severity(cur.r)) chosen.set(slot, { e, r });
    } else if (e.pass === Math.min(pass, lastPass.get(e.measure) ?? 1)) {
      chosen.set(slot, { e, r });
    }
  }
  return [...chosen.values()];
}

export function strayPass(tl: Timeline, beat: number): number {
  let pass = 1;
  for (const p of tl.played) if (p.startBeat <= beat) pass = p.pass;
  return pass;
}

export function strayMeasure(tl: Timeline, beat: number): number {
  let m = tl.played[0]?.measure ?? 1;
  for (const p of tl.played) if (p.startBeat <= beat) m = p.measure;
  return m;
}

export type ErrorItem = {
  key: string;
  measure: number;
  pass: number;
  hand: HandId;
  text: string;
  order: number;
};

/** Danh sách lỗi theo thứ tự chơi. */
export function errorList(
  tl: Timeline,
  results: readonly NoteResult[],
  strays: readonly StrayPress[],
  strayBeats: ReadonlyMap<number, number>,
): ErrorItem[] {
  const items: ErrorItem[] = [];
  for (const r of results) {
    if (isPerfect(r)) continue;
    const e = tl.expected[r.key];
    items.push({ key: `n${r.key}`, measure: e.measure, pass: e.pass, hand: e.hand, text: describeNote(e, r, strays), order: e.startBeat });
  }
  for (const s of strays) {
    if (s.kind !== 'extra') continue; // sai nốt đã nằm trong mô tả của nốt đi cặp
    const beat = strayBeats.get(s.id) ?? 0;
    const measure = strayMeasure(tl, beat);
    items.push({
      key: `s${s.id}`,
      measure,
      pass: strayPass(tl, beat),
      hand: s.hand,
      text: describeStray(s, measure),
      order: beat,
    });
  }
  return items.sort((a, b) => a.order - b.order);
}
