# Những chỗ cần kiểm tra

Ghi lại mọi chỗ chưa chắc khi đọc sách. Mỗi mục ghi trang, bài, ô và tay (nếu có). Đánh dấu `[x]` khi đã chốt.

Soát nốt bằng trang đối chiếu `#/proof` (chạy `npm run dev`, cần ảnh cắt trong `source/crops/`, xem README).

## Giai đoạn 2: ba bài mẫu (đã chép ở độ phân giải đầy đủ và đọc lại lần hai)

- [ ] **26-1:** 8 ô khớp đúng ví dụ trong đặc tả, không có chỗ nghi ngờ.
- [ ] **26-4:** ô 1–8 khớp ví dụ trong đặc tả. Ô 9–16 chép mới:
  - Tay phải mỗi ô có một dấu luyến 3 nốt.
  - Tay trái ô 9–14 là nốt trắng (ngón 5) + nốt đen Sol3 (ngón 1).
  - Ô 15: Đô3 (ngón 5), Mi3, Đô3.
  - Ô 16: Sol3 trắng chấm (ngón 1).
- [ ] **33-2, dấu luyến tay trái:**
  - Ô 7 → ô 8, từ Fa3 tới Đô3.
  - Ô 11 → ô 12, từ Fa3 tới Sol3.
  - Ô 15 → ô 16, từ Fa3 tới Đô3, nốt thứ 3.
  - Ô 16 → ô 17, từ Sol3 tới Đô3.
  - Ô 17 → ô 19, từ Sol3 tới Mi3.
- [ ] **33-2, dấu luyến tay phải:** ô 17 → ô 19, từ Mi5 (phách 4 của ô 17) tới Đô5. Luyến không ảnh hưởng chấm điểm.
- [ ] **Tempo gợi ý:** 26-1: 72; 26-4: 80; 33-2: 66 (sách ghi "Bình tĩnh, chậm rãi").

## Thay đổi so với đặc tả (theo yêu cầu của bạn)

- [x] **Hiển thị nốt sai và bỏ lỡ (24/12/2026):** đặc tả mục 8 ghi "chấm đỏ mờ đúng cao độ đã bấm… không đổi màu nốt trong bài", bỏ lỡ màu cam. Nay đổi thành:
  - **Bấm sai cao độ:** nốt trong bài **chưa đổi màu**, để còn bấm lại. Bấm lại đúng khi nốt chưa qua thì nốt vẫn chuyển xanh. "Chưa qua" là trong cửa sổ ghép nốt, tới 2W sau thời điểm của nốt (độ khó Vừa: tới 360 ms; Dễ: 500 ms; Khó: 220 ms; tempo chậm thì W không vượt 40% phách).
  - **Qua rồi mà chưa bấm đúng thì cả nốt chuyển đỏ**, dù là bỏ lỡ (không bấm gì) hay chỉ bấm sai. Không còn màu cam.
  - **Không vẽ vết** của nốt bấm sai/thừa ở cao độ đã bấm.
  - Việc chấm không đổi: sai nốt, bỏ lỡ, nốt thừa vẫn bị trừ điểm như cũ và vẫn tách riêng trong danh sách lỗi ở màn kết quả. Chú thích khi rê chuột vẫn ghi "sai nốt" hay "bỏ lỡ".
  - Khuông đơn: nốt đỏ nếu có tay chưa bấm đúng; nếu hai tay khác kết quả thì chấm nhỏ trên/dưới cho biết tay nào đúng (xanh), tay nào chưa đúng (đỏ).
  - **Công tắc "Bấm sai là tính sai luôn"** ở màn Thiết lập, mặc định tắt. Khi bật:
    - Bấm sai cao độ thì nốt trong bài **đỏ ngay** lúc bấm.
    - Bấm lại đúng sau đó **không chuyển xanh và không được tính**: nốt vẫn là "sai nốt" ở màn kết quả và trong điểm. Lần bấm lại đó cũng không bị tính là nốt thừa.
    - Dòng phụ ở màn Chơi ghi thêm "bấm sai là tính sai luôn". Điểm cao nhất vẫn lưu chung, không tách theo công tắc này.
  - Hiệu ứng lúc bấm phím làm theo video Simpia bạn gửi (24/12/2026):
    - **Bấm đúng:** cả nốt (đầu nốt, thân, đuôi) chuyển xanh, kèm quầng sáng xanh mờ loang ra quanh đầu nốt rồi tắt sau khoảng 0,4 giây. Dấu chấm dôi vẫn giữ màu đen.
    - **Bấm nhầm** (sai nốt hoặc thừa): một **chấm tròn xanh** hơi trong, to khoảng 1,5 khe khuông, hiện đúng cao độ đã bấm (có dòng kẻ phụ, ♯ nếu phím đen). Chấm nằm ở cột của nốt đang cần bấm, hoặc ở con trỏ nếu gần đó không có nốt nào. Viền hiện trước, lòng chấm loang từ tâm ra, rồi chấm tắt hẳn sau khoảng 0,45 giây.
    - Màu xanh của nốt đúng đổi sang #36a34a cho gần màu Simpia.
    - Màn kết quả không hiện quầng sáng hay chấm bấm nhầm.
    - Như Simpia: lúc bấm nhầm, nốt trong bài vẫn giữ màu đen.
