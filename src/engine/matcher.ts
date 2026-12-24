// Ghép nốt người chơi bấm với nốt trong bài và xét trường độ (đặc tả mục 8). Thuần TS, chạy theo luồng:
// gọi noteOn/noteOff khi có sự kiện, advance(t) đều đặn để chốt nốt bỏ lỡ, finish(t) khi hết bài.
// Mọi thời điểm tính bằng ms theo đồng hồ bài (0 = phách đầu tiên), đã trừ độ lệch cân chỉnh.
//
// Hợp âm: mỗi cao độ là một nốt riêng, bấm theo thứ tự nào cũng được trong cửa sổ.
// Dấu nối: nốt được nối tới không có trong danh sách nốt phải bấm (nốt đầu chuỗi kéo dài tới hết chuỗi), nên
// lúc đó vẫn giữ phím là đúng; nhả rồi bấm lại cùng phím thì bỏ qua (không ghép, không tính nốt thừa).

import type { Difficulty, Pulse } from '../data/types.ts';
import {
  LONG_BEAT_FRACTION,
  LONG_MIN_MS,
  SHORT_DURATION_FRACTION,
  SHORT_MIN_MS,
  timingWindowMs,
} from './config.ts';
import { PULSE_BEATS, quarterMs, type ExpectedNote, type HandId } from './timeline.ts';

export type Timing = 'on-time' | 'early' | 'late';
export type Release = 'ok' | 'short' | 'long';
/** pending: còn trong cửa sổ; hit: đã ghép; wrong: hết cửa sổ, chỉ có nốt sai đi cặp; missed: bỏ lỡ. */
export type NoteStatus = 'pending' | 'hit' | 'wrong' | 'missed';

export type NoteResult = {
  key: number;
  status: NoteStatus;
  timing?: Timing;
  /** Lệch lúc bấm so với nốt (ms, âm là sớm). */
  deltaMs?: number;
  release?: Release;
  pressTime?: number;
  releaseTime?: number;
  /** Id của nốt sai đi cặp với nốt này (nếu có). */
  wrongPressId?: number;
};

/** Nốt bấm không ghép được với nốt nào. */
export type StrayPress = {
  id: number;
  midi: number;
  time: number;
  hand: HandId;
  /** wrong: sai nốt (đi cặp với một nốt đang chờ cùng tay); extra: nốt thừa. */
  kind: 'wrong' | 'extra';
  pairedKey?: number;
};

export type MatchChange = { type: 'note'; key: number } | { type: 'stray'; id: number };

/** Nốt phải bấm kèm thời điểm (ms). */
export type TimedNote = ExpectedNote & { startMs: number; endMs: number };

/** Một nốt gần lúc bấm, để giải thích vì sao phím bấm không ghép được với nó. */
export type NearNote = { note: TimedNote; scored: boolean; result?: NoteResult };

/** Dấu vết từng quyết định của bộ ghép nốt (chế độ gỡ lỗi). Các kết quả là bản chụp lúc đó. */
export type MatchTrace =
  | { type: 'hit'; midi: number; t: number; note: TimedNote; result: NoteResult; replacedStray?: StrayPress }
  | { type: 'locked'; midi: number; t: number; note: TimedNote }
  | { type: 'tied'; midi: number; t: number; note: TimedNote }
  | { type: 'stray'; midi: number; t: number; stray: StrayPress; paired?: TimedNote; near: NearNote[] }
  | { type: 'unscored-hand'; midi: number; t: number; hand: HandId; near: NearNote[] }
  | { type: 'close'; note: TimedNote; result: NoteResult; stray?: StrayPress }
  | { type: 'long'; t: number; note: TimedNote; longMs: number }
  | { type: 'release'; midi: number; t: number; note: TimedNote; release: Release; shortMs: number; longMs: number; atEnd: boolean };

export type MatcherOptions = {
  /** Tempo theo đơn vị phách `pulse` (mặc định nốt đen). */
  bpm: number;
  pulse?: Pulse;
  difficulty: Difficulty;
  /** Tay được chấm. Nốt của tay kia vẫn dùng để đoán tay của nốt bấm, nhưng không chấm. */
  hands: ReadonlySet<HandId>;
  /** Bấm sai là chốt sai: nốt đã có phím sai đi cặp không nhận lần bấm đúng sau đó nữa. */
  strictWrong?: boolean;
  onChange?: (change: MatchChange) => void;
  /** Chế độ gỡ lỗi: nhận giải thích của từng quyết định. */
  onTrace?: (trace: MatchTrace) => void;
};

