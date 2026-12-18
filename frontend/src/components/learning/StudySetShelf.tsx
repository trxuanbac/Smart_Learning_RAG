import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { studySetApi } from "../../api/learningApi";
import { useAsync } from "../../hooks/useAsync";
import { VerifyIcon } from "../icons/TopicIcons";
import "./learning.css";

/** Learner home: the newest study sets lecturers shared, and what to revisit. */
export function StudySetShelf({ base }: { base: string }) {
  const result = useAsync(() =>
    Promise.all([studySetApi.list(), studySetApi.progress()]),
  );
  // The shelf is a shortcut: stay quiet while loading or on failure.
  if (!result.data) return null;
  const [sets, progress] = result.data;
  if (sets.length === 0 && progress.attempt_count === 0) return null;
  return (
    <section className="shelf" aria-labelledby="shelf-title">
      <div className="desk-heading">
        <h2 id="shelf-title">Ôn tập</h2>
        <Link className="dashboard-view-all" to={`${base}/study`}>
          Mở góc ôn tập <ArrowRight size={14} aria-hidden="true" />
        </Link>
      </div>
      <div className="shelf-row">
        {progress.attempt_count > 0 && (
          <Link className="shelf-progress" to={`${base}/study`}>
            <span className="shelf-big">
              {progress.average_percent ?? "–"}
              <small>%</small>
            </span>
            <span>
              {`điểm trung bình qua ${progress.attempt_count} lượt`}
              {progress.review_items.length > 0 && (
                <>
                  {" · "}
                  <strong>{`${progress.review_items.length} câu cần ôn lại`}</strong>
                </>
              )}
            </span>
          </Link>
        )}
        {sets.slice(0, 3).map((set) => (
          <Link
            key={set.id}
            className="shelf-set"
            to={`${base}/study?set=${set.id}`}
          >
            <span className="shelf-set-top">
              <VerifyIcon size={16} />
              {set.subject_code}
            </span>
            <strong>{set.title}</strong>
            <span className="shelf-set-foot">
              {`${set.item_count} câu`}
              {set.created_by_name ? ` · ${set.created_by_name}` : ""}
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}
