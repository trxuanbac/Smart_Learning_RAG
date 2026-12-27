import { Fragment, type CSSProperties, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Check } from "lucide-react";
import {
  notebookApi,
  studySetApi,
  type SavedCitation,
  type StudyAttempt,
  type StudySet,
} from "../../api/learningApi";
import { conversationApi } from "../../api/conversationApi";
import { subjectApi } from "../../api/subjectApi";
import { useAsync } from "../../hooks/useAsync";
import { buttonClass } from "../ui/Button";
import { CountUp } from "../ui/CountUp";
import { ErrorNotice, SkeletonRows } from "../ui/Feedback";
import { ChatAskIcon } from "../icons/TopicIcons";
import { formatDate } from "../../utils/format";
import { dueLabel } from "../../utils/studyTiming";
import { sourceLocation } from "../../utils/documentFormat";
import { weekAhead } from "../../utils/lecturerTasks";
import { isDone, pendingSets, studentTasks } from "../../utils/studentTasks";
import "../../pages/subjects.css";
import "./student-home.css";

const TASK_LIMIT = 6;
const SET_LIMIT = 6;
const SUBJECT_LIMIT = 8;

function scoreOf(attempt: StudyAttempt) {
  return Math.round(
    (attempt.correct_count * 100) / Math.max(1, attempt.total_count),
  );
}

/** Score band for a coloured tag: good from 80%, low under 50%. */
function level(score: number) {
  return score >= 80 ? "good" : score < 50 ? "low" : "mid";
}

function sameDay(iso: string, now: number) {
  return new Date(iso).toDateString() === new Date(now).toDateString();
}

/**
 * Student home as a page of a notebook: section names sit in the margin,
 * today's work is a checklist with a highlighter on what is due, the numbers
 * are one written line, and everything else is ruled lines, not cards.
 */
