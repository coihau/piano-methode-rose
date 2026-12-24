// Đọc cú pháp nốt của dữ liệu bài học (đặc tả mục 9, phiên bản 2: docs/DU-LIEU-V2.md mục 3). Thuần TS.
//
// Mỗi bè của một ô là một chuỗi nốt cách nhau bằng dấu cách. Thứ tự trong một nốt:
//   [( mở luyến][3{ mở liên ba][g nốt hoa mỹ] cao độ / trường độ [cờ] [@ngón] [} đóng liên ba][) đóng luyến][~ nối]
//
//   C5/q@1|5          Đô5 nốt đen, ngón 1 tay phải, ngón 5 tay trái (khuông đơn)
//   C4+E4+G4/q@1+3+5  hợp âm (cùng trường độ, cùng tay), ngón theo thứ tự cao độ đã viết; bỏ trống được: @1++5
//   C4+E4/q@1+3|5+3   hợp âm khuông đơn: ngón tay phải | ngón tay trái
//   (D5/q ... E5/q)   dấu luyến
//   C5/h~ C5/q        dấu nối: mọi cao độ nối sang cùng cao độ ở nốt kế tiếp của cùng bè (kể cả qua vạch nhịp);
//                     nốt được nối tới không phải bấm lại
//   3{C5/8 D5/8 E5/8} liên ba: 3 nốt trong thời gian của 2 (ghi trường độ như in)
//   gD5/8 C5/q        nốt hoa mỹ đứng trước nốt sau nó: không tính phách, không chấm
//   Trường độ: w. w h. h q. q 8. 8 16. 16 32 (tròn chấm … móc ba)
//   Cờ sau trường độ: ! dấu hóa nhắc, > nhấn, * staccato, ^ mắt ngỗng, _ tenuto
//   R/q R/8 R/q. … R/m   dấu lặng mọi trường độ; R/m là lặng cả ô
//   S/q S/h …            lặng ẩn (không vẽ, không chơi), lấp chỗ ở bè bất kỳ (thường là rh2/lh2)
//   %bass %treble        đổi khóa giữa ô trên khuông này, đứng trước nốt đầu tiên viết theo khóa mới
//                        (đổi ở đầu ô thì dùng `clef` của ô); khóa mới giữ cho các ô sau
//
// Đơn vị phách nội bộ là nốt đen: mỗi ô có a×4/b phách theo nhịp a/b có hiệu lực tại ô đó. pickupBeats,
// partialLastBeats, beat của marks, hairpins cũng tính theo nốt đen (6/8 lấy đà ba móc đơn = 1.5).

import { parsePitch } from '../music/notes.ts';
import type { Clef, Key, Lesson, Measure, SingleMap, TimeSig } from '../data/types.ts';

export type DurationCode = 'w.' | 'w' | 'h.' | 'h' | 'q.' | 'q' | '8.' | '8' | '16.' | '16' | '32' | 'm';

/** Số nốt đen của mỗi trường độ (như in, chưa tính liên ba). */
export const DURATION_BEATS: Record<Exclude<DurationCode, 'm'>, number> = {
  'w.': 6,
  w: 4,
  'h.': 3,
  h: 2,
  'q.': 1.5,
  q: 1,
  '8.': 0.75,
  '8': 0.5,
  '16.': 0.375,
  '16': 0.25,
  '32': 0.125,
};

export type Articulation = 'accent' | 'staccato' | 'fermata' | 'tenuto';
const FLAG_ARTICULATION: Record<string, Articulation> = { '>': 'accent', '*': 'staccato', '^': 'fermata', _: 'tenuto' };

/** Liên ba: `actual` nốt trong thời gian của `normal`. `group` đánh số nhóm trong bè của ô, `index` là vị trí trong nhóm. */
export type Tuplet = { group: number; index: number; count: number; actual: number; normal: number };

/** Bè: rh, lh là bè chính của khuông Sol/Fa (khuông đơn chỉ có rh); rh2, lh2 là bè thứ hai cùng khuông. */
export type VoiceId = 'rh' | 'lh' | 'rh2' | 'lh2';
export const VOICES: readonly VoiceId[] = ['rh', 'rh2', 'lh', 'lh2'];

