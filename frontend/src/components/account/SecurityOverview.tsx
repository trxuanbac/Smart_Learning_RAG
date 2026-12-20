import { Check, Minus } from "lucide-react";
import type { AccountCapabilities } from "../../api/authApi";
import { securityChecklist } from "../../utils/securityChecklist";

/**
 * A padlock that closes as the account is better protected, beside the
 * checklist it is computed from.
 */
export function SecurityOverview({
  capabilities,
}: {
  capabilities: AccountCapabilities;
}) {
  const items = securityChecklist(capabilities);
  const done = items.filter((item) => item.done).length;
  const ratio = done / items.length;
  const level = ratio === 1 ? "good" : ratio >= 0.5 ? "fair" : "low";
  const verdict = {
    good: "Được bảo vệ tốt",
    fair: "Khá an toàn",
    low: "Cần bổ sung",
  }[level];
  return (
    <section className="sec-overview" data-level={level}>
      <div className="sec-lock-stage" aria-hidden="true">
        <div className="sec-lock" style={{ ["--fill" as string]: ratio }}>
          <span className="sec-shackle" />
          <span className="sec-body">
            <span className="sec-ring">
              <span className="sec-ring-value">
                {done}/{items.length}
              </span>
            </span>
            <span className="sec-keyhole" />
          </span>
        </div>
        <span className="sec-floor" />
      </div>
      <div className="sec-summary">
        <p className="sec-kicker">Mức bảo vệ</p>
        <p className="sec-verdict">{verdict}</p>
        <p className="sr-only">{`Đạt ${done} trên ${items.length} mục.`}</p>
        <ul className="sec-checks">
          {items.map((item) => (
            <li key={item.label} data-done={item.done || undefined}>
              <span className="sec-check" aria-hidden="true">
                {item.done ? <Check size={13} /> : <Minus size={13} />}
              </span>
              <span>
                <strong>{item.label}</strong>
                <small>{item.hint}</small>
              </span>
              <span className="sr-only">
                {item.done ? "Đã đạt" : "Chưa đạt"}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
