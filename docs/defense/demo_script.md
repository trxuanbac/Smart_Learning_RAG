# Kịch bản demo bảo vệ — 11 phút 30 giây

Kịch bản sử dụng dữ liệu và các lượt đã lưu trong ứng dụng. Hai phần được trình bày riêng: thao tác với câu trả lời thật đã có trong lịch sử, và kết quả nghiên cứu truy xuất. Tại thời điểm soạn, generation nghiên cứu của pilot và bộ kiểm định bị `FAILED` do Google HTTP 429; không giới thiệu các lượt này là đã đo xong chất lượng sinh. Không dùng fixture hoặc nhập câu trả lời mẫu để lấp phần thiếu. Theo lựa chọn hiện tại của người dùng, demo chỉ xem lịch sử và retrieval đã lưu; chưa gọi Gemini thêm.

Cập nhật ngày 21/10/2026: runtime đã có OCR tùy chọn cho upload mới, follow-up
theo USER cùng hội thoại, trạng thái citation, Gemini streaming và hybrid tùy
chọn. Chỉ giới thiệu qua thiết kế,
không upload lại corpus hoặc tạo lượt sinh để demo. V1 đã đo thuộc phiên bản
trước nâng cấp trên corpus chưa OCR; V2 chưa đo và chưa có duyệt nhãn độc lập.

Cập nhật ngày 23/10/2026: upload mới dùng hàng đợi SQL bền vững và worker nền;
HTTP 201 xác nhận đã nhận PDF/metadata, chỉ `READY` mới cho hỏi đáp. Stage là
công đoạn thực tế, không phải phần trăm ước lượng. Sau gián đoạn, worker phục hồi
`UPLOADED`/`PROCESSING`; `READY` không tự reindex, `FAILED` cần chủ upload hoặc
ADMIN bấm retry tường minh (HTTP 200). Migration `67ad48c12ef0` thêm
`processing_stage`, `processing_error`, `processing_attempts` vào `documents`,
giữ tám bảng và bốn trạng thái nghiệp vụ hiện có.

Kiểm chứng ngày 23/10: 1.055 kiểm thử backend đạt với 603 cảnh báo thư viện;
110 kiểm thử frontend đạt trong 16 file và production build đạt. UI giữ nguyên
so với 28 fixture E2E đạt, hai ca harness backend tùy chọn bỏ qua, ngày 22/10;
đây không phải lượt E2E mới ngày 23/10. Mốc nghiệm thu nâng cấp trước đó trong
ngày 22/10 vẫn là 1.001 backend/90 frontend/25 fixture E2E đạt, hai ca tùy chọn
bỏ qua; mốc 813/58 ngày 20/10 vẫn thuộc trước nâng cấp. Không dùng số kiểm thử
phần mềm làm điểm chất lượng câu trả lời hoặc thay các kết quả nghiên cứu V1.

Backup/restore PostgreSQL thật ngày 22/10 đã khớp số dòng tám bảng, hai hash PDF
và remap hai đường dẫn sang storage cô lập. Ngày 23/10, 97 hash payload
filesystem khớp trước khi mở Chroma phục hồi; probe sau đó thấy 115 chunks,
vector 384 chiều. Docker ngày 22 và 23/10 có ba container Healthy trong project
cô lập dùng embedding fixture BoW, không có key LLM. HTTP smoke ngày 23/10 đã đạt cho upload nền, retry, tải PDF và xóa; 50 GET có
điều tiết đều trả 200 sau tách ngân sách đọc/ghi Nginx. Không giới thiệu smoke
metadata như bằng chứng tải cực đại, chất lượng LLM hoặc production. Xem
[BACKUP_RESTORE](../BACKUP_RESTORE.md) và DEPLOYMENT.

## Chuẩn bị trước khi bắt đầu tính giờ

