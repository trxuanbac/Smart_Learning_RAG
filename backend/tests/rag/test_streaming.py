"""Native token delivery and final evidence validation without paid requests."""

import json
import gzip
from collections.abc import Iterator
from threading import Event, Thread

import httpx
import pytest

from app.core.config import Settings
from app.core.exceptions import LLMError
from app.rag.llms.base import LLMProvider
from app.rag.llms.gemini_provider import GeminiLLMProvider
from app.rag.prompt_builder import RAGPromptBuilder
from app.rag.schemas import RAGAnswer, RetrievedChunk
from app.rag.service import RAGService


def event(text: str = "", *, finish: str | None = None, thought: bool = False) -> bytes:
    candidate = {"content": {"parts": [{"text": text, "thought": thought}]}}
    if finish:
        candidate["finishReason"] = finish
    return (
        "data: " + json.dumps({"candidates": [candidate]}, ensure_ascii=False) + "\r\n\r\n"
    ).encode()


class Pieces(httpx.SyncByteStream):
    def __init__(self, pieces: list[bytes]) -> None:
        self.pieces, self.read = pieces, 0
        self.closed = False

    def __iter__(self) -> Iterator[bytes]:
        for piece in self.pieces:
            self.read += 1
            yield piece

    def close(self) -> None:
        self.closed = True


def provider_for(stream: Pieces, *, status: int = 200) -> GeminiLLMProvider:
    def respond(request: httpx.Request) -> httpx.Response:
        assert request.url.path.endswith(":streamGenerateContent")
        assert request.url.params["alt"] == "sse"
        assert request.headers["x-goog-api-key"] == "test-not-a-real-key"
        return httpx.Response(status, stream=stream)

    return GeminiLLMProvider(
        Settings(
            _env_file=None,
            gemini_api_key="test-not-a-real-key",
            llm_model_name="configured-model",
            llm_max_retries=0,
        ),
        client=httpx.Client(transport=httpx.MockTransport(respond)),
    )


def test_gemini_yields_visible_unicode_before_stream_finishes() -> None:
    stream = Pieces(
        [
            event("private reasoning", thought=True),
            event("Trí tuệ "),
            event("nhân tạo."),
            event(finish="STOP"),
        ]
    )
    output = provider_for(stream).stream("Grounded rules", "Question")
    assert next(output) == "Trí tuệ "
    assert stream.read == 2
    assert list(output) == ["nhân tạo."]
    assert stream.closed


def test_fragmented_sse_bytes_keep_vietnamese_and_ignore_comments() -> None:
    wire = b": heartbeat\r\n\r\n" + event("Tiếng Việt", finish="STOP")
    stream = Pieces([wire[index : index + 1] for index in range(len(wire))])
    assert list(provider_for(stream).stream("rules", "question")) == ["Tiếng Việt"]


@pytest.mark.parametrize("finish", ["MAX_TOKENS", "SAFETY", "RECITATION"])
def test_incomplete_or_blocked_stream_never_completes(finish: str) -> None:
    with pytest.raises(LLMError):
        list(
            provider_for(Pieces([event("partial"), event(finish=finish)])).stream(
                "rules", "question"
            )
        )


@pytest.mark.parametrize(
    "wire", [b"data: not-json\n\n", b"data: []\n\n", b"data: {}\n\n", b"data: [DONE]\n\n"]
)
def test_invalid_or_unfinished_stream_fails_safely(wire: bytes) -> None:
    with pytest.raises(LLMError):
        list(provider_for(Pieces([wire])).stream("rules", "question"))


def test_closing_stream_releases_http_response() -> None:
    stream = Pieces([event("first"), event("second"), event(finish="STOP")])
    output = provider_for(stream).stream("rules", "question")
    assert next(output) == "first"
    output.close()
    assert stream.closed


@pytest.mark.parametrize("prefix", [b"data: ", b": comment ", b"unknown: "])
def test_unterminated_sse_lines_are_rejected_before_entire_body_is_buffered(prefix: bytes) -> None:
    stream = Pieces([prefix] + [b"x" * 100_000 for _ in range(20)])
    with pytest.raises(LLMError, match="oversized"):
        list(provider_for(stream).stream("rules", "question"))
    assert stream.read <= 12
    assert stream.closed


def test_http_error_body_is_bounded_and_not_exposed() -> None:
    stream = Pieces([b"secret-provider-error" * 5000 for _ in range(20)])
    with pytest.raises(LLMError) as error:
        list(provider_for(stream, status=429).stream("rules", "question"))
    assert stream.read <= 2
    assert "secret-provider-error" not in str(error.value)
    assert stream.closed


