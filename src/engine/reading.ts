// Trò chơi luyện đọc nốt: hiện một nốt trên khuông, người chơi bấm đúng phím đó (đúng cả quãng tám).
// Nốt lấy trong tầm cao độ của trình độ 3 (Fa#2–La5).

export type ReadingClef = 'treble' | 'bass';
export type ReadingClefOption = ReadingClef | 'both';
export type ReadingOptions = { clef: ReadingClefOption; sharps: boolean };
export type ReadingQuestion = { midi: number; clef: ReadingClef };
export type ReadingVerdict = 'right' | 'octave' | 'wrong';
export type ReadingAnswer = ReadingQuestion & { wrongTries: number; ms: number };

/** Số câu mỗi lượt. */
export const READING_ROUND = 20;
/** Bấm sai chừng này lần thì hiện gợi ý tên nốt và phím. */
export const READING_HINT_AFTER = 2;

// Khóa Sol: Đô4–La5; khóa Fa: Sol2–Đô4. "Thêm Fa thăng" thêm các nốt Fa# trong tầm đó.
const NATURALS: Record<ReadingClef, number[]> = {
  treble: [60, 62, 64, 65, 67, 69, 71, 72, 74, 76, 77, 79, 81],
  bass: [43, 45, 47, 48, 50, 52, 53, 55, 57, 59, 60],
};
const F_SHARPS: Record<ReadingClef, number[]> = { treble: [66, 78], bass: [42, 54] };

export function readingPool(clef: ReadingClef, sharps: boolean): number[] {
  return [...NATURALS[clef], ...(sharps ? F_SHARPS[clef] : [])].sort((a, b) => a - b);
}

/** Câu hỏi mới, không lặp lại đúng nốt của câu trước. */
export function pickQuestion(
  opts: ReadingOptions,
  prev: ReadingQuestion | null,
  rand: () => number = Math.random,
): ReadingQuestion {
  const clef: ReadingClef = opts.clef === 'both' ? (rand() < 0.5 ? 'treble' : 'bass') : opts.clef;
  const pool = readingPool(clef, opts.sharps).filter((m) => !(prev && prev.midi === m && prev.clef === clef));
  return { midi: pool[Math.min(pool.length - 1, Math.floor(rand() * pool.length))], clef };
}

export function judgeReading(target: number, pressed: number): ReadingVerdict {
  if (pressed === target) return 'right';
  return (pressed - target) % 12 === 0 ? 'octave' : 'wrong';
}

export type ReadingSummary = {
  total: number;
  firstTry: number;
  avgMs: number;
  /** Nốt bấm sai, nhiều lần nhất trước. */
  missed: { midi: number; count: number }[];
};

export function summarizeReading(answers: readonly ReadingAnswer[]): ReadingSummary {
  const missed = new Map<number, number>();
  for (const a of answers) if (a.wrongTries) missed.set(a.midi, (missed.get(a.midi) ?? 0) + a.wrongTries);
  return {
    total: answers.length,
    firstTry: answers.filter((a) => a.wrongTries === 0).length,
    avgMs: answers.length ? answers.reduce((s, a) => s + a.ms, 0) / answers.length : 0,
    missed: [...missed].map(([midi, count]) => ({ midi, count })).sort((a, b) => b.count - a.count || a.midi - b.midi),
  };
}

/** Lượt `a` tốt hơn `b`: đúng ngay lần đầu nhiều hơn, bằng nhau thì nhanh hơn. */
export function betterReading(a: Pick<ReadingSummary, 'firstTry' | 'avgMs'>, b?: Pick<ReadingSummary, 'firstTry' | 'avgMs'>): boolean {
  if (!b) return true;
  return a.firstTry > b.firstTry || (a.firstTry === b.firstTry && a.avgMs < b.avgMs);
}
