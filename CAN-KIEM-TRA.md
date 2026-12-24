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

## Tempo mặc định

- [ ] 26 bài chưa chép đang tạm để 72 BPM. Đề xuất tempo riêng sẽ có khi chép nốt ở giai đoạn 4.