def test_gzip_error_preserves_daily_quota_guidance(monkeypatch) -> None:
    calls = []
    payload = {"error": {"details": [{"violations": [{"quotaId": "RequestsPerDay"}]}]}}

    def respond(request):
        calls.append(request)
        return httpx.Response(
            429,
            headers={"Content-Encoding": "gzip"},
            stream=Pieces([gzip.compress(json.dumps(payload).encode())]),
        )

    def must_not_sleep(seconds):
        raise AssertionError("Daily quota exhaustion must never replay a request")

    monkeypatch.setattr("app.rag.llms.gemini_provider.time.sleep", must_not_sleep)
    provider = GeminiLLMProvider(
        Settings(
            _env_file=None,
            gemini_api_key="test-only-key",
            llm_model_name="configured-model",
            llm_max_retries=2,
        ),
        client=httpx.Client(transport=httpx.MockTransport(respond)),
    )
    with pytest.raises(LLMError):
        list(provider.stream("rules", "question"))
    assert len(calls) == 1


class NativeProvider(LLMProvider):
    def generate(self, system_prompt: str, user_prompt: str) -> str:
        raise AssertionError("Streaming must not split a completed generate() result")

    def stream(self, system_prompt: str, user_prompt: str) -> Iterator[str]:
        yield "VPN mã hóa đường truyền. "
        yield "[Nguồn](source:chunk-vpn)"


class SourceRetriever:
    def retrieve(self, question: str, **kwargs: object) -> list[RetrievedChunk]:
        return [
            RetrievedChunk(
                chunk_id="chunk-vpn",
                document_id="doc-vpn",
                document_name="VPN.pdf",
                page_number=2,
                chunk_index=0,
                text="VPN mã hóa đường truyền.",
                score=0.9,
                rank=1,
            )
        ]


def test_rag_stream_has_actual_deltas_then_validated_final_answer() -> None:
    service = RAGService(
        SourceRetriever(), NativeProvider(), RAGPromptBuilder(), settings=Settings(_env_file=None)
    )
    output = list(service.stream("VPN làm gì?", document_ids=["doc-vpn"]))
    assert output[:2] == ["VPN mã hóa đường truyền. ", "[Nguồn](source:chunk-vpn)"]
    assert isinstance(output[-1], RAGAnswer)
    assert output[-1].answer == "VPN mã hóa đường truyền. [Nguồn](source:chunk-vpn)"
    assert [source.chunk_id for source in output[-1].sources] == ["chunk-vpn"]


def test_rag_stream_rejects_fabricated_source_before_final_result() -> None:
    class FabricatedProvider(NativeProvider):
        def stream(self, system_prompt: str, user_prompt: str) -> Iterator[str]:
            yield "Incorrect [source](source:invented)"

    service = RAGService(
        SourceRetriever(),
        FabricatedProvider(),
        RAGPromptBuilder(),
        settings=Settings(_env_file=None),
    )
    with pytest.raises(LLMError, match="outside"):
        list(service.stream("VPN?"))


def test_no_context_stream_refuses_without_calling_provider() -> None:
    class EmptyRetriever(SourceRetriever):
        def retrieve(self, question: str, **kwargs: object) -> list[RetrievedChunk]:
            return []

    service = RAGService(
        EmptyRetriever(), NativeProvider(), RAGPromptBuilder(), settings=Settings(_env_file=None)
    )
    output = list(service.stream("Không có trong tài liệu?"))
    assert len(output) == 1
    assert isinstance(output[0], RAGAnswer)
    assert output[0].sources == []


def test_cancelled_retrieval_never_starts_provider_after_consumer_exits() -> None:
    from app.rag.streaming import stream_answer

    retrieving, release, finished, requested = Event(), Event(), Event(), Event()
    cancelled = Event()

    class ObservedProvider(NativeProvider):
        def stream(self, system_prompt: str, user_prompt: str) -> Iterator[str]:
            requested.set()
            yield "A provider request must not begin after cancellation."

    def run(provider: LLMProvider) -> RAGAnswer:
        retrieving.set()
        try:
            assert release.wait(3)
            return RAGAnswer(answer=provider.generate("rules", "question"), sources=[])
        finally:
            finished.set()

    consumer = Thread(
        target=lambda: list(stream_answer(ObservedProvider(), run, cancelled=cancelled))
    )
    consumer.start()
    try:
        assert retrieving.wait(2)
        cancelled.set()
        consumer.join(timeout=2)
        assert not consumer.is_alive()
    finally:
        release.set()
    assert finished.wait(2)
    assert not requested.is_set()