- [x] **Bỏ mũi tên sớm/muộn và vạch ngắn/dài (24/12/2026):** đặc tả mục 8 có mũi tên ◂/▸ cạnh nốt bấm sớm/muộn và vạch "ngắn"/"dài" dưới nốt giữ phím sai trường độ. Nay sheet không vẽ cả hai: nốt đúng cao độ vẫn chỉ xanh. Việc chấm không đổi:
  - Sớm/muộn và ngắn/dài vẫn bị trừ điểm, vẫn tính vào tỉ lệ nhịp và tỉ lệ trường độ.
  - Vẫn ghi trong chú thích khi rê chuột lên nốt và trong danh sách lỗi ở màn kết quả.

## Tính năng cho người mới học (24/12/2026)

- [ ] **Chờ đúng nốt** (đặc tả mục 7b, làm sớm từ giai đoạn 3):
  - Con trỏ đứng ở thời điểm có nốt mới cho tới khi bấm đủ các nốt đó, thứ tự tự do. Nốt đang ngân không phải bấm lại, dấu lặng tự bỏ qua.
  - Tính là **bấm sai**: phím không thuộc thời điểm đang chờ, kể cả bấm lại nốt đang ngân hoặc bấm trước nốt của thời điểm sau. Bấm lại nốt đã bấm của thời điểm này thì bỏ qua.
  - Tập riêng tay: app đánh tay kia khi bạn bấm xong mỗi thời điểm, các nốt nằm giữa hai thời điểm thì phát theo tempo đã chọn.
  - Không có metronome, không chấm nhịp, không lưu điểm cao. Màn Thiết lập ẩn "Độ khó chấm" và "Metronome" khi chọn chế độ này.
  - Kết quả: số lần bấm sai, thời gian, số nốt đúng ngay lần đầu, các ô hay sai. Có nút "Tập theo tempo".
  - Bật "Bấm sai là tính sai luôn" thì nốt đã bấm sai vẫn đỏ khi bấm lại đúng.
- [ ] **Bàn phím gợi ý** dưới sheet, mặc định bật, tắt được ở màn Thiết lập:
  - Phím sắp bấm tô xanh dương (tay phải) hoặc cam (tay trái), có số ngón nếu sách ghi số ngón cho nốt đó.
  - Theo tempo: mỗi tay hiện nốt gần nhất chưa qua; nốt vừa tới lúc bấm vẫn hiện thêm 0,15 phách. Chờ đúng nốt: hiện các nốt đang chờ, bấm xong nốt nào thì nốt đó tắt.
  - Phím đang giữ tô xám.
- [ ] **Tempo tăng dần** (công tắc cạnh tempo, mặc định tắt, chỉ ở chế độ theo tempo):
  - Bắt đầu ở 60% tempo gợi ý của bài (không dưới 40). Bật khi đang ở tempo gợi ý thì tự lùi về 60%.
  - Mỗi lượt đạt từ 90 điểm thì lần sau tăng 5% (ít nhất 2), dừng ở tempo gợi ý. Dưới 90 điểm thì giữ nguyên.
  - Màn kết quả ghi tempo lần sau.
- [ ] **Luyện đọc nốt** (nút trên thanh trên cùng, `#/doc-not`):
  - Khóa Sol: Đô4–La5. Khóa Fa: Sol2–Đô4. "Thêm Fa thăng" thêm Fa#2, Fa#3, Fa#4, Fa#5. Chỉ là nốt trắng tròn, chưa có dấu hóa khác.
  - Phải bấm đúng cả quãng tám; đúng tên mà sai quãng tám thì báo riêng nhưng vẫn tính sai.
  - Mỗi lượt 20 nốt, không hỏi lại đúng nốt vừa hỏi. Sai 2 lần thì hiện tên nốt và tô phím trên bàn phím ảo.
  - Kỷ lục lưu theo lựa chọn khóa và Fa thăng: nhiều nốt đúng ngay lần đầu hơn, bằng nhau thì nhanh hơn.

## Các quy tắc chấm mình đã chọn (đặc tả chưa nói rõ)

