// Khuông nhạc một nốt cho trò chơi luyện đọc nốt. Vẽ theo đơn vị logic rồi co giãn theo bề rộng khung.

import { Accidental, Formatter, Renderer, Stave, StaveNote } from 'vexflow/bravura';
import type { ReadingQuestion } from '../engine/reading.ts';
import { isBlackKey, midiToPitch } from '../music/notes.ts';

const W = 230;
const H = 150;
const STAVE_Y = 20; // Stave của VexFlow tính cả 4 khe trống phía trên dòng kẻ đầu tiên.
const NOTE_COL_W = 48;

/** Vẽ khóa nhạc và nốt; trả về nhóm SVG của nốt để tô màu đúng/sai. */
export function drawReadingNote(container: HTMLElement, q: ReadingQuestion): SVGGElement {
  container.innerHTML = '';
  const renderer = new Renderer(container as HTMLDivElement, Renderer.Backends.SVG);
  renderer.resize(W, H);
  const ctx = renderer.getContext();
  new Stave(8, STAVE_Y, W - 16).addClef(q.clef).setContext(ctx).draw();

  const p = midiToPitch(q.midi);
  const note = new StaveNote({ keys: [`${p.step.toLowerCase()}${p.alter ? '#' : ''}/${p.octave}`], duration: 'w', clef: q.clef });
  if (isBlackKey(q.midi)) note.addModifier(new Accidental('#'), 0);
  const group = ctx.openGroup('reading-note') as SVGGElement;
  // Stave phụ không vẽ, chỉ để đặt nốt ở giữa phần khuông sau khóa nhạc.
  Formatter.FormatAndDraw(ctx, new Stave(W * 0.56 - NOTE_COL_W / 2, STAVE_Y, NOTE_COL_W), [note]);
  ctx.closeGroup();

  // VexFlow đặt cứng bề rộng cho khung chứa; bỏ đi để khuông co giãn theo CSS.
  container.style.width = '';
  container.style.height = '';
  const svg = container.querySelector('svg');
  if (svg) {
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.removeAttribute('width');
    svg.removeAttribute('height');
    svg.style.width = '100%';
    svg.style.height = 'auto';
  }
  return group;
}
