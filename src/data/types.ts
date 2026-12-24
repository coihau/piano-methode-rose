// Định dạng dữ liệu bài học (đặc tả mục 9, phiên bản 2: docs/DU-LIEU-V2.md). Phiên bản 2 chỉ thêm trường,
// 29 bài trình độ 3 (phiên bản 1) vẫn đúng y nguyên.

export type TimeSig = '2/4' | '3/4' | '4/4' | '5/4' | '6/4' | '2/2' | '3/2' | '3/8' | '6/8' | '9/8' | '12/8';
/** Tên hóa biểu; giọng thứ dùng chung hóa biểu với giọng trưởng tương ứng. */
export type Key =
  | 'C'
  | 'G'
  | 'D'
  | 'A'
  | 'E'
  | 'B'
  | 'F#'
  | 'C#'
  | 'F'
  | 'Bb'
  | 'Eb'
  | 'Ab'
  | 'Db'
  | 'Gb'
  | 'Cb'
  | 'Am'
  | 'Em'
  | 'Bm'
  | 'F#m'
  | 'C#m'
  | 'G#m'
  | 'D#m'
  | 'A#m'
  | 'Dm'
  | 'Gm'
  | 'Cm'
  | 'Fm'
  | 'Bbm'
  | 'Ebm'
  | 'Abm';
/** Tên cũ (phiên bản 1). */
export type KeySig = Key;
export type Staves = 'single' | 'grand';
export type Clef = 'treble' | 'bass';
/** Đơn vị phách của metronome và tiếng đếm: đen, móc đơn, đen chấm, trắng. */
export type Pulse = 'q' | '8' | 'q.' | 'h';

export type MeasureText = { rh?: string; lh?: string };

/**
 * Khuông đơn: tay nào đánh và lệch bao nhiêu nửa cung so với nốt viết; null = tay đó không chơi.
 * Mặc định (không ghi) = { rh: 0, lh: -12 }, người dùng chỉnh được tay trái thấp 1 hay 2 quãng tám.
 */
export type SingleMap = { rh: number | null; lh: number | null };

/** Chữ hoặc ký hiệu cường độ gắn vào ô: 'pp' 'p' 'mp' 'mf' 'f' 'ff' 'sf' hoặc chữ bất kỳ ('rall.', 'a tempo'…). */
export type Mark = { staff?: 'rh' | 'lh'; beat?: number; text: string };

export type Measure = {
  rh: string;
  lh?: string; // khuông đơn chỉ dùng rh
  rh2?: string; // bè thứ hai trên cùng khuông (đuôi nốt quay xuống); bè `rh` đuôi quay lên
  lh2?: string;
  text?: MeasureText; // chữ chỉ dẫn in trong sách ("nhấc tay", "Vị trí Sol"…), chỉ để hiển thị
  clef?: { rh?: Clef; lh?: Clef }; // đổi khóa ở đầu ô này
  key?: Key; // đổi hóa biểu ở đầu ô này
  time?: TimeSig; // đổi nhịp ở đầu ô này
  single?: SingleMap; // khuông đơn: đổi tay từ ô này tới khi đổi lại
  marks?: Mark[];
  bar?: 'double'; // vạch kép mảnh ở cuối ô này (không phải dấu lặp)
};

/** Dấu crescendo/diminuendo hình nêm. from/to = [ô, phách tính từ 0 trong ô, đơn vị nốt đen]. */
export type Hairpin = { staff: 'rh' | 'lh'; type: 'cresc' | 'dim'; from: [number, number]; to: [number, number] };

export type DuetMeasure = { rh: string; lh?: string; rh2?: string; lh2?: string };

/** Bản cho 2 người đàn: phần của Thầy, app đánh làm đệm, không chấm. */
export type DuetPart = {
  label?: string; // "Thầy"
  studentLabel?: string; // "Trò"
  staves: Staves;
  clefs?: { rh?: Clef; lh?: Clef };
  measures: DuetMeasure[]; // song song 1–1 với measures của bài
};

