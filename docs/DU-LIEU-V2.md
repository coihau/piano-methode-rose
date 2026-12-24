# Dữ liệu bài học, phiên bản 2 (cho toàn bộ sách)

Tài liệu này là **hợp đồng chung** giữa người chép nốt và người viết bộ máy/bộ vẽ. Mọi thứ của phiên bản 1
(trình độ 3, xem đầu `src/engine/notation.ts`) vẫn đúng y nguyên; phiên bản 2 chỉ **thêm**. 29 bài trình độ 3
không phải sửa.

Gặp ký hiệu trong sách mà tài liệu này chưa có cách ghi: chép gần đúng nhất có thể (để bài vẫn chơi được), và ghi
rõ vào ghi chú (trang, bài, ô, tay, ký hiệu gì). Không tự đặt cú pháp mới.

## 1. Bố cục sách và mã bài

| Phần | Trang PDF | `level` |
|---|---|---|
| Bài trình diễn (Romance; Ánh trăng nói hộ lòng tôi) | 6–9 | 0 |
| Trình độ 1 | 11–17 | 1 |
| Trình độ 2 | 18–25 | 2 |
| Trình độ 3 (đã xong) | 26–33 | 3 |
| Trình độ 4 | 34–45 | 4 |
| Trình độ 5 | 46–55 | 5 |
| Trình độ 6 (gồm các trang âm giai 62, 64, 65) | 56–65 | 6 |

- File: `src/data/level<N>/<id>.json`, `id = "l<N>-p<trang 2 chữ số>-<số thứ tự 2 chữ số>"`, ví dụ `l1-p11-01`,
  `l0-p06-01`, `l4-p34-03`.
- `number` là số in trong sách. Nếu sách không đánh số hoặc trùng số trên một trang (ví dụ bài A, B, C ở trang 34),
  đánh số thứ tự theo vị trí trên trang và ghi nhãn sách vào `label` (`"A"`, `"1A"`…).
- Một bài vắt qua hai trang (ví dụ Romance trang 6–7): `page` là trang bắt đầu, thêm `pageEnd`.

## 2. Trường mới của bài (`Lesson`)

```ts
type Clef = 'treble' | 'bass';
type Key =  // tên hóa biểu, giọng thứ dùng chung hóa biểu với giọng trưởng tương ứng
  | 'C' | 'G' | 'D' | 'A' | 'E' | 'B' | 'F#' | 'C#' | 'F' | 'Bb' | 'Eb' | 'Ab' | 'Db' | 'Gb' | 'Cb'
  | 'Am' | 'Em' | 'Bm' | 'F#m' | 'C#m' | 'G#m' | 'D#m' | 'A#m' | 'Dm' | 'Gm' | 'Cm' | 'Fm' | 'Bbm' | 'Ebm' | 'Abm';
type TimeSig = '2/4' | '3/4' | '4/4' | '5/4' | '6/4' | '2/2' | '3/2' | '3/8' | '6/8' | '9/8' | '12/8';

type Lesson = {
  // …mọi trường cũ (id, level, page, number, title, time, timeSymbol, key, staves, pickupBeats, defaultBpm,
  //    measures, systemBreaks, repeatStart, repeatEnd, fine, daCapo, hardSections, expression)
  key: Key;
  time: TimeSig;
  timeSymbol?: 'C' | 'C|';         // C = 4/4, C gạch = 2/2
  hideTimeSig?: boolean;            // sách không in số chỉ nhịp (vẫn tính phách theo `time`)
  hideBarlines?: boolean;           // sách không kẻ vạch nhịp giữa các ô (trang 11); vẫn chia ô để chấm
  label?: string;                   // nhãn in trong sách nếu khác `number`
  pageEnd?: number;
  subtitle?: string;                // tên tiếng Việt in dưới tên bài, nếu không gộp vào title
  section?: string;                 // tiêu đề mục trên trang: "Bài tập về tiết tấu", "Vị trí Sol", "Nốt ngân dài"…
  kind?: 'exercise' | 'piece' | 'scale' | 'duet';
  tip?: string;                     // ô lời khuyên in cuối trang ("Hãy nhấn thật sâu các phím đàn")
  pulse?: 'q' | '8' | 'q.' | 'h';   // đơn vị phách của metronome/đếm. Mặc định: x/4 → 'q', x/8 → '8', 2/2 và 3/2 → 'h'
  defaultBpm: number;               // tính theo đơn vị `pulse` (bài cũ: nốt đen)
  clefs?: { rh?: Clef; lh?: Clef }; // khóa đầu bài. Mặc định khuông đôi Sol/Fa, khuông đơn Sol
  single?: SingleMap;               // khuông đơn: tay nào đánh, lệch bao nhiêu nửa cung so với nốt viết
  repeatTimes?: Record<string, number>; // số lần chơi đoạn lặp, khóa là ô có dấu kết lặp: {"4": 4} = "4 lần"
  volta?: { measures: number[]; passes: number[] }[]; // khung 1., 2.: [{measures:[7],passes:[1]},{measures:[8],passes:[2]}]
  segno?: number;                   // dấu 𝄋 ở đầu ô này
  dalSegno?: number;                // "D.S." ở cuối ô này (quay về segno, tới FIN/Fine là hết)
  toCoda?: number;                  // "al Coda": ở lượt sau D.S./D.C., cuối ô này nhảy tới `coda`
  coda?: number;                    // ô bắt đầu đoạn Coda
  partialLastBeats?: number;        // ô cuối thiếu phách (bù cho ô lấy đà)
  hardSections?: ([number, number] | [number, number, number])[]; // phần tử 3 = số lần ghi trên cung nét đứt
  hairpins?: Hairpin[];
  duet?: DuetPart;                  // bản cho 2 người đàn: phần của Thầy, app đánh
};

type SingleMap = { rh: number | null; lh: number | null };
// Mặc định (không ghi) = { rh: 0, lh: -12 } và người dùng chỉnh được tay trái thấp 1 hay 2 quãng tám.
// Ví dụ khuông đơn khóa Fa, "tay trái đánh nốt ghi, tay phải cao hơn một quãng 8": { rh: 12, lh: 0 }.
// Bài tập chỉ một tay: { rh: 0, lh: null }.

type Hairpin = { staff: 'rh' | 'lh'; type: 'cresc' | 'dim'; from: [number, number]; to: [number, number] };
// from/to = [ô, phách tính từ 0 trong ô, đơn vị nốt đen]

type DuetPart = {
  label?: string;                   // "Thầy"
  studentLabel?: string;            // "Trò"
  staves: 'single' | 'grand';
  clefs?: { rh?: Clef; lh?: Clef };
  measures: { rh: string; lh?: string; rh2?: string; lh2?: string }[]; // song song 1–1 với measures của bài
};
```

