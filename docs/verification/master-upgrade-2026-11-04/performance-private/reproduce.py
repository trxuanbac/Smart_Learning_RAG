"""Synthetic local operation profile only; never a research result or capacity test."""

import hashlib
import json
import os
from pathlib import Path
import platform
import shutil
import statistics
import sys
from tempfile import TemporaryDirectory
from time import perf_counter
from datetime import datetime, timezone
from importlib.metadata import version
from zipfile import ZipFile, ZIP_DEFLATED

os.environ["HF_HUB_OFFLINE"] = "1"
os.environ["TRANSFORMERS_OFFLINE"] = "1"
os.environ["TOKENIZERS_PARALLELISM"] = "false"

import pymupdf
import torch

from app.core.config import Settings
from app.evaluation.performance import measure_performance
from app.evaluation.research_corpus import build_research_indexer
from app.evaluation.retrieval_comparison_v2 import local_model_fingerprint
from app.rag.chunker import DocumentChunker
from app.rag.retriever import Retriever
from app.rag.schemas import DocumentPage
from app.rag.text_cleaner import TextCleaner
from app.rag.word_document_loader import WordDocumentLoader


torch.set_num_threads(2)
torch.set_num_interop_threads(1)
backend = Path.cwd()
model = backend / "data/embedding_models/models--sentence-transformers--paraphrase-multilingual-MiniLM-L12-v2/snapshots/e8f8c211226b894fcb81acc59f3b34ba3efd5f42"
output = backend.parent / "docs/verification/master-upgrade-2026-11-04/performance-private"
output.mkdir(parents=True, mode=0o700, exist_ok=False)
(output / "incomplete.json").write_text('{"status":"INCOMPLETE"}\n')
model_hash = local_model_fingerprint(model)
rows = []
word_rows = []
with TemporaryDirectory(prefix="master-upgrade-performance-") as temporary:
    working = Path(temporary)
    pdf = working / "synthetic-operation-profile.pdf"
    with pymupdf.open() as document:
        for index in range(4):
            page = document.new_page()
            text = "\n".join(
                f"Synthetic fixture page {index + 1}, item {item}: TCP/IP connects network devices through routers and switches."
                for item in range(24)
            )
            page.insert_textbox(pymupdf.Rect(36, 36, 559, 800), text, fontsize=10)
        document.save(pdf)
    docx = working / "synthetic-structure-profile.docx"
    word = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
    body = '<w:p><w:pPr><w:outlineLvl w:val="0"/></w:pPr><w:r><w:t>Fixture network concepts</w:t></w:r></w:p>'
    body += "".join(
        f'<w:p><w:r><w:t>Đoạn thử tổng hợp {index}: TCP/IP connects network devices. Đây là dữ liệu fixture, không phải học liệu nghiên cứu.</w:t></w:r></w:p>'
        for index in range(200)
    )
    body += "<w:tbl>" + "".join(
        f'<w:tr><w:tc><w:p><w:r><w:t>Server {index}</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>10.0.0.{index}</w:t></w:r></w:p></w:tc></w:tr>'
        for index in range(10)
    ) + "</w:tbl>"
    with ZipFile(docx, "w", ZIP_DEFLATED) as archive:
        archive.writestr("[Content_Types].xml", '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>')
        archive.writestr("word/document.xml", f'<w:document xmlns:w="{word}"><w:body>{body}</w:body></w:document>')
    source_hashes = {
        path.name: hashlib.sha256(path.read_bytes()).hexdigest() for path in (pdf, docx)
    }
    settings = Settings(
        _env_file=None, app_env="test", embedding_model_name=str(model),
        embedding_cache_dir=working / "model-cache", chroma_persist_directory=working / "app-unused",
        ocr_enabled=False, rag_score_threshold=0.0, rag_top_k=5,
    )
    indexer, embedding, store = build_research_indexer(settings, working / "isolated-chroma")
    try:
        retriever = Retriever(embedding, store, hybrid_enabled=False)
        for repeat in range(5):
            row = measure_performance(
                indexer, retriever, None, settings, str(pdf), "synthetic-profile-only",
                "How does TCP/IP connect network devices?",
            )
            row["repeat_index"] = repeat
            row["cache_policy"] = "lazy-model-first-use" if repeat == 0 else "warm-model-repeat-upsert"
            row["embedding_model"] = "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2"
            rows.append(row)
    finally:
        store._client.close()
    reader = WordDocumentLoader(settings)
    cleaner, chunker = TextCleaner(), DocumentChunker()
    for repeat in range(10):
        started = perf_counter()
        pages, structure = reader.load_with_structure(str(docx), "synthetic-word-profile-only")
        extracted = perf_counter()
        cleaned = [DocumentPage(**page.model_dump(exclude={"text"}), text=cleaner.clean(page.text)) for page in pages]
        cleaned_at = perf_counter()
        chunks = chunker.chunk_pages(cleaned, chunk_size=500, chunk_overlap=100)
        finished = perf_counter()
        word_rows.append({
            "repeat_index": repeat, "extraction_and_structure_ms": (extracted - started) * 1000,
            "cleaning_ms": (cleaned_at - extracted) * 1000,
            "chunking_ms": (finished - cleaned_at) * 1000,
            "segment_count": len(pages), "chunk_count": len(chunks),
            "table_count": len(structure.tables), "location_type": structure.location_type,
        })
    assert source_hashes == {path.name: hashlib.sha256(path.read_bytes()).hexdigest() for path in (pdf, docx)}
    sizes = {path.name: path.stat().st_size for path in (pdf, docx)}

