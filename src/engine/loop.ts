// Chế độ "Lặp đoạn" (đặc tả mục 7d): chọn đoạn theo ô viết, dựng dòng thời gian của đoạn, nốt phải bấm
// và điểm của từng vòng. Thuần TS.
//
// Đoạn tính theo ô viết trong sách và chơi theo đúng đường chơi của bài: dấu lặp và D.C. trong đoạn vẫn
// quay lại, tới FIN (sau D.C.) là hết vòng. Quay về ô trước đầu đoạn thì bỏ qua tới khi vào lại đoạn;
// đi tiếp qua ô cuối đoạn là hết vòng.

import type { Lesson } from '../data/types.ts';
import type { NoteResult, StrayPress } from './matcher.ts';
import { computeScore, type ScoreSummary } from './score.ts';
import {
  buildTimeline,
  measurePlayOrder,
  pulseOf,
  type ExpectedNote,
  type Meter,
  type PlayedMeasure,
  type Timeline,
  type TimelineOptions,
} from './timeline.ts';

/** Ô đầu và ô cuối của đoạn (số ô viết, ô lấy đà là 0). */
export type LoopRange = { from: number; to: number };

type RangeInfo = Pick<Lesson, 'systemBreaks' | 'pickupBeats' | 'hardSections'>;

/** Ô viết đầu tiên (0 nếu có ô lấy đà) và cuối cùng của bài. */
export function measureBounds(lesson: RangeInfo): { first: number; last: number } {
  return { first: lesson.pickupBeats ? 0 : 1, last: lesson.systemBreaks.reduce((a, b) => a + b, 0) };
}

/** Đưa đoạn về trong bài, ô đầu không sau ô cuối. */
export function clampRange(lesson: RangeInfo, range: LoopRange): LoopRange {
  const { first, last } = measureBounds(lesson);
  const clamp = (n: number) => Math.min(last, Math.max(first, Math.round(n)));
  const a = clamp(range.from);
  const b = clamp(range.to);
  return a <= b ? { from: a, to: b } : { from: b, to: a };
}

/** Đoạn mặc định: đoạn khó đầu tiên của bài, không có thì 4 ô đầu. */
export function defaultLoopRange(lesson: RangeInfo): LoopRange {
  const hard = lesson.hardSections?.[0];
  if (hard) return clampRange(lesson, { from: hard[0], to: hard[1] });
  const { first, last } = measureBounds(lesson);
  return { from: first, to: Math.min(last, first + 3) };
}

/**
 * Thứ tự chơi của đoạn `from`–`to`, lấy từ đường chơi của cả bài (dấu lặp, D.C., FIN), bắt đầu từ lần đầu
 * gặp ô `from`. Các ô trước đầu đoạn (sau khi quay lại) bị bỏ qua; gặp ô sau cuối đoạn thì dừng.
 */
export function loopOrder(lesson: Parameters<typeof measurePlayOrder>[0], range: LoopRange): PlayedMeasure[] {
  const full = measurePlayOrder(lesson);
  const order: PlayedMeasure[] = [];
  const passes = new Map<number, number>();
  for (let i = full.findIndex((p) => p.measure === range.from); i >= 0 && i < full.length; i++) {
    const m = full[i].measure;
    if (m > range.to) break;
    if (m < range.from) continue;
    const pass = (passes.get(m) ?? 0) + 1;
    passes.set(m, pass);
    order.push({ measure: m, pass });
  }
  return order;
}

/** Dòng thời gian của một vòng: phách 0 là đầu đoạn; nốt kết thúc đúng lúc hết đoạn không xét "dài". */
export function buildLoopTimeline(lesson: Lesson, opts: TimelineOptions, range: LoopRange): Timeline {
  return buildTimeline(lesson, opts, loopOrder(lesson, clampRange(lesson, range)));
}

/**
 * Nhịp, đơn vị phách và ô lấy đà dùng cho đếm vào và nhãn phách của đoạn: nhịp có hiệu lực tại ô đầu đoạn
 * (bài đổi nhịp giữa chừng), chỉ có lấy đà khi đoạn bắt đầu ở ô lấy đà.
 */
