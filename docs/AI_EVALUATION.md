# Đánh giá chất lượng AI

Cập nhật: **2026-11-04**. Phân biệt retrieval đúng locator, citation hợp lệ về cấu trúc, chất lượng ngữ nghĩa, phản hồi người dùng và human approval. Chúng không phải cùng một chỉ số.

## Dữ liệu và quy trình

[AnswerQualityInput](../backend/app/evaluation/answer_quality_schemas.py) nhận question, reference_answer, system_answer và trusted RetrievedChunk từ **GENERATION run hoàn tất**. [AnswerQualityService](../backend/app/services/answer_quality_service.py) kiểm tra nguồn frozen và fingerprint trước đọc/ghi sidecar `quality/<fingerprint>.json`. Thay đầu vào không tái sử dụng bản chấm cũ. Review có actor từ auth, timestamp, expected_revision, decision và events; client không tự chọn reviewer identity. AI suggestion và human review được lưu riêng; AI không tự duyệt thành human approval.

```mermaid
flowchart LR
  Frozen[Completed GENERATION run + verified frozen sources] --> Inputs[Exact question / reference / answer / evidence]
  Inputs --> Fingerprint[Input fingerprint]
  Fingerprint --> Human[Authenticated reviewer + expected revision]
  Fingerprint --> OptIn[Explicit external-processing opt-in]
  OptIn --> Judge[Independent LLMQualityJudge]
  Judge --> Validate[Strict JSON + anchored claims / exact source quotes]
  Human --> Validate
  Validate --> Sidecar[Version-bound sidecar; historical output unchanged]
  Sidecar --> Metrics[Nullable metrics / denominators / reviewer agreement]
```

## Rubric và validation

Correctness, faithfulness, relevance, completeness, refusal có score độc lập **0/1/2 hoặc null**. Reference answer dùng đánh giá đúng/đủ, không thay thế grounding evidence. Claim cần exact answer quote; khi quote lặp phải có offset rõ. Evidence ID phải thuộc nguồn trusted; quote phải thật sự xuất hiện trong đúng nguồn. Citation semantic review bao phủ citation thực của claim; `supports_claim=true` cần quote. Extra JSON fields, duplicate keys, NaN/Infinity, score sai range hoặc source/quote bịa bị từ chối.

[LLMQualityJudge](../backend/app/evaluation/quality_judge.py) giữ prompt version/provenance/provider/model/attempts/latency và fingerprint. Có tối đa một retry format/grounding theo cấu hình giới hạn; transport/configuration failure không bị replay như lỗi JSON. Error record chỉ giữ metadata an toàn, không lưu response thô chứa dữ liệu nhạy cảm. Một bản chấm hợp schema vẫn cần người kiểm tra ngữ nghĩa.

## Metrics có mẫu số

[quality_metrics](../backend/app/evaluation/answer_quality.py) chuẩn hóa rubric theo mẫu số 2 của ô đã chấm. Citation precision dùng judgment hỗ trợ thực; citation coverage chỉ tính khi reviewer khai báo danh sách claim hoàn chỉnh và đã xét các claim cần citation. Refusal metric cần expected behavior và observed behavior rõ ràng. Null không biến thành 0. Tổng hợp cộng numerators/denominators của phần đã đo và trả sample counts.

Cohen's Kappa không trọng số chỉ tính trên các item cả hai reviewer đã chấm; ít hơn hai cặp hoặc expected agreement bằng 1 trả null kèm paired_count. Không báo “đồng thuận hoàn hảo” khi thống kê không xác định.

## API, bảng tính và bằng chứng

[Quality API](../backend/app/api/v1/answer_quality.py) dành ADMIN: GET quality, PUT review, POST judge có opt-in, export CSV/JSON. Dataset editor hỗ trợ import/export CSV/XLSX qua [research API](../backend/app/api/v1/research.py); XLSX một worksheet inert có giới hạn, từ chối formula/macros/external relationships. Không mô tả XLSX dataset như endpoint export quality review chưa tồn tại.

**CHƯA CÓ DỮ LIỆU** cho judge thật, rubric trên câu trả lời nghiên cứu mới, semantic citation precision/coverage, Kappa của chuyên gia và mức cải thiện generation. Gemini evaluation vẫn hoãn; tests dùng provider giả/case phân tích để kiểm cơ chế. [TEST_REPORT](TEST_REPORT.md) ghi trạng thái; [EVALUATION_QUESTION_REVIEW](EVALUATION_QUESTION_REVIEW.md) giữ protocol duyệt câu hỏi.
