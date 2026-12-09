import { researchApi, type ResearchSource } from "../../api/researchApi";
import { AnswerContent } from "../AnswerContent";

/** Research evidence is loaded from the frozen run, never the live document route. */
export function ResearchAnswer({
  runId,
  content,
  sources,
}: {
  runId: string;
  content: string;
  sources: ResearchSource[];
}) {
  return (
    <div className="research-answer-content">
      <AnswerContent
        content={content}
        sources={sources}
        loadPdf={(documentId) => researchApi.sourcePdf(runId, documentId)}
      />
    </div>
  );
}
