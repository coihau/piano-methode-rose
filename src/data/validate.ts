// Kiểm tra một bài theo hợp đồng dữ liệu (docs/DU-LIEU-V2.md mục 8). Thuần TS, dùng trong test dữ liệu.

import { BPM_MAX, BPM_MIN } from '../engine/config.ts';
import { beatsPerMeasure, NotationError, parseDuet, parseLesson, voiceBeats, VOICES, type ParsedMeasure } from '../engine/notation.ts';
import { buildTimeline, measurePlayOrder } from '../engine/timeline.ts';
import { keyPitchClasses, scientificName } from '../music/notes.ts';
import type { Lesson } from './types.ts';

export type LessonIssue = { level: 'error' | 'warn'; text: string };

/** Tầm cao độ của đàn 88 phím: A0–C8. */
export const PIANO_LOW = 21;
export const PIANO_HIGH = 108;

const LESSON_FIELDS = new Set([
  'id', 'level', 'page', 'number', 'title', 'time', 'timeSymbol', 'key', 'staves', 'pickupBeats', 'defaultBpm',
  'measures', 'systemBreaks', 'repeatStart', 'repeatEnd', 'fine', 'daCapo', 'hardSections', 'expression', 'label',
  'pageEnd', 'subtitle', 'section', 'kind', 'tip', 'pulse', 'clefs', 'single', 'repeatTimes', 'volta', 'segno',
  'dalSegno', 'toCoda', 'coda', 'partialLastBeats', 'hairpins', 'duet', 'hideTimeSig', 'hideBarlines',
]);
const MEASURE_FIELDS = new Set(['rh', 'lh', 'rh2', 'lh2', 'text', 'clef', 'key', 'time', 'single', 'marks', 'bar']);
const DUET_FIELDS = new Set(['label', 'studentLabel', 'staves', 'clefs', 'measures']);
const DUET_MEASURE_FIELDS = new Set(['rh', 'lh', 'rh2', 'lh2']);
const SINGLE_FIELDS = new Set(['rh', 'lh']);
const CLEF_VALUES = new Set(['treble', 'bass']);
const TIME_VALUES = new Set(['2/4', '3/4', '4/4', '5/4', '6/4', '2/2', '3/2', '3/8', '6/8', '9/8', '12/8']);
const KEY_VALUES = new Set([
  'C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#', 'F', 'Bb', 'Eb', 'Ab', 'Db', 'Gb', 'Cb',
  'Am', 'Em', 'Bm', 'F#m', 'C#m', 'G#m', 'D#m', 'A#m', 'Dm', 'Gm', 'Cm', 'Fm', 'Bbm', 'Ebm', 'Abm',
]);
const PULSE_VALUES = new Set(['q', '8', 'q.', 'h']);
const KIND_VALUES = new Set(['exercise', 'piece', 'scale', 'duet']);
const STAVES_VALUES = new Set(['single', 'grand']);

const pad = (n: number) => String(n).padStart(2, '0');

/** Id đúng quy ước: `l<trình độ>-p<trang 2 chữ số>-<số thứ tự 2 chữ số>`. */
export function expectedLessonId(lesson: Pick<Lesson, 'level' | 'page' | 'number'>): string {
  return `l${lesson.level}-p${pad(lesson.page)}-${pad(lesson.number)}`;
}

