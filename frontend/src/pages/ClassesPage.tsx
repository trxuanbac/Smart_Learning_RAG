import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  ArrowDown,
  ArrowUp,
  BarChart3,
  Eye,
  EyeOff,
  ListChecks,
  PenLine,
  Pin,
  Plus,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import {
  percent,
  studySetApi,
  teachingApi,
  type StudySet,
  type SubjectInsights,
} from "../api/learningApi";
import { useAsync } from "../hooks/useAsync";
import { Button, buttonClass } from "../components/ui/Button";
import { CountUp } from "../components/ui/CountUp";
import {
  EmptyState,
  ErrorNotice,
  SkeletonRows,
} from "../components/ui/Feedback";
import { ConfirmDialog } from "../components/ui/ConfirmDialog";
import { CitationIcon, ChatAskIcon } from "../components/icons/TopicIcons";
import { pushToast } from "../utils/toastStore";
import { formatDate } from "../utils/format";
import { sourceLocation } from "../utils/documentFormat";
import { DailyChart } from "../components/learning/DailyChart";
import { ClassGroupsPanel } from "../components/learning/ClassGroupsPanel";
import { StudySetExportMenu } from "../components/learning/StudySetExportMenu";
import { dueLabel } from "../utils/studyTiming";
import "../components/learning/learning.css";
import "../components/learning/dashboard-3d.css";
import "./subjects.css";

const RANGES = [7, 30, 90] as const;
const PIN_LIMIT = 8;

/** Lecturer workspace for one class: what learners ask, what they cite,
 * which questions are pinned and which study sets are shared. */
export function ClassesPage() {
  const [params, setParams] = useSearchParams();
  const teaching = useAsync(() => teachingApi.subjects());
  const rows = teaching.data ?? [];
  const requested = params.get("subject_id");
  const subjectId =
    rows.find((row) => row.subject_id === requested)?.subject_id ??
    rows[0]?.subject_id ??
    "";
  const current = rows.find((row) => row.subject_id === subjectId);

  return (
    <div className="classes-page">
      <header className="subject-hero">
        <div className="subject-hero-text">
          <p className="eyebrow">GIẢNG DẠY</p>
          <h1>
            <span className="subject-hl">Lớp của tôi</span>
          </h1>
          <p className="subject-hero-lead">
            Lớp đang hỏi gì, trích trang nào nhiều nhất, câu trả lời nào chưa
            ổn. Số liệu ẩn danh: không hiển thị ai đã hỏi.
          </p>
        </div>
        {rows.length > 0 && (
          <dl className="subject-tally">
            <div>
              <dt>Môn phụ trách</dt>
              <dd>
                <CountUp value={rows.length} />
              </dd>
            </div>
            <div>
              <dt>Câu hỏi 7 ngày</dt>
              <dd>
                <CountUp
                  value={rows.reduce(
                    (sum, row) => sum + row.question_count_7d,
                    0,
                  )}
                />
              </dd>
            </div>
            <div>
              <dt>Bộ ôn tập</dt>
              <dd>
                <CountUp
                  value={rows.reduce(
                    (sum, row) => sum + row.study_set_count,
                    0,
                  )}
                />
              </dd>
            </div>
            <div>
              <dt>Tài liệu</dt>
              <dd>
                <CountUp
                  value={rows.reduce((sum, row) => sum + row.document_count, 0)}
                />
              </dd>
            </div>
          </dl>
        )}
      </header>
      {teaching.error ? (
        <ErrorNotice message={teaching.error} retry={teaching.reload} />
      ) : teaching.loading ? (
        <SkeletonRows rows={4} label="Đang tải môn phụ trách…" />
      ) : rows.length === 0 ? (
        <EmptyState
          art="chart"
          title="Chưa có lớp nào"
          description="Khi quản trị viên phân công bạn cho một môn, hoặc khi bạn chia sẻ tài liệu cho môn, lớp đó sẽ hiện ở đây."
        >
          <Link className={buttonClass("outline")} to="/lecturer/documents">
            Chia sẻ tài liệu cho môn
          </Link>
        </EmptyState>
      ) : (
        <>
          <nav className="class-tabs" aria-label="Chọn môn">
            {rows.map((row) => (
              <button
                key={row.subject_id}
                type="button"
                aria-pressed={row.subject_id === subjectId}
                className={row.subject_id === subjectId ? "selected" : ""}
                onClick={() => setParams({ subject_id: row.subject_id })}
              >
                <strong>{row.subject_code}</strong>
                <span>{row.subject_name}</span>
              </button>
            ))}
          </nav>
          {current && (
            <ClassWorkspace
              key={current.subject_id}
              subjectId={current.subject_id}
              subjectCode={current.subject_code}
              onChanged={teaching.reload}
            />
          )}
        </>
      )}
    </div>
  );
}

