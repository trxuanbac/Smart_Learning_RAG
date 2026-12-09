"""Export publication figures from measured experiment CSV, never from defaults."""

import csv
from math import isfinite
from pathlib import Path

METRIC_COLUMNS = ("hit_at_1", "hit_at_3", "hit_at_5", "mrr", "average_latency_ms")


def plot_experiment_results(csv_path: str | Path, output_directory: str | Path) -> list[Path]:
    """Validate all rows first; missing metrics are omitted rather than plotted as zero."""
    with Path(csv_path).open(encoding="utf-8-sig", newline="") as stream:
        reader = csv.DictReader(stream, strict=True)
        required = {"experiment_id", "chunk_size", "chunk_overlap", "top_k", *METRIC_COLUMNS}
        if not reader.fieldnames or not required.issubset(reader.fieldnames):
            raise ValueError("Experiment CSV is missing required columns")
        rows = list(reader)
    if not rows:
        raise ValueError("Experiment CSV has no measured results; no figures created")
    labels: list[str] = []
    metrics: dict[str, list[float | None]] = {name: [] for name in METRIC_COLUMNS}
    for row in rows:
        label = row["experiment_id"].strip()
        if (
            not label
            or label in labels
            or None in row
            or any(value is None for value in row.values())
        ):
            raise ValueError("Invalid CSV row or duplicate experiment_id")
        size, overlap, top_k = (int(row[key]) for key in ("chunk_size", "chunk_overlap", "top_k"))
        if size <= 0 or not 0 <= overlap < size or top_k <= 0:
            raise ValueError("Invalid experiment configuration")
        labels.append(label)
        for name in METRIC_COLUMNS:
            raw = row[name].strip()
            value = float(raw) if raw else None
            if value is not None and (
                not isfinite(value) or value < 0 or (name != "average_latency_ms" and value > 1)
            ):
                raise ValueError(f"Invalid measured metric: {name}")
            if name == "average_latency_ms" and value is None:
                raise ValueError("average_latency_ms must be measured")
            if (
                name.startswith("hit_at_")
                and top_k < int(name.rsplit("_", 1)[1])
                and value is not None
            ):
                raise ValueError(f"{name} cannot be measured at top_k={top_k}")
            metrics[name].append(value)
    # Lazy import: structural validation and empty inputs do not need matplotlib.
    import matplotlib

    matplotlib.use("Agg")
    from matplotlib import pyplot as plt

    directory = Path(output_directory)
    directory.mkdir(parents=True, exist_ok=True)
    outputs: list[Path] = []
    groups = [
        ("retrieval_hit_at_k.png", ("hit_at_1", "hit_at_3", "hit_at_5"), "Hit rate"),
        ("retrieval_mrr.png", ("mrr",), "MRR at configured top_k"),
        ("retrieval_latency.png", ("average_latency_ms",), "Average retrieval latency (ms)"),
    ]
    for filename, names, ylabel in groups:
        figure, axis = plt.subplots(figsize=(8, 4.5), constrained_layout=True)
        width = 0.8 / len(names)
        for index, name in enumerate(names):
            positions = [
                i + (index - (len(names) - 1) / 2) * width
                for i, value in enumerate(metrics[name])
                if value is not None
            ]
            values = [value for value in metrics[name] if value is not None]
            axis.bar(positions, values, width=width, label=name)
        axis.set_xticks(range(len(labels)), labels, rotation=20, ha="right")
        axis.set_ylabel(ylabel)
        if names != ("average_latency_ms",):
            axis.set_ylim(0, 1)
        axis.grid(axis="y", alpha=0.2)
        axis.set_axisbelow(True)
        axis.legend()
        figure.text(
            0.01, 0.01, "Blank metrics are not measured; MRR cutoff follows each run.", fontsize=7
        )
        path = directory / filename
        figure.savefig(path, dpi=200)
        plt.close(figure)
        outputs.append(path)
    return outputs
