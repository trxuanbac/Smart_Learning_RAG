import { useMemo, type CSSProperties, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { majorApi } from "../api/majorApi";
import { subjectApi } from "../api/subjectApi";
import type { Major, Subject } from "../types/domain";
import { useAsync } from "../hooks/useAsync";
import { useAuth } from "../contexts/AuthContext";
import { roleHome } from "../utils/roles";
import { toneOf } from "../utils/coverTone";
import { lean, settle } from "../utils/pointerLean";
import { EmptyState, ErrorNotice } from "../components/ui/Feedback";
import "./covers.css";
import "./subjects.css";
import "./majors.css";

/** One major as a hardcover book; the admin catalogue passes its own
 * actions to sit under the book instead of the link to its subjects. */
export function Book({
  major,
  subjects,
  index,
  href,
  actions,
}: {
  major: Major;
  subjects: Subject[];
  index: number;
  href?: string;
  actions?: ReactNode;
}) {
  return (
    <li className="mj-item" style={{ "--i": index } as CSSProperties}>
      <div className="mj-stage" onPointerMove={lean} onPointerLeave={settle}>
        <div className="mj-book" data-tone={toneOf(major.id)}>
          <div className="mj-face mj-front">
            <span className="mj-kicker">Ngành học</span>
            <span className="mj-code">{major.code}</span>
            <h3>{major.name}</h3>
            {major.description && (
              <p className="mj-desc">{major.description}</p>
            )}
            {subjects.length > 0 && (
              <ul className="mj-codes" aria-label="Môn trong ngành">
                {subjects.slice(0, 6).map((subject) => (
                  <li key={subject.id} title={subject.name}>
                    {subject.code}
                  </li>
                ))}
                {subjects.length > 6 && <li>+{subjects.length - 6}</li>}
              </ul>
            )}
            <span className="mj-count">
              {subjects.length
                ? `${subjects.length} môn học`
                : "Chưa có môn học"}
            </span>
          </div>
          <div
            className="mj-face mj-spine"
            data-label={`${major.code} · ${major.name}`}
            aria-hidden="true"
          />
          <div className="mj-face mj-edge" aria-hidden="true" />
          <div className="mj-face mj-top" aria-hidden="true" />
          <div className="mj-face mj-back" aria-hidden="true" />
        </div>
        <span className="mj-shadow" aria-hidden="true" />
      </div>
      {actions ??
        (href && (
          <Link className="mj-open" to={href}>
            Xem môn học <ArrowRight size={16} aria-hidden="true" />
          </Link>
        ))}
    </li>
  );
}

/** Read-only major navigation backed by the existing authorized catalog API. */
export function MajorsBrowserPage() {
  const majors = useAsync(() => majorApi.list());
  const subjects = useAsync(() =>
    typeof subjectApi?.list === "function"
      ? subjectApi.list().catch(() => [] as Subject[])
      : Promise.resolve([] as Subject[]),
  );
  const { currentUser } = useAuth();
  const base = roleHome[currentUser!.role];

  const byMajor = useMemo(() => {
    const map = new Map<string, Subject[]>();
    for (const subject of subjects.data ?? [])
      map.set(subject.major_id, [
        ...(map.get(subject.major_id) ?? []),
        subject,
      ]);
    return map;
  }, [subjects.data]);

  return (
    <>
      <header className="subject-hero">
        <div className="subject-hero-text">
          <p className="eyebrow">Danh mục học tập</p>
          <h1>
            Ngành <span className="subject-hl">học</span>
          </h1>
          <p className="subject-hero-lead">
            Chọn ngành để khám phá môn học và tài liệu được chia sẻ.
          </p>
        </div>
        <dl className="subject-tally">
          <div>
            <dt>Ngành học</dt>
            <dd>{majors.data?.length ?? 0}</dd>
          </div>
          <div>
            <dt>Môn học</dt>
            <dd>{subjects.data?.length ?? 0}</dd>
          </div>
        </dl>
      </header>
      {majors.loading && !majors.data ? (
        <ul className="mj-shelf" aria-hidden="true">
          {[0, 1, 2].map((index) => (
            <li key={index} className="mj-item mj-item-ghost">
              <div className="mj-stage">
                <div className="mj-book">
                  <div className="mj-face mj-front">
                    <span className="skeleton skeleton-line short" />
                    <span className="skeleton skeleton-line" />
                  </div>
                </div>
              </div>
            </li>
          ))}
        </ul>
      ) : majors.error ? (
        <ErrorNotice message={majors.error} retry={majors.reload} />
      ) : majors.data?.length ? (
        <ul className="mj-shelf" aria-label="Danh sách ngành học">
          {majors.data.map((major, index) => (
            <Book
              key={major.id}
              major={major}
              index={Math.min(index, 8)}
              subjects={byMajor.get(major.id) ?? []}
              href={`${base}/subjects?major_id=${encodeURIComponent(major.id)}`}
            />
          ))}
        </ul>
      ) : (
        <section className="panel">
          <EmptyState
            art="documents"
            title="Chưa có ngành học"
            description="Quản trị viên sẽ bổ sung danh mục ngành và môn học."
          />
        </section>
      )}
    </>
  );
}
