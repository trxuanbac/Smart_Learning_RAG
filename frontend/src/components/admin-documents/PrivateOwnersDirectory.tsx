import { useUrlSearch } from "../../hooks/useUrlSearch";
import { ChevronRight, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { SemanticSearchIcon } from "../icons/TopicIcons";
import { documentApi } from "../../api/documentApi";
import type { CollectionPage } from "../../api/page";
import type { PrivateDocumentOwner, User } from "../../types/domain";
import type { AdminDocumentQuery } from "../../hooks/useAdminDocumentQuery";
import { formatBytes } from "../../utils/format";
import { roleLabel } from "../../utils/roles";
import { PaginationControls } from "../PaginationControls";
import { Button } from "../ui/Button";
import { EmptyState, ErrorNotice, Loading, SkeletonRows } from "../ui/Feedback";
import { type SetAdminDocumentQuery } from "./AdminDocumentToolbar";

export function PrivateOwnersDirectory({
  tabs,
  query,
  setQuery,
  offset,
  limit,
  version,
  pageSizeControl,
}: {
  tabs?: ReactNode;
  query: AdminDocumentQuery;
  setQuery: SetAdminDocumentQuery;
  offset: number;
  limit: number;
  version: number;
  pageSizeControl?: ReactNode;
}) {
  const [search, setSearch] = useUrlSearch(
    query.owners_q,
    JSON.stringify(query),
    (owners_q) =>
      setQuery(
        { owners_q, owners_page: 1 },
        { replace: true, resetPage: false },
      ),
  );
  const key = JSON.stringify([query.owners_q, offset, limit]);
  const [reload, setReload] = useState(0);
  const setQueryRef = useRef(setQuery);
  setQueryRef.current = setQuery;
  const [result, setResult] = useState<{
    key: string;
    data?: CollectionPage<PrivateDocumentOwner>;
    loading: boolean;
    error: string;
  }>({ key: "", loading: true, error: "" });
  useEffect(() => {
    let current = true;
    const controller = new AbortController();
    setResult((previous) => ({
      key,
      data: previous.key === key ? previous.data : undefined,
      loading: true,
      error: "",
    }));
    void documentApi
      .privateOwnersPage({
        q: query.owners_q || undefined,
        offset,
        limit,
        signal: controller.signal,
      })
      .then((data) => {
        if (!current) return;
        if (offset > 0 && offset >= data.total) {
          setQueryRef.current(
            { owners_page: Math.max(1, Math.ceil(data.total / limit)) },
            { resetPage: false, replace: true },
          );
          return;
        }
        setResult({ key, data, loading: false, error: "" });
      })
      .catch((failure: unknown) => {
        if (current)
          setResult({
            key,
            loading: false,
            error:
              failure instanceof Error
                ? failure.message
                : "Không tải được danh sách người sở hữu.",
          });
      });
    return () => {
      current = false;
      controller.abort();
    };
  }, [key, query.owners_q, offset, limit, version, reload]);
  const current = result.key === key;
  const data = current ? result.data : undefined;
  const loading = !current || result.loading;
  return (
    <>
      <div className="collection-toolbar admin-doc-toolbar">
        {tabs}
        <div className="collection-search ti-host">
          <SemanticSearchIcon size={18} />
          <label className="sr-only" htmlFor="private-owners-search">
            Tìm người có tài liệu riêng tư
          </label>
          <input
            id="private-owners-search"
            type="search"
            className="search-input"
            maxLength={255}
            placeholder="Tìm tên hoặc email người sở hữu…"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <span className="collection-result-count">
          {data ? `${data.total} người sở hữu` : "Đang tải…"}
        </span>
      </div>
      <div
        id="admin-document-tabpanel"
        role="tabpanel"
        aria-labelledby={`admin-document-tab-${query.tab}`}
        tabIndex={0}
      >
        <div className="admin-doc-directory-heading">
          <h2>Người có tài liệu riêng tư</h2>
          <p className="muted">
            Chọn một người để xem tài liệu riêng tư của họ.
          </p>
        </div>
        {current && result.error ? (
          <ErrorNotice
            message={result.error}
            retry={() => setReload((value) => value + 1)}
          />
        ) : loading ? (
          <SkeletonRows rows={4} label="Đang tải người có tài liệu riêng tư…" />
        ) : data?.items.length ? (
          <ul className="admin-doc-owners-list">
            {data.items.map((owner, index) => (
              <li key={owner.uploader_id}>
                <button
                  type="button"
                  className="admin-doc-owner-record"
                  style={{ ["--i" as string]: Math.min(index, 8) }}
                  onClick={() => setQuery({ uploader_id: owner.uploader_id })}
                >
                  <span
                    className="admin-doc-directory-avatar"
                    data-role={owner.role}
                    aria-hidden="true"
                  >
                    {owner.full_name.slice(0, 1).toLocaleUpperCase("vi")}
                  </span>
                  <span className="admin-doc-owner-record-identity">
                    <strong>{owner.full_name}</strong>
                    <span>{owner.email}</span>
                    <small>
                      {roleLabel[owner.role]}
                      {!owner.is_active ? " · Đã khóa" : ""}
                    </small>
                  </span>
                  <span className="admin-doc-owner-record-stats">
                    <strong>{owner.document_count} tài liệu</strong>
                    <span>
                      {owner.storage_bytes === 0
                        ? "0 KB"
                        : formatBytes(owner.storage_bytes)}
                    </span>
                  </span>
                  <ChevronRight size={17} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState
            art={query.owners_q ? "search" : "documents"}
            title={
              query.owners_q
                ? "Không tìm thấy người sở hữu phù hợp"
                : "Chưa có tài liệu riêng tư"
            }
            description={
              query.owners_q
                ? "Thử tên hoặc địa chỉ email khác."
                : "Người đã tải tài liệu riêng tư lên sẽ xuất hiện tại đây."
            }
          >
            {query.owners_q && (
              <Button
                variant="outline"
                onClick={() =>
                  setQuery(
                    { owners_q: "", owners_page: 1 },
                    { resetPage: false },
                  )
                }
              >
                Xóa tìm kiếm
              </Button>
            )}
          </EmptyState>
        )}
        <div className="admin-doc-footer">
          <PaginationControls
            total={data?.total}
            offset={offset}
            limit={limit}
            loading={loading}
            onOffsetChange={(next) =>
              setQuery(
                { owners_page: Math.floor(next / limit) + 1 },
                { resetPage: false },
              )
            }
            noun="người sở hữu"
          />
          {pageSizeControl}
        </div>
      </div>
    </>
  );
}

export function PrivateOwnerHeader({
  owner,
  loading,
  error,
  onClear,
  onRetry,
}: {
  owner?: PrivateDocumentOwner;
  loading: boolean;
  error: string;
  onClear: () => void;
  onRetry: () => void;
}) {
  return (
    <div className="admin-doc-private-owner-header">
      {loading ? (
        <Loading label="Đang tải người sở hữu…" />
      ) : error ? (
        <ErrorNotice message={error} retry={onRetry} />
      ) : owner ? (
        <>
          <div className="admin-doc-private-owner-identity">
            <h2>{owner.full_name}</h2>
            <p>{owner.email}</p>
            <span className="muted">
              {roleLabel[owner.role]}
              {!owner.is_active ? " · Đã khóa" : ""}
            </span>
          </div>
          <div className="admin-doc-private-owner-summary">
            <strong>
              {owner.document_count} tài liệu riêng tư ·{" "}
              {owner.storage_bytes === 0
                ? "0 KB"
                : formatBytes(owner.storage_bytes)}
            </strong>
            <span>
              Tổng của người này, gồm mọi trạng thái; độc lập với bộ lọc bên
              dưới.
            </span>
          </div>
        </>
      ) : null}
      <Button
        variant="outline"
        onClick={onClear}
        aria-label="Bỏ chọn người sở hữu"
      >
        <X size={14} aria-hidden="true" />
        Đổi người sở hữu
      </Button>
    </div>
  );
}

export function SelectedOwnerHeader({
  owner,
  loading,
  error,
  onClear,
  onRetry,
}: {
  owner?: User;
  loading: boolean;
  error: string;
  onClear: () => void;
  onRetry: () => void;
}) {
  return (
    <section
      className="admin-doc-private-owner-header"
      aria-label="Người sở hữu đã chọn"
    >
      {loading ? (
        <Loading label="Đang tải người sở hữu…" />
      ) : error ? (
        <ErrorNotice message={error} retry={onRetry} />
      ) : owner ? (
        <div className="admin-doc-private-owner-identity">
          <h2>{owner.full_name}</h2>
          <p>{owner.email}</p>
          <span className="muted">
            {roleLabel[owner.role]}
            {!owner.is_active ? " · Đã khóa" : ""}
          </span>
        </div>
      ) : null}
      <Button
        variant="outline"
        onClick={onClear}
        aria-label="Bỏ chọn người sở hữu"
      >
        <X size={14} aria-hidden="true" />
        Bỏ chọn
      </Button>
    </section>
  );
}
