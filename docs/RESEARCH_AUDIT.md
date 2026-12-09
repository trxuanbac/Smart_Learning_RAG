# Research phase audit and delivery

> Bản ghi lịch sử trước đợt hoàn thiện luận văn ngày 19/10/2026. Những nhận xét thiếu PDF/key/kết quả bên dưới mô tả thời điểm cũ; trạng thái hiện tại xem [RESEARCH_RESULTS](RESEARCH_RESULTS.md), [ANSWER_QUALITY_ACCEPTANCE](ANSWER_QUALITY_ACCEPTANCE.md) và [giao thức đã khóa](research/study_protocol.json).

Spec: research-phase-request.txt. Status: **TOOLING_READY / WAITING_FOR_DATA**. Inventory checked after implementation: 0 PDFs, 0 evaluation questions; OPENAI_API_KEY not configured. No final retrieval configuration was selected by the user. No real experiment/generation/citation/OOS result or research chart was produced.

## Existing evaluation reused

| Existing component | Reuse / change |
| --- | --- |
| EvaluationQuestion + dataset loader | Same schema/validation and reference_answer; no new duplicate question model |
| metrics.py + RetrievalEvaluator | Existing exact ID+page metrics and legacy interfaces retained |
| validate_dataset_sources | Reused for actual PDF ID/name/original page validation |
| ExperimentRunner | Extended optional diagnostics and new exports; run signature/legacy CSV+audit retained |
| DocumentIndexingService | Reused for import and per-experiment/config rebuild; no copy of RAG indexing logic |
| Retriever + RAGService | Source unchanged; research observers only measure existing calls |
| LLMProvider/OpenAILLMProvider | Existing configured provider; tests mock external LLM only |
| _MeasuredLLMProvider | Existing timing decorator reused; no-call latency stays null |
| plot_experiment_results | Existing retrieval plots reused; research wrapper publishes required names only when metric measured |

Formatting was applied to existing evaluation dataset_loader.py/evaluator.py/metrics.py/schemas.py without logic or interface changes. No frontend/auth/business/API/RAG-core source changed. All 63 naming checks CORRECT; all production app functions have type hints.

## Phase coverage

| Phase | Tooling / preparation | Actual study status |
| --- | --- | --- |
| 1 | Existing documents/evaluation/results structure retained | No real PDF supplied |
| 2 | Same eight-column dataset, schema loader | Header valid; 0 questions, source validation waiting |
| 3 | index_research_documents.py; stable relative-path UUID5; isolated index; mapping export | WAITING_FOR_DATA |
| 4 | validate_research_citations.py reuses PyMuPDF bounds/source validator | WAITING_FOR_DATA |
| 5 | Four existing YAML configs retained | No best configuration claimed |
| 6–8 | Real retrieval, total/scored/OOS counts, summary/details and diagnostic evidence | WAITING_FOR_DATA |
| 9 | analyze_retrieval_errors.py, evidence-limited categories/review flags | WAITING_FOR_DATA |
| 10 | rank_experiments.py lexicographic; missing Hit@5 unranked | WAITING_FOR_DATA, app config untouched |
| 11 | evaluate_generation.py requires explicit --experiment-id | WAITING_FOR_DATA / KEY / USER_SELECTION |
| 12 | results/answer_evaluation.csv created with 8 headers only; rubric validation and overwrite protection | WAITING_FOR_MANUAL_SCORES |
| 13 | evaluate_out_of_scope.py, exact refusal rule and rate | WAITING_FOR_DATA |
| 14 | evaluate_citations.py, document and ID+page accuracy | WAITING_FOR_DATA; semantic support still human |
| 15 | Retrieval/LLM/end-to-end measured times, call counts, mean/P50/P95 | WAITING_FOR_DATA |
| 16 | generate_research_charts.py, six conditional figures; no placeholder graph | 0 official charts |
| 17 | RESEARCH_RESULTS.md generated as preparation report | WAITING_FOR_DATA sections |
| 18 | report_assets/research_tables.md contains seven tables/sections | Actual inventory/config only; metrics waiting |
| 19 | RESEARCH_GUIDE + root/backend README + EVALUATION updated with exact commands | READY |
| 20 | This delivery status and final response | Real research is not declared complete |

## Verification evidence

- Full backend: **417 passed, 0 failed, 0 skipped**,214 library warnings,56.68 s. Includes old tests and new research tests.
- Entire temporary research toolchain uses real generated PDF extraction, local SentenceTransformer model and Chroma; only LLM is a test double. It exercises import/mapping, experiments/details, ranking/error flags, generation/OOS, citations, manual-score import, all six charts and report export. Its files stay in pytest temporary storage, never official study folders.
- Additional cases: stable ID after PDF content update, original vs text-page counts, disjoint index guards, empty-data no writes, top_k3 missing Hit@5, diagnostic rank evidence, wrong document/page, blank human scores, malformed CSV, LLM failure no partial answer publication, score overwrite protection, percentiles, fingerprint mismatch and OOS-only retrieval no empty Hit/MRR charts.
- ruff check app scripts, compileall and pip check PASS. 63 naming checks CORRECT; type-hint scan PASS.
- Empty-data CLI checks behave as designed: index/label-validation/experiment exits 1 with no results; generation/OOS without --experiment-id exits 2; charts exits 0 WAITING with no PNG; summary exits 0 with waiting report.
- All local README/report links resolve. No dependency installation, PDF download, production-config change or database operation was required in this research phase.

Warnings are from PyMuPDF/SWIG and legacy Chroma embedding config. No code/test failure remains. MPLCONFIGDIR was pointed at a writable temporary cache for the final test run; cache permission warnings in earlier isolated chart checks did not represent failed plot output.

## Current official outputs

- backend/data/research/results/answer_evaluation.csv: header-only template, no answer or score.
- docs/RESEARCH_RESULTS.md: actual 0 PDF / 0 question inventory, four actual configs, waiting sections.
- docs/report_assets/research_tables.md: seven copyable report sections, no fabricated metric.
- docs/RESEARCH_GUIDE.md: exact commands, formulas/denominators, source rules and reproducibility limits.

Measured CSV files (document_index/retrieval/generation/citation/OOS/ranking/error analysis) and official PNG charts do not exist yet. They will be exported only after corresponding real input/stages succeed. Existing reports from the stabilization phase remain historical evidence, not study results.

## Manual work still required

1. Supply permitted real text PDFs and run import to obtain stable IDs.
2. Write/verify evaluation questions, reference answers and original PDF source pages; separate tune/test sets.
3. Run retrieval experiments, inspect errors/ranking, then personally choose a config.
4. Configure a real OpenAI key/model, run generation/OOS/citation and manually score correctness/faithfulness/citation 0–2.
5. Generate figures/tables from those measured/scored files and review limits before using them in the thesis.
