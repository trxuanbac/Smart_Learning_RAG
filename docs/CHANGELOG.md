# Changelog các thay đổi theo master prompt

## 18/12/2026 — Nhóm lớp, bài có giờ, kết quả từng câu và ôn lại ngắt quãng

- Nhóm lớp trong môn: giảng viên tạo, đổi tên, xóa nhóm và chọn học viên (chỉ sinh viên được học môn); bộ ôn tập giao cho cả môn hoặc một nhóm, học viên ngoài nhóm không thấy bộ đó.
- Bài có giờ và hạn: bộ ôn tập có thể đặt thời gian làm bài (1–180 phút) và hạn hoàn thành. Học viên làm như bài kiểm tra: đồng hồ đếm ngược luôn hiện, đổi được đáp án trước khi nộp, đáp án chỉ hiện sau khi nộp, hết giờ tự nộp; bài nộp sau hạn được đánh dấu nộp muộn. Server chấm lại điểm từ đáp án từng câu.
- Kết quả từng câu cho giảng viên: tỉ lệ đúng, số học viên chọn từng phương án, câu khó trước, lọc theo nhóm, thời gian trung bình; chỉ tính lượt đầu của mỗi học viên và không hiện tên.
- Ôn lại ngắt quãng cho học viên: câu sai được hẹn ôn ngay, sau 1, 3 và 7 ngày; đúng bốn lần liên tiếp là đã nhớ chắc.
- Mức độ câu hỏi (ghi nhớ, hiểu, vận dụng) khi sinh và sửa từng câu; khi chọn một mức, mọi câu nhận đúng mức đó. Lúc sinh câu hỏi bỏ qua trang bìa, mục lục, mục tiêu học tập và thông tin giảng viên; câu gần trùng nghĩa với câu đã có bị loại bằng embedding.
- Xuất bộ ôn tập ra Word (đề hoặc có đáp án) và trang in để lưu PDF.
- Trang tổng quan giảng viên thiết kế lại: số liệu giảng dạy, khung “Cần chú ý” (tài liệu lỗi, bộ sắp đến hạn, bản nháp, bộ vừa hết hạn, môn chưa có bộ hoặc tài liệu), danh sách bộ ôn tập với số học viên đã làm, môn phụ trách và hỏi đáp gần đây; thêm biểu đồ hoạt động học viên 14 ngày (gộp mọi môn, tỉ lệ có nguồn và hữu ích), lịch hạn nộp 7 ngày tới và chủ đề học viên đang hỏi (từ khóa, trang được trích nhiều). `GET /study-sets` trả thêm `taker_count` cho người quản lý môn.
- Trang tổng quan sinh viên thiết kế lại theo cùng bố cục: số liệu học tập (bộ chưa làm, câu cần ôn hôm nay, điểm trung bình, câu đã nhớ chắc), khung “Việc hôm nay” (bộ quá hạn, bộ sắp đến hạn, lượt ôn cách quãng, bộ mới), kết quả gần đây, bộ ôn tập được giao với điểm cao nhất của mình, lưới môn học, lịch hạn nộp 7 ngày tới, hội thoại gần đây và sổ tay trích dẫn. `GET /study-sets` trả thêm `my_attempt_count` và `my_best_percent` của chính người gọi; `/student/study?review=1` mở thẳng lượt ôn câu đến hạn.
- Đồng bộ giao diện các trang: Tổng quan quản trị viên chuyển sang cùng bố cục (cần chú ý, hoạt động hỏi đáp 14 ngày, mức sử dụng, thao tác gần đây); Góc ôn tập có 4 số liệu, bộ lọc chưa làm/đã làm, điểm cao nhất và biểu đồ điểm; trang Môn học chỉ còn một nút chính mỗi dòng; form hội thoại mới gọn còn hai hàng trên màn rộng; thẻ bộ ôn tập ở Lớp của tôi gom thao tác phụ thành biểu tượng; trang Người dùng lọc theo vai trò và trạng thái (`GET /users?role=&is_active=`). Nút bị vô hiệu hóa hiển thị xám thay cho viền cam gạch; mô tả đầu trang cân dòng để không rớt một chữ.
- Trang tổng quan sinh viên đổi sang kiểu trang vở: bỏ thẻ và ô số, tên mục đặt ở lề trái có đường kẻ lề, việc hôm nay là danh sách đánh dấu với vệt bút dạ cho việc gấp, số liệu viết thành một dòng, các danh sách dùng dòng kẻ và dấu chấm dẫn; bản tối dùng vệt bút dạ dịu hơn để chữ sáng vẫn đọc được.
- Trang vở của sinh viên được nâng cấp: màn rộng tách hai cột, lịch 7 ngày tới và sổ tay trích dẫn ghim thành hai tờ giấy có băng dính ở cột phải (đi theo khi cuộn, chỉ nghiêng khi đủ chỗ), mục Tiến độ thêm hàng ô đánh dấu số bộ đã làm, các dòng hiện dần khi mở trang và ô đánh dấu sáng lên khi rê chuột (tắt khi bật giảm chuyển động).
- Góc ôn tập hết bị nhảy: tải lại sau một lượt giữ nguyên số liệu cũ thay vì xoá trắng, khung chờ có hình như trang thật, mở hoặc đóng bài cuộn về đầu, liên kết mở thẳng một bộ không chớp qua danh sách, nút mở bộ giữ nguyên độ rộng; thêm hiệu ứng: các khối hiện dần, thẻ bộ nhấc lên khi rê chuột, dải điểm dính đầu màn hình và tô dần theo số câu đã làm, lời giải thích mở ra mượt, đáp án đúng nảy nhẹ, đáp án sai rung, thẻ nhớ lật (tắt khi bật giảm chuyển động).
- Thẻ nhớ ở Góc ôn tập làm lại: thẻ lật 3D thật (hai mặt chồng trong một ô lưới), cả bộ thẻ giữ một kích thước theo mặt dài nhất nên lật hay chuyển thẻ không đẩy nút bên dưới; khung làm bài cố định độ rộng nên hàng tiêu đề hết trượt ngang theo độ dài chữ; thêm thanh tiến độ, chồng thẻ phía sau mỏng dần, hiệu ứng chuyển thẻ, nút Lật thẻ, phím ← → và Space; chuyển thẻ luôn mở mặt câu hỏi, không lộ đáp án thẻ sau.
- Trang Môn học thành lưới thẻ: dải màu riêng theo mã môn, một nhãn trạng thái, tên, ngành, mô tả gọn, giảng viên, số sinh viên và (với sinh viên) số bộ ôn tập chưa làm; nút Hỏi đáp là lối vào chính, đăng ký học phần thành dòng nhẹ riêng; thêm ô tìm theo mã hoặc tên, khung chờ hình thẻ, thẻ hiện dần và nhấc lên khi rê chuột.
- Sửa lỗi bộ lọc tài liệu của quản trị viên: đổi hai bộ lọc liên tiếp trước khi trang kịp vẽ lại (ví dụ môn học rồi phạm vi chia sẻ) làm mất bộ lọc đầu, vì cập nhật dạng hàm của React Router nhận URL của lần vẽ trước; nay mỗi lần đổi dựa trên URL mới nhất.
- Migration `7d2e9a41c3b8` thêm 2 bảng `class_groups`, `class_group_members` và các cột nullable cho bộ ôn tập/lượt làm; tám bảng lõi không đổi, tổng 15 bảng, hợp đồng kiến trúc 70/70 mục. API thêm 8 endpoint (tổng 110).
- Kiểm thử: backend 2.010 đạt, 1 bỏ qua; 673 ca nghiệp vụ đạt trên PostgreSQL; frontend 595 đạt (96 tệp); Playwright 214 đạt, 2 bỏ qua (37 tệp). Thêm 9 ca nghiệp vụ, 10 ca giao diện và 2 kịch bản trình duyệt cho soạn bộ và làm bài có giờ. Đã thử với Gemini thật: sinh 10 câu mức vận dụng trong khoảng 21 giây, không câu nào lấy từ trang bìa.

