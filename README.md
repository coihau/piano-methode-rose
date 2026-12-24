# Học piano theo Methode Rose

Web app tĩnh để tập đàn theo sách Methode Rose (bản THAIKEYBOARD). Bạn nối đàn với máy tính qua cáp USB (MIDI), chọn bài rồi đàn theo sheet nhạc. App chấm điểm và đánh dấu lỗi ngay trên sheet. Hiện app có đủ toàn bộ sách: 2 bài trình diễn (trang 6–9), 6 trình độ (trang 11–65) và các âm giai trưởng/thứ (trang 62, 64, 65), tổng 264 bài.

App chỉ hỗ trợ Chrome và Edge trên máy tính Windows.

## Nối đàn trên Windows

1. Cắm đàn vào máy tính bằng cáp USB (cổng "USB to Host" trên đàn). Windows tự nhận driver; một số đàn cần driver của hãng.
2. Mở app bằng Chrome hoặc Edge, bấm nút trạng thái đàn ở góc phải trên cùng, cho phép trình duyệt dùng thiết bị MIDI, rồi chọn đàn.
3. Vào "Kiểm tra đàn", bấm Đô giữa để chắc đàn không bị dịch quãng tám. Sau đó cân chỉnh độ trễ.
4. Nếu không mở được cổng, đóng các phần mềm khác đang dùng đàn (DAW, app học đàn khác) rồi thử lại.

## Chạy trên máy

Cần Node.js 20.19 trở lên.

```sh
npm install
npm run dev      # mở http://localhost:5173/piano-methode-rose/
npm test         # chạy unit test
npm run build    # tạo bản build trong dist/
```

Web MIDI chỉ chạy trên `localhost` hoặc HTTPS. Khi chưa có đàn, bật "Dùng bàn phím máy tính thay đàn" ở nút trạng thái đàn (góc phải trên cùng):

- Hàng Z–M (thêm S D G H J cho phím đen) là một quãng tám.
- Hàng Q–U (thêm 2 3 5 6 7 cho phím đen) là quãng tám kế tiếp.
- Phím `[` và `]` dịch xuống/lên một quãng tám.

Màn "Kiểm tra đàn" (`#/midi-test`) có khuông nhạc đôi: mỗi phím bấm hiện thành một nốt, kèm tên nốt. Nốt từ Đô4 trở lên nằm ở khuông Sol, thấp hơn nằm ở khuông Fa. Các phím bấm cùng lúc thành hợp âm. Bàn phím ảo trên màn này bấm được bằng chuột hoặc cảm ứng (chạm nhiều ngón, vuốt qua các phím) và luôn có tiếng. Bước kiểm tra Đô giữa chỉ tính phím bấm từ đàn hoặc bàn phím máy tính.

Nút "Các bài" ở màn thiết lập và màn chơi mở panel danh sách bài cùng trình độ để chuyển nhanh. Ở màn chơi, mở panel thì bài đang chơi tạm dừng; chọn bài khác thì bài đó bắt đầu ngay với thiết lập hiện tại.

Các chế độ ở màn Thiết lập:

- **Theo tempo** (có chấm điểm): sheet chạy đều theo tempo, đánh sai hay lỡ vẫn chạy tiếp.
- **Chờ đúng nốt:** con trỏ đứng chờ tới khi bạn bấm đủ nốt, chỉ đếm số lần bấm sai.
- **Lặp đoạn:** chọn ô đầu, ô cuối, hoặc chọn nhanh "đoạn khó" (các cung nét đứt trong sách). App lặp đoạn đó tới khi bấm Dừng và hiện điểm từng vòng. Nút "Luyện đoạn sai" ở màn Kết quả mở chế độ này với đúng các ô có lỗi.
- **Nghe mẫu:** app đánh bài ở tempo đã chọn, nốt sáng theo con trỏ. Có thể gửi ra MIDI Out để đàn tự phát tiếng.

Khi tập riêng một tay, app đánh thay tay kia; công tắc "Phát tiếng tay app đánh thay" cho tắt tiếng tay đó. Bàn phím gợi ý dưới sheet tô phím sắp bấm theo tay (xanh dương: tay phải, cam: tay trái) kèm số ngón. Công tắc "Tempo tăng dần" cho bắt đầu ở 60% tempo gợi ý và tự tăng 5% mỗi lần đạt từ 90 điểm.

