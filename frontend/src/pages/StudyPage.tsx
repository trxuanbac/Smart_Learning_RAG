import {
  Fragment,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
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
  type StudyAttempt,
  type StudyItem,
  type StudyProgress,
  type StudySet,
} from "../api/learningApi";
import { useAsync } from "../hooks/useAsync";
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
import { isDone } from "../utils/studentTasks";
import { toneOf } from "../utils/coverTone";
import { lean, settle } from "../utils/pointerLean";
import "../components/learning/learning.css";
import "../components/learning/lecturer-home.css";
import "./covers.css";
import "./subjects.css";
import "./study-decks.css";
import "../components/learning/dashboard-3d.css";

const LETTERS = ["A", "B", "C", "D"] as const;

/** Start a newly opened view at its top instead of mid-way down. */
function toTop() {
  if (navigator.userAgent.includes("jsdom")) return;
  window.scrollTo({ top: 0, behavior: "instant" });
}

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
  // ?review=1 (from the home page) opens the questions due today directly.
  const reviewing = params.get("review") === "1";
  const dueQueue = data.data?.[1].review_queue ?? [];
  const reviewRound: Round | null =
    reviewing && dueQueue.length
      ? {
          title: "Ôn lại câu đã sai",
          items: dueQueue.map((entry) => entry.item),
          reviewSets: dueQueue.map((entry) => entry.study_set_id),
        }
      : null;
  const activeRound: Round | null =
    round ??
    (opening.data?.items ? roundOf(opening.data) : null) ??
    reviewRound;

  // Opening or leaving a round swaps the whole view: start it at the top.
  const inRound = Boolean(activeRound);
  const firstView = useRef(true);
  useEffect(() => {
    if (firstView.current) {
      firstView.current = false;
      return;
    }
    toTop();
  }, [inRound]);

  function close() {
    setRound(null);
    if (requested || reviewing) setParams({});
    data.reload();
  }

  if (activeRound)
    return (
      <div className="study-page">
        <Player round={activeRound} onClose={close} />
      </div>
    );

  // A link straight to a set waits for it instead of flashing the list.
  if (requested && opening.loading && !opening.data)
    return (
      <div className="study-page">
        <section className="player">
          <SkeletonRows rows={5} label="Đang mở bộ ôn tập…" />
        </section>
      </div>
    );

  const [sets, progress] = data.data ?? [];
  return (
    <div className="study-page">
      <header className="subject-hero study-hero">
        <div className="subject-hero-text">
          <p className="eyebrow">ÔN TẬP</p>
          <h1>
            <span className="subject-hl">Góc ôn tập</span>
          </h1>
          <p className="subject-hero-lead">
            Luyện bộ câu hỏi giảng viên chia sẻ; mỗi đáp án kèm trang nguồn để
            đối chiếu. Câu làm sai được hẹn ôn lại ngay, rồi sau 1, 3 và 7 ngày
            cho tới khi bạn nhớ chắc.
          </p>
        </div>
        {/* Dashes hold the figures' place while loading: nothing jumps. */}
        <dl className="subject-tally" aria-label="Tiến độ của bạn">
          <div>
            <dt>Lượt luyện</dt>
            <dd>{progress?.attempt_count ?? "–"}</dd>
          </div>
          <div>
            <dt>Điểm trung bình</dt>
            <dd>
              {progress?.average_percent == null
                ? "–"
                : `${progress.average_percent}%`}
            </dd>
          </div>
          <div>
            <dt>Cao nhất</dt>
            <dd>
              {progress?.best_percent == null
                ? "–"
                : `${progress.best_percent}%`}
            </dd>
          </div>
          <div data-hot={(progress?.mastered_count ?? 0) > 0 || undefined}>
            <dt>Câu đã nhớ chắc</dt>
            <dd>{progress ? (progress.mastered_count ?? 0) : "–"}</dd>
          </div>
        </dl>
      </header>
      {opening.error && <ErrorNotice message={opening.error} />}
      {data.error ? (
        <ErrorNotice message={data.error} retry={data.reload} />
      ) : !sets || !progress ? (
        // Shaped like the page, so nothing jumps when the data lands; a
        // reload after a round keeps the old figures on screen meanwhile.
        <section className="class-card">
          <SkeletonRows rows={4} label="Đang tải góc ôn tập…" />
        </section>
      ) : (
        <>
          <ReviewCallout progress={progress} onStart={setRound} />
          <div className="study-grid">
            <SetsPanel sets={sets} onStart={setRound} />
            <aside className="study-side">
              <section className="class-card" aria-labelledby="progress-title">
                <h2 id="progress-title" className="class-card-title">
                  Tiến độ của bạn
                </h2>
                {progress.recent.length > 0 ? (
                  <>
                    {/* A trend needs two rounds; one bar says nothing. */}
                    {progress.recent.length > 1 && (
                      <ScoreTrend attempts={progress.recent} />
                    )}
                    <ul className="attempt-list">
                      {progress.recent.map((attempt) => (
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
                            data-good={scoreOf(attempt) >= 80 || undefined}
                          >
                            {attempt.correct_count}/{attempt.total_count}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </>
                ) : (
                  <p className="muted text-sm">
                    Chưa có lượt luyện nào. Làm một bộ ôn tập hoặc tạo trắc
                    nghiệm trong hội thoại, kết quả sẽ được lưu ở đây.
                  </p>
                )}
              </section>
            </aside>
          </div>
        </>
      )}
    </div>
  );
}

function scoreOf(attempt: StudyAttempt) {
  return Math.round(
    (attempt.correct_count * 100) / Math.max(1, attempt.total_count),
  );
}

type SetFilter = "all" | "todo" | "done";

/** Shared sets with a to-do / done filter; sets to do come first. */
function SetsPanel({
  sets,
  onStart,
}: {
  sets: StudySet[];
  onStart: (round: Round) => void;
}) {
  const [filter, setFilter] = useState<SetFilter>("all");
  const done = sets.filter(isDone).length;
  const counts: Record<SetFilter, number> = {
    all: sets.length,
    todo: sets.length - done,
    done,
  };
  const shown = sets
    .filter((set) =>
      filter === "all" ? true : filter === "done" ? isDone(set) : !isDone(set),
    )
    .sort((a, b) => Number(isDone(a)) - Number(isDone(b)));
  return (
    <section className="class-card" aria-labelledby="sets-title">
      <div className="study-sets-head">
        <h2 id="sets-title" className="class-card-title">
          Bộ ôn tập từ giảng viên
        </h2>
        {sets.length > 0 && (
          <div className="segmented" role="group" aria-label="Lọc bộ ôn tập">
            {(
              [
                ["all", "Tất cả"],
                ["todo", "Chưa làm"],
                ["done", "Đã làm"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={filter === key}
                className={filter === key ? "selected" : ""}
                onClick={() => setFilter(key)}
              >
                {`${label} (${counts[key]})`}
              </button>
            ))}
          </div>
        )}
      </div>
      {sets.length === 0 ? (
        <EmptyState
          title="Chưa có bộ ôn tập"
          description="Khi giảng viên phát hành bộ ôn tập cho môn bạn học, bộ đó sẽ hiện ở đây."
        />
      ) : shown.length === 0 ? (
        <p className="muted text-sm">
          {filter === "todo"
            ? "Bạn đã làm hết các bộ được giao."
            : "Bạn chưa làm bộ nào."}
        </p>
      ) : (
        <ul className="dk-grid" key={filter}>
          {shown.map((set, index) => (
            <SetRow key={set.id} set={set} index={index} onStart={onStart} />
          ))}
        </ul>
      )}
    </section>
  );
}

/** Score of each recent round, oldest on the left; one series, one colour. */
function ScoreTrend({ attempts }: { attempts: StudyAttempt[] }) {
  const rounds = [...attempts].reverse();
  return (
    <figure className="day-chart score-trend">
      <figcaption>
        <span>Điểm các lượt gần đây</span>
        <span className="muted">{`${rounds.length} lượt · thang 100%`}</span>
      </figcaption>
      <ol
        className="day-bars"
        aria-label={`Điểm ${rounds.length} lượt gần nhất`}
      >
        {rounds.map((attempt) => {
          const score = scoreOf(attempt);
          return (
            <li
              key={attempt.id}
              tabIndex={0}
              aria-label={`${attempt.title}: ${score}%`}
            >
              <span
                className="day-bar"
                data-good={score >= 80 || undefined}
                data-empty={score === 0 || undefined}
                style={{ height: `${Math.max(score, 3)}%` }}
              />
              <span className="day-tip" aria-hidden="true">
                {`${score}% · ${attempt.title}`}
              </span>
            </li>
          );
        })}
      </ol>
    </figure>
  );
}

/** How many cards a compartment shows standing up: enough to read a
 * pile's size at a glance without a hundred cards in the box. */
function pile(count: number) {
  return Math.min(5, count);
}

/**
 * Missed questions as a card box with three compartments: due today,
 * waiting for a later day, mastered. The piles stand in the box in 3D; the
 * front of each compartment carries its count, so nothing is colour alone.
 */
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
  const slots = [
    { key: "due", label: "Đến hạn hôm nay", count: queue.length },
    { key: "later", label: "Hẹn ngày tới", count: upcoming },
    { key: "known", label: "Đã nhớ chắc", count: mastered },
  ];
  return (
    <section className="rv" aria-labelledby="rv-title">
      <div className="rv-text">
        <h2 id="rv-title" className="rv-title">
          Hộp thẻ hẹn ôn
        </h2>
        <p className="rv-lead">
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
      <div className="rv-scene" aria-hidden="true">
        <div className="rv-box">
          {slots.map((slot) => (
            <div
              key={slot.key}
              className="rv-slot"
              data-slot={slot.key}
              data-empty={slot.count === 0 || undefined}
            >
              <span className="rv-cards">
                {Array.from({ length: pile(slot.count) }, (_, index) => (
                  <span
                    key={index}
                    className="rv-card"
                    style={{ "--k": index } as CSSProperties}
                  />
                ))}
              </span>
              <span className="rv-front">
                <strong>{slot.count}</strong>
                <span>{slot.label}</span>
              </span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/**
 * A study set as a deck of index cards: the top card carries the set, the
 * cards under it show how thick the set is. The deck leans after the mouse
 * and fans out on hover; its colour is the subject's.
 */
function SetRow({
  set,
  index,
  onStart,
}: {
  set: StudySet;
  index: number;
  onStart: (round: Round) => void;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const overdue = set.due_at ? new Date(set.due_at) < new Date() : false;
  const done = isDone(set);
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
    <li className="dk-item" style={{ "--i": index } as CSSProperties}>
      <div className="dk-stage" onPointerMove={lean} onPointerLeave={settle}>
        <div
          className="dk-deck"
          data-tone={toneOf(set.subject_id)}
          data-done={done || undefined}
          data-overdue={(overdue && !done) || undefined}
          data-thick={Math.min(3, Math.max(1, Math.ceil(set.item_count / 5)))}
        >
          <span className="dk-sheet" aria-hidden="true" />
          <span className="dk-sheet" aria-hidden="true" />
          <span className="dk-sheet" aria-hidden="true" />
          <article className="dk-card">
            <header className="dk-band">
              <span className="set-state">
                <VerifyIcon size={14} /> {set.subject_code}
              </span>
              <span className="dk-count">{`${set.item_count} câu`}</span>
            </header>
            <div className="dk-body">
              {done && (
                <span
                  className="set-best dk-stamp"
                  data-good={(set.my_best_percent ?? 0) >= 80 || undefined}
                >
                  {`Cao nhất ${set.my_best_percent ?? 0}%`}
                </span>
              )}
              <strong className="dk-title">{set.title}</strong>
              <span className="muted text-xs">
                {set.created_by_name ? `${set.created_by_name} · ` : ""}
                {formatDate(set.updated_at)}
              </span>
              {(set.class_group_name ||
                set.time_limit_minutes ||
                set.due_at) && (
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
                    <span
                      className="set-tag"
                      data-overdue={overdue || undefined}
                    >
                      {overdue
                        ? `Quá hạn ${dueLabel(set.due_at)}`
                        : `Hạn ${dueLabel(set.due_at)}`}
                    </span>
                  )}
                </span>
              )}
              {set.description && (
                <span className="dk-desc text-sm">{set.description}</span>
              )}
              {error && <ErrorNotice message={error} />}
            </div>
            <div className="dk-actions">
              {/* The label stays while opening, so the button keeps its width. */}
              <Button
                variant={done ? "outline" : "primary"}
                onClick={() => void start()}
                disabled={pending}
                aria-busy={pending || undefined}
                data-pending={pending || undefined}
              >
                {done
                  ? "Làm lại"
                  : set.time_limit_minutes
                    ? "Làm bài"
                    : "Luyện tập"}
              </Button>
            </div>
          </article>
        </div>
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
            <span
              className="player-progress"
              aria-hidden="true"
              style={{
                width: `${(answered / Math.max(1, items.length)) * 100}%`,
              }}
            />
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
                    <div className="player-reveal">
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
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        </>
      ) : (
        <Flashcards
          items={items}
          card={card}
          flipped={flipped}
          onCard={setCard}
          onFlip={setFlipped}
        />
      )}
    </section>
  );
}

/**
 * Flashcards, one at a time. Both faces sit in one grid cell and the card
 * turns over in 3D; an invisible copy of every face in the deck sizes the
 * stage, so turning or moving to another card never moves what is below.
 */
function Flashcards({
  items,
  card,
  flipped,
  onCard,
  onFlip,
}: {
  items: StudyItem[];
  card: number;
  flipped: boolean;
  onCard: (index: number) => void;
  onFlip: (flipped: boolean) => void;
}) {
  const [direction, setDirection] = useState<"next" | "prev">("next");
  // A new card shows its question at once: turning the old one back would
  // flash the next answer on its reverse side.
  const [instant, setInstant] = useState(false);
  const active = items[card];
  const last = items.length - 1;
  if (!active) return null;

  function go(index: number) {
    if (index < 0 || index > last || index === card) return;
    setDirection(index > card ? "next" : "prev");
    setInstant(true);
    onFlip(false);
    onCard(index);
  }

  function turn() {
    setInstant(false);
    onFlip(!flipped);
  }

  function keys(event: React.KeyboardEvent) {
    if (event.key === "ArrowRight") {
      event.preventDefault();
      go(card + 1);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      go(card - 1);
    }
  }

  return (
    <div className="flash" onKeyDown={keys}>
      <div className="flash-meta">
        <span className="flash-count">{`Thẻ ${card + 1}/${items.length}`}</span>
        <span className="flash-bar" aria-hidden="true">
          <span style={{ width: `${((card + 1) / items.length) * 100}%` }} />
        </span>
      </div>
      <div className="flash-stage" data-rest={Math.min(2, last - card)}>
        <div className="flash-sizer" aria-hidden="true">
          {items.map((item) => (
            <Fragment key={item.id}>
              <span className="flash-side">
                <FlashFront item={item} />
              </span>
              <span className="flash-side">
                <FlashBack item={item} />
              </span>
            </Fragment>
          ))}
        </div>
        <button
          type="button"
          className="flash-card"
          data-flipped={flipped || undefined}
          data-instant={instant || undefined}
          aria-label={flipped ? "Xem câu hỏi" : "Lật thẻ để xem đáp án"}
          onClick={turn}
        >
          <span
            className="flash-side flash-front"
            key={`front-${card}`}
            data-dir={direction}
            aria-hidden={flipped || undefined}
          >
            <FlashFront item={active} />
          </span>
          <span
            className="flash-side flash-back"
            key={`back-${card}`}
            aria-hidden={!flipped || undefined}
          >
            <FlashBack item={active} />
          </span>
        </button>
      </div>
      <p className="sr-only" aria-live="polite">
        {flipped
          ? `Đáp án: ${active.options[active.correct_index]}`
          : `Thẻ ${card + 1}/${items.length}: ${active.question}`}
      </p>
      <div className="flash-nav">
        <Button
          variant="outline"
          disabled={card === 0}
          onClick={() => go(card - 1)}
        >
          <ChevronLeft size={15} aria-hidden="true" /> Trước
        </Button>
        <Button variant="ghost" onClick={turn}>
          <RotateCcw size={14} aria-hidden="true" /> Lật thẻ
        </Button>
        <Button
          variant="outline"
          disabled={card === last}
          onClick={() => go(card + 1)}
        >
          Sau <ChevronRight size={15} aria-hidden="true" />
        </Button>
      </div>
      <p className="flash-hint">Phím ← → để chuyển thẻ, Space để lật.</p>
    </div>
  );
}

function FlashFront({ item }: { item: StudyItem }) {
  return (
    <>
      <span className="flash-kind">Câu hỏi ôn tập</span>
      <strong className="flash-text">{item.question}</strong>
      <span className="flash-tip">Bấm để lật thẻ</span>
    </>
  );
}

function FlashBack({ item }: { item: StudyItem }) {
  return (
    <>
      <span className="flash-kind" data-answer>
        Đáp án
      </span>
      <strong className="flash-text">
        <span className="flash-letter">{LETTERS[item.correct_index]}</span>
        {item.options[item.correct_index]}
      </strong>
      {item.explanation && (
        <span className="flash-explain">{item.explanation}</span>
      )}
      <span className="flash-tip">
        {`${item.source.document_name} · ${sourceLocation(
          item.source.document_name,
          item.source.page_number,
        )}`}
      </span>
    </>
  );
}