## 17/12/2026 — Không gian riêng theo vai trò

- Giảng viên: trang tổng quan “Môn tôi phụ trách”; trang “Lớp của tôi” với thống kê ẩn danh (câu hỏi theo ngày, câu trả lời có nguồn, đánh giá, trang được trích nhiều, từ khóa; nội dung câu hỏi chỉ hiện khi từ 3 người học); câu hỏi ghim; lưu đề đã sinh thành bộ ôn tập, phát hành/thu hồi/xóa. Upload mặc định chia sẻ theo môn đang lọc; môn phụ trách xếp đầu bộ lọc.
- Sinh viên: “Góc ôn tập” luyện bộ đã phát hành (trắc nghiệm/thẻ nhớ), tiến độ lưu server và mục ôn lại câu sai; “Sổ tay trích dẫn” lưu nguồn từ thẻ nguồn trong hội thoại; câu hỏi ghim hiện khi mở hội thoại môn.
- Quản trị viên: cảnh báo tài liệu lỗi kèm xử lý lại hàng loạt; bảng mức sử dụng theo môn; trang “Nhật ký thao tác”. Nhật ký được ghi cho tải lên/xử lý lại/xóa tài liệu chia sẻ, đổi vai trò/khóa tài khoản, CRUD ngành và môn, quyền môn, câu hỏi ghim, bộ ôn tập.
- Migration `1c7e4b92d5a0` thêm 5 bảng `study_sets`, `study_attempts`, `saved_citations`, `pinned_questions`, `audit_events`; tám bảng lõi không đổi. Hợp đồng kiến trúc kiểm tra tập bảng mới (68 mục). API thêm 19 endpoint (tổng 102), xem [API](API.md#tính-năng-học-tập-theo-vai-trò-17122026).
- Trình soạn bộ ôn tập cho giảng viên (`/lecturer/study-sets/new`, `/lecturer/study-sets/{id}`): sinh câu hỏi bằng AI từ tài liệu chia sẻ của môn mà không cần mở hội thoại (chọn tài liệu, chủ đề, khoảng trang, số câu, ngôn ngữ) qua `POST /study-sets/draft`; tự viết câu với tài liệu và trang nguồn; sửa câu, phương án, đáp án đúng, giải thích; sắp xếp, xóa; lưu nháp hoặc phát hành; sửa bộ đã có. Khi lưu, mỗi câu phải trích tài liệu của đúng môn và trang/đoạn có thật.
- Song ngữ: bổ sung bản dịch tiếng Anh cho các trang theo vai trò và phần còn sót ở Tổng quan, Nghiên cứu, Chất lượng AI, Vận hành, phân trang; câu có số được gộp thành một chuỗi để dịch đúng trật tự từ; ngày dạng “14 thg 12, 2026” hiển thị “14 Dec 2026”. Dữ liệu người dùng (tên tài liệu, nội dung, tên môn, tên người, hội thoại đã lưu) giữ nguyên ngôn ngữ gốc.
- Trình soạn bộ ôn tập: mỗi lần sinh 5–30 câu (theo lượt 10 câu), mỗi bộ tối đa 100 câu. Lần sinh sau đọc đoạn tài liệu chưa được trích và tránh câu đã có, nên câu mới không trùng; câu nào trích sai nguồn chỉ bị bỏ riêng câu đó, một lượt lỗi tạm thời (Gemini 503) được bù bằng lượt dự phòng. Thanh bên giảng viên đổi nhóm “Học tập” thành “Giảng dạy”, thêm mục “Soạn bộ ôn tập”; trang Tổng quan của giảng viên đổi “Học tiếp” thành “Hỏi đáp gần đây” và thêm nút “Soạn bộ ôn tập”.
- Icon: icon trong nút không còn bị co (nút thu gọn thanh bên, 👍/👎 phản hồi câu trả lời, nút gửi câu hỏi, nút thao tác ở bảng người dùng/môn học); logo trợ lý trong khung chat trên điện thoại hiện đủ kích thước.
- Kiểm thử: backend 2.001 đạt, 1 bỏ qua; 664 ca nghiệp vụ đạt cả trên PostgreSQL 18.6; frontend 581 đạt (92 tệp); Playwright 214 đạt (36 tệp); thêm 17 ca nghiệp vụ và 9 ca giao diện cho các tính năng trên. Fixture Playwright khai báo thêm `GET /notebook/saved`; danh sách tài liệu lỗi không còn tràn ngang ở 390px; nhãn “Có nguồn đối chiếu” tách khỏi chữ trang trí trong icon.

## 09/11/2026 — Hoàn tất cấu hình và nghiệm thu phần mềm

- Đối chiếu các module đã triển khai ngày 01–05/11, cập nhật trạng thái còn ghi PLANNED/IN_PROGRESS từ baseline.
- Truyền đủ 22 tùy chọn quality judge, email verification, login throttle và Word preview qua Compose local/production; cập nhật hai example.
- Giữ bộ đếm throttle trong thư mục private của volume upload qua lần tạo lại container.
- Chặn downgrade migration tài khoản làm mất trạng thái phiên đã thu hồi. Thêm kiểm thử legacy/Google-only, unique verification token và rollback an toàn.
- Diễn tập chuỗi migration trên PostgreSQL 18.6 riêng: 8 bảng nghiệp vụ, dữ liệu cũ được giữ và schema khớp ORM.
- Frontend 546 tests và build đạt; browser ngày 08/11 có 211 passed/2 skipped. Kết quả full backend cuối cùng ở [TEST_REPORT](TEST_REPORT.md).
- Database ứng dụng chưa kết nối được; chưa triển khai/migrate dữ liệu thật hoặc gọi provider/SMTP. Giới hạn nghiên cứu/UAT vẫn được ghi rõ.

## 01/11/2026 — Phase0

- Đọc pipeline/API/DB/auth/Word/PDF/retrieval/Gemini/evaluation/frontend/deployment thực tế.
- Tạo PROJECT_AUDIT, TECHNICAL_GAPS, IMPLEMENTATION_ROADMAP, ARCHITECTURE_OVERVIEW, TEST_STRATEGY và IMPLEMENTATION_STATUS.
- Baselinefrontend468tests và build đạt; backend1687passed/5failed/6skipped trong sandbox, runtime recheck6/6pass ngoài sandbox.
- Bảo vệ155tệp nghiên cứu/uploads/env bằng manifest riêng, backupsource và230ảnh lịch sử.
- Chưa sửa nghiệp vụ, migration, dataset, index hoặc cấu hình bí mật trong Phase0.
