import { getLesson } from '../../data/index.ts';
import { href } from '../router.ts';
import { NotFound } from './NotFound.tsx';

// Màn Chơi thật sẽ có ở giai đoạn 2.
export function PlayPlaceholder({ lessonId }: { lessonId: string }) {
  const lesson = getLesson(lessonId);
  if (!lesson) return <NotFound />;
  return (
    <main className="page narrow">
      <a className="back" href={href.setup(lesson.id)}>
        {lesson.title}
      </a>
      <h1 className="page-title">Màn chơi chưa sẵn sàng</h1>
      <p className="lede">Phần vẽ sheet, con trỏ và chấm điểm đang được làm.</p>
    </main>
  );
}
