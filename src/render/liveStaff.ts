// Khuông nhạc đôi cho màn Kiểm tra đàn: mỗi lần bấm phím thêm một cột nốt (bấm cùng lúc thì thành hợp âm),
// cột có phím đang giữ được tô màu, nhả hết thì về màu mực. Hết chỗ thì cột cũ nhất trượt ra khỏi khuông.

import { Accidental, BarlineType, Formatter, Renderer, Stave, StaveConnector, StaveNote } from 'vexflow/bravura';
import { isBlackKey, midiToPitch, solfegeName } from '../music/notes.ts';

const SPACE = 10;
const TOP_PAD = 46; // chỗ cho nốt cao có dòng kẻ phụ
const STAFF_GAP = 58;
const LABEL_TOP = 38; // từ dòng dưới khuông Fa tới dòng tên nốt đầu tiên
const LABEL_LINE = 13;
const MAX_LABEL_LINES = 3;
const LEFT = 30; // chỗ cho dấu ngoặc nối hai khuông
const RIGHT = 10;
const COL_W = 48;
/** Đô giữa trở lên ghi ở khuông Sol, thấp hơn ghi ở khuông Fa. */
const SPLIT = 60;
/** Phím bấm thêm trong chừng này (ms) khi các phím trước vẫn đang giữ thì gộp thành một hợp âm. */
export const CHORD_MS = 80;

export const LIVE_STAFF_HEIGHT = TOP_PAD + 4 * SPACE + STAFF_GAP + 4 * SPACE + LABEL_TOP + (MAX_LABEL_LINES - 1) * LABEL_LINE + 8;

type Column = { id: number; midis: number[]; held: Set<number>; time: number };

export class LiveStaff {
  private columns: Column[] = [];
  private seq = 0;
  private groups = new Map<number, SVGGElement>();
  private notesLayer: SVGGElement | null = null;
  private ctx!: ReturnType<Renderer['getContext']>;
  private trebleY = 0;
  private bassY = 0;
  private bassBottom = 0;
  private startX = 0;
  private capacity = 1;

  constructor(private readonly container: HTMLElement, width: number) {
    this.drawStaves(width);
  }

  resize(width: number): void {
    this.drawStaves(width);
    this.trim();
    this.drawNotes(null);
  }

  /** Thêm nốt vừa bấm. `time` theo performance.now() để gộp hợp âm. */
  press(midi: number, time: number): void {
    const last = this.columns[this.columns.length - 1];
    // Vuốt nhanh qua các phím (phím trước đã nhả) vẫn là các nốt riêng, không phải hợp âm.
    if (last && last.held.size > 0 && time - last.time <= CHORD_MS && !last.midis.includes(midi)) {
      last.midis = [...last.midis, midi].sort((a, b) => a - b);
      last.held.add(midi);
      this.drawNotes(last.id);
      return;
    }
    const col: Column = { id: ++this.seq, midis: [midi], held: new Set([midi]), time };
    this.columns.push(col);
    this.trim();
    this.drawNotes(col.id);
  }

  release(midi: number): void {
    for (let i = this.columns.length - 1; i >= 0; i--) {
      const col = this.columns[i];
      if (!col.held.delete(midi)) continue;
      if (col.held.size === 0) this.groups.get(col.id)?.classList.remove('held');
      return;
    }
  }

  clear(): void {
    this.columns = [];
    this.drawNotes(null);
  }

  private trim(): void {
    while (this.columns.length > this.capacity) this.columns.shift();
  }

  private drawStaves(width: number): void {
    this.container.innerHTML = '';
    const renderer = new Renderer(this.container as HTMLDivElement, Renderer.Backends.SVG);
    renderer.resize(width, LIVE_STAFF_HEIGHT);
    this.ctx = renderer.getContext();
    // Stave của VexFlow tính cả 4 khe trống phía trên dòng kẻ đầu tiên.
    this.trebleY = TOP_PAD - 4 * SPACE;
    this.bassY = TOP_PAD + 4 * SPACE + STAFF_GAP - 4 * SPACE;
    this.bassBottom = TOP_PAD + 4 * SPACE + STAFF_GAP + 4 * SPACE;
    const staveW = width - LEFT - RIGHT;
    const treble = new Stave(LEFT, this.trebleY, staveW).addClef('treble');
    const bass = new Stave(LEFT, this.bassY, staveW).addClef('bass');
    for (const st of [treble, bass]) st.setEndBarType(BarlineType.NONE).setContext(this.ctx).draw();
    new StaveConnector(treble, bass).setType('brace').setContext(this.ctx).draw();
    new StaveConnector(treble, bass).setType('singleLeft').setContext(this.ctx).draw();
    this.startX = treble.getNoteStartX() + 6;
    this.capacity = Math.max(1, Math.floor((width - RIGHT - this.startX) / COL_W));
    this.notesLayer = null;
    this.groups.clear();
  }

  /** Vẽ lại mọi cột; `fresh` là cột vừa có phím bấm (có hiệu ứng sáng lên). */
  private drawNotes(fresh: number | null): void {
    this.notesLayer?.remove();
    this.groups.clear();
    const ctx = this.ctx;
    this.notesLayer = ctx.openGroup('live-notes') as SVGGElement;
    this.columns.forEach((col, i) => {
      const x = this.startX + i * COL_W;
      const g = ctx.openGroup('live-col') as SVGGElement;
      if (col.held.size) g.classList.add('held');
      if (col.id === fresh) g.classList.add('fresh');
      let centerX = x + COL_W / 2;
      const parts: [midis: number[], clef: 'treble' | 'bass', y: number][] = [
        [col.midis.filter((m) => m >= SPLIT), 'treble', this.trebleY],
        [col.midis.filter((m) => m < SPLIT), 'bass', this.bassY],
      ];
      for (const [midis, clef, y] of parts) {
        if (!midis.length) continue;
        const keys = midis.map((m) => {
          const p = midiToPitch(m);
          return `${p.step.toLowerCase()}${p.alter ? '#' : ''}/${p.octave}`;
        });
        const note = new StaveNote({ keys, duration: 'q', clef, autoStem: true });
        midis.forEach((m, k) => {
          if (isBlackKey(m)) note.addModifier(new Accidental('#'), k);
        });
        Formatter.FormatAndDraw(ctx, new Stave(x, y, COL_W), [note]);
        centerX = (note.getNoteHeadBeginX() + note.getNoteHeadEndX()) / 2;
      }
      // Tên nốt dưới khuông Fa, nốt cao ở trên.
      const names = [...col.midis].reverse().map((m) => solfegeName(m));
      const shown =
        names.length > MAX_LABEL_LINES ? [...names.slice(0, MAX_LABEL_LINES - 1), `+${names.length - MAX_LABEL_LINES + 1}`] : names;
      shown.forEach((name, k) => {
        const t = document.createElementNS('http://www.w3.org/2000/svg', 'text');
        t.setAttribute('x', String(centerX));
        t.setAttribute('y', String(this.bassBottom + LABEL_TOP + k * LABEL_LINE));
        t.setAttribute('text-anchor', 'middle');
        t.setAttribute('class', 'live-name');
        t.textContent = name;
        g.appendChild(t);
      });
      ctx.closeGroup();
      this.groups.set(col.id, g);
    });
    ctx.closeGroup();
  }
}
