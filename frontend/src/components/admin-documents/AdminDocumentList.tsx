import type { Document, Subject } from "../../types/domain";
import { documentFormat } from "../../utils/documentFormat";
import { formatBytes, formatDate } from "../../utils/format";
import { DocumentProcessingDetails } from "../DocumentProcessingDetails";
import { DocumentStatus, visibilityLabel } from "../DocumentStatus";
import {
  DocumentActionsMenu,
  type AdminDocumentActions,
} from "./DocumentActionsMenu";
import { toneOf } from "../../utils/coverTone";
import "../../pages/ledger-3d.css";
import "../../pages/covers.css";
import "../../pages/document-ledger.css";

function initial(name?: string | null) {
  const word = name?.trim().split(/\s+/).pop() ?? "";
  return word ? word[0].toUpperCase() : "?";
}

export interface AdminDocumentSelection {
  selectedIds: ReadonlySet<string>;
  onToggle: (id: string) => void;
  onToggleAll: (checked: boolean) => void;
  disabled?: boolean;
}

export function AdminDocumentList({
  documents,
  subjects,
  actions,
  onOwner,
  selection,
}: {
  documents: Document[];
  subjects: Subject[];
  actions: AdminDocumentActions;
  onOwner: (id: string) => void;
  selection?: AdminDocumentSelection;
}) {
  const subjectById = new Map(subjects.map((subject) => [subject.id, subject]));
  const allSelected =
    !!selection &&
    documents.length > 0 &&
    documents.every((item) => selection.selectedIds.has(item.id));
  const someSelected =
    !!selection &&
    !allSelected &&
    documents.some((item) => selection.selectedIds.has(item.id));

  return (
    <div className="admin-doc-table-wrap">
      <table
        className={`admin-doc-table ledger-3d${selection ? " has-selection" : ""}`}
      >
        <caption className="sr-only">
          Danh sách tài liệu và người tải lên
        </caption>
        <thead>
          <tr>
            {selection && (
              <th scope="col" className="admin-doc-select-col">
                <input
                  type="checkbox"
                  className="admin-doc-checkbox"
                  checked={allSelected}
                  ref={(element) => {
                    if (element) element.indeterminate = someSelected;
                  }}
                  disabled={selection.disabled || documents.length === 0}
                  aria-label="Chọn tất cả tài liệu trên trang"
                  onChange={(event) =>
                    selection.onToggleAll(event.target.checked)
                  }
                />
              </th>
            )}
            <th scope="col" className="admin-doc-col-file">
              Tài liệu
            </th>
            <th scope="col" className="admin-doc-col-owner">
              Người tải lên
            </th>
            <th scope="col" className="admin-doc-col-subject">
              Môn học
            </th>
            <th scope="col" className="admin-doc-col-visibility">
              Phạm vi
            </th>
            <th scope="col" className="admin-doc-col-status">
              Trạng thái
            </th>
            <th scope="col" className="admin-doc-col-date">
              Ngày tải lên
            </th>
            <th scope="col" className="admin-doc-col-actions">
              <span className="sr-only">Thao tác</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {documents.map((document) => {
            const isSelected = selection?.selectedIds.has(document.id) ?? false;
            return (
              <tr
                key={document.id}
                className="admin-doc-row ledger-row"
                data-selected={isSelected ? "true" : undefined}
                data-tone={
                  document.subject_id && subjectById.has(document.subject_id)
                    ? toneOf(subjectById.get(document.subject_id)!.major_id)
                    : undefined
                }
              >
                {selection && (
                  <td className="admin-doc-select-cell">
                    <input
                      type="checkbox"
                      className="admin-doc-checkbox"
                      checked={isSelected}
                      disabled={selection.disabled}
                      aria-label={`Chọn tài liệu ${document.file_name}`}
                      onChange={() => selection.onToggle(document.id)}
                    />
                  </td>
                )}
                <td className="admin-doc-file-cell" data-label="Tài liệu">
                  <span
                    className="adl-file"
                    data-format={documentFormat(document.file_name)}
                    aria-hidden="true"
                  >
                    {documentFormat(document.file_name)}
                  </span>
                  <div className="adl-file-text">
                    <button
                      type="button"
                      className="admin-doc-file-name"
                      onClick={(event) =>
                        actions.onDetails(document, event.currentTarget)
                      }
                    >
                      {document.file_name}
                    </button>
                    <div className="admin-doc-file-meta">
                      <span>{documentFormat(document.file_name)}</span>
                      <span aria-hidden="true"> · </span>
                      <span>{formatBytes(document.file_size)}</span>
                    </div>
                  </div>
                </td>
                <td className="admin-doc-owner-cell" data-label="Người tải lên">
                  <button
                    type="button"
                    className="admin-doc-owner-link"
                    onClick={() => onOwner(document.uploader_id)}
                  >
                    <span className="adl-avatar" aria-hidden="true">
                      {initial(document.uploader?.full_name)}
                    </span>
                    <span className="admin-doc-owner-text">
                      <span className="admin-doc-owner-name">
                        {document.uploader?.full_name ??
                          "Chưa có thông tin người tải"}
                      </span>
                      <span
                        className="admin-doc-owner-email"
                        title={document.uploader?.email ?? document.uploader_id}
                      >
                        {document.uploader?.email ?? document.uploader_id}
                      </span>
                    </span>
                  </button>
                  {document.uploader && !document.uploader.is_active && (
                    <span className="admin-doc-owner-inactive">
                      Đã vô hiệu hóa
                    </span>
                  )}
                </td>
                <td className="admin-doc-subject-cell" data-label="Môn học">
                  {(() => {
                    if (!document.subject_id) return "—";
                    const subject = subjectById.get(document.subject_id);
                    if (!subject) return "Môn học không còn khả dụng";
                    return (
                      <span
                        className="adl-subject"
                        data-tone={toneOf(subject.major_id)}
                      >
                        <span className="adl-subject-code">{subject.code}</span>
                        <span className="adl-subject-name">{subject.name}</span>
                      </span>
                    );
                  })()}
                </td>
                <td className="admin-doc-visibility-cell" data-label="Phạm vi">
                  <span
                    className="badge badge-neutral adl-scope"
                    data-scope={document.visibility}
                  >
                    {visibilityLabel[document.visibility]}
                  </span>
                </td>
                <td className="admin-doc-status-cell" data-label="Trạng thái">
                  <DocumentStatus status={document.processing_status} />
                  <DocumentProcessingDetails document={document} />
                </td>
                <td className="admin-doc-date-cell" data-label="Ngày tải lên">
                  {formatDate(document.created_at)}
                </td>
                <td className="admin-doc-actions-cell">
                  <DocumentActionsMenu document={document} actions={actions} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
