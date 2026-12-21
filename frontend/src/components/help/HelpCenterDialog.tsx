import * as Dialog from "@radix-ui/react-dialog";
import {
  ArrowUpRight,
  BookOpen,
  ChevronRight,
  FileText,
  GraduationCap,
  HelpCircle,
  Keyboard,
  Library,
  Search,
  ShieldCheck,
  Sparkles,
  X,
  type LucideIcon,
} from "lucide-react";
import {
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type RefObject,
} from "react";
import { Link } from "react-router-dom";
import type { User } from "../../types/domain";
import { useWorkspaceAnswerLanguage } from "../../contexts/AnswerLanguageContext";
import { roleHome, roleLabel } from "../../utils/roles";
import { UserAvatar } from "../account/UserAvatar";
import {
  fold,
  sectionsFor,
  type HelpItem,
  type HelpSection,
  type HelpSectionId,
} from "./helpContent";
import "./help-center.css";

const ICONS: Record<HelpSectionId, LucideIcon> = {
  quickstart: BookOpen,
  ask: Sparkles,
  documents: FileText,
  study: GraduationCap,
  shortcuts: Keyboard,
  privacy: ShieldCheck,
  faq: HelpCircle,
};

const ROLE_EN = {
  ADMIN: "Administrator",
  LECTURER: "Lecturer",
  STUDENT: "Student",
};

