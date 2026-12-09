# Kiểm chứng hiệu năng cục bộ ngày 04/11/2026

Đã đo thao tác thật trên fixture PDF/DOCX tổng hợp bằng model embedding đã có sẵn. Đây là **profile thao tác cục bộ trên dữ liệu tổng hợp**, không phải thí nghiệm học thuật, kiểm thử người dùng, benchmark corpus thật hoặc cam kết năng lực triển khai.

Công cụ sẵn có đã đáp ứng các phạm vi độc lập nên không thêm một CLI benchmark trùng lặp:

| Công cụ | Phạm vi và giới hạn |
| --- | --- |
| `app/evaluation/performance.py`, `scripts/measure_performance.py` | Index PDF trong Chroma tạm, đo truy xuất gồm query embedding; LLM chỉ khi có tùy chọn rõ ràng. CLI cũ mặc định append CSV nghiên cứu, vì vậy đợt này gọi hàm có sẵn với cấu hình cô lập và không chạy đường ghi mặc định. |
| `app/operations/load_probe.py`, `scripts/measure_local_load.py` | GET metadata loopback, giới hạn số request/concurrency/tốc độ/thời gian, không đọc body hoặc gọi route sinh câu trả lời. Không chứng minh năng lực LLM hoặc mạng công khai. |
| `scripts/compare_retrieval_v2.py` | Vector/BM25/Hybrid trên cùng corpus đóng băng, số lần lặp và độ trễ từng phương pháp. Tìm cosine trong bộ nhớ; không phải độ trễ Chroma. |

36 test có sẵn của performance core và load probe đã chạy thành công. Probe HTTP không được chạy vào server thật trong đợt này, nên upload HTTP và dashboard vẫn chưa có số đo mới.

Môi trường đo lúc `2026-11-04T11:44:16Z`: macOS 26.3, arm64, 8 CPU logic, Python 3.12.11, sentence-transformers 5.7.0, torch 2.14.1, Chroma 1.5.9, PyMuPDF 1.28.2, Pydantic 2.14.1. Torch được giới hạn 2 luồng intra-op và 1 luồng inter-op. Các test/tác vụ phát triển khác có thể chạy trên cùng máy; không kiểm soát trạng thái nguồn điện, nhiệt hoặc toàn bộ tải hệ thống.

Model local `sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2`, snapshot `e8f8c211226b894fcb81acc59f3b34ba3efd5f42`, output 384 chiều. Hash weights/config trước và sau phép đo: `3c9d432895851cff0669a2299604bc3ae79a634ace2de06c25f205f54ab8ddb6`. Bật `HF_HUB_OFFLINE=1`, `TRANSFORMERS_OFFLINE=1`; dùng `Settings(_env_file=None)` và cache/index trong thư mục tạm. Không thay model/index của ứng dụng.

PDF tổng hợp 3196 byte, 4 trang, 24 chunk, `chunk_size=500`, `chunk_overlap=100`, `top_k=5`, cosine threshold `0.0`, vector retrieval. Model được nạp lazy trong lần index đầu; 4 lần sau dùng cùng model đã nạp và upsert lại đúng chunk ID trong Chroma tạm.

| Thao tác thực sự được đo | Số mẫu | Kết quả |
| --- | ---: | ---: |
| Index PDF lần đầu, gồm import/nạp model lazy | 1 | 6394.37 ms |
| Index PDF lặp, model đã nạp, upsert cùng ID | 4 | Trung bình 309.46 ms |
| Truy xuất PDF lặp, gồm query embedding | 4 | Trung bình 10.86 ms |
| DOCX extraction + structure + kiểm tra byte gốc | 10 | Trung bình 5.30 ms |
| DOCX text cleaning | 10 | Trung bình 0.75 ms |
| DOCX chunking | 10 | Trung bình 1.94 ms |

DOCX tổng hợp 1429 byte có heading, 200 đoạn Việt–Anh và 10 hàng bảng; đầu ra 211 `SEGMENT`, 211 chunk, 1 bảng. Không OCR, embedding hoặc truy xuất Word trong phép đo này. SHA256 của các fixture được kiểm trước và sau, không có thay đổi byte. Các fixture và Chroma dùng thư mục tạm đã được dọn; không ghi database nghiệp vụ, thư mục upload, index ứng dụng hoặc kết quả nghiên cứu lịch sử.

Quan sát lần đầu và lần lặp có điều kiện cache khác nhau; không dùng chênh lệch đó để tuyên bố một thay đổi code cải thiện hiệu năng. Mẫu nhỏ và fixture đơn giản chưa cho phép suy ra P95 ổn định, độ trễ tài liệu dài, giới hạn concurrency hoặc SLA. Không tối ưu thuật toán chỉ dựa trên các số này.

Số đo thô, môi trường, fingerprint, điều kiện từng lượt và script profile nằm trong thư mục riêng mới có quyền `0700`: [performance-private/measurements.json](verification/master-upgrade-2026-11-04/performance-private/measurements.json). Script `reproduce.py` cùng thư mục ghi rõ fixture; để chạy lại, sao chép script ra thư mục tạm và đổi biến `output` sang một thư mục mới trước khi chạy từ `backend` với `PYTHONPATH=.`. Không ghi đè kết quả cũ. Các số hiện tại được giữ như quan sát của lần chạy này, không phải giá trị kỳ vọng cho lần chạy sau.

Chưa đo mới: upload HTTP, SQL persistence, OCR latency, LLM generation, tổng luồng chat, dashboard, mạng công khai và khả năng phục vụ người dùng đồng thời. `llm_latency_ms` và `total_rag_latency_ms` giữ `null`. Cần một đợt đo được cho phép trên corpus và môi trường triển khai thật để đáp ứng đầy đủ Phase 8.4.
