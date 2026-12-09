# Research evaluation guide

Có hai workflow: **web ADMIN** dùng PDF đã upload trong ứng dụng và **CLI legacy** dùng corpus thư mục. Cả hai tái sử dụng pipeline/evaluation hiện có; giữ naming, tám bảng nghiệp vụ, `UPLOAD_DIRECTORY` và các interface RAG. Kết quả thực của từng đợt ở [RESEARCH_RESULTS](RESEARCH_RESULTS.md), không suy từ fixture test hoặc dữ liệu mẫu. Hướng dẫn thao tác ở [USER_GUIDE](USER_GUIDE.md), kịch bản trình diễn ở [FINAL_DEMO_GUIDE](FINAL_DEMO_GUIDE.md).

## A. Nghiên cứu trên web

Đăng nhập ADMIN → **Nghiên cứu RAG** (`/admin/research`). Các endpoint dưới `/api/v1/research` đều kiểm tra ADMIN; STUDENT/LECTURER không truy cập được. Không cần copy PDF hoặc gõ UUID thủ công.

### Chọn corpus và biên soạn câu hỏi

Tạo bộ dữ liệu có tên, chọn 1–20 PDF `READY` từ tài liệu ứng dụng. Danh sách hiển thị tên gốc, môn học, visibility, người tải, số trang và kích thước. Chọn đúng document khi tên trùng. Nếu muốn đổi tập PDF, tạo bộ dữ liệu mới.

Import CSV UTF-8/BOM tối đa 5 MB, 1000 câu, đúng tám cột chính thức nêu ở phần CLI bên dưới. Import thay các câu đã lưu; xuất CSV trước nếu cần giữ bản cũ. Editor cho thêm/sửa/xóa câu hỏi, chọn nguồn và trang, không tạo nhãn tự động bằng LLM. Nếu thiếu `expected_document_id`, hệ thống chỉ nối bằng `expected_document_name` khi tên gốc khớp chính xác và duy nhất trong PDF đã chọn. Tên trùng/sai UUID được giữ để người dùng sửa; không đổi âm thầm sang tài liệu khác.

Validation tái sử dụng `EvaluationQuestion`: kiểm tra field, loại câu, ID trùng, source thuộc corpus, tên gốc và giới hạn trang PDF bắt đầu 1. Câu `OUT_OF_SCOPE` có thể bỏ source nhưng vẫn cần reference answer. CSV sai cấu trúc bị từ chối; dòng có cấu trúc đọc được nhưng sai nhãn được lưu như bản nháp có lỗi theo dòng/trường. Dữ liệu phải hợp lệ mới chạy retrieval. Validation không chứng nhận reference answer đúng ngữ nghĩa hoặc thay thế người dùng/giảng viên duyệt nhãn độc lập.

Lưu/import tạo dataset revision mới; kiểm tra lại dữ liệu không đổi giữ nguyên revision. Thay đổi nguồn/validation có thể làm đổi revision. Lượt cũ vẫn đọc được, nhưng generation/OOS phải chọn retrieval hoàn thành khớp phiên bản hiện tại. Sau chỉnh nhãn/import cần đo retrieval mới.

### Job, snapshot và index riêng

Chọn **Truy xuất**, đánh dấu các cấu hình server cung cấp rồi **Bắt đầu đánh giá**. Không gọi LLM. Mỗi lượt sử dụng `ExperimentRunner`, xây lại index theo từng cấu hình và không lọc query bằng expected ID. Web hiện không bật query diagnostic Top-20 bổ sung như CLI `--research`; không kết luận nguồn ở ngoài Top K khi không có bằng chứng chẩn đoán.

`RESEARCH_STORAGE_PATH` mặc định là `backend/data/research/runtime`; giá trị tương đối neo theo `backend/`. Storage này phải tách rời, không chứa/không nằm trong `UPLOAD_DIRECTORY` hoặc `CHROMA_PERSIST_DIRECTORY`. Dữ liệu web có cấu trúc:

```text
data/research/runtime/
  datasets/<dataset UUID>/dataset.json
  runs/<run UUID>/
    run.json
    questions.csv
    experiments.json
    corpus/<document UUID>/<tên PDF gốc>
    index/
    results/
    figures/
    result.json
```

