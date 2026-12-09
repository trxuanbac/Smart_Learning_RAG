# Cấu hình Google Gemini

Backend hỗ trợ `GeminiLLMProvider` qua REST `generateContent` của Google. Chat,
Research Web và các CLI generation/OOS cùng chọn provider từ cấu hình; các
interface `LLMProvider`, `RAGService`, schema và API `/api/v1` được giữ nguyên.

## 1. Đặt key và model tại backend

Mở `backend/.env` hiện có và sửa các biến sau bằng thông tin tài khoản của bạn:

```dotenv
LLM_PROVIDER=gemini
GEMINI_API_KEY=your-local-gemini-api-key
LLM_MODEL_NAME=gemini-3.8-flash
LLM_MAX_OUTPUT_TOKENS=8192
GEMINI_THINKING_LEVEL=low
```

`your-local-gemini-api-key` chỉ là chỗ điền, không phải key dùng được. Lấy key
trong [Google AI Studio](https://aistudio.google.com/apikey) và chọn model mà
tài khoản có quyền gọi. `gemini-3.8-flash` là ví dụ từ [danh sách model chính
thức](https://ai.google.dev/gemini-api/docs/models); tên model được đọc từ env,
không hard-code trong service. Khi đổi model, cập nhật `LLM_MODEL_NAME` đúng ID
API. Không dùng tên hiển thị hoặc model dành riêng cho ảnh/âm thanh.

Không cần `OPENAI_API_KEY` khi chọn Gemini. `LLM_PROVIDER=openai` vẫn là giá trị
mặc định để tương thích cấu hình cũ; trường hợp đó dùng `OPENAI_API_KEY` và model
OpenAI tương ứng. Không đặt key Gemini vào biến `OPENAI_API_KEY`, CSV hoặc
frontend `VITE_*`.

Các giới hạn chung là `LLM_TIMEOUT_SECONDS`, `LLM_MAX_RETRIES` và
`LLM_MAX_OUTPUT_TOKENS`. Nếu Google trả `MAX_TOKENS`, câu trả lời bị cắt và lượt
gọi báo lỗi; có thể tăng `LLM_MAX_OUTPUT_TOKENS` trong giới hạn cấu hình backend
(tối đa 8192), rồi chạy lại một lượt mới. Không coi câu trả lời bị cắt là kết quả
đánh giá hoàn chỉnh.

`GEMINI_THINKING_LEVEL` là tùy chọn cho model hỗ trợ `thinkingLevel`, như Gemini
3.8 Flash; đặt `low`, `medium` hoặc `high`, hoặc bỏ biến/để trống để dùng mặc định.
Model cũ không hỗ trợ cần để trống. Local đã kiểm chứng tóm tắt hai PDF với
8192 output tokens và level `low`; lần thử 4096 đã gặp `MAX_TOKENS` và không lưu
câu trả lời bị cắt. Tham khảo [cấu hình native ThinkingConfig](https://ai.google.dev/api/generate-content#thinkingconfig)
và [hướng dẫn thinking của Google](https://ai.google.dev/gemini-api/docs/thinking).
Đổi model/level/output budget tạo điều kiện đo mới; manifest lưu các giá trị này.

## 2. Khởi động lại backend

Dừng tiến trình backend đang chạy bằng Ctrl+C, rồi chạy lại từ `backend` với
virtualenv đã kích hoạt:

```bash
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Settings được cache trong process, vì vậy sửa `.env` cần khởi động lại. Việc chỉ
mở Swagger hoặc trang nghiên cứu không gọi Gemini. Gửi câu hỏi có ngữ cảnh hoặc
chạy generation/OOS mới có thể gọi API và sử dụng hạn mức tài khoản.

## 3. Dùng với bộ pilot hiện có

- Mở `/admin/research` bằng ADMIN; dùng bộ **Máy chủ mạng — Pilot 15 câu** và lượt
  retrieval đã hoàn thành, không cần nhập lại PDF/câu hỏi chỉ vì đổi LLM.
- Chọn rõ lượt retrieval nguồn và cấu hình đã đo, rồi chạy **Sinh câu trả lời**
  hoặc **Ngoài phạm vi**. Các bước này tạo lượt đánh giá mới với Gemini; không tự
  chọn cấu hình xếp đầu hoặc thay cấu hình chat.
- Sau khi generation hoàn thành, đọc câu trả lời và PDF nguồn rồi chấm 0–2 hoặc
  để **Chưa chấm**. `reference_answer` chỉ phục vụ đánh giá, không đưa vào prompt.

Retrieval dùng embedding và Chroma, không gọi LLM. Metadata cũ có thể ghi
`gpt-4.1-mini` là model đã cấu hình lúc chạy retrieval; đó không phải bằng chứng
đã gọi OpenAI. Chuyển LLM sang Gemini không thay số liệu, snapshot hay metadata
lịch sử của lượt retrieval. Nếu đổi model embedding hoặc nhãn, cần chạy retrieval
mới theo quy tắc của hệ thống.

Key Gemini đã được cấu hình tại backend; kết nối và câu trả lời thực tế trên hai
PDF đã kiểm tra thành công trong đợt [nghiệm thu chất lượng trả lời](ANSWER_QUALITY_ACCEPTANCE.md).
Chưa chạy generation/OOS của bộ nghiên cứu; các câu nghiệm thu không phải điểm
chất lượng nghiên cứu. Test HTTP dùng response kiểm thử cũng không được coi là
kết quả nghiên cứu. Trạng thái đo thật nằm ở
[RESEARCH_RESULTS](RESEARCH_RESULTS.md), thao tác web ở [USER_GUIDE](USER_GUIDE.md).

Chi tiết giao thức native REST, `systemInstruction`, `contents` và header
`x-goog-api-key`: [Google generateContent API](https://ai.google.dev/api/generate-content).

## Kiểm chứng tích hợp ngày 18/10/2026

- Bộ kiểm tra cuối: **638 test backend đạt**, 232 dependency warnings; **40 test frontend đạt**. TypeScript/Vite build, Ruff, Prettier, compile và pip check đạt; 63 kiểm tra PROJECT CONTRACT đều CORRECT. Không thêm dependency SDK vì adapter dùng HTTPX hiện có.
- Có kiểm thử worker thật với PDF, embedding BoW và Chroma local; chỉ HTTP Gemini dùng MockTransport. Request không chứa đáp án chuẩn; answer và provider/model được ghi đúng trong kết quả kiểm thử. Đây không phải nghiên cứu trên câu trả lời Gemini thật.
- CLI/report builder từ chối trộn generation/OOS khác provider dù model alias giống nhau; manifest cũ thiếu provider được hiểu là OpenAI để tương thích lịch sử.
- Cấu hình local dùng `LLM_PROVIDER=gemini`, `LLM_MODEL_NAME=gemini-3.8-flash` và key riêng trong `backend/.env`; backend đã khởi động lại. Kiểm tra trước khi có key xác nhận backend trả 400 trước khi tạo job. Hiện đã có key và lượt retrieval pilot cũ vẫn COMPLETED.
- Kiểm tra kết nối thật: Google models endpoint trả HTTP 200; một lần gọi `generateContent` qua `GeminiLLMProvider` trả **“Kết nối Gemini thành công.”** Đây chỉ là kiểm tra API/provider, không chạy bộ câu hỏi nghiên cứu hoặc tạo điểm chất lượng.
- 81 liên kết tài liệu hợp lệ; SHA-256 của cả 9 artifacts retrieval pilot không đổi. Compose với provider Gemini qua kiểm tra cấu hình tĩnh; chưa nghiệm thu Docker runtime. Generation/OOS và chấm thủ công trên câu trả lời thật vẫn cần thực hiện riêng.

Trang quản lý API key trong AI Studio không tự truyền key cho backend và không xác định tên model. Với môi trường mới, đặt key vào `GEMINI_API_KEY` trong `.env`, khởi động lại backend rồi gửi câu hỏi/chạy generation bằng cấu hình đã chọn. Môi trường local hiện đã hoàn thành bước cấu hình và kiểm tra kết nối này; không cần nhập lại key để tiếp tục nghiên cứu.
