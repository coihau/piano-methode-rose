import { getLevel, hasNotes, lessonsOfGroup, writtenMeasureCount } from '../../data/index.ts';
import { getBestScore } from '../../storage/storage.ts';
import { href } from '../router.ts';
import { NotFound } from './NotFound.tsx';

export function LessonSelect({ level }: { level: number }) {
  const lv = getLevel(level);
  if (!lv || !lv.available || !lv.groups) return <NotFound />;

  return (
    <main className="page">
      <a className="back" href={href.levels()}>
        Các trình độ
      </a>
      <h1 className="page-title">{lv.title}</h1>

      <div className="groups">
        {lv.groups.map((g) => (
          <section key={g.id} className="group">
            <h2 className="group-title">
              {g.title}
              <span className="group-pages">
                trang {g.pages[0]}–{g.pages[1]}
              </span>
            </h2>
            <ul className="lesson-list">
              {lessonsOfGroup(level, g).map((l) => {
                const best = getBestScore(l.id, 'both');
                const ready = hasNotes(l);
                return (
                  <li key={l.id}>
                    <a className="lesson-row" href={href.setup(l.id)}>
                      <span className="lesson-ref">
                        {l.page}-{l.label ?? l.number}
                      </span>
                      <span className="lesson-main">
                        <span className="lesson-title">
                          {l.title}
                          {l.subtitle && <span className="lesson-subtitle"> — {l.subtitle}</span>}
                        </span>
                        <span className="lesson-meta">
                          {l.kind === 'duet' && <span className="badge">2 người đàn</span>}
                          {l.kind === 'scale' && <span className="badge">Âm giai</span>}
                          Nhịp {l.time}, {writtenMeasureCount(l)} ô{l.pickupBeats ? ' và ô lấy đà' : ''},{' '}
                          {l.staves === 'single' ? 'khuông đơn' : 'khuông đôi'}
                          {!ready && <span className="badge">Đang chép nốt</span>}
                        </span>
                      </span>
                      <span className="lesson-score" title="Điểm cao nhất (cả hai tay)">
                        {best ?? '–'}
                      </span>
                    </a>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </main>
  );
}