Snapshot copy giữ UUID document hiện hữu, tên PDF gốc và hash nội dung; không sinh ID theo folder discovery. Source file vật lý của ứng dụng vẫn là UUID.pdf trong `UPLOAD_DIRECTORY`. Bản chụp riêng cho phép validator, loader và manifest dùng đúng tên gốc mà không đổi interface. Lượt mới có thư mục/index riêng, không clear Chroma ứng dụng hoặc ghi đè điểm cũ.

Repository ghi JSON/CSV atomic; lưu `PENDING` trước khi đưa vào executor, sau đó `RUNNING`, `COMPLETED` hoặc `FAILED`. Một executor xử lý nghiên cứu nối tiếp; mỗi dataset chỉ có một lượt PENDING/RUNNING. File lock ngăn hai coordinator dùng cùng storage: triển khai một backend worker cho storage này. Job tiếp tục khi đóng tab; frontend poll và chọn lại lịch sử theo URL dataset/run.

Giữ storage/volume khi restart. Khi coordinator mở lại sau process bị dừng, lượt còn PENDING/RUNNING chuyển FAILED và báo gián đoạn; không tự chạy tiếp hoặc phát lại lời gọi LLM trả phí. Sửa nguyên nhân rồi chủ động tạo lượt mới. Lỗi giữa job không được đổi thành metric miss/0 hoặc công bố một run hoàn thành dở dang.

### Chọn generation/OOS và chấm thủ công

Generation/OOS cần key của provider đã chọn: Gemini dùng `LLM_PROVIDER=gemini` cùng `GEMINI_API_KEY`; OpenAI dùng `LLM_PROVIDER=openai` cùng `OPENAI_API_KEY` (provider mặc định). Người vận hành đặt key hợp lệ và `LLM_MODEL_NAME` phù hợp trong backend `.env`, khởi động lại backend; người dùng chọn rõ lượt retrieval nguồn và `experiment_id` đã đo. Xem [GEMINI_SETUP](GEMINI_SETUP.md). Không đưa key vào frontend/CSV, không tự lấy cấu hình xếp hạng đầu. Có thể nhập rõ threshold từ −1 đến 1; để trống dùng `RAG_SCORE_THRESHOLD` server. Các bước này không đổi cấu hình production RAG.

Chọn **Sinh câu trả lời** cho in-scope hoặc **Ngoài phạm vi** cho OOS, chọn retrieval nguồn COMPLETED cùng dataset revision và cấu hình thuộc lượt đó (Top K tối đa 20). Nếu model embedding backend đã thay đổi, cần retrieval mới với model hiện tại. Generation/OOS dùng lại snapshot PDF/câu hỏi bất biến của lượt nguồn; không cần file upload gốc còn tồn tại để đọc snapshot này. Nguồn hỏng/sai hash bị từ chối. Mỗi loại tạo run riêng, có thể phát sinh chi phí LLM. Nếu thiếu key/cấu hình/loại câu cần đo, dừng trước khi queue paid work; không tạo câu trả lời hoặc điểm giả.

Generation gọi `evaluate_answers` qua `RAGService` hiện có và tự tính source-match citation sau khi có answer thật. UI hiển thị câu hỏi, reference answer, system answer, evidence cùng trang/score/text; nút xem/tải PDF mở bản chụp của run qua API ADMIN. Reference answer chỉ để đánh giá, không đưa vào prompt/context.

**Chấm điểm thủ công** chỉ có trên run generation COMPLETED. Chọn integer 0–2 hoặc **Chưa chấm** cho correctness/faithfulness/citation theo rubric phần 5 bên dưới. Null trong JSON/ô CSV trống nghĩa chưa chấm; trung bình tính riêng trên các ô đã chấm và giữ denominator. Answer/reference đã sinh là bất biến, không sửa trong endpoint điểm. Lưu điểm dùng score revision để tránh ghi đè khi có người chấm khác; summary/chart cập nhật theo điểm thực.

Citation tự động chỉ là có source đúng UUID hoặc đúng UUID+trang, không phải điểm faithfulness. OOS dùng exact-refusal rule phần 4; không tự suy semantic correctness từ câu từ chối gần giống. Timing LLM chỉ có khi thực sự gọi provider; không có cuộc gọi thì null.

