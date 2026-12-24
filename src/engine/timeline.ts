// Thứ tự chơi các ô nhịp (dấu lặp có số lần, khung 1./2., D.C., D.S., Coda, FIN, ô lấy đà), nốt phải bấm,
// phần đệm của bản 2 người đàn, và nhịp phách (pulse) của metronome. Thuần TS.

import type { Lesson, Pulse, TimeSig, Volta } from '../data/types.ts';
import { beatsPerMeasure, parseDuet, parseLesson, type Item, type ParsedMeasure, type VoiceId } from './notation.ts';

export type PlayedMeasure = {
  /** Số ô viết trong sách, đánh từ 1; ô lấy đà là 0. */
  measure: number;
  /** Lượt thứ mấy đi qua ô này (1, 2…). */
  pass: number;
};

export type RepeatInfo = Pick<
  Lesson,
  | 'pickupBeats'
  | 'repeatStart'
  | 'repeatEnd'
  | 'repeatTimes'
  | 'volta'
  | 'fine'
  | 'daCapo'
  | 'segno'
  | 'dalSegno'
  | 'toCoda'
  | 'coda'
> & {
  systemBreaks: number[];
};

type VoltaInfo = { entry: Volta; /** Khung cuối của nhóm khung liền nhau (chơi khung này sau D.C./D.S.). */ last: boolean };

/** Các khung 1./2. theo ô. Các khung nằm liền nhau là một nhóm. */
function voltaMap(voltas: readonly Volta[]): { byMeasure: Map<number, VoltaInfo>; groupEnd: Map<number, number> } {
  const sorted = [...voltas].filter((v) => v.measures.length).sort((a, b) => Math.min(...a.measures) - Math.min(...b.measures));
  const byMeasure = new Map<number, VoltaInfo>();
  /** Ô → ô cuối cùng của nhóm khung chứa nó. */
  const groupEnd = new Map<number, number>();
  let group: Volta[] = [];
  const flush = () => {
    if (!group.length) return;
    const end = Math.max(...group[group.length - 1].measures);
    group.forEach((entry, i) => {
      for (const m of entry.measures) {
        byMeasure.set(m, { entry, last: i === group.length - 1 });
        groupEnd.set(m, end);
      }
    });
    group = [];
  };
  for (const v of sorted) {
    const prev = group[group.length - 1];
    if (prev && Math.min(...v.measures) !== Math.max(...prev.measures) + 1) flush();
    group.push(v);
  }
  flush();
  return { byMeasure, groupEnd };
}

/**
 * Ô bắt đầu của đoạn lặp kết thúc ở ô `end`: dấu mở lặp gần nhất phía trước, nếu không có thì ngay sau dấu kết lặp
 * trước đó (hoặc sau nhóm khung 1./2. chứa dấu kết lặp đó), hoặc đầu bài.
 */
function repeatStartFor(end: number, starts: number[], ends: number[], groupEnd: Map<number, number>, pickup: boolean): number {
  const prevEnd = Math.max(0, ...ends.filter((e) => e < end));
  const candidates = starts.filter((s) => s <= end && s > prevEnd);
  if (candidates.length) return Math.max(...candidates);
  // Lặp về đầu bài (không có dấu mở lặp): chơi lại cả ô lấy đà.
  if (prevEnd === 0) return pickup ? 0 : 1;
  const after = Math.max(prevEnd, groupEnd.get(prevEnd) ?? 0) + 1;
  return after <= end ? after : prevEnd + 1;
}

/**
 * Thứ tự chơi các ô. Quy ước:
 * - Dấu kết lặp quay về đầu đoạn lặp, chơi đoạn `repeatTimes[ô]` lần (mặc định 2).
 * - Khung 1./2.: ô trong khung chỉ chơi ở lượt có trong `passes` (lượt tính theo đoạn lặp vừa quay lại).
 * - Lặp về đầu bài (không có dấu mở lặp) và D.C. chơi lại cả ô lấy đà (nếu có).
 * - D.S. về ô `segno`; sau D.C./D.S. tới FIN là hết, tới `toCoda` thì nhảy sang `coda`.
 * - Sau D.C./D.S. không lặp lại các đoạn có dấu lặp, và chỉ chơi khung cuối của mỗi nhóm khung 1./2.
 */