export type NoteItem = {
  kind: 'note';
  /** Các cao độ (hợp âm có nhiều), theo thứ tự đã viết, ví dụ ["C4", "E4", "G4"]. */
  pitches: string[];
  midis: number[];
  /** Cao độ đầu tiên (giữ cho code cũ). */
  pitch: string;
  midi: number;
  duration: Exclude<DurationCode, 'm'>;
  /** Số nốt đen thực sự (liên ba đã nhân 2/3; nốt hoa mỹ là 0). */
  beats: number;
  startBeat: number; // tính từ đầu ô
  /** Số ngón theo từng cao độ. Khuông đôi: tay của khuông này; khuông đơn: tay phải. */
  fingers: (number | undefined)[];
  /** Khuông đơn: số ngón tay trái theo từng cao độ (phần sau dấu `|`). */
  fingersLh: (number | undefined)[];
  /** Ngón của cao độ đầu tiên (giữ cho code cũ). */
  finger?: number;
  fingerLh?: number;
  slurStart: boolean;
  slurEnd: boolean;
  courtesy: boolean;
  /** Có viết `~` sau nốt. */
  tie: boolean;
  /** tieStart[i]: cao độ i nối sang nốt kế tiếp cùng bè (tính khi ghép với nốt đó). */
  tieStart: boolean[];
  /** tieEnd[i]: cao độ i được nối tới từ nốt trước, không phải bấm lại. */
  tieEnd: boolean[];
  tuplet?: Tuplet;
  /** Nốt hoa mỹ: không tính phách, không chấm. */
  grace: boolean;
  articulations: Articulation[];
  /** Đổi khóa giữa ô (`%bass`, `%treble`) ngay trước nốt này. */
  clefChange?: Clef;
};

export type RestItem = {
  kind: 'rest';
  duration: DurationCode;
  beats: number;
  startBeat: number;
  /** Lặng ẩn `S/…`: không vẽ, không chơi. */
  hidden?: true;
  tuplet?: Tuplet;
  articulations?: Articulation[];
  /** Đổi khóa giữa ô ngay trước dấu lặng này. */
  clefChange?: Clef;
};

export type Item = NoteItem | RestItem;

export class NotationError extends Error {}

const PITCH = '[A-G](?:##|#|bb|b)?-?\\d';
const CORE_RE = new RegExp(
  `^(R|S|${PITCH}(?:\\+${PITCH})*)\\/(w\\.|w|h\\.|h|q\\.|q|8\\.|8|16\\.|16|32|m)([!>*^_]*)(?:@([\\d+]*)(?:\\|([\\d+]*))?)?$`,
);
const TUPLET = { actual: 3, normal: 2 };

/** Số nốt đen của một ô nhịp a/b (= a×4/b). */
export function beatsPerMeasure(time: TimeSig): number {
  const [a, b] = time.split('/').map(Number);
  return (a * 4) / b;
}

function parseFingers(text: string | undefined, count: number, token: string): (number | undefined)[] {
  if (text === undefined) return [];
  const parts = text.split('+').map((s) => (s === '' ? undefined : Number(s)));
  if (parts.length !== count) throw new NotationError(`Số ngón không khớp số nốt hợp âm: "${token}"`);
  return parts;
}

/** Đọc một chuỗi nốt của một bè trong một ô. `measureBeats` dùng cho dấu lặng cả ô. */
export function parseVoice(text: string, measureBeats: number): Item[] {
  return readVoice(text, measureBeats).items;
}

