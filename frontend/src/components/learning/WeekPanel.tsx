import { Link } from "react-router-dom";
import type { StudySet } from "../../api/learningApi";
import { dueLabel } from "../../utils/studyTiming";
import { weekAhead } from "../../utils/lecturerTasks";
import { SkeletonRows } from "../ui/Feedback";

/** The next seven days as a strip, with the study sets due on each day. */
export function WeekPanel({
  sets,
  now,
  linkTo,
  note,
}: {
  sets: StudySet[] | null;
  now: number;
  /** Where a due set opens: results for lecturers, the round for learners. */
  linkTo: (set: StudySet) => string;
  note: (set: StudySet) => string;
}) {
  const week = weekAhead(sets ?? [], now);
  const due = week.flatMap((day) => day.sets);
  const weekday = new Intl.DateTimeFormat("vi-VN", { weekday: "short" });
  return (
    <section className="class-card lh-panel" aria-labelledby="lh-week">
      <div className="lh-panel-head">
        <h2 id="lh-week">7 ngày tới</h2>
        <span className="muted text-xs">Hạn nộp bộ ôn tập</span>
      </div>
      <ol className="lh-week" aria-label="Hạn nộp trong 7 ngày tới">
        {week.map((day, index) => (
          <li
            key={day.key}
            data-today={index === 0 || undefined}
            data-due={day.sets.length > 0 || undefined}
            aria-label={`${weekday.format(day.date)} ${day.date.getDate()}/${day.date.getMonth() + 1}: ${day.sets.length} hạn nộp`}
          >
            <span className="lh-week-name">
              {index === 0 ? "Nay" : weekday.format(day.date)}
            </span>
            <span className="lh-week-date">{day.date.getDate()}</span>
            <span className="lh-week-dot" aria-hidden="true" />
          </li>
        ))}
      </ol>
      {!sets ? (
        <SkeletonRows rows={1} />
      ) : due.length === 0 ? (
        <p className="muted text-sm">
          Không có bộ ôn tập nào đến hạn trong tuần này.
        </p>
      ) : (
        <ul className="lh-due">
          {due.map((set) => (
            <li key={set.id}>
              <Link to={linkTo(set)}>
                <span className="lh-due-when">{dueLabel(set.due_at!)}</span>
                <span className="lh-due-title">{set.title}</span>
                <span className="muted text-xs">{note(set)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