assert model_hash == local_model_fingerprint(model)
result = {
    "schema_version": "master-local-operation-profile-v1",
    "measurement_kind": "SYNTHETIC_LOCAL_OPERATION_PROFILE_NOT_RESEARCH",
    "measured_at_utc": datetime.now(timezone.utc).isoformat(),
    "environment": {
        "platform": platform.platform(), "machine": platform.machine(),
        "python": platform.python_version(), "logical_cpu_count": os.cpu_count(),
        "torch_intraop_threads": torch.get_num_threads(), "torch_interop_threads": torch.get_num_interop_threads(),
        "packages": {name: version(name) for name in ("sentence-transformers", "torch", "chromadb", "PyMuPDF", "pydantic")},
    },
    "model": {"name": "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2", "snapshot_revision": model.name, "sha256": model_hash, "offline": True},
    "source_sha256": source_hashes, "source_size_bytes": sizes,
    "pdf_pipeline": rows, "word_source_stages": word_rows,
    "unmeasured": ["HTTP upload", "SQL persistence", "OCR", "provider generation", "end-to-end chat", "admin dashboard", "public network", "concurrent production capacity"],
    "limitations": ["All source documents and questions are synthetic fixtures.", "One developer workstation; no independent study participants or relevance labels.", "The first PDF observation includes lazy model import/load; repeats reuse the model and upsert identical chunk IDs into a temporary Chroma index.", "Word timings include exact original-byte verification and metadata; Word embeddings and Word retrieval were not timed.", "External network, provider calls, .env reads, business database writes and application/research index writes were excluded by construction.", "No universal performance target or production capacity can be inferred from these small local fixtures."],
}
(output / "measurements.json").write_text(json.dumps(result, ensure_ascii=False, indent=2, allow_nan=False) + "\n")
shutil.copyfile(__file__, output / "reproduce.py")
(output / "incomplete.json").unlink()
summary = {
    "output": str(output), "pdf_rows": len(rows), "word_rows": len(word_rows),
    "pdf_pages": rows[0]["page_count"], "pdf_chunks": rows[0]["chunk_count"],
    "embedding_dimension": rows[0]["embedding_dimension"],
    "cold_indexing_ms": rows[0]["indexing_latency_ms"],
    "warm_indexing_mean_ms": statistics.mean(row["indexing_latency_ms"] for row in rows[1:]),
    "warm_retrieval_mean_ms": statistics.mean(row["retrieval_latency_ms"] for row in rows[1:]),
    "word_extraction_mean_ms": statistics.mean(row["extraction_and_structure_ms"] for row in word_rows),
    "word_cleaning_mean_ms": statistics.mean(row["cleaning_ms"] for row in word_rows),
    "word_chunking_mean_ms": statistics.mean(row["chunking_ms"] for row in word_rows),
}
print(json.dumps(summary, indent=2))
