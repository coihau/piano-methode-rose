// Thứ tự chơi các ô nhịp: dấu lặp, D.C., FIN và ô lấy đà. Thuần TS.

import type { Lesson } from '../data/types.ts';
import { beatsPerMeasure, parseLesson, type Item, type ParsedMeasure } from './notation.ts';

export type PlayedMeasure = {
  /** Số ô viết trong sách, đánh từ 1; ô lấy đà là 0. */
  measure: number;
  /** Lượt thứ mấy đi qua ô này (1, 2…). */
  pass: number;
};

type RepeatInfo = Pick<Lesson, 'pickupBeats' | 'repeatStart' | 'repeatEnd' | 'fine' | 'daCapo'> & {
  systemBreaks: number[];
};

/** Ô bắt đầu của đoạn lặp kết thúc ở ô `end`: dấu mở lặp gần nhất phía trước, nếu không có thì ngay sau dấu kết lặp trước đó (hoặc đầu bài). */
function repeatStartFor(end: number, starts: number[], ends: number[]): number {
  const prevEnd = Math.max(0, ...ends.filter((e) => e < end));
  const candidates = starts.filter((s) => s <= end && s > prevEnd);
  return candidates.length ? Math.max(...candidates) : prevEnd + 1;
}

export function measurePlayOrder(lesson: RepeatInfo): PlayedMeasure[] {
  const total = lesson.systemBreaks.reduce((a, b) => a + b, 0);
  const starts = lesson.repeatStart ?? [];
  const ends = lesson.repeatEnd ?? [];
  const order: PlayedMeasure[] = [];
  const passes = new Map<number, number>();
  const takenRepeats = new Set<number>();
  let dcTaken = false;

  if (lesson.pickupBeats) order.push({ measure: 0, pass: 1 });

  let m = 1;
  while (m <= total) {
    const pass = (passes.get(m) ?? 0) + 1;
    passes.set(m, pass);
    order.push({ measure: m, pass });
    if (order.length > 10 * total + 10) throw new Error('Vòng lặp vô hạn khi tính thứ tự ô');

    if (dcTaken && lesson.fine === m) break;
    // Sau D.C. không lặp lại các đoạn có dấu lặp (quy ước thông thường).
    if (!dcTaken && ends.includes(m) && !takenRepeats.has(m)) {
      takenRepeats.add(m);
      m = repeatStartFor(m, starts, ends);
      continue;
    }
    if (!dcTaken && lesson.daCapo === m) {
      dcTaken = true;
      m = 1;
      continue;
    }
    m++;
  }
  return order;
}

/** Số ô chơi (không tính ô lấy đà). */
export function playedMeasureCount(lesson: RepeatInfo): number {
  return measurePlayOrder(lesson).filter((p) => p.measure > 0).length;
}

// ---- Dòng thời gian đầy đủ: các ô chơi theo thứ tự và mọi nốt phải bấm ----

export type HandId = 'rh' | 'lh';

export type PlayedMeasureInfo = PlayedMeasure & {
  /** Phách bắt đầu, tính từ đầu bài (0 = phách đầu của ô chơi đầu tiên, kể cả ô lấy đà). */
  startBeat: number;
  beats: number;
};

export type ExpectedNote = {
  /** Vị trí trong mảng `expected`. */
  key: number;
  /** Id nốt viết trên sheet: `m<ô>-<khuông>-<thứ tự>`. */
  noteId: string;
  hand: HandId;
  /** Cao độ phải bấm (khuông đơn: tay trái = cao độ viết trừ 12 hoặc 24). */
  midi: number;
  /** Chỉ số trong `played`. */
  playIndex: number;
  measure: number;
  pass: number;
  startBeat: number;
  endBeat: number;
  /** Nốt kết thúc đúng lúc hết bài: không xét "dài". */
  isLast: boolean;
  /** Số ngón ghi trong sách cho tay này (nếu có). */
  finger?: number;
};

export type Timeline = {
  measures: ParsedMeasure[];
  measureByNumber: Map<number, ParsedMeasure>;
  played: PlayedMeasureInfo[];
  /** Mọi nốt phải bấm (cả hai tay), sắp theo thời điểm. */
  expected: ExpectedNote[];
  totalBeats: number;
  beatsPerMeasure: number;
};

