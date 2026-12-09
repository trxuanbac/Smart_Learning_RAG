# Roadmap triển khai master prompt

Đã audit01/11/2026; triển khai tiếp theo theo thứ tự. Kiến trúc bổ sung, không viết lại phần đang hoạt động.

| Phase | Sản phẩm kiểm chứng được | Tái sử dụng | Phụ thuộc ngoài |
| --- | --- | --- | --- |
| 0 | Audit/gaps/architecture/teststrategy + baseline | Source và artifact hiện có | Office runtime/Docker cần kiểm riêng |
| 1 | Evaluation JSON/claims/metrics, humanreview có actor/history, API+UI/exports | ResearchService/Repository, run frozen, Gemini provider | Chạy judge thật cần quyết định provider/dữ liệu; người chấm độc lập |
| 2 | Benchmarkv2 vector/BM25/hybrid và goldmetrics; reranker chỉ khi có cơ sở | LexicalSearchStore, Retriever, comparison export | Corpus/goldreview cho kết luận nghiên cứu |
| 3 | Word structure sidecar và kiểm thử ngôn ngữ | WordDocumentLoader/snapshot, supplementalprotocol | Nhãn Việt–Anh/thửGeminithật riêng |
| 4 | Viewersearch + readingprogress + exactsegmentnavigation | Sharedheader/toolbars, PDF.js, authenticatedWordtext | Scansearch chỉ khi có text/OCR thật |
| 5 | Adminquality/feedback/AIrequest/sourcehealth, dữ liệu thật | SQLmessages/feedback, HTTPmetrics/researchreports | Token/cost cần providerusage/price metadata thật |
| 6 | Authhardening/sessionrevocation/verification/recovery code | User/token_version/SMTPreset | SMTPreceipt thật và Googlecloudsettings |
| 7 | UATtasks + datarecording/anonymizedexport | Existingreviewtask sheets | Người tham gia thực tế |
| 8 | Đo và tối ưu đúng bottleneck, backend/frontendregression | Existingloadprobe/dependencylocks/backup | Publichost/loadtest ngoài phạm vi local |
| 9 | Báo cáo từngphase, sơ đồ và tài liệu cuối, trạng thái trung thực | Luận văn/slides/acceptancehistory | Thông tin/mẫu trường và chữ kýngười duyệt |

Không đổi mô hình embedding/chỉ mục thật, không ghi đè .env, không đổi nhãn hoặc run nghiên cứu cũ. Hạng mục có code tương tự được xác minh và nối vào workflow thay vì nhân bản module.
