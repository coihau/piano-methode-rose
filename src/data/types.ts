// Định dạng dữ liệu bài học (đặc tả mục 9) + hai trường hiển thị bổ sung.

export type TimeSig = '2/4' | '3/4' | '4/4';
export type KeySig = 'C' | 'G';
export type Staves = 'single' | 'grand';

export type MeasureText = { rh?: string; lh?: string };

export type Measure = {
  rh: string;
  lh?: string; // khuông đơn chỉ dùng rh
  text?: MeasureText; // chữ chỉ dẫn in trong sách ("nhấc tay", "Vị trí Sol"…), chỉ để hiển thị
};

export type Lesson = {
  id: string; // "l3-p26-01"
  level: number;
  page: number;
  number: number;
  title: string;
  time: TimeSig;
  timeSymbol?: 'C';
  key: KeySig;
  staves: Staves;
  pickupBeats?: number; // có thì measures[0] là ô lấy đà ("ô 0")
  defaultBpm: number;
  measures: Measure[];
  systemBreaks: number[]; // số ô nhịp trên mỗi dòng (không tính ô lấy đà)
  repeatStart?: number[]; // đánh số ô từ 1
  repeatEnd?: number[];
  fine?: number; // FIN ở cuối ô này
  daCapo?: number; // D.C. ở cuối ô này
  hardSections?: [number, number][];
  expression?: string; // tính chất in đầu bài, chỉ để hiển thị
};

export type LessonGroup = {
  id: string;
  title: string;
  pages: [number, number];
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
