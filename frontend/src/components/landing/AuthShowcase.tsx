import { useRef } from "react";
import {
  AnswerIcon,
  CitationIcon,
  PdfIcon,
  VerifyIcon,
} from "../icons/TopicIcons";
import { usePlayWhenVisible } from "../../hooks/usePlayWhenVisible";

/**
 * The self-playing "grounded answer" demo: a question, the reply pipeline,
 * an answer with a page citation and its source. It plays only while visible.
 */
export function AuthShowcase({ className }: { className?: string }) {
  const showcase = useRef<HTMLDivElement>(null);
  usePlayWhenVisible(showcase);
  return (
    <div
      ref={showcase}
      className={`auth-showcase-card auth-showcase-live ${className ?? ""}`.trim()}
      aria-label="Minh họa luồng đối chiếu nguồn RAG"
    >
      <div className="auth-showcase-header">
        <span className="flex items-center gap-1.5">
          <AnswerIcon size={14} className="text-primary" live />
          Minh họa trả lời bám nguồn
        </span>
        <span className="auth-showcase-badge">
          <VerifyIcon size={13} live />
          Đã xác thực chunk_id
        </span>
      </div>
      <div className="auth-showcase-question">
        Cơ chế cấp phát IP động của DHCP hoạt động qua mấy bước?
      </div>
      <ol className="auth-showcase-progress" aria-hidden="true">
        <li>Tìm nguồn</li>
        <li>Viết câu trả lời</li>
        <li>Kiểm chứng trích dẫn</li>
      </ol>
      <p className="auth-showcase-answer">
        Tiến trình cấp phát gồm 4 bản tin tuần tự <strong>DORA</strong>:
        Discover, Offer, Request và Acknowledge giữa máy trạm với máy chủ DHCP
        <span className="auth-showcase-cite">
          <CitationIcon size={12} />
          Trang 18
        </span>
        .
      </p>
      <div className="auth-showcase-source">
        <span className="flex items-center gap-2 min-w-0">
          <PdfIcon size={15} className="text-primary shrink-0" />
          <span className="truncate font-medium">
            Chương 2 — Cấu hình dịch vụ mạng.pdf · Trang 18
          </span>
        </span>
        <span className="auth-showcase-score">
          <span>0.89</span>
          <span className="auth-showcase-meter" aria-hidden="true">
            <span />
          </span>
        </span>
      </div>
    </div>
  );
}
