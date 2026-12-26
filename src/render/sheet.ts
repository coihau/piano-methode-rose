// Vẽ sheet nhạc bằng VexFlow 5 (SVG) từ dữ liệu nốt (phiên bản 2) và trả về bản đồ tọa độ cho con trỏ/dấu phản hồi.

import {
  Accidental,
  Articulation,
  BarlineType,
  Beam,
  ClefNote,
  Dot,
  Formatter,
  GhostNote,
  GraceNote,
  GraceNoteGroup,
  Modifier,
  Renderer,
  Stave,
  StaveConnector,
  StaveNote,
  Stem,
  Tuplet,
  VexFlow,
  Voice,
  VoiceMode,
  type Note as VexNote,
  type StaveConnectorType,
} from 'vexflow/bravura';
import type { Clef, DuetPart, Key, Lesson } from '../data/types.ts';
import type { Item, NoteItem, ParsedMeasure, VoiceId } from '../engine/notation.ts';
import { noteId, type HandId, type Timeline } from '../engine/timeline.ts';
import { keySignatureAlters, midiToPitch, parsePitchName, type Pitch, type Step } from '../music/notes.ts';
import { splitSystemSpan, voltaLabel } from './sheetSigns.ts';

const SVG_NS = 'http://www.w3.org/2000/svg';

/** Khoảng cách dòng kẻ VexFlow mặc định (đơn vị logic). */
const SPACE = 10;
const TOP_PAD = 92;
const BOTTOM_PAD = 88;
const STAFF_GAP = 30;
const PART_GAP = 58;
/** Cỡ trang (%): 100 là trang A4 rộng vừa khung; cả trang và mọi thứ trong trang co giãn cùng tỉ lệ. */
export const SHEET_PAGE = { min: 40, max: 150, step: 5, default: 100 } as const;
/** Khổ A4 (210×297) theo đơn vị logic; bài dài hơn một trang thì trang kéo dài xuống. */
const PAGE_W = 1000;
const PAGE_H = Math.round((PAGE_W * 297) / 210);
const PAGE_MARGIN_X = 40;
const PAGE_MARGIN_TOP = 30;
const PAGE_MARGIN_BOTTOM = 40;
const SYSTEM_GAP = 18;
const LEFT = 30;
const RIGHT = 8;

export type StaffGeom = {
  hand: HandId; // khuông Sol = 'rh', khuông Fa = 'lh' (khuông đơn luôn là 'rh')
  clef: 'treble' | 'bass';
  /** y dòng kẻ trên cùng và dưới cùng (đơn vị logic). */
  top: number;
  bottom: number;
};

export type MeasureGeom = {
  number: number;
  system: number;
  x0: number;
  x1: number;
  staves: StaffGeom[];
  /** Các mốc (phách trong ô → x) để nội suy vị trí con trỏ. */
  anchors: { beat: number; x: number }[];
  beats: number;
  /** x bắt đầu vùng nốt (sau khóa/hóa biểu/nhịp). */
  noteStartX?: number;
};

export type HeadGeom = { x: number; y: number; headWidth: number };

export type NoteGeom = {
  id: string;
  measure: number;
  staff: StaffGeom;
  /** Tâm đầu nốt (cao độ đầu tiên). */
  x: number;
  y: number;
  headWidth: number;
  /** Vị trí từng đầu nốt trong hợp âm, theo thứ tự cao độ đã viết. */
  heads?: HeadGeom[];
  /** Đuôi nốt quay lên (để vẽ dấu nối/slur phía đối diện). */
  stemUp?: boolean;
  /** Đầu mút đuôi nốt (không có nếu nốt không có đuôi), để dấu luyến tránh đuôi. */
  stemTip?: { x: number; y: number };
  /** Nốt nằm trong một chùm (đuôi nối bằng vạch nối chùm). */
  beamed?: boolean;
  /** Nhóm SVG của nốt do VexFlow tạo. */
  el: SVGElement | undefined;
};

export type SystemGeom = { index: number; top: number; bottom: number; measures: number[]; x0?: number; x1?: number };

export type DuetLayout = {
  measures: Map<number, MeasureGeom>;
  notes: Map<string, NoteGeom>;
};

export type SheetLayout = {
  scale: number;
  width: number;
  height: number;
  systems: SystemGeom[];
  measures: Map<number, MeasureGeom>;
  notes: Map<string, NoteGeom>;
  /** Phần của Thầy (bản 2 người đàn), tách riêng để không ảnh hưởng chấm điểm. */
  duet?: DuetLayout;
  svg: SVGSVGElement;
};

export type SheetOptions = {
  /** Bề ngang thật (px) của khung chứa. */
  width: number;
  showFingering: boolean;
  /** Tay không chơi (tô xám). */
  grayHand?: HandId | null;
  /** Cỡ trang (%), xem SHEET_PAGE. */
  pageSize?: number;
};

type Part = 'student' | 'teacher';

type StaffDesc = { id: string; part: Part; hand: HandId; clefKey: 'rh' | 'lh' };

type AccInfo = { sym: string; caution: boolean };

const STEP_INDEX: Record<Step, number> = { C: 0, D: 1, E: 2, F: 3, G: 4, A: 5, B: 6 };
const BOTTOM_DIATONIC: Record<Clef, number> = {
  treble: 4 * 7 + STEP_INDEX.E,
  bass: 2 * 7 + STEP_INDEX.G,
};
const DYNAMICS = /^(pp|p|mp|mf|f|ff|sf|sfz)$/;

/**
 * Các nhóm nốt nối chùm như sách: móc đơn (hoặc ngắn hơn) liền nhau trong cùng một cửa sổ của ô — 4/4 nửa ô (4 móc
 * đơn), x/8 từng phách chấm (3 móc đơn), x/2 từng nốt trắng, còn lại từng phách; nhóm bắt đầu giữa phách (sau nốt
 * chấm) nối sang hết phách sau ("Si chấm – La Sol La"). Dấu lặng, nốt đen trở lên tách nhóm.
 * `pickupBeats`: ô lấy đà dài bao nhiêu nốt đen (tính cửa sổ từ cuối ô), null nếu ô đầy đủ.
 */
function beamRuns(tickables: readonly VexNote[], time: string, pickupBeats: number | null): StaveNote[][] {
  const [num, den] = time.split('/').map(Number);
  const quarter = VexFlow.RESOLUTION / 4;
  const windowBeats = den === 8 && num % 3 === 0 ? 1.5 : den === 2 || time === '4/4' ? 2 : 1;
  const runs: StaveNote[][] = [];
  let run: StaveNote[] = [];
  let runEnd = 0;
  const flush = () => {
    if (run.length > 1) runs.push(run);
    run = [];
  };
  let beat = pickupBeats === null ? 0 : (num * 4) / den - pickupBeats;
  for (const t of tickables) {
    if (t.shouldIgnoreTicks()) continue;
    const beamable = t instanceof StaveNote && !t.isRest() && t.getIntrinsicTicks() < quarter;
    if (!beamable || beat >= runEnd - 1e-6) flush();
    if (beamable) {
      if (!run.length) {
        const start = Math.floor(beat / windowBeats + 1e-6);
        const offBeat = beat - start * windowBeats > 1e-6;
        runEnd = (start + (offBeat && windowBeats === 1 ? 2 : 1)) * windowBeats;
      }
      run.push(t);
    }
    beat += t.getTicks().value() / quarter;
  }
  flush();
  return runs;
}

/** Bề ngang ước chừng của chữ cường độ (font nghiêng 15). */
const dynamicWidth = (text: string) => text.length * 8;
/** Hairpin (và dấu cường độ) nằm dưới khuông của tay bao xa (khuông đơn; tay phải: giữa hai khuông). */
const hairpinOffset = (hand: HandId, single: boolean) => (single ? 20 : hand === 'rh' ? 15 : 34);
const ARTICULATION_CODE = { accent: 'a>', staccato: 'a.', fermata: 'a@', tenuto: 'a-' } as const;

