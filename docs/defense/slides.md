---
title: "Xây dựng hệ thống hỏi đáp tài liệu học tập"
subtitle: "SV: Trần Xuân Bắc (1771020068 · CNTT 17-05) — GVHD: ThS. Phạm Văn Tiệp · ĐH Đại Nam"
lang: vi
---

## Bối cảnh và bài toán

- Giáo trình PDF, Word dài; tìm từ khóa rời rạc dễ sót ý.
- LLM thuần dễ suy diễn ngoài phạm vi giáo trình môn học.
- Yêu cầu: hỏi đáp đúng quyền lớp học phần, dẫn đúng trang nguồn.
- Tự động từ chối khi học liệu không đủ bằng chứng.

::: notes
Giới thiệu đầy đủ tên đề tài, ngành Hệ thống thông tin, Khoa CNTT, Trường Đại học Đại Nam. Nhấn mạnh mục tiêu tạo đường đi liền mạch và kiểm chứng được từ câu hỏi tới trang PDF hoặc đoạn Word gốc.
:::

## Đóng góp chính của hệ thống

- Tiếp nhận PDF, DOC, DOCX gốc; gắn ngữ cảnh đề mục chương/mục.
- Truy xuất lai hai giai đoạn: Vector + BM25 (RRF) + Reranker.
- Phân quyền 3 vai trò mở rộng tới đăng ký lớp học phần (SUBJECT RBAC).
- Không gian đối chiếu nguồn Split-Screen và Trắc nghiệm / Flashcards 3D.

::: notes
Đóng góp tập trung vào kiến trúc phần mềm phân tách sạch theo PROJECT CONTRACT (63/63 mục đạt), kiểm soát nguồn trích dẫn CommonMark, phân quyền nghiệp vụ đào tạo và quy trình thực nghiệm tái lập có mã băm SHA-256.
:::

## Kiến trúc hệ thống

![React — FastAPI — PostgreSQL — Chroma — LLM](docs/thesis/figures/hinh-2-1-system-architecture.png)

::: notes
Giải thích ba tầng: Giao diện React 19 / TypeScript; Tầng nghiệp vụ FastAPI + PostgreSQL 18 (8 bảng lõi + 7 bảng học tập, chuẩn hóa) kiểm tra quyền trước khi gọi RAG; Lõi RAG + ChromaDB (vector 384 chiều) + Gemini/OpenAI qua adapter độc lập.
:::

## Phân quyền nghiệp vụ và lớp học phần

- Ba vai trò chuẩn: ADMIN, LECTURER, STUDENT.
- Bảo toàn 8 bảng SQL lõi; lớp học phần qua sidecar khóa nguyên tử; 7 bảng học tập theo vai trò thêm bằng migration riêng.
- Môn kiểm soát lớp: chỉ GV phụ trách tải tài liệu SUBJECT.
- Chỉ sinh viên đã đăng ký học phần được đọc, hỏi đáp và tạo Quiz.

::: notes
Làm rõ điểm nhấn chuyên ngành Hệ thống thông tin: tài liệu PRIVATE chỉ chủ sở hữu truy cập; tài liệu SUBJECT tuân thủ phân công giảng viên và đăng ký học phần ngay trong truy vấn SQL và bước xác thực hội thoại.
:::

## Lõi RAG hai giai đoạn và kiểm chứng nguồn

- Heading-aware Chunking gắn đường dẫn Chương > Mục cho đoạn kế thừa.
- Giai đoạn 1: kết hợp Vector Cosine và BM25 bằng RRF (k = 60).
- Giai đoạn 2: Reranker chấm độ phủ IDF thuật ngữ, cụm từ và đề mục.
- Xác thực liên kết source:chunk_id; hỗ trợ tự phục hồi 1 lượt và streaming.

::: notes
Nhấn mạnh RetrievedChunk.score luôn giữ giá trị tương đồng cosine thật để hiển thị minh bạch, còn thứ tự rank phản ánh kết quả hợp nhất và xếp hạng lại. Tóm tắt tài liệu dài tới 200.000 ký tự có luồng chia nhóm riêng.
:::

## Không gian học tập chủ động và giao diện

