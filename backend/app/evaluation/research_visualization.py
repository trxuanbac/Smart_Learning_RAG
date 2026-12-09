"""Generate research figures only for measured results or completed human scores."""

from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Any
from app.evaluation.plotting import plot_experiment_results
from app.evaluation.research_analysis import load_retrieval_results
from app.evaluation.research_scoring import (
    summarize_manual_answers,
    citation_statistics,
    out_of_scope_statistics,
)
from app.evaluation.research_io import sha256_file, write_json


def _bars(
    path: Path,
    labels: list[str],
    values: list[float],
    ylabel: str,
    title: str,
    *,
    rate: bool = False,
) -> None:
    import matplotlib

    matplotlib.use("Agg")
    from matplotlib import pyplot as plt

    figure, axis = plt.subplots(figsize=(7, 4.5), constrained_layout=True)
    axis.bar(labels, values, color="#287565", width=0.6)
    axis.set_ylabel(ylabel)
    axis.set_title(title)
    if rate:
        axis.set_ylim(0, 1)
    axis.grid(axis="y", alpha=0.2)
    axis.set_axisbelow(True)
    figure.savefig(path, dpi=200)
    plt.close(figure)


def generate_research_charts(results_directory: Path, output_directory: Path) -> list[Path]:
    """Validate available inputs first; missing/empty/unscored inputs produce no chart."""
    retrieval = results_directory / "retrieval_experiments.csv"
    manual = results_directory / "answer_evaluation.csv"
    citation = results_directory / "citation_results.csv"
    oos = results_directory / "out_of_scope_results.csv"
    inputs: dict[str, str] = {}
    planned = []
    retrieval_rows: list[dict[str, str]] = []
    if retrieval.exists():
        # Header-only files have no measurements and must not become zero charts.
        from app.evaluation.research_io import read_csv
        from app.evaluation.research_analysis import RETRIEVAL_COLUMNS

        if read_csv(retrieval, RETRIEVAL_COLUMNS, allow_empty=True):
            retrieval_rows = load_retrieval_results(retrieval)
            planned.append("retrieval")
            inputs[retrieval.name] = sha256_file(retrieval)
    manual_summary: dict[str, Any] | None = None
    if manual.exists():
        generation = results_directory / "generation_results.csv"
        manual_summary = summarize_manual_answers(
            manual, generation if generation.exists() else None
        )
        if manual_summary["correctness_score"]["count"]:
            planned.append("manual")
            inputs[manual.name] = sha256_file(manual)
    citation_summary = oos_summary = None
    if citation.exists():
        citation_summary = citation_statistics(citation)
        planned.append("citation")
        inputs[citation.name] = sha256_file(citation)
    if oos.exists():
        oos_summary = out_of_scope_statistics(oos)
        planned.append("oos")
        inputs[oos.name] = sha256_file(oos)
    if not planned:
        return []
    output_directory.mkdir(parents=True, exist_ok=True)
    outputs = []
    with TemporaryDirectory(dir=output_directory, prefix=".charts-") as temporary:
        directory = Path(temporary)
        if "retrieval" in planned:
            generated = plot_experiment_results(retrieval, directory)
            names = [
                "hit_at_k_comparison.png",
                "mrr_comparison.png",
                "retrieval_latency_comparison.png",
            ]
            metrics = [("hit_at_1", "hit_at_3", "hit_at_5"), ("mrr",), ("average_latency_ms",)]
            for old, name, columns in zip(generated, names, metrics, strict=True):
                if any(row[column].strip() for row in retrieval_rows for column in columns):
                    old.rename(directory / name)
                    outputs.append(name)
        if manual_summary is not None and "manual" in planned:
            values = manual_summary["correctness_score"]
            _bars(
                directory / "answer_correctness.png",
                ["0: incorrect", "1: partial", "2: correct"],
                [values["distribution"][i] for i in (0, 1, 2)],
                "Scored answers",
                f"Manual correctness (n={values['count']} of {manual_summary['total_questions']})",
            )
            outputs.append("answer_correctness.png")
        if citation_summary is not None:
            _bars(
                directory / "citation_accuracy.png",
                ["Document ID match", "Document + page match"],
                [
                    citation_summary["document_citation_accuracy"],
                    citation_summary["page_citation_accuracy"],
                ],
                "Accuracy",
                f"Citation source matches (n={citation_summary['total_questions']})",
                rate=True,
            )
            outputs.append("citation_accuracy.png")
        if oos_summary is not None:
            rate = oos_summary["out_of_scope_rejection_rate"]
            _bars(
                directory / "out_of_scope_rejection.png",
                ["Exact refusal", "Other answer"],
                [rate, 1 - rate],
                "Fraction",
                f"Out-of-scope exact-refusal rule (n={oos_summary['total_questions']})",
                rate=True,
            )
            outputs.append("out_of_scope_rejection.png")
        for name in outputs:
            (directory / name).replace(output_directory / name)
    write_json(
        output_directory / "research_chart_manifest.json",
        {
            "input_sha256": inputs,
            "figures": outputs,
            "policy": "Missing/unmeasured/unscored values are not zero; charts reflect supplied measured CSV only",
        },
    )
    return [output_directory / name for name in outputs]
