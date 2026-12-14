# Tài liệu dự án Smart Learning RAG

Mục lục các tài liệu đang dùng. Biên bản nghiệm thu từng đợt và nhật ký nâng cấp cũ đã được lược bỏ; nếu cần tra cứu, xem lịch sử Git.

## 1. Tổng quan và thiết kế

| Tài liệu | Nội dung |
| --- | --- |
| [PROJECT_OVERVIEW](PROJECT_OVERVIEW.md) | Mục tiêu, phạm vi, vai trò người dùng |
| [SYSTEM_ARCHITECTURE](SYSTEM_ARCHITECTURE.md) | Kiến trúc thành phần và ranh giới module |
| [DATABASE_DESIGN](DATABASE_DESIGN.md) | Thiết kế cơ sở dữ liệu, sơ đồ ERD |
| [API](API.md) · [API_INVENTORY](API_INVENTORY.md) | Đặc tả và danh mục endpoint `/api/v1` |
| [PROJECT_CONTRACT](PROJECT_CONTRACT.md) · [naming_audit](naming_audit.md) | Hợp đồng kiến trúc và quy ước đặt tên (dùng bởi `backend/scripts/audit_project_contract.py`) |

## 2. Lõi RAG

| Tài liệu | Nội dung |
| --- | --- |
| [RAG_PIPELINE](RAG_PIPELINE.md) | Luồng chia đoạn, embedding, truy xuất lai, reranker, sinh câu trả lời, cơ chế trích dẫn |
| [DOCUMENT_PROCESSING](DOCUMENT_PROCESSING.md) | Xử lý PDF, DOC, DOCX |

## 3. Thực nghiệm và đánh giá

| Tài liệu | Nội dung |
| --- | --- |
| [RESEARCH_RESULTS](RESEARCH_RESULTS.md) | Kết quả nghiên cứu tổng hợp (V1 và V2) |
| [HYBRID_SEARCH_EXPERIMENT](HYBRID_SEARCH_EXPERIMENT.md) | Đối chứng Vector, BM25, Hybrid RRF, Hybrid + Reranker |
| [EVALUATION](EVALUATION.md) | Phương pháp đánh giá truy xuất và chất lượng câu trả lời |
| [EVALUATION_QUESTION_REVIEW](EVALUATION_QUESTION_REVIEW.md) · [HOLDOUT_QUESTION_REVIEW](HOLDOUT_QUESTION_REVIEW.md) | Bộ câu hỏi phát triển và kiểm định, nguồn chuẩn |
| [RESEARCH_GUIDE](RESEARCH_GUIDE.md) | Cách chạy lại thực nghiệm, CI và đo tải |
| [RESEARCH_LABEL_REVIEW](RESEARCH_LABEL_REVIEW.md) | Biên bản rà soát nhãn được luận văn trích dẫn |

Dữ liệu và bằng chứng gốc: [research/](research/), [review/](review/), [verification/](verification/), [report_assets/](report_assets/).

## 4. Cài đặt, cấu hình và vận hành

| Tài liệu | Nội dung |
| --- | --- |
| [RUNBOOK](RUNBOOK.md) | Lệnh chạy local, test, nghiên cứu, Docker |
| [ENVIRONMENT](ENVIRONMENT.md) | Biến môi trường |
| [GEMINI_SETUP](GEMINI_SETUP.md) · [GOOGLE_AUTH_SETUP](GOOGLE_AUTH_SETUP.md) · [OCR_SETUP](OCR_SETUP.md) · [ACCOUNT_RECOVERY_SETUP](ACCOUNT_RECOVERY_SETUP.md) | Cấu hình dịch vụ ngoài |
| [DEPLOYMENT_GUIDE](DEPLOYMENT_GUIDE.md) | Triển khai và cấu hình production |
| [BACKUP_RESTORE](BACKUP_RESTORE.md) | Sao lưu và khôi phục |
| [USER_GUIDE](USER_GUIDE.md) | Hướng dẫn sử dụng theo vai trò |

## 5. Kiểm thử, bảo mật, hạn chế

| Tài liệu | Nội dung |
| --- | --- |
| [TEST_REPORT](TEST_REPORT.md) | Chiến lược và kết quả kiểm thử |
| [SECURITY_REVIEW](SECURITY_REVIEW.md) | Rà soát bảo mật |
| [KNOWN_LIMITATIONS](KNOWN_LIMITATIONS.md) | Hạn chế và phần chưa xác minh |
| [CHANGELOG](CHANGELOG.md) | Lịch sử thay đổi |

## 6. Luận văn và bảo vệ

| Thư mục / tài liệu | Nội dung |
| --- | --- |
| [thesis/](thesis/BUILD.md) | Bản thảo luận văn và cách build |
| [defense/](defense/slides.md) | Slide, [kịch bản demo](defense/demo_script.md), câu hỏi dự kiến |
| [GRADUATION_DELIVERY](GRADUATION_DELIVERY.md) | Đóng gói khoá luận, slide, mã nguồn |
| [submission/](submission/) | Sản phẩm xuất ra (sinh tự động, không sửa tay) |