/** Như parseVoice, kèm khóa cuối cùng được đổi giữa ô (nếu có), để các ô sau dùng tiếp. */
function readVoice(text: string, measureBeats: number): { items: Item[]; clef?: Clef } {
  const items: Item[] = [];
  let clef: Clef | undefined;
  let pendingClef: Clef | undefined;
  let beat = 0;
  let group = -1;
  let tuplet: { start: number; written: number; items: Item[] } | null = null;
  // Cho phép viết "( C5/q", "E5/q )", "3{ C5/8", "E5/8 }", "C5/h ~" có dấu cách.
  const tokens = text
    .replace(/\(\s+/g, '(')
    .replace(/3\{\s+/g, '3{')
    .replace(/\s+([)}~])/g, '$1')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  for (const token of tokens) {
    if (token === '%bass' || token === '%treble') {
      pendingClef = clef = token === '%bass' ? 'bass' : 'treble';
      continue;
    }
    let core = token;
    let open = false;
    let tupletOpen = false;
    for (;;) {
      if (core.startsWith('(') && !open) {
        open = true;
        core = core.slice(1);
      } else if (core.startsWith('3{') && !tupletOpen) {
        tupletOpen = true;
        core = core.slice(2);
      } else break;
    }
    const grace = /^g[A-G]/.test(core);
    if (grace) core = core.slice(1);
    let close = false;
    let tupletClose = false;
    let tie = false;
    for (;;) {
      const last = core[core.length - 1];
      if (last === ')' && !close) close = true;
      else if (last === '}' && !tupletClose) tupletClose = true;
      else if (last === '~' && !tie) tie = true;
      else break;
      core = core.slice(0, -1);
    }
    const m = CORE_RE.exec(core);
    if (!m) throw new NotationError(`Không đọc được "${token}"`);
    const [, pitchText, duration, flags, f1, f2] = m;
    const dur = duration as DurationCode;
    const articulations = [...flags].filter((c) => c !== '!').map((c) => FLAG_ARTICULATION[c]);

    if (tupletOpen) {
      if (tuplet) throw new NotationError(`Liên ba lồng nhau: "${token}"`);
      if (grace) throw new NotationError(`Nốt hoa mỹ không mở liên ba: "${token}"`);
      tuplet = { start: beat, written: 0, items: [] };
      group++;
    }
    let item: Item;
    if (pitchText === 'R' || pitchText === 'S') {
      if (open || close || tie || grace || flags.includes('!') || f1 !== undefined || articulations.some((a) => a !== 'fermata')) {
        throw new NotationError(`Dấu lặng không có luyến/nối/ngón/dấu nhắc: "${token}"`);
      }
      if (dur === 'm' && tuplet) throw new NotationError(`Lặng cả ô không nằm trong liên ba: "${token}"`);
      const written = dur === 'm' ? measureBeats : DURATION_BEATS[dur];
      item = { kind: 'rest', duration: dur, beats: written, startBeat: beat };
      if (pitchText === 'S') item.hidden = true;
      if (articulations.length) item.articulations = articulations;
    } else {
      if (dur === 'm') throw new NotationError(`"/m" chỉ dùng cho dấu lặng cả ô: "${token}"`);
      const pitches = pitchText.split('+');
      const midis = pitches.map((p) => parsePitch(p));
      if (midis.some((x) => x === null)) throw new NotationError(`Cao độ sai: "${token}"`);
      if (grace && tie) throw new NotationError(`Nốt hoa mỹ không có dấu nối: "${token}"`);
      const fingers = parseFingers(f1, pitches.length, token);
      const fingersLh = parseFingers(f2, pitches.length, token);
      item = {
        kind: 'note',
        pitches,
        midis: midis as number[],
        pitch: pitches[0],
        midi: midis[0]!,
        duration: dur,
        beats: grace ? 0 : DURATION_BEATS[dur],
        startBeat: beat,
        fingers,
        fingersLh,
        ...(fingers[0] ? { finger: fingers[0] } : {}),
        ...(fingersLh[0] ? { fingerLh: fingersLh[0] } : {}),
        slurStart: open,
        slurEnd: close,
        courtesy: flags.includes('!'),
        tie,
        tieStart: pitches.map(() => false),
        tieEnd: pitches.map(() => false),
        grace,
        articulations,
      };
    }
    if (tuplet && !(item.kind === 'note' && item.grace)) {
      // Trong liên ba: phách thực = phách viết × 2/3, tính từ đầu nhóm cho khỏi dồn sai số.
      item.startBeat = tuplet.start + (tuplet.written * TUPLET.normal) / TUPLET.actual;
      tuplet.written += item.beats;
      item.beats = (item.beats * TUPLET.normal) / TUPLET.actual;
      item.tuplet = { group, index: tuplet.items.length, count: 0, actual: TUPLET.actual, normal: TUPLET.normal };
      tuplet.items.push(item);
      beat = tuplet.start + (tuplet.written * TUPLET.normal) / TUPLET.actual;
    } else {
      beat += item.beats;
    }
    if (pendingClef) {
      item.clefChange = pendingClef;
      pendingClef = undefined;
    }
    items.push(item);
    if (tupletClose) {
      if (!tuplet) throw new NotationError(`Đóng liên ba khi chưa mở: "${token}"`);
      for (const it of tuplet.items) it.tuplet!.count = tuplet.items.length;
      tuplet = null;
    }
  }
  if (tuplet) throw new NotationError('Liên ba chưa đóng "}"');
  linkTies([items]);
  return clef ? { items, clef } : { items };
}

/**
 * Ghép dấu nối: nốt có `~` nối từng cao độ với cùng cao độ ở nốt kế tiếp (bỏ qua nốt hoa mỹ) trong chuỗi.
 * `chunks`: các ô liên tiếp của một bè; null = ô không có bè này (dấu nối không qua được).
 */
function linkTies(chunks: (Item[] | null)[]): void {
  let prev: NoteItem | null = null;
  for (const chunk of chunks) {
    if (!chunk) {
      prev = null;
      continue;
    }
    for (const it of chunk) {
      if (it.kind === 'note' && it.grace) continue;
      if (it.kind === 'note') {
        it.tieEnd = it.midis.map(() => false);
        it.tieStart = it.midis.map(() => false);
      }
      if (prev) {
        const from = prev;
        if (it.kind === 'note') {
          from.tieStart = from.midis.map((x) => it.midis.includes(x));
          it.tieEnd = it.midis.map((x) => from.midis.includes(x));
        }
      }
      prev = it.kind === 'note' && it.tie ? it : null;
    }
  }
}

