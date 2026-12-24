// Chế độ gỡ lỗi: chuyển dấu vết của bộ ghép nốt và chế độ chờ thành câu giải thích vì sao đúng hay sai. Thuần TS.

import { solfegeName } from '../music/notes.ts';
import type { MatchTrace, NearNote, NoteResult, TimedNote } from './matcher.ts';
import type { ExpectedNote, HandId } from './timeline.ts';

export type DebugLevel = 'info' | 'ok' | 'bad' | 'warn';
export type DebugLine = { level: DebugLevel; text: string };

export type TraceContext = {
  /** Cửa sổ "đúng nhịp" W (ms); quá 2W thì không ghép. */
  windowMs: number;
  /** Vị trí trong bài của một thời điểm (ms theo đồng hồ bài), ví dụ "ô 3 phách 2,40". */
  where: (ms: number) => string;
};

const HAND: Record<HandId, string> = { rh: 'tay phải', lh: 'tay trái' };

export const signedMs = (ms: number) => `${ms >= 0 ? '+' : '−'}${Math.round(Math.abs(ms))} ms`;

const name = (midi: number) => `${solfegeName(midi)} (${midi})`;

/** "Đô5 tay phải ở ô 1 phách 1,00" (kèm lượt khi ô được chơi lại). */
function noteAt(n: TimedNote, ctx: TraceContext): string {
  return `${solfegeName(n.midi)} ${HAND[n.hand]}${n.pass > 1 ? `, lượt ${n.pass},` : ''} ở ${ctx.where(n.startMs)}`;
}

function statusText(r: NoteResult): string {
  switch (r.status) {
    case 'hit':
      return 'đã bấm đúng rồi';
    case 'missed':
      return 'đã chốt bỏ lỡ';
    case 'wrong':
      return 'đã chốt sai';
    case 'pending':
      return 'đang chờ';
  }
}

/** Vì sao phím `midi` bấm lúc `t` không ghép được với nốt `n`. */
function nearReason(n: NearNote, midi: number, t: number, ctx: TraceContext): string {
  if (!n.scored) return 'tay này không chấm';
  const r = n.result!;
  const delta = t - n.note.startMs;
  const w2 = 2 * ctx.windowMs;
  if (r.status === 'hit') return statusText(r);
  if (r.status !== 'pending') {
    // Nốt cùng cao độ đã chốt vì lần bấm này tới quá muộn.
    return n.note.midi === midi ? `${statusText(r)}: đúng cao độ nhưng lệch ${signedMs(delta)}, quá ±${Math.round(w2)} ms` : statusText(r);
  }
  if (n.note.midi !== midi) {
    const far = Math.abs(delta) > w2 ? `, lại lệch ${signedMs(delta)}` : '';
    return `khác cao độ${far}`;
  }
  if (Math.abs(delta) > w2) return `đúng cao độ nhưng lệch ${signedMs(delta)}, quá ±${Math.round(w2)} ms`;
  return 'đang chờ';
}

function nearList(near: readonly NearNote[], midi: number, t: number, ctx: TraceContext): string {
  if (!near.length) return ' Không có nốt nào gần lúc bấm.';
  const items = near.map((n) => `${noteAt(n.note, ctx)}: ${nearReason(n, midi, t, ctx)}`);
  return ` Nốt gần đó: ${items.join('; ')}.`;
}

/** Phím bấm lệch đúng một vài quãng tám so với nốt đang chờ: gợi ý xem cài đặt quãng tám hoặc nút Transpose của đàn. */
export function octaveHint(midi: number, waiting: readonly ExpectedNote[]): string {
  const n = waiting.find((e) => e.midi !== midi && (e.midi - midi) % 12 === 0);
  if (!n) return '';
  const oct = Math.abs(n.midi - midi) / 12;
  const dir = midi < n.midi ? 'thấp' : 'cao';
  return (
    ` Gợi ý: phím bấm ${dir} hơn ${solfegeName(n.midi)} (${HAND[n.hand]}) đúng ${oct} quãng tám.` +
    ' Bài khuông đơn thì xem cài đặt "tay trái đánh thấp hơn"; nếu nốt nào cũng lệch thì xem nút Transpose/Octave của đàn.'
  );
}

function pendingOf(near: readonly NearNote[]): TimedNote[] {
  return near.filter((n) => n.scored && n.result!.status === 'pending').map((n) => n.note);
}

