import type { RoundScore } from '../../play/session.ts';

type Props = {
  rounds: readonly RoundScore[];
  /** Đã bấm Dừng: hiện tổng kết và các nút. */
  stopped: boolean;
  onAgain: () => void;
  onTempoMode: () => void;
  onSetup: () => void;
};

/** Danh sách điểm các vòng lặp đoạn (vòng mới nhất ở cuối, chỉ giữ 12 vòng gần nhất cho gọn). */
function RoundList({ rounds }: { rounds: readonly RoundScore[] }) {
  const last = rounds[rounds.length - 1];
  return (
    <ol className="round-list">
      {rounds.slice(-12).map((r) => (
        <li key={r.round} className={r === last ? 'last' : undefined}>
          <span>Vòng {r.round}</span>
          <b>{r.summary.score}</b>
        </li>
      ))}
    </ol>
  );
}

/** Lặp đoạn: điểm từng vòng trên màn chơi; bấm Dừng thì tổng kết. Không lưu điểm cao. */
export function LoopRounds({ rounds, stopped, onAgain, onTempoMode, onSetup }: Props) {
  const scores = rounds.map((r) => r.summary.score);
  const best = scores.length ? Math.max(...scores) : null;
  const avg = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null;

  if (!stopped) {
    return (
      <div className="loop-rounds" aria-live="polite">
        {rounds.length ? <RoundList rounds={rounds} /> : <span className="hint">Điểm từng vòng hiện ở đây.</span>}
      </div>
    );
  }
  return (
    <section className="results loop-results" aria-label="Kết quả lặp đoạn">
      <div className="results-score">
        <span className="score-value">{best ?? '–'}</span>
        <span className="score-label">{rounds.length ? `điểm cao nhất trong ${rounds.length} vòng` : 'chưa xong vòng nào'}</span>
      </div>
      <p className="wait-summary">
        {avg !== null ? `Trung bình ${avg} điểm. ` : ''}Điểm lặp đoạn không tính vào điểm cao nhất của bài.
      </p>
      <div className="results-side">
        <div className="results-actions">
          <button type="button" className="btn primary" onClick={onAgain}>
            Lặp tiếp
          </button>
          <button type="button" className="btn" onClick={onTempoMode}>
            Tập cả bài theo tempo
          </button>
          <button type="button" className="btn" onClick={onSetup}>
            Đổi đoạn
          </button>
        </div>
      </div>
      {rounds.length > 0 && (
        <div className="loop-rounds in-results">
          <RoundList rounds={rounds} />
        </div>
      )}
    </section>
  );
}
