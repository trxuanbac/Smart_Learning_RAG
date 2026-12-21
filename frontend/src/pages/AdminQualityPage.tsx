import { useState } from "react";
import type { FormEvent } from "react";
import { adminQualityApi } from "../api/adminQualityApi";
import type {
  AdminQualitySnapshot,
  QualityDaily,
} from "../api/adminQualityApi";
import { Button } from "../components/ui/Button";
import { EmptyState, ErrorNotice, Loading } from "../components/ui/Feedback";
import { useAsync } from "../hooks/useAsync";
import "./admin-quality.css";
import "./subjects.css";
import "./admin-pages.css";

const count = (value: number | null) =>
  value === null ? "Chưa đo" : value.toLocaleString("vi-VN");
const percent = (value: number | null) =>
  value === null
    ? "Chưa đo"
    : `${(value * 100).toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%`;
const milliseconds = (value: number | null) =>
  value === null
    ? "Chưa đo"
    : `${value.toLocaleString("vi-VN", { maximumFractionDigits: 1 })} ms`;
const dayString = (date: Date) => date.toISOString().slice(0, 10);
const reasonLabels: Record<string, string> = {
  INCORRECT: "Câu trả lời sai",
  MISSING_CONTEXT: "Thiếu thông tin",
  WRONG_SOURCES: "Nguồn chưa đúng",
  UNCLEAR: "Chưa rõ ràng",
  OTHER: "Khác",
};

function Measure({
  label,
  value,
  note,
}: {
  label: string;
  value: string;
  note: string;
}) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{value}</dd>
      <span>{note}</span>
    </div>
  );
}

function DailyQualityChart({ daily }: { daily: QualityDaily[] }) {
  const maximum = Math.max(
    1,
    ...daily.map((row) => Math.max(row.answers, row.provider_requests)),
  );
  const active = daily.filter((row) => row.answers || row.provider_requests);
  return (
    <section
      className="panel quality-trend"
      aria-labelledby="quality-trend-title"
    >
      <div className="quality-section-heading">
        <h2 id="quality-trend-title">Hoạt động theo ngày</h2>
        <span className="muted text-xs">
          UTC · dữ liệu trong khoảng đã chọn
        </span>
      </div>
      <ul className="quality-legend">
        <li data-series="answer">Câu trả lời đã lưu</li>
        <li data-series="request">Lượt AI được quan sát</li>
        <li data-series="error">Lỗi AI</li>
      </ul>
      {active.length ? (
        <div className="quality-chart">
          {active.map((row) => (
            <div key={row.date} className="quality-chart-row">
              <time dateTime={row.date}>{row.date}</time>
              <div
                className="quality-chart-track"
                role="img"
                aria-label={`${row.date}: ${row.answers} câu trả lời, ${row.provider_requests} lượt AI, ${row.provider_failures} lỗi`}
              >
                <span
                  className="quality-chart-answer"
                  style={{ width: `${(row.answers / maximum) * 100}%` }}
                />
                <span
                  className="quality-chart-request"
                  style={{
                    width: `${(row.provider_requests / maximum) * 100}%`,
                  }}
                />
              </div>
              <span className="quality-chart-counts">
                {row.answers} · {row.provider_requests} ·{" "}
                <strong>{row.provider_failures}</strong>
              </span>
            </div>
          ))}
        </div>
      ) : (
        <p className="muted text-sm py-4">
          Chưa có câu trả lời hoặc lượt AI được đo trong khoảng này.
        </p>
      )}
      <p className="muted text-xs">
        Chỉ hiện ngày có hoạt động. Mỗi lượt AI có thể là một bước tạo, sửa
        trích dẫn hoặc tóm tắt.
      </p>
    </section>
  );
}