export function formatTrace(tr: MatchTrace, ctx: TraceContext): DebugLine {
  const W = Math.round(ctx.windowMs);
  const W2 = Math.round(2 * ctx.windowMs);
  switch (tr.type) {
    case 'hit': {
      const d = tr.result.deltaMs ?? 0;
      const timing =
        tr.result.timing === 'on-time'
          ? `trong ±${W} ms nên đúng nhịp`
          : `ngoài ±${W} ms nhưng trong ±${W2} ms nên tính ${tr.result.timing === 'early' ? 'SỚM' : 'MUỘN'} (trừ điểm)`;
      const replaced = tr.replacedStray ? ` Phím sai ${name(tr.replacedStray.midi)} bấm trước đó đổi thành nốt thừa.` : '';
      return {
        level: tr.result.timing === 'on-time' ? 'ok' : 'warn',
        text: `Bấm ${name(tr.midi)} lúc ${ctx.where(tr.t)}: ĐÚNG, khớp ${noteAt(tr.note, ctx)}, lệch ${signedMs(d)}, ${timing}.${replaced}`,
      };
    }
    case 'locked':
      return {
        level: 'bad',
        text: `Bấm ${name(tr.midi)} lúc ${ctx.where(tr.t)}: đúng cao độ của ${noteAt(tr.note, ctx)} nhưng nốt này đã chốt sai vì bấm nhầm trước đó (đang bật "Bấm sai là tính sai luôn"), không tính.`,
      };
    case 'tied':
      return {
        level: 'info',
        text: `Bấm lại ${name(tr.midi)} lúc ${ctx.where(tr.t)} trong lúc ${noteAt(tr.note, ctx)} có dấu nối còn ngân: nốt được nối tới không phải bấm lại, bỏ qua (không tính nốt thừa).`,
      };
    case 'stray': {
      const head = `Bấm ${name(tr.midi)} lúc ${ctx.where(tr.t)}: không trùng cao độ với nốt nào đang chờ trong ±${W2} ms.`;
      const hint = octaveHint(tr.midi, pendingOf(tr.near));
      const near = nearList(tr.near, tr.midi, tr.t, ctx);
      if (tr.stray.kind === 'wrong' && tr.paired) {
        return {
          level: 'bad',
          text: `${head} App đoán là ${HAND[tr.stray.hand]} nên tính SAI NỐT cho ${noteAt(tr.paired, ctx)} (cần ${name(tr.paired.midi)}); bấm lại đúng trong cửa sổ thì vẫn được tính đúng.${near}${hint}`,
        };
      }
      return {
        level: 'warn',
        text: `${head} App đoán là ${HAND[tr.stray.hand]}, tay này không còn nốt chờ nào chưa bấm sai nên tính NỐT THỪA (trừ điểm).${near}${hint}`,
      };
    }
    case 'unscored-hand':
      return {
        level: 'info',
        text: `Bấm ${name(tr.midi)} lúc ${ctx.where(tr.t)}: app đoán là ${HAND[tr.hand]}, tay này đang không chấm nên bỏ qua.${nearList(tr.near, tr.midi, tr.t, ctx)}`,
      };
    case 'close': {
      const at = noteAt(tr.note, ctx);
      if (tr.result.status === 'wrong') {
        return {
          level: 'bad',
          text: `${at}: hết cửa sổ ±${W2} ms, chỉ bấm ${tr.stray ? name(tr.stray.midi) : 'phím sai'} thay vì ${name(tr.note.midi)}, chốt SAI.`,
        };
      }
      return {
        level: 'bad',
        text: `${at}: hết cửa sổ ±${W2} ms mà không có lần bấm ${name(tr.note.midi)} nào, chốt BỎ LỠ.`,
      };
    }
    case 'long':
      return {
        level: 'warn',
        text: `Giữ ${noteAt(tr.note, ctx)} quá lúc hết nốt (${ctx.where(tr.note.endMs)}) hơn ${Math.round(tr.longMs)} ms, tính DÀI (trừ điểm).`,
      };
    case 'release': {
      const d = tr.t - tr.note.endMs;
      const when = tr.atEnd ? 'chốt lúc hết bài/vòng, phím còn đang giữ' : `nhả lúc ${ctx.where(tr.t)}`;
      const head = `${noteAt(tr.note, ctx)}: ${when}, nốt hết lúc ${ctx.where(tr.note.endMs)} (lệch ${signedMs(d)})`;
      if (tr.release === 'short') {
        return { level: 'warn', text: `${head}, nhả sớm hơn ngưỡng ${Math.round(tr.shortMs)} ms nên tính NGẮN (trừ điểm).` };
      }
      if (tr.release === 'long') {
        return { level: 'warn', text: `${head}, giữ quá ngưỡng ${Math.round(tr.longMs)} ms nên tính DÀI (trừ điểm).` };
      }
      return { level: 'info', text: `${head}, đủ trường độ.` };
    }
  }
}

/** Vị trí của phách `beat` trong các ô chơi, ví dụ "ô 3 phách 2,40"; trước phách đầu là "đếm vào". */
export function describeBeat(beat: number, played: readonly { measure: number; startBeat: number }[]): string {
  if (beat < -1e-6 || !played.length) return `đếm vào (phách ${fmtBeat(beat)})`;
  let p = played[0];
  for (const cand of played) {
    if (cand.startBeat <= beat + 1e-6) p = cand;
    else break;
  }
  const inMeasure = beat - p.startBeat + 1;
  return `${p.measure === 0 ? 'ô lấy đà' : `ô ${p.measure}`} phách ${fmtBeat(inMeasure)}`;
}

function fmtBeat(b: number): string {
  return b.toFixed(2).replace('.', ',');
}

/** Chế độ chờ đúng nốt: liệt kê các nốt đang chờ. */
export function waitingList(notes: readonly ExpectedNote[]): string {
  return notes.map((e) => `${name(e.midi)} ${HAND[e.hand]}`).join(', ');
}
