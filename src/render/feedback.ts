// Lớp phản hồi vẽ đè lên sheet: màu đầu nốt (xanh đúng, đỏ sai nốt, cam bỏ lỡ), mũi tên sớm/muộn,
// vạch "ngắn"/"dài" và con trỏ. Nốt bấm nhầm chỉ sáng thoáng qua ở cao độ đã bấm rồi tắt, không để lại vết.
// Tất cả nằm trong một nhóm SVG riêng, chia theo ô để xóa khi chơi lại ô đó ở lượt sau.

import type { Lesson } from '../data/types.ts';
import type { NoteResult, StrayPress } from '../engine/matcher.ts';
import type { ExpectedNote, HandId, Timeline } from '../engine/timeline.ts';
import { isBlackKey, midiToPitch, solfegeName, type Step } from '../music/notes.ts';
import { beatToX, type MeasureGeom, type NoteGeom, type SheetLayout, type StaffGeom } from './sheet.ts';

const SVG_NS = 'http://www.w3.org/2000/svg';
const HAND_NAME: Record<HandId, string> = { rh: 'tay phải', lh: 'tay trái' };
const HEAD_CLASSES = ['fb-hit', 'fb-wrong', 'fb-missed'] as const;
const STEP_INDEX: Record<Step, number> = { C: 0, D: 1, E: 2, F: 3, G: 4, A: 5, B: 6 };
/** Thời gian hiệu ứng "bấm nhầm" sáng rồi tắt (ms); khớp với animation trong CSS. */
const FLASH_MS = 700;

function diatonic(midi: number): number {
  const p = midiToPitch(midi);
  return p.octave * 7 + STEP_INDEX[p.step];
}

/** Bậc của dòng kẻ dưới cùng: khóa Sol = Mi4, khóa Fa = Sol2. */
const BOTTOM_LINE = { treble: diatonic(64), bass: diatonic(43) };

/** Kết luận hiển thị của một tay: sai nốt hiện ngay khi bấm, không chờ hết cửa sổ. */
type Verdict = 'pending' | 'hit' | 'wrong' | 'missed';

function verdict(r: NoteResult): Verdict {
  if (r.status === 'pending') return r.wrongPressId !== undefined ? 'wrong' : 'pending';
  return r.status;
}

export function describeNote(e: ExpectedNote, r: NoteResult, strays?: readonly StrayPress[]): string {
  const head = `Ô ${e.measure}, ${HAND_NAME[e.hand]}`;
  const need = solfegeName(e.midi);
  switch (verdict(r)) {
    case 'missed':
      return `${head}: bỏ lỡ ${need}`;
    case 'wrong': {
      const s = strays?.find((x) => x.id === r.wrongPressId);
      return `${head}: cần ${need}, bạn bấm ${s ? solfegeName(s.midi) : '?'} (sai nốt)`;
    }
    case 'pending':
      return `${head}: ${need}`;
    case 'hit': {
      const parts = [`đúng ${need}`];
      if (r.timing === 'early') parts.push(`sớm ${Math.round(-(r.deltaMs ?? 0))} ms`);
      if (r.timing === 'late') parts.push(`muộn ${Math.round(r.deltaMs ?? 0)} ms`);
      if (r.release === 'short') parts.push('nhả sớm (ngắn)');
      if (r.release === 'long') parts.push('giữ quá lâu (dài)');
      return `${head}: ${parts.join(', ')}`;
    }
  }
}

export function describeStray(s: StrayPress, measure: number, paired?: ExpectedNote): string {
  const head = `Ô ${measure}, ${HAND_NAME[s.hand]}`;
  if (s.kind === 'wrong' && paired) return `${head}: cần ${solfegeName(paired.midi)}, bạn bấm ${solfegeName(s.midi)} (sai nốt)`;
  return `${head}: bấm thừa ${solfegeName(s.midi)} (nốt thừa)`;
}

type HandState = { e: ExpectedNote; r: NoteResult };

export class SheetFeedback {
  private readonly layer: SVGGElement;
  private readonly measureGroups = new Map<number, SVGGElement>();
  private readonly noteGroups = new Map<string, SVGGElement>();
  private readonly noteState = new Map<string, Partial<Record<HandId, HandState>>>();
  private readonly cursor: SVGLineElement;
  private readonly single: boolean;
  /** Tay được chấm (khuông đơn: đầu nốt xanh khi mọi tay được chấm đều đúng). */
  private readonly hands: ReadonlySet<HandId>;
  private readonly lhShift: number;
  private readonly flashed = new Set<number>();