function ClassWorkspace({
  subjectId,
  subjectCode,
  onChanged,
}: {
  subjectId: string;
  subjectCode: string;
  onChanged: () => void;
}) {
  const [days, setDays] = useState<(typeof RANGES)[number]>(30);
  // Bumped when groups change, so set rows show the new group names.
  const [groupsVersion, setGroupsVersion] = useState(0);
  const insights = useAsync(
    () => teachingApi.insights(subjectId, days),
    [subjectId, days],
  );
  return (
    <div className="class-grid">
      <section
        className="class-card class-insights"
        aria-labelledby="insights-title"
      >
        <div className="class-card-head">
          <h2 id="insights-title">Hoạt động của lớp</h2>
          <div className="segmented" aria-label="Khoảng thời gian">
            {RANGES.map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={days === value}
                className={days === value ? "selected" : ""}
                onClick={() => setDays(value)}
              >
                {`${value} ngày`}
              </button>
            ))}
          </div>
        </div>
        {insights.error ? (
          <ErrorNotice message={insights.error} retry={insights.reload} />
        ) : insights.loading || !insights.data ? (
          <SkeletonRows rows={3} label="Đang tổng hợp hoạt động lớp…" />
        ) : (
          <InsightsBody data={insights.data} />
        )}
      </section>
      <div className="class-side">
        <PinnedEditor subjectId={subjectId} onChanged={onChanged} />
        <StudySetManager
          key={`sets-${groupsVersion}`}
          subjectId={subjectId}
          subjectCode={subjectCode}
          onChanged={onChanged}
        />
        <ClassGroupsPanel
          subjectId={subjectId}
          subjectCode={subjectCode}
          onChanged={() => {
            setGroupsVersion((value) => value + 1);
            onChanged();
          }}
        />
      </div>
    </div>
  );
}

