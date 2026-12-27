import { useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, BookOpen } from "lucide-react";
import { majorApi } from "../api/majorApi";
import { subjectApi } from "../api/subjectApi";
import type { Major, Subject } from "../types/domain";
import { useAsync } from "../hooks/useAsync";
import { useAuth } from "../contexts/AuthContext";
import { roleHome } from "../utils/roles";
import { toneOf } from "../utils/coverTone";
import { SemanticSearchIcon } from "../components/icons/TopicIcons";
import { CountUp } from "../components/ui/CountUp";
import { Button } from "../components/ui/Button";
import { EmptyState, ErrorNotice } from "../components/ui/Feedback";
import "./collections.css";
import "./covers.css";
import "./subjects.css";
import "./majors.css";

/** One major as a hardcover book on a shelf: stationary (never chases the
 * pointer), and its front cover swings open when clicked to reveal the
 * ruled curriculum page inside. */
export function Book({
  major,
  subjects,
  index,
  href,
  subjectHref,
  actions,
  opened: controlledOpened,
  onToggle,
}: {
  major: Major;
  subjects: Subject[];
  index: number;
  href?: string;
  subjectHref?: (subject: Subject) => string;
  actions?: ReactNode;
  opened?: boolean;
  onToggle?: () => void;
}) {
  const [uncontrolledOpened, setUncontrolledOpened] = useState(false);
  const opened =
    controlledOpened !== undefined ? controlledOpened : uncontrolledOpened;
  const toggle = () => {
    if (onToggle) onToggle();
    else setUncontrolledOpened((prev) => !prev);
  };
  return (
    <li
      className="mj-item"
      data-open={opened || undefined}
      style={{ "--i": index } as CSSProperties}
    >
      <div
        className="mj-stage"
        data-open={opened || undefined}
        role="button"
        tabIndex={0}
        aria-expanded={opened}
        aria-label={`${opened ? "Gấp" : "Mở"} sách ngành ${major.name}`}
        onClick={toggle}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            toggle();
          } else if (event.key === "Escape" && opened) {
            event.preventDefault();
            toggle();
          }
        }}
      >
        <div className="mj-book" data-tone={toneOf(major.id)}>
          {/* Inside ruled textbook page revealed when the front cover opens */}
          <div className="mj-face mj-page-sheet">
            <span className="mj-ribbon" aria-hidden="true" />
            <span className="mj-page-head">Mục lục học phần</span>
            {major.description && (
              <p className="mj-desc">{major.description}</p>
            )}
            {subjects.length > 0 ? (
              <ul className="mj-codes" aria-label="Môn trong ngành">
                {subjects.slice(0, 5).map((subject) => {
                  const to = subjectHref?.(subject);
                  const content = (
                    <>
                      <span className="mj-sub-code">{subject.code}</span>
                      <span className="mj-sub-name">{subject.name}</span>
                      {to && (
                        <ArrowRight
                          size={12}
                          className="mj-sub-arrow"
                          aria-hidden="true"
                        />
                      )}
                    </>
                  );
                  return (
                    <li
                      key={subject.id}
                      className={to ? "mj-code-item-link" : undefined}
                    >
                      {to ? (
                        <Link
                          className="mj-sub-link"
                          to={to}
                          tabIndex={opened ? 0 : -1}
                          title={`${subject.code} · ${subject.name}`}
                          onClick={(event) => event.stopPropagation()}
                          onKeyDown={(event) => event.stopPropagation()}
                        >
                          {content}
                        </Link>
                      ) : (
                        <div
                          className="mj-sub-static"
                          title={`${subject.code} · ${subject.name}`}
                        >
                          {content}
                        </div>
                      )}
                    </li>
                  );
                })}
                {subjects.length > 5 && (
                  <li className="mj-sub-more">
                    {href ? (
                      <Link
                        className="mj-sub-more-link"
                        to={href}
                        tabIndex={opened ? 0 : -1}
                        onClick={(event) => event.stopPropagation()}
                        onKeyDown={(event) => event.stopPropagation()}
                      >
                        {`+${subjects.length - 5} môn`}
                      </Link>
                    ) : (
                      `+${subjects.length - 5} môn`
                    )}
                  </li>
                )}
              </ul>
            ) : (
              <p className="mj-empty-note">Chưa gắn học phần vào ngành này.</p>
            )}
            <span className="mj-page-foot" aria-hidden="true">
              Bấm để gấp sách
            </span>
          </div>

          {/* Hinged hardcover leaf (front cover outside + endpaper bookplate inside) */}
          <div className="mj-cover">
            <div className="mj-face mj-front">
              <span className="mj-kicker">Ngành học</span>
              <span className="mj-code">{major.code}</span>
              <h3>{major.name}</h3>
              <span className="mj-front-hint" aria-hidden="true">
                Bấm để mở sách
              </span>
              <span className="mj-count">
                <BookOpen size={13} aria-hidden="true" />
                {subjects.length
                  ? `${subjects.length} môn học`
                  : "Chưa có môn học"}
              </span>
            </div>
            <div className="mj-face mj-cover-inside" aria-hidden="true">
              <div className="mj-exlibris">
                <span>EX LIBRIS</span>
                <strong>{major.code}</strong>
                <small>Smart Learning RAG</small>
              </div>
            </div>
          </div>

          {/* Book spine, paper page edges, and back board */}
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
  const [search, setSearch] = useState("");
  const [openedId, setOpenedId] = useState<string | null>(null);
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

  const filteredMajors = useMemo(() => {
    const list = majors.data ?? [];
    const needle = search.trim().toLocaleLowerCase("vi");
    if (!needle) return list;
    return list.filter((major) => {
      const majorSubjects = byMajor.get(major.id) ?? [];
      const haystack = [
        major.code,
        major.name,
        major.description ?? "",
        ...majorSubjects.flatMap((s) => [s.code, s.name]),
      ]
        .join(" ")
        .toLocaleLowerCase("vi");
      return haystack.includes(needle);
    });
  }, [majors.data, byMajor, search]);

  return (
    <div className="mj-page">
      <header className="subject-hero">
        <div className="subject-hero-text">
          <p className="eyebrow">Danh mục học tập</p>
          <h1>
            <span className="subject-hl">Ngành học</span>
          </h1>
          <p className="subject-hero-lead">
            Chọn ngành để khám phá môn học và tài liệu được chia sẻ.
          </p>
        </div>
        <dl className="subject-tally">
          <div>
            <dt>Ngành học</dt>
            <dd>
              {majors.data ? <CountUp value={majors.data.length} /> : "–"}
            </dd>
          </div>
          <div>
            <dt>Môn học</dt>
            <dd>
              {subjects.data ? <CountUp value={subjects.data.length} /> : "–"}
            </dd>
          </div>
        </dl>
      </header>
      {(majors.data?.length ?? 0) > 1 && (
        <div className="mj-toolbar">
          <div className="collection-search mj-search ti-host">
            <SemanticSearchIcon size={18} />
            <input
              type="search"
              className="search-input"
              aria-label="Tìm ngành học"
              placeholder="Tìm ngành hoặc môn học…"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
          {search.trim() && (
            <span className="muted text-xs">
              {`${filteredMajors.length}/${majors.data?.length ?? 0} ngành phù hợp`}
            </span>
          )}
        </div>
      )}
      {majors.loading && !majors.data ? (
        <ul className="mj-shelf" aria-hidden="true">
          {[0, 1, 2].map((index) => (
            <li key={index} className="mj-item mj-item-ghost">
              <div className="mj-stage">
                <div className="mj-book">
                  <div className="mj-cover">
                    <div className="mj-face mj-front">
                      <span className="skeleton skeleton-line short" />
                      <span className="skeleton skeleton-line" />
                    </div>
                  </div>
                </div>
              </div>
            </li>
          ))}
        </ul>
      ) : majors.error ? (
        <ErrorNotice message={majors.error} retry={majors.reload} />
      ) : filteredMajors.length ? (
        <ul className="mj-shelf" aria-label="Danh sách ngành học">
          {filteredMajors.map((major, index) => (
            <Book
              key={major.id}
              major={major}
              index={Math.min(index, 8)}
              subjects={byMajor.get(major.id) ?? []}
              opened={openedId === major.id}
              onToggle={() =>
                setOpenedId((prev) => (prev === major.id ? null : major.id))
              }
              href={`${base}/subjects?major_id=${encodeURIComponent(major.id)}`}
              subjectHref={(subject) =>
                `${base}/subjects?major_id=${encodeURIComponent(major.id)}&subject_id=${encodeURIComponent(subject.id)}`
              }
            />
          ))}
        </ul>
      ) : majors.data?.length ? (
        <section className="panel">
          <EmptyState
            art="search"
            title="Không có ngành học phù hợp"
            description="Thử tìm theo mã ngành, tên ngành hoặc tên môn học khác."
          >
            <Button variant="outline" onClick={() => setSearch("")}>
              Xóa tìm kiếm
            </Button>
          </EmptyState>
        </section>
      ) : (
        <section className="panel">
          <EmptyState
            art="documents"
            title="Chưa có ngành học"
            description="Quản trị viên sẽ bổ sung danh mục ngành và môn học."
          />
        </section>
      )}
    </div>
  );
}