type Timed = TimedNote;

export class Matcher {
  /** Số ms mỗi nốt đen (phách của dòng thời gian). */
  readonly beatMs: number;
  /** Số ms mỗi đơn vị phách (pulse): dùng cho các ngưỡng tính theo "phách". */
  readonly pulseMs: number;
  /** Cửa sổ "đúng nhịp" W (ms). */
  readonly windowMs: number;
  private readonly all: Timed[];
  private readonly byKey = new Map<number, Timed>();
  private readonly scored: Timed[];
  private readonly results = new Map<number, NoteResult>();
  private readonly strays: StrayPress[] = [];
  /** Phím đang giữ → nốt đã ghép (null nếu là nốt lạc hoặc bị bỏ qua). */
  private readonly held = new Map<number, number | null>();
  /** Chỉ số nốt chấm đầu tiên có thể còn đang chờ. */
  private lo = 0;
  private readonly onChange?: (change: MatchChange) => void;
  private readonly onTrace?: (trace: MatchTrace) => void;
  private readonly strictWrong: boolean;
  private readonly hands: ReadonlySet<HandId>;

  constructor(expected: readonly ExpectedNote[], opts: MatcherOptions) {
    const pulse = opts.pulse ?? 'q';
    this.beatMs = quarterMs(opts.bpm, pulse);
    this.pulseMs = this.beatMs * PULSE_BEATS[pulse];
    this.windowMs = timingWindowMs(opts.difficulty, opts.bpm);
    this.onChange = opts.onChange;
    this.onTrace = opts.onTrace;
    this.strictWrong = opts.strictWrong ?? false;
    this.hands = opts.hands;
    this.all = [];
    this.scored = [];
    this.append(expected);
  }

  /**
   * Thêm nốt phải bấm vào sau các nốt đã có (chế độ lặp đoạn: mỗi vòng thêm một lượt).
   * Key phải chưa dùng, thời điểm không sớm hơn nốt cuối đã có.
   */
  append(expected: readonly ExpectedNote[]): void {
    for (const src of expected) {
      const e: Timed = { ...src, startMs: src.startBeat * this.beatMs, endMs: src.endBeat * this.beatMs };
      this.all.push(e);
      this.byKey.set(e.key, e);
      if (!this.hands.has(e.hand)) continue;
      this.scored.push(e);
      this.results.set(e.key, { key: e.key, status: 'pending' });
    }
  }