/** Help notebook: index tabs on the left, one ruled page per topic, search across every line. */
export function HelpCenterDialog({
  open,
  onOpenChange,
  user,
  returnFocusRef,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  user: Pick<User, "full_name" | "role"> &
    Partial<Pick<User, "id" | "avatar_updated_at">>;
  returnFocusRef: RefObject<HTMLButtonElement | null>;
}) {
  const { answerLanguage } = useWorkspaceAnswerLanguage();
  const lang = answerLanguage === "en" ? "en" : "vi";
  const isEn = lang === "en";
  const [active, setActive] = useState<HelpSectionId>("quickstart");
  const [query, setQuery] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const tabRefs = useRef(new Map<HelpSectionId, HTMLButtonElement>());
  const uid = useId();

  const base = roleHome[user.role];
  const roleText = isEn ? ROLE_EN[user.role] : roleLabel[user.role];
  const sections = useMemo(() => sectionsFor(user.role), [user.role]);
  const current =
    sections.find((section) => section.id === active) ?? sections[0];

  const needle = fold(query.trim());
  const hits = useMemo(() => {
    if (!needle) return [];
    return sections.flatMap((section) =>
      section.items
        .filter((item) =>
          fold(
            `${item.title.vi} ${item.title.en} ${item.body.vi} ${item.body.en} ${section.tab.vi} ${section.tab.en} ${(item.keys ?? []).flat().join(" ")}`,
          ).includes(needle),
        )
        .map((item) => ({ section, item })),
    );
  }, [needle, sections]);
  const hitCount = (id: HelpSectionId) =>
    hits.filter((hit) => hit.section.id === id).length;

  const close = () => onOpenChange(false);
  const pick = (id: HelpSectionId) => {
    setActive(id);
    setQuery("");
  };

  function onTabKey(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const last = sections.length - 1;
    const next =
      event.key === "ArrowDown" || event.key === "ArrowRight"
        ? index === last
          ? 0
          : index + 1
        : event.key === "ArrowUp" || event.key === "ArrowLeft"
          ? index === 0
            ? last
            : index - 1
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? last
              : -1;
    if (next < 0) return;
    event.preventDefault();
    const id = sections[next].id;
    pick(id);
    tabRefs.current.get(id)?.focus();
  }

  const openLink = (item: HelpItem) =>
    item.to === undefined ? null : (
      <Link
        to={`${base}${item.to}`}
        className="help-open"
        aria-label={`${isEn ? "Open page" : "Mở trang"}: ${item.title[lang]}`}
        onClick={close}
      >
        <span>{isEn ? "Open page" : "Mở trang"}</span>
        <ArrowUpRight size={14} aria-hidden="true" />
      </Link>
    );

  const keycaps = (item: HelpItem) =>
    item.keys ? (
      <span className="help-keys">
        {item.keys.map((combo, index) => (
          <span key={combo.join("+")} className="help-combo">
            {index > 0 && <span className="help-or">/</span>}
            {combo.map((key, keyIndex) => (
              <span key={key} className="help-combo">
                {keyIndex > 0 && <span className="help-plus">+</span>}
                <kbd className="help-kbd">{key}</kbd>
              </span>
            ))}
          </span>
        ))}
      </span>
    ) : null;

  function renderSection(section: HelpSection) {
    const { items } = section;
    if (section.layout === "steps")
      return (
        <ol className="help-steps">
          {items.map((item, index) => (
            <li
              key={item.id}
              className="help-step"
              style={{ "--i": index } as CSSProperties}
            >
              <span className="help-step-no" aria-hidden="true">
                {index + 1}
              </span>
              <div className="help-step-text">
                <h3>{item.title[lang]}</h3>
                <p>{item.body[lang]}</p>
              </div>
              {openLink(item)}
            </li>
          ))}
        </ol>
      );
    if (section.layout === "keys")
      return (
        <ul className="help-keylist">
          {items.map((item) => (
            <li key={item.id}>
              <div>
                <h3>{item.title[lang]}</h3>
                <p>{item.body[lang]}</p>
              </div>
              {keycaps(item)}
            </li>
          ))}
        </ul>
      );
    if (section.layout === "faq")
      return (
        <div className="help-faq">
          {items.map((item, index) => (
            <details key={item.id} className="help-faq-item" open={index === 0}>
              <summary>
                <span>{item.title[lang]}</span>
                <ChevronRight
                  size={16}
                  className="help-faq-chevron"
                  aria-hidden="true"
                />
              </summary>
              <div className="help-faq-body">
                <p>{item.body[lang]}</p>
                {openLink(item)}
              </div>
            </details>
          ))}
        </div>
      );
    return (
      <ul className="help-cards">
        {items.map((item, index) => (
          <li
            key={item.id}
            className="help-card"
            style={{ "--i": index } as CSSProperties}
          >
            <h3>{item.title[lang]}</h3>
            <p>{item.body[lang]}</p>
            {(item.keys || item.to !== undefined) && (
              <div className="help-card-foot">
                {keycaps(item)}
                {openLink(item)}
              </div>
            )}
          </li>
        ))}
      </ul>
    );
  }

  const CurrentIcon = ICONS[current.id];
  const index = sections.indexOf(current);

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (!next) {
          setQuery("");
          setActive("quickstart");
        }
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="help-dialog-overlay" />
        <Dialog.Content
          data-no-translate="true"
          className="help-dialog"
          aria-label={isEn ? "Help Center" : "Trợ giúp"}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            searchRef.current?.focus();
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            returnFocusRef.current?.focus({ preventScroll: true });
          }}
        >
          <Dialog.Title className="sr-only">
            {isEn ? "Help Center" : "Trợ giúp"}
          </Dialog.Title>
          <Dialog.Description className="sr-only">
            {isEn
              ? "Guides for your role, keyboard shortcuts, privacy and common questions."
              : "Hướng dẫn theo vai trò, phím tắt, quyền riêng tư và câu hỏi thường gặp."}
          </Dialog.Description>

          <aside className="help-sidebar">
            <div className="help-cover">
              <span className="help-cover-label">
                {isEn ? "Handbook" : "Sổ tay hướng dẫn"}
              </span>
              <span className="help-cover-role">{roleText}</span>
            </div>

            <div className="help-search-wrap">
              <Search
                size={15}
                className="help-search-icon"
                aria-hidden="true"
              />
              <input
                ref={searchRef}
                type="search"
                className="help-search-input"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={isEn ? "Search help…" : "Tìm trong trợ giúp…"}
                aria-label={
                  isEn ? "Search help topics" : "Tìm kiếm mục trợ giúp"
                }
              />
            </div>

            <div
              className="help-nav"
              role="tablist"
              aria-orientation="vertical"
              aria-label={isEn ? "Help categories" : "Danh mục trợ giúp"}
            >
              {sections.map((section, sectionIndex) => {
                const Icon = ICONS[section.id];
                const selected = !needle && section.id === current.id;
                const count = needle ? hitCount(section.id) : 0;
                return (
                  <button
                    key={section.id}
                    ref={(node) => {
                      if (node) tabRefs.current.set(section.id, node);
                      else tabRefs.current.delete(section.id);
                    }}
                    type="button"
                    role="tab"
                    id={`${uid}-tab-${section.id}`}
                    aria-selected={selected}
                    aria-controls={`${uid}-panel`}
                    tabIndex={section.id === current.id ? 0 : -1}
                    data-tone={section.tone}
                    data-dim={needle && count === 0 ? "true" : undefined}
                    className="help-tab"
                    onClick={() => pick(section.id)}
                    onKeyDown={(event) => onTabKey(event, sectionIndex)}
                  >
                    <span className="help-tab-sticker" aria-hidden="true">
                      <Icon size={15} />
                    </span>
                    <span className="help-tab-label">{section.tab[lang]}</span>
                    {needle && count > 0 && (
                      <span className="help-tab-count">{count}</span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="help-sidebar-footer">
              <Link
                to={`${base}/documents`}
                className="help-footer-link"
                onClick={close}
              >
                <Library size={16} aria-hidden="true" />
                <span>
                  {isEn ? "Open document library" : "Mở thư viện tài liệu"}
                </span>
                <ChevronRight
                  size={14}
                  className="help-footer-chevron"
                  aria-hidden="true"
                />
              </Link>
              <div className="help-user-chip">
                <UserAvatar user={user} className="help-user-avatar" />
                <div className="help-user-meta">
                  <p className="help-user-name" title={user.full_name}>
                    {user.full_name}
                  </p>
                  <p className="help-user-role">{roleText}</p>
                </div>
              </div>
            </div>
          </aside>

          <div className="help-main">
            <Dialog.Close asChild>
              <button
                type="button"
                className="icon-button help-close-btn"
                aria-label={isEn ? "Close help" : "Đóng trợ giúp"}
              >
                <X size={18} aria-hidden="true" />
              </button>
            </Dialog.Close>

            <div
              className="help-main-scroll"
              id={`${uid}-panel`}
              role="tabpanel"
              aria-labelledby={needle ? undefined : `${uid}-tab-${current.id}`}
              aria-label={
                needle
                  ? isEn
                    ? "Search results"
                    : "Kết quả tìm kiếm"
                  : undefined
              }
            >
              {needle ? (
                <section className="help-page" key={`q-${needle}`}>
                  <header className="help-page-head">
                    <p className="help-eyebrow">
                      {isEn ? "Search" : "Tìm kiếm"}
                    </p>
                    <h2>
                      {hits.length > 0
                        ? isEn
                          ? `${hits.length} result${hits.length > 1 ? "s" : ""}`
                          : `${hits.length} kết quả`
                        : isEn
                          ? "Nothing found"
                          : "Không tìm thấy"}
                    </h2>
                    <p className="help-lead" aria-live="polite">
                      {hits.length > 0
                        ? isEn
                          ? `Lines that mention “${query.trim()}”.`
                          : `Những mục có nhắc đến “${query.trim()}”.`
                        : isEn
                          ? "Try another word, without accents works too."
                          : "Thử từ khác; gõ không dấu cũng được."}
                    </p>
                  </header>
                  {hits.length > 0 ? (
                    <ul className="help-hits">
                      {hits.map(({ section, item }) => (
                        <li
                          key={item.id}
                          className="help-card"
                          data-tone={section.tone}
                        >
                          <button
                            type="button"
                            className="help-hit-section"
                            onClick={() => pick(section.id)}
                          >
                            {section.tab[lang]}
                          </button>
                          <h3>{item.title[lang]}</h3>
                          <p>{item.body[lang]}</p>
                          {(item.keys || item.to !== undefined) && (
                            <div className="help-card-foot">
                              {keycaps(item)}
                              {openLink(item)}
                            </div>
                          )}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <button
                      type="button"
                      className="help-clear"
                      onClick={() => setQuery("")}
                    >
                      {isEn ? "Clear search" : "Xoá tìm kiếm"}
                    </button>
                  )}
                </section>
              ) : (
                <section
                  className="help-page"
                  key={current.id}
                  data-tone={current.tone}
                >
                  <header className="help-page-head">
                    <p className="help-eyebrow">
                      <span className="help-eyebrow-icon" aria-hidden="true">
                        <CurrentIcon size={14} />
                      </span>
                      {isEn ? "Page" : "Trang"} {index + 1}/{sections.length}
                    </p>
                    <h2>
                      <span className="help-hl">{current.heading[lang]}</span>
                    </h2>
                    <p className="help-lead">{current.lead[lang]}</p>
                  </header>
                  {renderSection(current)}
                </section>
              )}
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
