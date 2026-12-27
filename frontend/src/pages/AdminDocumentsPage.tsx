import { useEffect, useRef, useState } from "react";
import { Plus, RefreshCw, Trash2, X } from "lucide-react";
import { UploadIcon } from "../components/icons/TopicIcons";
import { documentApi, type DocumentUploadResult } from "../api/documentApi";
import { ApiError } from "../api/http";
import { subjectApi } from "../api/subjectApi";
import { userApi } from "../api/userApi";
import { useAuth } from "../contexts/AuthContext";
import { useAdminDocumentQuery } from "../hooks/useAdminDocumentQuery";
import { useAsync } from "../hooks/useAsync";
import { useDocumentProcessing } from "../hooks/useDocumentProcessing";
import type {
  Document,
  DocumentVisibility,
  PrivateDocumentOwner,
  User,
} from "../types/domain";
import { saveBlob } from "../utils/format";
import { PaginationControls } from "../components/PaginationControls";
import { UploadDocumentForm } from "../components/UploadDocumentForm";
import { Button } from "../components/ui/Button";
import { ConfirmDialog } from "../components/ui/ConfirmDialog";
import { CountUp } from "../components/ui/CountUp";
import {
  EmptyState,
  ErrorNotice,
  SkeletonRows,
} from "../components/ui/Feedback";
import {
  AdminDocumentToolbar,
  DocumentTabs,
  FilterChips,
} from "../components/admin-documents/AdminDocumentToolbar";
import {
  PrivateOwnerHeader,
  PrivateOwnersDirectory,
  SelectedOwnerHeader,
} from "../components/admin-documents/PrivateOwnersDirectory";
import { AdminDocumentList } from "../components/admin-documents/AdminDocumentList";
import { DocumentDetailDrawer } from "../components/admin-documents/DocumentDetailDrawer";
import "./collections.css";
import "./subjects.css";
import "../components/admin-documents/admin-documents.css";
import "./document-ledger.css";
import { useDocumentTally } from "../hooks/useDocumentTally";
import { PaperSelect } from "../components/ui/PaperSelect";

function processing(document: Document) {
  return (
    document.processing_status === "UPLOADED" ||
    document.processing_status === "PROCESSING"
  );
}