  noteOn(midi: number, t: number): void {
    if (this.held.has(midi)) this.noteOff(midi, t); // thiếu note-off: coi như đã nhả
    this.advance(t);
    const W2 = 2 * this.windowMs;

    // 1. Nốt cùng cao độ, chưa ghép, gần nhất trong ±2W.
    let best: Timed | null = null;
    for (let i = this.lo; i < this.scored.length; i++) {
      const e = this.scored[i];
      if (e.startMs - W2 > t) break;
      if (e.midi !== midi || this.results.get(e.key)!.status !== 'pending') continue;
      if (Math.abs(e.startMs - t) > W2) continue;
      if (!best || Math.abs(e.startMs - t) < Math.abs(best.startMs - t)) best = e;
    }
    if (best && this.strictWrong && this.results.get(best.key)!.wrongPressId !== undefined) {
      // Đã chốt sai: lần bấm đúng này không tính gì, cũng không thành nốt thừa.
      this.held.set(midi, null);
      this.onTrace?.({ type: 'locked', midi, t, note: best });
      return;
    }
    if (best) {
      const delta = t - best.startMs;
      const r = this.results.get(best.key)!;
      r.status = 'hit';
      r.deltaMs = delta;
      r.timing = Math.abs(delta) <= this.windowMs ? 'on-time' : delta < 0 ? 'early' : 'late';
      r.pressTime = t;
      this.held.set(midi, best.key);
      // Đã bấm lại đúng: nốt sai đi cặp trước đó thành nốt thừa.
      let replaced: StrayPress | undefined;
      if (r.wrongPressId !== undefined) {
        const stray = this.strays[r.wrongPressId];
        stray.kind = 'extra';
        delete stray.pairedKey;
        delete r.wrongPressId;
        replaced = stray;
        this.onChange?.({ type: 'stray', id: stray.id });
      }
      this.onTrace?.({ type: 'hit', midi, t, note: best, result: { ...r }, ...(replaced ? { replacedStray: { ...replaced } } : {}) });
      this.onChange?.({ type: 'note', key: best.key });
      return;
    }

    // 2. Bấm lại cùng phím trong lúc nốt có dấu nối còn ngân (thường là đúng chỗ nốt được nối tới): bỏ qua,
    // không tính nốt thừa. Lần nhả trước đó đã bị xét trường độ như thường (nhả sớm thì "ngắn").
    this.held.set(midi, null);
    const tied = this.all.find((e) => e.tied && e.midi === midi && t > e.startMs + this.windowMs && t <= e.endMs + W2);
    if (tied) {
      this.onTrace?.({ type: 'tied', midi, t, note: tied });
      return;
    }

    // 3. Không ghép được: đoán tay, rồi xét sai nốt hay nốt thừa.
    const hand = this.guessHand(midi, t);
    if (!this.scored.some((e) => e.hand === hand)) {
      // tay không được chấm: bỏ qua
      if (this.onTrace) this.onTrace({ type: 'unscored-hand', midi, t, hand, near: this.nearNotes(t) });
      return;
    }
    let pair: Timed | null = null;
    for (let i = this.lo; i < this.scored.length; i++) {
      const e = this.scored[i];
      if (e.startMs - W2 > t) break;
      const r = this.results.get(e.key)!;
      if (e.hand !== hand || r.status !== 'pending' || r.wrongPressId !== undefined) continue;
      if (Math.abs(e.startMs - t) > W2) continue;
      if (!pair || closer(e, pair, midi, t)) pair = e;
    }
    const stray: StrayPress = { id: this.strays.length, midi, time: t, hand, kind: pair ? 'wrong' : 'extra' };
    if (pair) {
      stray.pairedKey = pair.key;
      this.results.get(pair.key)!.wrongPressId = stray.id;
    }
    this.strays.push(stray);
    this.onChange?.({ type: 'stray', id: stray.id });
    if (this.onTrace) {
      this.onTrace({ type: 'stray', midi, t, stray: { ...stray }, ...(pair ? { paired: pair } : {}), near: this.nearNotes(t) });
    }
  }

  noteOff(midi: number, t: number): void {
    if (!this.held.has(midi)) return;
    const key = this.held.get(midi)!;
    this.held.delete(midi);
    if (key === null) return;
    const e = this.byKey.get(key)!;
    const r = this.results.get(key)!;
    r.releaseTime = t;
    if (r.release === 'long') return; // đã chốt "dài" khi đang giữ
    r.release = this.judgeRelease(e, t);
    this.onChange?.({ type: 'note', key });
    this.traceRelease(midi, t, e, r.release, false);
  }

  /** Chốt các nốt đã quá cửa sổ và các nốt giữ quá lâu, tính tới thời điểm t. */
  advance(t: number): void {
    const W2 = 2 * this.windowMs;
    while (this.lo < this.scored.length && this.scored[this.lo].startMs + W2 < t) {
      const e = this.scored[this.lo++];
      const r = this.results.get(e.key)!;
      if (r.status === 'pending') {
        r.status = r.wrongPressId !== undefined ? 'wrong' : 'missed';
        this.onChange?.({ type: 'note', key: e.key });
        if (this.onTrace) {
          const stray = r.wrongPressId !== undefined ? { ...this.strays[r.wrongPressId] } : undefined;
          this.onTrace({ type: 'close', note: e, result: { ...r }, ...(stray ? { stray } : {}) });
        }
      }
    }
    for (const key of this.held.values()) {
      if (key === null) continue;
      const e = this.byKey.get(key)!;
      const r = this.results.get(key)!;
      if (!r.release && !e.isLast && t > e.endMs + this.longThreshold()) {
        r.release = 'long';
        this.onChange?.({ type: 'note', key });
        this.onTrace?.({ type: 'long', t, note: e, longMs: this.longThreshold() });
      }
    }
  }

  /** Hết bài: chốt mọi nốt còn lại. */
  finish(t: number): void {
    this.advance(Infinity);
    for (const [midi, key] of [...this.held]) {
      this.held.delete(midi);
      if (key === null) continue;
      const r = this.results.get(key)!;
      if (r.release) continue;
      const e = this.byKey.get(key)!;
      r.release = e.isLast ? 'ok' : this.judgeRelease(e, t);
      this.onChange?.({ type: 'note', key });
      this.traceRelease(midi, t, e, r.release, true);
    }
  }

