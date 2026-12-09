# Chiến lược kiểm thử và nghiệm thu

## Nguyên tắc

1. Tests dùng SQLite/tmp Chroma và corpus tổng hợp; PostgreSQL chỉ dùng DB riêng có hậu tố _test. Không reset DB thật.
2. Gemini/SMTP transport được giả lập chỉ trong test kỹ thuật; runtime dùng adapter thật, chưa có dữ liệu thì null/empty, không giả điểm nghiên cứu.
3. Quan sát test đỏ cho behavior mới, triển khai, chạy xanh rồi hồi quy theo phụ thuộc. Không nới validation để test qua.
4. Browser chạy tuần tự; backup/khôi phục PNG lịch sử trước/sau. Ảnh tài liệu riêng tư giữ ngoài hồ sơ công khai.
5. Unit/build thành công không chứng minh chính xác học thuật; học thuật cần nhãn/người chấm/đầu ra thật riêng.

## Lệnh baseline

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

## Ma trận tối thiểu theo phase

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

## Bằng chứng

Mỗi phase ghi command, exit code, passed/failed/skipped, giới hạn fixture/service. Các log chứa secret hoặc nội dung riêng không được đưa vào docs. Bản nghiên cứu đã khóa giữ nguyên; mỗi lần đo dùng thư mục mới.
