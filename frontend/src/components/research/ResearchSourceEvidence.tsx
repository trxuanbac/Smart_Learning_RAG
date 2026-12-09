import { researchApi, type ResearchSource } from "../../api/researchApi";
import { SourceList } from "../SourceList";
export function ResearchSourceEvidence({
  runId,
  sources,
}: {
  runId: string;
  sources: ResearchSource[];
}) {
  return (
    <div>
      <h4 className="text-sm font-medium mb-2">
        Bằng chứng nguồn từ bản chụp của lượt chạy
      </h4>
      {sources.length ? (
        <SourceList
          sources={sources.map((source) => ({
            ...source,
            id: source.chunk_id,
            document_chunk_id: source.chunk_id,
          }))}
          loadPdf={(documentId) => researchApi.sourcePdf(runId, documentId)}
        />
      ) : (
        <p className="muted text-sm">Không có nguồn được trả về.</p>
      )}
    </div>
  );
}