function QualityOverview({ data }: { data: AdminQualitySnapshot }) {
  const { answers, monitoring, tokens } = data;
  return (
    <div className="quality-content">
      <p className="muted text-sm">
        Toàn hệ thống: {count(data.system.users)} người dùng ·{" "}
        {count(data.system.documents)} tài liệu. Các số liệu bên dưới thuộc
        khoảng UTC đã chọn.
      </p>
      <section className="panel" aria-labelledby="quality-answer-title">
        <h2 id="quality-answer-title">Câu trả lời và phản hồi</h2>
        <dl className="quality-measures">
          <Measure
            label="Câu trả lời"
            value={count(answers.total)}
            note={`${count(data.questions)} câu hỏi đã lưu`}
          />
          <Measure
            label="Phản hồi hữu ích"
            value={percent(answers.helpful_rate)}
            note={`${answers.helpful}/${answers.rated} câu trả lời được phản hồi`}
          />
          <Measure
            label="Chưa hữu ích"
            value={count(answers.unhelpful)}
            note={`${answers.rated}/${answers.total} câu trả lời có phản hồi`}
          />
          <Measure
            label="Có trích dẫn xác thực"
            value={
              answers.citation_sample_count
                ? count(answers.cited_answers)
                : "Chưa đo"
            }
            note={`${answers.citation_sample_count} mẫu có kiểm tra trích dẫn`}
          />
          <Measure
            label="Có liên kết nguồn"
            value={count(answers.answers_with_sources)}
            note={`${answers.source_links} liên kết nguồn đã lưu`}
          />
          <Measure
            label="Thời gian trung bình"
            value={milliseconds(data.latency.average_ms)}
            note={`${data.latency.sample_count} câu trả lời có đo`}
          />
          <Measure
            label="P95 câu trả lời"
            value={milliseconds(data.latency.p95_ms)}
            note="P95 theo mẫu gần nhất thứ hạng"
          />
          <Measure
            label="Tài liệu xử lý thất bại"
            value={count(data.sources.failed_documents)}
            note="Tài liệu được tạo trong khoảng này"
          />
        </dl>
        {answers.total === 0 && (
          <EmptyState
            art="chart"
            title="Chưa có câu trả lời trong khoảng thời gian này"
            description="Chọn khoảng ngày khác hoặc quay lại sau khi có câu trả lời được lưu."
          />
        )}
        <p className="muted text-xs">
          Phản hồi là ý kiến hiện tại của chủ hội thoại, tính theo ngày tạo câu
          trả lời. Liên kết nguồn và trích dẫn không phải điểm chính xác nội
          dung.
        </p>
      </section>
      <DailyQualityChart daily={data.daily} />
      <section className="panel" aria-labelledby="quality-provider-title">
        <h2 id="quality-provider-title">Theo dõi nhà cung cấp AI</h2>
        {(monitoring.dropped_requests ?? 0) > 0 && (
          <p role="alert" className="quality-filter-error mt-3">
            {count(monitoring.dropped_requests ?? 0)} lượt AI vượt giới hạn ghi
            nhận trong {count(monitoring.truncated_generations ?? 0)} lượt tạo
            giao với khoảng đã chọn; chưa xác định ngày chính xác của các lượt
            thiếu. Token của các lượt thiếu chưa được tính.
          </p>
        )}
        {monitoring.retention.available === false && (
          <p role="alert" className="quality-filter-error mt-3">
            Nhật ký lượt tạo chưa lưu không khả dụng. Số lỗi và tỷ lệ lỗi dưới
            đây chỉ phản ánh các mẫu đọc được; chưa đủ để kết luận toàn hệ
            thống.
          </p>
        )}
        <dl className="quality-measures">
          <Measure
            label="Lượt AI quan sát"
            value={count(monitoring.request_count)}
            note={`${monitoring.success_count} thành công · ${monitoring.failure_count} lỗi`}
          />
          <Measure
            label="Tỷ lệ lỗi"
            value={percent(monitoring.error_rate)}
            note={`${monitoring.request_count} lượt có trạng thái`}
          />
          <Measure
            label="Input tokens"
            value={count(tokens.input_tokens)}
            note={`${tokens.input_sample_count} lượt có usage từ API`}
          />
          <Measure
            label="Output tokens"
            value={count(tokens.output_tokens)}
            note={`${tokens.output_sample_count} lượt có usage từ API`}
          />
        </dl>
        {monitoring.providers.length > 0 ? (
          <div
            className="quality-table-scroll"
            tabIndex={0}
            role="region"
            aria-label="Thống kê nhà cung cấp AI"
          >
            <table>
              <thead>
                <tr>
                  <th>Nhà cung cấp / Model</th>
                  <th>Lượt</th>
                  <th>Lỗi</th>
                  <th>Mẫu latency</th>
                  <th>Trung bình</th>
                  <th>P95</th>
                </tr>
              </thead>
              <tbody>
                {monitoring.providers.map((row) => (
                  <tr key={`${row.provider}:${row.model}`}>
                    <th scope="row">
                      <span className="muted">{row.provider}</span>
                      <code>{row.model}</code>
                    </th>
                    <td>{row.request_count}</td>
                    <td>{row.failure_count}</td>
                    <td>{row.latency.sample_count}</td>
                    <td>{milliseconds(row.latency.average_ms)}</td>
                    <td>{milliseconds(row.latency.p95_ms)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="muted text-sm py-4">
            Chưa có lượt gọi nhà cung cấp được quan sát. Tin nhắn cũ không được
            tự điền token hoặc latency.
          </p>
        )}
        {Object.keys(monitoring.errors).length > 0 && (
          <ul className="quality-reasons" aria-label="Nhóm lỗi AI">
            {Object.entries(monitoring.errors).map(([reason, total]) => (
              <li key={reason}>
                <code>{reason}</code>
                <strong>{total}</strong>
              </li>
            ))}
          </ul>
        )}
        <p className="muted text-xs mt-3">
          Đếm lượt adapter quan sát được; retry nội bộ của OpenAI SDK không có
          số đo riêng. Stream chỉ lấy usage tích lũy cuối, mỗi lượt tính một
          lần.
        </p>
      </section>
      <section className="panel" aria-labelledby="quality-coverage-title">
        <h2 id="quality-coverage-title">Phạm vi và dữ liệu chưa đo</h2>
        <dl className="quality-measures">
          <Measure
            label="Faithfulness"
            value={count(data.quality.faithfulness)}
            note={`${data.quality.sample_count} câu trả lời chat được chấm`}
          />
          <Measure
            label="Correctness"
            value={count(data.quality.correctness)}
            note="Điểm nghiên cứu tách riêng với chat"
          />
          <Measure
            label="Chi phí API (USD)"
            value={count(tokens.estimated_cost_usd)}
            note="Không có bảng giá đã xác minh"
          />
          <Measure
            label="Nhật ký lượt chưa lưu"
            value={count(monitoring.retention.retained_records)}
            note={
              monitoring.retention.available === false
                ? "Chưa xác định phạm vi lịch sử"
                : `Giữ tối đa ${monitoring.retention.record_limit} lượt tạo; đã loại ${count(monitoring.retention.dropped_records)}`
            }
          />
        </dl>
        {Object.keys(answers.feedback_reasons).length > 0 && (
          <>
            <h3 className="text-sm font-medium mt-3">Lý do chưa hữu ích</h3>
            <ul className="quality-reasons">
              {Object.entries(answers.feedback_reasons).map(
                ([reason, total]) => (
                  <li key={reason}>
                    <span>{reasonLabels[reason] || reason}</span>
                    <strong>{total}</strong>
                  </li>
                ),
              )}
            </ul>
          </>
        )}
        <p className="muted text-xs mt-3">
          Không hiển thị nội dung hội thoại, ghi chú phản hồi hoặc danh tính
          người dùng. Lượt tạo thất bại/chưa lưu có nhật ký riêng giới hạn dung
          lượng; thống kê không phải lịch sử kiểm toán đầy đủ. Tin nhắn cũ có
          thể chưa có số đo.
        </p>
        <p className="muted text-xs mt-3">
          Lượt AI tính theo thời điểm bắt đầu gọi, kể cả câu trả lời được lưu
          sau ngày kết thúc. Lượt đang xử lý xuất hiện sau khi hoàn tất. Mẫu
          lịch sử có timestamp từng lượt được đối chiếu riêng; thiếu metadata
          được giữ là chưa đo.
        </p>
      </section>
    </div>
  );
}

export function AdminQualityPage() {
  const [from, setFrom] = useState(() =>
    dayString(new Date(Date.now() - 29 * 86400000)),
  );
  const [through, setThrough] = useState(() => dayString(new Date()));
  const [bounds, setBounds] = useState(() => ({
    start: `${from}T00:00:00.000Z`,
    end: new Date(
      new Date(`${through}T00:00:00Z`).getTime() + 86400000,
    ).toISOString(),
  }));
  const [filterError, setFilterError] = useState("");
  const state = useAsync(
    () => adminQualityApi.snapshot(bounds.start, bounds.end),
    [bounds.start, bounds.end],
  );
  function apply(event: FormEvent) {
    event.preventDefault();
    const start = new Date(`${from}T00:00:00Z`);
    const end = new Date(new Date(`${through}T00:00:00Z`).getTime() + 86400000);
    const days = (end.getTime() - start.getTime()) / 86400000;
    if (!Number.isFinite(days) || days <= 0 || days > 366) {
      setFilterError("Chọn khoảng ngày tăng dần, tối đa 366 ngày.");
      return;
    }
    setFilterError("");
    setBounds({ start: start.toISOString(), end: end.toISOString() });
  }
  return (
    <div className="quality-page">
      <header className="subject-hero">
        <div className="subject-hero-text">
          <p className="eyebrow">NGHIÊN CỨU</p>
          <h1>
            <span className="subject-hl">Chất lượng AI</span>
          </h1>
          <p className="subject-hero-lead">
            Phản hồi, trích dẫn và số đo từ các lượt gọi AI thực tế.
          </p>
        </div>
        <Button
          variant="outline"
          disabled={state.loading}
          onClick={state.reload}
        >
          Làm mới
        </Button>
      </header>
      <form className="quality-filters panel" onSubmit={apply}>
        <label htmlFor="quality-from">
          Từ ngày (UTC)
          <input
            id="quality-from"
            type="date"
            value={from}
            required
            onChange={(event) => setFrom(event.target.value)}
            aria-describedby={filterError ? "quality-filter-error" : undefined}
          />
        </label>
        <label htmlFor="quality-through">
          Đến hết ngày (UTC)
          <input
            id="quality-through"
            type="date"
            value={through}
            required
            onChange={(event) => setThrough(event.target.value)}
            aria-describedby={filterError ? "quality-filter-error" : undefined}
          />
        </label>
        <Button type="submit" disabled={state.loading}>
          Áp dụng
        </Button>
        {filterError && (
          <p
            id="quality-filter-error"
            role="alert"
            className="quality-filter-error"
          >
            {filterError}
          </p>
        )}
      </form>
      <div className="quality-state" aria-busy={state.loading}>
        {state.loading ? (
          <Loading label="Đang tải chất lượng AI…" />
        ) : state.error ? (
          <ErrorNotice message={state.error} retry={state.reload} />
        ) : (
          state.data && <QualityOverview data={state.data} />
        )}
      </div>
    </div>
  );
}