/** Các lỗi (error) và cảnh báo (warn) của một bài. */
export function checkLesson(lesson: Lesson): LessonIssue[] {
  const issues: LessonIssue[] = [];
  const error = (text: string) => issues.push({ level: 'error', text });
  const warn = (text: string) => issues.push({ level: 'warn', text });
  const unknown = (obj: object, known: Set<string>, where: string) => {
    for (const k of Object.keys(obj)) if (!known.has(k)) error(`${where}: trường lạ "${k}"`);
  };

  unknown(lesson, LESSON_FIELDS, 'bài');
  if (lesson.id !== expectedLessonId(lesson)) error(`id "${lesson.id}" không đúng quy ước, phải là "${expectedLessonId(lesson)}"`);
  if (!TIME_VALUES.has(lesson.time)) error(`nhịp "${lesson.time}" không hợp lệ`);
  if (!KEY_VALUES.has(lesson.key)) error(`giọng "${lesson.key}" không hợp lệ`);
  if (!STAVES_VALUES.has(lesson.staves)) error(`staves "${lesson.staves}" không hợp lệ`);
  if (lesson.kind !== undefined && !KIND_VALUES.has(lesson.kind)) error(`kind "${lesson.kind}" không hợp lệ`);
  if (lesson.pulse !== undefined && !PULSE_VALUES.has(lesson.pulse)) error(`pulse "${lesson.pulse}" không hợp lệ`);
  if (lesson.timeSymbol === 'C' && lesson.time !== '4/4') error('timeSymbol "C" chỉ dùng với nhịp 4/4');
  if (lesson.timeSymbol === 'C|' && lesson.time !== '2/2') error('timeSymbol "C|" chỉ dùng với nhịp 2/2');
  if (lesson.timeSymbol !== undefined && lesson.timeSymbol !== 'C' && lesson.timeSymbol !== 'C|') {
    error(`timeSymbol "${lesson.timeSymbol}" không hợp lệ`);
  }
  const checkClefs = (clefs: { rh?: string; lh?: string } | undefined, where: string) => {
    if (!clefs) return;
    if (clefs.rh !== undefined && !CLEF_VALUES.has(clefs.rh)) error(`${where}: khóa "${clefs.rh}" không hợp lệ`);
    if (clefs.lh !== undefined && !CLEF_VALUES.has(clefs.lh)) error(`${where}: khóa "${clefs.lh}" không hợp lệ`);
  };
  const checkSingle = (single: Record<string, unknown> | undefined, where: string) => {
    if (!single) return;
    for (const k of Object.keys(single)) if (!SINGLE_FIELDS.has(k)) error(`${where}: trường lạ "${k}"`);
    for (const hand of ['rh', 'lh']) {
      const v = single[hand];
      if (v !== undefined && v !== null && !(typeof v === 'number' && Number.isFinite(v))) {
        error(`${where}: ${hand} phải là số hoặc null`);
      }
    }
  };
  checkClefs(lesson.clefs, 'clefs');
  checkSingle(lesson.single as Record<string, unknown> | undefined, 'single');
  if (!(lesson.defaultBpm >= BPM_MIN && lesson.defaultBpm <= BPM_MAX)) error(`defaultBpm ${lesson.defaultBpm} ngoài ${BPM_MIN}–${BPM_MAX}`);

  const written = lesson.systemBreaks.reduce((a, b) => a + b, 0);
  const inRange = (n: number | undefined, what: string, from = 1) => {
    if (n !== undefined && !(Number.isInteger(n) && n >= from && n <= written)) error(`${what} = ${n} nằm ngoài bài (ô ${from}–${written})`);
  };
  for (const n of lesson.repeatStart ?? []) inRange(n, 'repeatStart');
  for (const n of lesson.repeatEnd ?? []) inRange(n, 'repeatEnd');
  for (const k of Object.keys(lesson.repeatTimes ?? {})) {
    if (!lesson.repeatEnd?.includes(Number(k))) error(`repeatTimes "${k}": ô này không có dấu kết lặp`);
    if (!(lesson.repeatTimes![k] >= 1)) error(`repeatTimes "${k}" phải ≥ 1`);
  }
  for (const v of lesson.volta ?? []) {
    if (!v.measures.length) error('volta thiếu measures');
    v.measures.forEach((n) => inRange(n, 'volta'));
    if (!v.passes.length) error('volta thiếu passes');
    for (const p of v.passes) if (!(Number.isInteger(p) && p >= 1)) error(`volta: passes ${p} phải là số nguyên ≥ 1`);
  }
  inRange(lesson.fine, 'fine');
  inRange(lesson.daCapo, 'daCapo');
  inRange(lesson.segno, 'segno');
  inRange(lesson.dalSegno, 'dalSegno');
  inRange(lesson.toCoda, 'toCoda');
  inRange(lesson.coda, 'coda');
  if ((lesson.segno === undefined) !== (lesson.dalSegno === undefined)) error('segno và dalSegno phải đi cùng nhau');
  if ((lesson.toCoda === undefined) !== (lesson.coda === undefined)) error('toCoda và coda phải đi cùng nhau');
  for (const h of lesson.hardSections ?? []) {
    const hs: readonly number[] = h;
    if (hs.length !== 2 && hs.length !== 3) error(`hardSections [${hs.join(', ')}] phải có 2 hoặc 3 số`);
    if (!(hs[0] >= 1 && hs[1] >= hs[0] && hs[1] <= written)) error(`hardSections [${hs.join(', ')}] nằm ngoài bài`);
    if (hs.length === 3 && !(Number.isInteger(hs[2]) && hs[2] >= 1)) error(`hardSections [${hs.join(', ')}]: số lần phải ≥ 1`);
  }
  for (const hp of lesson.hairpins ?? []) {
    if (hp.staff !== 'rh' && hp.staff !== 'lh') error(`hairpins: staff "${hp.staff}" không hợp lệ`);
    if (hp.type !== 'cresc' && hp.type !== 'dim') error(`hairpins: type "${hp.type}" không hợp lệ`);
    inRange(hp.from[0], 'hairpins.from', 0);
    inRange(hp.to[0], 'hairpins.to', 0);
    if (!(hp.from[1] >= 0) || !(hp.to[1] >= 0)) error('hairpins: phách phải ≥ 0');
  }
  if (lesson.pickupBeats !== undefined && !(lesson.pickupBeats > 0)) error('pickupBeats phải > 0');
  if (lesson.partialLastBeats !== undefined && !(lesson.partialLastBeats > 0)) error('partialLastBeats phải > 0');
  if (lesson.repeatTimes) {
    for (const [k, v] of Object.entries(lesson.repeatTimes)) {
      if (!(Number.isInteger(v) && v >= 1)) error(`repeatTimes "${k}": ${v} phải là số nguyên ≥ 1`);
    }
  }

  if (!lesson.measures.length) return issues; // bài chưa chép nốt
  const expectedCount = written + (lesson.pickupBeats ? 1 : 0);
  if (lesson.measures.length !== expectedCount) {
    error(`có ${lesson.measures.length} ô, systemBreaks cần ${expectedCount} ô${lesson.pickupBeats ? ' (kể cả ô lấy đà)' : ''}`);
  }
  lesson.measures.forEach((m, i) => {
    const where = `ô thứ ${i + 1} trong measures`;
    unknown(m, MEASURE_FIELDS, where);
    if (m.time !== undefined && !TIME_VALUES.has(m.time)) error(`${where}: nhịp "${m.time}" không hợp lệ`);
    if (m.key !== undefined && !KEY_VALUES.has(m.key)) error(`${where}: giọng "${m.key}" không hợp lệ`);
    if (m.bar !== undefined && m.bar !== 'double') error(`${where}: bar "${m.bar}" không hợp lệ`);
    checkClefs(m.clef, where);
    checkSingle(m.single as Record<string, unknown> | undefined, where);
    for (const mk of m.marks ?? []) {
      if (mk.staff !== undefined && mk.staff !== 'rh' && mk.staff !== 'lh') error(`${where}: marks staff "${mk.staff}" không hợp lệ`);
      if (mk.beat !== undefined && !(mk.beat >= 0)) error(`${where}: marks beat phải ≥ 0`);
      if (typeof mk.text !== 'string' || !mk.text) error(`${where}: marks thiếu text`);
    }
  });

  let parsed: ParsedMeasure[];
  try {
    parsed = parseLesson(lesson);
  } catch (err) {
    if (err instanceof NotationError) {
      error(err.message);
      return issues;
    }
    throw err;
  }
  if (lesson.pickupBeats !== undefined && !(lesson.pickupBeats <= beatsPerMeasure(parsed[0].time))) {
    error(`pickupBeats ${lesson.pickupBeats} lớn hơn số phách của nhịp ${parsed[0].time}`);
  }
  if (lesson.partialLastBeats !== undefined) {
    const last = parsed[parsed.length - 1];
    if (!(lesson.partialLastBeats <= beatsPerMeasure(last.time))) {
      error(`partialLastBeats ${lesson.partialLastBeats} lớn hơn số phách của nhịp ${last.time}`);
    }
  }
  checkMeasures(parsed, lesson, '', error, warn);

  if (lesson.duet) {
    unknown(lesson.duet, DUET_FIELDS, 'duet');
    if (!STAVES_VALUES.has(lesson.duet.staves)) error(`duet.staves "${lesson.duet.staves}" không hợp lệ`);
    checkClefs(lesson.duet.clefs, 'duet.clefs');
    lesson.duet.measures.forEach((m, i) => unknown(m, DUET_MEASURE_FIELDS, `duet, ô thứ ${i + 1}`));
    if (lesson.duet.measures.length !== lesson.measures.length) {
      error(`duet có ${lesson.duet.measures.length} ô, bài có ${lesson.measures.length} ô`);
    }
    try {
      checkMeasures(parseDuet(lesson)!, { ...lesson, staves: lesson.duet.staves }, 'phần đệm, ', error, warn);
    } catch (err) {
      if (!(err instanceof NotationError)) throw err;
      error(err.message);
    }
  }

  try {
    measurePlayOrder(lesson);
    buildTimeline(lesson, { singleStaffLhOctaves: 1 });
  } catch (err) {
    error(`không dựng được dòng thời gian: ${(err as Error).message}`);
  }
  return issues;
}

