"""Export fixtures remain temporary and never become research observations."""

import json
from pathlib import Path
import subprocess
import sys
from uuid import uuid4

import pymupdf
import pytest

from app.core.config import Settings
from app.evaluation.dataset_loader import CSV_COLUMNS
from app.evaluation.generation_evaluator import ANSWER_COLUMNS, evaluate_citations
from app.evaluation.research_io import research_manifest, sha256_file, write_csv, write_json
from app.rag.prompt_builder import INSUFFICIENT_CONTEXT_ANSWER


@pytest.fixture
def study(tmp_path: Path) -> dict:
    """Mirror six completed jobs with actual PDF bytes and hand-derived metrics."""
    runtime = tmp_path / "runtime"
    docs = tmp_path / "docs"
    docs.mkdir()
    config = dict(experiment_id="exp_002", chunk_size=500, chunk_overlap=100, top_k=5)
    settings = Settings(_env_file=None, llm_provider="gemini", llm_model_name="fixture-model")
    document_id = str(uuid4())
    pdf = tmp_path / "Fixture.pdf"
    with pymupdf.open() as document:
        document.new_page().insert_text((72, 72), "Evidence for a temporary fixture only.")
        document.save(pdf)
    protocol = {
        "selected_configuration": config,
        "settings": {
            "embedding_model_name": settings.embedding_model_name,
            "embedding_batch_size": settings.embedding_batch_size,
            "llm_provider": settings.llm_provider,
            "llm_model_name": settings.llm_model_name,
            "gemini_thinking_level": settings.gemini_thinking_level,
            "rag_score_threshold": settings.rag_score_threshold,
            "rag_max_context_characters": settings.rag_max_context_characters,
            "llm_max_output_tokens": settings.llm_max_output_tokens,
            # This fixture generates current runs, so freeze their hierarchy
            # budgets explicitly. Missing keys intentionally mean legacy runs.
            "rag_summary_max_total_characters": settings.rag_summary_max_total_characters,
            "rag_summary_batch_characters": settings.rag_summary_batch_characters,
            "rag_summary_max_batches": settings.rag_summary_max_batches,
            "rag_summary_max_output_characters": settings.rag_summary_max_output_characters,
        },
        "corpus": [
            dict(
                document_id=document_id,
                document_name=pdf.name,
                sha256=sha256_file(pdf),
                page_count=1,
            )
        ],
        "development": {},
        "test_design": {"question_count": 2},
    }
    state = {"runs": {}}
    runs = {}
    for split in ("development", "holdout"):
        dataset_id = str(uuid4())
        rows = [
            dict(
                zip(
                    CSV_COLUMNS,
                    [
                        f"{split}_in",
                        "Define fixture?",
                        "Evidence",
                        document_id,
                        pdf.name,
                        1,
                        "DEFINITION",
                        "TEST ONLY",
                    ],
                )
            ),
            dict(
                zip(
                    CSV_COLUMNS,
                    [
                        f"{split}_out",
                        "Missing topic?",
                        "Refuse",
                        "",
                        "",
                        "",
                        "OUT_OF_SCOPE",
                        "TEST ONLY",
                    ],
                )
            ),
        ]
        parent_id = str(uuid4())
        for kind in ("RETRIEVAL", "GENERATION", "OUT_OF_SCOPE"):
            identifier = parent_id if kind == "RETRIEVAL" else str(uuid4())
            path = runtime / "runs" / identifier
            results = path / "results"
            corpus = path / "corpus" / document_id / pdf.name
            corpus.parent.mkdir(parents=True)
            corpus.write_bytes(pdf.read_bytes())
            write_csv(path / "questions.csv", rows, CSV_COLUMNS)
            write_json(path / "experiments.json", [config])
            metadata = research_manifest(
                path / "questions.csv", {document_id: str(corpus)}, settings
            )
            run = dict(
                id=identifier,
                dataset_id=dataset_id,
                dataset_revision=1,
                kind=kind,
                status="COMPLETED",
                source_run_id=None if kind == "RETRIEVAL" else parent_id,
                experiment_ids=["exp_002"],
                experiment_id=None if kind == "RETRIEVAL" else "exp_002",
                score_threshold=settings.rag_score_threshold,
                dataset_sha256=sha256_file(path / "questions.csv"),
                experiments_sha256=sha256_file(path / "experiments.json"),
                documents=[
                    dict(
                        document_id=document_id,
                        document_name=pdf.name,
                        relative_file_path=corpus.relative_to(path).as_posix(),
                        sha256=sha256_file(corpus),
                        page_count=1,
                    )
                ],
                model_configuration={"embedding_model": settings.embedding_model_name},
            )
            if kind == "RETRIEVAL":
                metric = dict(
                    **config,
                    total_questions=2,
                    scored_questions=1,
                    out_of_scope_questions=1,
                    hit_at_1=1,
                    hit_at_3=1,
                    hit_at_5=1,
                    mrr=1,
                    average_latency_ms=3,
                )
                write_csv(results / "retrieval_experiments.csv", [metric], list(metric))
                details = [
                    dict(
                        experiment_id="exp_002",
                        question_id=q["question_id"],
                        question_type=q["question_type"],
                        latency_ms=latency,
                    )
                    for q, latency in zip(rows, (2, 4), strict=True)
                ]
                write_csv(results / "retrieval_details.csv", details, list(details[0]))
                write_json(
                    results / "experiment_audit.json", {"private_fulltext": "DO_NOT_EXPORT_AUDIT"}
                )
                write_json(
                    results / "retrieval_manifest.json",
                    {
                        **metadata,
                        "experiments": [config],
                        "artifact_sha256": {
                            name: sha256_file(results / name)
                            for name in (
                                "retrieval_experiments.csv",
                                "retrieval_details.csv",
                                "experiment_audit.json",
                            )
                        },
                    },
                )
            else:
                prefix = "generation" if kind == "GENERATION" else "out_of_scope"
                q = rows[0 if kind == "GENERATION" else 1]
                answer = "Evidence" if kind == "GENERATION" else INSUFFICIENT_CONTEXT_ANSWER
                answer_row = dict(
                    question_id=q["question_id"],
                    question=q["question"],
                    question_type=q["question_type"],
                    system_answer=answer,
                    experiment_id="exp_002",
                    retrieval_latency_ms=2,
                    llm_latency_ms=10 if kind == "GENERATION" else "",
                    latency_ms=12,
                    sources=json.dumps(
                        [dict(document_id=document_id, page_number=1, score=0.9)]
                        if kind == "GENERATION"
                        else []
                    ),
                )
                if kind == "GENERATION":
                    answer_row["reference_answer"] = q["reference_answer"]
                else:
                    answer_row.update(
                        rejected_correctly=True, retrieved_count=0, max_similarity_score=""
                    )
                write_csv(results / f"{prefix}_results.csv", [answer_row], list(answer_row))
                write_json(
                    results / f"{prefix}_audit.json",
                    {
                        "manifest": metadata,
                        "configuration": config,
                        "results_sha256": sha256_file(results / f"{prefix}_results.csv"),
                        "runs": [{"private_fulltext": "DO_NOT_EXPORT_AUDIT"}],
                    },
                )
                write_json(
                    results / f"{prefix}_summary.json",
                    {"total_questions": 1, "experiment_id": "exp_002"},
                )
                if kind == "GENERATION":
                    from app.evaluation.dataset_loader import load_evaluation_dataset

                    evaluate_citations(
                        load_evaluation_dataset(path / "questions.csv"),
                        results / "generation_results.csv",
                        results / "citation_results.csv",
                    )
                    manual = {key: "" for key in ANSWER_COLUMNS}
                    manual.update(
                        question_id=q["question_id"],
                        question_type=q["question_type"],
                        reference_answer=q["reference_answer"],
                        system_answer=answer,
                    )
                    write_csv(results / "answer_evaluation.csv", [manual], ANSWER_COLUMNS)
            run["artifact_sha256"] = {
                p.name: sha256_file(p)
                for p in results.iterdir()
                if p.suffix == ".csv"
                and p.name != "answer_evaluation.csv"
                or p.name.endswith("_summary.json")
            }
            write_json(path / "run.json", run)
            write_json(
                path / "result.json",
                {
                    "citation": {"page_citation_accuracy": 999},
                    "out_of_scope": {"out_of_scope_rejection_rate": 999},
                },
            )
            key = split + "_" + kind.lower()
            runs[key] = path
            state["runs"][key] = {"id": identifier}
        dataset_hash = sha256_file(runs[split + "_retrieval"] / "questions.csv")
        if split == "development":
            protocol["development"] = dict(
                dataset_id=dataset_id,
                revision=1,
                retrieval_run_id=parent_id,
                question_count=2,
                questions_sha256=dataset_hash,
            )
        else:
            state.update(holdout_dataset_id=dataset_id, holdout_dataset_revision=1)
            freeze = {"csv_sha256": dataset_hash, "question_count": 2}
    protocol_path = docs / "study_protocol.json"
    write_json(protocol_path, protocol)
    state["protocol_sha256"] = freeze["protocol_sha256"] = sha256_file(protocol_path)
    write_json(docs / "study_state.json", state)
    write_json(docs / "holdout_freeze.json", freeze)
    return dict(
        runtime=runtime,
        protocol=protocol_path,
        state=docs / "study_state.json",
        output=tmp_path / "export",
        runs=runs,
    )