  constructor(
    private readonly layout: SheetLayout,
    lesson: Lesson,
    private readonly timeline: Timeline,
    opts: { hands: ReadonlySet<HandId>; singleStaffLhOctaves: 1 | 2 },
  ) {
    this.single = lesson.staves === 'single';
    this.hands = opts.hands;
    this.lhShift = 12 * opts.singleStaffLhOctaves;
    this.layer = el('g', { class: 'feedback' });
    this.cursor = el('line', { class: 'cursor', visibility: 'hidden' });
    layout.svg.appendChild(this.layer);
    layout.svg.appendChild(this.cursor);
  }

  dispose(): void {
    this.layer.remove();
    this.cursor.remove();
  }

  clearAll(): void {
    for (const m of [...this.measureGroups.keys()]) this.clearMeasure(m);
  }

  /** Xóa mọi đánh dấu của một ô (khi bắt đầu lượt mới của ô đó). */
  clearMeasure(measure: number): void {
    this.measureGroups.get(measure)?.remove();
    this.measureGroups.delete(measure);
    for (const [id, note] of this.layout.notes) {
      if (note.measure !== measure) continue;
      note.el?.classList.remove(...HEAD_CLASSES);
      this.noteGroups.delete(id);
      this.noteState.delete(id);
    }
  }

  showNote(e: ExpectedNote, r: NoteResult, strays?: readonly StrayPress[]): void {
    const note = this.layout.notes.get(e.noteId);
    if (!note) return;
    const state = this.noteState.get(e.noteId) ?? {};
    state[e.hand] = { e, r };
    this.noteState.set(e.noteId, state);
    this.redrawNote(note, state, strays);
  }

  /**
   * Bấm nhầm phím: đầu nốt xanh dương nhạt sáng lên đúng cao độ đã bấm, tại vị trí con trỏ, rồi mờ dần
   * và tự xóa. Không để lại vết. Mỗi nốt bấm chỉ hiện một lần.
   */
  flashPress(s: StrayPress, beat: number): void {
    if (this.flashed.has(s.id)) return;
    this.flashed.add(s.id);
    const pos = this.locate(beat);
    if (!pos) return;
    const { geom, x } = pos;
    const staff = geom.staves.find((st) => st.hand === s.hand) ?? geom.staves[0];
    // Khuông đơn: nốt tay trái hiện ở cao độ đã cộng lại quãng tám (đúng chỗ của nốt viết).
    const shown = this.single && s.hand === 'lh' ? s.midi + this.lhShift : s.midi;
    const y = this.yFor(staff, shown);
    const g = el('g', { class: 'press-flash' });
    for (const ly of this.ledgerYs(staff, shown)) {
      g.appendChild(el('line', { x1: x - 9, x2: x + 9, y1: ly, y2: ly, class: 'flash-ledger' }));
    }
    g.appendChild(el('circle', { cx: x, cy: y, r: 11, class: 'flash-glow' }));
    g.appendChild(el('ellipse', { cx: x, cy: y, rx: 6.2, ry: 4.4, transform: `rotate(-20 ${x} ${y})`, class: 'flash-head' }));
    if (isBlackKey(s.midi)) g.appendChild(text(x - 10, y + 3.5, '♯', 'flash-acc', 'end'));
    this.layer.appendChild(g);
    setTimeout(() => g.remove(), FLASH_MS);
  }

  /** Đặt con trỏ tại phách `beat` (tính từ đầu bài). Trả về dòng nhạc đang chứa con trỏ. */
  setCursor(beat: number): number | null {
    const pos = this.locate(beat);
    if (!pos) return null;
    const sys = this.layout.systems[pos.geom.system];
    this.cursor.setAttribute('x1', String(pos.x));
    this.cursor.setAttribute('x2', String(pos.x));
    this.cursor.setAttribute('y1', String(sys.top + 18));
    this.cursor.setAttribute('y2', String(sys.bottom - 14));
    this.cursor.setAttribute('visibility', 'visible');
    return pos.geom.system;
  }

  hideCursor(): void {
    this.cursor.setAttribute('visibility', 'hidden');
  }

  /** Vị trí (ô, x) của phách tuyệt đối theo thứ tự chơi. */
  private locate(beat: number): { geom: MeasureGeom; x: number } | null {
    const played = this.timeline.played;
    if (!played.length) return null;
    let p = played[0];
    for (const cand of played) {
      if (cand.startBeat <= beat) p = cand;
      else break;
    }
    const geom = this.layout.measures.get(p.measure);
    if (!geom) return null;
    const inMeasure = Math.min(Math.max(beat - p.startBeat, 0), p.beats);
    return { geom, x: beatToX(geom, inMeasure) };
  }

  private measureGroup(measure: number): SVGGElement {
    let g = this.measureGroups.get(measure);
    if (!g) {
      g = el('g', { 'data-measure': measure });
      this.layer.appendChild(g);
      this.measureGroups.set(measure, g);
    }
    return g;
  }