  /**
   * Chốt trường độ các nốt đang giữ có key thỏa `pick` như khi hết bài (chế độ lặp đoạn: chấm xong một vòng
   * trong lúc nốt cuối vòng còn đang giữ). Phím đó coi như đã nhả.
   */
  settle(pick: (key: number) => boolean, t: number): void {
    for (const [midi, key] of [...this.held]) {
      if (key === null || !pick(key)) continue;
      this.held.delete(midi);
      const e = this.byKey.get(key)!;
      const r = this.results.get(key)!;
      if (r.release) continue;
      r.release = e.isLast ? 'ok' : this.judgeRelease(e, t);
      this.onChange?.({ type: 'note', key });
      this.traceRelease(midi, t, e, r.release, true);
    }
  }

  getResults(): NoteResult[] {
    return this.scored.map((e) => this.results.get(e.key)!);
  }

  getResult(key: number): NoteResult | undefined {
    return this.results.get(key);
  }

  getStrays(): readonly StrayPress[] {
    return this.strays;
  }

  isScored(key: number): boolean {
    return this.results.has(key);
  }

  private longThreshold(): number {
    return Math.max(LONG_MIN_MS, LONG_BEAT_FRACTION * this.pulseMs);
  }

  private shortThreshold(e: Timed): number {
    return Math.max(SHORT_MIN_MS, SHORT_DURATION_FRACTION * (e.endMs - e.startMs));
  }

  private judgeRelease(e: Timed, t: number): Release {
    if (t < e.endMs - this.shortThreshold(e)) return 'short';
    if (!e.isLast && t > e.endMs + this.longThreshold()) return 'long';
    return 'ok';
  }

  private traceRelease(midi: number, t: number, e: Timed, release: Release, atEnd: boolean): void {
    this.onTrace?.({ type: 'release', midi, t, note: e, release, shortMs: this.shortThreshold(e), longMs: this.longThreshold(), atEnd });
  }

  /** Gỡ lỗi: các nốt (cả tay không chấm) bắt đầu trong khoảng max(2W, 1 phách) quanh t, gần nhất trước. */
  private nearNotes(t: number): NearNote[] {
    const span = Math.max(2 * this.windowMs, this.pulseMs);
    return this.all
      .filter((e) => Math.abs(e.startMs - t) <= span)
      .sort((a, b) => Math.abs(a.startMs - t) - Math.abs(b.startMs - t))
      .slice(0, 6)
      .map((note) => {
        const r = this.results.get(note.key);
        return r ? { note, scored: true, result: { ...r } } : { note, scored: false };
      });
  }

  /**
   * Tay của một nốt bấm lạc: tay có nốt đang chờ (±2W) gần cao độ nhất; nếu không có nốt chờ thì
   * so với nốt gần thời điểm bấm nhất của mỗi tay.
   */
  private guessHand(midi: number, t: number): HandId {
    const W2 = 2 * this.windowMs;
    let best: Timed | null = null;
    for (const e of this.all) {
      if (Math.abs(e.startMs - t) > W2) continue;
      const r = this.results.get(e.key);
      if (r && r.status !== 'pending') continue;
      if (!best || closer(e, best, midi, t)) best = e;
    }
    if (best) return best.hand;
    const nearest: Partial<Record<HandId, Timed>> = {};
    for (const e of this.all) {
      const cur = nearest[e.hand];
      if (!cur || Math.abs(e.startMs - t) < Math.abs(cur.startMs - t)) nearest[e.hand] = e;
    }
    const { rh, lh } = nearest;
    if (rh && lh) return Math.abs(rh.midi - midi) <= Math.abs(lh.midi - midi) ? 'rh' : 'lh';
    return rh ? 'rh' : lh ? 'lh' : midi >= 60 ? 'rh' : 'lh';
  }
}

/** a gần hơn b: trước hết theo cao độ, bằng nhau thì theo thời gian. */
function closer(a: Timed, b: Timed, midi: number, t: number): boolean {
  const da = Math.abs(a.midi - midi);
  const db = Math.abs(b.midi - midi);
  return da < db || (da === db && Math.abs(a.startMs - t) < Math.abs(b.startMs - t));
}