- Chạy ứng dụng theo [RUNBOOK](../RUNBOOK.md). Local frontend là `http://127.0.0.1:5173`, backend health là `http://127.0.0.1:8000/health`. Dùng dịch vụ đã chuẩn bị, không reset database, seed lại hoặc thay `.env` trong buổi bảo vệ.
- Mở hai hồ sơ trình duyệt riêng: một tài khoản `STUDENT` sở hữu hội thoại nghiệm thu, một tài khoản `ADMIN` được cấp. Nhập thông tin đăng nhập trực tiếp; không đặt mật khẩu, JWT hoặc API key trong slide hay terminal chiếu lên màn hình.
- Trong tài khoản STUDENT, xác nhận có hội thoại **Kiểm chứng tóm tắt tài liệu — 19/10/2026**. Đây là lịch sử thật đã được ghi trong biên bản nghiệm thu. Nếu hội thoại không còn trong dữ liệu máy demo, bỏ phần xem lịch sử và dùng biên bản có nhãn “bằng chứng đã lưu”; không tạo hội thoại giả cùng tên.
- Trong ADMIN, mở sẵn [retrieval bộ kiểm định 30 câu](http://127.0.0.1:5173/admin/research?dataset=54946755-527b-4a6b-b39f-95d8cc86d467&run=412ef1dd-92af-4ff8-81a6-8cd63c792b79). Dataset là `54946755-527b-4a6b-b39f-95d8cc86d467`; run là `412ef1dd-92af-4ff8-81a6-8cd63c792b79`, trạng thái `COMPLETED`.
- Chuẩn bị các tab [biên bản nguồn bộ mới](../HOLDOUT_QUESTION_REVIEW.md), [bản đóng băng](../research/holdout_freeze.json), bảng kết quả trong Chương 5 và [câu hỏi bảo vệ](questions_and_answers.md). Kiểm tra mọi bảng/ảnh thuộc đúng run.
- Thử mở một trích dẫn PDF trước buổi trình bày. Giữ hai PDF hiện có ở trạng thái `READY`; không upload hoặc xóa lại corpus chính để minh họa.
- Tùy chọn minh họa xử lý nền: chuẩn bị một PDF tổng hợp nhỏ, tách khỏi hai PDF corpus và mọi dataset/run nghiên cứu. Chỉ upload để xem `QUEUED` → các stage thực tế → `READY`, không gửi câu hỏi, tạo tóm tắt hoặc đánh giá. Có thể thay một phần thao tác xem thư viện ở mốc 00:45–02:00; nếu chưa đến `READY` thì nêu stage đang thấy và tiếp tục kịch bản, không giả lập tiến độ hay cố tình tạo lỗi để demo retry.

## Trình tự trình bày

| Thời gian | Màn hình và thao tác | Ý cần nói |
| --- | --- | --- |
| 00:00–00:45 | Trang STUDENT, giới thiệu phạm vi | Hệ thống hỏi đáp PDF có nguồn; runtime bổ sung OCR tùy chọn và chủ đề từ USER gần đây, còn corpus benchmark chưa OCR |
| 00:45–02:00 | **Tài liệu** → chọn hai PDF của môn Máy chủ mạng → xem thông tin và mở một PDF; tùy chọn thay một phần bằng xem tiến độ PDF tổng hợp riêng | Phân biệt nhận upload với `READY`, công đoạn thực tế và quyền retry; hai PDF corpus giữ nguyên, nguồn luôn gắn tài liệu và số trang gốc cụ thể |
| 02:00–03:30 | **Hội thoại** → mở hội thoại nghiệm thu → đọc một mục tóm tắt → bấm citation → **Xem tất cả … nguồn** | Đây là câu trả lời Gemini thật đã lưu từ trước; mở nguồn qua API có xác thực, trang lấy từ backend; nguồn tồn tại chưa chứng minh mọi ý đều đúng |
| 03:30–04:15 | Tải lại hội thoại, mở câu QA đã lưu và đối chiếu nguồn | Chunk ID giữ liên hệ nguồn khi tải lịch sử; phân biệt nguồn được dẫn rõ với ngữ cảnh truy xuất; follow-up mới có giới hạn, một câu demo không phải toàn bộ nghiên cứu |
| 04:15–05:00 | Chuyển sang hồ sơ ADMIN → **Nghiên cứu RAG** | STUDENT/LECTURER không có workspace nghiên cứu; ADMIN vẫn không được đọc hội thoại người khác |
| 05:00–06:20 | Mở bộ kiểm định 30 câu → xem editor và validation, không sửa | Có 24 câu trong phạm vi, 6 OOS; nhãn do trợ lý đối chiếu nguồn, chưa có duyệt độc lập; `reference_answer` không vào prompt |
| 06:20–08:00 | Chọn lượt retrieval `COMPLETED` → **Kết quả thực đo** → bảng cấu hình | Đọc số thực đang hiển thị; Hit yêu cầu UUID + trang; OOS không vào mẫu số Hit/MRR; Top K = 3 có Hit@5 chưa đo |
| 08:00–09:00 | **Thông tin mô hình và khả năng tái lập** → tải CSV được liệt kê | MRR có cutoff; latency retrieval không phải toàn bộ thời gian chat; snapshot, model và cấu hình cho phép đối chiếu |
| 09:00–10:00 | **Lịch sử đánh giá** → chọn lượt generation thất bại | Trình bày đúng `FAILED`, thông báo an toàn và nguyên nhân HTTP 429 đã ghi nhận; không có kết quả generation/OOS hoàn tất để đọc tỷ lệ chất lượng |
| 10:00–11:00 | Terminal chạy hai lệnh chỉ đọc bên dưới hoặc mở file đóng băng đã chuẩn bị | Kiểm tra schema và hash; hash khớp chứng minh giữ byte CSV, không chứng minh nhãn đã được chuyên gia duyệt |
| 11:00–11:30 | Trở về bảng retrieval và nêu giới hạn | Số retrieval V1 trước nâng cấp không đánh giá OCR/follow-up/hybrid; cần generation/OOS, chấm độc lập và corpus mới |

### Cách trình bày khi generation chưa hoàn tất

Không gửi câu hỏi mới, bấm **Tóm tắt tài liệu**, tạo lượt generation hoặc OOS trong đợt demo/nâng cấp này. Lịch sử nghiệm thu là câu trả lời thật từ trước, không phải tương tác sinh mới và không đại diện cho toàn bộ bộ nghiên cứu. Nếu lịch sử không còn, dùng ảnh và biên bản đã lưu với nhãn rõ ràng. Không trình bày lịch sử cũ như minh chứng live của streaming hoặc follow-up mới; OCR và hybrid mặc định mã nguồn tắt, follow-up và streaming bật, nhưng chất lượng của chúng chưa có phép đo nghiên cứu mới.

Nếu dùng phần xử lý nền tùy chọn, giải thích worker vẫn tiếp tục khi đóng tab,
chỉ chủ upload/ADMIN được retry tài liệu `FAILED`, và không bấm retry trên hai
PDF `READY`. Đây là kiểm chứng xử lý tài liệu, không tạo phép đo generation,
OOS, nghiên cứu V2 hay duyệt nhãn của con người. Hệ thống hỗ trợ một coordinator
cục bộ dùng chung database/upload storage/Chroma; `flock` và kiểm tra PID không
biến nó thành hàng đợi phân tán. Không chạy backup/restore trong buổi demo:
quy trình đó cần dừng toàn bộ API/worker/CLI ghi dữ liệu, giữ PostgreSQL chạy và
kiểm tra bản phục hồi cô lập trước khi cân nhắc chuyển dịch vụ.

Nếu cần giải thích lỗi, mở lượt nghiên cứu `FAILED` đã có, nêu lỗi HTTP 429 và chuyển về bảng retrieval `COMPLETED`. Không chấm rubric hoặc tạo biểu đồ correctness từ lượt lỗi; không quy thành 0% đúng hay 100% từ chối. Chỉ việc dịch vụ phục hồi chưa đủ để tự chạy thêm: đợt generation mới cần được người dùng cho phép riêng. Khi có đủ kết quả thực tế trong đợt sau, giữ UUID/manifest mới và cập nhật đồng bộ Chương 5, 6 cùng slide, không sửa lịch sử thất bại.

## Hai thao tác CLI chỉ đọc

Chạy từ thư mục gốc `smart-learning-rag`. Lệnh thứ nhất kiểm tra CSV và schema hiện có, không gọi Retriever hoặc LLM:

```bash
backend/.venv/bin/python backend/scripts/validate_evaluation_dataset.py \
  backend/data/research/evaluation/questions_holdout.csv --require-non-empty
```

Lệnh thứ hai so byte CSV hiện tại với hash đã chốt trước thực nghiệm:

```bash
backend/.venv/bin/python - <<'PY'
from hashlib import sha256
import json
from pathlib import Path

questions = Path("backend/data/research/evaluation/questions_holdout.csv")
freeze = json.loads(Path("docs/research/holdout_freeze.json").read_text())
current = sha256(questions.read_bytes()).hexdigest()
print("Số câu đã đóng băng:", freeze["question_count"])
print("SHA-256 CSV:", current)
print("Khớp bản đóng băng:", current == freeze["csv_sha256"])
assert current == freeze["csv_sha256"], "CSV khác bản đóng băng"
PY
```

Nếu hash không khớp, dừng lời khẳng định bộ dữ liệu chưa thay đổi và kiểm tra nguyên nhân sau demo. Không sửa file đóng băng để làm cho kiểm tra đạt. Không chạy CLI `--research` khám phá thư mục mặc định để thay lượt web: luồng đó có cách gán UUID khác các PDF upload đang dùng.

## Khi giao diện hoặc backend không truy cập được

Kiểm tra health bằng `curl --fail --silent --show-error http://127.0.0.1:8000/health`. Nếu dịch vụ chưa sẵn sàng, dùng tài liệu, CSV và ảnh đã lưu có ghi run tương ứng, nói rõ chưa có tương tác live trong buổi này. Không chạy script reset database hoặc harness kiểm thử trình duyệt trên dữ liệu demo. Nếu mạng ngoài lỗi nhưng local còn hoạt động, phần PDF, lịch sử và retrieval đã lưu vẫn có thể trình bày.

Sau buổi, ghi lại dataset/revision, run đã mở, không có lượt sinh mới theo phạm vi hiện tại, và lỗi thực sự quan sát. Chỉ bổ sung điểm thủ công khi người chấm đã đọc câu trả lời, reference và evidence; ô chưa chấm tiếp tục để trống.

---

## Kịch bản demo 5–7 phút

Chuẩn bị: backend/frontend/PostgreSQL chạy, embedding đã warm, key thật hợp lệ và có quota, ít nhất hai PDF có text do bạn cung cấp trong một môn. Chuẩn bị một PRIVATE PDF khác, 2–3 câu có nguồn đã đối chiếu và một câu ngoài phạm vi. Không dùng fixtures kiểm thử hoặc câu trả lời lưu giả như kết quả thật. Dùng tài khoản development theo seed, password env cục bộ.

| Thời gian | Thao tác | Điểm giải thích |
| --- | --- | --- |
| 0:00–1:00 | Admin đăng nhập; mở người dùng, ngành/môn, đổi STUDENT sang LECTURER với xác nhận | Public register không được tự chọn role, backend là authority |
| 1:00–2:00 | Lecturer upload PDF SUBJECT, chọn môn; đợi trạng thái cuối READY | Loader/clean/chunk/embed/Chroma, tên gốc và trang giữ nguyên |
| 2:00–3:30 | Student mở môn → Hỏi đáp; gửi câu đã chuẩn bị | SUBJECT chỉ tìm PDF READY đúng môn, answer từ LLM trên context |
| 3:30–4:30 | Mở nguồn, đối chiếu trang và mở đoạn tham chiếu; reload history | Citation do backend lưu, không bóc tên file từ lời LLM |
| 4:30–5:15 | Gửi câu OOS đã kiểm tra trên corpus | Nếu không chunk vượt threshold thì fallback không gọi LLM; không hứa ngưỡng chưa tune nhận diện mọi OOS |
| 5:15–6:15 | Upload PRIVATE, chat riêng; dùng tài khoản khác thử direct API hoặc danh sách | Người khác không được đọc PDF/hội thoại riêng |
| 6:15–7:00 | Mở docs/EVALUATION.md, dataset và config thật nếu đã điền | Trình bày metric thực đo; nếu chưa có thì ghi đang chờ dữ liệu |

Nếu mạng/LLM lỗi: thông báo rõ dịch vụ đang không khả dụng, cho xem retrieval thật bằng search_documents.py và PDF nguồn; backend rollback exchange lỗi. Có thể demo offline quyền/catalog/upload/retrieval nhưng generation đánh dấu chưa thực hiện, không thay bằng câu trả lời mẫu. Rút gọn3 phút: một upload READY → một câu có nguồn thật → mở trang → kiểm tra quyền PRIVATE. Không nhúng API key vào slide, không hiển thị .env/JWT/password.
