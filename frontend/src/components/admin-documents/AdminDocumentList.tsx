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

export function AdminDocumentList({
  documents,
  subjects,
  actions,
  onOwner,
}: {
  documents: Document[];
  subjects: Subject[];
  actions: AdminDocumentActions;
  onOwner: (id: string) => void;
}) {
  const subjectById = new Map(subjects.map((subject) => [subject.id, subject]));

  return (
    <div className="admin-doc-table-wrap">
      <table className="admin-doc-table ledger-3d">
        <caption className="sr-only">
          Danh sách tài liệu và người tải lên
        </caption>
        <thead>
          <tr>
            <th scope="col">Tài liệu</th>
            <th scope="col">Người tải lên</th>
            <th scope="col">Môn học</th>
            <th scope="col">Phạm vi</th>
            <th scope="col">Trạng thái</th>
            <th scope="col">Ngày tải lên</th>
            <th scope="col">
              <span className="sr-only">Thao tác</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {documents.map((document) => (
            <tr
              key={document.id}
              className="admin-doc-row ledger-row"
              data-tone={
                document.subject_id && subjectById.has(document.subject_id)
                  ? toneOf(subjectById.get(document.subject_id)!.major_id)
                  : undefined
              }
            >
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
                  <span className="admin-doc-owner-name">
                    {document.uploader?.full_name ??
                      "Chưa có thông tin người tải"}
                  </span>
                  <span className="admin-doc-owner-email">
                    {document.uploader?.email ?? document.uploader_id}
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
          ))}
        </tbody>
      </table>
    </div>
  );
}