export function noteId(measure: number, staff: HandId, index: number): string {
  return `m${measure}-${staff}-${index}`;
}

export type TimelineOptions = {
  /** Khuông đơn: tay trái thấp hơn tay phải bao nhiêu quãng tám. */
  singleStaffLhOctaves: 1 | 2;
};

/** `order`: thứ tự ô chơi khác với thứ tự của bài (chế độ lặp đoạn); bỏ trống thì tính theo dấu lặp, D.C. */
export function buildTimeline(lesson: Lesson, opts: TimelineOptions, order?: readonly PlayedMeasure[]): Timeline {
  const measures = parseLesson(lesson);
  const measureByNumber = new Map(measures.map((m) => [m.number, m]));
  const played: PlayedMeasureInfo[] = [];
  let beat = 0;
  for (const p of order ?? measurePlayOrder(lesson)) {
    const m = measureByNumber.get(p.measure);
    if (!m) throw new Error(`${lesson.id}: thiếu dữ liệu ô ${p.measure}`);
    played.push({ ...p, startBeat: beat, beats: m.beats });
    beat += m.beats;
  }

  const expected: Omit<ExpectedNote, 'key' | 'isLast'>[] = [];
  played.forEach((p, playIndex) => {
    const m = measureByNumber.get(p.measure)!;
    const add = (items: Item[], staff: HandId) =>
      items.forEach((it, index) => {
        if (it.kind !== 'note') return;
        const base = {
          noteId: noteId(m.number, staff, index),
          playIndex,
          measure: m.number,
          pass: p.pass,
          startBeat: p.startBeat + it.startBeat,
          endBeat: p.startBeat + it.startBeat + it.beats,
        };
        const finger = (f: number | undefined) => (f ? { finger: f } : {});
        if (lesson.staves === 'single') {
          expected.push({ ...base, hand: 'rh', midi: it.midi, ...finger(it.finger) });
          expected.push({ ...base, hand: 'lh', midi: it.midi - 12 * opts.singleStaffLhOctaves, ...finger(it.fingerLh) });
        } else {
          expected.push({ ...base, hand: staff, midi: it.midi, ...finger(it.finger) });
        }
      });
    add(m.rh, 'rh');
    add(m.lh, 'lh');
  });
  expected.sort((a, b) => a.startBeat - b.startBeat || (a.hand === b.hand ? 0 : a.hand === 'rh' ? -1 : 1));

  return {
    measures,
    measureByNumber,
    played,
    expected: expected.map((e, key) => ({ ...e, key, isLast: e.endBeat >= beat })),
    totalBeats: beat,
    beatsPerMeasure: beatsPerMeasure(lesson.time),
  };
}

/**
 * Nhãn các phách đếm vào (đặc tả mục 6): 1 ô (nhịp 2/4 đếm 2 ô); bài có lấy đà đếm thêm
 * cho đủ ô, ví dụ 4/4 lấy đà 2 phách: 1 2 3 4, 1 2, rồi vào ở phách 3.
 */
/** Số phách đếm vào trước khi vào bài (và khi tiếp tục sau tạm dừng): đếm ngược 4-3-2-1 với mọi nhịp. */
export const COUNT_IN_BEATS = 4;

/** Nhãn phách (1…n) của các phách đếm vào, khớp với phách của nốt đầu bài (có xét ô lấy đà). */
export function countInLabels(lesson: Pick<Lesson, 'time' | 'pickupBeats'>): number[] {
  return Array.from({ length: COUNT_IN_BEATS }, (_, i) => beatLabel(lesson, i - COUNT_IN_BEATS));
}

/** Nhãn phách (1…n) của phách thứ `beat` tính từ đầu bài, có xét ô lấy đà. */
export function beatLabel(lesson: Pick<Lesson, 'time' | 'pickupBeats'>, beat: number): number {
  const bpm = beatsPerMeasure(lesson.time);
  const shift = lesson.pickupBeats ? bpm - lesson.pickupBeats : 0;
  return ((((Math.floor(beat) + shift) % bpm) + bpm) % bpm) + 1;
}