def export(study: dict, *, retrieval_only: bool = False) -> dict:
    from app.evaluation.web_reporting import export_web_study

    kwargs = {"retrieval_only": True} if retrieval_only else {}
    return export_web_study(
        study["runtime"], study["protocol"], study["state"], study["output"], **kwargs
    )


@pytest.fixture
def amended_study(study: dict) -> dict:
    """Freeze an old model/transport while measured fixture jobs use the amendment."""
    backend = Path(__file__).resolve().parents[2]
    transport = "app/rag/llms/gemini_provider.py"
    retriever = "app/rag/retriever.py"
    protocol = json.loads(study["protocol"].read_text())
    protocol["settings"]["llm_model_name"] = "fixture-old-model"
    protocol["frozen_rag_code_sha256"] = {
        transport: "0" * 64,
        retriever: sha256_file(backend / retriever),
    }
    write_json(study["protocol"], protocol)
    protocol_hash = sha256_file(study["protocol"])
    freeze_path = study["protocol"].with_name("holdout_freeze.json")
    freeze = json.loads(freeze_path.read_text())
    freeze["protocol_sha256"] = protocol_hash
    write_json(freeze_path, freeze)
    amendment_path = study["protocol"].with_name("amendment.json")
    amendment = {
        "amendment_version": 1,
        "created_at_utc": "2026-10-19T13:32:15+00:00",
        "parent_protocol_sha256": protocol_hash,
        "reason": "Fixture transport availability change; no heldout retuning.",
        "settings_overrides": {"llm_model_name": "fixture-model"},
        "frozen_rag_code_sha256": {
            **protocol["frozen_rag_code_sha256"],
            transport: sha256_file(backend / transport),
        },
        "code_change_scope": "Only Gemini HTTP retry transport changed.",
    }
    write_json(amendment_path, amendment)
    state = json.loads(study["state"].read_text())
    state["protocol_sha256"] = protocol_hash
    state["protocol_amendment"] = {
        "path": amendment_path.name,
        "sha256": sha256_file(amendment_path),
    }
    write_json(study["state"], state)
    return {**study, "amendment": amendment_path}