function InsightsBody({ data }: { data: SubjectInsights }) {
  const rated = data.helpful_count + data.unhelpful_count;
  const sourced = percent(data.sourced_answer_count, data.answer_count);
  const helpful = percent(data.helpful_count, rated);
  const hiddenTexts = data.learner_count < data.privacy_floor;
  return (
    <>
      <dl className="class-stats">
        <div>
          <dt>Câu hỏi</dt>
          <dd>{data.question_count}</dd>
        </div>
        <div>
          <dt>Học viên đã hỏi</dt>
          <dd>{data.learner_count}</dd>
        </div>
        <div>
          <dt>Câu trả lời có nguồn</dt>
          <dd>{sourced === null ? "–" : `${sourced}%`}</dd>
        </div>
        <div>
          <dt>Được đánh giá hữu ích</dt>
          <dd>
            {helpful === null ? "–" : `${helpful}%`}
            {rated > 0 && <small>{` trên ${rated} lượt`}</small>}
          </dd>
        </div>
      </dl>
      <DailyChart points={data.daily_questions} />
      {/* Without keywords the topics note shrinks to one line under the
          pages, instead of leaving half the card empty. */}
      <div
        className="class-two"
        data-single={!data.keywords.length || undefined}
      >
        <div>
          <h3 className="class-sub">
            <CitationIcon size={16} /> Trang được trích nhiều nhất
          </h3>
          {data.top_pages.length ? (
            <ol className="rank-list">
              {data.top_pages.map((page) => {
                const widest = data.top_pages[0].count;
                return (
                  <li key={`${page.document_id}:${page.page_number}`}>
                    <span className="rank-label">
                      <strong>{page.document_name}</strong>
                      <span>
                        {sourceLocation(page.document_name, page.page_number)}
                      </span>
                    </span>
                    <span className="rank-bar" aria-hidden="true">
                      <span
                        style={{ width: `${(page.count / widest) * 100}%` }}
                      />
                    </span>
                    <span className="rank-count">{page.count}</span>
                  </li>
                );
              })}
            </ol>
          ) : (
            <p className="muted text-sm">
              Chưa có câu trả lời nào trích nguồn.
            </p>
          )}
        </div>
        <div className="class-topics">
          <h3 className="class-sub">Chủ đề lớp hay hỏi</h3>
          {data.keywords.length ? (
            <ul className="keyword-cloud">
              {data.keywords.map((keyword) => (
                <li key={keyword.term}>
                  {keyword.term}
                  <span>{keyword.count}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted text-sm">Chưa đủ câu hỏi để rút ra chủ đề.</p>
          )}
        </div>
      </div>
      <div className="class-two">
        <QuestionList
          title="Câu trả lời bị đánh giá chưa hữu ích"
          empty={
            hiddenTexts
              ? null
              : "Chưa có câu trả lời nào bị đánh giá chưa hữu ích."
          }
          items={data.unhelpful_questions}
          hidden={hiddenTexts}
          floor={data.privacy_floor}
          tone="bad"
        />
        <QuestionList
          title="Câu hỏi gần đây"
          empty={hiddenTexts ? null : "Chưa có câu hỏi nào trong khoảng này."}
          items={data.recent_questions}
          hidden={hiddenTexts}
          floor={data.privacy_floor}
        />
      </div>
    </>
  );
}

function QuestionList({
  title,
  items,
  empty,
  hidden,
  floor,
  tone,
}: {
  title: string;
  items: { text: string; asked_at: string }[];
  empty: string | null;
  hidden: boolean;
  floor: number;
  tone?: "bad";
}) {
  return (
    <div>
      <h3 className="class-sub">{title}</h3>
      {hidden ? (
        <p className="privacy-note">
          <ShieldCheck size={15} aria-hidden="true" />
          {`Nội dung câu hỏi chỉ hiện khi có từ ${floor} học viên trở lên đã hỏi, để không ai bị nhận ra qua câu hỏi của mình.`}
        </p>
      ) : items.length ? (
        <ul className="question-list" data-tone={tone}>
          {items.map((item, index) => (
            <li key={`${item.asked_at}-${index}`}>
              <ChatAskIcon size={15} />
              <span>{item.text}</span>
              <time dateTime={item.asked_at}>{formatDate(item.asked_at)}</time>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted text-sm">{empty}</p>
      )}
    </div>
  );
}

function PinnedEditor({
  subjectId,
  onChanged,
}: {
  subjectId: string;
  onChanged: () => void;
}) {
  const pinned = useAsync(() => teachingApi.pinned(subjectId), [subjectId]);
  const [drafts, setDrafts] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (pinned.data) setDrafts(pinned.data.map((row) => row.text));
  }, [pinned.data]);
  const saved = (pinned.data ?? []).map((row) => row.text);
  const dirty = JSON.stringify(drafts) !== JSON.stringify(saved);

  function move(index: number, step: number) {
    setDrafts((current) => {
      const next = [...current];
      const [item] = next.splice(index, 1);
      next.splice(index + step, 0, item);
      return next;
    });
  }
  async function save() {
    setSaving(true);
    setError("");
    try {
      const rows = await teachingApi.setPinned(subjectId, drafts);
      setDrafts(rows.map((row) => row.text));
      pinned.reload();
      onChanged();
      pushToast({
        tone: "success",
        title: rows.length
          ? `Đã ghim ${rows.length} câu hỏi`
          : "Đã bỏ ghim mọi câu hỏi",
      });
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Không lưu được câu hỏi ghim.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="class-card" aria-labelledby="pinned-title">
      <div className="class-card-head">
        <h2 id="pinned-title">
          <Pin size={16} aria-hidden="true" /> Câu hỏi ghim
        </h2>
        <span className="muted text-xs">
          {drafts.length}/{PIN_LIMIT}
        </span>
      </div>
      <p className="muted text-sm">
        Hiện đầu tiên khi học viên mở hội thoại mới của môn, giúp họ bắt đầu
        đúng trọng tâm.
      </p>
      {pinned.error ? (
        <ErrorNotice message={pinned.error} retry={pinned.reload} />
      ) : pinned.loading ? (
        <SkeletonRows rows={2} />
      ) : (
        <>
          <ol className="pin-list">
            {drafts.map((text, index) => (
              <li key={index}>
                <span className="pin-index">{index + 1}</span>
                <input
                  value={text}
                  maxLength={300}
                  aria-label={`Câu hỏi ghim ${index + 1}`}
                  placeholder="Ví dụ: So sánh định tuyến tĩnh và định tuyến động"
                  onChange={(event) =>
                    setDrafts((current) =>
                      current.map((value, position) =>
                        position === index ? event.target.value : value,
                      ),
                    )
                  }
                />
                <button
                  type="button"
                  className="icon-button"
                  aria-label="Đưa lên"
                  disabled={index === 0}
                  onClick={() => move(index, -1)}
                >
                  <ArrowUp size={14} />
                </button>
                <button
                  type="button"
                  className="icon-button"
                  aria-label="Đưa xuống"
                  disabled={index === drafts.length - 1}
                  onClick={() => move(index, 1)}
                >
                  <ArrowDown size={14} />
                </button>
                <button
                  type="button"
                  className="icon-button"
                  aria-label="Bỏ câu hỏi"
                  onClick={() =>
                    setDrafts((current) =>
                      current.filter((_, position) => position !== index),
                    )
                  }
                >
                  <X size={14} />
                </button>
              </li>
            ))}
          </ol>
          {error && <ErrorNotice message={error} />}
          <div className="pin-actions">
            <Button
              variant="outline"
              disabled={drafts.length >= PIN_LIMIT}
              onClick={() => setDrafts((current) => [...current, ""])}
            >
              <Plus size={14} aria-hidden="true" /> Thêm câu hỏi
            </Button>
            <Button disabled={!dirty || saving} onClick={() => void save()}>
              {saving ? "Đang lưu…" : "Lưu câu hỏi ghim"}
            </Button>
          </div>
        </>
      )}
    </section>
  );
}

function StudySetManager({
  subjectId,
  subjectCode,
  onChanged,
}: {
  subjectId: string;
  subjectCode: string;
  onChanged: () => void;
}) {
  const sets = useAsync(() => studySetApi.list(subjectId), [subjectId]);
  const [busy, setBusy] = useState("");
  const [deleting, setDeleting] = useState<StudySet | null>(null);
  const [openId, setOpenId] = useState("");
  const preview = useAsync(
    () => (openId ? studySetApi.get(openId) : Promise.resolve(null)),
    [openId],
  );

  async function togglePublish(set: StudySet) {
    setBusy(set.id);
    try {
      await studySetApi.update(set.id, { published: !set.published });
      pushToast({
        tone: "success",
        title: set.published ? "Đã thu hồi bộ ôn tập" : "Đã phát hành cho lớp",
        detail: set.title,
      });
      sets.reload();
    } catch (failure) {
      pushToast({
        tone: "error",
        title: "Không cập nhật được bộ ôn tập",
        detail: failure instanceof Error ? failure.message : undefined,
      });
    } finally {
      setBusy("");
    }
  }

  return (
    <section className="class-card class-sets" aria-labelledby="sets-title">
      <div className="class-card-head">
        <h2 id="sets-title">Bộ ôn tập của môn {subjectCode}</h2>
        <Link
          className={buttonClass("outline")}
          to={`/lecturer/study-sets?subject_id=${subjectId}`}
        >
          Quản lý bộ ôn tập
        </Link>
      </div>
      <p className="muted text-sm">
        Sinh câu hỏi từ tài liệu của môn hoặc tự viết, sửa từng câu rồi phát
        hành cho học viên. Bản nháp chỉ giảng viên thấy.
      </p>
      <Link
        className={`${buttonClass("primary")} class-sets-new`}
        to={`/lecturer/study-sets/new?subject_id=${subjectId}`}
      >
        <Plus size={15} aria-hidden="true" /> Soạn bộ ôn tập
      </Link>
      {sets.error ? (
        <ErrorNotice message={sets.error} retry={sets.reload} />
      ) : sets.loading ? (
        <SkeletonRows rows={2} />
      ) : sets.data!.length === 0 ? (
        <p className="class-empty">Môn này chưa có bộ ôn tập nào.</p>
      ) : (
        <ul className="set-list">
          {sets.data!.map((set) => (
            <li key={set.id} data-published={set.published || undefined}>
              <div className="set-main">
                <span className="set-state">
                  {set.published
                    ? set.opens_at && Date.parse(set.opens_at) > Date.now()
                      ? "Đã hẹn giờ"
                      : "Đã phát hành"
                    : "Bản nháp"}
                </span>
                <strong>{set.title}</strong>
                <span className="muted text-xs">
                  {`${set.item_count} câu · cập nhật ${formatDate(set.updated_at)}`}
                  {set.created_by_name ? ` · ${set.created_by_name}` : ""}
                </span>
                <span className="set-tags">
                  <span className="set-tag">
                    {set.class_group_name ?? "Cả môn"}
                  </span>
                  {set.time_limit_minutes && (
                    <span className="set-tag">{`${set.time_limit_minutes} phút`}</span>
                  )}
                  {set.opens_at && (
                    <span className="set-tag">Mở {dueLabel(set.opens_at)}</span>
                  )}
                  {set.attempt_limit && (
                    <span className="set-tag">{set.attempt_limit} lượt</span>
                  )}
                  {set.due_at && (
                    <span
                      className="set-tag"
                      data-overdue={
                        new Date(set.due_at) < new Date() || undefined
                      }
                    >
                      {`Hạn ${dueLabel(set.due_at)}`}
                    </span>
                  )}
                </span>
              </div>
              <div className="set-actions">
                {set.published && (
                  <Link
                    className={buttonClass("outline")}
                    to={`/lecturer/study-sets/${set.id}/results`}
                  >
                    <BarChart3 size={14} aria-hidden="true" /> Kết quả
                  </Link>
                )}
                <Button
                  variant={set.published ? "ghost" : "primary"}
                  disabled={busy === set.id}
                  onClick={() => void togglePublish(set)}
                >
                  {set.published ? (
                    <>
                      <EyeOff size={14} aria-hidden="true" /> Thu hồi
                    </>
                  ) : (
                    <>
                      <Eye size={14} aria-hidden="true" /> Phát hành
                    </>
                  )}
                </Button>
                {/* Secondary actions: icons with a tooltip, one row. */}
                <span className="set-tools">
                  <button
                    type="button"
                    className="icon-button"
                    aria-expanded={openId === set.id}
                    aria-label={openId === set.id ? "Đóng" : "Xem câu hỏi"}
                    title={openId === set.id ? "Đóng" : "Xem câu hỏi"}
                    onClick={() => setOpenId(openId === set.id ? "" : set.id)}
                  >
                    <ListChecks size={15} aria-hidden="true" />
                  </button>
                  <Link
                    className="icon-button"
                    to={`/lecturer/study-sets/${set.id}`}
                    aria-label="Sửa"
                    title="Sửa"
                  >
                    <PenLine size={15} aria-hidden="true" />
                  </Link>
                  <StudySetExportMenu set={set} compact />
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={`Xóa ${set.title}`}
                    title="Xóa"
                    onClick={() => setDeleting(set)}
                  >
                    <Trash2 size={15} />
                  </button>
                </span>
              </div>
              {openId === set.id && (
                <div className="set-preview">
                  {preview.loading ? (
                    <SkeletonRows rows={2} />
                  ) : preview.error ? (
                    <ErrorNotice
                      message={preview.error}
                      retry={preview.reload}
                    />
                  ) : (
                    <ol>
                      {preview.data?.items?.map((item) => (
                        <li key={item.id}>
                          <p>{item.question}</p>
                          <p className="muted text-xs">
                            Đáp án: {item.options[item.correct_index]} ·{" "}
                            {sourceLocation(
                              item.source.document_name,
                              item.source.page_number,
                            )}
                          </p>
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title="Xóa bộ ôn tập?"
        description={`“${deleting?.title ?? ""}” sẽ biến mất khỏi danh sách của học viên. Kết quả luyện tập đã có vẫn được giữ.`}
        confirmLabel="Xóa bộ ôn tập"
        onConfirm={async () => {
          if (!deleting) return;
          await studySetApi.remove(deleting.id);
          if (openId === deleting.id) setOpenId("");
          sets.reload();
          onChanged();
        }}
      />
    </section>
  );
}
