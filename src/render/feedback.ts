// Lớp phản hồi vẽ đè lên sheet: màu đầu nốt, mũi tên sớm/muộn, vạch "ngắn"/"dài", chấm đỏ nốt sai/thừa,
// và con trỏ. Tất cả nằm trong một nhóm SVG riêng, chia theo ô để xóa khi chơi lại ô đó ở lượt sau.

import type { Lesson } from '../data/types.ts';
import type { NoteResult, StrayPress } from '../engine/matcher.ts';
import type { ExpectedNote, HandId, Timeline } from '../engine/timeline.ts';
import { isBlackKey, midiToPitch, solfegeName, type Step } from '../music/notes.ts';
import { beatToX, type MeasureGeom, type NoteGeom, type SheetLayout, type StaffGeom } from './sheet.ts';

const SVG_NS = 'http://www.w3.org/2000/svg';
const STEP_INDEX: Record<Step, number> = { C: 0, D: 1, E: 2, F: 3, G: 4, A: 5, B: 6 };
const HAND_NAME: Record<HandId, string> = { rh: 'tay phải', lh: 'tay trái' };

function diatonic(midi: number): number {
  const p = midiToPitch(midi);
  return p.octave * 7 + STEP_INDEX[p.step];
}

/** Bậc của dòng kẻ dưới cùng: khóa Sol = Mi4, khóa Fa = Sol2. */
const BOTTOM_LINE = { treble: diatonic(64), bass: diatonic(43) };

export function describeNote(e: ExpectedNote, r: NoteResult, strays?: readonly StrayPress[]): string {
  const head = `Ô ${e.measure}, ${HAND_NAME[e.hand]}`;
  const need = solfegeName(e.midi);
  switch (r.status) {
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
  private readonly strayGroups = new Map<number, SVGGElement>();
  private readonly noteState = new Map<string, Partial<Record<HandId, HandState>>>();
  private readonly cursor: SVGLineElement;
  private readonly single: boolean;
  /** Tay được chấm (khuông đơn: đầu nốt xanh khi mọi tay được chấm đều đúng). */
  private readonly hands: ReadonlySet<HandId>;
  private readonly lhShift: number;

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
      note.el?.classList.remove('fb-hit', 'fb-missed');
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

  /** Chấm đỏ mờ đúng cao độ đã bấm, tại vị trí con trỏ lúc bấm, đúng khuông. */
  showStray(s: StrayPress, beat: number, paired?: ExpectedNote): void {
    const pos = this.locate(beat);
    if (!pos) return;
    const { geom, x } = pos;
    const staff = geom.staves.find((st) => st.hand === s.hand) ?? geom.staves[0];
    // Khuông đơn: nốt tay trái vẽ ở cao độ đã cộng lại quãng tám, kèm chữ "T".
    const shown = this.single && s.hand === 'lh' ? s.midi + this.lhShift : s.midi;
    const y = this.yFor(staff, shown);
    this.strayGroups.get(s.id)?.remove();
    const g = el('g', { class: `stray stray-${s.kind}` });
    this.strayGroups.set(s.id, g);
    const half = 7;
    for (const ly of this.ledgerYs(staff, shown)) g.appendChild(el('line', { x1: x - half - 2, x2: x + half + 2, y1: ly, y2: ly, class: 'stray-ledger' }));
    g.appendChild(el('circle', { cx: x, cy: y, r: 5.2, class: 'stray-dot' }));
    if (isBlackKey(s.midi)) g.appendChild(text(x - 11, y + 3.5, '♯', 'stray-acc'));
    if (this.single && s.hand === 'lh') g.appendChild(text(x + 8, y + 3.5, 'T', 'stray-hand'));
    g.appendChild(title(describeStray(s, geom.number, paired)));
    this.measureGroup(geom.number).appendChild(g);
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

    const entries = (['rh', 'lh'] as const).filter((h) => state[h] && this.hands.has(h)).map((h) => state[h]!);
    const tips = entries.map(({ e, r }) => describeNote(e, r, strays));
    if (tips.length) g.appendChild(title(tips.join('\n')));
    // Vùng rê chuột trùm lên đầu nốt có lỗi để hiện chú thích.
    if (entries.some(({ r }) => r.status !== 'pending' && !isPerfect(r))) {
      g.appendChild(el('circle', { cx: note.x, cy: note.y, r: 9, class: 'hit-area' }));
    }

    note.el?.classList.remove('fb-hit', 'fb-missed');
    if (!this.single) {
      const only = entries[0];
      if (!only) return;
      if (only.r.status === 'hit') note.el?.classList.add('fb-hit');
      if (only.r.status === 'missed') note.el?.classList.add('fb-missed');
      if (only.r.status === 'hit') this.drawDetails(g, note, only.r, 0, only.e.hand);
      return;
    }

    // Khuông đơn: đầu nốt xanh chỉ khi mọi tay được chấm đều đúng; cam khi mọi tay đều lỡ.
    const resolved = entries.filter(({ r }) => r.status !== 'pending');
    const allHit = entries.length === this.hands.size && entries.every(({ r }) => r.status === 'hit');
    const allMissed = resolved.length === this.hands.size && resolved.every(({ r }) => r.status === 'missed');
    if (allHit) note.el?.classList.add('fb-hit');
    else if (allMissed) note.el?.classList.add('fb-missed');
    for (const { e, r } of entries) {
      const dy = e.hand === 'rh' ? -9 : 9;
      if (!allHit && !allMissed && r.status !== 'pending') {
        // dấu xanh phía tay đúng, dấu cam phía tay còn lại (trên = phải, dưới = trái)
        g.appendChild(el('circle', { cx: note.x, cy: note.y + dy, r: 2.6, class: r.status === 'hit' ? 'side-ok' : 'side-bad' }));
      }
      if (r.status === 'hit') this.drawDetails(g, note, r, dy, e.hand);
    }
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
