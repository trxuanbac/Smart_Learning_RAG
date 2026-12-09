import { useEffect, useId, useState } from "react";
import { RefreshCw } from "lucide-react";
import {
  operationsApi,
  type AccountUsage,
  type UsageAllowance,
} from "../api/operationsApi";
import { Button } from "./ui/Button";
import { ErrorNotice, Loading } from "./ui/Feedback";
import "./account-usage.css";

function megabytes(value: number): string {
  const converted = value / 1048576;
  if (converted > 0 && converted < 0.01) return "< 0,01 MB";
  return `${converted.toLocaleString("vi-VN", { maximumFractionDigits: 2 })} MB`;
}

function amount(value: UsageAllowance, unit: string, storage: boolean): string {
  const used = storage ? megabytes(value.used) : `${value.used} ${unit}`;
  if (value.limit === null) return `${used} · Không giới hạn`;
  return storage
    ? `${used} / ${megabytes(value.limit)}`
    : `${value.used} / ${value.limit} ${unit}`;
}

/** Show an allowance as real values; the bounded bar is only a visual aid. */
function AllowanceRow({
  label,
  allowance,
  unit,
  storage = false,
  daily = false,
}: {
  label: string;
  allowance: UsageAllowance;
  unit: string;
  storage?: boolean;
  daily?: boolean;
}) {
  const exhausted = allowance.limit !== null && allowance.remaining === 0;
  const percentage =
    allowance.limit === null || allowance.limit <= 0
      ? 0
      : Math.min(100, Math.max(0, (allowance.used / allowance.limit) * 100));
  const description = amount(allowance, unit, storage);
  const remaining =
    allowance.remaining === null
      ? null
      : storage
        ? megabytes(allowance.remaining)
        : `${allowance.remaining} ${unit}`;
  return (
    <div className={`account-usage-row${exhausted ? " is-exhausted" : ""}`}>
      <div className="account-usage-row-heading">
        <span className="account-usage-label">{label}</span>
        <span className="account-usage-amount">{description}</span>
      </div>
      {allowance.limit !== null && (
        <>
          <div
            className="account-usage-track"
            role="progressbar"
            aria-label={label}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(percentage * 100) / 100}
            aria-valuetext={description}
          >
            <span style={{ width: `${percentage}%` }} />
          </div>
          <p className="account-usage-remaining">
            {exhausted
              ? daily
                ? "Đã dùng hết lượt hôm nay"
                : "Đã đạt hạn mức"
              : `Còn ${remaining}`}
          </p>
        </>
      )}
    </div>
  );
}

/** Show only server-reported own usage; never estimate tokens or billing. */
export function AccountUsagePanel({ accountId }: { accountId: string }) {
  const titleId = useId();
  const [data, setData] = useState<AccountUsage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setData(null);
    setLoading(true);
    setError("");
    void operationsApi
      .usage(controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setData(value);
      })
      .catch((failure: unknown) => {
        if (!controller.signal.aborted)
          setError(
            failure instanceof Error
              ? failure.message
              : "Không tải được hạn mức.",
          );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [accountId, revision]);

  return (
    <section className="account-usage" aria-labelledby={titleId}>
      <header className="account-usage-heading">
        <div>
          <h2 id={titleId}>Mức sử dụng</h2>
          <p>Theo dõi lượt hỏi và tài liệu của bạn.</p>
        </div>
        <Button
          variant="ghost"
          className="account-usage-refresh"
          disabled={loading}
          onClick={() => setRevision((value) => value + 1)}
        >
          <RefreshCw size={14} aria-hidden="true" />
          Làm mới
        </Button>
      </header>
      {loading ? (
        <Loading label="Đang tải hạn mức…" />
      ) : error ? (
        <ErrorNotice
          message={error}
          retry={() => setRevision((value) => value + 1)}
        />
      ) : (
        data &&
        (data.enabled ? (
          <>
            <section
              className="account-usage-group"
              aria-label="Hoạt động hôm nay"
            >
              <h3>Hoạt động hôm nay</h3>
              <p className="account-usage-description">
                Lượt tóm tắt cũng được tính vào lượt hỏi.
              </p>
              <AllowanceRow
                label="Lượt hỏi hôm nay"
                allowance={data.chats}
                unit="lượt"
                daily
              />
              <AllowanceRow
                label="Trong đó tóm tắt"
                allowance={data.summaries}
                unit="lượt"
                daily
              />
              <p className="account-usage-reset">
                Làm mới lượt lúc{" "}
                {new Intl.DateTimeFormat("vi-VN", {
                  day: "2-digit",
                  month: "2-digit",
                  hour: "2-digit",
                  minute: "2-digit",
                  timeZoneName: "short",
                }).format(new Date(data.resets_at))}
                .
              </p>
            </section>
            <section
              className="account-usage-group"
              aria-label="Tài liệu & lưu trữ"
            >
              <h3>Tài liệu & lưu trữ</h3>
              <AllowanceRow
                label="Tài liệu đã lưu"
                allowance={data.documents}
                unit="tài liệu"
              />
              <AllowanceRow
                label="Dung lượng tài liệu đã lưu"
                allowance={data.storage_bytes}
                unit="MB"
                storage
              />
            </section>
            <details className="account-usage-details">
              <summary>Cách tính lượt và dung lượng</summary>
              <div>
                <p>
                  Lượt hỏi và tóm tắt đặt lại mỗi ngày lúc 00:00 UTC. Thời gian
                  phía trên được hiển thị theo múi giờ trên thiết bị.
                </p>
                <p>
                  Yêu cầu đã được tiếp nhận vẫn tính lượt nếu thất bại hoặc bị
                  dừng. Mỗi tài khoản xử lý một câu hỏi tại một thời điểm.
                </p>
                <p>
                  Giới hạn tài liệu và dung lượng không đặt lại mỗi ngày. Dung
                  lượng tính theo tệp PDF hoặc Word gốc lưu trên máy chủ.
                </p>
              </div>
            </details>
          </>
        ) : (
          <p className="account-usage-empty">
            Hạn mức thao tác hiện chưa bật. Không có số lượt hỏi được ghi nhận
            trong chế độ này.
          </p>
        ))
      )}
    </section>
  );
}
