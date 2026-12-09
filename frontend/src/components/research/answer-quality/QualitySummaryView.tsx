import type { QualityMetrics } from "../../../api/answerQualityApi";
import { criterionLabels } from "./qualityForm";

const metricLabels: Record<string, string> = {
  ...criterionLabels,
  citation_precision: "Độ chính xác trích dẫn",
  citation_coverage: "Bao phủ trích dẫn",
  correct_refusal_rate: "Từ chối đúng ngoài phạm vi",
  incorrect_refusal_rate: "Từ chối sai trong phạm vi",
};

/** Display reported metrics and explicit denominators; missing values stay unscored. */
export function QualitySummaryView({
  title,
  metrics,
}: {
  title: string;
  metrics: QualityMetrics;
}) {
  const rows = Object.entries(metrics).filter(
    ([, metric]) => metric && typeof metric === "object" && "value" in metric,
  );
  return (
    <section className="quality-summary">
      <h4>{title}</h4>
      {!rows.length ? (
        <p className="muted text-sm">Chưa có đánh giá hợp lệ để tổng hợp.</p>
      ) : (
        <div
          className="table-scroll"
          role="region"
          aria-label={title}
          tabIndex={0}
        >
          <table>
            <thead>
              <tr>
                <th scope="col">Chỉ số</th>
                <th scope="col">Giá trị 0–1</th>
                <th scope="col">Tử số / mẫu số</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(([key, metric]) => (
                <tr key={key}>
                  <th scope="row">{metricLabels[key] ?? key}</th>
                  <td>
                    {metric.value === null
                      ? "Chưa chấm"
                      : metric.value.toLocaleString("vi-VN", {
                          maximumFractionDigits: 3,
                        })}
                  </td>
                  <td>
                    {metric.numerator ?? "—"} / {metric.denominator}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
