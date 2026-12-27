import { useMemo, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft, Check, FileText } from "lucide-react";
import {
  classGroupApi,
  studySetApi,
  type ClassGroup,
  type ItemAnalysis,
} from "../api/learningApi";
import { useAsync } from "../hooks/useAsync";
import { useSourcePreview, type PdfSource } from "../hooks/useSourcePreview";
import { SourcePreview } from "../components/SourcePreview";
import { CountUp } from "../components/ui/CountUp";
import {
  EmptyState,
  ErrorNotice,
  SkeletonRows,
} from "../components/ui/Feedback";
import { sourceLocation } from "../utils/documentFormat";
import { LEVEL_LABEL, clock } from "../utils/studyTiming";
import "../components/learning/learning.css";
import "../components/learning/dashboard-3d.css";
import "./subjects.css";
import { PaperSelect } from "../components/ui/PaperSelect";

const LETTERS = ["A", "B", "C", "D"];

/** Anonymous results of one study set: which questions the class missed,
 * and which wrong option drew them, from each student's first round. */
export function StudySetResultsPage() {
  const { studySetId = "" } = useParams();
  const [groupId, setGroupId] = useState("");
  const [weakOnly, setWeakOnly] = useState(false);
  const [hardest, setHardest] = useState(true);
  const sourcePreview = useSourcePreview();
  const set = useAsync(() => studySetApi.get(studySetId), [studySetId]);
  const groups = useAsync(
    () =>
      set.data
        ? classGroupApi.list(set.data.subject_id)
        : Promise.resolve<ClassGroup[]>([]),
    [set.data?.subject_id],
  );
  const analysis = useAsync(
    () => studySetApi.analysis(studySetId, groupId || undefined),
    [studySetId, groupId],
  );
  const items = useMemo(() => {
    const rows = [...(analysis.data?.items ?? [])];
    if (hardest)
      rows.sort(
        (a, b) =>
          (a.correct_percent ?? 101) - (b.correct_percent ?? 101) ||
          a.position - b.position,
      );
    return rows;
  }, [analysis.data, hardest]);

  const weak = items.filter(
    (item) => item.correct_percent !== null && item.correct_percent < 50,
  );
  const [params] = useSearchParams();
  const back =
    params.get("library") === "1"
      ? "/lecturer/study-sets"
      : set.data
        ? `/lecturer/classes?subject_id=${set.data.subject_id}`
        : "/lecturer/classes";
  const data = analysis.data;

  return (
    <div className="results-page">
      <Link className="composer-back" to={back}>
        <ArrowLeft size={15} aria-hidden="true" />{" "}
        {params.get("library") === "1" ? "Bộ ôn tập" : "Lớp của tôi"}
      </Link>
      <header className="subject-hero">
        <div className="subject-hero-text">
          <p className="eyebrow">KẾT QUẢ BỘ ÔN TẬP</p>
          <h1>
            <span className="subject-hl">{set.data?.title ?? "Kết quả"}</span>
          </h1>
          <p className="subject-hero-lead">
            Tính trên lượt làm đầu tiên của mỗi học viên, không hiện tên. Câu có
            tỉ lệ đúng thấp và phương án sai được chọn nhiều cho biết lớp đang
            hiểu nhầm ở đâu.
          </p>
        </div>
        {data && (
          <dl className="subject-tally">
            <div>
              <dt>Tổng số câu</dt>
              <dd>
                <CountUp value={items.length} />
              </dd>
            </div>
            <div data-hot={weak.length > 0 || undefined}>
              <dt>Câu dưới 50%</dt>
              <dd>
                <CountUp value={weak.length} />
              </dd>
            </div>
          </dl>
        )}
      </header>
      {set.error || analysis.error ? (
        <ErrorNotice
          message={(set.error || analysis.error)!}
          retry={() => {
            set.reload();
            analysis.reload();
          }}
        />
      ) : !data ? (
        <SkeletonRows rows={4} label="Đang tổng hợp kết quả…" />
      ) : (
        <>
          {groups.error && (
            <ErrorNotice message={groups.error} retry={groups.reload} />
          )}
          <div className="results-toolbar">
            <label>
              <span>Nhóm lớp</span>
              <PaperSelect
                value={groupId}
                onChange={(event) => {
                  setGroupId(event.target.value);
                  setWeakOnly(false);
                }}
              >
                <option value="">Cả môn</option>
                {(groups.data ?? []).map((group) => (
                  <option key={group.id} value={group.id}>
                    {group.name}
                  </option>
                ))}
              </PaperSelect>
            </label>
            <div className="segmented" aria-label="Thứ tự câu">
              <button
                type="button"
                aria-pressed={hardest}
                className={hardest ? "selected" : ""}
                onClick={() => setHardest(true)}
              >
                Câu khó trước
              </button>
              <button
                type="button"
                aria-pressed={!hardest}
                className={!hardest ? "selected" : ""}
                onClick={() => setHardest(false)}
              >
                Theo thứ tự
              </button>
            </div>
          </div>
          <dl className="class-stats results-stats">
            <div>
              <dt>Học viên đã làm</dt>
              <dd>
                <CountUp value={data.student_count} />
              </dd>
            </div>
            <div>
              <dt>Điểm trung bình</dt>
              <dd>
                {data.average_percent === null ? (
                  "–"
                ) : (
                  <CountUp
                    value={data.average_percent}
                    format={(n) => `${n}%`}
                  />
                )}
              </dd>
            </div>
            <div>
              <dt>Nộp muộn</dt>
              <dd>
                <CountUp value={data.late_count} />
              </dd>
            </div>
            <div>
              <dt>Thời gian trung bình</dt>
              <dd>
                {data.average_duration_seconds === null
                  ? "–"
                  : clock(data.average_duration_seconds)}
              </dd>
            </div>
          </dl>
          {data.student_count > 0 && weak.length > 0 && (
            <label className="results-weak-filter">
              <input
                type="checkbox"
                checked={weakOnly}
                onChange={(event) => setWeakOnly(event.target.checked)}
              />
              <span>Chỉ hiện câu có dưới 50% trả lời đúng</span>
              <strong>
                {weak.length}/{items.length}
              </strong>
            </label>
          )}
          {data.student_count === 0 ? (
            <EmptyState
              art="chart"
              title="Chưa có học viên làm bộ này"
              description="Kết quả hiện ở đây khi học viên làm xong bộ ôn tập ở chế độ trắc nghiệm."
            />
          ) : (
            <ol className="results-list">
              {(weakOnly && weak.length ? weak : items).map((item) => (
                <ResultRow
                  key={item.item_id}
                  item={item}
                  onOpenSource={(source, trigger) => {
                    void sourcePreview.open(source, false, trigger);
                  }}
                />
              ))}
            </ol>
          )}
          <p className="muted text-xs">
            {`Tổng ${data.attempt_count} lượt làm, kể cả các lượt luyện lại.`}
          </p>
        </>
      )}
      {sourcePreview.source && (
        <SourcePreview
          enhanced
          openWhenPending
          source={sourcePreview.source}
          url={sourcePreview.url}
          content={sourcePreview.content}
          pending={sourcePreview.pending}
          error={sourcePreview.error}
          contentPending={sourcePreview.contentPending}
          contentError={sourcePreview.contentError}
          onClose={sourcePreview.close}
          onReturnFocus={sourcePreview.restoreFocus}
          onDownload={() => {
            if (sourcePreview.source)
              void sourcePreview.open(sourcePreview.source, true);
          }}
          onLoadContent={() => void sourcePreview.loadContent()}
        />
      )}
    </div>
  );
}