function vfDuration(it: Item): { duration: string; dots: number } {
  if (it.duration === 'm') return { duration: 'w', dots: 0 };
  const dotted = it.duration.endsWith('.');
  return { duration: dotted ? it.duration.slice(0, -1) : it.duration, dots: dotted ? 1 : 0 };
}

function pitchOf(written: string, midi: number): Pitch {
  return parsePitchName(written) ?? midiToPitch(midi);
}

function vfKey(p: Pitch): string {
  return `${p.step.toLowerCase()}/${p.octave}`;
}

function diatonicOf(p: Pitch): number {
  return p.octave * 7 + STEP_INDEX[p.step];
}

function pitchY(staff: StaffGeom, p: Pitch): number {
  const step = (staff.bottom - staff.top) / 8;
  return staff.bottom - (diatonicOf(p) - BOTTOM_DIATONIC[staff.clef]) * step;
}

function accidentalSym(alter: number): string {
  if (alter === 2) return '##';
  if (alter === -2) return 'bb';
  if (alter === 1) return '#';
  if (alter === -1) return 'b';
  return 'n';
}

function voiceWeight(items: Item[]): number {
  return items.reduce((s, it) => s + (it.kind === 'note' && it.grace ? 0.4 : 0.8 + 0.3 * it.beats), 0);
}

function maxVoiceWeight(measures: (ParsedMeasure | undefined)[], descs: StaffDesc[], duetBy: Map<number, ParsedMeasure>): number {
  let best = 0;
  for (const m of measures) {
    if (!m) continue;
    for (const d of descs) {
      const pm = d.part === 'student' ? m : duetBy.get(m.number);
      if (!pm) continue;
      const second = d.clefKey === 'rh' ? pm.rh2 : pm.lh2;
      const main = d.clefKey === 'rh' ? pm.rh : pm.lh;
      best = Math.max(best, voiceWeight(main), voiceWeight(second));
    }
  }
  return best || 1;
}

function endBar(lesson: Lesson, m: ParsedMeasure, lastNumber: number, hideBarlines: boolean): BarlineType {
  if (lesson.repeatEnd?.includes(m.number)) return BarlineType.REPEAT_END;
  if (lesson.fine === m.number) return BarlineType.END;
  if (lesson.daCapo === m.number || lesson.dalSegno === m.number || lesson.toCoda === m.number) return BarlineType.DOUBLE;
  if (m.source.bar === 'double') return BarlineType.DOUBLE;
  if (m.number === lastNumber) return BarlineType.END;
  if (hideBarlines) return BarlineType.NONE;
  return BarlineType.SINGLE;
}

function endClefOf(pm: ParsedMeasure, key: 'rh' | 'lh'): Clef {
  let clef = pm.clefs[key];
  const voices = key === 'rh' ? [pm.rh, pm.rh2] : [pm.lh, pm.lh2];
  for (const items of voices) {
    for (const it of items) if (it.clefChange) clef = it.clefChange;
  }
  return clef;
}

type Meta = {
  clef: Clef;
  key: Key;
  cancelKey?: Key;
  needClef: boolean;
  needKey: boolean;
  needTime: boolean;
  timeSpec?: string;
};

type ActiveVoice = {
  descId: string;
  part: Part;
  voiceId: VoiceId;
  hand: HandId;
  isMain: boolean;
  voice: Voice;
  stave: Stave;
  staff: StaffGeom;
  pending: PendingNote[];
  anchors: { beat: number; tickable: VexNote }[];
  tuplets: Tuplet[];
  beams: Beam[];
};

type PendingNote = {
  id: string;
  note: StaveNote;
  item: NoteItem;
  staff: StaffGeom;
  hand: HandId;
  part: Part;
  voiceId: VoiceId;
  clef: Clef;
  single: boolean;
  gray: boolean;
};

type FingerRecord = {
  id: string;
  note: StaveNote;
  item: NoteItem;
  staff: StaffGeom;
  part: Part;
  hand: HandId;
  single: boolean;
  gray: boolean;
};

function noteXCenter(note: StaveNote): { x: number; width: number } {
  try {
    const bx = note.getNoteHeadBeginX();
    const ex = note.getNoteHeadEndX();
    return { x: (bx + ex) / 2, width: Math.max(8, ex - bx) };
  } catch {
    const x = note.getAbsoluteX() + 8;
    return { x, width: 10 };
  }
}

function tickableX(t: VexNote): number {
  if (t instanceof StaveNote) return noteXCenter(t).x;
  try {
    return t.getX() + 4;
  } catch {
    return 0;
  }
}

function clefOfStaff(geom: MeasureGeom | undefined, hand: HandId, single: boolean): StaffGeom | undefined {
  if (!geom) return undefined;
  if (single) return geom.staves[0];
  return geom.staves.find((s) => s.hand === hand) ?? geom.staves[0];
}

function addPath(parent: SVGGElement, d: string, cls: string): SVGPathElement {
  const p = document.createElementNS(SVG_NS, 'path');
  p.setAttribute('d', d);
  p.setAttribute('class', cls);
  parent.appendChild(p);
  return p;
}

function addText(
  parent: SVGGElement,
  text: string,
  x: number,
  y: number,
  anchor: 'start' | 'middle' | 'end',
  cls: string,
): SVGTextElement {
  const t = document.createElementNS(SVG_NS, 'text');
  t.setAttribute('x', String(x));
  t.setAttribute('y', String(y));
  t.setAttribute('text-anchor', anchor);
  t.setAttribute('class', cls);
  t.textContent = text;
  parent.appendChild(t);
  return t;
}

function curvePath(x1: number, y1: number, x2: number, y2: number, dir: 'above' | 'below', height: number): string {
  const mid = (x1 + x2) / 2;
  const bend = dir === 'above' ? -height : height;
  return `M ${x1} ${y1} C ${mid} ${y1 + bend}, ${mid} ${y2 + bend}, ${x2} ${y2}`;
}

type Point = { x: number; y: number };
/** Khoảng hở giữa dấu luyến và đầu nốt/đầu mút đuôi nốt. */
const SLUR_GAP = 5;
/** Khoảng hở tối thiểu giữa dấu luyến và các nốt nằm dưới (trên) nó. */
const SLUR_CLEAR = 4;

/** Chiều cao chữ số ngón (font 11). */
const FINGER_TEXT_H = 8;

/**
 * Điểm xa nhất của nốt về phía dấu luyến: đầu mút đuôi nếu đuôi quay về phía đó, không thì mép đầu nốt;
 * có số ngón ở phía đó thì tính tới mép số ngón (`finger`).
 */
function slurExtent(g: NoteGeom, dir: 'above' | 'below', finger?: number): Point {
  const ys = (g.heads ?? [g]).map((h) => h.y);
  const above = dir === 'above';
  let y = above ? Math.min(...ys) - SPACE / 2 : Math.max(...ys) + SPACE / 2;
  if (g.stemTip && above === !!g.stemUp) y = g.stemTip.y;
  if (finger !== undefined) y = above ? Math.min(y, finger) : Math.max(y, finger);
  return { x: g.x, y };
}

/**
 * Đầu/cuối dấu luyến ở một nốt (như sách): ngay trên (dưới) đầu nốt; nếu đuôi nằm chắn đường đi của dấu luyến
 * (đuôi lên ở nốt đầu với luyến trên, đuôi xuống ở nốt cuối với luyến dưới, hoặc đuôi về phía dấu luyến mà nốt nằm
 * trong chùm) thì ở đầu mút đuôi; có số ngón ở phía dấu luyến thì vòng ra ngoài số ngón.
 */
