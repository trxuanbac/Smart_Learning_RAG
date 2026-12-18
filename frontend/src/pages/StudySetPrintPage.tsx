import { Link, useParams, useSearchParams } from "react-router-dom";
import { Printer } from "lucide-react";
import { studySetApi } from "../api/learningApi";
import { useAsync } from "../hooks/useAsync";
import { Button, buttonClass } from "../components/ui/Button";
import { ErrorNotice, Loading } from "../components/ui/Feedback";
import { sourceLocation } from "../utils/documentFormat";
import { LEVEL_LABEL } from "../utils/studyTiming";
import "../components/learning/print.css";

const LETTERS = ["A", "B", "C", "D"];

/** A printable study set: the browser's print dialog saves it as PDF. The
 * student copy has a name line and no answers; the lecturer copy adds each
 * answer, explanation and cited page, then an answer key. */
export function StudySetPrintPage() {
  const { studySetId = "" } = useParams();
  const [params, setParams] = useSearchParams();
  const answers = params.get("answers") === "1";
  const set = useAsync(() => studySetApi.get(studySetId), [studySetId]);

  if (set.error) return <ErrorNotice message={set.error} retry={set.reload} />;
  if (!set.data) return <Loading label="Đang chuẩn bị bản in…" />;
  const data = set.data;
  const items = data.items ?? [];

  return (
    <div className="print-page">
      <div className="print-toolbar">
        <Link
          className={buttonClass("ghost")}
          to={`/lecturer/classes?subject_id=${data.subject_id}`}
        >
          Lớp của tôi
        </Link>
        <div className="segmented" aria-label="Bản in">
          <button
            type="button"
            aria-pressed={!answers}
            className={!answers ? "selected" : ""}
            onClick={() => setParams({})}
          >
            Đề cho học viên
          </button>
          <button
            type="button"
            aria-pressed={answers}
            className={answers ? "selected" : ""}
            onClick={() => setParams({ answers: "1" })}
          >
            Có đáp án
          </button>
        </div>
        <Button onClick={() => window.print()}>
          <Printer size={15} aria-hidden="true" /> In / Lưu PDF
        </Button>
      </div>
      <article className="print-sheet">
        <header>
          <h1>{data.title}</h1>
          <p>
            {`${data.subject_code} · ${data.subject_name}`}
            {data.time_limit_minutes
              ? ` · Thời gian: ${data.time_limit_minutes} phút`
              : ""}
            {` · ${items.length} câu`}
            {answers ? " · Bản có đáp án" : ""}
          </p>
          {data.description && (
            <p className="print-description">{data.description}</p>
          )}
          {!answers && (
            <p className="print-name">
              Họ và tên: ................................................ Lớp:
              ....................
            </p>
          )}
        </header>
        <ol className="print-questions">
          {items.map((item, number) => (
            <li key={item.id}>
              <p className="print-question">
                <strong>{`Câu ${number + 1}. `}</strong>
                {item.question}
              </p>
              <ol className="print-options">
                {item.options.map((option, index) => (
                  <li
                    key={index}
                    data-correct={
                      (answers && index === item.correct_index) || undefined
                    }
                  >
                    {`${LETTERS[index]}. ${option}`}
                  </li>
                ))}
              </ol>
              {answers && (
                <div className="print-answer">
                  <p>
                    <strong>{`Đáp án: ${LETTERS[item.correct_index]}`}</strong>
                    {item.level ? ` · Mức độ: ${LEVEL_LABEL[item.level]}` : ""}
                  </p>
                  {item.explanation && (
                    <p>{`Giải thích: ${item.explanation}`}</p>
                  )}
                  <p className="print-source">
                    {`Nguồn: ${item.source.document_name}, ${sourceLocation(item.source.document_name, item.source.page_number)}`}
                  </p>
                </div>
              )}
            </li>
          ))}
        </ol>
        {answers && items.length > 0 && (
          <section className="print-key">
            <h2>Bảng đáp án</h2>
            <p>
              {items
                .map(
                  (item, number) =>
                    `${number + 1}${LETTERS[item.correct_index]}`,
                )
                .join("   ")}
            </p>
          </section>
        )}
      </article>
    </div>
  );
}
