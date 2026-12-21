import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Check } from "lucide-react";
import {
  classGroupApi,
  studySetApi,
  type ClassGroup,
  type ItemAnalysis,
} from "../api/learningApi";
import { useAsync } from "../hooks/useAsync";
import { PageHeader } from "../components/PageHeader";
import {
  EmptyState,
  ErrorNotice,
  SkeletonRows,
} from "../components/ui/Feedback";
import { sourceLocation } from "../utils/documentFormat";
import { LEVEL_LABEL, clock } from "../utils/studyTiming";
import "../components/learning/learning.css";
import { PaperSelect } from "../components/ui/PaperSelect";

const LETTERS = ["A", "B", "C", "D"];

/** Anonymous results of one study set: which questions the class missed,
 * and which wrong option drew them, from each student's first round. */
export function StudySetResultsPage() {
  const { studySetId = "" } = useParams();
  const [groupId, setGroupId] = useState("");
  const [hardest, setHardest] = useState(true);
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

  const back = set.data
    ? `/lecturer/classes?subject_id=${set.data.subject_id}`
    : "/lecturer/classes";
  const data = analysis.data;

  return (
    <div className="results-page">
      <Link className="composer-back" to={back}>
        <ArrowLeft size={15} aria-hidden="true" /> Lớp của tôi
      </Link>
      <PageHeader
        eyebrow="KẾT QUẢ BỘ ÔN TẬP"
        title={set.data?.title ?? "Kết quả"}
        description="Tính trên lượt làm đầu tiên của mỗi học viên, không hiện tên. Câu có tỉ lệ đúng thấp và phương án sai được chọn nhiều cho biết lớp đang hiểu nhầm ở đâu."
      />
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
          <div className="results-toolbar">
            <label>
              <span>Nhóm lớp</span>
              <PaperSelect
                value={groupId}
                onChange={(event) => setGroupId(event.target.value)}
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
              <dd>{data.student_count}</dd>
            </div>
            <div>
              <dt>Điểm trung bình</dt>
              <dd>
                {data.average_percent === null
                  ? "–"
                  : `${data.average_percent}%`}
              </dd>
            </div>
            <div>
              <dt>Nộp muộn</dt>
              <dd>{data.late_count}</dd>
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
          {data.student_count === 0 ? (
            <EmptyState
              art="chart"
              title="Chưa có học viên làm bộ này"
              description="Kết quả hiện ở đây khi học viên làm xong bộ ôn tập ở chế độ trắc nghiệm."
            />
          ) : (
            <ol className="results-list">
              {items.map((item) => (
                <ResultRow key={item.item_id} item={item} />
              ))}
            </ol>
          )}
          <p className="muted text-xs">
            {`Tổng ${data.attempt_count} lượt làm, kể cả các lượt luyện lại.`}
          </p>
        </>
      )}
    </div>
  );
}

function ResultRow({ item }: { item: ItemAnalysis }) {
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
      <p className="muted text-xs">
        {`${item.source.document_name} · ${sourceLocation(item.source.document_name, item.source.page_number)}`}
        {skipped ? ` · ${skipped} học viên hết giờ trước khi trả lời` : ""}
      </p>
    </li>
  );
}
