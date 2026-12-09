# E2E acceptance test

> Bản ghi lịch sử trước đợt hoàn thiện luận văn ngày 19/10/2026. Những nhận xét thiếu PDF/key/kết quả bên dưới mô tả thời điểm cũ; trạng thái hiện tại xem [RESEARCH_RESULTS](RESEARCH_RESULTS.md), [ANSWER_QUALITY_ACCEPTANCE](ANSWER_QUALITY_ACCEPTANCE.md) và [giao thức đã khóa](research/study_protocol.json).

Audit2026-10-17. PASS tự động chỉ chứng minh chức năng với PDF fixture và LLM mock có nhãn; không chứng minh chất lượng nghiên cứu trên giáo trình hoặc OpenAI thật. PARTIAL cho các bước cần kiểm tra thực tế còn thiếu.

| Scenario | Automated evidence | Manual real-data status |
| --- | --- | --- |
| 1 Admin đăng nhập, quản lý user, major/subject, promote lecturer | PASS: browser/backend.spec.ts và business auth/catalog/admin | PASS chức năng; account demo dùng env seed |
| 2 Lecturer upload SUBJECT → chunks/vectors → READY | PASS: real PDF/PyMuPDF/local embedding/Chroma/PostgreSQL qua browser; API failure compensation tests | PARTIAL: cần PDF học tập thật của bạn |
| 3 Student DOCUMENT chat, persisted answer/citation | PASS: test_chat.py DOCUMENT và backend source FK/history | PARTIAL: chưa gọi LLM thật/đối chiếu chất lượng |
| 4 PRIVATE_DOCUMENT chat uploader | PASS: API và browser private chat | PARTIAL: generation thật chưa chạy |
| 5 Student khác đọc private document/conversation bị từ chối trực tiếp API | PASS: business private/conversation tests; browser kiểm tra tài khoản khác | PASS policy ứng dụng |
| 6 SUBJECT hai PDF, chỉ đúng môn/shared/READY | PASS: test_subject_retrieval_uses_two_ready_pdfs_and_excludes_other_scopes; browser subject chat | PARTIAL: cần câu hỏi tổng hợp và hai PDF thật |
| 7 OUT_OF_SCOPE không hallucinate khi không nguồn đạt ngưỡng | PASS: corpus không rỗng, orthogonal query, exact fallback và no LLM call; browser kiểm tra fallback | PARTIAL: chưa calibrate threshold/câu World Cup2018 trên corpus thật |

PDF view: browser đã fetch nguồn có Bearer, mở blob #page=1, xem excerpt và đóng dialog; source access denied có unit test. Responsive đã kiểm tra1440px và390px, không horizontal page overflow. UI role guard redirect student khỏi /admin/users; backend vẫn kiểm tra độc lập.

Manual citation checklist (chưa thực hiện): chọn ít nhất 10 câu đã có nhãn; lưu question_id/model/config/answer; mở đúng PDF và page_number; đánh dấu evidence hỗ trợ từng khẳng định, chấm0–2 theo EVALUATION.md; ghi lỗi và cách xử lý vào notes. Không đánh PASS citation semantics chỉ vì file/page hiện đúng trong UI.

Exact test/build/migration totals ở FINAL_ACCEPTANCE_REPORT.md. Không phát hành checklist “tất cả PASS” khi chưa có real-data validation.

Browser cuối cùng còn kiểm tra Student đi Ngành học → Môn học có major_id filter, upload tại Tài liệu cá nhân, private PDF response no-store và direct file access403 cho tài khoản khác. Không có unhandled JavaScript errors trong hai full-stack flows.
