import type { Lesson } from '../../data/types.ts';
import { clampRange, measureBounds, type LoopRange } from '../../engine/loop.ts';

type Props = {
  lesson: Lesson;
  range: LoopRange;
  onChange: (range: LoopRange) => void;
  countIn: boolean;
  onCountIn: (on: boolean) => void;
};

const measureName = (m: number) => (m === 0 ? 'lấy đà' : String(m));

/** Chọn đoạn lặp ở màn Thiết lập: ô đầu, ô cuối, chọn nhanh đoạn khó; bật/tắt đếm vào giữa các vòng. */
export function LoopRangeField({ lesson, range, onChange, countIn, onCountIn }: Props) {
  const { first, last } = measureBounds(lesson);
  const all = Array.from({ length: last - first + 1 }, (_, i) => first + i);
  const set = (r: LoopRange) => onChange(clampRange(lesson, r));
  const same = (a: number, b: number) => range.from === a && range.to === b;
  const hasJumps = !!(lesson.repeatEnd?.length || lesson.daCapo);

  return (
    <fieldset className="field loop-field">
      <legend>Đoạn lặp</legend>
      <div className="loop-row">
        <label>
          Từ ô{' '}
          <select
            value={range.from}
            onChange={(e) => {
              const from = Number(e.target.value);
              set({ from, to: Math.max(from, range.to) });
            }}
          >
            {all.map((m) => (
              <option key={m} value={m}>
                {measureName(m)}
              </option>
            ))}
          </select>
        </label>
        <label>
          đến ô{' '}
          <select
            value={range.to}
            onChange={(e) => {
              const to = Number(e.target.value);
              set({ from: Math.min(range.from, to), to });
            }}
          >
            {all.map((m) => (
              <option key={m} value={m}>
                {measureName(m)}
              </option>
            ))}
          </select>
        </label>
        {lesson.hardSections?.map(([a, b]) => (
          <button
            key={`${a}-${b}`}
            type="button"
            className={`btn chip${same(a, b) ? ' checked' : ''}`}
            aria-pressed={same(a, b)}
            onClick={() => set({ from: a, to: b })}
          >
            Đoạn khó ô {a}–{b}
          </button>
        ))}
        <button
          type="button"
          className={`btn chip${same(first, last) ? ' checked' : ''}`}
          aria-pressed={same(first, last)}
          onClick={() => set({ from: first, to: last })}
        >
          Cả bài
        </button>
      </div>
      <label className="switch">
        <input type="checkbox" checked={countIn} onChange={(e) => onCountIn(e.target.checked)} />
        <span>Đếm vào giữa các vòng</span>
        <small>{countIn ? 'Hết đoạn thì đếm 1 ô rồi mới vào vòng sau.' : 'Hết đoạn là vào vòng sau ngay.'}</small>
      </label>
      <p className="hint">
        Lặp mãi tới khi bấm Dừng. Có điểm từng vòng, không lưu điểm cao.
        {hasJumps && ' Dấu lặp và D.C. trong đoạn được bỏ qua: các ô chơi thẳng theo thứ tự in.'}
      </p>
    </fieldset>
  );
}