### Kết quả, biểu đồ và download

Hit/MRR chỉ tính in-scope; latency tính tất cả query. Top K = 3 có Hit@5 null/CSV trống và không được xếp hạng chính theo Hit@5, không phải chất lượng 0. MRR luôn gắn cutoff Top K. Ranking/methodological limits giữ như phần 3 bên dưới. Chart chỉ tạo khi đã có measurement/điểm tương ứng, không tạo ảnh placeholder cho bước chưa chạy.

Các kết quả của run đang chọn ở **Kết quả thực đo**, **Thông tin mô hình và khả năng tái lập**, **Biểu đồ từ kết quả đã lưu**. Chọn **Tải xuống** trong danh sách cho phép để lấy CSV, JSON summary hoặc PNG thực. Dataset CSV xuất riêng từ editor. API yêu cầu ADMIN, hoàn thành run với artifact tồn tại và tên nằm trong allowlist; không phục vụ `run.json`, path tùy ý, raw audit fulltext hoặc toàn bộ storage như public static folder. Không ghép CSV/hình từ các run/config/phiên bản khác nhau.

## B. CLI legacy: corpus thư mục và lệnh nghiên cứu

Các lệnh dưới giữ nguyên để dùng corpus cục bộ do người vận hành chuẩn bị. `--research` mặc định đọc `data/research/documents` và gán UUID5 từ đường dẫn, **khác** document UUID của upload web. CLI không tự lấy PDF READY trong PostgreSQL. Nếu đang dùng tài liệu/CSV gắn UUID ứng dụng, dùng workflow web ở trên; không chạy default folder discovery rồi giả định IDs giống nhau.

## 1. Chuẩn bị PDF và stable IDs

Tự đặt PDF có quyền sử dụng, có lớp text vào `backend/data/research/documents/`. Có thể có thư mục con. Không dùng PDF fixture test làm corpus luận văn. Giữ nguyên tên/relative path qua các lần chạy.

Chạy từ backend với virtualenv đã kích hoạt:

```bash
python scripts/index_research_documents.py
```

Script dùng đúng DocumentIndexingService, không gọi LLM hoặc PostgreSQL. Tự discover mọi .pdf/.PDF, ID UUID5 từ relative path Unicode NFC; chuyển root corpus sang máy khác không đổi ID, sửa nội dung giữ ID, rename/move PDF đổi ID. Không lấy content hash làm ID. `document_index.csv` có document_id, document_name, page_count, chunk_count và text_page_count. page_count đếm toàn bộ trang PDF; text_page_count là IndexingResult.page_count (trang có text sau clean). Không đánh lại số trang nguồn, không có OCR.

Index import dùng `data/research/chroma`, retrieval experiments dùng `data/experiments/chroma`, đều collection **document_chunks** và disjoint với index app. Script kiểm tra đường dẫn resolve, không clear app index. Reindex import thay snapshot riêng để không giữ chunk cũ khi đổi nội dung/config. Nếu import lỗi, không báo complete; mapping mới chỉ xuất sau khi toàn corpus thành công. Sửa input và chạy lại toàn bộ import nếu pipeline thất bại giữa chừng.

## 2. Điền dataset và validate citations

Dùng ID từ document_index.csv, tên PDF gốc và số trang PDF bắt đầu 1. `questions.csv` giữ tám cột: question_id, question, reference_answer, expected_document_id, expected_document_name, expected_page_number, question_type, notes. Không dùng expected_answer. Có FACTUAL, DEFINITION, COMPARISON, SYNTHESIS, OUT_OF_SCOPE. Question ID duy nhất, question/reference_answer không blank; các câu in-scope cần đủ ID/name/page. OUT_OF_SCOPE vẫn có reference_answer mô tả cách từ chối, source/page có thể trống.

```bash
python scripts/validate_evaluation_dataset.py data/research/evaluation/questions.csv --require-non-empty
python scripts/validate_research_citations.py
```

Validator thứ hai tái sử dụng validate_dataset_sources, kiểm tra ID/tên/page thực bằng PyMuPDF, không tự sửa dataset hoặc khẳng định đáp án đúng ngữ nghĩa. Một câu có một gold source; COMPARISON/SYNTHESIS nhiều trang cần ghi nguồn bổ sung trong notes và báo giới hạn single-gold-source. Tách tập tune và tập test, duyệt 5–10 câu trước khi làm 50–100 nhãn chính thức.