function slurAnchor(g: NoteGeom, dir: 'above' | 'below', side: 'start' | 'end', finger?: number): Point {
  const ys = (g.heads ?? [g]).map((h) => h.y);
  const above = dir === 'above';
  const sign = above ? -1 : 1;
  let x = g.x;
  let y = (above ? Math.min(...ys) - SPACE / 2 : Math.max(...ys) + SPACE / 2) + sign * SLUR_GAP;
  const stemToward = above === !!g.stemUp;
  const blocking = g.stemTip && stemToward && (g.beamed || side === (above ? 'start' : 'end'));
  if (blocking && g.stemTip) {
    x = g.stemTip.x + (side === 'start' ? 2 : -2);
    y = g.stemTip.y + sign * SLUR_GAP;
  }
  if (finger !== undefined) y = above ? Math.min(y, finger - 3) : Math.max(y, finger + 3);
  return { x, y };
}

/**
 * Đường dấu luyến từ `p1` tới `p2` vòng qua các điểm `obstacles` (cách ít nhất SLUR_CLEAR): cong cao dần theo
 * độ dài; nốt ở giữa cao quá thì cong thêm, quá giới hạn thì nâng cả hai đầu lên.
 */
function slurCurve(p1: Point, p2: Point, dir: 'above' | 'below', obstacles: readonly Point[]): Point[] {
  const len = p2.x - p1.x;
  const sign = dir === 'above' ? -1 : 1;
  // Không để dấu luyến dốc quá (thành hình móc): đầu nằm sâu hơn được kéo ra ngoài cho bớt dốc.
  const maxRise = Math.max(4, len * 0.3);
  /** p2 nằm ra ngoài (về phía dấu luyến) hơn p1 bao nhiêu. */
  const rise = sign * (p2.y - p1.y);
  if (rise > maxRise) p1 = { ...p1, y: p1.y + sign * (rise - maxRise) };
  else if (-rise > maxRise) p2 = { ...p2, y: p2.y + sign * (-rise - maxRise) };
  const base = Math.min(18, 7 + len * 0.06);
  const cap = Math.max(base, Math.min(36, len * 0.2));
  // Hai điểm điều khiển ở 1/3 và 2/3 bề ngang, lệch cùng một đoạn: x chạy đều theo t,
  // y = nối hai đầu theo t²(3−2t) + height · 4t(1−t).
  const items = obstacles
    .map((o) => {
      const t = (o.x - p1.x) / len;
      // Độ sâu: điểm vượt quá đường nối hai đầu bao nhiêu (về phía dấu luyến).
      return { k: 4 * t * (1 - t), depth: sign * (o.y - (p1.y + (p2.y - p1.y) * t * t * (3 - 2 * t))) + SLUR_CLEAR };
    })
    .filter((o) => o.k > 0.05);
  const height = Math.min(cap, Math.max(base, ...items.map((o) => o.depth / o.k)));
  const lift = Math.max(0, ...items.map((o) => o.depth - height * o.k));
  const y1 = p1.y + sign * lift;
  const y2 = p2.y + sign * lift;
  const c = (sign * height) / 0.75;
  return [
    { x: p1.x, y: y1 },
    { x: p1.x + len / 3, y: y1 + c },
    { x: p1.x + (2 * len) / 3, y: y2 + c },
    { x: p2.x, y: y2 },
  ];
}

const cubicPath = ([a, b, c, d]: readonly Point[]) => `M ${a.x} ${a.y} C ${b.x} ${b.y}, ${c.x} ${c.y}, ${d.x} ${d.y}`;

/** Nửa đầu hoặc nửa sau của đường cong (chia đôi theo de Casteljau). */
function halfCurve([a, b, c, d]: readonly Point[], half: 'first' | 'second'): Point[] {
  const mid = (p: Point, q: Point) => ({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 });
  const ab = mid(a, b);
  const bc = mid(b, c);
  const cd = mid(c, d);
  const abc = mid(ab, bc);
  const bcd = mid(bc, cd);
  const m = mid(abc, bcd);
  return half === 'first' ? [a, ab, abc, m] : [m, bcd, cd, d];
}