- [ ] **Bấm sai rồi bấm lại đúng (vẫn trong cửa sổ ±2W):** nốt đúng vẫn được tính điểm. Nốt sai lúc trước chuyển thành **nốt thừa** (trừ 0,5). Nếu không bấm lại đúng, nốt sai vẫn là "sai nốt", không trừ thêm.
- [ ] **"Nốt cuối bài" (không xét "dài"):** là các nốt kết thúc đúng lúc hết bài. Nốt cuối của một tay mà phía sau còn dấu lặng thì vẫn xét "dài".
- [ ] **Tỉ lệ ở màn Kết quả:**
  - Cao độ = số nốt ghép được / tổng số nốt.
  - Nhịp và trường độ tính trên số nốt ghép được.
- [ ] **Tập riêng một tay:**
  - App đánh thay tay kia (có tiếng; công tắc tắt tiếng sẽ có ở giai đoạn 3).
  - Phím bấm được đoán là của tay kia thì bỏ qua, không tính nốt thừa.
- [ ] **Tạm dừng → Tiếp tục:** đếm vào 1 ô theo đúng phách của bài, rồi chạy tiếp từ chỗ dừng. Ẩn tab hoặc mất kết nối đàn cũng tạm dừng như vậy.
- [ ] **Bấm sớm trong lúc đếm vào:** vẫn được ghép với nốt đầu bài nếu nằm trong cửa sổ ±2W.

## Từ lần đọc tổng quan trang 26–33 (ảnh thu nhỏ, chưa chép nốt)

- [ ] **Ký hiệu nhịp C.** Ảnh in ký hiệu **C** (thay cho 4/4) ở 27-2, 28-1 đến 28-5, 29-1, 29-2, 30-1, 30-2, 30-3, 30-5, 30-6, 31-1, 32-1, 32-4, 32-5, 33-1, 33-2. Bảng mục 10 chỉ ghi "(C)" ở 26-2. Chỉ 26-1 in "4/4". Dữ liệu hiện đặt `timeSymbol: "C"` theo ảnh. Sẽ soát lại ở độ phân giải đầy đủ.
- [ ] **30-4, ô 16, tay trái:** có chữ "chậm lại" (rit.). Đề xuất: hiện chữ trên sheet, giữ tempo không đổi khi chấm.
- [ ] **Chữ chỉ dẫn** in trong sách. Kiểu `Lesson` không có chỗ cho chúng, nên đã thêm hai trường chỉ để hiển thị:
  - `expression`: chỉ dẫn đầu bài, ví dụ "Liền tiếng và duyên dáng" (27-1), "Rất đơn sơ, nhẹ nhàng" (27-2), "Rất nhẹ nhàng, du dương" (29-1), "Âu yếm" (29-2), "Hiên ngang" (31-1), "Duyên dáng" (31-2), "Nhấn mạnh ngón tay" (33-1), "Bình tĩnh, chậm rãi" (33-2), "Tập tay trái nhiều lần. Chú ý nốt Fa#" (30-4), "Fa# ở cả hai tay" (30-5).
  - `text`: chữ theo từng ô, ví dụ "nhấc tay" và "Vị trí Sol" / "Vị trí Do" (27-2), "Vị trí Ré" (30-5), chữ nhắc "Fa#" dưới khuông tay trái (30-4, ô 3 và 7).
- [ ] **27-2, ô 8, tay trái:** số ngón "1" và "2" có ngoặc nối bên dưới. App lưu mỗi nốt một số ngón (3, 1, 2, 4) và không vẽ ngoặc.
- [ ] **Dấu nối (tie) cùng cao độ:** ở ảnh thu nhỏ chưa thấy. Nếu gặp, đề xuất cú pháp `~` sau nốt; nốt được nối không phải bấm lại.

## Giai đoạn 3: các chế độ luyện tập (24/12/2026)

### Tập riêng tay
- [ ] Công tắc **"Phát tiếng tay app đánh thay"** ở màn Thiết lập, mặc định bật, lưu trong thiết lập. Chỉ hiện khi chọn tay phải hoặc trái, ở chế độ theo tempo, chờ đúng nốt và lặp đoạn.
- [ ] Đã kiểm tra lại: tay kia không được chấm (bộ ghép nốt chỉ chấm tay đã chọn; phím đoán là của tay kia thì bỏ qua). Khuông đôi: nốt tay kia tô xám. Khuông đơn: hai tay chung đầu nốt nên chỉ số ngón của tay kia tô xám (giữ như cũ).

