# Báo cáo kiểm thử nâng cấp

Cập nhật ngày **22/12/2026**. Phân loại: **IMPLEMENTED** = có code; **TESTED** = đã chạy test có phạm vi; **VERIFIED** = kết quả quan sát trực tiếp theo phạm vi; **BLOCKED** = cần dependency/dữ liệu/người tham gia chưa có. Test bằng fixture không biến thành kết quả nghiên cứu/UAT.

## Kiểm tra cục bộ ngày 22/12/2026

| Hạng mục | Bằng chứng | Giới hạn |
| --- | --- | --- |
| Word | Đã dựng tài liệu DOCX mẫu nhiều trang qua Unix socket. Đã kiểm tra giới hạn khung dữ liệu, mất kết nối, dọn kết quả dở và cấu hình Compose | Chạy LibreOffice trên macOS. Image kiểm thử cũ trên máy không có LibreOffice. Chưa chạy trọn bộ container từ Dockerfile mới |
| Sao lưu | PostgreSQL 18 tạm, mã hóa và giải mã bằng age 1.4.0, kiểm tra manifest, khôi phục vào database thứ hai, đối chiếu tên bảng và bản ghi mẫu | Image kiểm thử cũ có 8 bảng nghiệp vụ và 4 tệp trong bản sao lưu. Không dùng dữ liệu đang vận hành |
| Phiên bản dữ liệu | `alembic heads` và `alembic current` cùng trả về `a7c3e5f19b24` trên máy phát triển | Chỉ đọc phiên bản, không chạy migration |
| Email | Kiểm thử xác minh email và từ chối cấu hình SMTP thiếu thông tin | Chưa gửi thư thật |
| Đánh giá AI | Đã kiểm tra cấu trúc của 15 câu hỏi chính và 30 câu hỏi holdout v2 trong `backend/data/research/evaluation/`. Đã kiểm thử chính sách xử lý câu trả lời thiếu trích dẫn | Thư mục PDF nghiên cứu cục bộ đang trống. Chưa đo chất lượng câu trả lời mới |
| UAT | Đã tạo kho ghi nhận riêng tư bằng `scripts/uat.py init` trên máy phát triển | Chưa có người tham gia hoặc kết quả |

### Thời gian phản hồi API

Lúc 11 giờ 49 ngày 22/12/2026, công cụ `app.operations.load_probe` chạy trên loopback với một phiên demo sinh viên, tối đa 5 tác vụ đồng thời và giới hạn 20 yêu cầu mỗi giây. Mỗi endpoint nhận 25 lượt GET, gồm `/api/v1/auth/me`, `/api/v1/subjects`, `/api/v1/documents` và `/api/v1/conversations`.

Cả 100 lượt đều trả HTTP 200 trong tổng thời gian 5,416 giây. Độ trễ khi nhận header có trung vị 37,276 ms, p95 là 306,012 ms và tối đa 713,155 ms. Không tính thời gian đọc toàn bộ nội dung. Chưa đo tải nhiều tài khoản, truy xuất vector, sinh câu trả lời hay đường truyền Internet.

## Kết quả được phép ghi nhận

| Đợt chạy                         | Phạm vi / kết quả                                          | Giới hạn                                                                                     |
| -------------------------------- | ---------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Baseline 2026-11-01              | Backend 1.687 passed / 5 failed / 6 skipped trong sandbox  | Theo audit; lỗi runtime/Office cần tách môi trường                       |
| Recheck runtime lịch sử          | 6/6 case liên quan pass ngoài sandbox                      | Bao phủ 5 lỗi sandbox; không cộng vào full suite thành số pass mới                           |
| Viewer 2026-11-04                | 20 Vitest files / **85 tests passed**                      | Unit/component/source isolation và synthetic fixtures                                        |
| Viewer browser 2026-11-04        | **7 Playwright tests passed**, 1440/820/390px              | Real PDF.js/PNG renderer nhưng API bị intercept read-only; không provider/DB/người dùng thật |
| Auth targeted 2026-11-04         | **72 tests passed** theo kết quả targeted của đợt auth     | Không thay thế full backend suite hoặc SMTP receipt thật                                     |
| Global regression/build cuối đợt | **Đang tổng hợp; chưa có kết quả cuối trong tài liệu này** | Lấy log/chỉ số mới từ IMPLEMENTATION_STATUS khi root hoàn tất    |

