import { useId, useState } from "react";
import type { MessageSource } from "../types/domain";
import type { PdfLoader, WordContentLoader } from "../hooks/useSourcePreview";
import { SourceCard } from "./SourceCard";
import { Button } from "./ui/Button";

export function SourceList({
  sources,
  loadPdf,
  loadWord,
}: {
  sources: MessageSource[];
  loadPdf?: PdfLoader;
  loadWord?: WordContentLoader | null;
}) {
  const [expanded, setExpanded] = useState(false);
  const id = useId();
  const visible = expanded ? sources : sources.slice(0, 3);
  return (
    <>
      <p className="source-score-note">
        Điểm tương đồng phản ánh mức gần nhau giữa câu hỏi và đoạn văn bản,
        không phải xác suất câu trả lời đúng. Dùng nguồn để đối chiếu nội dung.
      </p>
      <div className="source-grid" id={id}>
        {visible.map((source) => (
          <SourceCard
            key={source.id}
            source={source}
            loadPdf={loadPdf}
            loadWord={loadWord}
          />
        ))}
      </div>
      {sources.length > 3 && (
        <Button
          variant="ghost"
          className="source-expand"
          aria-expanded={expanded}
          aria-controls={id}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? "Thu gọn nguồn" : `Xem tất cả ${sources.length} nguồn`}
        </Button>
      )}
    </>
  );
}
