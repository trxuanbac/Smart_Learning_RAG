import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Timer,
  XCircle,
} from "lucide-react";
import {
  studySetApi,
  type StudyAnswer,
  type StudyItem,
  type StudyProgress,
  type StudySet,
} from "../api/learningApi";
import { useAsync } from "../hooks/useAsync";
import { PageHeader } from "../components/PageHeader";
import { Button } from "../components/ui/Button";
import {
  EmptyState,
  ErrorNotice,
  SkeletonRows,
} from "../components/ui/Feedback";
import { Confetti } from "../components/ui/Confetti";
import { VerifyIcon } from "../components/icons/TopicIcons";
import { formatDate } from "../utils/format";
import { sourceLocation } from "../utils/documentFormat";
import { clock, dueLabel } from "../utils/studyTiming";
import { pushToast } from "../utils/toastStore";
import "../components/learning/learning.css";

const LETTERS = ["A", "B", "C", "D"] as const;

interface Round {
  title: string;
  items: StudyItem[];
  /** Rounds of a study set are saved to progress and scored by the server. */
  studySetId?: string;
  /** A timed set is an exam: answers show only after submitting. */
  timeLimitMinutes?: number | null;
  /** Review rounds: the set each item came from, in item order. */
  reviewSets?: (string | null)[];
}

function roundOf(set: StudySet): Round {
  return {
    title: set.title,
    items: set.items ?? [],
    studySetId: set.id,
    timeLimitMinutes: set.time_limit_minutes,
  };
}

