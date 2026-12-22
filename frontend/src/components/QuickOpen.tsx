import * as Dialog from "@radix-ui/react-dialog";
import {
  BookOpen,
  CornerDownLeft,
  FileText,
  Search,
  Compass,
} from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { documentApi } from "../api/documentApi";
import { subjectApi } from "../api/subjectApi";
import { useDebouncedValue } from "../hooks/useCollectionPage";
import type { Document, Subject } from "../types/domain";
import "./quick-open.css";

const isMac =
  typeof navigator !== "undefined" &&
  /Mac|iPhone|iPad/.test(navigator.platform);

export interface QuickOpenPage {
  label: string;
  to: string;
}

type Kind = "page" | "subject" | "document";
interface Result {
  key: string;
  kind: Kind;
  label: string;
  hint?: string;
  to: string;
}

const GROUP_LABEL: Record<Kind, string> = {
  page: "Trang",
  subject: "Môn học",
  document: "Tài liệu",
};
const LIBRARY_LIMIT = 200;
const GROUP_ICON = { page: Compass, subject: BookOpen, document: FileText };

/**
 * Lowercase, strip Vietnamese diacritics and treat "-", "_", "." as spaces,
 * so "giai tich" finds both "Giải tích" and "giai-tich.pdf".
 */
function fold(text: string) {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/[\s._-]+/g, " ");
}

/**
 * ⌘K / Ctrl+K quick open: jump to a page, a subject's documents or a
 * document by name. Pages and subjects filter locally; documents use the
 * first page of up to 200 documents fetched on open, so accent-free typing
 * ("may" → "máy") works; larger libraries add the server search on top.
 */
