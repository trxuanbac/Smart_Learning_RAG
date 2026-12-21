import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import {
  ChevronDown,
  RefreshCw,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import type {
  AdminDocumentQuery,
  AdminDocumentQueryUpdateOptions,
} from "../../hooks/useAdminDocumentQuery";
import type { Subject } from "../../types/domain";
import { statusLabel, visibilityLabel } from "../DocumentStatus";
import { Button } from "../ui/Button";
import { OwnerPicker } from "./OwnerPicker";
import { PaperSelect } from "../ui/PaperSelect";

export type SetAdminDocumentQuery = (
  patch: Partial<AdminDocumentQuery>,
  options?: AdminDocumentQueryUpdateOptions,
) => void;

export function useUrlSearch(
  value: string,
  context: string,
  commit: (value: string) => void,
) {
  const [draft, setDraft] = useState(value);
  const timer = useRef<number | undefined>(undefined);
  const commitRef = useRef(commit);
  commitRef.current = commit;
  useEffect(() => {
    window.clearTimeout(timer.current);
    setDraft(value);
    return () => window.clearTimeout(timer.current);
  }, [value, context]);
  function change(next: string) {
    setDraft(next);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(
      () => commitRef.current(next.trim()),
      350,
    );
  }
  return [draft, change] as const;
}

const tabs = [
  { value: "shared", label: "Dùng chung" },
  { value: "private", label: "Riêng tư" },
  { value: "mine", label: "Của tôi" },
] as const;
export function DocumentTabs({
  query,
  setQuery,
}: {
  query: AdminDocumentQuery;
  setQuery: SetAdminDocumentQuery;
}) {
  function move(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const direction =
      event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    const next =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? tabs.length - 1
          : direction
            ? (index + direction + tabs.length) % tabs.length
            : -1;
    if (next < 0) return;
    event.preventDefault();
    setQuery({ tab: tabs[next].value });
    globalThis.document
      .getElementById(`admin-document-tab-${tabs[next].value}`)
      ?.focus();
  }
  return (
    <div
      className="admin-doc-tabs"
      role="tablist"
      aria-label="Phạm vi tài liệu"
    >
      {tabs.map((tab, index) => (
        <button
          key={tab.value}
          type="button"
          role="tab"
          id={`admin-document-tab-${tab.value}`}
          aria-selected={query.tab === tab.value}
          aria-controls="admin-document-tabpanel"
          tabIndex={query.tab === tab.value ? 0 : -1}
          onKeyDown={(event) => move(event, index)}
          onClick={() => setQuery({ tab: tab.value })}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}

export function AdminDocumentToolbar({
  query,
  setQuery,
  subjects,
  selectedOwnerName,
  refreshing,
  onRefresh,
}: {
  query: AdminDocumentQuery;
  setQuery: SetAdminDocumentQuery;
  subjects: Subject[];
  selectedOwnerName?: string;
  refreshing: boolean;
  onRefresh: () => void;
}) {
  const [advanced, setAdvanced] = useState(false);
  const [search, setSearch] = useUrlSearch(
    query.q,
    JSON.stringify(query),
    (q) => setQuery({ q }, { replace: true }),
  );
  return (
    <>
      <div className="collection-toolbar admin-doc-toolbar">
        <div className="collection-search">
          <Search size={17} aria-hidden="true" />
          <label className="sr-only" htmlFor="admin-document-search">
            Tìm tài liệu
          </label>
          <input
            id="admin-document-search"
            className="search-input"
            type="search"
            maxLength={255}
            placeholder="Tìm theo tên tài liệu…"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <div className="collection-filters">
          {query.tab !== "mine" && (
            <OwnerPicker
              selectedId={query.uploader_id}
              selectedName={selectedOwnerName}
              onSelect={(uploader_id) => setQuery({ uploader_id })}
            />
          )}
          <label className="sr-only" htmlFor="admin-document-status">
            Lọc trạng thái
          </label>
          <PaperSelect
            id="admin-document-status"
            className="compact-select"
            value={query.processing_status}
            onChange={(event) =>
              setQuery({
                processing_status: event.target
                  .value as AdminDocumentQuery["processing_status"],
              })
            }
          >
            <option value="">Mọi trạng thái</option>
            {Object.entries(statusLabel).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </PaperSelect>
          <Button
            variant="outline"
            aria-expanded={advanced}
            aria-controls="admin-document-advanced"
            onClick={() => setAdvanced((value) => !value)}
          >
            <SlidersHorizontal size={15} aria-hidden="true" />
            Bộ lọc nâng cao
            <ChevronDown size={14} aria-hidden="true" />
          </Button>
          <Button
            variant="ghost"
            aria-label="Làm mới tài liệu"
            disabled={refreshing}
            onClick={onRefresh}
          >
            <RefreshCw size={16} aria-hidden="true" />
          </Button>
        </div>
      </div>
      {advanced && (
        <div id="admin-document-advanced" className="admin-doc-advanced">
          <label>
            Phạm vi chia sẻ
            <PaperSelect
              className="compact-select"
              value={query.tab === "private" ? "PRIVATE" : query.visibility}
              disabled={query.tab === "private"}
              onChange={(event) =>
                setQuery({
                  visibility: event.target
                    .value as AdminDocumentQuery["visibility"],
                })
              }
            >
              {query.tab !== "private" && (
                <option value="">Mọi phạm vi trong tab</option>
              )}
              {Object.entries(visibilityLabel)
                .filter(
                  ([value]) => query.tab !== "shared" || value !== "PRIVATE",
                )
                .map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
            </PaperSelect>
          </label>
          <label>
            Môn học
            <PaperSelect
              className="compact-select"
              value={query.subject_id}
              disabled={query.tab === "private"}
              onChange={(event) => setQuery({ subject_id: event.target.value })}
            >
              <option value="">
                {query.tab === "private"
                  ? "Tài liệu riêng tư không gắn môn học"
                  : "Tất cả môn học"}
              </option>
              {query.tab !== "private" &&
                subjects.map((subject) => (
                  <option key={subject.id} value={subject.id}>
                    {subject.code} · {subject.name}
                  </option>
                ))}
            </PaperSelect>
          </label>
          <label>
            Loại tệp
            <PaperSelect
              className="compact-select"
              value={query.file_type}
              onChange={(event) =>
                setQuery({
                  file_type: event.target
                    .value as AdminDocumentQuery["file_type"],
                })
              }
            >
              <option value="">PDF và Word</option>
              <option value="PDF">PDF</option>
              <option value="DOC">DOC</option>
              <option value="DOCX">DOCX</option>
            </PaperSelect>
          </label>
          <label>
            Tải lên từ ngày (giờ Việt Nam)
            <input
              type="date"
              value={query.date_from}
              max={query.date_to || undefined}
              onChange={(event) => setQuery({ date_from: event.target.value })}
            />
          </label>
          <label>
            Tải lên đến ngày (giờ Việt Nam)
            <input
              type="date"
              value={query.date_to}
              min={query.date_from || undefined}
              onChange={(event) => setQuery({ date_to: event.target.value })}
            />
          </label>
          <p className="admin-doc-date-hint">
            Khoảng ngày bao gồm cả ngày đầu và ngày cuối, theo giờ Việt Nam
            (UTC+7).
          </p>
        </div>
      )}
    </>
  );
}

export function FilterChips({
  query,
  setQuery,
  clearFilters,
  subjects,
  selectedOwnerName,
}: {
  query: AdminDocumentQuery;
  setQuery: SetAdminDocumentQuery;
  clearFilters: () => void;
  subjects: Subject[];
  selectedOwnerName?: string;
}) {
  const chips: { key: keyof AdminDocumentQuery; label: string }[] = [];
  if (query.q) chips.push({ key: "q", label: `Tên: ${query.q}` });
  if (query.uploader_id && query.tab !== "mine")
    chips.push({
      key: "uploader_id",
      label: `Người sở hữu: ${selectedOwnerName || query.uploader_id}`,
    });
  if (query.processing_status)
    chips.push({
      key: "processing_status",
      label: statusLabel[query.processing_status],
    });
  if (query.visibility && query.tab !== "private")
    chips.push({ key: "visibility", label: visibilityLabel[query.visibility] });
  if (query.subject_id)
    chips.push({
      key: "subject_id",
      label: `Môn: ${subjects.find((subject) => subject.id === query.subject_id)?.code || query.subject_id}`,
    });
  if (query.file_type) chips.push({ key: "file_type", label: query.file_type });
  if (query.date_from)
    chips.push({ key: "date_from", label: `Từ ${query.date_from}` });
  if (query.date_to)
    chips.push({ key: "date_to", label: `Đến ${query.date_to}` });
  if (!chips.length) return null;
  return (
    <div className="admin-doc-filter-chips" aria-label="Bộ lọc đang áp dụng">
      {chips.map((chip) => (
        <button
          type="button"
          key={chip.key}
          className="admin-doc-filter-chip"
          aria-label={`Bỏ lọc ${chip.label}`}
          onClick={() => setQuery({ [chip.key]: "" })}
        >
          <span>{chip.label}</span>
          <X size={13} aria-hidden="true" />
        </button>
      ))}
      <Button
        variant="ghost"
        onClick={clearFilters}
        aria-label="Xóa tất cả bộ lọc"
      >
        Xóa tất cả
      </Button>
    </div>
  );
}