- Hỏi đáp đa tài liệu theo môn hoặc chọn lọc tập giáo trình ngay trong khung Chat.
- Split-Screen kéo giãn linh hoạt: đọc câu trả lời song song trang PDF/Word.
- Phòng ôn tập chủ động: sinh đề Trắc nghiệm 4 đáp án & Flashcards 3D.
- Mọi câu hỏi trắc nghiệm đều kiểm tra whitelist chunk_id nguồn thật.
- Giao diện Warm Notebook 3D đồng bộ Sáng / Tối, song ngữ Việt – Anh.

::: notes
Trình bày trải nghiệm người học: bấm vào trích dẫn hoặc thẻ Flashcard sẽ lật ngay tới đúng trang PDF hoặc đoạn Word tương ứng để tự kiểm chứng lời giải thích.
:::

## Không gian riêng theo vai trò

- Giảng viên: thư viện bộ ôn tập, ngân hàng câu hỏi riêng theo môn, nhập câu hỏi Excel (`.xlsx`), AI viết lại từng câu, hẹn giờ mở, giới hạn lượt làm; thống kê từng câu và xuất Word / PDF / Excel.
- Sinh viên: chuông bài tập mới, góc ôn tập có tiến độ, bài kiểm tra bấm giờ và lịch ôn cách quãng 1–3–7 ngày; sổ tay trích dẫn.
- Quản trị viên: đổi phạm vi tài liệu không cần nhúng lại, cảnh báo tài liệu lỗi, mức sử dụng theo môn, nhật ký thao tác.
- Bảo toàn đúng 15 bảng SQL chuẩn hóa (8 bảng lõi + 7 bảng học tập theo vai trò).

::: notes
Nhấn mạnh quyền riêng tư: thống kê chỉ tính câu hỏi của sinh viên, không trả định danh, và nội dung câu hỏi chỉ hiện khi từ ba người học đã hỏi. Bộ ôn tập không được trích tài liệu riêng tư; nhật ký không ghi tài liệu cá nhân của người học.
:::

## Thiết kế thực nghiệm Chương 4

- Corpus: 2 PDF môn Máy chủ mạng (117 trang vật lý, 104 trang có văn bản).
- Cấu hình cố định trước kiểm định: 500 ký tự, overlap 100, Top K = 5 (115 đoạn).
- Tập phát triển: 15 câu (12 trong phạm vi, 3 ngoài phạm vi OOS).
- Tập kiểm định: 30 câu (24 trong phạm vi, 6 ngoài phạm vi OOS).

::: notes
24 trang nguồn chuẩn của tập kiểm định không trùng trang chuẩn của tập phát triển. Đánh giá đúng UUID tài liệu và số trang vật lý PDF; không đưa đáp án tham chiếu vào ngữ cảnh sinh.
:::

## Kết quả truy xuất baseline V1 (Vector thuần)

| Chỉ số | Phát triển | Kiểm định |
| --- | ---: | ---: |
| Hit@1 | 9/12 | 19/24 |
| Hit@3 | 11/12 | 21/24 |
| Hit@5 | 11/12 | 22/24 |
| MRR@5 | 0,8333 | 0,8438 |

::: notes
Đây là mốc lịch sử V1 dùng Vector thuần trước khi bật Hybrid và Reranker. Hai câu lọt ngoài Top 5 trên bộ kiểm định là TEST003 (Apache, Nginx, IIS trang 34) và TEST010 (Local Loop trang 10).
:::

## So sánh cấu hình V1 trên bộ kiểm định

| Cấu hình | Hit@1 | Hit@3 | Hit@5 |
| --- | ---: | ---: | ---: |
| 300/50/K3 | 19/24 | 22/24 | — |
| 500/100/K5 | 19/24 | 21/24 | 22/24 |
| 800/100/K5 | 18/24 | 21/24 | 22/24 |
| 1000/100/K5 | 18/24 | 21/24 | 22/24 |

::: notes
Cấu hình 300/50/K3 chỉ lấy Top 3 nên Hit@5 để trống đúng nguyên tắc đo lường. Cấu hình 500/100/K5 được giữ cố định sang thực nghiệm đối chứng V2.
:::

## Đối chứng truy xuất V2 (Holdout V2)

| Cấu hình | Hit@1 | Hit@3 | Hit@5 |
| --- | ---: | ---: | ---: |
| Vector · K5 | 19/24 | 21/24 | 22/24 |
| Hybrid RRF | 20/24 | 23/24 | 24/24 |
| Hybrid+Rerank | 23/24 | 23/24 | 24/24 |
| BM25 · K5 | 23/24 | 24/24 | 24/24 |