## 3. Retrieval experiments, details và error analysis

```bash
python scripts/run_experiments.py --research
python scripts/analyze_retrieval_errors.py
python scripts/rank_experiments.py
```

--research discover corpus tự động, dùng data/research/evaluation/questions.csv, experiments.yaml và results/. Interface --document ID=PDF_PATH cùng các flags cũ vẫn dùng được, defaults legacy không đổi khi không --research. Không truyền expected IDs vào query filter. Cùng corpus/labels/model cho 4 cấu hình300/50/k3,500/100/k5,800/100/k5,1000/100/k5. Có thể thêm cấu hình YAML thủ công, không cần sửa source; không tự tạo thêm tổ hợp. Muốn chỉ định input/output: --documents-directory, --dataset, --config, --output-directory.

Kết quả mới: retrieval_experiments.csv, retrieval_details.csv; giữ cả experiment_results.csv và experiment_audit.json để tương thích. Summary có total_questions, scored_questions, out_of_scope_questions. Hit/MRR mẫu số chỉ in-scope; latency tính mọi query. Match bằng document_id + page_number, không tên file. rank_found trống nếu không tìm đúng trong kết quả thực, reciprocal_rank=0 cho miss in-scope, metrics OOS null. Hit@5 top_k3 để trống vì không đo; MRR@top_k khác cutoff phải ghi rõ khi so sánh.

Chi tiết chứa đủ16cột yêu cầu, cộng top_k, retrieved_sources JSON metadata, diagnostic_sources, diagnostic_top_k, diagnostic_rank_found. Chẩn đoán mặc định Top-20 cho miss (--diagnostic-top-k), là query riêng sau query chính; không cộng vào retrieval latency và không dùng để tính Hit/MRR. Chỉ ghi CONFIRMED_BEYOND_TOP_K khi thấy đúng ID+page ở rank lớn hơn K trong query chẩn đoán. Không thấy trong Top-20 thì chưa biết vị trí xa hơn, không kết luận tài liệu không tồn tại.

Error flags dựa trên metadata thực: EXPECTED_DOCUMENT_NOT_IN_TOP_K; DOCUMENT_FOUND_WRONG_PAGE; EXPECTED_SOURCE_BEYOND_TOP_K_CONFIRMED; LOW_RETRIEVED_SIMILARITY/EXPECTED_SOURCE_BELOW_THRESHOLD; COMPARISON_SYNTHESIS_REVIEW; OUT_OF_SCOPE_CANDIDATES_ABOVE_THRESHOLD. Flags có thể chồng lấn. Loại câu chỉ gợi ý kiểm tra nhiều chunk, không chứng minh nguyên nhân. OOS có candidate vượt threshold chỉ là nguy cơ cần kiểm tra answer, không đồng nghĩa hệ thống đã hallucinate.

Ranking lexicographic: Hit@5 giảm dần → MRR giảm dần → Hit@1 giảm dần → latency tăng dần; experiment_id chỉ phân thứ tự khi bằng nhau. Run không đo Hit@5 không tham gia primary rank, không bị coi là 0. “Best observed” chỉ theo dữ liệu hiện có, không có trọng số ẩn, không kiểm định statistical significance và không tự sửa production config.

## 4. Bạn chọn cấu hình rồi mới chạy generation/OOS

Xem experiment_ranking.csv rồi tự đặt biến shell SELECTED_EXPERIMENT bằng experiment_id bạn chọn. Các lệnh dùng biến bắt buộc, không tự lấy dòng best và không thay backend/.env. Cấu hình `LLM_PROVIDER`, key tương ứng (`GEMINI_API_KEY` hoặc `OPENAI_API_KEY`) và `LLM_MODEL_NAME` thật trong backend/.env trước khi gọi LLM. Thiếu config được chọn, key, PDF hoặc loại câu cần đánh giá thì script dừng rõ ràng, không xuất kết quả giả.

```bash
python scripts/evaluate_generation.py --experiment-id "${SELECTED_EXPERIMENT:?Hãy đặt ID cấu hình bạn đã chọn}"
python scripts/evaluate_citations.py
python scripts/evaluate_out_of_scope.py --experiment-id "${SELECTED_EXPERIMENT:?Hãy đặt ID cấu hình bạn đã chọn}"
```

