# Academic completion readiness

This upgrade prepares review and reproducibility artifacts. It does not complete independent source review, generation/OOS scoring or a new empirical comparison. The official eight-column CSV, frozen protocols, PDFs and historical run/results files remain the authority for their original revisions.

The 26/10 software handoff additionally includes [separate Word/bilingual evaluation preparation](SUPPLEMENTAL_EVALUATION.md), an empty question template and [usability task sheets](review/usability/tasks.md). Original Word/PAGE-versus-SEGMENT, language selection, deduplication and user feedback are reflected in the current thesis/slides. These are implemented tools and unfilled preparation sheets, not newly measured academic results or expert approval.

## Current preparation

[The draft holdout V2 source sidecar](review/supplemental-gold/holdout_v2_gold_sources.json) copies the existing primary source for each in-scope question from [questions_holdout_v2.csv](../backend/data/research/evaluation/questions_holdout_v2.csv). OUT_OF_SCOPE rows have no source. It contains 30 questions, no extra questions and no newly inferred source annotations. A sidecar supports multiple source pairs later, but copying a primary label does not establish complete gold evidence for comparison/synthesis questions.

The artifact records `ASSISTANT_DERIVED_NOT_APPROVED`, with `reviewer_name` and `reviewed_at` unset. [Its preparation manifest](review/supplemental-gold/preparation_manifest.json) records hashes, rather than measured scores or a claim of human approval. The CSV SHA256 is `f1643bf4dadf360ac391630a6b4549e187c5d1238fc68f8820cfd4a2a96af7c4`.

## Reproducible checklist

| Item | Current state | Completion evidence still required |
| --- | --- | --- |
| Official eight-column CSV contract | Preserved; loader/tests unchanged | Retain exact input hash for each later revision |
| Existing retrieval results | Historical files preserved | Cite the dataset/protocol/run revision belonging to those results |
| Holdout V2 source packet | Existing packet plus draft source sidecar available | Independent reviewer reads the actual PDFs and records decisions |
| Multi-source gold completeness | Primary labels copied only | Human identification of all required document/page pairs; preserve disagreement notes |
| Generation and OUT_OF_SCOPE evaluation | Deferred | Separately authorized actual outputs and human rubric scores |
| Algorithm/model provenance | Long-summary policy now records v4 budgets; historical snapshots retain earlier policy | Freeze the exact settings, model identity, corpus hashes and environment for any future run |
| New empirical comparison | Not executed by this preparation | A separately authorized immutable run and analysis with explicit denominators |

Historical holdout retrieval results belong to the earlier frozen label revision. [The V2 review errata](review/final-assistant-review/ERRATA.md) describe later label corrections. Do not relabel historical rows in place or present their scores as a new V2 evaluation. Keep [the study protocol](research/study_protocol.json), [its amendment](research/study_protocol_amendment_01.json), old results and [generation deferral](research/generation_deferral.json) intact.

A real reviewer should copy the source sidecar/review packet to a new revision, check the exact PDF UUID/hash and physical page, assess whether the reference answer needs multiple sources, and separately record their name, date, decision and rationale. The draft schema deliberately refuses reviewer identities, dates or approval origins; it cannot certify independent approval. A later reviewed format/run protocol needs an explicit revision rather than changing this draft's provenance.

## Sidecar preparation and validation

Run from the repository root. Choose a new output file every time; preparation refuses to overwrite an existing file or the official CSV.

```sh
backend/.venv/bin/python backend/scripts/supplemental_gold_sources.py prepare \
  --dataset backend/data/research/evaluation/questions_holdout_v2.csv \
  --output docs/review/supplemental-gold/new-draft.json

backend/.venv/bin/python backend/scripts/supplemental_gold_sources.py validate \
  --dataset backend/data/research/evaluation/questions_holdout_v2.csv \
  --sidecar docs/review/supplemental-gold/holdout_v2_gold_sources.json
```

Validation requires the exact CSV hash, an exact unique question-ID set, unchanged question types, nonempty in-scope evidence, empty OUT_OF_SCOPE evidence, distinct `(document_id, page_number)` pairs, a known document ID from the CSV corpus, and positive integer physical pages. Booleans, fractional/string page numbers, filenames substituted for IDs, unknown fields and fabricated approval fields fail. Validation establishes structural consistency; it does not open PDFs, prove page existence/entailment or establish annotation correctness.

Neither command imports a model, retrieves text, calls an LLM, creates scores or edits the source CSV. These commands also do not populate reviewer fields.

## Optional source coverage metric

`app.evaluation.metrics.gold_source_coverage(chunks, gold_sources, k=None)` computes the fraction of distinct gold `(document_id, page_number)` pairs present in the supplied retrieval list. It ignores filenames and display ranks. Duplicate retrieved chunks do not increase coverage; duplicates still consume positions within an optional top-k cutoff. Duplicate gold pairs are counted once. An empty gold set returns `None` (unscored); a nonempty gold set with no retrieved match returns `0.0`.

This is an additional function only. Existing Hit@k/MRR, result schemas and historical CSV columns retain their original single-primary-source definition. The helper is not wired into official reports or executed on the research corpus by this upgrade. Any future measurement must name the gold revision and clearly distinguish source coverage from answer correctness or confidence.

## Technical verification

```sh
cd backend
.venv/bin/pytest tests/evaluation/test_supplemental_gold.py \
  tests/evaluation/test_metrics.py tests/evaluation/test_dataset_loader.py -q
.venv/bin/ruff check app/evaluation/metrics.py app/evaluation/supplemental_gold.py \
  scripts/supplemental_gold_sources.py tests/evaluation/test_supplemental_gold.py
```

The metric tests use hand-calculated technical fixtures. They are not empirical measurements of this application's corpus or generation quality.
