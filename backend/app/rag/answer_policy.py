"""Record the generation policy separately from the raw retrieval experiment."""

from app.core.config import Settings


def answer_policy_metadata(settings: Settings) -> dict[str, str | int | bool]:
    """Expose only reproducibility settings, never credentials or user content."""
    policy: dict[str, str | int | bool] = {
        "version": "scoped-summary-and-context-v1",
        "candidate_multiplier": settings.rag_candidate_multiplier,
        "summary_max_chunks": settings.rag_summary_max_chunks,
        "summary_max_characters": settings.rag_summary_max_characters,
        "summary_max_sources": settings.rag_summary_max_sources,
    }
    if settings.rag_require_citations or settings.rag_hybrid_enabled:
        policy.update(
            {
                "version": "scoped-summary-and-context-v2",
                "require_citations": settings.rag_require_citations,
                "hybrid_enabled": settings.rag_hybrid_enabled,
                "lexical_max_chunks": settings.rag_lexical_max_chunks,
            }
        )
    if settings.rag_citation_repair_attempts:
        policy.update(
            {
                "version": "scoped-summary-and-context-v3",
                "citation_repair_attempts": settings.rag_citation_repair_attempts,
            }
        )
    if settings.rag_summary_max_total_characters > settings.rag_summary_max_characters:
        policy.update(
            {
                "version": "scoped-summary-and-context-v4",
                "summary_max_total_characters": settings.rag_summary_max_total_characters,
                "summary_batch_characters": settings.rag_summary_batch_characters,
                "summary_max_batches": settings.rag_summary_max_batches,
                "summary_max_output_characters": settings.rag_summary_max_output_characters,
            }
        )
    return policy
