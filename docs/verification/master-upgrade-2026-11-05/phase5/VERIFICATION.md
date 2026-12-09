# Phase 5 quality and monitoring verification

Status: implemented and verified with isolated software fixtures. No production database migration, provider request, SMTP request, embedding download, index rebuild or research-data change was performed. Backend/frontend production files were frozen before the final checks below.

Implemented surfaces:

- ADMIN-only `GET /api/v1/admin/quality`, `Cache-Control: no-store`, timezone-aware `[start,end)` window capped at 366 days, plus direct-service active ADMIN validation.
- SQL aggregates from existing users/documents/messages/message_sources; feedback is the current owner opinion grouped by answer creation time. Queries select metadata/ratings/timestamps rather than private question, answer, note, email or conversation identity.
- Actual Gemini/OpenAI adapter response usage and allowlisted errors. Gemini stream usage replaces cumulative values once per observed call. Per-exchange context propagation, native worker isolation and random call UUIDs support SQL-first deduplication after a successful commit whose acknowledgment fails.
- Nullable `messages.generation_metadata` via prepared additive migration `d3f71a2c9b60`, following `c9e51b7d2a83`. Migration tests use isolated SQLite and PostgreSQL SQL compilation; the real database was not migrated. The eight business tables, enums and public provider/RAG signatures are preserved.
- Failed/unpersisted observations use a private atomic journal under configured research runtime `/_operations/generation_failures.json`, with existing FileLock, bounded acquisition, symlink checks, 0600 files/0700 directory, 2,000-record and 8 MiB caps. Corrupt/oversized/unavailable journals retain their files and report incomplete coverage; unknown retention counts stay null. The per-generation 256-call cap preserves dropped-call counts and marks incomplete measurements.
- `/admin/quality` uses real API data, date controls, sample denominators, daily charts, provider/model/error groups and loading/error/empty/unknown states. The root agent registered the route and sidebar entry.

Review regressions exercised before fixes: cross-window request loss, inactive ADMIN, unavailable/semantic-corrupt journal incorrectly appearing empty, Windows-specific import, malformed metadata fields, commit-then-raise duplicate usage, differing sync/stream JSON and safety categories, truncated telemetry coverage, UTC-offset bound ordering, and malformed provider finish reasons. Initial backend execution was unavailable because the pre-existing Homebrew Python symlink was broken; the root agent restored a local Python 3.12 runtime before the executable review cycles.

Final checks, all exit 0:

| Check | Result | Evidence |
| --- | --- | --- |
| Scoped backend regression | 127 passed; 6 existing PyMuPDF/Alembic deprecation warnings | [backend.log](backend.log) |
| Quality page unit states/filter/coverage | 5 passed | [frontend.log](frontend.log) |
| Frontend production build, including TypeScript | passed; existing large-chunk advisory | [build.log](build.log) |
| Changed Python lint | clean | [ruff.log](ruff.log) |
| Synthetic browser fixtures | 3 passed at 1440/820/390; no page errors or horizontal document overflow; actual UTC query bounds asserted | [browser.log](browser.log) |

Screenshots remain at the established proof paths and contain synthetic UI test values, not production or research results:

- [1440px](../../master-upgrade-2026-11-04/phase5/synthetic-admin-quality-1440.png)
- [820px](../../master-upgrade-2026-11-04/phase5/synthetic-admin-quality-820.png)
- [390px](../../master-upgrade-2026-11-04/phase5/synthetic-admin-quality-390.png)

The 1440px and 390px captures were visually inspected after the final browser run. All three browser cases check the displayed provider, accessible daily counts, document overflow, page errors and date-filter HTTP request.

Measurement limits:

- Legacy messages without telemetry remain unmeasured. Citation status is measured from observed saved responses; existing source-link presence is a separate statistic and does not imply semantic correctness.
- Live-chat faithfulness/correctness are null with zero scored chat samples; research assessments remain separate. API cost is null because no verified pricing is configured.
- Provider cohorts use call start time, including calls whose answer is saved after the window ends. Newly observed metadata has UTC minimum/maximum call timestamps for SQL overlap filtering. Older metadata without bounds is streamed in batches using metadata-only rows and each retained call timestamp. Ongoing calls become visible after completion.
- Adapter-call latency measures that observed call. Saved-answer latency covers preparation/retrieval/generation up to persistence entry; it is not a full end-to-end client response or network latency benchmark. P95 uses nearest rank over measured samples.
- OpenAI SDK internal retries are not separately observable; its adapter invocation is one observed call. Gemini HTTP retry attempts are separate observed calls. Usage is only the provider-reported input/output fields, including zero when explicitly reported; missing counts remain null.
- The failure journal is bounded operational retention, not a complete audit trail. Counts and tokens exclude calls omitted by the per-generation cap. Dropped-call counts refer to overlapping generations; their exact date attribution and token usage remain unknown and the UI warns accordingly.
- Real runtime rollout still requires the prepared schema migration through the project's normal database deployment process. No claim is made that this migration has run against user data.

Provider usage field references were checked against the official [Gemini GenerateContent/UsageMetadata reference](https://ai.google.dev/api/generate-content) and [OpenAI Chat Completions reference](https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/create). Tests intercept HTTP with `httpx.MockTransport`; they never use external provider credentials or connections.
