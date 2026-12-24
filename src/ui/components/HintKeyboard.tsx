import { useMemo } from 'react';
import type { ExpectedNote } from '../../engine/timeline.ts';
import { useHeldNotes } from '../hooks.ts';
import { PianoKeyboard, type KeyHint } from './PianoKeyboard.tsx';

/**
 * Bàn phím gợi ý dưới sheet: phím sắp bấm tô màu theo tay (kèm số ngón), phím đang giữ tô xám.
 * `idle`: không chấm (tạm dừng, đang chuẩn bị): bấm trúng phím gợi ý cũng chỉ tô xám, không xanh như bấm đúng.
 */
export function HintKeyboard({
  hints,
  expected,
  idle = false,
}: {
  hints: ReadonlyMap<number, KeyHint>;
  expected: readonly ExpectedNote[];
  idle?: boolean;
}) {
  const { held } = useHeldNotes();
  // Đủ rộng cho mọi nốt của bài, tròn tới phím Đô; ít nhất Đô2–Đô6.
  const [from, to] = useMemo(() => {
    let lo = 36;
    let hi = 84;
    for (const e of expected) {
      lo = Math.min(lo, Math.floor(e.midi / 12) * 12);
      hi = Math.max(hi, Math.ceil(e.midi / 12) * 12);
    }
    return [lo, hi];
  }, [expected]);
  return (
    <div className="play-keys">
      <PianoKeyboard from={from} to={to} held={held} hints={hints} className={idle ? 'hinting idle' : 'hinting'} />
    </div>
  );
}

export function hintMap(notes: readonly ExpectedNote[]): Map<number, KeyHint> {
  const m = new Map<number, KeyHint>();
  for (const e of notes) m.set(e.midi, { hand: e.hand, ...(e.finger ? { finger: e.finger } : {}) });
  return m;
}

export function hintSignature(notes: readonly ExpectedNote[]): string {
  return notes.map((e) => e.key).join(',');
}
