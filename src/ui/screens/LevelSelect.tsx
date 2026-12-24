import { lessonsOfLevel, levels } from '../../data/index.ts';
import { href } from '../router.ts';

// Sáu trình độ đặt như sáu nốt đi lên trên khuông nhạc.
const LINE_GAP = 36;
const STAFF_TOP = 40;
const BOTTOM_LINE = STAFF_TOP + 4 * LINE_GAP;

export function LevelSelect() {
  return (
    <main className="page levels-page">
      <h1 className="page-title">Chọn trình độ</h1>
      <p className="lede">Mỗi trình độ là một phần của sách Methode Rose. Hiện app có đủ trình độ 0–6.</p>

      <div className="level-staff">
        <svg className="staff-lines" viewBox={`0 0 1000 ${BOTTOM_LINE + 40}`} preserveAspectRatio="none" aria-hidden="true">
          {[0, 1, 2, 3, 4].map((i) => (
            <line key={i} x1="0" x2="1000" y1={STAFF_TOP + i * LINE_GAP} y2={STAFF_TOP + i * LINE_GAP} />
          ))}
        </svg>
        <ol className="level-row">
          {levels.map((lv, i) => {
            const y = BOTTOM_LINE - i * (LINE_GAP / 2);
            const count = lessonsOfLevel(lv.level).length;
            const head = (
              <span className="level-head" style={{ top: y }} aria-hidden="true" />
            );
            const body = (
              <>
                {head}
                <span className="level-num">{lv.level}</span>
                <span className="level-name">{lv.title}</span>
                <span className="level-meta">
                  {lv.available && lv.pages ? `${count} bài, trang ${lv.pages[0]}–${lv.pages[1]}` : 'Sắp có'}
                </span>
              </>
            );
            return (
              <li key={lv.level} className={`level-item${lv.available ? ' available' : ''}`}>
                {lv.available ? (
                  <a href={href.level(lv.level)} className="level-link">
                    {body}
                  </a>
                ) : (
                  <div className="level-link" aria-disabled="true">
                    {body}
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      </div>
    </main>
  );
}