Generation/OOS dựng lại corpus theo cấu hình bạn chọn trong Chroma tạm riêng, sử dụng Retriever và RAGService hiện có, không double-retrieve để tạo answer. Không gọi LLM trước khi preflight. --score-threshold có thể chỉ định rõ; mặc định lấy Settings.rag_score_threshold và được ghi vào manifest. Ngưỡng mặc định chưa được hiệu chỉnh trên corpus thật. RAGService vẫn giới hạn top_k<=20.

Từ bản nâng cấp câu trả lời, QA lấy thêm ứng viên rồi chọn tối đa Top K evidence;
tóm tắt toàn tài liệu dùng toàn văn đã lập chỉ mục trong giới hạn cấu hình và một
lần gọi LLM. Cả hai vẫn chỉ gọi Retriever một lần để tạo câu trả lời; không đưa
`reference_answer` vào prompt. Hit/MRR của bước retrieval trực tiếp giữ nguyên
cách đo Top K, nên không dùng chúng làm bằng chứng rằng bộ chọn context mới đã
cải thiện chất lượng sinh câu trả lời.

Manifest generation/OOS ghi `answer_policy`, provider/model, output budget và
`gemini_thinking_level`. CLI/report từ chối ghép policy hoặc cấu hình khác nhau,
kể cả manifest cũ thiếu policy với kết quả mới; dùng thư mục/lượt chạy mới. Hai
bộ kết quả cũ cùng policy thiếu vẫn đọc được. Lượt retrieval pilot cũ có thể làm
nguồn chọn cấu hình vì embedding, corpus và ID không đổi; điều đó không biến số
liệu retrieval cũ thành phép đo generation mới. Xem [nghiệm thu](ANSWER_QUALITY_ACCEPTANCE.md).

Generation chỉ câu in-scope: generation_results.csv có question_id/question/reference_answer/system_answer/retrieved_documents/retrieved_pages/latency_ms và thêm source JSON, experiment_id, question_type, retrieval/LLM timings. retrieved_documents là JSON danh sách ID; retrieved_pages là JSON [{document_id,page_number}], giữ liên kết trang với tài liệu. Actual sources là evidence RAGService trả, có áp dụng context budget; không suy ra nguồn từ lời LLM. Audit lưu metadata/text evidence thực đã dùng và nguồn sau retrieval filter. Không tự chấm correctness.

OOS chỉ câu OUT_OF_SCOPE. rejected_correctly = strip(system_answer) bằng chính xác `Không tìm thấy đủ thông tin trong tài liệu để trả lời câu hỏi này.` Không phỏng đoán paraphrase hay substring. Rate = số exact refusal / số OOS được đánh giá. retrieved_count/max_similarity_score đo nguồn sau score_threshold; null maxscore nếu không chunk nào còn, không phải điểm 0 giả. Exact refusal có thể đến từ empty retrieval (không LLM) hoặc LLM từ chối dù có nguồn; cần đọc answer/source nếu muốn chấm chất lượng rộng hơn rule này.

Mỗi stage chỉ công bố CSV/summary sau khi tất cả câu thành công; lỗi LLM không được chuyển thành câu sai rồi tính metric. Không trộn output từ config/model/corpus/dataset khác nhau. Dùng --output-directory khác cho các đợt generation độc lập và --results-directory tương ứng khi citation/charts/report. Điểm/notes thủ công được bảo vệ khỏi overwrite; nếu đã có citation_results thì generation yêu cầu output mới để không giữ citation cũ cho answer mới. Không tự xóa artefacts nghiên cứu cũ.

## 5. Chấm answer_evaluation.csv thủ công

Với CLI, file điểm mặc định là `data/research/results/answer_evaluation.csv`; web lưu file này trong `runs/<UUID>/results/`. Generation điền question_id, question_type, reference_answer, system_answer, còn correctness_score, faithfulness_score, citation_score, notes trống. Template CLI cũ trong evaluation/ vẫn giữ để tương thích nhưng không tự đồng bộ với template results/ hoặc dataset web.

