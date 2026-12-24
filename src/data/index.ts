import type { Lesson, LessonGroup, Level } from './types.ts';
import levelsJson from './levels.json';

// Mỗi bài là một file JSON trong src/data/level<N>/. Thêm trình độ mới = thêm thư mục + mục trong levels.json.
const lessonModules = import.meta.glob<Lesson>('./level*/*.json', { eager: true, import: 'default' });

export const levels: Level[] = levelsJson as Level[];

export const lessons: Lesson[] = Object.values(lessonModules).sort(
  (a, b) => a.level - b.level || a.page - b.page || a.number - b.number,
);

const lessonById = new Map(lessons.map((l) => [l.id, l]));

export function getLevel(level: number): Level | undefined {
  return levels.find((l) => l.level === level);
}

export function getLesson(id: string): Lesson | undefined {
  return lessonById.get(id);
}

export function lessonsOfLevel(level: number): Lesson[] {
  return lessons.filter((l) => l.level === level);
}

export function lessonsOfGroup(level: number, group: LessonGroup): Lesson[] {
  const [from, to] = group.pages;
  const ids = group.ids ? new Set(group.ids) : null;
  const sections = group.sections ? new Set(group.sections) : null;
  return lessonsOfLevel(level).filter(
    (l) =>
      l.page >= from &&
      l.page <= to &&
      (!ids || ids.has(l.id)) &&
      (!sections || (l.section !== undefined && sections.has(l.section))),
  );
}

/** Số ô viết trong sách (không tính ô lấy đà). */
export function writtenMeasureCount(lesson: Lesson): number {
  return lesson.systemBreaks.reduce((a, b) => a + b, 0);
}

/** Bài đã có nốt (đã chép) hay chưa. */
export function hasNotes(lesson: Lesson): boolean {
  return lesson.measures.length > 0;
}

/** Bài tiếp theo trong cùng trình độ, nếu có. */
export function nextLesson(id: string): Lesson | undefined {
  const lesson = lessonById.get(id);
  if (!lesson) return undefined;
  const list = lessonsOfLevel(lesson.level);
  return list[list.indexOf(lesson) + 1];
}

/** Bài trước đó trong cùng trình độ, nếu có. */
export function prevLesson(id: string): Lesson | undefined {
  const lesson = lessonById.get(id);
  if (!lesson) return undefined;
  const list = lessonsOfLevel(lesson.level);
  return list[list.indexOf(lesson) - 1];
}
