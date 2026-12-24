import { hasNotes, nextLesson } from '../../data/index.ts';
import type { Lesson } from '../../data/types.ts';
import type { WaitResult } from '../../play/waitSession.ts';
import { href, navigate } from '../router.ts';

type Props = {
  lesson: Lesson;
  result: WaitResult;
  onReplay: () => void;
  /** Chuyển sang chế độ theo tempo và chơi lại. */
  onTempoMode: () => void;
  onShowMeasure: (measure: number) => void;
};

function duration(ms: number): string {
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s} giây` : `${Math.floor(s / 60)} phút ${s % 60} giây`;
}

/** Kết quả chế độ "Chờ đúng nốt": chỉ đếm số lần bấm sai, không chấm điểm, không lưu điểm cao. */
export function WaitResults({ lesson, result, onReplay, onTempoMode, onShowMeasure }: Props) {
  const next = nextLesson(lesson.id);
  const { wrong, notesWithErrors, total, ms, worst } = result;
  return (
    <section className="results wait-results" aria-label="Kết quả">
      <div className="results-score">
        <span className="score-value">{wrong}</span>
        <span className="score-label">lần bấm sai</span>
      </div>
      <p className="wait-summary">
        Xong bài sau {duration(ms)}. {notesWithErrors === 0 ? `Bấm đúng cả ${total} nốt ngay lần đầu.` : `${total - notesWithErrors}/${total} nốt bấm đúng ngay lần đầu.`}
        {wrong === 0 && ' Bạn có thể thử chế độ theo tempo.'}
      </p>
      <div className="results-side">
        <div className="results-actions">
          <button type="button" className="btn primary" onClick={onReplay}>
            Chơi lại
          </button>
          <button type="button" className="btn" onClick={onTempoMode}>
            Tập theo tempo
          </button>
          <button
            type="button"
            className="btn"
            disabled={!next || !hasNotes(next)}
            onClick={() => next && navigate(href.setup(next.id))}
          >
            Bài tiếp theo
          </button>
        </div>
      </div>
      {lesson.tip && <p className="lesson-tip">{lesson.tip}</p>}
      {worst.length > 0 && (
        <p className="wait-worst">
          Ô hay bấm sai:{' '}
          {worst.slice(0, 5).map((w, i) => (
            <span key={w.measure}>
              {i > 0 && ', '}
              <button type="button" className="link plain" onClick={() => onShowMeasure(w.measure)}>
                {w.measure === 0 ? 'ô lấy đà' : `ô ${w.measure}`} ({w.count} lần)
              </button>
            </span>
          ))}
        </p>
      )}
    </section>
  );
}