export function StudentHome({ base, name }: { base: string; name: string }) {
  const study = useAsync(() =>
    Promise.all([studySetApi.list(), studySetApi.progress()]),
  );
  const subjects = useAsync(() => subjectApi.list());
  const chats = useAsync(() => conversationApi.listPage({ limit: 4 }));
  const notes = useAsync(() => notebookApi.page({ limit: 2 }));
  const now = Date.now();

  const [allSets, progress] = study.data ?? [];
  const sets = (allSets ?? []).filter((set) => set.published);
  const tasks =
    allSets && progress ? studentTasks(base, sets, progress, now) : [];
  const pending = pendingSets(sets);
  // Rounds of a shared set finished today: ticked off under today's list.
  const doneToday = (progress?.recent ?? []).filter(
    (attempt) =>
      attempt.mode === "quiz" &&
      attempt.study_set_id &&
      sameDay(attempt.created_at, now),
  );
  const date = new Date(now);
  const doneSets = sets.length - pending.length;

  return (
    <div className="dashboard-page sv-page">
      <div className="sv-layout">
        <div className="sv-main">
          <header className="sv-row sv-head" style={order(0)}>
            <p className="sv-margin sv-date" aria-hidden="true">
              <strong>{`${date.getDate()}.${date.getMonth() + 1}`}</strong>
              <span>
                {new Intl.DateTimeFormat("vi-VN", { weekday: "long" }).format(
                  date,
                )}
              </span>
            </p>
            <div className="sv-body">
              <p className="sv-hello">{`Chào ${name},`}</p>
              <h1>
                <span className="subject-hl">
                  {!progress ? (
                    "Đang mở trang vở hôm nay…"
                  ) : tasks.length ? (
                    <>
                      {"hôm nay có "}
                      <span className="sv-count-inline">{`${tasks.length} việc`}</span>
                      {" cần làm."}
                    </>
                  ) : (
                    "hôm nay không còn việc nào."
                  )}
                </span>
              </h1>
              <p className="sv-actions">
                <Link className={buttonClass()} to={`${base}/ask`}>
                  <ChatAskIcon size={17} />
                  Hỏi giáo trình
                </Link>
                <Link className="sv-link" to={`${base}/study`}>
                  Góc ôn tập <ArrowRight size={14} aria-hidden="true" />
                </Link>
              </p>
            </div>
          </header>

          {study.error && (
            <div className="sv-row">
              <span className="sv-margin" />
              <div className="sv-body">
                <ErrorNotice message={study.error} retry={study.reload} />
              </div>
            </div>
          )}

          <Section id="sv-today" label="Hôm nay" index={1}>
            {!progress ? (
              <SkeletonRows rows={3} />
            ) : tasks.length === 0 && doneToday.length === 0 ? (
              <p className="sv-quiet">
                Bạn đã làm hết bộ được giao và không có câu đến hạn ôn.
              </p>
            ) : (
              <ul className="sv-checklist">
                {tasks.slice(0, TASK_LIMIT).map((task) => (
                  <li key={task.key} data-tone={task.tone}>
                    <span className="sv-box" aria-hidden="true" />
                    <span className="sv-task">
                      <span className="sv-task-title">{task.title}</span>
                      <span className="sv-task-meta">
                        <Joined parts={task.detail} />
                      </span>
                    </span>
                    <Link className="sv-do" to={task.to}>
                      {task.action}
                      <ArrowRight size={14} aria-hidden="true" />
                    </Link>
                  </li>
                ))}
                {doneToday.map((attempt) => (
                  <li key={attempt.id} data-done>
                    <span className="sv-box" aria-hidden="true">
                      <Check size={13} strokeWidth={3} />
                    </span>
                    <span className="sv-task">
                      <span className="sv-task-title">{attempt.title}</span>
                      <span className="sv-task-meta">Đã làm hôm nay</span>
                    </span>
                    <span
                      className="sv-pill"
                      data-level={level(scoreOf(attempt))}
                    >
                      {`${scoreOf(attempt)}%`}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section id="sv-progress" label="Tiến độ" index={2}>
            {allSets && sets.length > 0 && (
              <SetMeter done={doneSets} total={sets.length} />
            )}
            {!progress ? (
              <SkeletonRows rows={1} />
            ) : !progress.attempt_count ? (
              <p className="sv-quiet">
                Chưa có lượt luyện nào. Làm một bộ ôn tập, điểm và câu cần ôn
                lại sẽ hiện ở đây.
              </p>
            ) : (
              <>
                <dl className="sv-figures">
                  <Figure
                    value={<CountUp value={progress.attempt_count} />}
                    label="lượt luyện"
                  />
                  <Figure
                    value={
                      progress.average_percent === null ? (
                        "–"
                      ) : (
                        <CountUp
                          value={progress.average_percent}
                          format={(n) => `${n}%`}
                        />
                      )
                    }
                    label="điểm trung bình"
                  />
                  <Figure
                    value={<CountUp value={progress.mastered_count ?? 0} />}
                    label="câu đã nhớ chắc"
                  />
                  <Figure
                    value={<CountUp value={progress.upcoming_count ?? 0} />}
                    label="câu hẹn ôn sau"
                  />
                </dl>
                <ol className="sv-rounds" aria-label="Kết quả gần đây">
                  {(progress.recent ?? []).slice(0, 3).map((attempt) => (
                    <li key={attempt.id}>
                      <span className="sv-line-title">{attempt.title}</span>
                      <span className="sv-dots" aria-hidden="true" />
                      <span className="sv-meta">
                        {formatDate(attempt.created_at)}
                      </span>
                      <span
                        className="sv-score"
                        data-good={scoreOf(attempt) >= 80 || undefined}
                      >
                        {`${scoreOf(attempt)}%`}
                      </span>
                    </li>
                  ))}
                </ol>
              </>
            )}
          </Section>

          <Section id="sv-sets" label="Bộ ôn tập được giao" index={3}>
            {!allSets ? (
              <SkeletonRows rows={2} />
            ) : sets.length === 0 ? (
              <p className="sv-quiet">
                Chưa có bộ ôn tập. Khi giảng viên giao bộ câu hỏi cho môn của
                bạn, bộ đó sẽ hiện ở đây.{" "}
                <Link className="sv-link" to={`${base}/ask`}>
                  Đặt câu hỏi
                </Link>
              </p>
            ) : (
              <ul className="sv-lines sv-sets">
                {[...sets]
                  .sort((a, b) => Number(isDone(a)) - Number(isDone(b)))
                  .slice(0, SET_LIMIT)
                  .map((set) => (
                    <li key={set.id}>
                      <span className="sv-code">{set.subject_code}</span>
                      <span className="sv-line-text">
                        <span className="sv-line-title">{set.title}</span>
                        <span className="sv-task-meta">
                          <Joined
                            parts={[
                              `${set.item_count} câu`,
                              set.time_limit_minutes
                                ? `${set.time_limit_minutes} phút`
                                : "",
                              set.due_at ? `Hạn ${dueLabel(set.due_at)}` : "",
                              set.created_by_name ?? "",
                            ]}
                          />
                        </span>
                      </span>
                      <span
                        className="sv-state"
                        data-good={
                          (set.my_best_percent ?? 0) >= 80 || undefined
                        }
                      >
                        {isDone(set)
                          ? `Cao nhất ${set.my_best_percent ?? 0}%`
                          : "Chưa làm"}
                      </span>
                      <Link
                        className="sv-link"
                        to={`${base}/study?set=${set.id}`}
                        aria-label={`${isDone(set) ? "Làm lại" : "Làm bài"} ${set.title}`}
                      >
                        {isDone(set) ? "Làm lại" : "Làm bài"}
                      </Link>
                    </li>
                  ))}
              </ul>
            )}
          </Section>

          <Section
            id="sv-chats"
            label="Học tiếp"
            index={4}
            more={
              <Link className="sv-link" to={`${base}/conversations`}>
                Lịch sử
              </Link>
            }
          >
            {chats.error ? (
              <ErrorNotice message={chats.error} retry={chats.reload} />
            ) : !chats.data ? (
              <SkeletonRows rows={2} />
            ) : chats.data.items.length === 0 ? (
              <p className="sv-quiet">
                Chọn môn học hoặc tài liệu rồi đặt câu hỏi; câu trả lời kèm
                trang nguồn để bạn đối chiếu.
              </p>
            ) : (
              <ul className="sv-rounds sv-chats">
                {chats.data.items.map((chat) => (
                  <li key={chat.id}>
                    <Link to={`${base}/conversations/${chat.id}`}>
                      <span className="sv-line-title">{chat.title}</span>
                      <span className="sv-dots" aria-hidden="true" />
                      <span className="sv-meta">
                        {formatDate(chat.updated_at)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section
            id="sv-subjects"
            label="Môn học"
            index={5}
            more={
              <Link className="sv-link" to={`${base}/subjects`}>
                Tất cả
              </Link>
            }
          >
            {subjects.error ? (
              <ErrorNotice message={subjects.error} retry={subjects.reload} />
            ) : !subjects.data ? (
              <SkeletonRows rows={1} />
            ) : subjects.data.length === 0 ? (
              <p className="sv-quiet">
                Chưa có môn học nào.{" "}
                <Link className="sv-link" to={`${base}/subjects`}>
                  Khám phá môn học
                </Link>
              </p>
            ) : (
              <ul className="sv-subjects">
                {subjects.data.slice(0, SUBJECT_LIMIT).map((subject) => {
                  const open = pending.filter(
                    (set) => set.subject_id === subject.id,
                  ).length;
                  return (
                    <li key={subject.id}>
                      <Link to={`${base}/documents?subject_id=${subject.id}`}>
                        <span className="sv-code">{subject.code}</span>
                        <span>{subject.name}</span>
                        {open > 0 && (
                          <span className="sv-count">{`${open} bộ chưa làm`}</span>
                        )}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </Section>
        </div>

        <aside className="sv-side" aria-label="Lịch và ghi chú">
          <section
            className="sv-sheet"
            aria-labelledby="sv-week"
            style={order(2)}
          >
            <h2 id="sv-week" className="sv-label">
              7 ngày tới
            </h2>
            <Week sets={allSets ? sets : null} base={base} now={now} />
          </section>
          <NotesSheet base={base} notes={notes.data?.items ?? null} />
        </aside>
      </div>
    </div>
  );
}

/** Stagger index for the entry animation. */
function order(index: number) {
  return { "--i": index } as CSSProperties;
}

/** Assigned sets as a row of boxes, the finished ones filled in. */
function SetMeter({ done, total }: { done: number; total: number }) {
  const boxes = Math.min(total, 20);
  const filled = Math.round((done / total) * boxes);
  return (
    <div className="sv-meter-wrap">
      <p className="sv-meter-label">{`Đã làm ${done}/${total} bộ được giao`}</p>
      <span className="sv-meter" aria-hidden="true">
        {Array.from({ length: boxes }, (_, index) => (
          <span
            key={index}
            data-done={index < filled || undefined}
            style={{ "--m": index } as CSSProperties}
          />
        ))}
      </span>
    </div>
  );
}

/** One ruled section: its name in the margin, its content on the page. */
function Section({
  id,
  label,
  index,
  more,
  children,
}: {
  id: string;
  label: string;
  index: number;
  more?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="sv-row" aria-labelledby={id} style={order(index)}>
      <div className="sv-margin">
        <h2 id={id} className="sv-label">
          {label}
        </h2>
        {more}
      </div>
      <div className="sv-body">{children}</div>
    </section>
  );
}

function Figure({ value, label }: { value: ReactNode; label: string }) {
  return (
    <div>
      <dd>{value}</dd>
      <dt>{label}</dt>
    </div>
  );
}

/** The week as a line of days; a day with a deadline is marked. */
function Week({
  sets,
  base,
  now,
}: {
  sets: StudySet[] | null;
  base: string;
  now: number;
}) {
  const week = weekAhead(sets ?? [], now);
  const due = week.flatMap((day) => day.sets);
  const weekday = new Intl.DateTimeFormat("vi-VN", { weekday: "short" });
  return (
    <>
      <ol className="sv-week" aria-label="Hạn nộp trong 7 ngày tới">
        {week.map((day, index) => (
          <li
            key={day.key}
            data-today={index === 0 || undefined}
            data-due={day.sets.length > 0 || undefined}
            aria-label={`${weekday.format(day.date)} ${day.date.getDate()}/${day.date.getMonth() + 1}: ${day.sets.length} hạn nộp`}
          >
            <span>{index === 0 ? "Nay" : weekday.format(day.date)}</span>
            <strong>{day.date.getDate()}</strong>
          </li>
        ))}
      </ol>
      {!sets ? (
        <SkeletonRows rows={1} />
      ) : due.length === 0 ? (
        <p className="sv-quiet">
          Không có bộ ôn tập nào đến hạn trong tuần này.
        </p>
      ) : (
        <ul className="sv-lines">
          {due.map((set) => (
            <li key={set.id}>
              <span className="sv-code">{dueLabel(set.due_at!)}</span>
              <span className="sv-line-title">{set.title}</span>
              <Link className="sv-link" to={`${base}/study?set=${set.id}`}>
                {isDone(set) ? "Làm lại" : "Làm bài"}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/** The newest saved citations as a pinned note, so a page can be reopened. */
function NotesSheet({
  base,
  notes,
}: {
  base: string;
  notes: SavedCitation[] | null;
}) {
  return (
    <section
      className="sv-sheet sv-sheet-note"
      aria-labelledby="sv-notes"
      style={order(3)}
    >
      <div className="sv-sheet-head">
        <h2 id="sv-notes" className="sv-label">
          Sổ tay trích dẫn
        </h2>
        <Link className="sv-link" to={`${base}/notebook`}>
          Mở sổ tay
        </Link>
      </div>
      {!notes ? (
        <SkeletonRows rows={2} />
      ) : notes.length === 0 ? (
        <p className="sv-quiet">
          Chưa lưu trích dẫn nào. Khi đọc câu trả lời, bấm lưu ở một nguồn để
          giữ lại đoạn cần nhớ.
        </p>
      ) : (
        <ul className="sv-quotes">
          {notes.map((note) => (
            <li key={note.id}>
              <blockquote>{note.excerpt}</blockquote>
              <span className="sv-task-meta">
                {`${note.document_name} · ${sourceLocation(note.document_name, note.page_number)}`}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Parts joined by " · " as separate text nodes, so each one translates. */
function Joined({ parts }: { parts: string[] }) {
  return parts.filter(Boolean).map((part, index) => (
    <Fragment key={index}>
      {index > 0 && " · "}
      {part}
    </Fragment>
  ));
}
