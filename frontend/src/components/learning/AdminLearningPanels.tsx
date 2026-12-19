import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, RotateCcw, TriangleAlert } from "lucide-react";
import { documentApi } from "../../api/documentApi";
import { percent, type SubjectUsage } from "../../api/learningApi";
import { useAsync } from "../../hooks/useAsync";
import { pushToast } from "../../utils/toastStore";
import { Button } from "../ui/Button";
import { ErrorNotice, SkeletonRows } from "../ui/Feedback";
import "./learning.css";

const ALERT_PREVIEW = 4;

/** Failed documents need an administrator: show them first, retry in bulk. */
export function FailedDocumentsAlert({
  onChanged,
}: {
  onChanged?: () => void;
}) {
  const failed = useAsync(() =>
    documentApi.listPage({ processing_status: "FAILED", limit: 50 }),
  );
  const [running, setRunning] = useState(false);
  if (!failed.data || failed.data.total === 0) return null;
  const { items, total } = failed.data;

  async function retryAll() {
    setRunning(true);
    let queued = 0;
    let refused = 0;
    // One by one: each retry re-enters the shared processing queue.
    for (const document of items) {
      try {
        await documentApi.retry(document.id);
        queued += 1;
      } catch {
        refused += 1;
      }
    }
    setRunning(false);
    pushToast({
      tone: refused ? "error" : "success",
      title: `Đã xếp hàng xử lý lại ${queued} tài liệu`,
      detail: refused
        ? `${refused} tài liệu chưa xử lý lại được, mở danh sách để xem lý do.`
        : "Máy chủ sẽ tiếp tục xử lý; trạng thái cập nhật trong danh sách tài liệu.",
    });
    failed.reload();
    onChanged?.();
  }

  return (
    <section
      className="failed-alert"
      role="alert"
      aria-labelledby="failed-alert-title"
    >
      <div className="failed-alert-head">
        <span className="failed-alert-icon" aria-hidden="true">
          <TriangleAlert size={18} />
        </span>
        <div>
          <h2 id="failed-alert-title">{`${total} tài liệu xử lý lỗi`}</h2>
          <p>
            Học viên chưa hỏi đáp được trên các tài liệu này. Lỗi tạm thời
            (mạng, mô hình nhúng) thường hết khi xử lý lại.
          </p>
        </div>
        <div className="failed-alert-actions">
          <Button onClick={() => void retryAll()} disabled={running}>
            <RotateCcw size={15} aria-hidden="true" />
            {running
              ? "Đang xếp hàng…"
              : `Xử lý lại ${items.length < total ? `${items.length} tài liệu đầu` : "tất cả"}`}
          </Button>
          <Link className="button button-outline" to="/admin/documents">
            Xem danh sách
          </Link>
        </div>
      </div>
      <ul className="failed-alert-list">
        {items.slice(0, ALERT_PREVIEW).map((document) => (
          <li key={document.id}>
            <strong>{document.file_name}</strong>
            <span>{document.processing_error || "Không rõ nguyên nhân"}</span>
          </li>
        ))}
        {total > ALERT_PREVIEW && (
          <li className="failed-alert-more">
            {`và ${total - ALERT_PREVIEW} tài liệu khác`}
          </li>
        )}
      </ul>
    </section>
  );
}

/** Per-subject activity so administrators see where the system is used. */
export function SubjectUsagePanel({
  usage,
}: {
  /** Loaded by the page, which also reads it for the attention list. */
  usage: {
    data: SubjectUsage[] | null | undefined;
    error: string;
    loading: boolean;
    reload: () => void;
  };
}) {
  const rows = [...(usage.data ?? [])].sort(
    (a, b) =>
      b.question_count - a.question_count ||
      a.subject_code.localeCompare(b.subject_code),
  );
  const busiest = Math.max(1, ...rows.map((row) => row.question_count));
  return (
    <section
      className="class-card lh-panel usage-panel"
      aria-labelledby="usage-title"
    >
      <div className="dashboard-section-heading">
        <div>
          <h2 id="usage-title">Mức sử dụng theo môn</h2>
          <p>Câu hỏi của học viên, nguồn trích dẫn và đánh giá câu trả lời</p>
        </div>
        <Link to="/admin/audit" className="dashboard-view-all">
          Nhật ký thao tác <ArrowRight size={14} aria-hidden="true" />
        </Link>
      </div>
      {usage.error ? (
        <ErrorNotice message={usage.error} retry={usage.reload} />
      ) : usage.loading ? (
        <SkeletonRows rows={3} />
      ) : rows.length === 0 ? (
        <p className="muted text-sm">Chưa có môn học nào.</p>
      ) : (
        <div className="usage-table-wrap">
          <table className="usage-table">
            <thead>
              <tr>
                <th scope="col">Môn</th>
                <th scope="col">Câu hỏi</th>
                <th scope="col">Có nguồn</th>
                <th scope="col">Hữu ích</th>
                <th scope="col">Tài liệu</th>
                <th scope="col">Bộ ôn tập</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const sourced = percent(
                  row.sourced_answer_count,
                  row.answer_count,
                );
                const rated = row.helpful_count + row.unhelpful_count;
                const helpful = percent(row.helpful_count, rated);
                return (
                  <tr key={row.subject_id}>
                    <th scope="row">
                      <span className="usage-code">{row.subject_code}</span>
                      <span className="usage-name">{row.subject_name}</span>
                    </th>
                    <td>
                      <span className="usage-bar" aria-hidden="true">
                        <span
                          style={{
                            width: `${(row.question_count / busiest) * 100}%`,
                          }}
                        />
                      </span>
                      {row.question_count}
                    </td>
                    <td>{sourced === null ? "–" : `${sourced}%`}</td>
                    <td
                      title={
                        rated
                          ? `${row.helpful_count}/${rated} đánh giá`
                          : undefined
                      }
                    >
                      {helpful === null ? "–" : `${helpful}%`}
                    </td>
                    <td>
                      {row.document_count}
                      {row.failed_count > 0 && (
                        <span className="usage-failed">
                          {` · ${row.failed_count} lỗi`}
                        </span>
                      )}
                    </td>
                    <td>{row.study_set_count}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
