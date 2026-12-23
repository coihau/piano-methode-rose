// Trang đối chiếu (chỉ có lúc dev): ảnh cắt từ sách ở trên, sheet app vẽ ở dưới, có nút nghe.
// Ảnh lấy từ source/crops/ qua middleware của Vite (xem vite.config.ts), không vào bản build.

import { useEffect, useState } from 'react';
import { getLesson, hasNotes, lessonsOfLevel } from '../../data/index.ts';
import { href } from '../router.ts';
import { SheetView } from '../components/SheetView.tsx';
import { ListenButton } from '../components/ListenButton.tsx';

type Crop = { file: string; page: number };

export default function Proof({ lessonId }: { lessonId?: string }) {
  const [manifest, setManifest] = useState<Record<string, Crop[]> | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch('/__crops/manifest.json')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then(setManifest)
      .catch(() => setError('Chưa có ảnh cắt. Chạy: python tools/extract_pages.py && python tools/crop_systems.py'));
  }, []);

  const ready = lessonsOfLevel(3).filter(hasNotes);
  const lesson = lessonId ? getLesson(lessonId) : undefined;

  return (
    <main className="page proof-page">
      <h1 className="page-title">Đối chiếu với sách</h1>
      <nav className="proof-nav">
        {ready.map((l) => (
          <a key={l.id} href={`#/proof/${l.id}`} className={l.id === lessonId ? 'current' : undefined}>
            {l.page}-{l.number}
          </a>
        ))}
      </nav>
      {error && <p className="lede">{error}</p>}
      {lesson && (
        <>
          <div className="proof-head">
            <h2>
              {lesson.page}-{lesson.number}. {lesson.title}
            </h2>
            <ListenButton lesson={lesson} />
            <a href={href.setup(lesson.id)}>Mở bài</a>
          </div>
          <div className="proof-crops">
            {manifest?.[lesson.id]?.map((c) => (
              <img key={c.file} src={`/__crops/${c.file}`} alt={`Ảnh sách trang ${c.page}`} />
            ))}
          </div>
          <SheetView lesson={lesson} />
        </>
      )}
    </main>
  );
}