def test_export_applies_only_verified_amendment_and_retains_original_freeze(
    amended_study: dict,
) -> None:
    original_protocol = amended_study["protocol"].read_bytes()
    original_freeze = amended_study["protocol"].with_name("holdout_freeze.json").read_bytes()
    summary = export(amended_study)
    amendment = json.loads(amended_study["amendment"].read_text())
    provenance = summary["protocol_amendment"]
    assert summary["protocol_sha256"] == amendment["parent_protocol_sha256"]
    assert provenance == {
        "path": "amendment.json",
        "sha256": sha256_file(amended_study["amendment"]),
        "parent_protocol_sha256": summary["protocol_sha256"],
        "amendment_version": 1,
        "created_at_utc": "2026-10-19T13:32:15+00:00",
        "reason": "Fixture transport availability change; no heldout retuning.",
        "code_change_scope": "Only Gemini HTTP retry transport changed.",
        "settings_overrides": {"llm_model_name": "fixture-model"},
        "code_sha256_overrides": {
            "app/rag/llms/gemini_provider.py": amendment["frozen_rag_code_sha256"][
                "app/rag/llms/gemini_provider.py"
            ]
        },
    }
    manifest = json.loads((amended_study["output"] / "export_manifest.json").read_text())
    assert manifest["protocol_amendment"] == provenance
    assert manifest["holdout_freeze_sha256"] == sha256_file(
        amended_study["protocol"].with_name("holdout_freeze.json")
    )
    assert amended_study["protocol"].read_bytes() == original_protocol
    assert (
        amended_study["protocol"].with_name("holdout_freeze.json").read_bytes() == original_freeze
    )