function ResultRow({
  item,
  onOpenSource,
}: {
  item: ItemAnalysis;
  onOpenSource: (source: PdfSource, trigger: HTMLElement) => void;
}) {
  const most = Math.max(1, ...item.choices);
  const skipped = item.choices[4] ?? 0;
  return (
    <li className="results-item">
      <div className="results-head">
        <span className="composer-number">
          {`Câu ${item.position}`}
          {item.level && (
            <span className="level-badge" data-level={item.level}>
              {LEVEL_LABEL[item.level]}
            </span>
          )}
        </span>
        <span className="results-score">
          <strong>
            {item.correct_percent === null ? "–" : `${item.correct_percent}%`}
          </strong>
          <span className="muted text-xs">
            {`đúng · ${item.correct}/${item.answered} học viên`}
          </span>
        </span>
      </div>
      <div
        className="results-meter"
        role="img"
        aria-label={`Tỉ lệ đúng ${item.correct_percent ?? 0}%`}
      >
        <span style={{ width: `${item.correct_percent ?? 0}%` }} />
      </div>
      <p className="results-question">{item.question}</p>
      <ul className="results-options">
        {item.options.map((option, index) => {
          const count = item.choices[index] ?? 0;
          const right = index === item.correct_index;
          return (
            <li key={index} data-correct={right || undefined}>
              <span className="composer-letter">{LETTERS[index]}</span>
              <span className="results-option-text">
                {option}
                {right && (
                  <span className="results-key">
                    <Check size={13} aria-hidden="true" /> đáp án
                  </span>
                )}
              </span>
              <span className="results-bar" aria-hidden="true">
                <span style={{ width: `${(count * 100) / most}%` }} />
              </span>
              <span className="results-count">{count}</span>
            </li>
          );
        })}
      </ul>
      <div className="results-foot">
        <button
          type="button"
          className="results-source-btn"
          onClick={(event) =>
            onOpenSource(
              {
                document_id: item.source.document_id,
                document_name: item.source.document_name,
                page_number: item.source.page_number,
              },
              event.currentTarget,
            )
          }
        >
          <FileText size={13} aria-hidden="true" />
          <span>{`${item.source.document_name} · ${sourceLocation(item.source.document_name, item.source.page_number)}`}</span>
        </button>
        {skipped > 0 && (
          <span className="muted text-xs">
            {`${skipped} học viên hết giờ trước khi trả lời`}
          </span>
        )}
      </div>
    </li>
  );
}
