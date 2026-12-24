# Học piano theo Methode Rose

Web app tĩnh để tập đàn theo sách Methode Rose (bản THAIKEYBOARD). Bạn nối đàn với máy tính qua cáp USB (MIDI), chọn bài rồi đàn theo sheet nhạc. App chấm điểm và đánh dấu lỗi ngay trên sheet. Hiện app có trình độ 3 (trang 26–33, 29 bài).

App chỉ hỗ trợ Chrome và Edge trên máy tính Windows.

> README này sẽ được viết đầy đủ ở giai đoạn 5.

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

Ngoài chế độ theo tempo còn có chế độ "Chờ đúng nốt": con trỏ đứng chờ tới khi bạn bấm đủ nốt, chỉ đếm số lần bấm sai. Bàn phím gợi ý dưới sheet tô phím sắp bấm theo tay (xanh dương: tay phải, cam: tay trái) kèm số ngón. Công tắc "Tempo tăng dần" cho bắt đầu ở 60% tempo gợi ý và tự tăng 5% mỗi lần đạt từ 90 điểm.

Trang "Luyện đọc nốt" (`#/doc-not`) hiện từng nốt trên khuông Sol hoặc Fa trong tầm trình độ 3; bấm đúng phím đó (đúng cả quãng tám) trên đàn, bàn phím máy tính hoặc bàn phím ảo. Mỗi lượt 20 nốt, có tính thời gian và lưu kỷ lục.

## Đối chiếu nốt với sách (chỉ lúc phát triển)

Cần Python 3 với `pypdf`, `pillow` và `numpy`, cùng file sách ở `source/METHODE_ROSE_-_FULL_-_THAIKEYBOARD.pdf`.

```sh
python tools/extract_pages.py   # trích ảnh gốc trang 11 và 26–33 ra source/pages/
python tools/crop_systems.py    # cắt từng dòng nhạc ra source/crops/ (kèm manifest.json)
npm run dev                     # mở http://localhost:5173/piano-methode-rose/#/proof
```

Trang `#/proof` hiện ảnh cắt từ sách ở trên và sheet do app vẽ ở dưới, có nút nghe. Trang này và các ảnh cắt không có trong bản build.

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