/** Learner study corner: shared study sets, own progress, missed questions. */
export function StudyPage() {
  const [params, setParams] = useSearchParams();
  const data = useAsync(() =>
    Promise.all([studySetApi.list(), studySetApi.progress()]),
  );
  const [round, setRound] = useState<Round | null>(null);
  const requested = params.get("set");
  const opening = useAsync(
    () => (requested ? studySetApi.get(requested) : Promise.resolve(null)),
    [requested],
  );
  const activeRound: Round | null =
    round ?? (opening.data?.items ? roundOf(opening.data) : null);

  function close() {
    setRound(null);
    if (requested) setParams({});
    data.reload();
  }

  if (activeRound)
    return (
      <div className="study-page">
        <Player round={activeRound} onClose={close} />
      </div>
    );

  const [sets, progress] = data.data ?? [];
  return (
    <div className="study-page">
      <PageHeader
        eyebrow="ÔN TẬP"
        title="Góc ôn tập"
        description="Luyện bộ câu hỏi giảng viên chia sẻ; mỗi đáp án kèm trang nguồn để đối chiếu. Câu làm sai được hẹn ôn lại ngay, rồi sau 1, 3 và 7 ngày cho tới khi bạn nhớ chắc."
      />
      {opening.error && <ErrorNotice message={opening.error} />}
      {data.error ? (
        <ErrorNotice message={data.error} retry={data.reload} />
      ) : data.loading || !sets || !progress ? (
        <SkeletonRows rows={4} label="Đang tải góc ôn tập…" />
      ) : (
        <div className="study-grid">
          <section className="class-card" aria-labelledby="progress-title">
            <h2 id="progress-title" className="class-card-title">
              Tiến độ của bạn
            </h2>
            <dl className="class-stats">
              <div>
                <dt>Lượt luyện</dt>
                <dd>{progress.attempt_count}</dd>
              </div>
              <div>
                <dt>Điểm trung bình</dt>
                <dd>
                  {progress.average_percent === null
                    ? "–"
                    : `${progress.average_percent}%`}
                </dd>
              </div>
              <div>
                <dt>Cao nhất</dt>
                <dd>
                  {progress.best_percent === null
                    ? "–"
                    : `${progress.best_percent}%`}
                </dd>
              </div>
            </dl>
            <ReviewCallout progress={progress} onStart={setRound} />
            {progress.recent.length > 0 ? (
              <ul className="attempt-list">
                {progress.recent.map((attempt) => {
                  const score = Math.round(
                    (attempt.correct_count * 100) / attempt.total_count,
                  );
                  return (
                    <li key={attempt.id}>
                      <span className="attempt-title">{attempt.title}</span>
                      <span className="muted text-xs">
                        {formatDate(attempt.created_at)}
                        {attempt.late && (
                          <span className="set-tag" data-overdue>
                            Nộp muộn
                          </span>
                        )}
                      </span>
                      <span
                        className="attempt-score"
                        data-good={score >= 80 || undefined}
                      >
                        {attempt.correct_count}/{attempt.total_count}
                      </span>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="muted text-sm">
                Chưa có lượt luyện nào. Làm một bộ ôn tập hoặc tạo trắc nghiệm
                trong hội thoại, kết quả sẽ được lưu ở đây.
              </p>
            )}
          </section>
          <section className="class-card" aria-labelledby="sets-title">
            <h2 id="sets-title" className="class-card-title">
              Bộ ôn tập từ giảng viên
            </h2>
            {sets.length === 0 ? (
              <EmptyState
                title="Chưa có bộ ôn tập"
                description="Khi giảng viên phát hành bộ ôn tập cho môn bạn học, bộ đó sẽ hiện ở đây."
              />
            ) : (
              <ul className="set-list">
                {sets.map((set) => (
                  <SetRow key={set.id} set={set} onStart={setRound} />
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

/** Missed questions due today, plus how many wait for a later day. */
function ReviewCallout({
  progress,
  onStart,
}: {
  progress: StudyProgress;
  onStart: (round: Round) => void;
}) {
  const queue = progress.review_queue ?? [];
  const upcoming = progress.upcoming_count ?? 0;
  const mastered = progress.mastered_count ?? 0;
  if (!queue.length && !upcoming && !mastered) return null;
  return (
    <div className="review-callout">
      <p>
        {queue.length
          ? `${queue.length} câu đến hạn ôn lại hôm nay.`
          : "Không có câu nào đến hạn ôn hôm nay."}
      </p>
      {(upcoming > 0 || mastered > 0) && (
        <p className="muted text-xs">
          {[
            upcoming > 0 && progress.next_review_at
              ? `${upcoming} câu sẽ ôn lại vào các ngày tới (lần tới ${dueLabel(progress.next_review_at)}).`
              : "",
            mastered > 0 ? `${mastered} câu bạn đã nhớ chắc.` : "",
          ]
            .filter(Boolean)
            .join(" ")}
        </p>
      )}
      {queue.length > 0 && (
        <Button
          onClick={() =>
            onStart({
              title: "Ôn lại câu đã sai",
              items: queue.map((entry) => entry.item),
              reviewSets: queue.map((entry) => entry.study_set_id),
            })
          }
        >
          <RotateCcw size={15} aria-hidden="true" /> Ôn lại ngay
        </Button>
      )}
    </div>
  );
}

function SetRow({
  set,
  onStart,
}: {
  set: StudySet;
  onStart: (round: Round) => void;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const overdue = set.due_at ? new Date(set.due_at) < new Date() : false;
  async function start() {
    setPending(true);
    setError("");
    try {
      onStart(roundOf(await studySetApi.get(set.id)));
    } catch (failure) {
      setError(
        failure instanceof Error ? failure.message : "Không mở được bộ ôn tập.",
      );
    } finally {
      setPending(false);
    }
  }
  return (
    <li>
      <div className="set-main">
        <span className="set-state">
          <VerifyIcon size={14} /> {set.subject_code}
        </span>
        <strong>{set.title}</strong>
        <span className="muted text-xs">
          {`${set.item_count} câu`}
          {set.created_by_name ? ` · ${set.created_by_name}` : ""}
          {` · ${formatDate(set.updated_at)}`}
        </span>
        {(set.class_group_name || set.time_limit_minutes || set.due_at) && (
          <span className="set-tags">
            {set.class_group_name && (
              <span className="set-tag">{set.class_group_name}</span>
            )}
            {set.time_limit_minutes && (
              <span className="set-tag">
                <Timer size={12} aria-hidden="true" />
                {`${set.time_limit_minutes} phút`}
              </span>
            )}
            {set.due_at && (
              <span className="set-tag" data-overdue={overdue || undefined}>
                {overdue
                  ? `Quá hạn ${dueLabel(set.due_at)}`
                  : `Hạn ${dueLabel(set.due_at)}`}
              </span>
            )}
          </span>
        )}
        {set.description && <span className="text-sm">{set.description}</span>}
        {error && <ErrorNotice message={error} />}
      </div>
      <div className="set-actions">
        <Button onClick={() => void start()} disabled={pending}>
          {pending
            ? "Đang mở…"
            : set.time_limit_minutes
              ? "Làm bài"
              : "Luyện tập"}
        </Button>
      </div>
    </li>
  );
}

function Player({ round, onClose }: { round: Round; onClose: () => void }) {
  const { items } = round;
  const exam = Boolean(round.timeLimitMinutes);
  const limit = (round.timeLimitMinutes ?? 0) * 60;
  const [mode, setMode] = useState<"quiz" | "flashcards">("quiz");
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [submitted, setSubmitted] = useState(false);
  const [card, setCard] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [saved, setSaved] = useState<"idle" | "saving" | "saved" | "failed">(
    "idle",
  );
  const [startedAt, setStartedAt] = useState(() => Date.now());
  const [now, setNow] = useState(() => Date.now());

  const answered = Object.keys(answers).length;
  const correct = items.filter(
    (item) => answers[item.id] === item.correct_index,
  ).length;
  const finished =
    items.length > 0 && (exam ? submitted : answered === items.length);
  const running = exam && !submitted;
  const remaining = Math.max(0, limit - Math.floor((now - startedAt) / 1000));

  async function record(chosen: Record<string, number>) {
    if (!round.studySetId && !round.reviewSets) return;
    const entries: StudyAnswer[] = items.map((item, index) => ({
      study_set_id: round.reviewSets
        ? round.reviewSets[index]
        : (round.studySetId ?? null),
      item_id: item.id,
      question: item.question,
      chosen: chosen[item.id] ?? null,
      correct: chosen[item.id] === item.correct_index,
    }));
    setSaved("saving");
    try {
      await studySetApi.recordAttempt({
        ...(round.studySetId ? { study_set_id: round.studySetId } : {}),
        mode: round.reviewSets ? "review" : "quiz",
        title: round.title,
        correct_count: entries.filter((entry) => entry.correct).length,
        total_count: items.length,
        review_items: items.filter(
          (item) => chosen[item.id] !== item.correct_index,
        ),
        answers: entries,
        duration_seconds: Math.round((Date.now() - startedAt) / 1000),
      });
      setSaved("saved");
    } catch {
      setSaved("failed");
    }
  }

  function submit(timedOut: boolean) {
    setSubmitted(true);
    if (timedOut)
      pushToast({
        tone: "info",
        title: "Hết giờ làm bài",
        detail: "Bài đã được nộp; câu chưa trả lời được tính là sai.",
      });
    void record(answers);
  }

  // The exam clock ticks each second while the paper is open.
  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [running]);
  // Hand the paper in when the clock reaches zero.
  const timedOut = running && remaining === 0;
  const submitRef = useRef(submit);
  submitRef.current = submit;
  useEffect(() => {
    if (timedOut) submitRef.current(true);
  }, [timedOut]);

  function choose(item: StudyItem, option: number) {
    if (exam) {
      if (!submitted) setAnswers({ ...answers, [item.id]: option });
      return;
    }
    if (answers[item.id] !== undefined) return;
    const next = { ...answers, [item.id]: option };
    setAnswers(next);
    if (Object.keys(next).length === items.length) void record(next);
  }

  function restart() {
    setAnswers({});
    setSubmitted(false);
    setSaved("idle");
    setStartedAt(Date.now());
    setNow(Date.now());
  }

  const active = items[card];
  return (
    <section className="player" aria-labelledby="player-title">
      <div className="player-head">
        <Button variant="ghost" onClick={onClose}>
          <ChevronLeft size={15} aria-hidden="true" /> Góc ôn tập
        </Button>
        <h1 id="player-title">{round.title}</h1>
        <div className="segmented" aria-label="Cách luyện">
          <button
            type="button"
            aria-pressed={mode === "quiz"}
            className={mode === "quiz" ? "selected" : ""}
            onClick={() => setMode("quiz")}
          >
            Trắc nghiệm
          </button>
          <button
            type="button"
            aria-pressed={mode === "flashcards"}
            className={mode === "flashcards" ? "selected" : ""}
            disabled={running}
            title={running ? "Nộp bài trước khi xem thẻ nhớ" : undefined}
            onClick={() => setMode("flashcards")}
          >
            Thẻ nhớ
          </button>
        </div>
      </div>
      {mode === "quiz" ? (
        <>
          <div className="player-score" role="status">
            <Confetti fire={finished && correct / items.length >= 0.8} />
            {running ? (
              <strong
                className="exam-clock"
                data-low={remaining <= 60 || undefined}
              >
                <Timer size={16} aria-hidden="true" />
                {`Còn ${clock(remaining)}`}
              </strong>
            ) : (
              <strong>{`${correct}/${items.length} đúng`}</strong>
            )}
            <span className="muted text-xs">
              {`Đã làm ${answered}/${items.length}`}
              {saved === "saved" &&
                (round.reviewSets
                  ? " · đã cập nhật lịch ôn"
                  : " · đã lưu vào tiến độ")}
              {saved === "failed" && " · chưa lưu được kết quả"}
              {running && " · đáp án hiện sau khi nộp bài"}
            </span>
            {running ? (
              <Button onClick={() => submit(false)}>
                {answered < items.length
                  ? `Nộp bài (còn ${items.length - answered} câu chưa làm)`
                  : "Nộp bài"}
              </Button>
            ) : (
              answered > 0 && (
                <Button variant="ghost" onClick={restart}>
                  <RotateCcw size={14} aria-hidden="true" /> Làm lại
                </Button>
              )
            )}
          </div>
          <ol className="player-list">
            {items.map((item, index) => {
              const picked = answers[item.id];
              const done = picked !== undefined;
              // Practice shows each answer at once; an exam after submitting.
              const shown = exam ? submitted : done;
              return (
                <li key={item.id} className="player-item">
                  <p className="player-question">
                    <span>{`Câu ${index + 1}.`}</span> {item.question}
                  </p>
                  <div className="player-options">
                    {item.options.map((option, optionIndex) => (
                      <button
                        key={optionIndex}
                        type="button"
                        disabled={exam ? submitted : done}
                        aria-pressed={
                          running ? picked === optionIndex : undefined
                        }
                        data-state={
                          !shown
                            ? running && picked === optionIndex
                              ? "picked"
                              : undefined
                            : optionIndex === item.correct_index
                              ? "correct"
                              : optionIndex === picked
                                ? "wrong"
                                : undefined
                        }
                        onClick={() => choose(item, optionIndex)}
                      >
                        <span className="player-letter">
                          {LETTERS[optionIndex]}
                        </span>
                        {option}
                      </button>
                    ))}
                  </div>
                  {shown && (
                    <p
                      className="player-explain"
                      data-good={picked === item.correct_index || undefined}
                    >
                      {picked === item.correct_index ? (
                        <CheckCircle2 size={15} aria-hidden="true" />
                      ) : (
                        <XCircle size={15} aria-hidden="true" />
                      )}
                      <span>
                        {!done && "Chưa trả lời. "}
                        {item.explanation ||
                          "Xem lại trang nguồn để hiểu rõ hơn."}{" "}
                        <em>
                          ({item.source.document_name},{" "}
                          {sourceLocation(
                            item.source.document_name,
                            item.source.page_number,
                          )}
                          )
                        </em>
                      </span>
                    </p>
                  )}
                </li>
              );
            })}
          </ol>
        </>
      ) : (
        active && (
          <div className="flash">
            <button
              type="button"
              className="flash-card"
              data-flipped={flipped || undefined}
              aria-label={flipped ? "Xem câu hỏi" : "Lật thẻ để xem đáp án"}
              onClick={() => setFlipped((value) => !value)}
            >
              {flipped ? (
                <>
                  <span className="flash-kind">Đáp án</span>
                  <strong>{active.options[active.correct_index]}</strong>
                  <span className="text-sm">{active.explanation}</span>
                  <span className="muted text-xs">
                    {active.source.document_name} ·{" "}
                    {sourceLocation(
                      active.source.document_name,
                      active.source.page_number,
                    )}
                  </span>
                </>
              ) : (
                <>
                  <span className="flash-kind">
                    {`Thẻ ${card + 1}/${items.length}`}
                  </span>
                  <strong>{active.question}</strong>
                  <span className="muted text-xs">Bấm để lật thẻ</span>
                </>
              )}
            </button>
            <div className="flash-nav">
              <Button
                variant="outline"
                disabled={card === 0}
                onClick={() => {
                  setCard(card - 1);
                  setFlipped(false);
                }}
              >
                <ChevronLeft size={15} aria-hidden="true" /> Trước
              </Button>
              <Button
                variant="outline"
                disabled={card === items.length - 1}
                onClick={() => {
                  setCard(card + 1);
                  setFlipped(false);
                }}
              >
                Sau <ChevronRight size={15} aria-hidden="true" />
              </Button>
            </div>
          </div>
        )
      )}
    </section>
  );
}