### Lặp đoạn
- [ ] Chọn đoạn ở màn Thiết lập: hai ô chọn "Từ ô / đến ô" (có "lấy đà" nếu bài có ô lấy đà), nút chọn nhanh "Đoạn khó ô a–b" lấy từ `hardSections`, và nút "Cả bài". **Chưa làm bấm chọn trên sheet** (màn Thiết lập không có sheet).
- [ ] Đoạn lưu riêng cho từng bài. Đoạn mặc định: đoạn khó đầu tiên của bài, không có thì 4 ô đầu.
- [ ] **Bài có lặp hoặc D.C.:** đoạn tính theo ô viết và chơi thẳng các ô từ ô đầu tới ô cuối theo thứ tự in, mỗi ô một lượt. Dấu lặp, D.C. và FIN nằm trong đoạn được bỏ qua. Mọi lượt của một ô có cùng nốt, nên làm vậy giống hệt lượt đầu tiên đi liền qua các ô đó.
- [ ] Công tắc "Đếm vào giữa các vòng" (mặc định bật): đếm 1 ô trước mỗi vòng (nhịp 2/4 thì 2 ô), có hiện số đếm. Tắt thì vào vòng sau ngay. Vòng đầu luôn có đếm vào. Đoạn bắt đầu ở ô lấy đà thì đếm thêm cho đủ ô như khi chơi cả bài.
- [ ] Chấm như chế độ theo tempo, trên cùng một đồng hồ chạy liên tục, nên bấm sớm nốt đầu vòng sau (trong cửa sổ ±2W) vẫn được tính.
- [ ] Nốt kết thúc đúng lúc hết đoạn không xét "dài", giống nốt cuối bài.
- [ ] Nốt thừa bấm lúc đếm vào giữa hai vòng được tính cho vòng sau.
- [ ] Điểm mỗi vòng có sau khi qua hết cửa sổ ghép nốt của nốt cuối vòng (khoảng nửa giây sau khi hết vòng). Màn chơi hiện 12 vòng gần nhất.
- [ ] Nút **Dừng** kết thúc lượt lặp. Vòng đang dở không được chấm. Sau khi dừng có tổng kết: điểm cao nhất, điểm trung bình, danh sách điểm các vòng, nút "Lặp tiếp", "Tập cả bài theo tempo", "Đổi đoạn". Không lưu điểm cao. Tạm dừng và tiếp tục vẫn như chế độ theo tempo.
- [ ] Trên sheet, các ô của đoạn có nền hồng nhạt. Khi sang vòng mới, màu nốt của ô đó được xóa để hiện vòng mới.

### Luyện đoạn sai
- [ ] Nút ở màn Kết quả mở chế độ lặp với **một đoạn liên tục từ ô có lỗi đầu tiên tới ô có lỗi cuối cùng**. Lỗi gồm mọi mục trong danh sách lỗi: sai nốt, bỏ lỡ, sớm/muộn, ngắn/dài, nốt thừa. Bài có lặp thì tính theo ô viết. Không có lỗi thì nút bị tắt. Nếu lỗi nằm rải từ đầu tới cuối bài thì đoạn sẽ dài gần cả bài (cách đơn giản nhất, có thể đổi sau thành "cụm lỗi nhiều nhất").

### Nghe mẫu
- [ ] App đánh **tay đã chọn**: cả hai tay, hoặc chỉ tay phải hay tay trái (tay kia tô xám, không phát). Có đếm vào 1 ô, metronome theo công tắc. Nốt đang vang chuyển xanh, kèm quầng sáng lúc bắt đầu vang. Bàn phím gợi ý sáng các phím đang vang. Không nhận phím, không chấm điểm.
- [ ] Tạm dừng rồi tiếp tục: chạy tiếp sau khoảng 0,35 giây, không đếm vào. Nốt đang vang lúc dừng được đánh lại cho hết phần còn lại. Ẩn tab cũng tạm dừng. Nghe hết bài thì có nút "Nghe lại", "Chờ đúng nốt", "Tập theo tempo".
- [ ] **Gửi ra MIDI Out** (mặc định tắt). Cổng mặc định: cổng đã chọn trước đó; không có thì cổng trùng tên với đàn đang nối; không có nữa thì cổng đầu tiên.
  - Nốt được hẹn giờ theo cùng đồng hồ với tiếng click trên máy (đổi giờ AudioContext sang performance.now).
  - Kênh MIDI 1, lực bấm 80.
  - Khi dừng hoặc thoát: tắt từng nốt đã gửi và gửi "All Notes Off". Lặp lại một lần sau 0,25 giây cho các nốt đã hẹn giờ trước đó.
  - Không mở được cổng thì phát trên máy và báo trên màn chơi.
- [ ] Khi gửi MIDI Out thì **tắt tiếng nốt trên máy** (tiếng click đếm vào và metronome vẫn phát trên máy). Có công tắc "Vẫn phát tiếng trên máy" (mặc định tắt).

### Màn Thiết lập
- [ ] Mở cả 4 chế độ. Tùy chọn ẩn hoặc hiện theo chế độ:
  - Tempo tăng dần: chỉ ở chế độ theo tempo.
  - Độ khó chấm: theo tempo và lặp đoạn.
  - Metronome: mọi chế độ trừ chờ đúng nốt.
  - "Bấm sai là tính sai luôn": ẩn ở nghe mẫu.
  - Đoạn lặp: chỉ ở lặp đoạn.
  - MIDI Out: chỉ ở nghe mẫu.