export function measurePlayOrder(lesson: RepeatInfo): PlayedMeasure[] {
  const total = lesson.systemBreaks.reduce((a, b) => a + b, 0);
  const starts = lesson.repeatStart ?? [];
  const ends = lesson.repeatEnd ?? [];
  const times = (end: number) => Math.max(1, lesson.repeatTimes?.[String(end)] ?? 2);
  const { byMeasure: voltas, groupEnd } = voltaMap(lesson.volta ?? []);
  const order: PlayedMeasure[] = [];
  const passes = new Map<number, number>();
  /** Số lần đã quay lại ở mỗi dấu kết lặp. */
  const taken = new Map<number, number>();
  let jumped = false; // đã đi qua D.C. hoặc D.S.
  let codaTaken = false;
  let iteration = 1; // lượt của đoạn lặp đang chơi (cho khung 1./2.)

  const pickup = !!lesson.pickupBeats;
  const forward = (m: number) => {
    // Ra khỏi nhóm khung 1./2. thì về lượt 1 cho đoạn lặp sau.
    if (voltas.has(m) && !voltas.has(m + 1)) iteration = 1;
    return m + 1;
  };

  let m = pickup ? 0 : 1;
  while (m <= total) {
    if (order.length > 100 * total + 100) throw new Error('Vòng lặp vô hạn khi tính thứ tự ô');
    const v = voltas.get(m);
    if (v && !(jumped ? v.last : v.entry.passes.includes(iteration))) {
      m = forward(m); // khung không thuộc lượt này: bỏ qua
      continue;
    }
    const pass = (passes.get(m) ?? 0) + 1;
    passes.set(m, pass);
    order.push({ measure: m, pass });

    if (jumped && lesson.fine === m) break;
    if (jumped && !codaTaken && lesson.toCoda === m && lesson.coda !== undefined) {
      codaTaken = true;
      m = lesson.coda;
      continue;
    }
    if (!jumped && ends.includes(m)) {
      const n = taken.get(m) ?? 0;
      if (n + 1 < times(m)) {
        taken.set(m, n + 1);
        iteration = n + 2;
        m = repeatStartFor(m, starts, ends, groupEnd, pickup);
        continue;
      }
    }
    if (!jumped && lesson.daCapo === m) {
      jumped = true;
      iteration = 1;
      m = pickup ? 0 : 1;
      continue;
    }
    if (!jumped && lesson.dalSegno === m && lesson.segno !== undefined) {
      jumped = true;
      iteration = 1;
      m = lesson.segno;
      continue;
    }
    m = forward(m);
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
  /** Phách bắt đầu (nốt đen), tính từ đầu bài (0 = phách đầu của ô chơi đầu tiên, kể cả ô lấy đà). */
  startBeat: number;
  beats: number;
  /** Nhịp có hiệu lực tại ô. */
  time: TimeSig;
};

/** Một cao độ phải bấm (hợp âm: mỗi cao độ một nốt; khuông đơn: mỗi tay một nốt). */
export type ExpectedNote = {
  /** Vị trí trong mảng `expected`. */
  key: number;
  /** Id nốt (cả hợp âm) viết trên sheet: `m<ô>-<bè>-<thứ tự trong bè>`, bè ∈ rh, lh, rh2, lh2. */
  noteId: string;
  hand: HandId;
  voice: VoiceId;
  /** Chỉ số cao độ trong hợp âm (0 với nốt đơn). */
  head: number;
  /** Cao độ phải bấm (khuông đơn: cao độ viết cộng độ lệch của tay, xem SingleMap). */
  midi: number;
  /** Chỉ số trong `played`. */
  playIndex: number;
  measure: number;
  pass: number;
  startBeat: number;
  /** Hết nốt; nốt có dấu nối kéo tới hết chuỗi nối. */
  endBeat: number;
  /** Nốt kết thúc đúng lúc hết bài: không xét "dài". */
  isLast: boolean;
  /** Số ngón ghi trong sách cho tay này (nếu có). */
  finger?: number;
  /** Id các nốt được nối tới (dấu nối), theo thứ tự; các nốt đó không phải bấm lại. */
  tied?: string[];
};

/** Nốt phần đệm (bản 2 người đàn): app đánh, không chấm. */
export type AccompanimentNote = {
  noteId: string;
  voice: VoiceId;
  hand: HandId;
  head: number;
  midi: number;
  playIndex: number;
  measure: number;
  startBeat: number;
  endBeat: number;
};

export type Timeline = {
  measures: ParsedMeasure[];
  measureByNumber: Map<number, ParsedMeasure>;
  played: PlayedMeasureInfo[];
  /** Mọi nốt phải bấm (cả hai tay), sắp theo thời điểm (cùng lúc: tay phải trước, rồi theo thứ tự viết). */
  expected: ExpectedNote[];
  /** Phần của Thầy (bản 2 người đàn) theo thứ tự chơi; rỗng nếu bài không có. */
  accompaniment: AccompanimentNote[];
  /** Các ô của phần Thầy (để vẽ), null nếu bài không có. */
  duet: ParsedMeasure[] | null;
  totalBeats: number;
  /** Số nốt đen một ô theo nhịp đầu bài. */
  beatsPerMeasure: number;
  /** Đơn vị phách của metronome và tiếng đếm. */
  pulse: Pulse;
};

export function noteId(measure: number, staff: VoiceId, index: number): string {
  return `m${measure}-${staff}-${index}`;
}

export type TimelineOptions = {
  /** Khuông đơn (khi bài không ghi `single`): tay trái thấp hơn tay phải bao nhiêu quãng tám. */
  singleStaffLhOctaves: 1 | 2;
};

type RawNote = Omit<ExpectedNote, 'key' | 'isLast'>;

/**
 * Nốt phải chơi của một phần (bài chính hoặc phần đệm) theo thứ tự chơi. Dấu nối: nốt bắt đầu kéo dài tới hết
 * chuỗi nối, nốt được nối tới không sinh nốt mới (trừ khi nốt trước không vừa chơi liền trước, ví dụ vòng lặp đoạn
 * bắt đầu giữa chuỗi nối: khi đó phải bấm). Nốt hoa mỹ, dấu lặng, lặng ẩn không sinh nốt.
 * Hai bè cùng tay trùng cao độ cùng lúc (nốt chung) chỉ tính một lần.
 */
function collectNotes(
  measureByNumber: Map<number, ParsedMeasure>,
  played: readonly PlayedMeasureInfo[],
  single: boolean,
  shiftOf: (m: ParsedMeasure) => { rh: number | null; lh: number | null },
): RawNote[] {
  const out: RawNote[] = [];
  /** `${bè}|${tay}|${cao độ}` → nốt đang nối dài. */
  const open = new Map<string, RawNote>();
  const atTime = new Map<string, RawNote>();
  played.forEach((p, playIndex) => {
    const m = measureByNumber.get(p.measure)!;
    const shift = shiftOf(m);
    const add = (items: Item[], voice: VoiceId) =>
      items.forEach((it, index) => {
        if (it.kind !== 'note' || it.grace) return;
        const id = noteId(m.number, voice, index);
        const startBeat = p.startBeat + it.startBeat;
        const endBeat = startBeat + it.beats;
        it.midis.forEach((written, head) => {
          const targets: { hand: HandId; midi: number; finger?: number }[] = [];
          if (single) {
            if (shift.rh !== null) targets.push({ hand: 'rh', midi: written + shift.rh, finger: it.fingers[head] });
            if (shift.lh !== null) targets.push({ hand: 'lh', midi: written + shift.lh, finger: it.fingersLh[head] });
          } else {
            targets.push({ hand: voice.startsWith('rh') ? 'rh' : 'lh', midi: written, finger: it.fingers[head] });
          }
          for (const t of targets) {
            const k = `${voice}|${t.hand}|${t.midi}`;
            const prev = open.get(k);
            let note: RawNote;
            if (it.tieEnd[head] && prev && Math.abs(prev.endBeat - startBeat) < 1e-6) {
              prev.endBeat = endBeat;
              (prev.tied ??= []).push(id);
              note = prev;
            } else {
              const slot = `${t.hand}|${t.midi}|${Math.round(startBeat * 1e6)}`;
              const same = atTime.get(slot);
              if (same) {
                // Nốt chung của hai bè cùng tay: một lần bấm, giữ tới nốt dài hơn.
                same.endBeat = Math.max(same.endBeat, endBeat);
                note = same;
              } else {
                note = {
                  noteId: id,
                  hand: t.hand,
                  voice,
                  head,
                  midi: t.midi,
                  playIndex,
                  measure: m.number,
                  pass: p.pass,
                  startBeat,
                  endBeat,
                  ...(t.finger ? { finger: t.finger } : {}),
                };
                atTime.set(slot, note);
                out.push(note);
              }
            }
            if (it.tieStart[head]) open.set(k, note);
            else open.delete(k);
          }
        });
      });
    add(m.rh, 'rh');
    add(m.rh2, 'rh2');
    add(m.lh, 'lh');
    add(m.lh2, 'lh2');
  });
  // Cùng lúc: tay phải trước; sort ổn định giữ thứ tự viết (bè, cao độ trong hợp âm).
  out.sort((a, b) => a.startBeat - b.startBeat || (a.hand === b.hand ? 0 : a.hand === 'rh' ? -1 : 1));
  return out;
}

/** `order`: thứ tự ô chơi khác với thứ tự của bài (chế độ lặp đoạn); bỏ trống thì tính theo dấu lặp, D.C., D.S. */
export function buildTimeline(lesson: Lesson, opts: TimelineOptions, order?: readonly PlayedMeasure[]): Timeline {
  const measures = parseLesson(lesson);
  const measureByNumber = new Map(measures.map((m) => [m.number, m]));
  const played: PlayedMeasureInfo[] = [];
  let beat = 0;
  for (const p of order ?? measurePlayOrder(lesson)) {
    const m = measureByNumber.get(p.measure);
    if (!m) throw new Error(`${lesson.id}: thiếu dữ liệu ô ${p.measure}`);
    played.push({ ...p, startBeat: beat, beats: m.beats, time: m.time });
    beat += m.beats;
  }
  const totalBeats = beat;

  const lhDefault = -12 * opts.singleStaffLhOctaves;
  const expected = collectNotes(measureByNumber, played, lesson.staves === 'single', (m) =>
    m.singleDefault ? { rh: m.single.rh, lh: m.single.lh === null ? null : lhDefault } : m.single,
  );

  const duet = parseDuet(lesson);
  const accompaniment: AccompanimentNote[] = [];
  if (duet) {
    const duetBy = new Map(duet.map((m) => [m.number, m]));
    const duetPlayed = played.filter((p) => duetBy.has(p.measure));
    // Phần đệm khuông đơn: đánh đúng cao độ viết (cao độ thực sự vang lên), một lần.
    const raw = collectNotes(duetBy, duetPlayed, lesson.duet!.staves === 'single', () => ({ rh: 0, lh: null }));
    for (const n of raw) {
      accompaniment.push({
        noteId: n.noteId,
        voice: n.voice,
        hand: n.hand,
        head: n.head,
        midi: n.midi,
        playIndex: played.indexOf(duetPlayed[n.playIndex]),
        measure: n.measure,
        startBeat: n.startBeat,
        endBeat: n.endBeat,
      });
    }
  }

  return {
    measures,
    measureByNumber,
    played,
    expected: expected.map((e, key) => ({ ...e, key, isLast: e.endBeat >= totalBeats - 1e-6 })),
    accompaniment,
    duet,
    totalBeats,
    beatsPerMeasure: beatsPerMeasure(lesson.time),
    pulse: pulseOf(lesson),
  };
}

// ---- Nhịp phách: metronome, đếm vào, nhãn phách ----

/** Nhịp dùng cho đếm vào và nhãn phách (lặp đoạn: nhịp của đoạn). */
export type Meter = { time: TimeSig; pickupBeats?: number; pulse?: Pulse };

/** Số nốt đen của mỗi đơn vị phách. */
export const PULSE_BEATS: Record<Pulse, number> = { q: 1, '8': 0.5, 'q.': 1.5, h: 2 };

export const PULSE_NAME: Record<Pulse, string> = { q: 'nốt đen', '8': 'móc đơn', 'q.': 'đen chấm', h: 'nốt trắng' };

/** Đơn vị phách của bài: ghi trong bài, không thì x/4 → đen, x/8 → móc đơn, x/2 (2/2, 3/2) → trắng. */
export function pulseOf(meter: Pick<Meter, 'time' | 'pulse'>): Pulse {
  if (meter.pulse) return meter.pulse;
  if (meter.time.endsWith('/8')) return '8';
  if (meter.time.endsWith('/2')) return 'h';
  return 'q';
}

/** Số ms mỗi nốt đen khi tempo là `bpm` đơn vị `pulse` mỗi phút. */
export function quarterMs(bpm: number, pulse: Pulse = 'q'): number {
  return 60000 / bpm / PULSE_BEATS[pulse];
}

/** Số phách đếm vào với nhịp x/4, x/2 (đếm ngược 4-3-2-1); nhịp x/8 đếm trọn một ô theo đơn vị phách. */
export const COUNT_IN_BEATS = 4;

/** Số tiếng đếm vào (đơn vị phách của bài). */
export function countInPulses(meter: Meter): number {
  if (!meter.time.endsWith('/8')) return COUNT_IN_BEATS;
  return Math.max(1, Math.round(beatsPerMeasure(meter.time) / PULSE_BEATS[pulseOf(meter)]));
}

/** Độ dài phần đếm vào, tính bằng nốt đen. */
export function countInBeats(meter: Meter): number {
  return countInPulses(meter) * PULSE_BEATS[pulseOf(meter)];
}

/** Nhãn phách (1…n) của các tiếng đếm vào, khớp với phách của nốt đầu bài (có xét ô lấy đà). */
export function countInLabels(meter: Meter): number[] {
  const n = countInPulses(meter);
  const step = PULSE_BEATS[pulseOf(meter)];
  return Array.from({ length: n }, (_, i) => beatLabel(meter, (i - n) * step));
}

/** Nhãn phách (1…n, theo đơn vị phách) của phách `beat` (nốt đen) tính từ đầu bài, có xét ô lấy đà. */
export function beatLabel(meter: Meter, beat: number): number {
  const step = PULSE_BEATS[pulseOf(meter)];
  const n = Math.max(1, Math.round(beatsPerMeasure(meter.time) / step));
  const shift = meter.pickupBeats ? n - Math.round(meter.pickupBeats / step) : 0;
  return ((((Math.floor(beat / step + 1e-6) + shift) % n) + n) % n) + 1;
}

/**
 * Các tiếng metronome trong lúc chơi: phách (nốt đen, từ đầu dòng thời gian) và nhãn 1…n theo nhịp có hiệu lực
 * của từng ô. Ô lấy đà tính ngược từ cuối ô (phách cuối của ô lấy đà mang nhãn n).
 */
export function pulseGrid(tl: Pick<Timeline, 'played' | 'pulse'>): { beat: number; label: number }[] {
  const step = PULSE_BEATS[tl.pulse];
  const out: { beat: number; label: number }[] = [];
  for (const p of tl.played) {
    const n = Math.max(1, Math.round(beatsPerMeasure(p.time) / step));
    if (p.measure === 0) {
      const clicks: { beat: number; label: number }[] = [];
      for (let j = 1; p.beats - j * step > -1e-6; j++) clicks.push({ beat: p.startBeat + p.beats - j * step, label: n - j + 1 });
      out.push(...clicks.reverse());
    } else {
      for (let i = 0; i * step < p.beats - 1e-6; i++) out.push({ beat: p.startBeat + i * step, label: (i % n) + 1 });
    }
  }
  return out;
}