  private redrawNote(note: NoteGeom, state: Partial<Record<HandId, HandState>>, strays?: readonly StrayPress[]): void {
    this.noteGroups.get(note.id)?.remove();
    const g = el('g', { class: 'note-fb' });
    this.noteGroups.set(note.id, g);
    this.measureGroup(note.measure).appendChild(g);

    const entries = (['rh', 'lh'] as const)
      .filter((h) => state[h] && this.hands.has(h))
      .map((h) => ({ ...state[h]!, v: verdict(state[h]!.r) }));
    const tips = entries.map(({ e, r }) => describeNote(e, r, strays));
    if (tips.length) g.appendChild(title(tips.join('\n')));
    // Vùng rê chuột trùm lên đầu nốt có lỗi để hiện chú thích.
    if (entries.some(({ r, v }) => v !== 'pending' && !isPerfect(r))) {
      g.appendChild(el('circle', { cx: note.x, cy: note.y, r: 9, class: 'hit-area' }));
    }

    // Màu đầu nốt: đỏ nếu có tay bấm sai nốt; xanh khi mọi tay được chấm đều đúng; cam khi mọi tay đều lỡ.
    const complete = entries.length === this.hands.size || !this.single;
    let head: (typeof HEAD_CLASSES)[number] | null = null;
    if (entries.some(({ v }) => v === 'wrong')) head = 'fb-wrong';
    else if (complete && entries.length > 0 && entries.every(({ v }) => v === 'hit')) head = 'fb-hit';
    else if (complete && entries.length > 0 && entries.every(({ v }) => v === 'missed')) head = 'fb-missed';
    note.el?.classList.remove(...HEAD_CLASSES);
    if (head) note.el?.classList.add(head);

    for (const { e, r, v } of entries) {
      const dy = this.single ? (e.hand === 'rh' ? -9 : 9) : 0;
      // Khuông đơn, hai tay khác nhau: chấm nhỏ phía tay đó (trên = phải, dưới = trái).
      if (this.single && this.hands.size > 1 && head !== 'fb-hit' && head !== 'fb-missed' && v !== 'pending') {
        g.appendChild(el('circle', { cx: note.x, cy: note.y + dy, r: 2.6, class: `side-${v}` }));
      }
      if (v === 'hit') this.drawDetails(g, note, r, dy, e.hand);
    }
  }

  private yFor(staff: StaffGeom, midi: number): number {
    const step = (staff.bottom - staff.top) / 8;
    return staff.bottom - (diatonic(midi) - BOTTOM_LINE[staff.clef]) * step;
  }

  private ledgerYs(staff: StaffGeom, midi: number): number[] {
    const d = diatonic(midi);
    const ref = BOTTOM_LINE[staff.clef];
    const step = (staff.bottom - staff.top) / 8;
    const ys: number[] = [];
    for (let l = ref - 2; l >= d; l -= 2) ys.push(staff.bottom - (l - ref) * step);
    for (let l = ref + 10; l <= d; l += 2) ys.push(staff.bottom - (l - ref) * step);
    return ys;
  }

  /** Mũi tên sớm/muộn và vạch "ngắn"/"dài". */
  private drawDetails(g: SVGGElement, note: NoteGeom, r: NoteResult, dy: number, hand: HandId): void {
    const off = note.headWidth * 0.5 + 6;
    if (r.timing === 'early') g.appendChild(text(note.x - off, note.y + dy + 3.5, '◂', 'timing', 'end'));
    if (r.timing === 'late') g.appendChild(text(note.x + off, note.y + dy + 3.5, '▸', 'timing', 'start'));
    if (r.release === 'short' || r.release === 'long') {
      const by = note.y + dy + (hand === 'rh' && this.single ? -9 : 9);
      g.appendChild(el('rect', { x: note.x - 7, y: by - 1.2, width: 14, height: 2.4, rx: 1, class: 'dur-bar' }));
      g.appendChild(text(note.x + 9, by + 3, r.release === 'short' ? 'ngắn' : 'dài', 'dur-text', 'start'));
    }
  }
}

export function isPerfect(r: NoteResult): boolean {
  return r.status === 'hit' && r.timing === 'on-time' && (r.release === undefined || r.release === 'ok');
}

function el<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  return node;
}

function text(x: number, y: number, s: string, cls: string, anchor: 'start' | 'middle' | 'end' = 'middle'): SVGTextElement {
  const t = el('text', { x, y, class: cls, 'text-anchor': anchor });
  t.textContent = s;
  return t;
}

function title(s: string): SVGTitleElement {
  const t = el('title', {});
  t.textContent = s;
  return t;
}