- [ ] Ở chế độ nghe mẫu, nút "Bắt đầu" đổi thành "Nghe".

### Sửa thêm (ngoài yêu cầu)
- [ ] **Chế độ theo tempo:** trước đây màu nốt cũ của một ô bị xóa đúng lúc con trỏ vào ô đó. Nốt đầu ô bấm sớm vài chục ms thì đã kịp xanh rồi bị xóa mất. Nay xóa sớm hơn một khoảng bằng cửa sổ ghép nốt (2W). Dòng "Ô …" trên màn chơi vẫn đổi đúng lúc vào ô.

### Cân chỉnh độ trễ (`#/can-chinh`)
- [ ] Route `#/can-chinh`. Lối vào: một ô "Cân chỉnh độ trễ" trên màn Kiểm tra đàn (hiện giá trị đang dùng). Thanh trên cùng KHÔNG thêm nút để đỡ chật; có muốn thêm không?
- [ ] 16 click, 96 BPM (625 ms/click), click mạnh ở click 1, 5, 9, 13. Click đầu vang sau 1 giây kể từ lúc bấm "Bắt đầu".
- [ ] "Bỏ 4 lần đầu" hiểu là bỏ các lần bấm ứng với **4 click đầu** (không phải 4 lần bấm đầu), nên nếu người chơi vào muộn thì không mất mẫu tốt.
- [ ] Ghép mỗi lần bấm với click gần nhất; nhiều phím cùng một click (hợp âm, bấm đúp) chỉ lấy lần sớm nhất.
- [ ] Lọc lạc: bỏ lần lệch quá nửa khoảng click, rồi bỏ lần ngoài trung vị ± max(2,5 × 1,4826 × MAD, 20 ms). Ngưỡng sàn 20 ms để lần bấm rất đều không bị loại vì lệch vài ms.
- [ ] Cần ≥ 6 lần bấm hợp lệ mới cho Lưu; thiếu thì báo làm lại. Độ lệch lưu làm tròn ms, giới hạn ±300 ms.
- [ ] Độ phân tán hiển thị là độ lệch chuẩn (±… ms) của các lần được dùng; trên 50 ms thì khuyên làm lại.
- [ ] Dấu: dương = bấm muộn → session trừ đi (`t = perfToSongMs(time) − offset`), khớp với session.ts. Giá trị đo là độ lệch thô, KHÔNG cộng dồn với độ lệch đang lưu.
- [ ] Thời điểm bấm quy đổi bằng chính `SongClock.perfToSongMs` của playback.ts (getOutputTimestamp, dự phòng trừ outputLatency), giống hệt lúc chấm. Đèn nháy cũng theo "giờ đang nghe thấy" nên nháy cùng tiếng click.
- [ ] Không tính phím bấm trên bàn phím ảo trên màn hình (độ trễ chuột/cảm ứng khác). Bàn phím máy tính (giả lập) thì tính.
- [ ] Chỉ lưu một giá trị chung cho mọi thiết bị (đàn hay bàn phím máy tính). Màn có nhắc "nên cân chỉnh bằng đúng thiết bị bạn dùng để chơi". Có muốn lưu riêng theo thiết bị không?
- [ ] Chuyển tab giữa chừng thì dừng hẳn (không tạm dừng), báo đo lại.
- [ ] Đã thử trên trình duyệt với bàn phím giả lập: chạy đủ 16 click, đếm, chấm, Lưu, Đặt về 0 hoạt động. Lần đo đầu tiên ngay sau khi tạo AudioContext vẫn đúng với người thật (họ bấm theo tiếng), nhưng nên thử bằng đàn thật xem kết quả có ổn định giữa các lần không.

## Giai đoạn 4: 26 bài còn lại (24/12/2026)

Mỗi cặp trang do một người chép: cắt từng dòng nhạc thành 3–4 mảnh để đọc ở độ phân giải đầy đủ, rồi đọc lại lần hai.
Sau đó **người thứ ba soát độc lập**: tự đọc ảnh trước rồi mới so từng nốt. Lượt soát không phát hiện nốt nào sai, nên không phải sửa.
Test dữ liệu qua hết với cả 29 bài:
- Mỗi ô trên mỗi khuông đủ số phách.
- Số ô viết và số ô chơi khớp bảng.
- Cao độ nằm trong F#2–A5.
- Bài giọng Sol không có Fa thường.
- Dấu luyến mở và đóng khớp nhau.

