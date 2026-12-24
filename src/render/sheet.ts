// Vẽ sheet nhạc bằng VexFlow 5 (SVG) từ dữ liệu nốt và trả về bản đồ tọa độ cho con trỏ và dấu phản hồi.

import {
  Accidental,
  BarlineType,
  Curve,
  Dot,
  Formatter,
  Renderer,
  Stave,
  StaveConnector,
  StaveNote,
  Voice,
  VoiceMode,
  type StaveConnectorType,
} from 'vexflow/bravura';
import type { Lesson } from '../data/types.ts';
import type { Item, NoteItem, ParsedMeasure } from '../engine/notation.ts';
import { noteId, type HandId, type Timeline } from '../engine/timeline.ts';
import { midiToPitch, type Step } from '../music/notes.ts';

const SVG_NS = 'http://www.w3.org/2000/svg';

/** Khoảng cách dòng kẻ VexFlow mặc định (đơn vị logic). */
const SPACE = 10;
const TOP_PAD = 52; // chỗ cho số ngón tay phải, dấu luyến, FIN/D.C.
const BOTTOM_PAD = 48; // chỗ cho số ngón tay trái
const STAFF_GAP = 24; // từ dòng dưới khuông Sol tới dòng trên khuông Fa (đủ cho Đô4 tay phải có dòng kẻ phụ)
/** Cỡ sheet (%) người dùng tự chỉnh: nhỏ hơn thì cả sheet thấp lại (nốt, khuông, khoảng cách đều nhỏ đi), ô nhịp giãn ngang. */
export const SHEET_ZOOM = { min: 50, max: 150, step: 5, default: 100 } as const;
const SYSTEM_GAP = 14;
const LEFT = 30;
const RIGHT = 8;

export type StaffGeom = {
  hand: HandId; // khuông Sol = 'rh', khuông Fa = 'lh'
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
};

export type NoteGeom = {
  id: string;
  measure: number;
  staff: StaffGeom;
  /** Tâm đầu nốt. */
  x: number;
  y: number;
  headWidth: number;
  /** Nhóm SVG của nốt do VexFlow tạo. */
  el: SVGElement | undefined;
};

export type SystemGeom = { index: number; top: number; bottom: number; measures: number[] };

export type SheetLayout = {
  scale: number;
  width: number;
  height: number;
  systems: SystemGeom[];
  measures: Map<number, MeasureGeom>;
  notes: Map<string, NoteGeom>;
  svg: SVGSVGElement;
};

export type SheetOptions = {
  /** Bề ngang thật (px) của khung chứa. */
  width: number;
  showFingering: boolean;
  /** Tay không chơi (tô xám). */
  grayHand?: HandId | null;
  /** Cỡ sheet (%), xem SHEET_ZOOM. */
  zoom?: number;
};

const KEY_SHARPS: Record<Lesson['key'], Partial<Record<Step, number>>> = { C: {}, G: { F: 1 } };

function vfKey(midi: number): string {
  const p = midiToPitch(midi);
  return `${p.step.toLowerCase()}/${p.octave}`;
}

function vfDuration(it: Item): { duration: string; dots: number } {
  switch (it.duration) {
    case 'w':
    case 'm':
      return { duration: 'w', dots: 0 };
    case 'h.':
      return { duration: 'h', dots: 1 };
    case 'h':
      return { duration: 'h', dots: 0 };
    case 'q':
      return { duration: 'q', dots: 0 };
  }
}

function measureWeight(m: ParsedMeasure): number {
  const w = (items: Item[]) => items.reduce((s, it) => s + 0.8 + 0.3 * it.beats, 0);
  return 0.8 + Math.max(w(m.rh), w(m.lh));
}

/** Vạch nhịp cuối ô và kiểu nối giữa hai khuông. */
function endBar(lesson: Lesson, num: number, last: number): BarlineType {
  if (lesson.repeatEnd?.includes(num)) return BarlineType.REPEAT_END;
  if (lesson.fine === num) return BarlineType.END;
  if (lesson.daCapo === num) return BarlineType.DOUBLE;
  if (num === last) return BarlineType.END;
  return BarlineType.SINGLE;
}