@pytest.mark.parametrize(
    "mutation, message",
    [
        ("tampered_bytes", "checksum"),
        ("missing_digest", "checksum"),
        ("wrong_parent", "parent"),
        ("unsupported_version", "version"),
        ("absolute_path", "path"),
        ("parent_path", "path"),
        ("symlink_escape", "escapes"),
        ("unrelated_setting", "settings"),
        ("unrelated_code", "code"),
        ("added_code", "code"),
        ("dropped_code", "code"),
        ("incorrect_transport_hash", "code"),
    ],
)
def test_export_rejects_unsafe_or_unrelated_amendments(
    amended_study: dict, tmp_path: Path, mutation: str, message: str
) -> None:
    amendment_path = amended_study["amendment"]
    amendment = json.loads(amendment_path.read_text())
    state = json.loads(amended_study["state"].read_text())
    if mutation == "wrong_parent":
        amendment["parent_protocol_sha256"] = "0" * 64
    elif mutation == "unsupported_version":
        amendment["amendment_version"] = 2
    elif mutation == "unrelated_setting":
        amendment["settings_overrides"]["rag_score_threshold"] = 0.1
    elif mutation == "unrelated_code":
        amendment["frozen_rag_code_sha256"]["app/rag/retriever.py"] = "1" * 64
    elif mutation == "added_code":
        amendment["frozen_rag_code_sha256"]["app/rag/prompt_builder.py"] = "1" * 64
    elif mutation == "dropped_code":
        del amendment["frozen_rag_code_sha256"]["app/rag/retriever.py"]
    elif mutation == "incorrect_transport_hash":
        amendment["frozen_rag_code_sha256"]["app/rag/llms/gemini_provider.py"] = "1" * 64
    write_json(amendment_path, amendment)
    state["protocol_amendment"]["sha256"] = sha256_file(amendment_path)
    if mutation == "tampered_bytes":
        amendment_path.write_text(amendment_path.read_text() + "\n")
    elif mutation == "missing_digest":
        state["protocol_amendment"].pop("sha256")
    elif mutation == "absolute_path":
        state["protocol_amendment"]["path"] = str(amendment_path)
    elif mutation == "parent_path":
        state["protocol_amendment"]["path"] = "../docs/amendment.json"
    elif mutation == "symlink_escape":
        outside = tmp_path / "outside.json"
        outside.write_bytes(amendment_path.read_bytes())
        amendment_path.unlink()
        amendment_path.symlink_to(outside)
    write_json(amended_study["state"], state)
    with pytest.raises(ValueError, match=message):
        export(amended_study)
    assert not amended_study["output"].exists()


