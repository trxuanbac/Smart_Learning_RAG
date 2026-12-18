import { Link } from "react-router-dom";
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Clock3,
  FilePenLine,
  FileWarning,
  Loader2,
  PenLine,
  Sparkles,
  Upload,
  Users,
} from "lucide-react";
import {
  percent,
  studySetApi,
  teachingApi,
  type StudySet,
} from "../../api/learningApi";
import { conversationApi } from "../../api/conversationApi";
import { useAsync } from "../../hooks/useAsync";
import { buttonClass } from "../ui/Button";
import { ErrorNotice, SkeletonRows } from "../ui/Feedback";
import { ChatAskIcon, CitationIcon, VerifyIcon } from "../icons/TopicIcons";
import { formatDate } from "../../utils/format";
import { dueLabel } from "../../utils/studyTiming";
import {
  attentionTasks,
  mergeInsights,
  weekAhead,
  type ClassActivity,
} from "../../utils/lecturerTasks";
import { sourceLocation } from "../../utils/documentFormat";
import { DailyChart } from "./DailyChart";
import "./learning.css";
import "./lecturer-home.css";

const ATTENTION_LIMIT = 6;
/** Days of class activity on the home chart. */
const ACTIVITY_DAYS = 14;
const SET_LIMIT = 6;

/** Order sets the way a lecturer works them: open deadlines first. */
function setOrder(now: number) {
  const due = (set: StudySet) =>
    set.published && set.due_at && new Date(set.due_at).getTime() >= now
      ? new Date(set.due_at).getTime()
      : Infinity;
  return (a: StudySet, b: StudySet) =>
    due(a) - due(b) ||
    new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime();
}

function setState(set: StudySet, now: number) {
  if (!set.published) return { label: "Nháp", tone: "draft" };
  if (set.due_at && new Date(set.due_at).getTime() < now)
    return { label: "Đã hết hạn", tone: "closed" };
  return { label: "Đang mở", tone: "open" };
}

const TASK_ICON = {
  bad: FileWarning,
  warn: Clock3,
  info: FilePenLine,
  wait: Loader2,
} as const;

/**
 * Lecturer home, ordered like a teacher's day: what needs attention, the
 * numbers that matter, the study sets in play, then subjects and own chats.
 */