export function renderSheet(container: HTMLElement, lesson: Lesson, timeline: Timeline, opts: SheetOptions): SheetLayout {
  container.innerHTML = '';
  const zoom = Math.min(SHEET_ZOOM.max, Math.max(SHEET_ZOOM.min, opts.zoom ?? SHEET_ZOOM.default)) / 100;
  const scale = Math.min(1.6, Math.max(1, opts.width / 1000)) * zoom;
  const width = opts.width / scale;
  const grand = lesson.staves === 'grand';
  const systemHeight = grand ? TOP_PAD + 4 * SPACE + STAFF_GAP + 4 * SPACE + BOTTOM_PAD : TOP_PAD + 4 * SPACE + BOTTOM_PAD;

  // Chia ô theo dòng nhạc; ô lấy đà nằm đầu dòng đầu tiên.
  const systemsMeasures: ParsedMeasure[][] = [];
  let cursor = 0;
  const written = timeline.measures;
  lesson.systemBreaks.forEach((count, i) => {
    const extra = i === 0 && lesson.pickupBeats ? 1 : 0;
    systemsMeasures.push(written.slice(cursor, cursor + count + extra));
    cursor += count + extra;
  });
  const lastNumber = written[written.length - 1].number;

  const height = systemsMeasures.length * (systemHeight + SYSTEM_GAP);
  const renderer = new Renderer(container as HTMLDivElement, Renderer.Backends.SVG);
  renderer.resize(width * scale, height * scale);
  const ctx = renderer.getContext();
  ctx.scale(scale, scale);
  const svg = container.querySelector('svg') as SVGSVGElement;

  const layout: SheetLayout = { scale, width, height, systems: [], measures: new Map(), notes: new Map(), svg };
  const fingerLayer = document.createElementNS(SVG_NS, 'g');
  fingerLayer.setAttribute('class', 'fingering');
  const textLayer = document.createElementNS(SVG_NS, 'g');
  textLayer.setAttribute('class', 'sheet-text');

  const staveNotes = new Map<string, StaveNote>();
  type Pending = { id: string; note: StaveNote; item: NoteItem; staff: StaffGeom; hand: HandId };
  const fingerItems: Pending[] = [];

  systemsMeasures.forEach((measures, sys) => {
    const sysTop = sys * (systemHeight + SYSTEM_GAP);
    const trebleTopLine = sysTop + TOP_PAD;
    const trebleY = trebleTopLine - 4 * SPACE; // y của Stave tính cả khoảng trống phía trên
    const bassY = trebleY + 4 * SPACE + STAFF_GAP;

    // Đo bề rộng phần đầu dòng (khóa, hóa biểu, số chỉ nhịp).
    const beginWidth = (idx: number) => {
      if (idx > 0) return 0;
      const probe = new Stave(0, 0, 400).addClef('treble').addKeySignature(lesson.key);
      if (sys === 0) probe.addTimeSignature(lesson.timeSymbol ?? lesson.time);
      return probe.getNoteStartX() - probe.getX();
    };
    const x0 = LEFT;
    const avail = width - x0 - RIGHT;
    const begins = measures.map((_, i) => beginWidth(i));
    const weights = measures.map(measureWeight);
    const free = avail - begins.reduce((a, b) => a + b, 0);
    const totalWeight = weights.reduce((a, b) => a + b, 0);

    let x = x0;
    const sysGeom: SystemGeom = {
      index: sys,
      top: sysTop,
      bottom: sysTop + systemHeight,
      measures: measures.map((m) => m.number),
    };
    layout.systems.push(sysGeom);

    measures.forEach((m, idx) => {
      const w = begins[idx] + (free * weights[idx]) / totalWeight;
      const first = idx === 0;
      const makeStave = (y: number, clef: 'treble' | 'bass') => {
        const st = new Stave(x, y, w);
        if (first) {
          st.addClef(clef).addKeySignature(lesson.key);
          if (sys === 0) st.addTimeSignature(lesson.timeSymbol ?? lesson.time);
        }
        st.setBegBarType(
          lesson.repeatStart?.includes(m.number) ? BarlineType.REPEAT_BEGIN : first && grand ? BarlineType.SINGLE : BarlineType.NONE,
        );
        st.setEndBarType(endBar(lesson, m.number, lastNumber));
        return st.setContext(ctx);
      };
      const rhStave = makeStave(trebleY, 'treble');
      const lhStave = grand ? makeStave(bassY, 'bass') : null;
      if (lhStave) {
        const startX = Math.max(rhStave.getNoteStartX(), lhStave.getNoteStartX());
        rhStave.setNoteStartX(startX);
        lhStave.setNoteStartX(startX);
      }
      rhStave.draw();
      lhStave?.draw();

      const rhGeom: StaffGeom = { hand: 'rh', clef: 'treble', top: rhStave.getYForLine(0), bottom: rhStave.getYForLine(4) };
      const lhGeom: StaffGeom | null = lhStave
        ? { hand: 'lh', clef: 'bass', top: lhStave.getYForLine(0), bottom: lhStave.getYForLine(4) }
        : null;

      // Chỉ nối hai khuông ở đầu dòng (ngoặc và vạch đầu dòng); vạch nhịp nằm riêng trong từng khuông,
      // không kẻ xuyên khoảng giữa khuông Sol và khuông Fa (kẻ xuyên thì thành các ô thừa khi hai khuông sát nhau).
      if (lhStave && first) {
        const conn = (a: Stave, b: Stave, type: StaveConnectorType) => new StaveConnector(a, b).setType(type).setContext(ctx).draw();
        conn(rhStave, lhStave, 'brace');
        conn(rhStave, lhStave, 'singleLeft');
      }

      // Nốt
      const buildVoice = (items: Item[], hand: HandId, clef: 'treble' | 'bass', staff: StaffGeom) => {
        const accState = new Map<string, number>();
        const tickables = items.map((it, i) => {
          const { duration, dots } = vfDuration(it);
          let note: StaveNote;
          if (it.kind === 'rest') {
            // Dấu lặng tròn treo dưới dòng 4; các dấu lặng khác đặt quanh dòng giữa.
            const whole = duration === 'w';
            note = new StaveNote({
              keys: [clef === 'treble' ? (whole ? 'd/5' : 'b/4') : whole ? 'f/3' : 'd/3'],
              duration,
              dots,
              type: 'r',
              clef,
              alignCenter: it.duration === 'm',
            });
          } else {
            note = new StaveNote({ keys: [vfKey(it.midi)], duration, dots, clef, autoStem: true });
            const p = midiToPitch(it.midi);
            const slot = `${p.step}${p.octave}`;
            const current = accState.get(slot) ?? KEY_SHARPS[lesson.key][p.step] ?? 0;
            if (current !== p.alter) {
              note.addModifier(new Accidental(p.alter === 1 ? '#' : 'n'), 0);
              accState.set(slot, p.alter);
            } else if (it.courtesy) {
              note.addModifier(new Accidental(p.alter === 1 ? '#' : 'n').setAsCautionary('parentheses'), 0);
            }
            const id = noteId(m.number, hand, i);
            staveNotes.set(id, note);
            fingerItems.push({ id, note, item: it, staff, hand });
            if (opts.grayHand && grand && opts.grayHand === hand) note.setStyle({ fillStyle: '#b9bccb', strokeStyle: '#b9bccb' });
          }
          if (dots) Dot.buildAndAttach([note], { all: true });
          return note;
        });
        const voice = new Voice({ numBeats: m.beats, beatValue: 4 }).setMode(VoiceMode.SOFT);
        voice.addTickables(tickables);
        return voice;
      };
      const rhVoice = buildVoice(m.rh, 'rh', 'treble', rhGeom);
      const lhVoice = lhStave && lhGeom ? buildVoice(m.lh, 'lh', 'bass', lhGeom) : null;
      const voices = lhVoice ? [rhVoice, lhVoice] : [rhVoice];
      const formatter = new Formatter();
      formatter.joinVoices([rhVoice]);
      if (lhVoice) formatter.joinVoices([lhVoice]);
      formatter.format(voices, rhStave.getNoteEndX() - rhStave.getNoteStartX() - 12);
      rhVoice.draw(ctx, rhStave);
      if (lhVoice && lhStave) lhVoice.draw(ctx, lhStave);

      // Mốc phách → x cho con trỏ
      const anchorMap = new Map<number, number[]>();
      const collect = (items: Item[], voice: Voice) =>
        voice.getTickables().forEach((t, i) => {
          const note = t as StaveNote;
          const cx = (note.getNoteHeadBeginX() + note.getNoteHeadEndX()) / 2;
          const beat = items[i].startBeat;
          anchorMap.set(beat, [...(anchorMap.get(beat) ?? []), cx]);
        });
      collect(m.rh, rhVoice);
      if (lhVoice) collect(m.lh, lhVoice);
      const anchors = [...anchorMap.entries()]
        .map(([beat, xs]) => ({ beat, x: xs.reduce((a, b) => a + b, 0) / xs.length }))
        .sort((a, b) => a.beat - b.beat);
      anchors.push({ beat: m.beats, x: rhStave.getX() + rhStave.getWidth() - 4 });

      layout.measures.set(m.number, {
        number: m.number,
        system: sys,
        x0: rhStave.getX(),
        x1: rhStave.getX() + rhStave.getWidth(),
        staves: lhGeom ? [rhGeom, lhGeom] : [rhGeom],
        anchors,
        beats: m.beats,
      });

      // FIN / D.C.
      const mark = lesson.fine === m.number ? 'FIN' : lesson.daCapo === m.number ? 'D.C.' : null;
      if (mark) addText(textLayer, mark, rhStave.getX() + rhStave.getWidth() - 2, rhGeom.top - 26, 'end', 'mark');
      if (m.number > 0) {
        const mt = lesson.measures[written.indexOf(m)]?.text;
        if (mt?.rh) addText(textLayer, mt.rh, rhStave.getNoteStartX(), rhGeom.top - 30, 'start', 'measure-text');
        if (mt?.lh) addText(textLayer, mt.lh, rhStave.getNoteStartX(), (lhGeom ?? rhGeom).bottom + 40, 'start', 'measure-text');
      }
      x += w;
    });
  });

  // Dấu luyến: nối các nốt từ "(" tới ")" trên cùng khuông; qua dòng thì tách hai nửa.
  for (const hand of ['rh', 'lh'] as const) {
    let start: { note: StaveNote; system: number } | null = null;
    for (const m of written) {
      (hand === 'rh' ? m.rh : m.lh).forEach((it, i) => {
        if (it.kind !== 'note') return;
        const note = staveNotes.get(noteId(m.number, hand, i))!;
        const system = layout.measures.get(m.number)!.system;
        if (it.slurStart) start = { note, system };
        if (it.slurEnd && start) {
          // Luyến vẽ phía trên nốt như trong sách; điểm neo ở đầu nốt hoặc đầu đuôi (đuôi quay lên).
          const curveOpts = { openingDirection: 'down' as const };
          if (start.system === system) {
            new Curve(start.note, note, curveOpts).setContext(ctx).draw();
          } else {
            new Curve(start.note, undefined, curveOpts).setContext(ctx).draw();
            new Curve(undefined, note, curveOpts).setContext(ctx).draw();
          }
          start = null;
        }
      });
    }
  }

  // Ghi nhận vị trí đầu nốt
  for (const [id, note] of staveNotes) {
    const measure = Number(id.slice(1, id.indexOf('-')));
    const hand = id.includes('-lh-') ? 'lh' : 'rh';
    const geom = layout.measures.get(measure)!;
    const staff = geom.staves.find((s) => s.hand === hand) ?? geom.staves[0];
    const bx = note.getNoteHeadBeginX();
    const ex = note.getNoteHeadEndX();
    layout.notes.set(id, {
      id,
      measure,
      staff,
      x: (bx + ex) / 2,
      y: note.getYs()[0],
      headWidth: ex - bx,
      el: note.getSVGElement(),
    });
  }

  // Số ngón: tay phải phía trên khuông Sol, tay trái phía dưới (khuông Fa, hoặc khuông đơn).
  if (opts.showFingering) {
    const rows = new Map<string, number>(); // `${system}-${side}` → y
    const entries: { x: number; text: string; key: string; side: 'above' | 'below'; gray: boolean }[] = [];
    for (const { id, note, item, staff, hand } of fingerItems) {
      const geom = layout.notes.get(id)!;
      const sys = layout.measures.get(geom.measure)!.system;
      const bb = note.getBoundingBox();
      const add = (finger: number | undefined, side: 'above' | 'below', fingerHand: HandId) => {
        if (!finger) return;
        const key = `${sys}-${side}-${staff.hand}`;
        const y =
          side === 'above'
            ? Math.min(staff.top - 10, bb.getY() - 6)
            : Math.max(staff.bottom + 20, bb.getY() + bb.getH() + 15);
        rows.set(key, side === 'above' ? Math.min(rows.get(key) ?? Infinity, y) : Math.max(rows.get(key) ?? -Infinity, y));
        entries.push({ x: geom.x, text: String(finger), key, side, gray: opts.grayHand === fingerHand });
      };
      if (grand) add(item.finger, hand === 'rh' ? 'above' : 'below', hand);
      else {
        add(item.finger, 'above', 'rh');
        add(item.fingerLh, 'below', 'lh');
      }
    }
    for (const e of entries) {
      const t = addText(fingerLayer, e.text, e.x, rows.get(e.key)!, 'middle', 'finger');
      if (e.gray) t.classList.add('gray');
    }
  }

  // VexFlow scale bằng viewBox nên lớp chữ dùng chung tọa độ logic.
  svg.appendChild(fingerLayer);
  svg.appendChild(textLayer);
  return layout;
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

/** x của con trỏ tại phách `beat` (tính trong ô). */
export function beatToX(geom: MeasureGeom, beat: number): number {
  const a = geom.anchors;
  if (beat <= a[0].beat) return a[0].x;
  for (let i = 1; i < a.length; i++) {
    if (beat <= a[i].beat) {
      const f = (beat - a[i - 1].beat) / (a[i].beat - a[i - 1].beat);
      return a[i - 1].x + f * (a[i].x - a[i - 1].x);
    }
  }
  return a[a.length - 1].x;
}