def test_retrieval_only_exports_incomplete_study_without_answer_measurements(study: dict) -> None:
    state = json.loads(study["state"].read_text())
    for split in ("development", "holdout"):
        for stage in ("generation", "out_of_scope"):
            state["runs"].pop(f"{split}_{stage}")
    write_json(study["state"], state)
    with pytest.raises(ValueError, match="Missing completed development generation run"):
        export(study)
    summary = export(study, retrieval_only=True)
    assert summary["status"] == "incomplete_generation"
    assert summary["export_mode"] == "retrieval_only"
    assert summary["omitted_stages"] == [
        "development_generation",
        "development_out_of_scope",
        "holdout_generation",
        "holdout_out_of_scope",
    ]
    for split in ("development", "holdout"):
        assert summary[split]["retrieval"][0]["hit_at_5"] == 1.0
        assert set(summary[split]) == {"dataset", "runs", "retrieval", "performance"}
        assert set(summary[split]["performance"]) == {"retrieval"}
        provenance = json.loads((study["output"] / split / "provenance.json").read_text())
        assert set(provenance) == {"retrieval"}
        assert (study["output"] / split / "figures/hit_at_k_comparison.png").is_file()
    assert not list(study["output"].rglob("*generation*"))
    assert not list(study["output"].rglob("*citation*"))
    assert not list(study["output"].rglob("*out_of_scope*"))
    manifest = json.loads((study["output"] / "export_manifest.json").read_text())
    assert manifest["status"] == "incomplete_generation"
    with pytest.raises(ValueError, match="fresh or empty"):
        export(study, retrieval_only=True)


def test_retrieval_only_retains_amendment_and_retrieval_integrity_checks(
    amended_study: dict,
) -> None:
    run_path = amended_study["runs"]["holdout_retrieval"] / "results/retrieval_details.csv"
    run_path.write_text(run_path.read_text() + "changed\n")
    with pytest.raises(ValueError, match="checksum"):
        export(amended_study, retrieval_only=True)
    assert not amended_study["output"].exists()


def test_retrieval_only_never_copies_answer_artifacts_from_retrieval_jobs(study: dict) -> None:
    run_path = study["runs"]["holdout_retrieval"]
    answer_path = run_path / "results/generation_results.csv"
    answer_path.write_text("question_id,system_answer\ninvented,unmeasured\n")
    run = json.loads((run_path / "run.json").read_text())
    run["artifact_sha256"][answer_path.name] = sha256_file(answer_path)
    write_json(run_path / "run.json", run)
    export(study, retrieval_only=True)
    assert not list(study["output"].rglob("*generation*"))


def test_retrieval_only_cli_requires_explicit_flag_and_reports_incomplete_status(
    study: dict,
) -> None:
    state = json.loads(study["state"].read_text())
    state["runs"] = {
        key: value for key, value in state["runs"].items() if key.endswith("_retrieval")
    }
    write_json(study["state"], state)
    backend = Path(__file__).resolve().parents[2]
    command = [
        sys.executable,
        str(backend / "scripts/export_graduation_study.py"),
        "--runtime-root",
        str(study["runtime"]),
        "--protocol",
        str(study["protocol"]),
        "--study-state",
        str(study["state"]),
        "--output-directory",
        str(study["output"]),
    ]
    full = subprocess.run(command, capture_output=True, text=True, check=False)
    assert full.returncode == 1
    assert "Missing completed development generation run" in full.stderr
    assert not study["output"].exists()
    partial = subprocess.run(
        command + ["--retrieval-only"], capture_output=True, text=True, check=False
    )
    assert partial.returncode == 0, partial.stderr
    assert json.loads(partial.stdout)["status"] == "incomplete_generation"


def test_export_uses_verified_csv_metrics_and_keeps_unscored_cells_null(study: dict) -> None:
    summary = export(study)
    assert summary["development"]["retrieval"][0]["hit_at_5"] == 1.0
    assert summary["holdout"]["citation"]["page_citation_accuracy"] == 1.0
    assert summary["holdout"]["out_of_scope"]["out_of_scope_rejection_rate"] == 1.0
    assert summary["holdout"]["generation"]["total_questions"] == 1
    assert summary["holdout"]["generation"]["manual_scores"]["correctness_score"] == {
        "count": 0,
        "average": None,
        "distribution": {0: 0, 1: 0, 2: 0},
    }
    assert summary["holdout"]["performance"]["generation"]["llm_latency_ms"]["count"] == 1
    assert summary["holdout"]["performance"]["out_of_scope"]["llm_latency_ms"]["average_ms"] is None
    assert summary["holdout"]["performance"]["retrieval"][0]["p95_ms"] == pytest.approx(3.9)
    assert (study["output"] / "study_summary.json").exists()
    assert (study["output"] / "holdout/figures/citation_accuracy.png").exists()
    assert not list(study["output"].rglob("*.pdf"))
    assert not list(study["output"].rglob("*audit*"))
    assert "DO_NOT_EXPORT_AUDIT" not in "".join(
        p.read_text() for p in study["output"].rglob("*.json")
    )