export function LecturerHome({ base, name }: { base: string; name: string }) {
  const teaching = useAsync(() => teachingApi.subjects());
  const sets = useAsync(() => studySetApi.list());
  const chats = useAsync(() => conversationApi.listPage({ limit: 4 }));
  // Anonymous insights of every subject, summed: one request per subject.
  const activity = useAsync(
    () =>
      teaching.data
        ? Promise.all(
            teaching.data.map((row) =>
              teachingApi.insights(row.subject_id, ACTIVITY_DAYS),
            ),
          ).then(mergeInsights)
        : Promise.resolve(null),
    [teaching.data],
  );
  const now = Date.now();

  const subjects = teaching.data ?? [];
  const managed = (sets.data ?? []).filter((set) => set.can_manage);
  const published = managed.filter((set) => set.published);
  const ready = teaching.data && sets.data;
  const tasks = ready ? attentionTasks(base, subjects, managed, now) : [];
  const questions = subjects.reduce(
    (sum, row) => sum + row.question_count_7d,
    0,
  );
  const takers = published.reduce(
    (sum, set) => sum + (set.taker_count ?? 0),
    0,
  );
  const assigned = subjects.filter((row) => row.is_assigned).length;
  const drafts = managed.length - published.length;
  const openSets = published.filter(
    (set) => !set.due_at || new Date(set.due_at).getTime() >= now,
  ).length;

  return (
    <div className="dashboard-page lecturer-home">
      <header className="lh-hero">
        <div>
          <p className="lh-date">
            {new Intl.DateTimeFormat("vi-VN", {
              weekday: "long",
              day: "numeric",
              month: "numeric",
              year: "numeric",
            }).format(now)}
          </p>
          <h1>{`Xin chào, ${name}`}</h1>
          <p className="lh-lead">
            {!ready
              ? "Đang tổng hợp việc giảng dạy…"
              : tasks.length
                ? `Có ${tasks.length} việc cần chú ý trong các môn bạn phụ trách.`
                : "Các môn bạn phụ trách đều ổn, không có việc cần xử lý."}
          </p>
        </div>
        <div className="lh-hero-actions">
          <Link className={buttonClass("outline")} to={`${base}/documents`}>
            <Upload size={16} aria-hidden="true" />
            Tải tài liệu lên
          </Link>
          <Link className={buttonClass()} to={`${base}/study-sets/new`}>
            <VerifyIcon size={17} />
            Soạn bộ ôn tập
          </Link>
        </div>
      </header>

      {teaching.error || sets.error ? (
        <ErrorNotice
          message={(teaching.error || sets.error)!}
          retry={() => {
            teaching.reload();
            sets.reload();
          }}
        />
      ) : null}

      <dl className="lh-stats" aria-label="Số liệu giảng dạy">
        <Stat
          label="Môn phụ trách"
          value={teaching.data ? subjects.length : null}
          note={
            !teaching.data
              ? ""
              : assigned === subjects.length
                ? "đều được phân công"
                : assigned
                  ? `${assigned} được phân công`
                  : "qua tài liệu đã chia sẻ"
          }
        />
        <Stat
          label="Câu hỏi của học viên"
          value={teaching.data ? questions : null}
          note="7 ngày gần nhất"
        />
        <Stat
          label="Bộ ôn tập đang mở"
          value={sets.data ? openSets : null}
          note={
            !sets.data
              ? ""
              : drafts
                ? `${drafts} bản nháp chờ phát hành`
                : "không có bản nháp"
          }
        />
        <Stat
          label="Học viên đã làm bài"
          value={sets.data ? takers : null}
          note="cộng trên các bộ đã phát hành"
        />
      </dl>

      <div className="lh-grid">
        <div className="lh-main">
          <section className="class-card lh-panel" aria-labelledby="lh-todo">
            <div className="lh-panel-head">
              <h2 id="lh-todo">Cần chú ý</h2>
              {tasks.length > ATTENTION_LIMIT && (
                <span className="muted text-xs">
                  {`${ATTENTION_LIMIT}/${tasks.length} việc`}
                </span>
              )}
            </div>
            {!ready ? (
              <SkeletonRows rows={3} />
            ) : tasks.length === 0 ? (
              <p className="lh-clear">
                <CheckCircle2 size={18} aria-hidden="true" />
                Không có tài liệu lỗi, bản nháp hay bộ sắp đến hạn.
              </p>
            ) : (
              <ul className="lh-tasks">
                {tasks.slice(0, ATTENTION_LIMIT).map((task) => {
                  const Icon = TASK_ICON[task.tone];
                  return (
                    <li key={task.key} data-tone={task.tone}>
                      <span className="lh-task-icon" aria-hidden="true">
                        <Icon size={16} />
                      </span>
                      <span className="lh-task-text">
                        <strong>{task.title}</strong>
                        <span>{task.detail}</span>
                      </span>
                      <Link className="lh-task-action" to={task.to}>
                        {task.action}
                        <ArrowRight size={14} aria-hidden="true" />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <ActivityPanel
            data={activity.data ?? null}
            error={activity.error}
            retry={activity.reload}
            empty={teaching.data?.length === 0}
          />

          <section className="class-card lh-panel" aria-labelledby="lh-sets">
            <div className="lh-panel-head">
              <h2 id="lh-sets">Bộ ôn tập</h2>
              <Link className="dashboard-view-all" to={`${base}/classes`}>
                Quản lý theo lớp <ArrowRight size={14} aria-hidden="true" />
              </Link>
            </div>
            {!sets.data ? (
              <SkeletonRows rows={3} />
            ) : managed.length === 0 ? (
              <div className="lh-empty">
                <Sparkles size={20} aria-hidden="true" />
                <p>
                  <strong>Chưa có bộ ôn tập.</strong> Sinh câu hỏi có nguồn từ
                  tài liệu của môn, sửa từng câu rồi giao cho lớp.
                </p>
                <Link className={buttonClass()} to={`${base}/study-sets/new`}>
                  Soạn bộ đầu tiên
                </Link>
              </div>
            ) : (
              <ul className="lh-sets">
                {[...managed]
                  .sort(setOrder(now))
                  .slice(0, SET_LIMIT)
                  .map((set) => {
                    const state = setState(set, now);
                    return (
                      <li key={set.id}>
                        <div className="lh-set-main">
                          <span className="lh-set-title">
                            <span className="lh-state" data-tone={state.tone}>
                              {state.label}
                            </span>
                            <strong>{set.title}</strong>
                          </span>
                          <span className="muted text-xs">
                            {[
                              set.subject_code,
                              `${set.item_count} câu`,
                              set.class_group_name ?? "Cả môn",
                              set.time_limit_minutes
                                ? `${set.time_limit_minutes} phút`
                                : "",
                              set.due_at ? `Hạn ${dueLabel(set.due_at)}` : "",
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </span>
                        </div>
                        <span
                          className="lh-takers"
                          title="Số học viên đã làm bộ này"
                        >
                          <Users size={14} aria-hidden="true" />
                          {set.published
                            ? `${set.taker_count ?? 0} đã làm`
                            : "Chưa giao"}
                        </span>
                        <span className="lh-set-actions">
                          {set.published && (
                            <Link
                              className="icon-button"
                              to={`${base}/study-sets/${set.id}/results`}
                              aria-label={`Kết quả ${set.title}`}
                              title="Kết quả"
                            >
                              <BarChart3 size={15} />
                            </Link>
                          )}
                          <Link
                            className="icon-button"
                            to={`${base}/study-sets/${set.id}`}
                            aria-label={`Sửa ${set.title}`}
                            title="Sửa"
                          >
                            <PenLine size={15} />
                          </Link>
                        </span>
                      </li>
                    );
                  })}
              </ul>
            )}
          </section>
        </div>

        <aside className="lh-side">
          <WeekPanel
            base={base}
            sets={sets.data ? published : null}
            now={now}
          />

          <section
            className="class-card lh-panel"
            aria-labelledby="lh-subjects"
          >
            <div className="lh-panel-head">
              <h2 id="lh-subjects">Môn phụ trách</h2>
              <Link className="dashboard-view-all" to={`${base}/classes`}>
                Lớp của tôi <ArrowRight size={14} aria-hidden="true" />
              </Link>
            </div>
            {!teaching.data ? (
              <SkeletonRows rows={2} />
            ) : subjects.length === 0 ? (
              <p className="muted text-sm">
                Bạn chưa phụ trách môn nào. Khi quản trị viên phân công, hoặc
                khi bạn chia sẻ tài liệu cho một môn, môn đó sẽ hiện ở đây.
              </p>
            ) : (
              <ul className="lh-subjects">
                {subjects.map((row) => (
                  <li key={row.subject_id}>
                    <Link to={`${base}/classes?subject_id=${row.subject_id}`}>
                      <span className="lh-code">{row.subject_code}</span>
                      <span className="lh-subject-text">
                        <strong>{row.subject_name}</strong>
                        <span className="muted text-xs">
                          {`${row.question_count_7d} câu hỏi 7 ngày · ${row.ready_count}/${row.document_count} tài liệu · ${row.study_set_count} bộ`}
                        </span>
                      </span>
                      <ArrowRight size={15} aria-hidden="true" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <TopicsPanel data={activity.data ?? null} />

          <section className="class-card lh-panel" aria-labelledby="lh-chats">
            <div className="lh-panel-head">
              <h2 id="lh-chats">Hỏi đáp gần đây</h2>
              <Link className="dashboard-view-all" to={`${base}/ask`}>
                Hỏi mới <ArrowRight size={14} aria-hidden="true" />
              </Link>
            </div>
            {chats.error ? (
              <ErrorNotice message={chats.error} retry={chats.reload} />
            ) : !chats.data ? (
              <SkeletonRows rows={2} />
            ) : chats.data.items.length === 0 ? (
              <p className="muted text-sm">
                Hỏi trên tài liệu của môn để kiểm tra nội dung trước khi soạn
                câu hỏi cho lớp.
              </p>
            ) : (
              <ul className="lh-chats">
                {chats.data.items.map((chat) => (
                  <li key={chat.id}>
                    <Link to={`${base}/conversations/${chat.id}`}>
                      <ChatAskIcon size={15} />
                      <span className="lh-chat-title">{chat.title}</span>
                      <span className="muted text-xs">
                        {formatDate(chat.updated_at)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}

function Stat({
  label,
  value,
  note,
}: {
  label: string;
  value: number | null;
  note: string;
}) {
  return (
    <div className="lh-stat">
      <dt>{label}</dt>
      <dd>
        <strong>{value ?? "–"}</strong>
        {note && <span>{note}</span>}
      </dd>
    </div>
  );
}

/** Questions per day across every subject, with answer quality beside it. */
function ActivityPanel({
  data,
  error,
  retry,
  empty,
}: {
  data: ClassActivity | null;
  error: string;
  retry: () => void;
  empty: boolean;
}) {
  if (empty) return null;
  const rated = data ? data.helpful + data.unhelpful : 0;
  const sourced = data ? percent(data.sourced, data.answers) : null;
  const helpful = data ? percent(data.helpful, rated) : null;
  return (
    <section className="class-card lh-panel" aria-labelledby="lh-activity">
      <div className="lh-panel-head">
        <h2 id="lh-activity">Hoạt động của học viên</h2>
        <span className="muted text-xs">
          {`${ACTIVITY_DAYS} ngày · mọi môn phụ trách · ẩn danh`}
        </span>
      </div>
      {error ? (
        <ErrorNotice message={error} retry={retry} />
      ) : !data ? (
        <SkeletonRows rows={2} />
      ) : (
        <>
          <dl className="lh-quality">
            <div>
              <dt>Câu hỏi</dt>
              <dd>{data.questions}</dd>
            </div>
            <div>
              <dt>Trả lời có nguồn</dt>
              <dd>{sourced === null ? "–" : `${sourced}%`}</dd>
            </div>
            <div>
              <dt>Được đánh giá hữu ích</dt>
              <dd>
                {helpful === null ? "–" : `${helpful}%`}
                {rated > 0 && <small>{` / ${rated} lượt`}</small>}
              </dd>
            </div>
          </dl>
          <DailyChart
            points={data.daily}
            title="Câu hỏi của học viên mỗi ngày"
          />
        </>
      )}
    </section>
  );
}

/** The next seven days as a strip, with the study sets due on each day. */
function WeekPanel({
  base,
  sets,
  now,
}: {
  base: string;
  sets: StudySet[] | null;
  now: number;
}) {
  const week = weekAhead(sets ?? [], now);
  const due = week.flatMap((day) => day.sets);
  const weekday = new Intl.DateTimeFormat("vi-VN", { weekday: "short" });
  return (
    <section className="class-card lh-panel" aria-labelledby="lh-week">
      <div className="lh-panel-head">
        <h2 id="lh-week">7 ngày tới</h2>
        <span className="muted text-xs">Hạn nộp bộ ôn tập</span>
      </div>
      <ol className="lh-week" aria-label="Hạn nộp trong 7 ngày tới">
        {week.map((day, index) => (
          <li
            key={day.key}
            data-today={index === 0 || undefined}
            data-due={day.sets.length > 0 || undefined}
            aria-label={`${weekday.format(day.date)} ${day.date.getDate()}/${day.date.getMonth() + 1}: ${day.sets.length} hạn nộp`}
          >
            <span className="lh-week-name">
              {index === 0 ? "Nay" : weekday.format(day.date)}
            </span>
            <span className="lh-week-date">{day.date.getDate()}</span>
            <span className="lh-week-dot" aria-hidden="true" />
          </li>
        ))}
      </ol>
      {!sets ? (
        <SkeletonRows rows={1} />
      ) : due.length === 0 ? (
        <p className="muted text-sm">
          Không có bộ ôn tập nào đến hạn trong tuần này.
        </p>
      ) : (
        <ul className="lh-due">
          {due.map((set) => (
            <li key={set.id}>
              <Link to={`${base}/study-sets/${set.id}/results`}>
                <span className="lh-due-when">{dueLabel(set.due_at!)}</span>
                <span className="lh-due-title">{set.title}</span>
                <span className="muted text-xs">
                  {`${set.subject_code} · ${set.taker_count ?? 0} đã làm`}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** What learners keep asking about, and the pages answers cite most. */
function TopicsPanel({ data }: { data: ClassActivity | null }) {
  if (!data || (!data.keywords.length && !data.pages.length)) return null;
  const widest = data.pages[0]?.count ?? 1;
  return (
    <section className="class-card lh-panel" aria-labelledby="lh-topics">
      <div className="lh-panel-head">
        <h2 id="lh-topics">Học viên đang hỏi về</h2>
      </div>
      {data.keywords.length > 0 && (
        <ul className="keyword-cloud">
          {data.keywords.map((keyword) => (
            <li key={keyword.term}>
              {keyword.term}
              <span>{keyword.count}</span>
            </li>
          ))}
        </ul>
      )}
      {data.pages.length > 0 && (
        <>
          <h3 className="lh-sub">
            <CitationIcon size={15} /> Trang được trích nhiều
          </h3>
          <ol className="rank-list">
            {data.pages.map((page) => (
              <li key={`${page.document_id}:${page.page_number}`}>
                <span className="rank-label">
                  <strong>{page.document_name}</strong>
                  <span>
                    {`${page.subject_code} · ${sourceLocation(page.document_name, page.page_number)}`}
                  </span>
                </span>
                <span className="rank-bar" aria-hidden="true">
                  <span style={{ width: `${(page.count / widest) * 100}%` }} />
                </span>
                <span className="rank-count">{page.count}</span>
              </li>
            ))}
          </ol>
        </>
      )}
    </section>
  );
}