**So với bảng mục 10:** cả 26 bài khớp ảnh về nhịp, giọng, khuông, số ô, ô mỗi dòng, lặp, FIN/D.C. và đoạn khó. Không có bài nào cần cú pháp mới
(không gặp dấu nối cùng cao độ, móc đơn, hợp âm hay hai bè).

- [ ] **Ký hiệu nhịp C:** đã xem ở độ phân giải đầy đủ, khớp với ghi chú ở mục dưới. 30-4, 31-2, 32-2 in 3/4; 32-3 in 2/4.
- [ ] **Chữ trong sách, cách ghi thống nhất:**
  - Giữ chỉ dẫn tính chất (`expression`) và chữ chỉ dẫn động tác hay vị trí tay ("nhấc tay", "Vị trí Sol", "chậm lại", "Fa#").
  - Bỏ dòng "ĐẾM: 1-2-3-4" (28-1…28-4, 32-5, 33-1).
  - Bỏ câu giải thích lý thuyết: "Nhịp 4 phách / Dấu lặng 4 phách" (32-1…32-3), "Dấu lặng trắng có trường độ…" (32-4), "Dấu lặng đen…" (32-5).

### Trang 26–27
- [ ] **26-2, 26-3 (khuông đơn):** nốt nào có số ngón thì sách in cả số trên lẫn số dưới → luôn ghi `@phải|trái`.
- [ ] **26-5, ô 7:**
  - Tay phải: Mi5–Rê5–Mi5 nốt đen, khác ô 3 (Mi5 trắng + Đô5).
  - Tay trái: Si2–Fa3–Sol3, giống ô 6.
- [ ] **26-5, luyến tay phải:** ô 1 → 4 và ô 5 → 8.
- [ ] **27-1:** dòng 3 (ô 17–24) giống hệt dòng 1, chỉ in ít số ngón hơn.
  - Ô 16 tay trái là Sol3 (1), Fa3 (2), **Rê3** (4).
  - Dấu luyến tay trái ô 15 bắt đầu sát đuôi nốt Đô3, nên đã ghi luyến từ Đô3.
- [ ] **27-2, ô 9, tay trái:** nốt trắng nằm trên dòng 2 khóa Fa, nên là **Si2** (ngón 5), không phải Sol2. Hai người đã đo bằng pixel.
  Chữ "Vị trí Sol" là nói tay phải.
- [ ] **27-2, ô 15, tay trái:** nốt đầu là **Rê3 ngón 3**, đã đo bằng pixel. Ngón 3 hơi lạ so với vị trí Đô, nhưng sách in như vậy.
- [ ] **27-2:** cung nét đứt ô 8–9 (đoạn khó) nằm trên khuông tay trái. Ô 8 và ô 12 tay phải là nốt trắng + lặng trắng, có chữ "nhấc tay".
- [ ] **Tempo:** 26-2: 72 · 26-3: 72 · 26-5: 80 · 27-1: 80 ("Liền tiếng và duyên dáng") · 27-2: 76 ("Rất đơn sơ, nhẹ nhàng").

### Trang 28–29
- [ ] **28-1, ô 2:** Sol5 trắng chấm không có số ngón, ghi đúng như sách.
- [ ] **28-4, ô 3, tay trái:** Đô3 trắng chấm + Đô3 đen. Hai nốt cùng cao độ nhưng không có dấu nối, nên bấm lại.
- [ ] **28-5, ô 3–4:** có hai cung nét đứt (trên tay phải, dưới tay trái), ghi chung là một đoạn khó.
- [ ] **29-1:** luyến tay phải ở ô 6, ô 7 và ô 10 → 11. Tay trái không có luyến.
- [ ] **29-2 (giọng Sol):** cả bài không có nốt Fa nào.
  - Cung Si4 → Sol4 ở ô 4 và ô 12 nối hai cao độ khác nhau, nên là luyến, không phải dấu nối.
  - Luyến dài: tay phải ô 10 → 11 và ô 14 → 16; tay trái ô 15 → 16.
- [ ] **Tempo:** 28-1: 72 · 28-2: 72 · 28-3: 76 · 28-4: 76 · 28-5: 72 · 29-1: 69 ("Rất nhẹ nhàng, du dương") · 29-2: 66 ("Âu yếm").

### Trang 30–31
- [ ] **30-1, ô 2:** Fa thứ hai trong ô không in dấu thăng, nhưng đã ghi `F#4` vì dấu thăng có hiệu lực đến hết ô.
  App cũng không vẽ lại ♯ ở nốt này, giống sách.
- [ ] **30-3, ô 3, 4, 7:** Fa5 không có dấu → Fa thường. Dấu thăng ở ô trước không kéo sang ô sau.
- [ ] **30-4:**
  - Chữ "Fa#" dưới khuông tay trái ở ô 3 và ô 7, chữ "chậm lại" ở ô 16. Tempo vẫn giữ nguyên khi chấm.
  - Ô 15 tay trái: Sol2 không có số ngón, trong khi các ô tương tự đều in 5. Đã ghi đúng như sách.
