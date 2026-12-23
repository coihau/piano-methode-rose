import { isBlackKey, solfegeName } from '../../music/notes.ts';

type Props = {
  from: number; // MIDI, nên là phím trắng
  to: number;
  held: ReadonlySet<number>;
  /** Phím được đánh dấu (ví dụ Đô giữa). */
  marked?: number;
};

/** Bàn phím ảo: phím sáng khi đang bấm, ghi tên các nốt Đô. */
export function PianoKeyboard({ from, to, held, marked }: Props) {
  const whites: number[] = [];
  for (let m = from; m <= to; m++) if (!isBlackKey(m)) whites.push(m);
  const whiteWidth = 100 / whites.length;

  return (
    <div className="piano" role="img" aria-label="Bàn phím ảo">
      {whites.map((m) => (
        <div
          key={m}
          className={`piano-key white${held.has(m) ? ' on' : ''}${m === marked ? ' marked' : ''}`}
          style={{ width: `${whiteWidth}%` }}
        >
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
              className={`piano-key black${held.has(m) ? ' on' : ''}`}
              style={{ left: `${leftWhites * whiteWidth - whiteWidth * 0.3}%`, width: `${whiteWidth * 0.6}%` }}
            />
          );
        })}
    </div>
  );
}
