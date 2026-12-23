import { useEffect, useMemo, useState } from 'react';
import { hasNotes, nextLesson } from '../../data/index.ts';
import type { Hand, Lesson } from '../../data/types.ts';
import { errorList, maxPass, pickResults, strayPass } from '../../play/review.ts';
import type { SessionResult } from '../../play/session.ts';
import type { SheetFeedback } from '../../render/feedback.ts';
import { getBestScore } from '../../storage/storage.ts';
import { href, navigate } from '../router.ts';

type Props = {
  lesson: Lesson;
  result: SessionResult;
  feedback: SheetFeedback | null;
  hand: Hand;
  onReplay: () => void;
  onShowMeasure: (measure: number) => void;
};

const pct = (x: number) => `${Math.round(x * 100)}%`;

export function Results({ lesson, result, feedback, hand, onReplay, onShowMeasure }: Props) {
  const { summary, timeline: tl, results, strays, strayBeats } = result;
  const passes = maxPass(tl);
  const [pass, setPass] = useState<number | 'worst'>('worst');
  const errors = useMemo(() => errorList(tl, results, strays, strayBeats), [tl, results, strays, strayBeats]);
  const best = getBestScore(lesson.id, hand);
  const next = nextLesson(lesson.id);

  // Vẽ lại đánh dấu trên sheet theo lượt đang xem.
  useEffect(() => {
    if (!feedback) return;
    feedback.clearAll();
    for (const { e, r } of pickResults(tl, results, pass)) feedback.showNote(e, r, strays);
    for (const s of strays) {
      const beat = strayBeats.get(s.id) ?? 0;
      if (pass !== 'worst' && strayPass(tl, beat) !== pass) continue;
      feedback.showStray(s, beat, s.pairedKey !== undefined ? tl.expected[s.pairedKey] : undefined);
    }
  }, [feedback, tl, results, strays, strayBeats, pass]);

  return (
    <section className="results" aria-label="Kết quả">
      <div className="results-score">
        <span className="score-value">{summary.score}</span>
        <span className="score-label">
          điểm{best !== undefined && best === summary.score && summary.score > 0 ? ', điểm cao nhất của bạn' : ''}
        </span>
      </div>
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
          <button type="button" className="btn" disabled title="Chế độ lặp đoạn có ở giai đoạn 3">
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
