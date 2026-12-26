// Lớp phản hồi vẽ đè lên sheet: màu nốt (xanh khi bấm đúng, đỏ khi qua rồi mà chưa bấm đúng) và con trỏ.
// Hiệu ứng lúc bấm phím làm theo cách Simpia hiển thị:
// bấm đúng thì nốt chuyển xanh kèm quầng sáng loang ra rồi tắt; bấm nhầm thì một chấm tròn xanh
// hiện ở cao độ đã bấm, ngay cột của nốt đang cần bấm, rồi tắt, không để lại vết.
// Tất cả nằm trong nhóm SVG riêng, chia theo ô để xóa khi chơi lại ô đó ở lượt sau.

import type { Lesson } from '../data/types.ts';
import type { NoteResult, StrayPress } from '../engine/matcher.ts';
import type { ExpectedNote, HandId, Timeline } from '../engine/timeline.ts';
import { isBlackKey, midiToPitch, solfegeName, type Step } from '../music/notes.ts';
import { beatToX, type MeasureGeom, type NoteGeom, type SheetLayout, type StaffGeom } from './sheet.ts';

const SVG_NS = 'http://www.w3.org/2000/svg';
const HAND_NAME: Record<HandId, string> = { rh: 'tay phải', lh: 'tay trái' };
const HEAD_CLASSES = ['fb-hit', 'fb-fail'] as const;
const STEP_INDEX: Record<Step, number> = { C: 0, D: 1, E: 2, F: 3, G: 4, A: 5, B: 6 };
/** Thời gian chấm "bấm nhầm" hiện rồi tắt (ms); khớp với animation `press-dot` trong CSS. */
const PRESS_DOT_MS = 450;
/** Thời gian quầng sáng khi bấm đúng (ms); khớp với animation `hit-glow` trong CSS. */
const HIT_GLOW_MS = 400;
/** Bán kính chấm bấm nhầm, khoảng 1,5 khe khuông như Simpia (khe khuông = 10). */
const PRESS_DOT_R = 7.5;

function diatonic(midi: number): number {
  const p = midiToPitch(midi);
  return p.octave * 7 + STEP_INDEX[p.step];
}

/** Bậc của dòng kẻ dưới cùng: khóa Sol = Mi4, khóa Fa = Sol2. */
const BOTTOM_LINE = { treble: diatonic(64), bass: diatonic(43) };

/**
 * Kết luận hiển thị của một tay. Bấm sai lúc nốt còn trong cửa sổ chưa tô gì, để còn bấm lại cho đúng.
 * Hết cửa sổ mà chưa bấm đúng (bỏ lỡ, hoặc chỉ bấm sai) thì là "fail".
 */
type Verdict = 'pending' | 'hit' | 'fail';

/** `strictWrong`: bấm sai là chốt sai, nốt đỏ ngay lúc bấm. */
function verdict(r: NoteResult, strictWrong: boolean): Verdict {
  if (r.status === 'pending') return strictWrong && r.wrongPressId !== undefined ? 'fail' : 'pending';
  return r.status === 'hit' ? 'hit' : 'fail';
}

