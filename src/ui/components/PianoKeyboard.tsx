import { useEffect, useRef, type PointerEvent } from 'react';
import type { HandId } from '../../engine/timeline.ts';
import { inputHub } from '../../midi/inputHub.ts';
import { isBlackKey, solfegeName } from '../../music/notes.ts';

type Props = {
  from: number; // MIDI, nên là phím trắng
  to: number;
  held: ReadonlySet<number>;
  /** Phím được đánh dấu (ví dụ Đô giữa). */
  marked?: number;
  /** Bấm được bằng chuột hoặc cảm ứng (nhiều ngón cùng lúc, vuốt qua các phím). */
  playable?: boolean;
  /** Phím gợi ý sắp phải bấm: tô màu theo tay, ghi số ngón nếu có. */
  hints?: ReadonlyMap<number, KeyHint>;
  className?: string;
};

export type KeyHint = { hand: HandId; finger?: number };

function emit(type: 'on' | 'off', midi: number, time: number) {
  inputHub.emit({ type, midi, velocity: type === 'on' ? 90 : 0, channel: 0, time, source: 'screen' });
}

function midiAt(x: number, y: number): number | null {
  const key = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-midi]');
  return key ? Number(key.dataset.midi) : null;
}

/** Bàn phím ảo: phím sáng khi đang bấm, ghi tên các nốt Đô. */
export function PianoKeyboard({ from, to, held, marked, playable = false, hints, className }: Props) {
  const whites: number[] = [];
  for (let m = from; m <= to; m++) if (!isBlackKey(m)) whites.push(m);
  const whiteWidth = 100 / whites.length;
  /** Mỗi ngón (pointerId) đang giữ phím nào. */
  const active = useRef(new Map<number, number>());

  // Rời màn hình khi đang giữ phím: nhả hết để không bị kẹt nốt.
  useEffect(() => {
    const map = active.current;
    return () => {
      for (const midi of map.values()) emit('off', midi, performance.now());
      map.clear();
    };
  }, []);

  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const midi = midiAt(e.clientX, e.clientY);
    if (midi === null) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    active.current.set(e.pointerId, midi);
    emit('on', midi, e.timeStamp);
  };

  const move = (e: PointerEvent<HTMLDivElement>) => {
    const cur = active.current.get(e.pointerId);
    if (cur === undefined) return;
    const midi = midiAt(e.clientX, e.clientY);
    if (midi === null || midi === cur) return;
    emit('off', cur, e.timeStamp);
    active.current.set(e.pointerId, midi);
    emit('on', midi, e.timeStamp);
  };

  const up = (e: PointerEvent<HTMLDivElement>) => {
    const cur = active.current.get(e.pointerId);
    if (cur === undefined) return;
    active.current.delete(e.pointerId);
    emit('off', cur, e.timeStamp);
  };

  const hintOf = (m: number) => {
    const h = hints?.get(m);
    return h ? ` hint hint-${h.hand}` : '';
  };
  const finger = (m: number) => {
    const f = hints?.get(m)?.finger;
    return f ? <span className="key-finger">{f}</span> : null;
  };

  const handlers = playable
    ? {
        onPointerDown: down,
        onPointerMove: move,
        onPointerUp: up,
        onPointerCancel: up,
        onLostPointerCapture: up,
        onContextMenu: (e: { preventDefault: () => void }) => e.preventDefault(),
      }
    : {};

  return (
    <div
      className={`piano${playable ? ' playable' : ''}${className ? ` ${className}` : ''}`}
      role={playable ? 'group' : 'img'}
      aria-label={playable ? 'Bàn phím ảo, bấm bằng chuột hoặc chạm để chơi' : 'Bàn phím ảo'}
      {...handlers}
    >
      {whites.map((m) => (
        <div
          key={m}
          data-midi={m}
          className={`piano-key white${held.has(m) ? ' on' : ''}${m === marked ? ' marked' : ''}${hintOf(m)}`}
          style={{ width: `${whiteWidth}%` }}
        >
          {finger(m)}
          {m % 12 === 0 && <span className="piano-label">{solfegeName(m)}</span>}
        </div>
      ))}
      {Array.from({ length: to - from + 1 }, (_, i) => from + i)
        .filter(isBlackKey)
        .map((m) => {
          const leftWhites = whites.filter((w) => w < m).length;
          return (
            <div
              key={m}
              data-midi={m}
              className={`piano-key black${held.has(m) ? ' on' : ''}${m === marked ? ' marked' : ''}${hintOf(m)}`}
              style={{ left: `${leftWhites * whiteWidth - whiteWidth * 0.3}%`, width: `${whiteWidth * 0.6}%` }}
            >
              {finger(m)}
            </div>
          );
        })}
    </div>
  );
}
