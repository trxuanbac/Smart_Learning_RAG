# Bounded document summaries

Whole-document summary commands use all eligible indexed text in the authorized document scope, independently of ordinary QA `top_k` and similarity thresholds. Sources retain their original chunk identity, document, physical PDF page, text and cosine similarity. Source ranks may be reordered for display; similarity is not a confidence or correctness probability.

## Page selection

The existing question interface accepts an inclusive physical PDF page range:

```text
Tóm tắt nội dung chính của tài liệu từ trang 2 đến trang 5.
Summarize this document from page 2 to page 5.
```

`parse_summary_page_range(question)` returns `(2, 5)` for these complete document commands and `None` for topic questions or requests without a range. Invalid recognized ranges fail before retrieval. Page numbers start at 1 and refer to PDF page positions, including the cover, rather than printed page labels. The same range applies to each selected document.

A requested range must contain eligible indexed text on every requested page in every selected document. A missing document, blank page, closing-only slide or page without extracted/OCR text produces an explicit scope error. It never expands the range or silently summarizes fewer pages. Current retrieval still checks the complete authorized chunk bound before selecting pages; a larger corpus exceeding that bound is rejected even if the requested range is small.

## Short and long paths

At or below `RAG_SUMMARY_MAX_CHARACTERS`, the original single-generation path, prompt, citation validation and whole-document coverage wording remain unchanged. The configured missing-citation repair may add one attempt, as before. A page-selected short summary adds its selected PDF range to coverage.

Above this per-call text bound, the service:

1. Checks the complete selected corpus against chunk count, total characters, source/document count and batch count before generation.
2. Orders evidence by document, page, chunk index and original chunk ID. Documents stay in separate batches. A page stays together if it fits; larger pages/chunks split losslessly at Unicode character boundaries. Fragments retain original metadata and IDs. Indexed chunk overlap is preserved.
3. Generates a private grounded note for every batch and validates its citations against that batch only. Missing citations may be repaired once; forged citations and source-limit failures are never repaired.
4. Synthesizes all validated notes using a registry of the original source identities cited by those notes. It invents no intermediate citation IDs. A final link to an original chunk omitted by all notes is also rejected. The registry contains source metadata; original full text remains available for validation and persistence rather than being resent to synthesis.
5. Validates final citations and requires evidence from every summarized document. Only this final `RAGAnswer` enters the existing atomic chat exchange transaction.

Coverage states the number of documents and text-bearing pages, plus the physical range when selected, and explains the extraction/OCR limitation. This describes the indexed text actually supplied, not a claim that all images or all PDF content were understood. Citation validation establishes source identity and document coverage; it does not independently prove each generated claim is entailed by the source.

## Limits and request budget

| Setting | Default | Meaning |
| --- | ---: | --- |
| `RAG_SUMMARY_MAX_CHUNKS` | 1000 | Complete retrieval scope; one extra candidate detects overflow |
| `RAG_SUMMARY_MAX_CHARACTERS` | 40000 | Original short-path threshold and per-generation evidence text bound |
| `RAG_SUMMARY_MAX_TOTAL_CHARACTERS` | 200000 | Total selected indexed text across long-summary batches |
| `RAG_SUMMARY_BATCH_CHARACTERS` | 12000 | Maximum original text per map request, capped by the per-call bound |
| `RAG_SUMMARY_MAX_BATCHES` | 20 | Maximum map batches, before one final synthesis |
| `RAG_SUMMARY_MAX_OUTPUT_CHARACTERS` | 12000 | Maximum generated map/final body; server coverage text is additional |
| `RAG_SUMMARY_MAX_SOURCES` | 30 | Distinct citations per output; must allow every document |
| `RAG_CITATION_REPAIR_ATTEMPTS` | 0 | Zero or one retry for an entirely missing citation set |

Character budgets count Python Unicode characters in evidence text, rather than bytes or tokens. JSON metadata, system instructions and the question have separate overhead; these settings do not promise an exact token budget. The existing question limit and provider output-token settings continue to apply.

For `B` planned map batches and `R` missing-citation repair attempts, orchestration makes at most `(B + 1) × (R + 1)` provider generation calls. Defaults permit 21 calls, or 42 with repair enabled. This excludes HTTP retries configured inside the provider. The map output allowance is `min(max_output_characters, floor(max_call_characters / B))`, so all note bodies fit in one synthesis text budget. Oversized output fails clearly; no text or notes are silently truncated. Provider failures, invalid citations and hard bounds never yield a saved partial summary.

Long summaries privately buffer both map notes and synthesis/repair attempts. Streaming emits only the validated final answer for this path; short summary and QA token streaming keep their prior behavior. Cancellation is observed before retrieval, before/after map stages, before/after synthesis and by the native streaming adapter while consuming provider deltas. Closing the consumer stops subsequent stages and releases the active stream. The existing transaction cancellation checks still prevent persistence after cancellation.

## Research reproducibility

Fresh policies with a total budget above the short-call bound record `scoped-summary-and-context-v4` and all four hierarchy settings. Snapshots without hierarchy metadata restore the historical single-call total limit, preserving earlier policy versions and rejection behavior. Frozen exports reconstruct absent hierarchy settings from their historical short-call limit instead of inheriting the current environment. Existing PDFs, corpus indexes, datasets, historical results and protocols are not rewritten by this upgrade.

## Offline verification

```sh
cd backend
.venv/bin/pytest tests/rag/test_summary_service.py tests/rag/test_long_summary_service.py tests/rag/test_streaming.py tests/rag/test_citation_recovery.py tests/business/test_long_summaries.py tests/business/test_answer_quality_integration.py tests/business/test_chat_streaming.py tests/evaluation/test_long_summary_provenance.py tests/evaluation/test_upgrade_provenance.py tests/evaluation/test_export_frozen_environment.py tests/evaluation/test_upgrade_cli.py -q
```

These tests use controlled provider fixtures, generated temporary PDFs, isolated databases and local BoW embeddings. They do not call Gemini/OpenAI, download a model, reindex the research corpus, assign human labels or produce new measured research results. Live generation quality and provider quota behavior require a separately authorized evaluation.
