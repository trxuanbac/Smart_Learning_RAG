"""Build thesis-ready tables from measured artifacts, with explicit waiting states."""

from collections import Counter
import json
from pathlib import Path
from typing import Any
from app.evaluation.corpus_validation import validate_dataset_sources
from app.evaluation.dataset_loader import load_evaluation_dataset
from app.evaluation.experiment_runner import load_experiments
from app.evaluation.generation_evaluator import latency_summary
from app.evaluation.research_corpus import discover_research_documents
from app.evaluation.research_analysis import load_retrieval_results, order_experiments
from app.evaluation.research_io import verify_manifest, read_csv, sha256_file
from app.evaluation.research_scoring import (
    summarize_manual_answers,
    citation_statistics,
    out_of_scope_statistics,
)

WAITING = "WAITING_FOR_DATA"


def markdown_table(headers: list[str], rows: list[list[Any]]) -> str:
    """Escape real data for Markdown tables; null values are visibly unmeasured."""

    def cell(value: Any) -> str:
        if value is None or value == "":
            return "NOT_MEASURED"
        if isinstance(value, float):
            return f"{value:.4f}"
        return str(value).replace("|", "\\|").replace("\n", " ")

    return (
        "| "
        + " | ".join(headers)
        + " |\n| "
        + " | ".join("---" for _ in headers)
        + " |\n"
        + "".join("| " + " | ".join(cell(value) for value in row) + " |\n" for row in rows)
    )


def _json(path: Path) -> dict[str, Any]:
    value = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(value, dict):
        raise ValueError(f"{path.name}: JSON object required")
    return value


