import { operationsApi } from "../api/operationsApi";
import { useAsync } from "../hooks/useAsync";
import { PageHeader } from "../components/PageHeader";
import { Button } from "../components/ui/Button";
import { ErrorNotice, Loading } from "../components/ui/Feedback";
import "../components/operations.css";

const latency = (value: number | null) =>
  value === null
    ? "Chưa đo"
    : `${value.toLocaleString("vi-VN", { maximumFractionDigits: 2 })} ms`;

/** ADMIN-only process facts; restart and sample boundaries stay visible. */
export function OperationsPage() {
  const state = useAsync(() => operationsApi.metrics());
  const data = state.data;
  return (
    <>
      <PageHeader
        title="Vận hành hệ thống"
        description="Theo dõi lượt HTTP, thời gian phản hồi và lỗi trong tiến trình backend hiện tại."
        action={
          <Button
            variant="outline"
            disabled={state.loading}
            onClick={state.reload}
          >
            Làm mới thống kê
          </Button>
        }
      />
      {state.loading ? (
        <Loading label="Đang tải thống kê vận hành…" />
      ) : state.error ? (
        <ErrorNotice message={state.error} retry={state.reload} />
      ) : (
        data && (
          <section className="panel operations-panel">
            <h2>Hoạt động từ lần khởi động hiện tại</h2>
            <p className="muted text-sm mt-2">
              Bắt đầu {new Date(data.started_at).toLocaleString("vi-VN")}. Số
              liệu đặt lại khi backend khởi động lại; không phải lịch sử giám
              sát dài hạn.
            </p>
            <dl className="operations-counts">
              <div>
                <dt>Đã hoàn tất</dt>
                <dd>{data.completed_requests}</dd>
              </div>
              <div>
                <dt>Bị gián đoạn</dt>
                <dd>{data.aborted_requests}</dd>
              </div>
              <div>
                <dt>Đang xử lý</dt>
                <dd>{data.active_requests}</dd>
              </div>
            </dl>
            <p className="muted text-xs mb-3">
              P50/P95 tính trên tối đa {data.sample_limit_per_route} mẫu hoàn
              tất gần nhất của từng API. Thời gian bao gồm toàn bộ stream; lượt
              gián đoạn được ghi riêng. Số đang xử lý bao gồm lượt tải thống kê.
            </p>
            {data.routes.length ? (
              <div
                className="operations-table-scroll"
                tabIndex={0}
                role="region"
                aria-label="Thống kê API theo route"
              >
                <table>
                  <thead>
                    <tr>
                      <th>API</th>
                      <th>Lượt</th>
                      <th>HTTP</th>
                      <th>Gián đoạn</th>
                      <th>Mẫu</th>
                      <th>P50</th>
                      <th>P95</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.routes.map((row) => (
                      <tr key={`${row.method}:${row.route}`}>
                        <th scope="row">
                          <span className="muted">{row.method}</span>
                          <code>{row.route}</code>
                        </th>
                        <td>{row.requests}</td>
                        <td>
                          {Object.entries(row.statuses)
                            .map(([code, count]) => `${code}: ${count}`)
                            .join(" · ")}
                        </td>
                        <td>{row.aborted}</td>
                        <td>{row.latency_sample_count}</td>
                        <td>{latency(row.p50_latency_ms)}</td>
                        <td>{latency(row.p95_latency_ms)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="muted py-4">
                Chưa có lượt HTTP hoàn tất để thống kê. Thực hiện một thao tác
                rồi làm mới.
              </p>
            )}
          </section>
        )
      )}
    </>
  );
}
