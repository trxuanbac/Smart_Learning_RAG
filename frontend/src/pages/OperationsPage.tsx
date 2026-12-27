import { operationsApi } from "../api/operationsApi";
import { useAsync } from "../hooks/useAsync";
import { Button } from "../components/ui/Button";
import { CountUp } from "../components/ui/CountUp";
import { ErrorNotice, Loading } from "../components/ui/Feedback";
import "../components/operations.css";
import "./subjects.css";
import "./admin-pages.css";
import type { CSSProperties } from "react";

/** Over a second at P95 reads as slow for an interactive API. */
const SLOW_MS = 1000;

const statusTone = (code: string) =>
  code.startsWith("5") ? "bad" : code.startsWith("4") ? "warn" : "ok";

const latency = (value: number | null) =>
  value === null
    ? "Chưa đo"
    : `${value.toLocaleString("vi-VN", { maximumFractionDigits: 2 })} ms`;

/** ADMIN-only process facts; restart and sample boundaries stay visible. */
export function OperationsPage() {
  const state = useAsync(() => operationsApi.metrics());
  const data = state.data;
  const maxLatency = Math.max(
    1,
    ...(data?.routes ?? []).map((row) => row.p95_latency_ms ?? 0),
  );
  const slow = (data?.routes ?? []).filter(
    (row) => (row.p95_latency_ms ?? 0) > SLOW_MS,
  ).length;
  const bar = (value: number | null, kind: "p50" | "p95") => (
    <span
      className="ops-latency"
      data-kind={kind}
      data-slow={kind === "p95" && (value ?? 0) > SLOW_MS ? "" : undefined}
    >
      <span>{latency(value)}</span>
      {value !== null && (
        <span className="ops-bar" aria-hidden="true">
          <span
            style={
              {
                "--w": `${Math.max(3, (value / maxLatency) * 100)}%`,
              } as CSSProperties
            }
          />
        </span>
      )}
    </span>
  );
  return (
    <div className="ops-page">
      <header className="subject-hero">
        <div className="subject-hero-text">
          <p className="eyebrow">NGHIÊN CỨU</p>
          <h1>
            <span className="subject-hl">Vận hành hệ thống</span>
          </h1>
          <p className="subject-hero-lead">
            Theo dõi lượt HTTP, thời gian phản hồi và lỗi trong tiến trình
            backend hiện tại.
          </p>
        </div>
        <div className="ops-hero-side">
          {data && (
            <dl className="subject-tally">
              <div>
                <dt>Đã hoàn tất</dt>
                <dd>
                  <CountUp value={data.completed_requests} />
                </dd>
              </div>
              <div data-hot={data.aborted_requests ? "" : undefined}>
                <dt>Bị gián đoạn</dt>
                <dd>
                  <CountUp value={data.aborted_requests} />
                </dd>
              </div>
              <div>
                <dt>Đang xử lý</dt>
                <dd>
                  <CountUp value={data.active_requests} />
                </dd>
              </div>
            </dl>
          )}
          <Button
            variant="outline"
            disabled={state.loading}
            onClick={state.reload}
          >
            Làm mới thống kê
          </Button>
        </div>
      </header>
      {state.loading ? (
        <Loading label="Đang tải thống kê vận hành…" />
      ) : state.error ? (
        <ErrorNotice message={state.error} retry={state.reload} />
      ) : (
        data && (
          <section className="panel operations-panel ops-panel">
            <div className="ops-panel-head">
              <div>
                <h2>Hoạt động từ lần khởi động hiện tại</h2>
                <p className="muted text-sm mt-2">
                  Bắt đầu {new Date(data.started_at).toLocaleString("vi-VN")}.
                  Số liệu đặt lại khi backend khởi động lại; không phải lịch sử
                  giám sát dài hạn.
                </p>
              </div>
              <p className="ops-slow" data-hot={slow ? "" : undefined}>
                <strong>{slow}</strong>
                <span>API có P95 trên 1 giây</span>
              </p>
            </div>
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
                      <tr
                        key={`${row.method}:${row.route}`}
                        data-slow={
                          (row.p95_latency_ms ?? 0) > SLOW_MS ? "" : undefined
                        }
                      >
                        <th scope="row">
                          <span className="ops-route">
                            <span
                              className="ops-method"
                              data-method={row.method}
                            >
                              {row.method}
                            </span>
                            <code>{row.route}</code>
                          </span>
                        </th>
                        <td className="ops-num">{row.requests}</td>
                        <td>
                          <span className="ops-codes">
                            {Object.entries(row.statuses).map(
                              ([code, count]) => (
                                <span
                                  key={code}
                                  className="ops-code"
                                  data-tone={statusTone(code)}
                                >
                                  {code}
                                  <small>×{count}</small>
                                </span>
                              ),
                            )}
                          </span>
                        </td>
                        <td
                          className="ops-num"
                          data-hot={row.aborted ? "" : undefined}
                        >
                          {row.aborted}
                        </td>
                        <td className="ops-num">{row.latency_sample_count}</td>
                        <td>{bar(row.p50_latency_ms, "p50")}</td>
                        <td>{bar(row.p95_latency_ms, "p95")}</td>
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
    </div>
  );
}