def build_research_report(
    documents_directory: Path,
    dataset: Path,
    experiments_path: Path,
    results: Path,
    docs_directory: Path,
) -> tuple[Path, Path]:
    """Use current corpus/label fingerprints; no observations means no conclusions."""
    documents = discover_research_documents(documents_directory)
    questions = load_evaluation_dataset(dataset)
    configs = load_experiments(experiments_path)
    if documents and questions:
        validate_dataset_sources(questions, documents)
    counts = Counter(q.question_type for q in questions)
    dataset_table = markdown_table(
        ["Item", "Observed inventory"],
        [
            ["PDF files detected", len(documents)],
            ["Questions in CSV", len(questions)],
            ["Data readiness", "AVAILABLE" if documents and questions else WAITING],
        ],
    )
    if questions:
        dataset_table += "\n" + markdown_table(
            ["Question type", "Count"], [[kind, count] for kind, count in sorted(counts.items())]
        )
    config_table = markdown_table(
        ["Experiment", "Chunk size (characters)", "Overlap", "Top-K"],
        [[c.experiment_id, c.chunk_size, c.chunk_overlap, c.top_k] for c in configs],
    )
    retrieval_table = best = WAITING
    performance_rows = []
    retrieval_path = results / "retrieval_experiments.csv"
    if retrieval_path.exists():
        manifest = _json(results / "retrieval_manifest.json")
        verify_manifest(manifest, dataset, documents)
        if manifest.get("experiments") != [config.model_dump() for config in configs]:
            raise ValueError("Experiment YAML differs from the measured retrieval configurations")
        for name, digest in manifest.get("artifact_sha256", {}).items():
            if sha256_file(results / name) != digest:
                raise ValueError(f"{name}: changed after its measured retrieval run")
        measured = load_retrieval_results(retrieval_path)
        if any(int(row["total_questions"]) != len(questions) for row in measured):
            raise ValueError("Retrieval question count differs from current dataset")
        retrieval_table = markdown_table(
            ["Experiment", "Questions", "Hit@1", "Hit@3", "Hit@5", "MRR@top_k", "Latency ms"],
            [
                [
                    r["experiment_id"],
                    int(r["total_questions"]),
                    *[
                        float(r[key]) if r[key] else None
                        for key in ("hit_at_1", "hit_at_3", "hit_at_5", "mrr", "average_latency_ms")
                    ],
                ]
                for r in measured
            ],
        )
        ranked = order_experiments(measured)
        eligible = [row for row in ranked if row["rank"] is not None]
        best = (
            f"Best observed comparable run: **{eligible[0]['experiment_id']}**, ordered by Hit@5, MRR, Hit@1, latency. This does not change production config or establish statistical superiority. Runs without measured Hit@5 remain unranked."
            if eligible
            else "NO_COMPARABLE_CONFIGURATION: Hit@5/MRR/Hit@1 not jointly measured."
        )
        performance_rows.extend(
            [
                [
                    "Retrieval " + row["experiment_id"],
                    int(row["total_questions"]),
                    float(row["average_latency_ms"]),
                    None,
                    None,
                ]
                for row in measured
            ]
        )
    generation_table = citation_table = oos_table = WAITING
    selected_audits = []
    for prefix in ("generation", "out_of_scope"):
        path = results / f"{prefix}_results.csv"
        if not path.exists():
            continue
        audit = _json(results / f"{prefix}_audit.json")
        verify_manifest(audit["manifest"], dataset, documents)
        if audit.get("results_sha256") != sha256_file(path):
            raise ValueError(f"{prefix} CSV changed after its measured run")
        selected_audits.append(audit)
        rows = read_csv(
            path, {"question_id", "retrieval_latency_ms", "llm_latency_ms", "latency_ms"}
        )
        for name, label in [
            ("retrieval_latency_ms", "retrieval"),
            ("llm_latency_ms", "LLM"),
            ("latency_ms", "end-to-end RAG"),
        ]:
            stats = latency_summary([float(row[name]) for row in rows if row[name].strip()])
            performance_rows.append(
                [
                    prefix + " " + label,
                    stats["count"],
                    stats["average_ms"],
                    stats["p50_ms"],
                    stats["p95_ms"],
                ]
            )
        if prefix == "generation":
            manual = results / "answer_evaluation.csv"
            if manual.exists():
                scores = summarize_manual_answers(manual, path)
                generation_table = markdown_table(
                    ["Criterion (0–2)", "Scored questions", "Mean"],
                    [
                        [name, scores[name]["count"], scores[name]["average"]]
                        for name in ("correctness_score", "faithfulness_score", "citation_score")
                    ],
                )
                if not any(
                    scores[name]["count"]
                    for name in ("correctness_score", "faithfulness_score", "citation_score")
                ):
                    generation_table += "\nWAITING_FOR_MANUAL_SCORES: real answers exist, no rubric score entered.\n"
            else:
                generation_table = (
                    "WAITING_FOR_MANUAL_SCORES: generated answers exist, scoring template missing."
                )
        else:
            stats = out_of_scope_statistics(path)
            oos_table = markdown_table(
                ["OOS questions", "Exact refusals", "Rejection rate"],
                [
                    [
                        stats["total_questions"],
                        stats["rejected_questions"],
                        stats["out_of_scope_rejection_rate"],
                    ]
                ],
            )
    if len(selected_audits) > 1:
        reference = selected_audits[0]
        keys = (
            "embedding_model",
            "llm_model",
            "score_threshold",
            "max_context_characters",
            "max_output_tokens",
            "answer_policy",
            "gemini_thinking_level",
        )
        if any(
            audit["configuration"] != reference["configuration"]
            or any(audit["manifest"].get(key) != reference["manifest"].get(key) for key in keys)
            or audit["manifest"].get("llm_provider", "openai")
            != reference["manifest"].get("llm_provider", "openai")
            for audit in selected_audits[1:]
        ):
            raise ValueError(
                "Generation and OOS results use different selected configurations/models/providers"
            )
    citation_path = results / "citation_results.csv"
    if citation_path.exists():
        summary = _json(results / "citation_summary.json")
        if summary.get("generation_results_sha256") != sha256_file(
            results / "generation_results.csv"
        ):
            raise ValueError("Citation results refer to an older generation run")
        if summary.get("citation_results_sha256") != sha256_file(citation_path):
            raise ValueError("Citation CSV changed after source-match evaluation")
        stats = citation_statistics(citation_path)
        citation_table = markdown_table(
            ["Questions", "Document ID accuracy", "ID + page accuracy"],
            [
                [
                    stats["total_questions"],
                    stats["document_citation_accuracy"],
                    stats["page_citation_accuracy"],
                ]
            ],
        )
        citation_table += "\nSource-match accuracy only; semantic citation support remains a human rubric score.\n"
    error_table = WAITING
    error_path = results / "retrieval_error_analysis.csv"
    if error_path.exists():
        errors = read_csv(
            error_path,
            {"experiment_id", "question_id", "error_categories", "evidence"},
            allow_empty=True,
        )
        counts = Counter(
            category
            for row in errors
            for category in row["error_categories"].split(";")
            if category
        )
        error_table = (
            markdown_table(
                ["Observed flag", "Question/experiment rows"],
                [[name, count] for name, count in sorted(counts.items())],
            )
            if counts
            else "No error/review flags in the analyzed measured retrieval rows."
        )
        error_table += "\nFlags may overlap. COMPARISON/SYNTHESIS flags require manual investigation; an unseen result is not proof it lies outside Top-K.\n"
    performance_table = (
        markdown_table(
            ["Measurement", "Observed calls/questions", "Average ms", "P50 ms", "P95 ms"],
            performance_rows,
        )
        if performance_rows
        else WAITING
    )
    limitations = """- No research conclusion is available for missing results. Unit-test fixtures are not study data.
- Single gold document/page per question; comparison/synthesis may need additional evidence and human review.
- Hit@5 is not measured at top_k=3; MRR is truncated at each configured top_k. No missing cell is imputed as zero.
- Retrieval experiments are unfiltered; generation/OOS additionally apply the recorded threshold. Diagnostic searches are outside primary latency.
- OOS accuracy uses an exact refusal rule, not inferred intent or paraphrase quality. Max similarity is post-threshold, null when no chunk survives.
- Automatic citation accuracy checks returned source ID/page, not semantic support for every claim.
- Manual rubric cells remain blank until a human scores actual answers. Means use scored cells only, with counts shown.
- Timing excludes index rebuilding/network UI/SQL; LLM average excludes questions where the LLM was not called. No concurrency or statistical significance claim.
- Model names/package versions/input hashes are recorded; a model name without a pinned artifact revision does not guarantee bit-identical regeneration.
- The user chooses final configuration; scripts do not modify production environment."""
    status = (
        "Real inputs detected; only sections backed by measured artifacts are populated."
        if documents and questions
        else "WAITING_FOR_DATA: no complete real corpus/question set; this is a preparation report, not completed experiments."
    )
    report = "# Research Results\n\n" + status + "\n\n"
    sections = [
        ("Dataset", dataset_table),
        ("Retrieval experiments", config_table + "\n\n" + retrieval_table),
        ("Best retrieval configuration", best),
        ("Generation evaluation", generation_table),
        ("Citation accuracy", citation_table),
        ("Out-of-scope evaluation", oos_table),
        ("Performance", performance_table),
        ("Error analysis", error_table),
        ("Limitations", limitations),
    ]
    report += "".join(f"## {title}\n\n{body}\n\n" for title, body in sections)
    tables = "# Research tables\n\nMeasured observations only; WAITING_FOR_DATA means unavailable, not zero performance.\n\n"
    tables += "".join(
        f"## {index}. {title}\n\n{body}\n\n"
        for index, (title, body) in enumerate(
            [
                ("Dataset statistics", dataset_table),
                ("Experiment configuration", config_table),
                ("Retrieval result comparison", retrieval_table),
                ("Generation evaluation", generation_table),
                ("Citation evaluation", citation_table),
                ("Out-of-scope evaluation", oos_table),
                ("Performance", performance_table),
            ],
            1,
        )
    )
    docs_directory.mkdir(parents=True, exist_ok=True)
    assets = docs_directory / "report_assets"
    assets.mkdir(parents=True, exist_ok=True)
    report_path = docs_directory / "RESEARCH_RESULTS.md"
    table_path = assets / "research_tables.md"
    report_path.write_text(report, encoding="utf-8")
    table_path.write_text(tables, encoding="utf-8")
    return report_path, table_path