export function loopMeter(lesson: Pick<Lesson, 'time' | 'pickupBeats' | 'pulse'> & { measures?: Lesson['measures'] }, range: LoopRange): Meter {
  let time = lesson.time;
  const offset = lesson.pickupBeats ? 0 : 1;
  (lesson.measures ?? []).slice(0, Math.max(0, range.from - offset + 1)).forEach((m) => {
    if (m.time) time = m.time;
  });
  const pulse = pulseOf(lesson);
  return range.from === 0 && lesson.pickupBeats ? { time, pickupBeats: lesson.pickupBeats, pulse } : { time, pulse };
}

/**
 * Đoạn liên tục để "Luyện đoạn sai": từ ô có lỗi đầu tiên tới ô có lỗi cuối cùng (số ô viết).
 * Không có lỗi thì null.
 */
export function errorSpan(measures: Iterable<number>): LoopRange | null {
  let from = Infinity;
  let to = -Infinity;
  for (const m of measures) {
    from = Math.min(from, m);
    to = Math.max(to, m);
  }
  return from <= to ? { from, to } : null;
}

/**
 * Các vòng lặp nối nhau trên một đồng hồ chung. Vòng r (đánh từ 0) bắt đầu ở phách `r × roundBeats`;
 * nếu có đếm vào giữa các vòng thì phần đếm vào nằm ngay trước đó (vòng đầu luôn có đếm vào, ở phách âm).
 * Nốt của vòng r có key `r × size + key trong đoạn`.
 */
export class LoopPlan {
  /** Số nốt phải bấm mỗi vòng (mọi tay). */
  readonly size: number;
  readonly segmentBeats: number;
  /** Số phách từ đầu vòng này tới đầu vòng sau. */
  readonly roundBeats: number;

  constructor(
    readonly segment: Timeline,
    /** Số phách đếm vào giữa hai vòng (0 = vòng sau vào liền). */
    readonly gapBeats: number,
  ) {
    this.size = segment.expected.length;
    this.segmentBeats = segment.totalBeats;
    this.roundBeats = segment.totalBeats + gapBeats;
  }

  roundStart(round: number): number {
    return round * this.roundBeats;
  }

  /** Vòng chứa phách `beat`: gồm phần đếm vào ngay trước vòng và phần nhạc của vòng. */
  roundAt(beat: number): number {
    return Math.max(0, Math.floor((beat + this.gapBeats) / this.roundBeats + 1e-9));
  }

  /** Phách trong đoạn (âm khi đang đếm vào trước vòng). */
  localBeat(beat: number): number {
    return beat - this.roundStart(this.roundAt(beat));
  }

  /** Nốt phải bấm của vòng `round`, phách tính từ đầu vòng đầu tiên. */
  roundNotes(round: number): ExpectedNote[] {
    const offset = this.roundStart(round);
    const shift = round * this.segment.played.length;
    return this.segment.expected.map((e) => ({
      ...e,
      key: round * this.size + e.key,
      playIndex: shift + e.playIndex,
      pass: round + 1,
      startBeat: e.startBeat + offset,
      endBeat: e.endBeat + offset,
    }));
  }

  roundOfKey(key: number): number {
    return this.size ? Math.floor(key / this.size) : 0;
  }

  /** Key trong đoạn (chỉ số trong `segment.expected`). */
  localKey(key: number): number {
    return this.size ? key % this.size : key;
  }

  /** Nốt trên sheet ứng với nốt của một vòng: phách trong đoạn, giữ key của vòng (mỗi vòng sáng lại được). */
  localNote(key: number): ExpectedNote {
    return { ...this.segment.expected[this.localKey(key)], key, pass: this.roundOfKey(key) + 1 };
  }

  /**
   * Điểm của một vòng: các nốt của vòng đó và nốt thừa bấm trong vòng (kể cả lúc đếm vào ngay trước vòng).
   * `results`/`strays` là của cả lượt chơi, thời điểm tính bằng ms theo đồng hồ chung.
   */
  roundScore(round: number, results: readonly NoteResult[], strays: readonly StrayPress[], beatMs: number): ScoreSummary {
    const own = results.filter((r) => this.roundOfKey(r.key) === round);
    const extras = strays.filter((s) =>
      s.pairedKey !== undefined ? this.roundOfKey(s.pairedKey) === round : this.roundAt(s.time / beatMs) === round,
    );
    return computeScore(own, extras);
  }
}