| Criterion | 0 | 1 | 2 |
| --- | --- | --- | --- |
| correctness_score | Sai | Đúng một phần | Đúng đầy đủ |
| faithfulness_score | Có khẳng định không được nguồn hỗ trợ | Phần lớn bám nguồn | Hoàn toàn bám nguồn |
| citation_score | Nguồn sai | Một phần đúng | Nguồn đúng |

Mở PDF/trang và evidence thật để chấm; không đổi question_id/reference_answer/system_answer của template đã sinh. Có thể chấm dần: blank nghĩa chưa chấm, không tính 0. Script validate điểm integer0–2, tính mean riêng trên số ô đã chấm và hiện denominator. Nên có hai người chấm độc lập và ghi bất đồng/tiêu chí trong notes nếu điều kiện cho phép. Không có LLM-as-judge hoặc điểm ngầm từ similarity.

Automatic citation_results.csv tính hai source-match metrics trên mọi câu in-scope đã generation: có ít nhất một source đúng document ID; có ít nhất một source đúng ID+page. Không có source tính sai, không loại khỏi mẫu số. Đúng document nhưng sai page chỉ đúng document accuracy. Đây không chứng minh nguồn hỗ trợ ngữ nghĩa mọi câu trả lời; citation_score thủ công đánh giá phần đó.

## 6. Performance, charts và report

Retrieval latency bao gồm query embedding/search/filter. Generation đo retrieval quanh Retriever thật, LLM quanh generate thực, end-to-end quanh RAGService.ask; không gồm rebuild index/upload/UI/SQL. Mean LLM chỉ trên lời gọi LLM thực, không gán 0 khi không gọi. Có count/mean/P50/P95 với nội suy tuyến tính, một sample giữ nguyên. Chưa concurrency benchmark, không tuyên bố production performance từ fixture.

```bash
python scripts/generate_research_charts.py
python scripts/summarize_research_results.py
```

Charts chỉ có khi input tương ứng có số liệu: hit_at_k_comparison.png, mrr_comparison.png, retrieval_latency_comparison.png, answer_correctness.png (cần điểm correctness thật), citation_accuracy.png, out_of_scope_rejection.png. Chỉ có header hoặc chưa chấm thì không tạo placeholder chart. Figure manifest ghi hash CSV đầu vào; khi đổi input phải chạy lại charts, không dùng ảnh cũ cho run mới.

RESEARCH_RESULTS.md có dataset, retrieval, best observed, generation, citation, OOS, performance, errors, limitations. report_assets/research_tables.md có 7 bảng copy Word. Phần chưa đo ghi WAITING_FOR_DATA/WAITING_FOR_MANUAL_SCORES/NOT_MEASURED, không fake 0. Inventory PDF/questions là số file/row quan sát, không phải metric chất lượng. Lệnh report mặc định đọc corpus/result CLI; không tự tổng hợp mọi run web hoặc tự cập nhật kết luận nghiên cứu từ giao diện.

## 7. Reproducibility và giới hạn

Giữ nguyên PDF/relative filenames, labels, YAML, model và threshold cho đợt so sánh. Manifest có UTC timestamp, SHA256 dataset/PDF, model names, embedding batch size, budget, Python/platform/package versions; audit có cấu hình và nguồn thực. Generation results có checksum; citation và report không nhận dataset/corpus đã thay đổi. Report retrieval cũng đối chiếu YAML/config và checksum artefacts. Manual scores được đối chiếu với answer gốc; chỉnh answer rồi chấm sẽ bị báo khác run.

Model name không pin revision/weights không bảo đảm tái lập bitwise; cần lưu model snapshot nếu báo cáo yêu cầu nghiêm ngặt. LLM có thể khác đáp án giữa hai lần dù cùng input. Ghi cold/warm, máy/CPU/RAM và chạy lặp nếu nghiên cứu latency. Current runner một lượt mỗi query/config, không tự kết luận significance. Error diagnostics thêm chi phí nghiên cứu nhưng tách khỏi latency chính.

Không commit corpus private, audit fulltext, key hoặc kết quả chưa duyệt. Các file results và index nằm trong .gitignore. Giữ backup trước chấm thủ công. Code unit/integration tạo PDF/điểm fixture chỉ trong thư mục pytest tạm; chúng không được đưa vào research/results hoặc docs/figures.