### Trường mới của ô (`Measure`)

```ts
type Measure = {
  rh: string;
  lh?: string;
  rh2?: string;   // bè thứ hai trên cùng khuông (đuôi nốt quay xuống); bè `rh` đuôi quay lên
  lh2?: string;
  text?: { rh?: string; lh?: string };      // như cũ
  clef?: { rh?: Clef; lh?: Clef };          // đổi khóa ở đầu ô này
  key?: Key;                                // đổi hóa biểu ở đầu ô này
  time?: TimeSig;                           // đổi nhịp ở đầu ô này
  single?: SingleMap;                       // khuông đơn: đổi tay từ ô này (vd. "Riêng tay phải") tới khi đổi lại
  marks?: Mark[];
  bar?: 'double';                           // vạch kép mảnh ở cuối ô này (không phải dấu lặp)
};

type Mark = { staff?: 'rh' | 'lh'; beat?: number; text: string };
// text: 'pp' | 'p' | 'mp' | 'mf' | 'f' | 'ff' | 'sf' (vẽ kiểu cường độ) hoặc chữ bất kỳ ('rall.', 'cresc.', 'a tempo', 'chậm lại')
```

Khi có `rh2`/`lh2`, mỗi bè phải đủ số phách của ô; chỗ bè không có nốt ghi dấu lặng ẩn `S/…` (xem dưới).

## 3. Cú pháp nốt (mở rộng)

Thứ tự trong một nốt: `[mở luyến (][đầu chùm liên ba 3{]` **cao độ** `/` **trường độ** `[cờ]` `[@ngón]`
`[} đóng liên ba][) đóng luyến][~ dấu nối]`.