Với bài hai người đàn (trình độ 1), app đánh phần "Thầy" làm đệm còn bạn đánh phần "Trò" và chỉ phần Trò được chấm. Các bài âm giai (trang 62, 64, 65) hiển thị ở trình độ 6. Sheet vẽ được các ký hiệu của sách: hợp âm, hai bè, đổi khóa/giọng/nhịp giữa bài, dấu nối, liên ba, nốt hoa mỹ, cường độ, hairpin, khung volta, segno/coda, lặp nhiều lần.

Màn "Cân chỉnh độ trễ" (`#/can-chinh`, mở từ màn Kiểm tra đàn) phát 16 tiếng click, bạn bấm phím bất kỳ theo click. App bỏ 4 click đầu và các lần lệch hẳn, lấy trung vị làm độ lệch rồi trừ vào khi chấm. Nên cân chỉnh bằng đúng thiết bị bạn dùng để chơi.

Trang "Luyện đọc nốt" (`#/doc-not`) hiện từng nốt trên khuông Sol hoặc Fa trong tầm trình độ 3; bấm đúng phím đó (đúng cả quãng tám) trên đàn, bàn phím máy tính hoặc bàn phím ảo. Mỗi lượt 20 nốt, có tính thời gian và lưu kỷ lục.

## Đối chiếu nốt với sách (chỉ lúc phát triển)

Cần Python 3 với `pypdf`, `pillow` và `numpy`, cùng file sách ở `source/METHODE_ROSE_-_FULL_-_THAIKEYBOARD.pdf`.

```sh
python tools/extract_pages.py   # trích ảnh gốc trang 11 và 26–33 ra source/pages/
python tools/crop_systems.py    # cắt từng dòng nhạc ra source/crops/ (kèm manifest.json)
npm run dev                     # mở http://localhost:5173/piano-methode-rose/#/proof
```

Trang `#/proof` hiện ảnh cắt từ sách ở trên và sheet do app vẽ ở dưới, có nút nghe. Trang này và các ảnh cắt không có trong bản build.

## Thêm bài hoặc trình độ mới

- **Thêm bài:** tạo file JSON trong `src/data/level<N>/` theo kiểu `Lesson` ở `src/data/types.ts`. Cú pháp nốt ghi ở đầu `src/engine/notation.ts`, đặc tả dữ liệu v2 ở `docs/DU-LIEU-V2.md`, ví dụ `C5/q@1`, `(D5/q … E5/q)`, `R/m`, `C4+E4+G4/q@1+3+5`, `3{C5/8 D5/8 E5/8}`. Luôn ghi cao độ thực sự vang lên: bài có Fa# ở hóa biểu vẫn ghi `F#4`.
- **Thêm trình độ:** thêm mục vào `src/data/levels.json` với `available: true` và các nhóm trang, rồi thêm thư mục `level<N>/`.
- Chạy `npm test`: `src/data/lessons.test.ts` kiểm tra mọi bài theo hợp đồng dữ liệu v2 (mỗi ô đủ số phách từng bè, cao độ trong tầm A0–C8, số ngón 1–5, hợp âm không trùng nốt, dấu nối/luyến khớp, id đúng quy ước), còn `src/data/catalog.test.ts` đối chiếu bảng 29 bài trình độ 3 và các bảng danh mục trong `.work/notes/T*.md` nếu có. Test không bắt được nốt sai cao độ, nên soát bằng trang `#/proof`.

## Deploy

Mỗi lần push lên nhánh `main`, GitHub Actions chạy test, build rồi đăng lên GitHub Pages (`.github/workflows/deploy.yml`). Đường dẫn gốc `base` của Vite là `/piano-methode-rose/`, trùng tên repo. Nếu đổi tên repo thì sửa `REPO_BASE` trong `vite.config.ts`.

## Cấu trúc mã

| Thư mục | Nội dung |
|---|---|
| `src/data/` | Dữ liệu bài học: mỗi bài một file JSON, danh sách trình độ trong `levels.json` |
| `src/engine/` | Bộ máy thời gian và chấm điểm, viết bằng TypeScript thuần, có unit test |
| `src/midi/` | Web MIDI, giả lập bàn phím, chuyển byte MIDI thành sự kiện nốt |
| `src/audio/` | Web Audio: mẫu piano, tiếng metronome |
| `src/ui/` | Giao diện React |

Sách gốc (`source/`) và mọi ảnh cắt từ sách không được đưa lên GitHub.

## Ghi công

Tiếng piano dùng bộ mẫu [Salamander Grand Piano V3](https://archive.org/details/SalamanderGrandPianoV3) của Alexander Holm, giấy phép [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). Bản mp3 lấy từ bộ mẫu của Tone.js, không chỉnh sửa.
