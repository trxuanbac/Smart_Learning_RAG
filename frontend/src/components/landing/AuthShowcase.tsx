import { useRef } from "react";
import { CheckCircle2, FileText, Sparkles } from "lucide-react";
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
          <Sparkles size={13} className="text-primary" aria-hidden="true" />
          Minh họa trả lời bám nguồn
        </span>
        <span className="auth-showcase-badge">
          <CheckCircle2 size={12} aria-hidden="true" />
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
          <FileText size={11} aria-hidden="true" />
          Trang 18
        </span>
        .
      </p>
      <div className="auth-showcase-source">
        <span className="flex items-center gap-2 min-w-0">
          <FileText
            size={14}
            className="text-primary shrink-0"
            aria-hidden="true"
          />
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
