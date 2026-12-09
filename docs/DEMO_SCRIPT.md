# Kịch bản demo 5–7 phút

Chuẩn bị: backend/frontend/PostgreSQL chạy, embedding đã warm, key thật hợp lệ và có quota, ít nhất hai PDF có text do bạn cung cấp trong một môn. Chuẩn bị một PRIVATE PDF khác, 2–3 câu có nguồn đã đối chiếu và một câu ngoài phạm vi. Không dùng fixtures kiểm thử hoặc câu trả lời lưu giả như kết quả thật. Dùng tài khoản development theo seed, password env cục bộ.

| Thời gian | Thao tác | Điểm giải thích |
| --- | --- | --- |
| 0:00–1:00 | Admin đăng nhập; mở người dùng, ngành/môn, đổi STUDENT sang LECTURER với xác nhận | Public register không được tự chọn role, backend là authority |
| 1:00–2:00 | Lecturer upload PDF SUBJECT, chọn môn; đợi trạng thái cuối READY | Loader/clean/chunk/embed/Chroma, tên gốc và trang giữ nguyên |
| 2:00–3:30 | Student mở môn → Hỏi đáp; gửi câu đã chuẩn bị | SUBJECT chỉ tìm PDF READY đúng môn, answer từ LLM trên context |
| 3:30–4:30 | Mở nguồn, đối chiếu trang và mở đoạn tham chiếu; reload history | Citation do backend lưu, không bóc tên file từ lời LLM |
| 4:30–5:15 | Gửi câu OOS đã kiểm tra trên corpus | Nếu không chunk vượt threshold thì fallback không gọi LLM; không hứa ngưỡng chưa tune nhận diện mọi OOS |
| 5:15–6:15 | Upload PRIVATE, chat riêng; dùng tài khoản khác thử direct API hoặc danh sách | Người khác không được đọc PDF/hội thoại riêng |
| 6:15–7:00 | Mở docs/EVALUATION.md, dataset và config thật nếu đã điền | Trình bày metric thực đo; nếu chưa có thì ghi đang chờ dữ liệu |

Nếu mạng/LLM lỗi: thông báo rõ dịch vụ đang không khả dụng, cho xem retrieval thật bằng search_documents.py và PDF nguồn; backend rollback exchange lỗi. Có thể demo offline quyền/catalog/upload/retrieval nhưng generation đánh dấu chưa thực hiện, không thay bằng câu trả lời mẫu. Rút gọn3 phút: một upload READY → một câu có nguồn thật → mở trang → kiểm tra quyền PRIVATE. Không nhúng API key vào slide, không hiển thị .env/JWT/password.