export function AdminDocumentsPage() {
  const { currentUser } = useAuth();
  const user = currentUser!;
  const {
    query,
    setQuery,
    clearFilters,
    filters,
    documentOffset,
    ownersOffset,
    limit,
    warnings,
  } = useAdminDocumentQuery(user.id);
  const directory = query.tab === "private" && !query.uploader_id;
  const context = JSON.stringify(query);
  const contextRef = useRef(context);
  contextRef.current = context;
  const subjects = useAsync(() => subjectApi.list());
  const documents = useDocumentProcessing(filters, user.id, {
    enabled: !directory,
    offset: documentOffset,
    limit,
    onOffsetChange: (offset) =>
      setQuery({ page: Math.floor(offset / limit) + 1 }, { resetPage: false }),
  });
  const [uploading, setUploading] = useState(false);
  const [uploadPending, setUploadPending] = useState(false);
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [selected, setSelected] = useState<Document | null>(null);
  const [deleting, setDeleting] = useState<Document | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkPending, setBulkPending] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [summaryVersion, setSummaryVersion] = useState(0);
  useEffect(() => {
    setSelectedIds([]);
    setBulkDeleting(false);
  }, [context]);
  const detailTrigger = useRef<HTMLElement | null>(null);
  const deleteTrigger = useRef<HTMLElement | null>(null);
  const detailRequest = useRef(0);
  const [ownerResult, setOwnerResult] = useState<{
    key: string;
    owner?: User | PrivateDocumentOwner;
    error: string;
    loading: boolean;
  }>({ key: "", error: "", loading: false });
  const ownerKey = JSON.stringify([query.tab, query.uploader_id]);
  const privateOwner = query.tab === "private";
  const uploaderId = query.uploader_id;
  useEffect(() => {
    if (!uploaderId || query.tab === "mine") return;
    let current = true;
    const controller = new AbortController();
    setOwnerResult({ key: ownerKey, error: "", loading: true });
    const request = privateOwner
      ? documentApi.privateOwner(uploaderId, controller.signal)
      : userApi.get(uploaderId);
    void request
      .then((owner) => {
        if (current)
          setOwnerResult({ key: ownerKey, owner, error: "", loading: false });
      })
      .catch((failure: unknown) => {
        if (current)
          setOwnerResult({
            key: ownerKey,
            error:
              failure instanceof Error
                ? failure.message
                : "Không tải được thông tin người sở hữu.",
            loading: false,
          });
      });
    return () => {
      current = false;
      controller.abort();
    };
  }, [ownerKey, privateOwner, uploaderId, query.tab, summaryVersion]);
  const stageKey = (documents.data ?? [])
    .map((item) => item.processing_status)
    .join();
  const tally = useDocumentTally(`${summaryVersion}|${stageKey}`, {
    enabled: query.tab === "shared",
  });
  const currentOwner = ownerResult.key === ownerKey ? ownerResult : undefined;
  const owner = currentOwner?.owner;

  useEffect(() => {
    detailRequest.current++;
    setSelected(null);
    setDeleting(null);
    setError("");
    setNotice("");
  }, [context]);

  // A drawer follows the selected job even when retry removes it from FAILED results.
  const selectedId = selected?.id;
  const reloadDocuments = documents.reload;
  const selectedActive = !!selected && processing(selected);
  useEffect(() => {
    if (!selectedId || !selectedActive) return;
    let active = true;
    let timer: number | undefined;
    let controller: AbortController | undefined;
    function schedule() {
      timer = window.setTimeout(() => void poll(), 2_000);
    }
    async function poll() {
      if (globalThis.document.visibilityState === "hidden") {
        schedule();
        return;
      }
      controller = new AbortController();
      try {
        const next = await documentApi.get(selectedId!, controller.signal);
        if (!active) return;
        setSelected((previous) => (previous?.id === next.id ? next : previous));
        if (processing(next)) schedule();
        else reloadDocuments();
      } catch (failure) {
        if (!active) return;
        setError(
          failure instanceof Error
            ? failure.message
            : "Chưa cập nhật được trạng thái tài liệu.",
        );
        schedule();
      }
    }
    schedule();
    return () => {
      active = false;
      window.clearTimeout(timer);
      controller?.abort();
    };
  }, [selectedId, selectedActive, context, reloadDocuments]);

  async function openDetails(document: Document, trigger?: HTMLElement) {
    detailTrigger.current =
      trigger ??
      (globalThis.document.activeElement instanceof HTMLElement
        ? globalThis.document.activeElement
        : null);
    setSelected(document);
    setError("");
    const requestId = ++detailRequest.current;
    const requestedContext = context;
    try {
      const latest = await documentApi.get(document.id);
      if (
        latest &&
        requestId === detailRequest.current &&
        contextRef.current === requestedContext
      )
        setSelected((previous) =>
          previous?.id === document.id ? latest : previous,
        );
    } catch (failure) {
      if (
        requestId === detailRequest.current &&
        contextRef.current === requestedContext
      )
        setError(
          failure instanceof Error
            ? failure.message
            : "Không cập nhật được chi tiết tài liệu.",
        );
    }
  }
  async function retry(document: Document) {
    const requestedContext = context;
    const detailVersion = ++detailRequest.current;
    if (!selected) setSelected(document);
    setPending(document.id);
    setError("");
    setNotice("");
    try {
      const next = await documentApi.retry(document.id);
      if (contextRef.current !== requestedContext) return;
      documents.upsert(next);
      if (detailVersion === detailRequest.current)
        setSelected((previous) =>
          previous?.id === document.id ? next : previous,
        );
      setNotice(
        query.processing_status === "FAILED"
          ? "Đã xếp hàng xử lý lại. Tài liệu rời bộ lọc thất bại; bạn có thể theo dõi xử lý trong chi tiết."
          : "Đã xếp hàng xử lý lại. Máy chủ sẽ tiếp tục xử lý tài liệu.",
      );
    } catch (failure) {
      if (contextRef.current !== requestedContext) return;
      setError(
        failure instanceof Error
          ? failure.message
          : "Không xử lý lại được tài liệu.",
      );
      if (failure instanceof ApiError && failure.status === 409) {
        try {
          const next = await documentApi.get(document.id);
          if (contextRef.current === requestedContext) {
            documents.upsert(next);
            if (detailVersion === detailRequest.current)
              setSelected((previous) =>
                previous?.id === next.id ? next : previous,
              );
          }
        } catch {
          /* Keep the original failure and the document available. */
        }
      }
    } finally {
      setPending("");
    }
  }
  async function download(document: Document) {
    const requestedContext = context;
    setPending(document.id);
    setError("");
    try {
      saveBlob(await documentApi.download(document.id), document.file_name);
    } catch (failure) {
      if (contextRef.current === requestedContext)
        setError(
          failure instanceof Error
            ? failure.message
            : "Không tải được tệp gốc.",
        );
    } finally {
      setPending("");
    }
  }
  function uploaded(document: DocumentUploadResult) {
    documents.upsert(document);
    setSummaryVersion((value) => value + 1);
    setError(
      document.processing_status === "FAILED"
        ? "Tệp gốc đã lưu nhưng xử lý thất bại. Mở chi tiết để kiểm tra và thử lại."
        : "",
    );
    setNotice(
      document.reused
        ? "Tài liệu này đã có trong cùng phạm vi chia sẻ. Hệ thống giữ nguyên bản đã lưu."
        : "Đã lưu tài liệu. Danh sách chỉ hiển thị các tài liệu khớp phạm vi và bộ lọc đang chọn.",
    );
  }
  function requestDelete(document: Document, trigger?: HTMLElement) {
    deleteTrigger.current =
      trigger ??
      (globalThis.document.activeElement instanceof HTMLElement
        ? globalThis.document.activeElement
        : detailTrigger.current);
    setDeleting(document);
  }
  async function updateMetadata(
    target: Document,
    payload: { visibility: DocumentVisibility; subject_id: string | null },
  ) {
    const requestedContext = context;
    const detailVersion = ++detailRequest.current;
    setPending(target.id);
    setError("");
    setNotice("");
    try {
      const updated = await documentApi.updateMetadata(target.id, payload);
      if (contextRef.current !== requestedContext) return;
      if (detailVersion === detailRequest.current) setSelected(updated);
      const leavesCurrentScope =
        (query.tab === "shared" && updated.visibility === "PRIVATE") ||
        (query.tab === "private" && updated.visibility !== "PRIVATE");
      if (leavesCurrentScope) {
        documents.remove(updated.id);
        setSelectedIds((current) => current.filter((id) => id !== updated.id));
      } else {
        documents.upsert(updated);
      }
      setSummaryVersion((value) => value + 1);
      setNotice("Đã cập nhật phạm vi chia sẻ và môn học tài liệu.");
    } catch (failure) {
      if (contextRef.current !== requestedContext) return;
      setError(
        failure instanceof Error
          ? failure.message
          : "Không cập nhật được phạm vi hoặc môn học tài liệu.",
      );
    } finally {
      setPending("");
    }
  }
  const actions = {
    onDetails: (document: Document, trigger?: HTMLElement) =>
      void openDetails(document, trigger),
    onDownload: (document: Document) => void download(document),
    onRetry: (document: Document, trigger?: HTMLElement) => {
      if (trigger) detailTrigger.current = trigger;
      void retry(document);
    },
    onDelete: requestDelete,
    pendingId: pending,
  };
  const tracked = new Set(documents.trackedIds);
  const visible = documents.data?.filter(
    (document) => !tracked.has(document.id),
  );
  const selectedSet = new Set(selectedIds);
  const selectedDocuments = (visible ?? []).filter((item) =>
    selectedSet.has(item.id),
  );
  const failedSelected = selectedDocuments.filter(
    (item) => item.processing_status === "FAILED",
  );
  async function bulkRetry() {
    if (!failedSelected.length || bulkPending) return;
    const requestedContext = context;
    setBulkPending(true);
    setError("");
    setNotice("");
    try {
      const outcomes = await Promise.allSettled(
        failedSelected.map((item) => documentApi.retry(item.id)),
      );
      if (contextRef.current !== requestedContext) return;
      let succeeded = 0;
      for (const outcome of outcomes) {
        if (outcome.status === "fulfilled") {
          succeeded += 1;
          documents.upsert(outcome.value);
          setSelected((prev) =>
            prev?.id === outcome.value.id ? outcome.value : prev,
          );
        }
      }
      setSummaryVersion((value) => value + 1);
      setSelectedIds([]);
      if (succeeded === failedSelected.length) {
        setNotice(`Đã xếp hàng xử lý lại ${succeeded} tài liệu lỗi.`);
      } else {
        setError(
          `Đã xếp hàng ${succeeded}/${failedSelected.length} tài liệu; một số mục không thể xử lý lại.`,
        );
      }
    } finally {
      setBulkPending(false);
    }
  }
  async function confirmBulkDelete() {
    if (!selectedDocuments.length) return;
    const targets = [...selectedDocuments];
    const requestedContext = context;
    setBulkPending(true);
    setError("");
    setNotice("");
    try {
      const outcomes = await Promise.allSettled(
        targets.map((item) => documentApi.delete(item.id)),
      );
      if (contextRef.current !== requestedContext) return;
      const deletedIds = new Set<string>();
      outcomes.forEach((outcome, index) => {
        if (outcome.status === "fulfilled") {
          const id = targets[index].id;
          deletedIds.add(id);
          documents.remove(id);
        }
      });
      if (selected && deletedIds.has(selected.id)) {
        detailRequest.current++;
        setSelected(null);
      }
      setSelectedIds((current) => current.filter((id) => !deletedIds.has(id)));
      setSummaryVersion((value) => value + 1);
      if (deletedIds.size === targets.length) {
        setNotice(`Đã xóa ${deletedIds.size} tài liệu.`);
      } else {
        setError(
          `Đã xóa ${deletedIds.size}/${targets.length} tài liệu; một số mục không thể xóa.`,
        );
      }
    } finally {
      setBulkPending(false);
    }
  }
  const hasFilters = !!(
    query.q ||
    (query.tab === "shared" && query.uploader_id) ||
    query.processing_status ||
    (query.tab !== "private" && query.visibility) ||
    query.subject_id ||
    query.file_type ||
    query.date_from ||
    query.date_to
  );
  const privateEmpty =
    privateOwner &&
    owner &&
    "document_count" in owner &&
    owner.document_count === 0;
  return (
    <div className="collection-page admin-documents-page">
      <header className="subject-hero adl-hero">
        <div className="subject-hero-text">
          <p className="eyebrow">THƯ VIỆN</p>
          <h1>
            <span className="subject-hl">Quản lý tài liệu</span>
          </h1>
          <p className="subject-hero-lead">
            Kiểm tra người sở hữu, phạm vi chia sẻ và tiến độ xử lý tài liệu.
          </p>
        </div>
        <div className="adl-hero-side">
          {tally && (
            <dl
              className="subject-tally"
              aria-label="Tài liệu dùng chung theo trạng thái"
            >
              <div>
                <dt>Dùng chung</dt>
                <dd>
                  <CountUp value={tally.total} />
                </dd>
              </div>
              <div>
                <dt>Sẵn sàng</dt>
                <dd>
                  <CountUp value={tally.ready} />
                </dd>
              </div>
              <div
                data-hot={tally.uploaded + tally.processing > 0 || undefined}
              >
                <dt>Đang xử lý</dt>
                <dd>
                  <CountUp value={tally.uploaded + tally.processing} />
                </dd>
              </div>
              <div data-hot={tally.failed > 0 || undefined}>
                <dt>Xử lý lỗi</dt>
                <dd>
                  <CountUp value={tally.failed} />
                </dd>
              </div>
            </dl>
          )}
          <Button
            disabled={uploadPending}
            aria-expanded={uploading}
            onClick={() => {
              setUploading((value) => !value);
              setError("");
            }}
          >
            {uploading ? (
              <Plus size={16} aria-hidden="true" />
            ) : (
              <UploadIcon size={17} />
            )}
            Tải tài liệu lên
          </Button>
        </div>
      </header>
      {error && !selected && (
        <div className="mb-4">
          <ErrorNotice message={error} />
        </div>
      )}
      {notice && !selected && (
        <p role="status" className="success-notice mb-4">
          {notice}
        </p>
      )}
      {warnings.map((warning) => (
        <p key={warning} role="status" className="admin-doc-query-warning">
          {warning}
        </p>
      ))}
      {uploading && (
        <UploadDocumentForm
          role={user.role}
          subjects={subjects.data ?? []}
          onUploaded={uploaded}
          onCancel={() => setUploading(false)}
          onPendingChange={setUploadPending}
        />
      )}
      <section className="panel collection-surface">
        {directory ? (
          <PrivateOwnersDirectory
            tabs={<DocumentTabs query={query} setQuery={setQuery} />}
            query={query}
            setQuery={setQuery}
            offset={ownersOffset}
            limit={limit}
            version={summaryVersion}
            pageSizeControl={
              <div className="admin-doc-page-size">
                <label htmlFor="admin-doc-page-size">
                  Số người sở hữu mỗi trang
                </label>
                <PaperSelect
                  id="admin-doc-page-size"
                  className="compact-select"
                  value={limit}
                  onChange={(event) =>
                    setQuery({
                      page_size: Number(event.target.value) as 20 | 50 | 100,
                      owners_page: 1,
                    })
                  }
                >
                  <option value="20">20</option>
                  <option value="50">50</option>
                  <option value="100">100</option>
                </PaperSelect>
              </div>
            }
          />
        ) : (
          <>
            <AdminDocumentToolbar
              tabs={<DocumentTabs query={query} setQuery={setQuery} />}
              query={query}
              setQuery={setQuery}
              subjects={subjects.data ?? []}
              selectedOwnerName={owner?.full_name}
              refreshing={documents.refreshing}
              onRefresh={() => {
                documents.reload();
                setSummaryVersion((value) => value + 1);
              }}
            />
            <div
              id="admin-document-tabpanel"
              role="tabpanel"
              aria-labelledby={`admin-document-tab-${query.tab}`}
              tabIndex={0}
            >
              {privateOwner && (
                <PrivateOwnerHeader
                  owner={owner as PrivateDocumentOwner | undefined}
                  loading={!currentOwner || currentOwner.loading}
                  error={currentOwner?.error ?? ""}
                  onClear={() => setQuery({ uploader_id: "" })}
                  onRetry={() => setSummaryVersion((value) => value + 1)}
                />
              )}
              {query.tab === "shared" && query.uploader_id && (
                <SelectedOwnerHeader
                  owner={owner as User | undefined}
                  loading={!currentOwner || currentOwner.loading}
                  error={currentOwner?.error ?? ""}
                  onClear={() => setQuery({ uploader_id: "" })}
                  onRetry={() => setSummaryVersion((value) => value + 1)}
                />
              )}
              <FilterChips
                query={query}
                setQuery={setQuery}
                clearFilters={clearFilters}
                subjects={subjects.data ?? []}
                selectedOwnerName={owner?.full_name}
              />
              {subjects.error && (
                <ErrorNotice message={subjects.error} retry={subjects.reload} />
              )}
              {documents.pollError && (
                <p role="status" className="admin-doc-query-warning">
                  {documents.pollError}
                </p>
              )}
              {documents.error && documents.data !== undefined && (
                <ErrorNotice
                  message={documents.error}
                  retry={documents.reload}
                />
              )}
              <div className="collection-summary admin-doc-summary">
                <h2>Danh sách tài liệu</h2>
                <p
                  className="collection-result-count"
                  data-testid="library-result-count"
                >
                  {documents.total !== undefined
                    ? `${documents.total} tài liệu${hasFilters ? " phù hợp" : ""}`
                    : documents.error
                      ? "Chưa tải được số kết quả"
                      : "Đang tải…"}
                </p>
              </div>
              {selectedDocuments.length > 0 && (
                <div
                  className="admin-doc-bulk-bar"
                  role="region"
                  aria-label="Thao tác hàng loạt trên tài liệu đã chọn"
                >
                  <span className="admin-doc-bulk-count">
                    Đã chọn <strong>{selectedDocuments.length}</strong> tài liệu
                  </span>
                  <div className="admin-doc-bulk-actions">
                    {failedSelected.length > 0 && (
                      <Button
                        variant="outline"
                        disabled={bulkPending || !!pending}
                        onClick={() => void bulkRetry()}
                      >
                        <RefreshCw size={15} aria-hidden="true" />
                        Xử lý lại mục lỗi ({failedSelected.length})
                      </Button>
                    )}
                    <Button
                      variant="danger"
                      disabled={bulkPending || !!pending}
                      onClick={() => setBulkDeleting(true)}
                    >
                      <Trash2 size={15} aria-hidden="true" />
                      Xóa đã chọn ({selectedDocuments.length})
                    </Button>
                    <Button
                      variant="ghost"
                      disabled={bulkPending}
                      onClick={() => setSelectedIds([])}
                    >
                      <X size={15} aria-hidden="true" />
                      Bỏ chọn
                    </Button>
                  </div>
                </div>
              )}
              {documents.loading && !documents.error ? (
                <SkeletonRows rows={5} label="Đang tải tài liệu…" />
              ) : documents.error && documents.data === undefined ? (
                <ErrorNotice
                  message={documents.error}
                  retry={documents.reload}
                />
              ) : visible?.length ? (
                <AdminDocumentList
                  documents={visible}
                  subjects={subjects.data ?? []}
                  actions={actions}
                  selection={{
                    selectedIds: selectedSet,
                    disabled: bulkPending || !!pending,
                    onToggle: (id) =>
                      setSelectedIds((current) =>
                        current.includes(id)
                          ? current.filter((item) => item !== id)
                          : [...current, id],
                      ),
                    onToggleAll: (checked) =>
                      setSelectedIds(
                        checked ? visible.map((item) => item.id) : [],
                      ),
                  }}
                  onOwner={(id) => {
                    if (query.tab !== "mine") setQuery({ uploader_id: id });
                  }}
                />
              ) : (
                <EmptyState
                  art={hasFilters && !privateEmpty ? "search" : "documents"}
                  title={
                    privateEmpty
                      ? "Người dùng này chưa có tài liệu riêng tư"
                      : hasFilters
                        ? "Không có tài liệu phù hợp"
                        : "Chưa có tài liệu trong phạm vi này"
                  }
                  description={
                    privateEmpty
                      ? "Chọn người sở hữu khác để xem tài liệu riêng tư."
                      : hasFilters
                        ? "Thử tên khác hoặc xóa bộ lọc để xem lại danh sách."
                        : "Tài liệu tải lên đúng phạm vi sẽ xuất hiện tại đây."
                  }
                >
                  {privateEmpty ? (
                    <Button
                      variant="outline"
                      onClick={() => setQuery({ uploader_id: "" })}
                    >
                      Chọn người sở hữu khác
                    </Button>
                  ) : hasFilters ? (
                    <Button variant="outline" onClick={clearFilters}>
                      Xóa bộ lọc
                    </Button>
                  ) : (
                    <Button onClick={() => setUploading(true)}>
                      Tải tài liệu lên
                    </Button>
                  )}
                </EmptyState>
              )}
              {tracked.size > 0 && (
                <p role="status" className="admin-doc-query-warning">
                  {tracked.size} tài liệu được theo dõi ngoài trang hiện tại;
                  tổng kết quả lấy từ máy chủ.
                </p>
              )}
              <div className="admin-doc-footer">
                <PaginationControls
                  total={documents.total}
                  offset={documentOffset}
                  limit={limit}
                  loading={documents.refreshing}
                  onOffsetChange={(offset) =>
                    setQuery(
                      { page: Math.floor(offset / limit) + 1 },
                      { resetPage: false },
                    )
                  }
                  noun="tài liệu"
                />
                <div className="admin-doc-page-size">
                  <label htmlFor="admin-doc-page-size">
                    Số tài liệu mỗi trang
                  </label>
                  <PaperSelect
                    id="admin-doc-page-size"
                    className="compact-select"
                    value={limit}
                    onChange={(event) =>
                      setQuery({
                        page_size: Number(event.target.value) as 20 | 50 | 100,
                        owners_page: 1,
                      })
                    }
                  >
                    <option value="20">20</option>
                    <option value="50">50</option>
                    <option value="100">100</option>
                  </PaperSelect>
                </div>
              </div>
            </div>
          </>
        )}
      </section>
      <DocumentDetailDrawer
        document={selected}
        subject={subjects.data?.find(
          (subject) => subject.id === selected?.subject_id,
        )}
        subjects={subjects.data ?? []}
        open={selected !== null}
        onOpenChange={(open) => {
          if (!open) {
            detailRequest.current++;
            setSelected(null);
          }
        }}
        onDownload={(document) => void download(document)}
        onRetry={(document) => void retry(document)}
        onDelete={requestDelete}
        onUpdateMetadata={(document, payload) =>
          void updateMetadata(document, payload)
        }
        pendingId={pending}
        returnFocusRef={detailTrigger}
        error={error}
        notice={notice}
      />
      <ConfirmDialog
        key={`bulk:${context}:${selectedDocuments.length}`}
        open={bulkDeleting && selectedDocuments.length > 0}
        onOpenChange={(open) => {
          if (!open) setBulkDeleting(false);
        }}
        contentClassName="admin-doc-delete-dialog"
        overlayClassName="admin-doc-delete-overlay"
        title={`Xóa ${selectedDocuments.length} tài liệu đã chọn?`}
        description={`Các tài liệu đã chọn sẽ bị xóa vĩnh viễn cùng dữ liệu vector và hội thoại gắn trực tiếp. Thao tác không thể hoàn tác.`}
        confirmLabel={`Xóa ${selectedDocuments.length} tài liệu`}
        onConfirm={async () => {
          await confirmBulkDelete();
          setBulkDeleting(false);
        }}
      />
      <ConfirmDialog
        key={`${context}:${deleting?.id ?? "closed"}`}
        open={deleting !== null}
        onOpenChange={(open) => {
          if (!open && contextRef.current === context)
            setDeleting((current) =>
              current?.id === deleting?.id ? null : current,
            );
        }}
        contentClassName="admin-doc-delete-dialog"
        overlayClassName="admin-doc-delete-overlay"
        title="Xóa tài liệu?"
        description={`“${deleting?.file_name ?? ""}” của ${deleting?.uploader?.full_name ?? "người sở hữu"}${deleting?.uploader?.email ? ` (${deleting.uploader.email})` : ""} sẽ bị xóa cùng dữ liệu xử lý và hội thoại gắn trực tiếp với tài liệu. Thao tác không thể hoàn tác.`}
        confirmLabel="Xóa tài liệu"
        returnFocusRef={deleteTrigger}
        onConfirm={async () => {
          if (!deleting) return;
          const deletingDocument = deleting;
          const requestedContext = context;
          await documentApi.delete(deletingDocument.id);
          if (contextRef.current !== requestedContext) return;
          documents.remove(deletingDocument.id);
          if (selected?.id === deletingDocument.id) {
            detailRequest.current++;
            setSelected(null);
          }
          setSummaryVersion((value) => value + 1);
          setNotice("Đã xóa tài liệu.");
        }}
      />
    </div>
  );
}