export function renderSheet(container: HTMLElement, lesson: Lesson, timeline: Timeline, opts: SheetOptions): SheetLayout {
  container.innerHTML = '';
  const pageSize = Math.min(SHEET_PAGE.max, Math.max(SHEET_PAGE.min, opts.pageSize ?? SHEET_PAGE.default)) / 100;
  const width = PAGE_W;
  const scale = (opts.width * pageSize) / PAGE_W;
  const grand = lesson.staves === 'grand';
  const duetLesson: DuetPart | undefined = lesson.duet && timeline.duet ? lesson.duet : undefined;
  const duetGrand = duetLesson?.staves === 'grand';
  const duetBy = new Map<number, ParsedMeasure>();
  timeline.duet?.forEach((m) => duetBy.set(m.number, m));
  const single = !grand;

  const descs: StaffDesc[] = [{ id: 's-rh', part: 'student', hand: 'rh', clefKey: 'rh' }];
  if (grand) descs.push({ id: 's-lh', part: 'student', hand: 'lh', clefKey: 'lh' });
  if (duetLesson) {
    descs.push({ id: 't-rh', part: 'teacher', hand: 'rh', clefKey: 'rh' });
    if (duetGrand) descs.push({ id: 't-lh', part: 'teacher', hand: 'lh', clefKey: 'lh' });
  }

  const topLinesFor = (sysTop: number): number[] => {
    const lines: number[] = [];
    let y = sysTop + TOP_PAD;
    descs.forEach((d, i) => {
      lines.push(y);
      y += 4 * SPACE;
      const next = descs[i + 1];
      if (next) y += next.part === d.part ? STAFF_GAP : PART_GAP;
    });
    return lines;
  };
  const lastTop = topLinesFor(0)[descs.length - 1];
  const systemHeight = lastTop + 4 * SPACE + BOTTOM_PAD;

  const systemsMeasures: ParsedMeasure[][] = [];
  let cursor = 0;
  const written = timeline.measures;
  lesson.systemBreaks.forEach((count, i) => {
    const extra = i === 0 && lesson.pickupBeats ? 1 : 0;
    systemsMeasures.push(written.slice(cursor, cursor + count + extra));
    cursor += count + extra;
  });
  if (cursor < written.length) {
    if (systemsMeasures.length) systemsMeasures[systemsMeasures.length - 1].push(...written.slice(cursor));
    else systemsMeasures.push(written.slice());
  }
  for (const ms of systemsMeasures) {
    if (ms.length) continue;
  }
  const lastNumber = written.length ? written[written.length - 1].number : 0;
  const writtenIndex = new Map<number, number>();
  written.forEach((m, i) => writtenIndex.set(m.number, i));

  const contentHeight = Math.max(systemHeight, systemsMeasures.length * (systemHeight + SYSTEM_GAP) - SYSTEM_GAP);
  const height = Math.max(PAGE_H, PAGE_MARGIN_TOP + contentHeight + PAGE_MARGIN_BOTTOM);
  const renderer = new Renderer(container as HTMLDivElement, Renderer.Backends.SVG);
  renderer.resize(width * scale, height * scale);
  const ctx = renderer.getContext();
  ctx.scale(scale, scale);
  const svg = container.querySelector('svg') as SVGSVGElement;

  const layout: SheetLayout = { scale, width, height, systems: [], measures: new Map(), notes: new Map(), svg };
  const duetLayout: DuetLayout | undefined = duetLesson ? { measures: new Map(), notes: new Map() } : undefined;
  if (duetLayout) layout.duet = duetLayout;

  const fingerLayer = document.createElementNS(SVG_NS, 'g');
  fingerLayer.setAttribute('class', 'fingering');
  const textLayer = document.createElementNS(SVG_NS, 'g');
  textLayer.setAttribute('class', 'sheet-text');
  const signLayer = document.createElementNS(SVG_NS, 'g');
  signLayer.setAttribute('class', 'sheet-signs');

  const fingerRecords: FingerRecord[] = [];

  const parsedFor = (m: ParsedMeasure, desc: StaffDesc): ParsedMeasure | undefined =>
    desc.part === 'student' ? m : duetBy.get(m.number);

  // Bảng cờ vẽ khóa/hóa biểu/nhịp của từng ô, từng khuông.
  const meta = new Map<string, Meta>();
  systemsMeasures.forEach((measures, sys) => {
    measures.forEach((m, idx) => {
      const prevM = writtenIndex.get(m.number)! > 0 ? written[writtenIndex.get(m.number)! - 1] : undefined;
      for (const d of descs) {
        const pm = parsedFor(m, d);
        if (!pm) continue;
        const prevPm = prevM ? (d.part === 'student' ? prevM : duetBy.get(prevM.number)) : undefined;
        const clef = d.clefKey === 'rh' ? pm.clefs.rh : pm.clefs.lh;
        const prevClef = prevPm ? endClefOf(prevPm, d.clefKey) : undefined;
        const needClef = idx === 0 || !prevPm || prevClef !== clef;
        const needKey = idx === 0 || !prevPm || prevPm.key !== pm.key;
        const needTime = !lesson.hideTimeSig && ((sys === 0 && idx === 0) || !prevPm || prevPm.time !== pm.time);
        const timeSpec = needTime ? (lesson.timeSymbol && pm.time === lesson.time ? lesson.timeSymbol : pm.time) : undefined;
        meta.set(`${m.number}|${d.id}`, {
          clef,
          key: pm.key,
          cancelKey: prevPm && prevPm.key !== pm.key ? prevPm.key : undefined,
          needClef,
          needKey,
          needTime,
          timeSpec,
        });
      }
    });
  });

  const probeBegin = (d: StaffDesc, m: ParsedMeasure): number => {
    const mt = meta.get(`${m.number}|${d.id}`);
    if (!mt) return 0;
    const repeatBegin = !!lesson.repeatStart?.includes(m.number);
    if (!mt.needClef && !mt.needKey && !mt.needTime && !repeatBegin) return 0;
    const probe = new Stave(0, 0, 500);
    if (mt.needClef) probe.addClef(mt.clef);
    if (mt.needKey) probe.addKeySignature(mt.key, mt.cancelKey);
    if (mt.needTime && mt.timeSpec) probe.addTimeSignature(mt.timeSpec);
    if (repeatBegin) probe.setBegBarType(BarlineType.REPEAT_BEGIN);
    return Math.max(0, probe.getNoteStartX() - probe.getX());
  };

  systemsMeasures.forEach((measures, sys) => {
    const sysTop = PAGE_MARGIN_TOP + sys * (systemHeight + SYSTEM_GAP);
    const topLines = topLinesFor(sysTop);
    const staveY = (topLine: number) => topLine - 4 * SPACE;

    const begins = measures.map((m) => Math.max(0, ...descs.map((d) => probeBegin(d, m))));
    const weights = measures.map((m) => 0.8 + maxVoiceWeight([m], descs, duetBy));
    const x0 = PAGE_MARGIN_X + LEFT;
    const avail = width - PAGE_MARGIN_X - x0 - RIGHT;
    const free = Math.max(0, avail - begins.reduce((a, b) => a + b, 0));
    const totalWeight = weights.reduce((a, b) => a + b, 0) || 1;
    const widths = measures.map((_, i) => begins[i] + (free * weights[i]) / totalWeight);
    const xStarts: number[] = [];
    let xCur = x0;
    for (const w of widths) {
      xStarts.push(xCur);
      xCur += w;
    }

    const sysGeom: SystemGeom = {
      index: sys,
      top: sysTop,
      bottom: sysTop + systemHeight,
      measures: measures.map((m) => m.number),
      x0,
      x1: xCur,
    };
    layout.systems.push(sysGeom);

    measures.forEach((m, idx) => {
      const x = xStarts[idx];
      const w = widths[idx];
      const xEnd = x + w;
      const firstInSys = idx === 0;

      const stavesByDesc = new Map<string, Stave>();
      for (let di = 0; di < descs.length; di++) {
        const d = descs[di];
        const mt = meta.get(`${m.number}|${d.id}`);
        if (!mt) continue;
        const st = new Stave(x, staveY(topLines[di]), w);
        if (mt.needClef) st.addClef(mt.clef);
        if (mt.needKey) st.addKeySignature(mt.key, mt.cancelKey);
        if (mt.needTime && mt.timeSpec) st.addTimeSignature(mt.timeSpec);
        const repeatBegin = !!lesson.repeatStart?.includes(m.number);
        const grandPart = d.part === 'student' ? grand : duetGrand;
        st.setBegBarType(
          repeatBegin
            ? BarlineType.REPEAT_BEGIN
            : firstInSys && grandPart
              ? BarlineType.SINGLE
              : BarlineType.NONE,
        );
        st.setEndBarType(endBar(lesson, m, lastNumber, !!lesson.hideBarlines));
        st.setContext(ctx);
        st.getNoteStartX();
        stavesByDesc.set(d.id, st);
      }
      const staveList = [...stavesByDesc.values()];
      if (!staveList.length) return;
      const startX = Math.max(...staveList.map((s) => s.getNoteStartX()));
      for (const st of staveList) {
        st.setNoteStartX(startX);
        st.draw();
      }

      if (firstInSys) {
        const conn = (a: Stave | undefined, b: Stave | undefined, type: StaveConnectorType) => {
          if (a && b) new StaveConnector(a, b).setType(type).setContext(ctx).draw();
        };
        if (grand) {
          conn(stavesByDesc.get('s-rh'), stavesByDesc.get('s-lh'), 'brace');
          conn(stavesByDesc.get('s-rh'), stavesByDesc.get('s-lh'), 'singleLeft');
        }
        if (duetGrand) {
          conn(stavesByDesc.get('t-rh'), stavesByDesc.get('t-lh'), 'brace');
          conn(stavesByDesc.get('t-rh'), stavesByDesc.get('t-lh'), 'singleLeft');
        }
      }

      const baseStaff = new Map<string, StaffGeom>();
      for (let di = 0; di < descs.length; di++) {
        const d = descs[di];
        const st = stavesByDesc.get(d.id);
        const mt = meta.get(`${m.number}|${d.id}`);
        if (!st || !mt) continue;
        baseStaff.set(d.id, { hand: d.hand, clef: mt.clef, top: st.getYForLine(0), bottom: st.getYForLine(4) });
      }

      const active: ActiveVoice[] = [];
      const anchorStudent = new Map<number, number[]>();
      const anchorDuet = new Map<number, number[]>();

      for (const desc of descs) {
        const stave = stavesByDesc.get(desc.id);
        const staffBase = baseStaff.get(desc.id);
        const pm = parsedFor(m, desc);
        const mt = meta.get(`${m.number}|${desc.id}`);
        if (!stave || !staffBase || !pm || !mt) continue;
        const part = desc.part;
        const singlePart = part === 'student' ? single : !duetGrand;
        const mainItems = desc.clefKey === 'rh' ? pm.rh : pm.lh;
        const secondItems = desc.clefKey === 'rh' ? pm.rh2 : pm.lh2;
        const voiceDefs: { voiceId: VoiceId; items: Item[]; isMain: boolean }[] = [
          { voiceId: desc.clefKey === 'rh' ? 'rh' : 'lh', items: mainItems, isMain: true },
        ];
        if (secondItems.length) voiceDefs.push({ voiceId: desc.clefKey === 'rh' ? 'rh2' : 'lh2', items: secondItems, isMain: false });
        const hasSecond = voiceDefs.length > 1;

        // Dấu hóa theo khuông/ô (hai bè cùng khuông dùng chung trạng thái).
        const accState = new Map<string, number>();
        const keyAlter = keySignatureAlters(pm.key);
        const accInfo = new Map<Item, (AccInfo | null)[]>();
        type AccEntry = { beat: number; order: number; item: NoteItem };
        const accEntries: AccEntry[] = [];
        let order = 0;
        for (const vd of voiceDefs) {
          vd.items.forEach((it, index) => {
            if (it.kind === 'note') accEntries.push({ beat: it.startBeat, order: order + (vd.isMain ? 0 : 1) * 1e6 + index, item: it });
          });
          order++;
        }
        accEntries.sort((a, b) => a.beat - b.beat || a.order - b.order);
        for (const { item } of accEntries) {
          const infos = item.pitches.map((p, k) => {
            const pp = pitchOf(p, item.midis[k] ?? item.midi);
            const slot = `${pp.step}${pp.octave}`;
            const cur = accState.get(slot) ?? keyAlter[pp.step] ?? 0;
            let info: AccInfo | null = null;
            if (item.courtesy) {
              info = { sym: accidentalSym(pp.alter), caution: true };
              accState.set(slot, pp.alter);
            } else if (cur !== pp.alter) {
              info = { sym: accidentalSym(pp.alter), caution: false };
              accState.set(slot, pp.alter);
            }
            return info;
          });
          accInfo.set(item, infos);
        }

        // Sự kiện đổi khóa giữa ô (%bass/%treble) trên khuông này.
        type ClefEvent = { beat: number; clef: Clef; isMain: boolean; index: number };
        const clefEvents: ClefEvent[] = [];
        for (const vd of voiceDefs) {
          vd.items.forEach((it, index) => {
            if (it.clefChange) clefEvents.push({ beat: it.startBeat, clef: it.clefChange, isMain: vd.isMain, index });
          });
        }
        clefEvents.sort((a, b) => a.beat - b.beat || (a.isMain === b.isMain ? 0 : a.isMain ? -1 : 1) || a.index - b.index);
        const clefFor = (isMain: boolean, items: Item[], index: number): Clef => {
          const own = items[index].clefChange;
          if (own) return own;
          const b = items[index].startBeat;
          let cur = mt.clef;
          for (const ev of clefEvents) {
            if (ev.beat < b - 1e-6) cur = ev.clef;
            else if (Math.abs(ev.beat - b) < 1e-6) {
              if (!isMain && ev.isMain) cur = ev.clef;
            } else if (ev.beat > b + 1e-6) break;
          }
          return cur;
        };

        for (const vd of voiceDefs) {
          const tickables: (StaveNote | GhostNote | ClefNote)[] = [];
          const tupletGroups = new Map<number, { notes: VexNote[]; count: number }>();
          const pending: PendingNote[] = [];
          const anchorEntries: { beat: number; tickable: VexNote }[] = [];
          const graces: GraceNote[] = [];
          let displayedClef: Clef = mt.clef;

          vd.items.forEach((it, index) => {
            if (vd.isMain && it.clefChange && it.clefChange !== displayedClef) {
              const cn = new ClefNote(it.clefChange);
              tickables.push(cn);
              displayedClef = it.clefChange;
            }
            const clef = it.clefChange ?? clefFor(vd.isMain, vd.items, index);
            const { duration, dots } = vfDuration(it);
            if (it.kind === 'rest') {
              if (it.hidden) {
                const ghost = new GhostNote({ duration, dots });
                tickables.push(ghost);
                anchorEntries.push({ beat: it.startBeat, tickable: ghost });
                if (it.tuplet) {
                  const g = tupletGroups.get(it.tuplet.group) ?? { notes: [], count: it.tuplet.count };
                  g.notes.push(ghost);
                  tupletGroups.set(it.tuplet.group, g);
                }
                return;
              }
              const whole = duration === 'w';
              const restKey = clef === 'treble' ? (whole ? 'd/5' : 'b/4') : whole ? 'f/3' : 'd/3';
              const note = new StaveNote({
                keys: [restKey],
                duration,
                dots,
                type: 'r',
                clef,
                alignCenter: it.duration === 'm',
              });
              for (const art of it.articulations ?? []) {
                const a = new Articulation(ARTICULATION_CODE[art]);
                a.setPosition(vd.isMain ? (desc.hand === 'rh' ? Modifier.Position.ABOVE : Modifier.Position.BELOW) : desc.hand === 'rh' ? Modifier.Position.BELOW : Modifier.Position.ABOVE);
                note.addModifier(a, 0);
              }
              if (dots) Dot.buildAndAttach([note], { all: true });
              tickables.push(note);
              anchorEntries.push({ beat: it.startBeat, tickable: note });
              if (it.tuplet) {
                const g = tupletGroups.get(it.tuplet.group) ?? { notes: [], count: it.tuplet.count };
                g.notes.push(note);
                tupletGroups.set(it.tuplet.group, g);
              }
              return;
            }
            if (it.grace) {
              const pitches = it.pitches.map((p) => pitchOf(p, it.midi));
              const gNote = new GraceNote({ keys: pitches.map(vfKey), duration, dots, clef, autoStem: true });
              const infos = accInfo.get(it) ?? [];
              infos.forEach((info, k) => {
                if (!info) return;
                const acc = new Accidental(info.sym);
                if (info.caution) acc.setAsCautionary('parentheses');
                gNote.addModifier(acc, k);
              });
              if (dots) Dot.buildAndAttach([gNote], { all: true });
              graces.push(gNote);
              return;
            }
            const pitches = it.pitches.map((p, k) => pitchOf(p, it.midis[k] ?? it.midi));
            const note = new StaveNote({
              keys: pitches.map(vfKey),
              duration,
              dots,
              clef,
              ...(hasSecond
                ? { stemDirection: vd.isMain ? Stem.UP : Stem.DOWN }
                : { autoStem: true }),
            });
            const infos = accInfo.get(it) ?? [];
            infos.forEach((info, k) => {
              if (!info) return;
              const acc = new Accidental(info.sym);
              if (info.caution) acc.setAsCautionary('parentheses');
              note.addModifier(acc, k);
            });
            for (const art of it.articulations) {
              const a = new Articulation(ARTICULATION_CODE[art]);
              a.setPosition(vd.isMain ? (desc.hand === 'rh' ? Modifier.Position.ABOVE : Modifier.Position.BELOW) : desc.hand === 'rh' ? Modifier.Position.BELOW : Modifier.Position.ABOVE);
              note.addModifier(a, 0);
            }
            if (dots) Dot.buildAndAttach([note], { all: true });
            if (graces.length) {
              note.addModifier(new GraceNoteGroup(graces.splice(0), false), 0);
            }
            const gray = part === 'student' && grand && opts.grayHand === desc.hand;
            if (gray) note.setStyle({ fillStyle: '#b9bccb', strokeStyle: '#b9bccb' });

            const id = noteId(m.number, vd.voiceId, index);
            const staffForNote: StaffGeom = { ...staffBase, clef };
            pending.push({
              id,
              note,
              item: it,
              staff: staffForNote,
              hand: desc.hand,
              part,
              voiceId: vd.voiceId,
              clef,
              single: singlePart,
              gray,
            });
            tickables.push(note);
            anchorEntries.push({ beat: it.startBeat, tickable: note });
            if (it.tuplet) {
              const g = tupletGroups.get(it.tuplet.group) ?? { notes: [], count: it.tuplet.count };
              g.notes.push(note);
              tupletGroups.set(it.tuplet.group, g);
            }
          });

          const voice = new Voice({ numBeats: 4, beatValue: 4 }).setMode(VoiceMode.SOFT);
          voice.addTickables(tickables);
          const tuplets: Tuplet[] = [];
          for (const g of tupletGroups.values()) {
            if (!g.notes.length) continue;
            const tup = new Tuplet(g.notes, {
              numNotes: g.count || g.notes.length,
              notesOccupied: 2,
              ratioed: false,
              bracketed: true,
              location: vd.isMain ? Tuplet.LOCATION_TOP : Tuplet.LOCATION_BOTTOM,
            });
            tuplets.push(tup);
          }
          // Nối chùm móc đơn như sách (xem beamRuns); hai bè cùng khuông thì giữ chiều đuôi đã đặt.
          const beams = beamRuns(tickables, m.time, m.number === 0 ? m.beats : null).map((run) => new Beam(run, !hasSecond));
          for (const beam of beams) {
            const notes = beam.getNotes();
            if (notes.every((n) => pending.some((p) => p.note === n && p.gray))) {
              beam.setStyle({ fillStyle: '#b9bccb', strokeStyle: '#b9bccb' });
            }
          }
          active.push({
            descId: desc.id,
            part,
            voiceId: vd.voiceId,
            hand: desc.hand,
            isMain: vd.isMain,
            voice,
            stave,
            staff: staffBase,
            pending,
            anchors: anchorEntries,
            tuplets,
            beams,
          });
        }
        // Ghi lại danh sách ghi chú để tính x mốc sau khi format.
        for (const av of active.slice(-voiceDefs.length)) {
          if (av.pending.length) {
            for (const p of av.pending) {
              fingerRecords.push({
                id: p.id,
                note: p.note,
                item: p.item,
                staff: p.staff,
                part: p.part,
                hand: p.hand,
                single: p.single,
                gray: p.gray,
              });
            }
          }
        }
      }

      const allVoices = active.map((a) => a.voice);
      const formatter = new Formatter();
      const voiceGroup = new Map<string, Voice[]>();
      for (const av of active) {
        const arr = voiceGroup.get(av.descId) ?? [];
        arr.push(av.voice);
        voiceGroup.set(av.descId, arr);
      }
      for (const vs of voiceGroup.values()) formatter.joinVoices(vs);
      if (allVoices.length) {
        const topStave = staveList[0];
        const availWidth = Math.max(30, topStave.getNoteEndX() - startX - 12);
        formatter.format(allVoices, availWidth);
      }
      for (const av of active) {
        av.voice.draw(ctx, av.stave);
        for (const beam of av.beams) beam.setContext(ctx).draw();
        for (const tup of av.tuplets) tup.setContext(ctx).draw();
      }

      // Ghi nhận vị trí đầu nốt, mốc phách.
      const sysOf = sys;
      for (const av of active) {
        const list = av.part === 'student' ? layout.notes : duetLayout!.notes;
        for (const p of av.pending) {
          const { x: nx, width: hw } = noteXCenter(p.note);
          const pitches = p.item.pitches.map((s, k) => pitchOf(s, p.item.midis[k] ?? p.item.midi));
          const heads: HeadGeom[] = pitches.map((pp) => ({ x: nx, y: pitchY(p.staff, pp), headWidth: hw }));
          const stem = p.note.hasStem() ? p.note.getStem() : undefined;
          const geom: NoteGeom = {
            id: p.id,
            measure: m.number,
            staff: p.staff,
            x: nx,
            y: heads[0].y,
            headWidth: hw,
            heads,
            stemUp: p.note.hasStem() ? p.note.getStemDirection() === Stem.UP : true,
            ...(stem?.isVisible() ? { stemTip: { x: p.note.getStemX(), y: stem.getExtents().topY } } : {}),
            ...(p.note.hasBeam() ? { beamed: true } : {}),
            el: p.note.getSVGElement(),
          };
          list.set(p.id, geom);
        }
        const anchorMap = av.part === 'student' ? anchorStudent : anchorDuet;
        for (const a of av.anchors) {
          const ax = tickableX(a.tickable);
          anchorMap.set(a.beat, [...(anchorMap.get(a.beat) ?? []), ax]);
        }
      }
      const buildAnchors = (map: Map<number, number[]>): { beat: number; x: number }[] => {
        const anchors = [...map.entries()]
          .map(([beat, xs]) => ({ beat, x: xs.reduce((a, b) => a + b, 0) / xs.length }))
          .sort((a, b) => a.beat - b.beat);
        if (!anchors.length || anchors[0].beat > 1e-6) anchors.unshift({ beat: 0, x: startX });
        anchors.push({ beat: m.beats, x: xEnd - 4 });
        return anchors;
      };
      const studentStaves = descs.filter((d) => d.part === 'student').map((d) => baseStaff.get(d.id)!).filter(Boolean);
      if (studentStaves.length) {
        layout.measures.set(m.number, {
          number: m.number,
          system: sysOf,
          x0: x,
          x1: xEnd,
          staves: studentStaves,
          anchors: buildAnchors(anchorStudent),
          beats: m.beats,
          noteStartX: startX,
        });
      }
      if (duetLayout) {
        const teacherStaves = descs.filter((d) => d.part === 'teacher').map((d) => baseStaff.get(d.id)!).filter(Boolean);
        if (teacherStaves.length) {
          duetLayout.measures.set(m.number, {
            number: m.number,
            system: sysOf,
            x0: x,
            x1: xEnd,
            staves: teacherStaves,
            anchors: buildAnchors(anchorDuet),
            beats: m.beats,
            noteStartX: startX,
          });
        }
      }
    });
  });

  // Số ngón. Ghi lại mép ngoài của các số ngón mỗi nốt để dấu luyến vòng ra ngoài (như sách).
  /** `${phần}|${id nốt}` → mép trên của số ngón phía trên, mép dưới của số ngón phía dưới. */
  const fingerExtent = new Map<string, { above?: number; below?: number }>();
  if (opts.showFingering) {
    for (const rec of fingerRecords) {
      const { id, note, item, staff, part, hand, single: recSingle, gray } = rec;
      const { x } = noteXCenter(note);
      const pitches = item.pitches.map((s, k) => pitchOf(s, item.midis[k] ?? item.midi));
      const headY = pitches.map((p) => pitchY(staff, p));
      const addSide = (fingers: (number | undefined)[], side: 'above' | 'below') => {
        const entries: { finger: number; y: number }[] = [];
        fingers.forEach((f, k) => {
          if (f && headY[k] !== undefined) entries.push({ finger: f, y: headY[k] });
        });
        if (!entries.length) return;
        entries.sort((a, b) => a.y - b.y);
        const minY = entries[0].y;
        const maxY = entries[entries.length - 1].y;
        const belowOffset = part === 'student' ? (duetLesson && recSingle ? 20 : 18) : 22;
        // Đuôi nốt (cả vạch nối chùm) quay về phía số ngón thì số ngón đứng ngoài đầu mút đuôi, như sách.
        const stem = note.hasStem() ? note.getStem() : undefined;
        const tip = stem?.isVisible() ? stem.getExtents().topY : undefined;
        const stemUp = note.hasStem() && note.getStemDirection() === Stem.UP;
        const baseY =
          side === 'above'
            ? Math.min(staff.top - 10, minY - 10, tip !== undefined && stemUp ? tip - 4 : Infinity)
            : Math.max(staff.bottom + belowOffset, maxY + 16, tip !== undefined && !stemUp ? tip + 4 + FINGER_TEXT_H : -Infinity);
        entries.forEach((e, i) => {
          const y = side === 'above' ? baseY - (entries.length - 1 - i) * 11 : baseY + i * 11;
          const t = addText(fingerLayer, String(e.finger), x, y, 'middle', 'finger');
          if (gray) t.classList.add('gray');
        });
        const ext = fingerExtent.get(`${part}|${id}`) ?? {};
        // Chữ số cao chừng 8 đơn vị, đứng trên đường chân chữ.
        if (side === 'above') ext.above = baseY - (entries.length - 1) * 11 - FINGER_TEXT_H;
        else ext.below = baseY + (entries.length - 1) * 11 + 1;
        fingerExtent.set(`${part}|${id}`, ext);
      };
      if (recSingle) {
        addSide(item.fingers, 'above');
        addSide(item.fingersLh, 'below');
      } else {
        addSide(item.fingers, hand === 'rh' ? 'above' : 'below');
      }
    }
  }

  // ---------- Lớp ký hiệu (dấu nối, luyến, hairpin, volta, ...) ----------
  const sysBounds = (system: number) => {
    const s = layout.systems[system];
    return s && s.x0 !== undefined && s.x1 !== undefined ? { x0: s.x0, x1: s.x1 } : undefined;
  };
  const drawSlurOrTie = (
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    dir: 'above' | 'below',
    cls: 'slur' | 'tie',
    sameSystem: boolean,
    leftGeom?: MeasureGeom,
    rightGeom?: MeasureGeom,
  ) => {
    if (sameSystem) {
      if (x2 > x1) addPath(signLayer, curvePath(x1, y1, x2, y2, dir, cls === 'tie' ? 6 : Math.min(18, 7 + (x2 - x1) * 0.06)), cls);
      return;
    }
    if (leftGeom) {
      const ex = leftGeom.x1 - 3;
      if (ex > x1) addPath(signLayer, curvePath(x1, y1, ex, y1, dir, 6), cls);
    }
    if (rightGeom) {
      const sx = rightGeom.x0 + 3;
      if (x2 > sx) addPath(signLayer, curvePath(sx, y2, x2, y2, dir, 6), cls);
    }
  };

  type SlurNote = { geom: NoteGeom; mGeom: MeasureGeom };

  /**
   * Phía vẽ dấu luyến (như sách): khuông có hai bè thì bè trên vẽ trên, bè dưới vẽ dưới; một bè thì đuôi nốt đều
   * quay lên → vẽ dưới, đều quay xuống hoặc lẫn lộn → vẽ trên; không có đuôi thì theo vị trí đầu nốt trên khuông.
   */
  const slurSide = (notes: readonly SlurNote[], voiceId: VoiceId, voicesAt: (g: NoteGeom) => Set<string>): 'above' | 'below' => {
    const partners = new Set(notes.flatMap((n) => [...voicesAt(n.geom)].filter((v) => v !== voiceId)));
    if (partners.size) return voiceId === 'rh' || (voiceId === 'lh' && !partners.has('rh')) ? 'above' : 'below';
    const stems = notes.filter((n) => n.geom.stemTip).map((n) => !!n.geom.stemUp);
    if (stems.length) return stems.every(Boolean) ? 'below' : 'above';
    const mid = (n: SlurNote) => (n.geom.staff.top + n.geom.staff.bottom) / 2;
    return notes.every((n) => n.geom.y > mid(n)) ? 'below' : 'above';
  };

  /** Dấu luyến qua các nốt `notes` (nốt đầu tới nốt cuối, cùng một bè); qua hai hàng thì vẽ hai nửa. */
  const drawSlur = (notes: readonly SlurNote[], dir: 'above' | 'below', part: Part) => {
    const finger = (g: NoteGeom) => fingerExtent.get(`${part}|${g.id}`)?.[dir];
    const a = notes[0];
    const b = notes[notes.length - 1];
    const p1 = slurAnchor(a.geom, dir, 'start', finger(a.geom));
    const p2 = slurAnchor(b.geom, dir, 'end', finger(b.geom));
    const between = (system: number) =>
      notes.slice(1, -1).flatMap((n) => (n.mGeom.system === system ? [slurExtent(n.geom, dir, finger(n.geom))] : []));
    if (a.mGeom.system === b.mGeom.system) {
      if (p2.x > p1.x) addPath(signLayer, cubicPath(slurCurve(p1, p2, dir, between(a.mGeom.system))), 'slur');
      return;
    }
    // Qua hai hàng: mỗi hàng là một nửa vòm mở ra mép hàng (như sách), lấy từ vòm đối xứng qua mép hàng.
    const ex = a.mGeom.x1 - 2;
    if (ex > p1.x) {
      const full = slurCurve(p1, { x: 2 * ex - p1.x, y: p1.y }, dir, between(a.mGeom.system));
      addPath(signLayer, cubicPath(halfCurve(full, 'first')), 'slur');
    }
    const sx = (b.mGeom.noteStartX ?? b.mGeom.x0) - 2;
    if (p2.x > sx) {
      const full = slurCurve({ x: 2 * sx - p2.x, y: p2.y }, p2, dir, between(b.mGeom.system));
      addPath(signLayer, cubicPath(halfCurve(full, 'second')), 'slur');
    }
  };

  const drawVoiceSigns = (notesMap: Map<string, NoteGeom>, measuresMap: Map<number, MeasureGeom>, part: Part) => {
    // Các bè có nốt trên mỗi khuông của mỗi ô (khuông có hai bè thì dấu luyến theo bè, không theo đuôi nốt).
    const voices = new Map<StaffGeom, Map<number, Set<string>>>();
    for (const g of notesMap.values()) {
      const byMeasure = voices.get(g.staff) ?? new Map<number, Set<string>>();
      const set = byMeasure.get(g.measure) ?? new Set<string>();
      set.add(g.id.split('-')[1]);
      byMeasure.set(g.measure, set);
      voices.set(g.staff, byMeasure);
    }
    const voicesAt = (g: NoteGeom) => voices.get(g.staff)?.get(g.measure) ?? new Set<string>();
    for (const voiceId of ['rh', 'rh2', 'lh', 'lh2'] as const) {
      const seq: { measure: ParsedMeasure; item: NoteItem; geom: NoteGeom; mGeom: MeasureGeom }[] = [];
      for (const m of written) {
        const items = voiceId === 'rh' ? m.rh : voiceId === 'rh2' ? m.rh2 : voiceId === 'lh' ? m.lh : m.lh2;
        const mGeom = measuresMap.get(m.number);
        if (!mGeom) continue;
        items.forEach((it, i) => {
          if (it.kind !== 'note' || it.grace) return;
          const geom = notesMap.get(noteId(m.number, voiceId, i));
          if (geom) seq.push({ measure: m, item: it, geom, mGeom });
        });
      }
      let slurStart = -1;
      for (let k = 0; k < seq.length; k++) {
        const cur = seq[k];
        // Luyến mở và đóng trên cùng một nốt thì không vẽ.
        if (cur.item.slurStart) slurStart = cur.item.slurEnd ? -1 : k;
        else if (cur.item.slurEnd && slurStart >= 0) {
          const notes = seq.slice(slurStart, k + 1);
          drawSlur(notes, slurSide(notes, voiceId, voicesAt), part);
          slurStart = -1;
        }
        if (cur.item.tieStart.some(Boolean)) {
          const next = seq[k + 1];
          if (!next) continue;
          const aHeads = cur.geom.heads ?? [{ x: cur.geom.x, y: cur.geom.y, headWidth: cur.geom.headWidth }];
          const bHeads = next.geom.heads ?? [{ x: next.geom.x, y: next.geom.y, headWidth: next.geom.headWidth }];
          const tieDir: 'above' | 'below' = cur.geom.stemUp === false ? 'above' : 'below';
          const off = tieDir === 'above' ? -4 : 4;
          cur.item.midis.forEach((midi, hi) => {
            if (!cur.item.tieStart[hi]) return;
            const hj = next.item.midis.indexOf(midi);
            if (hj < 0 || !aHeads[hi] || !bHeads[hj]) return;
            const x1 = aHeads[hi].x + aHeads[hi].headWidth * 0.42;
            const x2 = bHeads[hj].x - bHeads[hj].headWidth * 0.42;
            const y1 = aHeads[hi].y + off;
            const y2 = bHeads[hj].y + off;
            drawSlurOrTie(
              x1,
              y1,
              x2,
              y2,
              tieDir,
              'tie',
              cur.mGeom.system === next.mGeom.system,
              cur.mGeom,
              next.mGeom,
            );
          });
        }
      }
    }
  };

  drawVoiceSigns(layout.notes, layout.measures, 'student');
  if (duetLayout) drawVoiceSigns(duetLayout.notes, duetLayout.measures, 'teacher');

  // Hairpins
  for (const hp of lesson.hairpins ?? []) {
    const fromGeom = layout.measures.get(hp.from[0]);
    const toGeom = layout.measures.get(hp.to[0]);
    if (!fromGeom || !toGeom) continue;
    // Dấu cường độ đứng ngay đầu hairpin (như "p <") thì hairpin bắt đầu sau chữ.
    const dyn = (written.find((m) => m.number === hp.from[0])?.source.marks ?? []).find(
      (mk) => DYNAMICS.test(mk.text) && (mk.staff ?? 'rh') === hp.staff && Math.abs((mk.beat ?? 0) - hp.from[1]) < 1e-6,
    );
    const fromX = beatToX(fromGeom, hp.from[1]) + (dyn ? dynamicWidth(dyn.text) + 4 : 0);
    const toX = beatToX(toGeom, hp.to[1]);
    const segs = splitSystemSpan(fromGeom.system, fromX, toGeom.system, toX, sysBounds);
    for (const seg of segs) {
      const sysMeasures = layout.systems[seg.system]?.measures ?? [];
      const anyGeom = layout.measures.get(sysMeasures[0]) ?? fromGeom;
      const staff = clefOfStaff(anyGeom, hp.staff, single);
      if (!staff) continue;
      const y = staff.bottom + hairpinOffset(hp.staff, single);
      const h = 4;
      if (hp.type === 'cresc') {
        addPath(signLayer, `M ${seg.x1} ${y} L ${seg.x2} ${y - h} M ${seg.x1} ${y} L ${seg.x2} ${y + h}`, 'hairpin');
      } else {
        addPath(signLayer, `M ${seg.x1} ${y - h} L ${seg.x2} ${y} M ${seg.x1} ${y + h} L ${seg.x2} ${y}`, 'hairpin');
      }
    }
  }

  // Volta
  for (const v of lesson.volta ?? []) {
    const label = voltaLabel(v.passes);
    const bySys = new Map<number, MeasureGeom[]>();
    for (const num of [...v.measures].sort((a, b) => a - b)) {
      const g = layout.measures.get(num);
      if (!g) continue;
      const arr = bySys.get(g.system) ?? [];
      arr.push(g);
      bySys.set(g.system, arr);
    }
    for (const gs of bySys.values()) {
      gs.sort((a, b) => a.x0 - b.x0);
      const xa = gs[0].x0 + 2;
      const xb = gs[gs.length - 1].x1 - 2;
      if (xb <= xa) continue;
      const top = gs[0].staves[0].top;
      const y = top - 62;
      addPath(signLayer, `M ${xa} ${y + 8} L ${xa} ${y} L ${xb} ${y} L ${xb} ${y + 8}`, 'volta-line');
      addText(textLayer, label, xa + 4, y - 3, 'start', 'volta-label');
    }
  }

  // Segno / Coda
  if (lesson.segno !== undefined) {
    const g = layout.measures.get(lesson.segno);
    if (g) addText(textLayer, '\u{1D10B}', g.x0 + 4, g.staves[0].top - 26, 'start', 'segno-symbol');
  }
  if (lesson.coda !== undefined) {
    const g = layout.measures.get(lesson.coda);
    if (g) addText(textLayer, '\u{1D10C}', g.x0 + 4, g.staves[0].top - 26, 'start', 'coda-symbol');
  }

  // Nhãn Thầy/Trò
  if (duetLesson) {
    const studentLabel = duetLesson.studentLabel ?? 'Trò';
    const teacherLabel = duetLesson.label ?? 'Thầy';
    for (const sys of layout.systems) {
      const firstGeom = layout.measures.get(sys.measures[0]);
      const topLine = sys.top + TOP_PAD;
      if (firstGeom) addText(textLayer, studentLabel, PAGE_MARGIN_X + 2, topLine - 10, 'start', 'part-label');
      const teacherTopLine = topLinesFor(sys.top)[descs.findIndex((d) => d.part === 'teacher')];
      if (teacherTopLine !== undefined)
        addText(textLayer, teacherLabel, PAGE_MARGIN_X + 2, teacherTopLine - 10, 'start', 'part-label');
    }
  }

  // Chữ trong ô, dấu cường độ/chữ, kết bài, số lần lặp.
  for (const m of written) {
    const geom = layout.measures.get(m.number);
    if (!geom) continue;
    const topStaff = geom.staves[0];
    const mt = m.source.text;
    if (mt?.rh) {
      addText(textLayer, mt.rh, geom.noteStartX ?? geom.x0 + 4, topStaff.top - 76, 'start', 'measure-text');
    }
    if (mt?.lh) {
      const lhStaff = grand ? geom.staves.find((s) => s.hand === 'lh') ?? topStaff : topStaff;
      addText(textLayer, mt.lh, geom.noteStartX ?? geom.x0 + 4, lhStaff.bottom + 74, 'start', 'measure-text');
    }
    for (const mk of m.source.marks ?? []) {
      const hand: HandId = mk.staff ?? 'rh';
      const staff = clefOfStaff(geom, hand, single) ?? topStaff;
      const isDyn = DYNAMICS.test(mk.text);
      const x = Math.min(Math.max(beatToX(geom, mk.beat ?? 0), geom.x0 + 2), geom.x1 - 16);
      // Như sách: dấu cường độ nằm dưới khuông, ngang hàng hairpin (tay phải: giữa hai khuông); chữ chỉ dẫn tay phải ở trên.
      const y = isDyn ? staff.bottom + hairpinOffset(hand, single) + 5 : hand === 'lh' ? staff.bottom + 20 : staff.top - 44;
      addText(textLayer, mk.text, x, y, 'start', isDyn ? 'dyn' : 'mark-text');
    }
    const labels: string[] = [];
    if (lesson.fine === m.number) labels.push('FIN');
    if (lesson.daCapo === m.number) labels.push('D.C.');
    if (lesson.dalSegno === m.number) labels.push('D.S.');
    if (lesson.toCoda === m.number) labels.push('al Coda');
    const times = lesson.repeatTimes?.[String(m.number)];
    if (times !== undefined) labels.push(`${times} lần`);
    if (labels.length) addText(textLayer, labels.join(' · '), geom.x1 - 4, topStaff.top - 30, 'end', 'mark');
  }

  // VexFlow scale bằng viewBox nên lớp chữ dùng chung tọa độ logic.
  svg.appendChild(signLayer);
  svg.appendChild(fingerLayer);
  svg.appendChild(textLayer);
  return layout;
}

/** x của con trỏ tại phách `beat` (tính trong ô). `endX`: x thay cho mốc hết ô (để con trỏ chạy liền sang ô sau). */
export function beatToX(geom: MeasureGeom, beat: number, endX?: number): number {
  const a = endX === undefined ? geom.anchors : [...geom.anchors.slice(0, -1), { beat: geom.beats, x: endX }];
  if (!a.length) return geom.x0;
  if (beat <= a[0].beat) return a[0].x;
  for (let i = 1; i < a.length; i++) {
    if (beat <= a[i].beat) {
      const f = (beat - a[i - 1].beat) / (a[i].beat - a[i - 1].beat);
      return a[i - 1].x + f * (a[i].x - a[i - 1].x);
    }
  }
  return a[a.length - 1].x;
}