export function QuickOpen({
  base,
  pages,
}: {
  base: string;
  pages: QuickOpenPage[];
}) {
  const navigate = useNavigate();
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [subjects, setSubjects] = useState<Subject[] | null>(null);
  const [library, setLibrary] = useState<{
    items: Document[];
    total: number;
  } | null>(null);
  const [searched, setSearched] = useState<Document[]>([]);
  const [loadingDocs, setLoadingDocs] = useState(false);
  const term = useDebouncedValue(query.trim(), 200);
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    function handle(event: KeyboardEvent) {
      if (
        (event.metaKey || event.ctrlKey) &&
        !event.altKey &&
        event.key.toLowerCase() === "k"
      ) {
        event.preventDefault();
        setOpen((value) => !value);
      }
    }
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, []);

  useEffect(() => {
    if (!open || subjects) return;
    let live = true;
    subjectApi
      .list()
      .then((rows) => live && setSubjects(rows))
      .catch(() => live && setSubjects([]));
    return () => {
      live = false;
    };
  }, [open, subjects]);

  // Refresh the local library each time the palette opens.
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    documentApi
      .listPage({ limit: LIBRARY_LIMIT, signal: controller.signal })
      .then((page) => setLibrary({ items: page.items, total: page.total }))
      .catch(() => {
        if (!controller.signal.aborted) setLibrary({ items: [], total: 0 });
      });
    return () => controller.abort();
  }, [open]);

  const partial = !!library && library.total > library.items.length;
  useEffect(() => {
    if (!open || !partial || term.length < 2) {
      setSearched([]);
      setLoadingDocs(false);
      return;
    }
    const controller = new AbortController();
    setLoadingDocs(true);
    documentApi
      .listPage({ q: term, limit: 6, signal: controller.signal })
      .then((page) => setSearched(page.items))
      .catch(() => {
        if (!controller.signal.aborted) setSearched([]);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingDocs(false);
      });
    return () => controller.abort();
  }, [open, partial, term]);

  const documents = useMemo(() => {
    const needle = fold(query.trim());
    if (!needle) return [];
    const local = (library?.items ?? []).filter((doc) =>
      fold(doc.file_name).includes(needle),
    );
    const seen = new Set(local.map((doc) => doc.id));
    return [...local, ...searched.filter((doc) => !seen.has(doc.id))].slice(
      0,
      8,
    );
  }, [library, query, searched]);

  const results = useMemo<Result[]>(() => {
    const needle = fold(query.trim());
    const match = (...texts: string[]) =>
      !needle || texts.some((text) => fold(text).includes(needle));
    const pageRows: Result[] = pages
      .filter((page) => match(page.label))
      .map((page) => ({
        key: `p:${page.to}`,
        kind: "page",
        label: page.label,
        to: page.to,
      }));
    const subjectRows: Result[] = (subjects ?? [])
      .filter((subject) => match(subject.code, subject.name))
      .slice(0, needle ? 6 : 4)
      .map((subject) => ({
        key: `s:${subject.id}`,
        kind: "subject",
        label: subject.name,
        hint: subject.code,
        to: `${base}/documents?subject_id=${encodeURIComponent(subject.id)}`,
      }));
    const subjectCode = new Map(
      (subjects ?? []).map((subject) => [subject.id, subject.code]),
    );
    const documentRows: Result[] = documents.map((doc) => ({
      key: `d:${doc.id}`,
      kind: "document",
      label: doc.file_name,
      hint: doc.subject_id
        ? subjectCode.get(doc.subject_id)
        : doc.visibility === "PRIVATE"
          ? "Riêng tư"
          : undefined,
      to: `${base}/documents?q=${encodeURIComponent(doc.file_name)}${
        doc.subject_id
          ? `&subject_id=${encodeURIComponent(doc.subject_id)}`
          : ""
      }`,
    }));
    return [...pageRows, ...subjectRows, ...documentRows];
  }, [base, documents, pages, query, subjects]);

  useEffect(() => setActive(0), [query, documents]);
  useEffect(() => {
    listRef.current
      ?.querySelector(`[data-index="${active}"]`)
      ?.scrollIntoView?.({ block: "nearest" });
  }, [active]);

  function change(next: boolean) {
    setOpen(next);
    if (!next) setQuery("");
  }

  function go(result: Result | undefined) {
    if (!result) return;
    change(false);
    navigate(result.to);
  }

  function onKeyDown(event: React.KeyboardEvent) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((index) => Math.min(index + 1, results.length - 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((index) => Math.max(index - 1, 0));
    } else if (event.key === "Enter") {
      event.preventDefault();
      go(results[active]);
    }
  }

  const optionId = (index: number) => `${listId}-o${index}`;
  let lastKind: Kind | null = null;

  return (
    <Dialog.Root open={open} onOpenChange={change}>
      <Dialog.Trigger asChild>
        <button
          type="button"
          className="quick-open-trigger"
          aria-label="Tìm nhanh"
          aria-keyshortcuts={isMac ? "Meta+K" : "Control+K"}
        >
          <Search size={15} aria-hidden="true" />
          <span className="quick-open-trigger-label">Tìm nhanh</span>
          <kbd aria-hidden="true">{isMac ? "⌘K" : "Ctrl K"}</kbd>
        </button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content
          className="dialog-content quick-open"
          aria-describedby={undefined}
        >
          <Dialog.Title className="sr-only">Tìm nhanh</Dialog.Title>
          <div className="quick-open-field">
            <Search size={18} aria-hidden="true" />
            <input
              autoFocus
              type="text"
              role="combobox"
              aria-expanded="true"
              aria-controls={listId}
              aria-autocomplete="list"
              aria-activedescendant={
                results.length ? optionId(active) : undefined
              }
              aria-label="Tìm trang, môn học hoặc tài liệu"
              placeholder="Tìm trang, môn học hoặc tài liệu…"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={onKeyDown}
            />
            <kbd aria-hidden="true">Esc</kbd>
          </div>
          <ul
            ref={listRef}
            id={listId}
            role="listbox"
            aria-label="Kết quả"
            className="quick-open-list"
          >
            {results.map((result, index) => {
              const heading = result.kind !== lastKind;
              lastKind = result.kind;
              const Icon = GROUP_ICON[result.kind];
              return (
                <li key={result.key} role="presentation">
                  {heading && (
                    <p className="quick-open-group" aria-hidden="true">
                      {GROUP_LABEL[result.kind]}
                    </p>
                  )}
                  <div
                    id={optionId(index)}
                    role="option"
                    aria-selected={index === active}
                    data-index={index}
                    data-kind={result.kind}
                    className="quick-open-option"
                    onMouseMove={() => setActive(index)}
                    onClick={() => go(result)}
                  >
                    <span className="quick-open-icon" aria-hidden="true">
                      <Icon size={15} />
                    </span>
                    <span className="quick-open-label">{result.label}</span>
                    {result.hint && (
                      <span className="quick-open-hint">{result.hint}</span>
                    )}
                    <CornerDownLeft
                      size={14}
                      className="quick-open-enter"
                      aria-hidden="true"
                    />
                  </div>
                </li>
              );
            })}
          </ul>
          {!results.length && (
            <p className="quick-open-empty" role="status">
              {loadingDocs ? "Đang tìm tài liệu…" : "Không có kết quả khớp."}
            </p>
          )}
          <p className="quick-open-foot" aria-hidden="true">
            <span>
              <kbd>↑</kbd>
              <kbd>↓</kbd> chọn
            </span>
            <span>
              <kbd>Enter</kbd> mở
            </span>
            <span className="quick-open-foot-note">
              {!query.trim()
                ? "Gõ tên để tìm cả tài liệu"
                : loadingDocs
                  ? "Đang tìm tài liệu…"
                  : `${documents.length} tài liệu khớp`}
            </span>
          </p>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