| Viết | Nghĩa |
|---|---|
| `w. w h. h q. q 8. 8 16. 16 32` | Trường độ: tròn chấm, tròn, trắng chấm, trắng, đen chấm, đen, móc đơn chấm, móc đơn, móc kép chấm, móc kép, móc ba |
| `R/8`, `R/16`, `R/q.` … | Dấu lặng mọi trường độ; `R/m` vẫn là lặng cả ô |
| `S/q`, `S/h`… | Lặng **ẩn** (không vẽ, không chơi), dùng để lấp chỗ ở bè bất kỳ (`rh`, `lh`, `rh2`, `lh2`) |
| `C4+E4+G4/q` | Hợp âm (nhiều nốt cùng lúc, cùng trường độ, cùng một tay) |
| `C4+E4+G4/q@1+3+5` | Số ngón cho từng nốt hợp âm, theo thứ tự cao độ đã viết; bỏ trống được: `@1++5` |
| `C5/q@1|5`, `C4+E4/q@1+3|5+3` | Khuông đơn: ngón tay phải `|` ngón tay trái |
| `C5/h~ C5/q` | Dấu nối (tie): `~` cuối nốt nối mọi cao độ của nốt này với cùng cao độ ở nốt kế tiếp **của cùng bè**, kể cả qua vạch nhịp. Nốt được nối tới không phải bấm lại |
| `3{C5/8 D5/8 E5/8}` | Liên ba: 3 nốt trong thời gian của 2 (ghi trường độ như in) |
| `%bass`, `%treble` | Đổi khóa **giữa ô** trên khuông này, đứng trước nốt đầu tiên viết theo khóa mới (đổi ở đầu ô thì dùng `clef` của ô) |
| `gD5/8 C5/q` | Nốt hoa mỹ (appoggiatura nhỏ) đứng trước nốt sau nó; không tính phách, không chấm |
| Cờ sau trường độ: `!` | Dấu hóa nhắc (vẽ trong ngoặc) — như cũ |
| `>` | Dấu nhấn |
| `*` | Staccato (chấm trên/dưới đầu nốt) |
| `^` | Dấu mắt ngỗng (fermata) |
| `_` | Tenuto (gạch ngang) |

Ví dụ: `(E5/8@3 D5/8 C5/q>) G4/q*`, `C4+E4+G4/h.^`, `R/8 3{G4/8@1 A4/8 B4/8}`.

Cao độ luôn là **cao độ thực sự vang lên** (bài giọng Fa vẫn ghi `Bb4`, bài có dấu bình ghi cao độ sau khi bình).
Dấu hóa trong ô có hiệu lực tới hết ô; người chép chỉ cần ghi đúng cao độ, bộ vẽ tự quyết vẽ dấu thăng/giáng/bình.

## 3b. Đơn vị phách

`pickupBeats`, `partialLastBeats`, `beat` trong `marks`, `from`/`to` trong `hairpins` đều tính theo **nốt đen**
(6/8 lấy đà một móc đơn = `0.5`, lấy đà ba móc đơn = `1.5`). Chỉ `defaultBpm` tính theo `pulse`.

Bài có ô lấy đà và dấu lặp quay về đầu bài (không có `repeatStart`): lượt lặp chơi lại cả ô lấy đà.

## 4. Khuông đơn và bài một tay

- Khuông đơn có số ngón trên và dưới (trình độ 1–3): như cũ, tay trái thấp hơn một quãng tám (người dùng chỉnh được).
- Chỉ có số ngón một phía, hoặc sách ghi "tay phải"/"riêng tay phải": `single: { "rh": 0, "lh": null }`.
- Khuông đơn khóa Fa cho tay trái (trang 17): `"clefs": {"rh": "bass"}, "single": {"rh": 12, "lh": 0}` (khuông đơn dùng
  khóa `rh` làm khóa của khuông duy nhất).
- Một dòng đổi từ "Riêng tay phải" sang "Riêng tay trái" (và đổi khóa): ghi `single` và `clef` ở ô đổi.

## 5. Bản cho 2 người đàn (trình độ 1)

Phần "Trò" là bài chính (`measures`), phần "Thầy" đặt trong `duet`. App đánh phần Thầy làm đệm, không chấm.
`kind: "duet"`. Nếu sách ghi "Tay phải đàn ở quãng tám trên", ghi cao độ thực sự vang lên và chép nguyên câu đó vào
`expression`.

## 6. Âm giai (trang 62, 64, 65)

Mỗi âm giai là một bài (`kind: "scale"`), khuông đôi, ghi đủ hai tay với số ngón như sách. Tên: "Đô trưởng",
"La thứ"… Giọng thứ hòa thanh hay giai điệu: chép đúng nốt in.

## 7. Ngắt dòng

`systemBreaks` như cũ (số ô mỗi dòng, không tính ô lấy đà). Một dòng nhạc trong sách chứa **hai bài** (ví dụ trang
36 bài 1 và 2 chung dòng) thì mỗi bài có `systemBreaks` riêng theo phần của nó.

## 8. Kiểm tra tự động (sẽ có trong `npm test`)

- Mỗi ô, mỗi bè: tổng trường độ đúng số phách của ô (trừ ô lấy đà và `partialLastBeats`).
- Cao độ trong tầm A0–C8; số ngón 1–5; hợp âm không trùng nốt.
- Bài giọng có hóa biểu: nốt "trái hóa biểu" phải có lý do (test chỉ cảnh báo).
- Dấu nối `~` phải có nốt kế tiếp cùng cao độ.
- Mỗi bài đủ ô theo `systemBreaks`; id đúng quy ước; không trùng id.
