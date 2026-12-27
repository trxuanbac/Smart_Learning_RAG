"""Bridge native provider deltas into the existing validated RAG pipeline."""

from collections.abc import Callable, Iterator
from contextlib import contextmanager, nullcontext
from contextvars import copy_context
from dataclasses import dataclass
from queue import Empty, Full, Queue
from threading import Event, Thread

from app.core.exceptions import LLMError
from app.rag.llms.base import LLMProvider
from app.rag.llms.streaming import StreamingLLMProvider
from app.rag.schemas import RAGAnswer
from app.rag.generation_lifecycle import current_generation_tracker


@dataclass(frozen=True, slots=True)
class StageEvent:
    """Real pipeline stage transition emitted during streaming orchestration."""

    stage: str
    source_count: int | None = None

    def to_payload(self) -> dict[str, object]:
        payload: dict[str, object] = {"stage": self.stage}
        if self.source_count is not None:
            payload["source_count"] = self.source_count
        return payload


def report_generation_stage(
    provider: LLMProvider, stage: str, *, source_count: int | None = None
) -> None:
    """Emit a real stage event when running inside an stage-aware stream."""
    reporter = getattr(provider, "_report_stage", None)
    if reporter is not None:
        reporter(stage, source_count=source_count)


def buffered_generation(provider: LLMProvider):
    """Privately buffer multi-stage generation without changing provider APIs."""
    buffering = getattr(provider, "_buffered_generation", None)
    return buffering() if buffering is not None else nullcontext()


def check_generation_cancelled(provider: LLMProvider) -> None:
    """Observe the stream worker's cancellation between orchestration stages."""
    check = getattr(provider, "_check_cancelled", None)
    if check is not None:
        check()


def stream_answer(
    provider: LLMProvider,
    run: Callable[[LLMProvider], RAGAnswer],
    *,
    cancelled: Event | None = None,
    include_stages: bool = False,
) -> Iterator[str | StageEvent | RAGAnswer]:
    """Yield provisional tokens and only then an authoritative validated answer.

    The worker has no database access. A bounded queue supplies backpressure;
    closing the consumer releases a blocked producer and closes its HTTP stream.
    """
    queue: Queue[str | StageEvent | RAGAnswer | BaseException] = Queue(maxsize=16)
    stopped = Event()
    tracker = current_generation_tracker()

    def is_cancelled() -> bool:
        return stopped.is_set() or (cancelled is not None and cancelled.is_set())

    def publish(value: str | StageEvent | RAGAnswer | BaseException) -> None:
        while not is_cancelled():
            try:
                queue.put(value, timeout=0.1)
                return
            except Full:
                pass
        raise GeneratorExit

    class ForwardingProvider(LLMProvider):
        def __init__(self) -> None:
            self._generation_count = 0
            self._buffering_depth = 0

        def _check_cancelled(self) -> None:
            if is_cancelled():
                raise GeneratorExit

        def _report_stage(
            self, stage: str, *, source_count: int | None = None
        ) -> None:
            if is_cancelled():
                raise GeneratorExit
            if include_stages and self._buffering_depth == 0:
                publish(StageEvent(stage=stage, source_count=source_count))

        @contextmanager
        def _buffered_generation(self) -> Iterator[None]:
            self._buffering_depth += 1
            try:
                yield
            finally:
                self._buffering_depth -= 1

        def generate(self, system_prompt: str, user_prompt: str) -> str:
            if is_cancelled():
                raise GeneratorExit
            if not isinstance(provider, StreamingLLMProvider):
                raise LLMError("The configured provider does not support native streaming")
            self._generation_count += 1
            publish_deltas = self._generation_count == 1 and self._buffering_depth == 0
            parts: list[str] = []
            stream = provider.stream(system_prompt, user_prompt)
            try:
                while True:
                    if is_cancelled():
                        raise GeneratorExit
                    try:
                        part = next(stream)
                    except StopIteration:
                        break
                    if not isinstance(part, str):
                        raise LLMError("Language provider returned an invalid stream delta")
                    if part:
                        # Repair generations remain provisional until validated;
                        # never concatenate two attempts in the browser draft.
                        if publish_deltas:
                            publish(part)
                        parts.append(part)
            finally:
                close = getattr(stream, "close", None)
                if close:
                    close()
            answer = "".join(parts).strip()
            if not answer:
                raise LLMError("Language provider returned an empty answer")
            return answer

    def work() -> None:
        try:
            if is_cancelled():
                return
            publish(run(ForwardingProvider()))
        except GeneratorExit:
            return
        except BaseException as error:
            if not is_cancelled():
                publish(error)
        finally:
            if tracker is not None:
                tracker.worker_finished()

    context = copy_context()
    worker = Thread(target=lambda: context.run(work), name="rag-native-stream", daemon=True)
    if tracker is not None:
        tracker.worker_started()
    try:
        worker.start()
    except BaseException:
        if tracker is not None:
            tracker.worker_finished()
        raise
    try:
        while True:
            if is_cancelled():
                return
            try:
                item = queue.get(timeout=0.2)
            except Empty:
                if not worker.is_alive():
                    raise LLMError("Language stream ended without a final answer")
                continue
            if isinstance(item, BaseException):
                raise item
            yield item
            if isinstance(item, RAGAnswer):
                return
    finally:
        stopped.set()
        worker.join(timeout=0.2)
