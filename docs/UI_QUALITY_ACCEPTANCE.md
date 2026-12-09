# Kiểm chứng chất lượng giao diện — 20/10/2026

Đợt này hoàn thiện các luồng hiện có, giữ tên API/role và số liệu. Ảnh dưới sử dụng **dữ liệu fixture có kiểm soát** để thử tên dài, nguồn rỗng, lỗi và màn hình nhỏ; không phải kết quả nghiên cứu hoặc câu trả lời Gemini thật. [Manifest ảnh](report_assets/ui_polish/manifest.json) ghi nguồn gốc.

| Luồng | Hành vi được kiểm tra |
| --- | --- |
| Kết quả nghiên cứu | Phân biệt chưa đo với 0; mẫu số Hit/MRR loại OOS; K3 không có Hit@5; điểm chấm thiếu giữ null |
| Nguồn | Nhãn có nguồn chỉ xuất hiện khi hội thoại có nguồn thật; nguồn trả về có thể gồm context dự phòng |
| Chat mobile | Tiêu đề dài được chứa; chuyển lịch sử/tạo hội thoại; nút gửi 44 px; giữ bản nháp khi lỗi |
| Bàn phím | Nhãn/mô tả ô nhập, focus thấy được, Shift+Enter xuống dòng, bảng cuộn được bằng bàn phím |
| Tải trang | Login/register/home không yêu cầu module ChatPage/ResearchPage; khi tải chậm vẫn có navigation; lỗi có Thử lại |
| Quyền | STUDENT/LECTURER không vào workspace nghiên cứu của ADMIN |

Kiểm tra mới: **58 unit tests**, **19 fixture E2E**, TypeScript/Vite build đạt. Entry JavaScript khoảng 391 kB trước gzip; chat/research được tải theo trang. Các chunk build hiện đều dưới 500 kB, không còn cảnh báo đó; đây là số kích thước build, không phải phép đo tốc độ mạng hoặc tải đồng thời.

## Ảnh đối chiếu

[Research desktop](report_assets/ui_polish/research-1440.png), [Research mobile](report_assets/ui_polish/research-390.png), [chấm thủ công mobile](report_assets/ui_polish/research-scoring-390.png).

![Chat mobile trong kiểm thử fixture](report_assets/ui_polish/chat-polish-390.png)

[Chat desktop](report_assets/ui_polish/chat-polish-1440.png). Lượt nghiệm thu dùng Gemini thật trước đó vẫn nằm trong [biên bản riêng](ANSWER_QUALITY_ACCEPTANCE.md); không trộn dữ liệu fixture vào bộ câu hỏi nghiên cứu.

Tái kiểm tra từ frontend:

```bash
npm test
npm run build
PLAYWRIGHT_BROWSERS_PATH=../backend/data/playwright npm run test:e2e -- \
  e2e/route-loading.spec.ts e2e/chat-polish.spec.ts e2e/research.spec.ts \
  e2e/layout.spec.ts e2e/answer-quality.spec.ts
```

Giới hạn: đây là kiểm chứng hành vi/cỡ màn hình cụ thể, chưa phải kiểm toán accessibility toàn diện hoặc benchmark tải. Không có lời gọi LLM hay sửa dữ liệu người dùng trong các E2E được liệt kê.