@pytest.mark.parametrize(
    "mutation",
    [
        "csv",
        "pdf",
        "incomplete",
        "policy",
        "dataset",
        "config",
        "path_escape",
        "missing_primary_hash",
        "freeze",
    ],
)
def test_export_rejects_inconsistent_inputs_before_publishing(study: dict, mutation: str) -> None:
    path = study["runs"]["holdout_generation"]
    run = json.loads((path / "run.json").read_text())
    if mutation == "csv":
        with (path / "results/generation_results.csv").open("a") as stream:
            stream.write("changed\n")
    elif mutation == "pdf":
        (path / run["documents"][0]["relative_file_path"]).write_bytes(b"changed")
    elif mutation == "incomplete":
        run["status"] = "RUNNING"
    elif mutation == "policy":
        audit_path = path / "results/generation_audit.json"
        audit = json.loads(audit_path.read_text())
        audit["manifest"]["answer_policy"]["version"] = "other-policy"
        write_json(audit_path, audit)
    elif mutation == "dataset":
        run["dataset_id"] = str(uuid4())
    elif mutation == "config":
        configs = json.loads((path / "experiments.json").read_text())
        configs[0]["chunk_size"] = 800
        write_json(path / "experiments.json", configs)
        run["experiments_sha256"] = sha256_file(path / "experiments.json")
    elif mutation == "path_escape":
        run["documents"][0]["relative_file_path"] = "../../outside.pdf"
    elif mutation == "missing_primary_hash":
        run["artifact_sha256"].pop("generation_summary.json")
    elif mutation == "freeze":
        freeze_path = study["protocol"].with_name("holdout_freeze.json")
        freeze = json.loads(freeze_path.read_text())
        freeze["csv_sha256"] = "0" * 64
        write_json(freeze_path, freeze)
    write_json(path / "run.json", run)
    with pytest.raises(ValueError):
        export(study)
    assert not study["output"].exists()


def test_missing_manual_template_remains_unscored(study: dict) -> None:
    (study["runs"]["holdout_generation"] / "results/answer_evaluation.csv").unlink()
    result = export(study)
    assert result["holdout"]["generation"]["manual_scores"]["faithfulness_score"]["average"] is None
    assert not (study["output"] / "holdout/figures/answer_correctness.png").exists()


def test_output_cannot_overlap_runtime(study: dict) -> None:
    study["output"] = study["runtime"] / "export"
    with pytest.raises(ValueError):
        export(study)
    assert not study["output"].exists()


def test_citation_flags_must_agree_with_returned_sources_even_with_fresh_hashes(
    study: dict,
) -> None:
    """A source-match report must not silently trust contradictory derived flags."""
    path = study["runs"]["holdout_generation"]
    csv_path = path / "results/citation_results.csv"
    from app.evaluation.research_io import read_csv

    rows = read_csv(csv_path, {"question_id"})
    rows[0].update(document_citation_correct="0", page_citation_correct="0")
    write_csv(csv_path, rows, list(rows[0]))
    summary_path = path / "results/citation_summary.json"
    summary = json.loads(summary_path.read_text())
    summary.update(
        document_citation_accuracy=0,
        page_citation_accuracy=0,
        citation_results_sha256=sha256_file(csv_path),
    )
    write_json(summary_path, summary)
    run = json.loads((path / "run.json").read_text())
    for item in (csv_path, summary_path):
        run["artifact_sha256"][item.name] = sha256_file(item)
    write_json(path / "run.json", run)
    with pytest.raises(ValueError, match="[Cc]itation"):
        export(study)
    assert not study["output"].exists()


def test_export_rejects_artifact_symlink_outside_run(study: dict, tmp_path: Path) -> None:
    path = study["runs"]["holdout_generation"] / "results/generation_results.csv"
    outside = tmp_path / "outside.csv"
    outside.write_bytes(path.read_bytes())
    path.unlink()
    path.symlink_to(outside)
    with pytest.raises(ValueError, match="escapes"):
        export(study)