Viewer typecheck từng pass khi source frontend ổn định. Lần cuối của worker viewer gặp imports AdminQuality đang được tạo bởi task song song; không ghi thành lỗi viewer hoặc tuyên bố global typecheck đã đạt. Root phải ghi kết quả fresh global typecheck/build sau khi các file mới hoàn tất. Prettier check của năm file sửa trong viewer handoff đã pass.

## Coverage theo tính năng

- Quality: [strict rubric/metrics](../backend/tests/evaluation/test_answer_quality.py), [judge](../backend/tests/evaluation/test_quality_judge.py), [service](../backend/tests/business/test_answer_quality_service.py), [API](../backend/tests/business/test_answer_quality_api.py) và [integration](../backend/tests/business/test_answer_quality_integration.py). Kiểm source IDs/quotes, JSON/revision/actor/frozen integrity/null/Kappa; kết quả full cuối đợt chưa được điền ở đây.
- Retrieval V2: [runner](../backend/tests/evaluation/test_retrieval_comparison_v2.py), [metrics](../backend/tests/evaluation/test_retrieval_comparison_v2_metrics.py), [CLI](../backend/tests/evaluation/test_retrieval_comparison_v2_cli.py). Analytical fixtures không phải nghiên cứu mới.
- Word: [structure](../backend/tests/rag/test_word_structure.py), [same-pass indexing](../backend/tests/rag/test_indexing_word_structure.py), [persistence](../backend/tests/business/test_word_structure_persistence.py), [migration](../backend/tests/business/test_word_structure_migration.py).
- Auth: [sessions](../backend/tests/business/test_auth_sessions.py), [verification](../backend/tests/business/test_email_verification.py), [throttle](../backend/tests/operations/test_login_throttle.py). SMTP dùng transport test; không tuyên bố có thư thật.
- Viewer: Unicode/cancellation/scan gaps, trusted Word segments, stale approximate marks, repeat same-result navigation, Escape-before-dialog, default 100%, explicit Resume, user/version isolation và citation priority. [Browser spec](../frontend/e2e/document-search-progress.spec.ts), [new screenshots](verification/master-upgrade-2026-11-04/viewer).
- Monitoring/UAT: [telemetry tests](../backend/tests/rag/test_generation_telemetry.py), [admin aggregates](../backend/tests/business/test_admin_quality.py), [UAT schema/export](../backend/tests/evaluation/test_uat.py); implementation availability không chứng minh real traffic/UAT.

## Lệnh và chứng cứ viewer

Từ `frontend/`: `npm test -- <20 selected test files>` đã chạy 85 tests; danh sách cụ thể gồm utilities documentSearch/pdfSearch/readingProgress, hooks documentSearch/readingProgress/viewerShortcuts/sourcePreview/frozenWord, reader/search/toolbar/source components và ResearchEvidence. `npx playwright test e2e/document-search-progress.spec.ts --workers=1 --output=/private/tmp/master-viewer-final-browser` đạt 7/7. Browser local cần escalation vì sandbox không cho bind loopback; sau tool approval chỉ dùng intercepted synthetic API. Assertion không có mutation, request không mong đợi hoặc pageerror đều đạt.

Hai regression mới đã thấy đỏ trước sửa: end-of-document clamp đánh nhầm trang trước, Escape tool đến sau handler của dialog. Continuous layout trước sửa ghi đè scroll tới search hit; browser test sau sửa xác nhận repeat navigation và đóng tool giữ scroll.