export type Volta = { measures: number[]; passes: number[] };

export type Lesson = {
  id: string; // "l3-p26-01"
  level: number;
  page: number;
  number: number;
  title: string;
  time: TimeSig;
  timeSymbol?: 'C' | 'C|'; // C = 4/4, C gạch = 2/2
  hideTimeSig?: boolean; // sách không in số chỉ nhịp (vẫn tính phách theo `time`)
  hideBarlines?: boolean; // sách không kẻ vạch nhịp giữa các ô; vẫn chia ô để chấm
  key: Key;
  staves: Staves;
  /** Có thì measures[0] là ô lấy đà ("ô 0"). Đơn vị nốt đen. */
  pickupBeats?: number;
  /** Tính theo đơn vị `pulse` (bài cũ: nốt đen). */
  defaultBpm: number;
  measures: Measure[];
  systemBreaks: number[]; // số ô nhịp trên mỗi dòng (không tính ô lấy đà)
  repeatStart?: number[]; // đánh số ô từ 1
  repeatEnd?: number[];
  fine?: number; // FIN ở cuối ô này
  daCapo?: number; // D.C. ở cuối ô này
  /** [ô đầu, ô cuối] hoặc [ô đầu, ô cuối, số lần ghi trên cung nét đứt]. */
  hardSections?: ([number, number] | [number, number, number])[];
  expression?: string; // tính chất in đầu bài, chỉ để hiển thị

  // ---- Phiên bản 2 ----
  label?: string; // nhãn in trong sách nếu khác `number` ("A", "1A"…)
  pageEnd?: number; // bài vắt qua hai trang
  subtitle?: string; // tên tiếng Việt in dưới tên bài
  section?: string; // tiêu đề mục trên trang
  kind?: 'exercise' | 'piece' | 'scale' | 'duet';
  tip?: string; // ô lời khuyên in cuối trang
  /** Mặc định: x/4 → 'q', x/8 → '8', 2/2 và 3/2 → 'h' (xem pulseOf). */
  pulse?: Pulse;
  /** Khóa đầu bài. Mặc định khuông đôi Sol/Fa, khuông đơn Sol (khuông đơn dùng khóa `rh`). */
  clefs?: { rh?: Clef; lh?: Clef };
  single?: SingleMap;
  /** Số lần chơi đoạn lặp, khóa là ô có dấu kết lặp: {"4": 4} = "4 lần". Mặc định 2. */
  repeatTimes?: Record<string, number>;
  /** Khung 1., 2.: [{measures:[7],passes:[1]},{measures:[8],passes:[2]}]. */
  volta?: Volta[];
  segno?: number; // dấu 𝄋 ở đầu ô này
  dalSegno?: number; // "D.S." ở cuối ô này (quay về segno, tới FIN là hết)
  toCoda?: number; // ở lượt sau D.S./D.C., cuối ô này nhảy tới `coda`
  coda?: number; // ô bắt đầu đoạn Coda
  /** Ô cuối thiếu phách (bù cho ô lấy đà). Đơn vị nốt đen. */
  partialLastBeats?: number;
  hairpins?: Hairpin[];
  duet?: DuetPart;
};

export type LessonGroup = {
  id: string;
  title: string;
  pages: [number, number];
  /** Chỉ lấy các bài có id này (dùng khi nhiều nhóm cùng khoảng trang). */
  ids?: string[];
  /** Chỉ lấy các bài có `section` này (dùng khi nhiều nhóm cùng khoảng trang). */
  sections?: string[];
};

export type Level = {
  level: number;
  title: string;
  pages?: [number, number];
  available: boolean;
  groups?: LessonGroup[];
};

export type Hand = 'both' | 'rh' | 'lh';
export type Difficulty = 'easy' | 'medium' | 'hard';
export type PlayMode = 'tempo' | 'wait' | 'loop' | 'listen';
