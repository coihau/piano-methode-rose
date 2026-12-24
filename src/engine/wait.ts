// Chế độ "Chờ đúng nốt" (đặc tả mục 7b): con trỏ dừng ở mỗi thời điểm có nốt cho tới khi bấm đủ
// các nốt mới của thời điểm đó. Thứ tự tự do, nốt đang ngân không phải bấm lại, dấu lặng tự bỏ qua.
// Không chấm nhịp và trường độ, chỉ đếm số lần bấm sai.

import type { ExpectedNote, HandId } from './timeline.ts';

/**
 * Một thời điểm có nốt mới của các tay được chấm. `others`: nốt của tay không chấm quanh thời điểm này
 * (từ thời điểm trước tới thời điểm sau), để người chơi vẫn đánh cả hai tay mà phím tay kia không bị tính sai.
 */
export type WaitStep = { beat: number; playIndex: number; notes: ExpectedNote[]; others: ExpectedNote[] };

export function buildWaitSteps(expected: readonly ExpectedNote[], hands: ReadonlySet<HandId>): WaitStep[] {
  const steps: WaitStep[] = [];
  for (const e of expected) {
    if (!hands.has(e.hand)) continue;
    const last = steps[steps.length - 1];
    if (last && Math.abs(last.beat - e.startBeat) < 1e-6) last.notes.push(e);
    else steps.push({ beat: e.startBeat, playIndex: e.playIndex, notes: [e], others: [] });
  }
  const unscored = expected.filter((e) => !hands.has(e.hand));
  steps.forEach((step, i) => {
    const from = i > 0 ? steps[i - 1].beat : -Infinity;
    const to = i + 1 < steps.length ? steps[i + 1].beat : Infinity;
    step.others = unscored.filter((e) => e.startBeat >= from - 1e-6 && e.startBeat <= to + 1e-6);
  });
  return steps;
}

export type WaitPress =
  /** Bấm đúng một nốt của thời điểm đang chờ. `stepDone`: đã đủ nốt, chuyển sang thời điểm sau. */
  | { type: 'hit'; note: ExpectedNote; stepDone: boolean }
  /** Bấm phím không thuộc thời điểm đang chờ; `paired` là nốt đang chờ gần cao độ nhất. */
  | { type: 'wrong'; midi: number; paired: ExpectedNote }
  /**
   * Bỏ qua: bấm lại nốt đã bấm của thời điểm này, bấm khi đã hết bài, hoặc bấm nốt của tay không chấm
   * (`otherHand` là nốt đó).
   */
  | { type: 'ignored'; otherHand?: ExpectedNote };

export class WaitTracker {
  private index = 0;
  private readonly pressed = new Set<number>();
  private readonly wrongByKey = new Map<number, number>();
  private wrong = 0;

  constructor(readonly steps: readonly WaitStep[]) {}

  get current(): WaitStep | undefined {
    return this.steps[this.index];
  }

  get stepIndex(): number {
    return this.index;
  }

  get finished(): boolean {
    return this.index >= this.steps.length;
  }

  get wrongCount(): number {
    return this.wrong;
  }

  /** Số lần bấm sai khi đang chờ nốt này. */
  wrongFor(key: number): number {
    return this.wrongByKey.get(key) ?? 0;
  }

  /** Các nốt của thời điểm đang chờ mà chưa bấm. */
  pending(): ExpectedNote[] {
    return this.current?.notes.filter((e) => !this.pressed.has(e.key)) ?? [];
  }

  press(midi: number): WaitPress {
    const step = this.current;
    if (!step) return { type: 'ignored' };
    const note = step.notes.find((e) => e.midi === midi && !this.pressed.has(e.key));
    if (note) {
      this.pressed.add(note.key);
      const stepDone = step.notes.every((e) => this.pressed.has(e.key));
      if (stepDone) {
        this.index++;
        this.pressed.clear();
      }
      return { type: 'hit', note, stepDone };
    }
    if (step.notes.some((e) => e.midi === midi)) return { type: 'ignored' };
    const other = step.others.find((e) => e.midi === midi);
    if (other) return { type: 'ignored', otherHand: other };
    const pending = this.pending();
    const paired = pending.reduce((a, b) => (Math.abs(b.midi - midi) < Math.abs(a.midi - midi) ? b : a));
    this.wrong++;
    this.wrongByKey.set(paired.key, this.wrongFor(paired.key) + 1);
    return { type: 'wrong', midi, paired };
  }

  /** Số lần bấm sai theo ô (ô viết trong sách), nhiều nhất trước. */
  wrongByMeasure(): { measure: number; count: number }[] {
    const by = new Map<number, number>();
    for (const step of this.steps)
      for (const e of step.notes) {
        const n = this.wrongFor(e.key);
        if (n) by.set(e.measure, (by.get(e.measure) ?? 0) + n);
      }
    return [...by].map(([measure, count]) => ({ measure, count })).sort((a, b) => b.count - a.count || a.measure - b.measure);
  }

  /** Số nốt có ít nhất một lần bấm sai. */
  notesWithErrors(): number {
    return this.wrongByKey.size;
  }
}