function checkMeasures(
  parsed: ParsedMeasure[],
  lesson: Lesson,
  prefix: string,
  error: (t: string) => void,
  warn: (t: string) => void,
): void {
  for (const m of parsed) {
    const at = `${prefix}ô ${m.number}`;
    const voices = VOICES.filter((v) => v === 'rh' || (v === 'lh' && lesson.staves === 'grand') || m[v].length);
    for (const v of voices) {
      const sum = voiceBeats(m[v]);
      if (Math.abs(sum - m.beats) > 1e-6) error(`${at} bè ${v}: ${round(sum)} phách, cần ${round(m.beats)}`);
    }
    const scale = keyPitchClasses(m.key);
    for (const v of voices)
      m[v].forEach((it) => {
        if (it.kind !== 'note') return;
        const note = `${at} bè ${v} ${it.pitches.join('+')}`;
        for (const midi of it.midis) {
          if (midi < PIANO_LOW || midi > PIANO_HIGH) error(`${note}: ${scientificName(midi)} ngoài tầm A0–C8`);
          if (!scale.has(((midi % 12) + 12) % 12)) warn(`${note}: trái hóa biểu ${m.key}`);
        }
        for (const f of [...it.fingers, ...it.fingersLh]) if (f !== undefined && !(f >= 1 && f <= 5)) error(`${note}: ngón ${f} ngoài 1–5`);
        if (new Set(it.midis).size !== it.midis.length) error(`${note}: hợp âm trùng nốt`);
        if (it.tie && !it.tieStart.some(Boolean)) error(`${note}: dấu nối ~ không có nốt kế tiếp cùng cao độ`);
      });
  }
}

function round(n: number): string {
  return String(Math.round(n * 1000) / 1000);
}