::: notes
Trên cùng corpus đóng băng và tập kiểm định V2: Hybrid RRF khôi phục cả TEST003 và TEST010 vào Top 5 (đạt 24/24 = 100%). Khi thêm tầng HybridAcademicReranker, Hit@1 tăng vọt từ 19/24 (79,17%) lên 23/24 (95,83%) và MRR@5 tăng từ 0,8438 lên 0,9667. Giải thích thêm BM25 cao do slide chứa thuật ngữ lệnh chính xác, nhưng Hybrid+Rerank cần thiết cho câu hỏi diễn đạt tự nhiên và song ngữ.
:::

## Đánh giá sinh câu trả lời và từ chối OOS (Study V2)

| Chỉ số đo tự động | Phát triển | Kiểm định |
| --- | ---: | ---: |
| Khớp tài liệu nguồn | 11/12 | 23/24 |
| Hit@5 | 12/12 | 24/24 |
| Khớp đúng trang nguồn | 11/12 | 23/24 |
| Từ chối đúng câu OOS | 3/3 | 6/6 |

::: notes
Chạy trực tiếp trên gemini-3.5-flash-lite với Hybrid + Reranker: khớp đúng tài liệu và trang nguồn đạt 23/24 (95,83%) trên tập kiểm định V2, độ trễ trung vị p50 khoảng 6,27 giây (truy xuất chỉ 227 ms). Đặc biệt cả 3/3 và 6/6 câu ngoài phạm vi đều được từ chối chính xác 100% dù có ứng viên cosine tới 0,66. Ca thiếu nguồn duy nhất trên Holdout V2 là TEST010 do lọc ngưỡng cosine 0,3, và mô hình đã từ chối trung thực thay vì bịa kiến thức ngoài tài liệu.
:::

## Kiểm chứng phần mềm và đảm bảo chất lượng

- Tuân thủ hợp đồng kiến trúc: 70/70 mục PROJECT CONTRACT đạt CORRECT (128 API).
- Backend Pytest: hơn 2.000 bài kiểm thử lõi RAG, nghiệp vụ, đánh giá và vận hành.
- Frontend Vitest & Build: gần 600 bài kiểm thử thành phần/trang đạt, 0 lỗi TypeScript.
- Đóng gói tự động: khóa luận DOCX/PDF/HTML, slide PPTX và ZIP mã nguồn sạch.

::: notes
Phân biệt rõ số bài kiểm thử phần mềm tự động đảm bảo tính đúng đắn kỹ thuật và phân quyền, tách bạch với bộ câu hỏi thực nghiệm học thuật ở Chương 4.
:::

## Giới hạn và hướng phát triển

- Corpus thực nghiệm hiện tại gồm 2 PDF của một môn; cần mở rộng đa môn.
- Phiếu chấm ngữ nghĩa thủ công (correctness/faithfulness) chờ chuyên gia chấm độc lập.
- Tinh chỉnh ngưỡng lọc riêng cho nhánh từ vựng BM25 (trường hợp TEST010).
- Mở rộng đánh giá thực nghiệm cho tài liệu Word dài và hỏi đáp chéo ngôn ngữ.

::: notes
Trình bày thẳng thắn và cầu thị các ranh giới học thuật: không tự điền điểm chấm con người, ghi nhận rõ nguồn gốc bộ nhãn và hướng cải tiến ngưỡng lọc lai cho giai đoạn tiếp theo.
:::

## Kết luận

- Hoàn thiện hệ thống hỏi đáp, tóm tắt và ôn tập chủ động gắn nguồn PDF/Word.
- Bổ sung phân quyền lớp học phần (SUBJECT RBAC) đúng nghiệp vụ HTTT.
- Truy xuất Hybrid + Reranker đạt Hit@5 = 24/24 (100%), Hit@1 = 23/24 (95,83%).
- Sinh câu trả lời Gemini đạt 23/24 khớp trang nguồn và 100% từ chối đúng OOS.

::: notes
Cảm ơn thầy cô trong hội đồng bảo vệ đồ án tốt nghiệp và sẵn sàng lắng nghe câu hỏi, góp ý.
:::
