# Environment variables

Không đặt secrets vào source hoặc VITE bundle. backend/.env hiện hữu giữ nguyên; .env.example không chứa secrets thật. Runtime get_settings cache một lần/process, đổi env cần restart. Đường dẫn tương đối config neo vào backend/.

## Cần tự đặt

- DATABASE_URL: PostgreSQL business database, đúng user/password/host/port. Workspace hiện127.0.0.1:55432; ví dụ5432 chỉ cho môi trường mới.
- JWT_SECRET_KEY: chuỗi ngẫu nhiên>=32ký tự; JWT_ALGORITHM=HS256 và JWT_ACCESS_TOKEN_EXPIRE_MINUTES=60 có default.
- LLM_PROVIDER: `gemini` hoặc `openai` (mặc định để tương thích). Gemini dùng GEMINI_API_KEY, OpenAI dùng OPENAI_API_KEY; LLM_MODEL_NAME phải là ID API của model thuộc provider đã chọn. Xem [GEMINI_SETUP](GEMINI_SETUP.md). Thiếu key tương ứng không có câu trả lời giả. Có thể chạy retrieval/tests không key.
- CORS_ORIGINS: JSON allowlist frontend; production explicit HTTPS. VITE_API_BASE_URL phía frontend mặc định http://localhost:8000/api/v1; Docker build dùng /api/v1 cùng origin.
- DEV_SEED_PASSWORD: chỉ development seed thủ công,10–128ký tự; đểtrốngproduction. Không tự overwrite password cũ.
- Docker riêng: POSTGRES_PASSWORD (hex URL-safe) và JWT_SECRET_KEY trong root.env.docker; LLM_PROVIDER, key tương ứng và LLM_MODEL_NAME cho generation. Không tái sử dụng secret fixture. APP_ENV=production cần HTTPS CORS/DBpassword/JWT hợp lệ và không DEV_SEED_PASSWORD.

## Danh sách backend đầy đủ

APP_NAME, APP_ENV, API_V1_PREFIX, LOG_LEVEL,
EMBEDDING_MODEL_NAME, EMBEDDING_BATCH_SIZE, EMBEDDING_CACHE_DIR,
CHROMA_PERSIST_DIRECTORY,
LLM_PROVIDER, GEMINI_API_KEY, OPENAI_API_KEY, LLM_MODEL_NAME,
LLM_TIMEOUT_SECONDS, LLM_MAX_RETRIES, LLM_MAX_OUTPUT_TOKENS,
GEMINI_THINKING_LEVEL,
RAG_CHUNK_SIZE, RAG_CHUNK_OVERLAP, RAG_TOP_K, RAG_SCORE_THRESHOLD,
RAG_MAX_CONTEXT_CHARACTERS, RAG_MAX_QUESTION_CHARACTERS,
RAG_CANDIDATE_MULTIPLIER, RAG_SUMMARY_MAX_CHUNKS, RAG_SUMMARY_MAX_CHARACTERS,
RAG_SUMMARY_MAX_SOURCES,
DATABASE_URL, JWT_SECRET_KEY, JWT_ALGORITHM, JWT_ACCESS_TOKEN_EXPIRE_MINUTES,
UPLOAD_DIRECTORY, RESEARCH_STORAGE_PATH, MAX_UPLOAD_SIZE_MB, CORS_ORIGINS, DEV_SEED_PASSWORD.

Giá trị mặc định và comments: backend/.env.example. Frontend chỉ VITE_API_BASE_URL; root.env.docker.example có secret placeholders trống. API_V1_PREFIX chỉ chấp nhận /api/v1. Default phục vụ chat chưa được tự đổi theo pilot; người dùng phải chọn cấu hình nghiên cứu rõ ràng. Không đặt database URL có credentials hoặc JWT/Gemini/OpenAI key vào VITE_*.

`RESEARCH_STORAGE_PATH` mặc định `backend/data/research/runtime`; đường dẫn tương đối neo theo backend. Storage phải tách khỏi `UPLOAD_DIRECTORY` và `CHROMA_PERSIST_DIRECTORY`. Compose dùng volume `research_data` tại `/app/data/research/runtime`. Chạy một backend coordinator cho storage này; sao lưu cả thư mục để giữ dataset, bản chụp nguồn, kết quả và điểm thủ công.

## Giới hạn trả lời

`RAG_CANDIDATE_MULTIPLIER=3` chỉ mở rộng ứng viên khi sinh
câu trả lời; `Retriever.retrieve` và Hit/MRR của retrieval vẫn dùng Top K gốc.
Tóm tắt toàn phạm vi dùng tối đa `RAG_SUMMARY_MAX_CHUNKS=1000`,
`RAG_SUMMARY_MAX_CHARACTERS=40000` ký tự text và
`RAG_SUMMARY_MAX_SOURCES=30` trích dẫn khác nhau. Vượt giới hạn đầu vào sẽ báo lỗi
trước khi gọi LLM; số trích dẫn cũng được kiểm tra sau sinh. Không âm thầm tóm tắt
một phần rồi gọi đó là toàn bộ tài liệu.

`.env.example`/Compose đặt ngân sách output 4096; `Settings` giữ mặc định 1024
để tương thích khi không có env. Local Gemini đang dùng 8192 và
`GEMINI_THINKING_LEVEL=low` sau kiểm chứng trên hai PDF. Thinking level là tùy
chọn cho model Gemini hỗ trợ `thinkingLevel`; bỏ biến hoặc để trống để dùng mặc
định của model. Các model cũ không hỗ trợ cần để trống. Thay model, output budget
hoặc thinking level tạo cấu hình nghiên cứu mới, không ghép với kết quả cũ.

## Chỉ dùng kiểm thử

BUSINESS_TEST_DATABASE_URL phải PostgreSQL database tên *_test; BROWSER_TEST_DATABASE_URL bị guard đúng smart_learning_rag_browser_test local. Frontend suite dùng RUN_REAL_BACKEND=1, BROWSER_TEST_API_URL và VITE_API_BASE_URL test8123; PLAYWRIGHT_BROWSERS_PATH chỉ đường dẫn browser cache. Không dùng browser harness làm backend runtime hoặc trỏ vào dữ liệu ứng dụng. HF_HUB_OFFLINE/TRANSFORMERS_OFFLINE optional cho smoke model cached, không required runtime.
