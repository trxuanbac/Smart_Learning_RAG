import "./learning.css";

/** One series, so one colour and no legend; each bar has a tooltip and the
 * same numbers are available as a table. */
export function DailyChart({
  points,
  title = "Câu hỏi mỗi ngày",
}: {
  points: { day: string; count: number }[];
  title?: string;
}) {
  const peak = Math.max(1, ...points.map((point) => point.count));
  const total = points.reduce((sum, point) => sum + point.count, 0);
  // "05/12": built by hand so every browser shows the same day/month form.
  const label = (day: string) => {
    const [, month, date] = day.split("-");
    return `${date}/${month}`;
  };
  return (
    <figure className="day-chart">
      <figcaption>
        <span>{title}</span>
        <span className="muted">
          {`${points.length} ngày gần nhất · cao nhất ${peak === 1 && total === 0 ? 0 : peak}`}
        </span>
      </figcaption>
      <ol
        className="day-bars"
        aria-label={`Câu hỏi mỗi ngày trong ${points.length} ngày, tổng ${total}`}
      >
        {points.map((point) => (
          <li
            key={point.day}
            tabIndex={0}
            aria-label={`${label(point.day)}: ${point.count} câu hỏi`}
          >
            <span
              className="day-bar"
              data-empty={point.count === 0 || undefined}
              style={{
                height: `${Math.max(point.count ? 6 : 2, (point.count / peak) * 100)}%`,
              }}
            />
            <span className="day-tip" aria-hidden="true">
              {`${point.count} câu · ${label(point.day)}`}
            </span>
          </li>
        ))}
      </ol>
      <div className="day-axis" aria-hidden="true">
        <span>{points[0] && label(points[0].day)}</span>
        <span>Hôm nay</span>
      </div>
      <details className="day-table">
        <summary>Xem dạng bảng</summary>
        <table>
          <thead>
            <tr>
              <th scope="col">Ngày</th>
              <th scope="col">Câu hỏi</th>
            </tr>
          </thead>
          <tbody>
            {points
              .filter((point) => point.count > 0)
              .map((point) => (
                <tr key={point.day}>
                  <td>{label(point.day)}</td>
                  <td>{point.count}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