- [ ] **30-6:** dấu thăng nhắc trong ngoặc ở tay phải ô 2, 3 và tay trái ô 1, 2.
  Tên in "Luân khúc - Đáp ca" có gạch nối; dữ liệu giữ "Luân khúc, Đáp ca".
- [ ] **31-1, ô 5, tay trái: có thể sách in sai.** Sách in rõ số ngón **1** dưới Sol2, nhưng các ô cùng hình đều in 5. Hai người phóng to đều đọc là "1".
  Dữ liệu giữ `G2/q@1` như sách. Bạn muốn đổi thành 5 không?
- [ ] **31-1:** có vạch kép sau ô 8. App chưa vẽ vạch kép giữa bài; việc này không ảnh hưởng chơi hay chấm. Muốn giống sách thì thêm trường `doubleBars`.
- [ ] **31-2:** luyến tay phải ở ô 9 và ô 11 bắt đầu từ nốt thứ 2 của ô.
- [ ] **Tempo:** 30-1, 30-2, 30-3, 30-5, 30-6: 72 · 30-4: 80 · 31-1: 84 ("Hiên ngang") · 31-2: 88 ("Duyên dáng").

### Trang 32–33
- [ ] **Dấu lặng:**
  - Mọi dấu lặng tròn ghi là lặng cả ô (`R/m`), kể cả trong nhịp 3/4 (32-2) và 2/4 (32-3).
  - Lặng trắng có ở 32-4 (tay phải phách 1–2, tay trái phách 3–4) và ở tay trái 32-5.
  - Lặng đen có ở 32-5.
- [ ] **Số ngón:** sách chỉ in ở nốt đầu mỗi nhóm. Các nốt sau để trống, không tự suy ra.
  Ô 8 tay trái của 32-1 (Đô3 Sol3 Đô3) không có số ngón nào.
- [ ] **32-5 (giọng Sol):** tay trái có Fa#3 ở ô 2 và ô 6. Có một luyến tay phải từ Si4 (phách 2 ô 7) tới Sol4 trắng ô 8.
- [ ] **Tempo:** 32-1: 76 · 32-2: 84 · 32-3: 76 · 32-4: 76 · 32-5: 80 · 33-1: 80 ("Nhấn mạnh ngón tay").

## Giai đoạn 5: toàn bộ sách còn lại (trang 6–9 và 58–65) — 25/12/2026

Đã chép xong các phần còn lại: level 0 (trang 6–9: Romance, Ánh trăng nói hộ lòng tôi), level 6 trang 58–65 (bài tập, tiểu phẩm, âm giai trưởng/thứ). Tổng toàn sách 264 bài, `levels.json` đã bật level 0–6. Ghi chú chép nốt chi tiết của từng nhóm ở `.work/notes/T01.md` … `T25.md` (thư mục `.work/` không đưa lên git). `npm test` kiểm tra tự động mọi bài theo hợp đồng dữ liệu v2: 599 test xanh, không có lỗi `error`.

Soát lại bằng sách giấy những chỗ chưa chắc dưới đây (ghi từ ghi chú các nhóm T20–T25):

