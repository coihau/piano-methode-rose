import { useEffect, useMemo, useState } from 'react';
import { hasNotes, nextLesson } from '../../data/index.ts';
import type { Hand, Lesson } from '../../data/types.ts';
import { errorSpan, type LoopRange } from '../../engine/loop.ts';
import { errorList, maxPass, pickResults } from '../../play/review.ts';
import type { SessionResult } from '../../play/session.ts';
import type { RampOutcome } from '../../play/tempo.ts';
import type { SheetFeedback } from '../../render/feedback.ts';
import { getBestScore } from '../../storage/storage.ts';
import { href, navigate } from '../router.ts';

type Props = {
  lesson: Lesson;
  result: SessionResult;
  feedback: SheetFeedback | null;
  hand: Hand;
  /** Kết quả tempo tăng dần (khi bật). */
  ramp: RampOutcome | null;
  onReplay: () => void;
  onShowMeasure: (measure: number) => void;
  /** Mở chế độ lặp đoạn với đoạn từ ô có lỗi đầu tiên tới ô có lỗi cuối cùng. */
  onPracticeErrors: (range: LoopRange) => void;
};

const pct = (x: number) => `${Math.round(x * 100)}%`;
const rangeName = ({ from, to }: LoopRange) =>
  from === to ? (from === 0 ? 'ô lấy đà' : `ô ${from}`) : `${from === 0 ? 'ô lấy đà' : `ô ${from}`} tới ô ${to}`;

function rampText({ bpm, target, next, passed }: RampOutcome): string {
  if (bpm >= target) return `Tempo tăng dần: bạn đã chơi ở tempo gợi ý của bài (${target}).`;
  if (next !== null && next >= target) return `Tempo tăng dần: đạt từ 90 điểm, lần sau chơi ở tempo gợi ý ${target}.`;
  if (next !== null) return `Tempo tăng dần: đạt từ 90 điểm, lần sau tăng lên ${next} (mục tiêu ${target}).`;
  return passed ? '' : `Tempo tăng dần: cần từ 90 điểm để tăng tempo. Lần sau vẫn chơi ở ${bpm}.`;
}

export function Results({ lesson, result, feedback, hand, ramp, onReplay, onShowMeasure, onPracticeErrors }: Props) {
  const { summary, timeline: tl, results, strays, strayBeats } = result;
  const passes = maxPass(tl);
  const [pass, setPass] = useState<number | 'worst'>('worst');
  const errors = useMemo(() => errorList(tl, results, strays, strayBeats), [tl, results, strays, strayBeats]);
  const errorRange = useMemo(() => errorSpan(errors.map((e) => e.measure)), [errors]);
  const best = getBestScore(lesson.id, hand);
  const next = nextLesson(lesson.id);

  // Vẽ lại đánh dấu trên sheet theo lượt đang xem.
  useEffect(() => {
    if (!feedback) return;
    feedback.clearAll();
    for (const { e, r } of pickResults(tl, results, pass)) feedback.showNote(e, r, strays);
  }, [feedback, tl, results, strays, pass]);

  return (
    <section className="results" aria-label="Kết quả">
      <div className="results-score">
        <span className="score-value">{summary.score}</span>
        <span className="score-label">
          điểm{best !== undefined && best === summary.score && summary.score > 0 ? ', điểm cao nhất của bạn' : ''}
        </span>
      </div>
      {ramp && rampText(ramp) && (
        <p className={`ramp-note${ramp.next !== null || ramp.bpm >= ramp.target ? ' up' : ''}`}>{rampText(ramp)}</p>
      )}
      <dl className="results-rates">
        <div>
          <dt>Cao độ</dt>
          <dd>{pct(summary.pitchRate)}</dd>
          <small>
            {summary.hits}/{summary.total} nốt đúng
          </small>
        </div>
        <div>
          <dt>Nhịp</dt>
          <dd>{pct(summary.rhythmRate)}</dd>
          <small>{summary.onTime} nốt đúng nhịp</small>
        </div>
        <div>
          <dt>Trường độ</dt>
          <dd>{pct(summary.durationRate)}</dd>
          <small>{summary.durationOk} nốt đủ trường độ</small>
        </div>
        <div>
          <dt>Nốt thừa</dt>
          <dd>{summary.extras}</dd>
          <small>mỗi nốt trừ 0,5</small>
        </div>
      </dl>

      <div className="results-side">
        {passes > 1 && (
          <div className="segmented small" role="radiogroup" aria-label="Xem lượt">
            {(['worst', ...Array.from({ length: passes }, (_, i) => i + 1)] as const).map((p) => (
              <button
                type="button"
                key={p}
                className={p === pass ? 'checked' : undefined}
                aria-pressed={p === pass}
                onClick={() => setPass(p)}
              >
                {p === 'worst' ? 'Lỗi tệ nhất' : `Lượt ${p}`}
              </button>
            ))}
          </div>
        )}
        <div className="results-actions">
          <button type="button" className="btn primary" onClick={onReplay}>
            Chơi lại
          </button>
          <button
            type="button"
            className="btn"
            disabled={!errorRange}
            title={errorRange ? `Lặp ${rangeName(errorRange)}` : 'Không có lỗi để luyện'}
            onClick={() => errorRange && onPracticeErrors(errorRange)}
          >
            Luyện đoạn sai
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

      {errors.length > 0 ? (
        <details className="error-list">
          <summary>{errors.length} lỗi, bấm vào lỗi để xem trên sheet</summary>
          <ul>
            {errors.map((err) => (
              <li key={err.key}>
                <button type="button" className="link plain" onClick={() => onShowMeasure(err.measure)}>
                  {err.text}
                  {passes > 1 ? ` (lượt ${err.pass})` : ''}
                </button>
              </li>
            ))}
          </ul>
        </details>
      ) : (
        <p className="no-errors">Không có lỗi nào.</p>
      )}
    </section>
  );
}