230 PNG lịch sử và 155 protected hashes thuộc baseline cần kiểm toàn bộ bởi bước nghiệm thu chung; viewer chỉ ghi **6 PNG mới** vào November 4 folder. Không suy từ việc tạo ảnh mới rằng mọi historical hash đã được kiểm lại.

## Chưa được chứng minh

**CHƯA CÓ DỮ LIỆU** generation/judge thật của nâng cấp, hybrid comparison corpus thật, semantic quality do chuyên gia chấm, SMTP nhận thư, UAT participant và benchmark throughput mới. Không tính latency synthetic browser/unit test thành hiệu năng production. [KNOWN_LIMITATIONS](KNOWN_LIMITATIONS.md) theo dõi các giới hạn đó.

---

## Chiến lược kiểm thử và nghiệm thu

### Nguyên tắc

1. Tests dùng SQLite/tmp Chroma và corpus tổng hợp; PostgreSQL chỉ dùng DB riêng có hậu tố _test. Không reset DB thật.
2. Gemini/SMTP transport được giả lập chỉ trong test kỹ thuật; runtime dùng adapter thật, chưa có dữ liệu thì null/empty, không giả điểm nghiên cứu.
3. Quan sát test đỏ cho behavior mới, triển khai, chạy xanh rồi hồi quy theo phụ thuộc. Không nới validation để test qua.
4. Browser chạy tuần tự; backup/khôi phục PNG lịch sử trước/sau. Ảnh tài liệu riêng tư giữ ngoài hồ sơ công khai.
5. Unit/build thành công không chứng minh chính xác học thuật; học thuật cần nhãn/người chấm/đầu ra thật riêng.

### Lệnh baseline

```sh
cd backend
.venv/bin/python -m pytest -q
.venv/bin/python scripts/audit_project_contract.py
cd ../frontend
npm test
npm run build
npx playwright test --workers=1 --output=/private/tmp/smart-learning-rag-master-e2e
```

Full backend sandbox hiện1687pass/5fail/6skip; các runtime Office/font cần kiểm tra riêng ngoài sandbox. Kết quả chi tiết ghi trong report của phase; không biến skipped thành passed.

### Ma trận tối thiểu theo phase

| Phase | Unit/integration | E2E/regression |
| --- | --- | --- |
| 1 | Strict judge JSON, unsupported evidence, claim offsets, null denominators, actor/revision/history, role/frozen run | Research quality empty/error/review, citation/source, existing score contracts |
| 2 | BM25/vector/hybrid samecorpus, Unicode/technical terms, dedup, exactgold metrics, oldbundles | Existingcomparison import UI and frozenbenchmark integrity |
| 3 | Heading/table/list/order/sourcehash, stableSEGMENT, imageOCR limits | Wordsource/auth/nativepreview unchanged |
| 4 | Fulltext matches/cancellation/progress version+user isolation | 1440/900/390,CtrlF,nextprev,restoreposition,citationpriority,zoom100 behavior |
| 5 | RealSQL aggregates, correctdenominators,nullunmeasured, safeerrors,tokens unknown | Adminonly/dashboardempty+populated, no privatecontent leakage |
| 6 | Reset/verifytokenhash+expiry+replay,revocation,loginabuse | Googleonly/login/logout/password/recovery regressions; realSMTP separately |
| 7 | UAT record validation/anonymization/export | Realparticipants only; no automatic completion/satisfaction |
| 8/9 | Performance measurements isolated,dependency/config checks | Fullregression,build,contract,artifacthashes,health checks |

### Bằng chứng

Mỗi phase ghi command, exit code, passed/failed/skipped, giới hạn fixture/service. Các log chứa secret hoặc nội dung riêng không được đưa vào docs. Bản nghiên cứu đã khóa giữ nguyên; mỗi lần đo dùng thư mục mới.