export function describeNote(e: ExpectedNote, r: NoteResult, strays?: readonly StrayPress[]): string {
  const head = `Ô ${e.measure}, ${HAND_NAME[e.hand]}`;
  const need = solfegeName(e.midi);
  if (r.status === 'wrong' || (r.status === 'pending' && r.wrongPressId !== undefined)) {
    const s = strays?.find((x) => x.id === r.wrongPressId);
    return `${head}: cần ${need}, bạn bấm ${s ? solfegeName(s.midi) : '?'} (sai nốt)`;
  }
  switch (r.status) {
    case 'missed':
      return `${head}: bỏ lỡ ${need}`;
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
  /** Nhóm nằm dưới nốt nhạc, chứa quầng sáng khi bấm đúng để đầu nốt vẫn rõ nét. */
  private readonly under: SVGGElement;
  private readonly measureGroups = new Map<number, SVGGElement>();
  private readonly noteGroups = new Map<string, SVGGElement>();
  private readonly noteState = new Map<string, Partial<Record<HandId, HandState>>>();
  private readonly cursor: SVGLineElement;
  private readonly single: boolean;
  /** Tay được chấm (khuông đơn: đầu nốt xanh khi mọi tay được chấm đều đúng). */
  private readonly hands: ReadonlySet<HandId>;
  private readonly lhShift: number;
  private readonly strictWrong: boolean;
  private readonly flashed = new Set<number>();
  private readonly glowed = new Set<number>();
  /** Mã phím bấm lúc chưa chơi (số âm, không trùng mã của bộ ghép nốt). */
  private idleId = -1;
  /** Nghe mẫu: id các nốt đang vang. */
  private sounding = new Set<string>();

  constructor(
    private readonly layout: SheetLayout,
    lesson: Lesson,
    private readonly timeline: Timeline,
    opts: { hands: ReadonlySet<HandId>; singleStaffLhOctaves: 1 | 2; strictWrong: boolean },
  ) {
    this.single = lesson.staves === 'single';
    this.hands = opts.hands;
    this.lhShift = 12 * opts.singleStaffLhOctaves;
    this.strictWrong = opts.strictWrong;
    this.layer = el('g', { class: 'feedback' });
    this.under = el('g', { class: 'feedback-under' });
    this.cursor = el('line', { class: 'cursor', visibility: 'hidden' });
    layout.svg.insertBefore(this.under, layout.svg.firstChild);
    // Con trỏ nằm dưới nốt nhạc để không che đầu nốt.
    layout.svg.insertBefore(this.cursor, this.under.nextSibling);
    layout.svg.appendChild(this.layer);
  }

  dispose(): void {
    this.layer.remove();
    this.under.remove();
    this.cursor.remove();
  }

  /** Xóa mọi đánh dấu. Gọi lúc bắt đầu lượt chơi mới, khi mã nốt bấm và mã nốt cần bấm đánh lại từ đầu. */
  clearAll(): void {
    for (const m of [...this.measureGroups.keys()]) this.clearMeasure(m);
    this.flashed.clear();
    this.glowed.clear();
  }

  /**
   * Nhảy về chơi lại: xóa đánh dấu của mọi ô trừ ô `keep` đang vào (ô đó đã xóa từ trước
   * và có thể đã có nốt bấm sớm của lượt mới).
   */
  clearAllExcept(keep: number): void {
    for (const m of [...this.measureGroups.keys()]) if (m !== keep) this.clearMeasure(m);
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
   * Bấm nhầm phím: chấm tròn xanh hiện ở cao độ đã bấm, ngay cột của nốt đang cần bấm, rồi tắt
   * (viền hiện trước, lòng chấm loang từ tâm ra, giữ một chút rồi mờ hẳn). Không để lại vết.
   * Mỗi phím bấm chỉ hiện một lần.
   */
  flashPress(s: StrayPress, beat: number): void {
    if (this.flashed.has(s.id)) return;
    this.flashed.add(s.id);
    const pos = this.pressPosition(s, beat);
    if (!pos) return;
    const { staff, x } = pos;
    // Khuông đơn: đổi cao độ thực đã bấm về cao độ viết trên sheet theo bảng dịch của ô.
    const shown = this.writtenMidi(pos.measure, s.hand, s.midi);
    const y = this.yFor(staff, shown);
    const g = el('g', { class: 'press-dot' });
    for (const ly of this.ledgerYs(staff, shown)) {
      g.appendChild(el('line', { x1: x - 10, x2: x + 10, y1: ly, y2: ly, class: 'dot-ledger' }));
    }
    g.appendChild(el('circle', { cx: x, cy: y, r: PRESS_DOT_R, class: 'dot-fill' }));
    g.appendChild(el('circle', { cx: x, cy: y, r: PRESS_DOT_R, class: 'dot-ring' }));
    if (isBlackKey(s.midi)) g.appendChild(text(x - PRESS_DOT_R - 2, y + 3.5, '♯', 'dot-acc', 'end'));
    this.layer.appendChild(g);
    setTimeout(() => g.remove(), PRESS_DOT_MS);
  }

  /**
   * Bấm phím lúc chưa chơi (chưa bắt đầu, đang chuẩn bị, tạm dừng): chấm xanh thoáng qua ở cao độ đã bấm,
   * tại con trỏ, để biết phím đàn đã nhận. Từ Đô giữa trở lên tính là tay phải.
   */
  flashIdle(midi: number, beat: number): void {
    const hand: HandId = midi >= 60 ? 'rh' : 'lh';
    this.flashPress({ id: this.idleId--, midi, time: 0, hand, kind: 'extra' }, beat);
  }

  /** Bấm đúng: quầng sáng xanh loang ra quanh đầu nốt rồi tắt. Mỗi nốt cần bấm chỉ sáng một lần. */
  glowHit(e: ExpectedNote): void {
    if (this.glowed.has(e.key)) return;
    this.glowed.add(e.key);
    const note = this.layout.notes.get(e.noteId);
    if (!note) return;
    const head = note.heads?.[e.head] ?? note;
    const g = el('circle', { cx: head.x, cy: head.y, r: head.headWidth * 0.7, class: 'hit-glow' });
    this.under.appendChild(g);
    setTimeout(() => g.remove(), HIT_GLOW_MS);
  }

  /** Nghe mẫu: các nốt đang vang sáng lên (xanh, kèm quầng sáng lúc bắt đầu vang). */
  setSounding(notes: readonly ExpectedNote[]): void {
    const ids = new Set<string>();
    for (const e of notes) {
      if (ids.has(e.noteId)) continue;
      ids.add(e.noteId);
      if (this.sounding.has(e.noteId)) continue;
      this.layout.notes.get(e.noteId)?.el?.classList.add('fb-sound');
      this.glowHit(e);
    }
    for (const id of this.sounding) if (!ids.has(id)) this.layout.notes.get(id)?.el?.classList.remove('fb-sound');
    this.sounding = ids;
  }

  /** Đặt con trỏ tại phách `beat` (tính từ đầu bài). Trả về dòng nhạc đang chứa con trỏ. */
  setCursor(beat: number): number | null {
    const pos = this.locate(beat);
    if (!pos) return null;
    const staves = pos.geom.staves;
    this.cursor.setAttribute('x1', String(pos.x));
    this.cursor.setAttribute('x2', String(pos.x));
    this.cursor.setAttribute('y1', String(staves[0].top - 12));
    this.cursor.setAttribute('y2', String(staves[staves.length - 1].bottom + 12));
    this.cursor.setAttribute('visibility', 'visible');
    return pos.geom.system;
  }

  hideCursor(): void {
    this.cursor.setAttribute('visibility', 'hidden');
  }

  /**
   * Chỗ hiện chấm bấm nhầm: cột của nốt đi cặp (sai nốt); nếu là nốt thừa thì cột của nốt cùng tay
   * gần nhất trong vòng nửa phách; không có thì tại con trỏ.
   */
  private pressPosition(s: StrayPress, beat: number): { staff: StaffGeom; x: number; measure: number } | null {
    let target: ExpectedNote | undefined = s.pairedKey !== undefined ? this.timeline.expected[s.pairedKey] : undefined;
    if (!target) {
      let best = 0.5;
      for (const e of this.timeline.expected) {
        const d = Math.abs(e.startBeat - beat);
        if (e.hand === s.hand && d <= best) {
          best = d;
          target = e;
        }
      }
    }
    const note = target && this.layout.notes.get(target.noteId);
    if (note) {
      return { staff: note.staff, x: note.x, measure: note.measure };
    }
    const pos = this.locate(beat);
    if (!pos) return null;
    const staff = pos.geom.staves.find((st) => st.hand === s.hand) ?? pos.geom.staves[0];
    return { staff, x: pos.x, measure: pos.geom.number };
  }

  /** Cao độ viết trên sheet từ cao độ thực đã bấm (khuông đơn có thể dịch tay theo bảng `single`). */
  private writtenMidi(measure: number, hand: HandId, midi: number): number {
    if (!this.single) return midi;
    const m = this.timeline.measureByNumber.get(measure);
    if (!m) return midi;
    const shift = m.singleDefault
      ? { rh: m.single.rh, lh: m.single.lh === null ? null : -this.lhShift }
      : m.single;
    const s = shift[hand];
    return s === null ? midi : midi - s;
  }

  /** Vị trí (ô, x) của phách tuyệt đối theo thứ tự chơi. */
  private locate(beat: number): { geom: MeasureGeom; x: number } | null {
    const played = this.timeline.played;
    if (!played.length) return null;
    let i = 0;
    while (i + 1 < played.length && played[i + 1].startBeat <= beat) i++;
    const p = played[i];
    const geom = this.layout.measures.get(p.measure);
    if (!geom) return null;
    const inMeasure = Math.min(Math.max(beat - p.startBeat, 0), p.beats);
    // Ô chơi tiếp theo nằm ngay sau trên cùng hàng: cuối ô chạy thẳng tới nốt đầu ô sau, không dừng ở vạch nhịp rồi nhảy cóc.
    const next = played[i + 1] && this.layout.measures.get(played[i + 1].measure);
    const joined = next && next.system === geom.system && Math.abs(next.x0 - geom.x1) < 1;
    return { geom, x: beatToX(geom, inMeasure, joined ? beatToX(next, 0) : undefined) };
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
    const center = note.heads?.[0] ?? note;

    const entries = (['rh', 'lh'] as const)
      .filter((h) => state[h] && this.hands.has(h))
      .map((h) => ({ ...state[h]!, v: verdict(state[h]!.r, this.strictWrong) }));
    const tips = entries.map(({ e, r }) => describeNote(e, r, strays));
    if (tips.length) g.appendChild(title(tips.join('\n')));
    // Vùng rê chuột trùm lên đầu nốt có lỗi để hiện chú thích.
    if (entries.some(({ r, v }) => v !== 'pending' && !isPerfect(r))) {
      g.appendChild(el('circle', { cx: center.x, cy: center.y, r: 9, class: 'hit-area' }));
    }

    // Màu cả nốt: đỏ khi có tay hết cửa sổ mà chưa bấm đúng; xanh khi mọi tay được chấm đều bấm đúng.
    const complete = entries.length === this.hands.size || !this.single;
    let head: (typeof HEAD_CLASSES)[number] | null = null;
    if (entries.some(({ v }) => v === 'fail')) head = 'fb-fail';
    else if (complete && entries.length > 0 && entries.every(({ v }) => v === 'hit')) head = 'fb-hit';
    note.el?.classList.remove(...HEAD_CLASSES);
    if (head) note.el?.classList.add(head);

    // Sớm/muộn và ngắn/dài không vẽ gì trên sheet, chỉ ghi trong chú thích và trừ điểm.
    // Khuông đơn, hai tay khác nhau, mỗi tay một kết quả: chấm nhỏ phía tay đó (trên = phải, dưới = trái).
    if (this.single && this.hands.size > 1 && head !== 'fb-hit' && !entries.every(({ v }) => v === 'fail')) {
      for (const { e, v } of entries) {
        if (v === 'pending') continue;
        const dy = e.hand === 'rh' ? -9 : 9;
        g.appendChild(el('circle', { cx: center.x, cy: center.y + dy, r: 2.6, class: `side-${v}` }));
      }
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