- [ ] **58-1, 58-2, số ngón:** đã ghi `@phải|trái` đủ mọi số in ở nốt đầu mỗi mẫu; các nốt sau để trống đúng như sách. 58-6, 58-7 là bài tập thế ngón nên chỉ chép phần nốt chơi được (các cột thế ngón không có cú pháp).
- [ ] **58-4, 58-5, hairpin:** vị trí `<` `>` ước lượng theo nét in (nửa phách gần đúng); 58-5: tay trái hợp âm trắng chấm Rê2+La2 / Sol2+Rê3 hoặc Sol2+Mi3 đã đo pixel.
- [ ] **59-1 (Il était une bergère):** nhiều chỗ đọc từ ảnh phóng to: ô 2 nốt cuối Đô5 (không phải Rê5); ô 8 nốt cao Đô6; ô 12 đổi khóa Fa giữa ô; tay trái có hai bè (`lh` + `lh2`) ở ô 3, 5, 6, 7, 9, 11; các cung luyến dài/nét cung đặt mở–đóng theo ảnh. Nên soát lại toàn bộ cung luyến và hai bè tay trái.
- [ ] **61-1 (Tyrolienne):** tay trái chuyển lên khóa Sol ở hệ 2 (chép theo quãng tám của hệ 1); ô 16 nốt trầm Fa4 trắng (không có dấu chấm như các ô trước — đã ghi `S/q` cho bè `lh` và nghỉ đen hiện ở `lh2`); ô 17–18 tên nốt tay trái (Đô4+Si♭4; Fa4+La4); các hợp âm Đô3+Si♭3, La3+Đô4, Si♭3+Đô4 đọc bằng pixel nhưng nên soát lại.
- [ ] **61-2 (Air populaire):** ô 8 sách in 3 phách, ô 9 in 1 phách (lấy đà giữa bài). Hợp đồng v2 chưa có trường cho ô thiếu phách giữa bài nên đã bù lặng cho đủ 4 phách (ô 9 thêm `R/h.` trước Son5). Hợp âm tay trái ô 1 (Đô3+Sol3, Đô3+Fa3), ô 10 (Sol3+Si3+Rê4), ô 12 (Sol3+Rê4+Fa4) nên soát lại.
- [ ] **62-1…62-5 (âm giai hai tay):** số **5** in ở góc vùng xám đầu ô 3 (cùng cột với nốt trắng đã có ngón 1) chưa rõ nghĩa, đã không ghi; vùng xám "giới hạn trong 1 quãng 8" không có trường riêng.
- [ ] **62-6 ("Âm giai lặp lại"):** sách chỉ vẽ đầu nốt, không có nhịp/trường độ/số ngón; đã chép tạm thành bài chơi được (Đô trưởng, riêng tay phải, 4/4 ẩn vạch/nhịp, móc đơn, cao độ thực sau 8va lên tới C7). Có thể bỏ nếu coi đây chỉ là hình minh họa.
- [ ] **63-1 (Étoile du soir):** các ô 1, 2, 5, 7 tay phải có hai cung (cung ngắn cùng cao độ → dấu nối `~`, cung dài → luyến); hợp âm tay trái (C4+D4, F#3+C4) đã đo pixel; một số hairpin/marks ước lượng tới nửa phách.
- [ ] **64 (12 âm giai trưởng) và 65 (12 âm giai thứ):** sách in **một khuông Sol** với số ngón trên/dưới; theo đặc tả mục 6 đã ghi khuông đôi, tay trái thấp hơn 1 quãng tám. Nhịp 4/4 suy ra từ tổng trường độ (9 ô, lặp ô 8); phần lớn không in số chỉ nhịp (`hideTimeSig`) trừ vài dòng có ký hiệu C (64-2, 64-8, 65-2, 65-7 theo ghi chú). Nên chốt có muốn hiển thị khuông đôi như hiện tại hay khuông đơn như sách.
- [ ] **64-7 (Fa# trưởng):** sách in thêm ♯ trước bậc 7, đã ghi `E#`; **65-6 (Sol# thứ):** sách in dấu hai thăng, đã ghi `F##3/4/5` — bộ vẽ đã hỗ trợ `##`, nên kiểm tra lại khi xem sheet.
- [ ] **64-7, 65-6, 65-11, 65-3, 65-9, 65-2, số ngón:** các chỗ số ngón thưa/lệch do dòng kẻ phụ đã đọc lại bằng ảnh cắt; nên soát lại các bài 65-2 (ô 5), 65-3 (ô 5–6), 65-9 (ô 9), 65-11 (ô 4).
- [ ] **6–7 (Romance):** cuối ô 32 in ký hiệu segno (không có chữ D.S.) — đã hiểu là `segno:1`, `dalSegno:32`, `fine:16`; nếu sách chỉ trang trí thì bỏ `dalSegno`. Các nốt B trong hóa biểu Bb (ô 6, 9–10 tay phải `Bb4`; ô 20 `B#3`) có thể sách sót dấu bình/thăng — nên soát bản giấy. Ô 13–14 tay trái C#3–G3–A3 đo pixel (khác thường về hòa âm). Ô 32 tay phải có ngoặc `)` rồi `(` liền nhau (luyến dài đóng và luyến ngắn mở).
- [ ] **8–9 (Ánh trăng nói hộ lòng tôi):** ô 13 tay trái có E5 (khác thường, đã đo pixel); ô 4 tay phải B4 trắng chấm; ô 23 và 27 tay trái nốt thứ 7 là B3; ô 40 (ô cuối 4/4) sách in 6 móc đơn + nốt trắng C4 (cộng 5 phách) — tạm ghi 6 móc đơn + C4 đen cho đủ 4 phách, cần chốt cách ghi đúng.
- [ ] **Bộ vẽ:** `l6-p65-06` có `F##`, `l6-p59-01` đổi khóa `%bass` giữa ô 13, các bài `hideBarlines`/`hideTimeSig` (trang 11, 12, 64, 65), bài `duet` trình độ 1 (phần Thầy vẽ khuông riêng, app đánh đệm) — đã render thử toàn bộ 264 bài không lỗi; nên xem mắt vài bài này trên trình duyệt. Khi Nghe mẫu, phần Thầy chưa được tô màu nốt đang vang.