export type ParsedMeasure = {
  /** Số ô trong sách; ô lấy đà là 0. */
  number: number;
  /** Chỉ số trong `lesson.measures`. */
  index: number;
  /** Số nốt đen của ô (ô lấy đà: pickupBeats; ô cuối: partialLastBeats nếu có). */
  beats: number;
  rh: Item[];
  lh: Item[]; // khuông đơn: rỗng
  rh2: Item[]; // rỗng nếu không có bè thứ hai
  lh2: Item[];
  /**
   * Nhịp, hóa biểu, khóa có hiệu lực ở đầu ô (đã tính dồn các lần đổi ở những ô trước, kể cả đổi khóa giữa ô).
   * Đổi khóa giữa ô nằm ở `clefChange` của nốt.
   */
  time: TimeSig;
  key: Key;
  clefs: { rh: Clef; lh: Clef };
  /** Khuông đơn: tay nào đánh, lệch bao nhiêu nửa cung. Mặc định { rh: 0, lh: -12 }. */
  single: SingleMap;
  /** `single` là mặc định (bài không ghi): tay trái lệch theo tùy chọn 1/2 quãng tám của người dùng. */
  singleDefault: boolean;
  source: Measure;
};

export const DEFAULT_SINGLE: SingleMap = { rh: 0, lh: -12 };

/** Đọc toàn bộ nốt của bài. measures[0] là ô lấy đà nếu bài có `pickupBeats`. */
export function parseLesson(lesson: Lesson): ParsedMeasure[] {
  const offset = lesson.pickupBeats ? 0 : 1;
  const grand = lesson.staves === 'grand';
  let time = lesson.time;
  let key = lesson.key;
  const clefs: { rh: Clef; lh: Clef } = { rh: lesson.clefs?.rh ?? 'treble', lh: lesson.clefs?.lh ?? 'bass' };
  let single: SingleMap = lesson.single ?? DEFAULT_SINGLE;
  let singleDefault = !lesson.single;
  const last = lesson.measures.length - 1;
  const parsed = lesson.measures.map((m, i): ParsedMeasure => {
    const number = i + offset;
    if (m.time) time = m.time;
    if (m.key) key = m.key;
    if (m.clef?.rh) clefs.rh = m.clef.rh;
    if (m.clef?.lh) clefs.lh = m.clef.lh;
    if (m.single) {
      single = m.single;
      singleDefault = false;
    }
    const beats =
      number === 0 ? lesson.pickupBeats! : i === last && lesson.partialLastBeats ? lesson.partialLastBeats : beatsPerMeasure(time);
    const where = `${lesson.id}, ô ${number}`;
    const start = { ...clefs };
    const voice = (text: string | undefined, name: VoiceId) => {
      try {
        const r = readVoice(text ?? '', beats);
        if (r.clef) clefs[name.startsWith('rh') ? 'rh' : 'lh'] = r.clef;
        return r.items;
      } catch (err) {
        throw new NotationError(`${where} (${name}): ${(err as Error).message}`);
      }
    };
    return {
      number,
      index: i,
      beats,
      rh: voice(m.rh, 'rh'),
      lh: grand ? voice(m.lh, 'lh') : [],
      rh2: m.rh2 ? voice(m.rh2, 'rh2') : [],
      lh2: grand && m.lh2 ? voice(m.lh2, 'lh2') : [],
      time,
      key,
      clefs: start,
      single,
      singleDefault,
      source: m,
    };
  });
  // Dấu nối qua vạch nhịp: ghép theo thứ tự viết của từng bè.
  for (const v of VOICES) {
    linkTies(parsed.map((p) => (p[v].length ? p[v] : null)));
  }
  return parsed;
}

/** Đọc phần của Thầy (bản 2 người đàn), song song với các ô của bài; null nếu bài không có. */
export function parseDuet(lesson: Lesson): ParsedMeasure[] | null {
  const duet = lesson.duet;
  if (!duet) return null;
  return parseLesson({
    ...lesson,
    id: `${lesson.id} (phần đệm)`,
    staves: duet.staves,
    clefs: duet.clefs,
    single: undefined,
    measures: duet.measures.map((d, i) => {
      const main = lesson.measures[i];
      return { ...d, ...(main?.time ? { time: main.time } : {}), ...(main?.key ? { key: main.key } : {}) };
    }),
  });
}

/** Tổng số phách của một bè (nốt hoa mỹ không tính). */
export function voiceBeats(items: Item[]): number {
  return items.reduce((sum, it) => sum + it.beats, 0);
}
