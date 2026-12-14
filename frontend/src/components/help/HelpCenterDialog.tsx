import * as Dialog from "@radix-ui/react-dialog";
import {
  BookOpen,
  ChevronRight,
  FileText,
  GraduationCap,
  HelpCircle,
  Keyboard,
  Library,
  Search,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import { useMemo, useRef, useState, type RefObject } from "react";
import { Link } from "react-router-dom";
import type { User } from "../../types/domain";
import { useWorkspaceAnswerLanguage } from "../../contexts/AnswerLanguageContext";
import { roleHome, roleLabel } from "../../utils/roles";
import "./help-center.css";

type HelpSectionId =
  | "quickstart"
  | "rag"
  | "documents"
  | "shortcuts"
  | "whatsnew"
  | "policies"
  | "faq";

type QuickMode = "qa" | "quiz";

export function HelpCenterDialog({
  open,
  onOpenChange,
  user,
  returnFocusRef,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  user: Pick<User, "full_name" | "role">;
  returnFocusRef: RefObject<HTMLButtonElement | null>;
}) {
  const { answerLanguage } = useWorkspaceAnswerLanguage();
  const isEn = answerLanguage === "en";
  const [activeSection, setActiveSection] =
    useState<HelpSectionId>("quickstart");
  const [quickMode, setQuickMode] = useState<QuickMode>("qa");
  const [query, setQuery] = useState("");
  const searchInputRef = useRef<HTMLInputElement>(null);

  const base = roleHome[user.role];
  const initial = user.full_name.slice(0, 1).toUpperCase();

  const navGroups = useMemo(
    () => [
      {
        caption: isEn ? "Getting Started" : "Trợ giúp",
        items: [
          {
            id: "quickstart" as const,
            label: isEn ? "Quick Start" : "Hướng dẫn sử dụng",
            icon: BookOpen,
            keywords: "start guide workflow pdf word quiz bat dau huong dan",
          },
          {
            id: "rag" as const,
            label: isEn ? "RAG Q&A & Citations" : "Hỏi đáp & Trích dẫn",
            icon: Sparkles,
            keywords:
              "rag citation chunk_id summary language english vietnamese hoi dap trich dan tom tat",
          },
          {
            id: "documents" as const,
            label: isEn ? "Documents & Courses" : "Tài liệu & Học phần",
            icon: FileText,
            keywords:
              "pdf docx doc upload subject rbac enroll tai lieu lop hoc phan",
          },
          {
            id: "shortcuts" as const,
            label: isEn ? "Shortcuts" : "Phím tắt",
            icon: Keyboard,
            keywords: "keyboard hotkey enter shift space esc ctrl phim tat",
          },
        ],
      },
      {
        caption: isEn ? "System" : "Hệ thống",
        items: [
          {
            id: "whatsnew" as const,
            label: isEn ? "Release Notes" : "Có gì mới",
            icon: GraduationCap,
            keywords:
              "release changelog hybrid rrf reranker flashcards quiz dark mode co gi moi",
          },
          {
            id: "policies" as const,
            label: isEn ? "Grounding & Privacy" : "Nguyên tắc & Bảo mật",
            icon: ShieldCheck,
            keywords:
              "privacy policy grounding refusal out of scope security bao mat nguyen tac",
          },
          {
            id: "faq" as const,
            label: isEn ? "FAQ" : "Câu hỏi thường gặp",
            icon: HelpCircle,
            keywords: "faq help error oauth failed ocr cau hoi thuong gap loi",
          },
        ],
      },
    ],
    [isEn],
  );

  const normalizedQuery = query.trim().toLowerCase();
  const filteredGroups = useMemo(() => {
    if (!normalizedQuery) return navGroups;
    return navGroups
      .map((group) => ({
        ...group,
        items: group.items.filter(
          (item) =>
            item.label.toLowerCase().includes(normalizedQuery) ||
            item.keywords.includes(normalizedQuery),
        ),
      }))
      .filter((group) => group.items.length > 0);
  }, [navGroups, normalizedQuery]);

  const roleText = isEn
    ? user.role === "ADMIN"
      ? "Administrator"
      : user.role === "LECTURER"
        ? "Lecturer"
        : "Student"
    : roleLabel[user.role];

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (!next) setQuery("");
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="help-dialog-overlay" />
        <Dialog.Content
          data-no-translate="true"
          className="help-dialog"
          aria-label={isEn ? "Help Center" : "Trợ giúp"}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            searchInputRef.current?.focus();
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            returnFocusRef.current?.focus({ preventScroll: true });
          }}
        >
          <Dialog.Title className="sr-only">
            {isEn ? "Help Center" : "Trợ giúp"}
          </Dialog.Title>
          <Dialog.Description className="sr-only">
            {isEn
              ? "Guides, keyboard shortcuts, release notes, and grounding policies for Smart Learning RAG."
              : "Hướng dẫn sử dụng, phím tắt, tính năng mới và nguyên tắc trích dẫn của Smart Learning RAG."}
          </Dialog.Description>

          {/* Left Navigation Rail (Antigravity / ChatGPT Settings Style) */}
          <aside className="help-sidebar">
            <div className="help-search-wrap">
              <Search
                size={14}
                className="help-search-icon"
                aria-hidden="true"
              />
              <input
                ref={searchInputRef}
                type="search"
                className="help-search-input"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={isEn ? "Search help…" : "Tìm kiếm trợ giúp…"}
                aria-label={
                  isEn ? "Search help topics" : "Tìm kiếm mục trợ giúp"
                }
              />
            </div>

            <nav
              className="help-nav"
              role="tablist"
              aria-orientation="vertical"
              aria-label={isEn ? "Help categories" : "Danh mục trợ giúp"}
            >
              {filteredGroups.length > 0 ? (
                filteredGroups.map((group) => (
                  <div key={group.caption} className="help-nav-group">
                    <p className="help-nav-caption">{group.caption}</p>
                    {group.items.map((item) => {
                      const active = activeSection === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          className={`help-nav-item${active ? " active" : ""}`}
                          onClick={() => setActiveSection(item.id)}
                        >
                          <item.icon size={15} aria-hidden="true" />
                          <span>{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                ))
              ) : (
                <p className="help-nav-empty">
                  {isEn ? "No matching topics." : "Không tìm thấy mục phù hợp."}
                </p>
              )}
            </nav>

            <div className="help-sidebar-footer">
              <Link
                to={`${base}/documents`}
                className="help-footer-link"
                onClick={() => onOpenChange(false)}
              >
                <Library size={15} aria-hidden="true" />
                <span>
                  {isEn ? "Open document library" : "Mở thư viện tài liệu"}
                </span>
                <ChevronRight
                  size={14}
                  className="help-footer-chevron"
                  aria-hidden="true"
                />
              </Link>
              <div className="help-user-chip">
                <span className="help-user-avatar" aria-hidden="true">
                  {initial}
                </span>
                <div className="help-user-meta">
                  <p className="help-user-name" title={user.full_name}>
                    {user.full_name}
                  </p>
                  <p className="help-user-role">{roleText}</p>
                </div>
              </div>
            </div>
          </aside>

          {/* Right Detail Surface */}
          <div className="help-main">
            <Dialog.Close asChild>
              <button
                type="button"
                className="icon-button help-close-btn"
                aria-label={isEn ? "Close help" : "Đóng trợ giúp"}
              >
                <X size={18} aria-hidden="true" />
              </button>
            </Dialog.Close>

            <div className="help-main-scroll">
              {activeSection === "quickstart" && (
                <section className="help-section">
                  <header className="help-section-header">
                    <h2>{isEn ? "Quick Start" : "Hướng dẫn sử dụng"}</h2>
                    <p>
                      {isEn
                        ? "Learn how to upload materials, verify citations side-by-side, and generate grounded study quizzes."
                        : "Làm quen nhanh quy trình quản lý học liệu, hỏi đáp đối chiếu trang nguồn và tự ôn tập chủ động."}
                    </p>
                  </header>

                  <div className="help-block">
                    <h3 className="help-block-title">
                      {isEn ? "Study Workflows" : "Quy trình học tập chính"}
                    </h3>
                    <div className="help-mode-grid">
                      <button
                        type="button"
                        className={`help-mode-card${quickMode === "qa" ? " selected" : ""}`}
                        aria-pressed={quickMode === "qa"}
                        onClick={() => setQuickMode("qa")}
                      >
                        <BookOpen size={18} aria-hidden="true" />
                        <strong>
                          {isEn
                            ? "Source-Grounded Q&A"
                            : "Hỏi đáp & Đối chiếu nguồn"}
                        </strong>
                        <span>
                          {isEn
                            ? "Ask natural questions on PDF/Word files and inspect the exact cited page side-by-side."
                            : "Đặt câu hỏi trực tiếp trên PDF/Word và mở ngay đúng trang tài liệu gốc ở khung song song."}
                        </span>
                      </button>

                      <button
                        type="button"
                        className={`help-mode-card${quickMode === "quiz" ? " selected" : ""}`}
                        aria-pressed={quickMode === "quiz"}
                        onClick={() => setQuickMode("quiz")}
                      >
                        <GraduationCap size={18} aria-hidden="true" />
                        <strong>
                          {isEn
                            ? "Quiz & 3D Flashcards"
                            : "Trắc nghiệm & Thẻ nhớ 3D"}
                        </strong>
                        <span>
                          {isEn
                            ? "Generate 4-option quizzes and 3D flip flashcards verified against real source chunk IDs."
                            : "Sinh đề trắc nghiệm 4 đáp án và thẻ lật 3D có kiểm chứng chặt chẽ theo từng đoạn trích gốc."}
                        </span>
                      </button>
                    </div>
                  </div>

                  <div className="help-block">
                    <h3 className="help-block-title">
                      {quickMode === "qa"
                        ? isEn
                          ? "3 Steps to Verified Answers"
                          : "3 bước hỏi đáp có kiểm chứng"
                        : isEn
                          ? "3 Steps to Active Recall"
                          : "3 bước ôn tập chủ động"}
                    </h3>
                    <p className="help-block-subtitle">
                      {quickMode === "qa"
                        ? isEn
                          ? "Every answer strictly uses authorized documents inside your chosen scope."
                          : "Mọi câu trả lời chỉ sử dụng tài liệu hợp lệ trong phạm vi bạn đã chọn."
                        : isEn
                          ? "Click Quiz & Flashcards in any conversation header to launch the studio."
                          : "Bấm nút Trắc nghiệm & Thẻ nhớ trên thanh tiêu đề của bất kỳ cuộc hội thoại nào."}
                    </p>
                    <div className="help-card-list">
                      {quickMode === "qa" ? (
                        <>
                          <div className="help-row">
                            <div>
                              <strong>
                                {isEn
                                  ? "1. Choose study materials"
                                  : "1. Chọn học liệu"}
                              </strong>
                              <p>
                                {isEn
                                  ? "Open Subjects or Documents to upload PDF/Word files or enroll in a course."
                                  : "Mở Môn học hoặc Tài liệu để tải PDF/Word cá nhân hoặc đăng ký lớp học phần."}
                              </p>
                            </div>
                            <span className="help-pill">
                              {isEn ? "PDF / DOCX" : "PDF / Word"}
                            </span>
                          </div>
                          <div className="help-row">
                            <div>
                              <strong>
                                {user.role === "ADMIN"
                                  ? isEn
                                    ? "2. Monitor indexing status"
                                    : "2. Quản lý trạng thái xử lý"
                                  : isEn
                                    ? "2. Ask or summarize"
                                    : "2. Đặt câu hỏi hoặc tóm tắt"}
                              </strong>
                              <p>
                                {user.role === "ADMIN"
                                  ? isEn
                                    ? "Ensure documents reach Ready status before students query them."
                                    : "Kiểm tra trạng thái xử lý. Tài liệu đạt Sẵn sàng mới được dùng để hỏi đáp."
                                  : isEn
                                    ? "Start a conversation, ask specific questions, or summarize by page range."
                                    : "Tạo hội thoại mới, đặt câu hỏi cụ thể hoặc chọn tóm tắt theo khoảng trang."}
                              </p>
                            </div>
                            <span className="help-pill">
                              {isEn ? "Hybrid + Rerank" : "Hybrid + Rerank"}
                            </span>
                          </div>
                          <div className="help-row">
                            <div>
                              <strong>
                                {isEn
                                  ? "3. Verify citations"
                                  : "3. Kiểm chứng trang nguồn"}
                              </strong>
                              <p>
                                {isEn
                                  ? "Click any citation chip to open the fitted PDF/Word page with highlighted evidence."
                                  : "Bấm vào trích dẫn để mở ngay trang PDF/Word vừa khung kèm đoạn bôi sáng."}
                              </p>
                            </div>
                            <span className="help-pill accent">
                              {isEn ? "Fit Page" : "Vừa trang PDF"}
                            </span>
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="help-row">
                            <div>
                              <strong>
                                {isEn
                                  ? "1. Pick topic & count"
                                  : "1. Chọn chủ đề & số câu"}
                              </strong>
                              <p>
                                {isEn
                                  ? "Enter an optional focus topic and pick 3, 5, or 8 questions."
                                  : "Nhập chủ đề trọng tâm (hoặc bỏ trống để phủ toàn bộ tài liệu) và chọn 3, 5 hoặc 8 câu."}
                              </p>
                            </div>
                            <span className="help-pill">3 / 5 / 8</span>
                          </div>
                          <div className="help-row">
                            <div>
                              <strong>
                                {isEn
                                  ? "2. Practice & flip 3D cards"
                                  : "2. Làm bài & lật thẻ 3D"}
                              </strong>
                              <p>
                                {isEn
                                  ? "Get instant grading in Quiz mode or flip 3D flashcards with Space."
                                  : "Nhận chấm điểm tức thời ở chế độ Trắc nghiệm hoặc bấm Space để lật thẻ nhớ 3D."}
                              </p>
                            </div>
                            <span className="help-pill">Space</span>
                          </div>
                          <div className="help-row">
                            <div>
                              <strong>
                                {isEn
                                  ? "3. Jump to source page"
                                  : "3. Đối chiếu lời giải"}
                              </strong>
                              <p>
                                {isEn
                                  ? "Every explanation includes a verified source jump button opening the exact page."
                                  : "Mỗi đáp án đều có nút mở thẳng trang PDF/Word gốc chứng minh ngay bên khung phải."}
                              </p>
                            </div>
                            <span className="help-pill accent">chunk_id</span>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                </section>
              )}

              {activeSection === "rag" && (
                <section className="help-section">
                  <header className="help-section-header">
                    <h2>
                      {isEn ? "RAG Q&A & Citations" : "Hỏi đáp & Trích dẫn RAG"}
                    </h2>
                    <p>
                      {isEn
                        ? "How retrieval, bilingual answers, summaries, and inline source verification work."
                        : "Cơ chế truy xuất lai, chuyển đổi ngôn ngữ song ngữ, tóm tắt tài liệu dài và đối chiếu trích dẫn."}
                    </p>
                  </header>
                  <div className="help-block">
                    <div className="help-card-list">
                      <div className="help-row">
                        <div>
                          <strong>
                            {isEn
                              ? "Bilingual Interface & AI"
                              : "Song ngữ Việt – Anh tức thì"}
                          </strong>
                          <p>
                            {isEn
                              ? "Click the Globe icon on the topbar to switch both the interface and AI answers between Tiếng Việt and English."
                              : "Bấm biểu tượng quả địa cầu trên thanh trên cùng để đổi đồng thời cả giao diện lẫn ngôn ngữ trả lời AI."}
                          </p>
                        </div>
                        <span className="help-pill accent">VI ↔ EN</span>
                      </div>
                      <div className="help-row">
                        <div>
                          <strong>
                            {isEn
                              ? "Whole & Page-Range Summaries"
                              : "Tóm tắt toàn văn & theo khoảng trang"}
                          </strong>
                          <p>
                            {isEn
                              ? "Use Summarize document or pick a custom start/end page range for long textbooks."
                              : "Dùng Tóm tắt tài liệu hoặc Chọn phạm vi để tóm tắt theo khoảng trang/đoạn cho giáo trình dài."}
                          </p>
                        </div>
                        <span className="help-pill">
                          {isEn ? "Up to 200k chars" : "Tối đa 200K ký tự"}
                        </span>
                      </div>
                      <div className="help-row">
                        <div>
                          <strong>
                            {isEn
                              ? "Two-Stage Hybrid Retrieval"
                              : "Truy xuất lai 2 giai đoạn"}
                          </strong>
                          <p>
                            {isEn
                              ? "Combines semantic vector search + BM25 lexical matching (RRF) with an academic reranker."
                              : "Kết hợp tìm kiếm ngữ nghĩa Vector + từ khóa BM25 (RRF) và tầng xếp hạng lại Reranker."}
                          </p>
                        </div>
                        <span className="help-pill">Hit@5 100%</span>
                      </div>
                      <div className="help-row">
                        <div>
                          <strong>
                            {isEn
                              ? "Resizable Split-Screen Evidence"
                              : "Khung đối chiếu song song kéo giãn"}
                          </strong>
                          <p>
                            {isEn
                              ? "Drag the vertical divider between Chat and PDF/Word to resize; double-click to reset."
                              : "Kéo thanh chia giữa khung Chat và PDF/Word để điều chỉnh độ rộng; nhấp đúp để đặt lại."}
                          </p>
                        </div>
                        <span className="help-pill">Split View</span>
                      </div>
                    </div>
                  </div>
                </section>
              )}

              {activeSection === "documents" && (
                <section className="help-section">
                  <header className="help-section-header">
                    <h2>
                      {isEn
                        ? "Documents & Course Access"
                        : "Tài liệu & Lớp học phần"}
                    </h2>
                    <p>
                      {isEn
                        ? "Supported file formats, sharing scopes, and course enrollment access control."
                        : "Định dạng tệp hỗ trợ, phạm vi chia sẻ và cơ chế phân quyền theo lớp học phần (SUBJECT RBAC)."}
                    </p>
                  </header>
                  <div className="help-block">
                    <div className="help-card-list">
                      <div className="help-row">
                        <div>
                          <strong>
                            {isEn ? "Supported Formats" : "Định dạng hỗ trợ"}
                          </strong>
                          <p>
                            {isEn
                              ? "Upload up to 20 PDF, DOC, or DOCX files per batch. Heading-aware chunking preserves chapter context."
                              : "Tải tối đa 20 tệp PDF, DOC hoặc DOCX mỗi đợt. Hệ thống tự gắn ngữ cảnh Chương/Mục khi tách đoạn."}
                          </p>
                        </div>
                        <span className="help-pill">PDF · DOC · DOCX</span>
                      </div>
                      <div className="help-row">
                        <div>
                          <strong>
                            {isEn
                              ? "Private vs. Subject Scope"
                              : "Phạm vi Riêng tư & Môn học"}
                          </strong>
                          <p>
                            {isEn
                              ? "Private files belong only to you. Subject files are shared with enrolled students and assigned lecturers."
                              : "Tài liệu Riêng tư chỉ mình bạn truy cập. Tài liệu Môn học chia sẻ theo lớp học phần đã đăng ký."}
                          </p>
                        </div>
                        <span className="help-pill accent">SUBJECT RBAC</span>
                      </div>
                      <div className="help-row">
                        <div>
                          <strong>
                            {isEn
                              ? "Indexing Status"
                              : "Trạng thái lập chỉ mục"}
                          </strong>
                          <p>
                            {isEn
                              ? "Documents must show Ready (green) before Q&A. If Failed, click Retry processing."
                              : "Tài liệu cần ở trạng thái Sẵn sàng để hỏi đáp. Nếu lỗi, bấm Thử xử lý lại ngay trong danh sách."}
                          </p>
                        </div>
                        <span className="help-pill">READY</span>
                      </div>
                    </div>
                  </div>
                </section>
              )}

              {activeSection === "shortcuts" && (
                <section className="help-section">
                  <header className="help-section-header">
                    <h2>{isEn ? "Keyboard Shortcuts" : "Phím tắt bàn phím"}</h2>
                    <p>
                      {isEn
                        ? "Navigate conversations, study flashcards, and inspect PDF/Word documents faster."
                        : "Thao tác nhanh hơn khi soạn câu hỏi, lật thẻ nhớ 3D và tìm kiếm trong tài liệu."}
                    </p>
                  </header>

                  <div className="help-block">
                    <h3 className="help-block-title">
                      {isEn ? "Chat & Composer" : "Khung hội thoại"}
                    </h3>
                    <div className="help-card-list">
                      <div className="help-row">
                        <div>
                          <strong>
                            {isEn ? "Send question" : "Gửi câu hỏi"}
                          </strong>
                          <p>
                            {isEn
                              ? "Submit the current message immediately."
                              : "Gửi ngay câu hỏi đang soạn tới hệ thống RAG."}
                          </p>
                        </div>
                        <div className="help-kbd-group">
                          <kbd className="help-kbd">Enter</kbd>
                        </div>
                      </div>
                      <div className="help-row">
                        <div>
                          <strong>
                            {isEn
                              ? "Insert new line"
                              : "Xuống dòng trong câu hỏi"}
                          </strong>
                          <p>
                            {isEn
                              ? "Add a line break without sending."
                              : "Ngắt dòng để viết câu hỏi nhiều ý mà chưa gửi."}
                          </p>
                        </div>
                        <div className="help-kbd-group">
                          <kbd className="help-kbd">Shift</kbd>
                          <span>+</span>
                          <kbd className="help-kbd">Enter</kbd>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="help-block">
                    <h3 className="help-block-title">
                      {isEn
                        ? "Document Viewer & 3D Flashcards"
                        : "Trình đọc tài liệu & Thẻ nhớ 3D"}
                    </h3>
                    <div className="help-card-list">
                      <div className="help-row">
                        <div>
                          <strong>
                            {isEn
                              ? "Search inside PDF / Word"
                              : "Tìm từ khóa trong PDF / Word"}
                          </strong>
                          <p>
                            {isEn
                              ? "Open in-document keyword search while focused in the viewer."
                              : "Mở hộp tìm kiếm từ khóa khi đang xem tài liệu nguồn."}
                          </p>
                        </div>
                        <div className="help-kbd-group">
                          <kbd className="help-kbd">⌘ / Ctrl</kbd>
                          <span>+</span>
                          <kbd className="help-kbd">F</kbd>
                        </div>
                      </div>
                      <div className="help-row">
                        <div>
                          <strong>
                            {isEn ? "Flip 3D Flashcard" : "Lật thẻ nhớ 3D"}
                          </strong>
                          <p>
                            {isEn
                              ? "Reveal the verified answer and source page in Flashcard mode."
                              : "Lật xem đáp án được tài liệu chứng minh ở chế độ Thẻ nhớ 3D."}
                          </p>
                        </div>
                        <div className="help-kbd-group">
                          <kbd className="help-kbd">Space</kbd>
                        </div>
                      </div>
                      <div className="help-row">
                        <div>
                          <strong>
                            {isEn
                              ? "Close dialog or search bar"
                              : "Đóng hộp thoại hoặc thanh tìm kiếm"}
                          </strong>
                          <p>
                            {isEn
                              ? "Dismiss active modals, menus, or document search."
                              : "Đóng nhanh cửa sổ nổi, menu hoặc khung tìm kiếm tài liệu."}
                          </p>
                        </div>
                        <div className="help-kbd-group">
                          <kbd className="help-kbd">Esc</kbd>
                        </div>
                      </div>
                    </div>
                  </div>
                </section>
              )}

              {activeSection === "whatsnew" && (
                <section className="help-section">
                  <header className="help-section-header">
                    <h2>{isEn ? "Release Notes" : "Có gì mới"}</h2>
                    <p>
                      {isEn
                        ? "Latest upgrades in Smart Learning RAG graduation edition."
                        : "Các nâng cấp mới nhất trên hệ thống Smart Learning RAG."}
                    </p>
                  </header>
                  <div className="help-block">
                    <div className="help-card-list">
                      <div className="help-row">
                        <div>
                          <strong>
                            {isEn
                              ? "Two-Stage Hybrid Search + Academic Reranker"
                              : "Truy xuất lai Hybrid RRF + Tầng xếp hạng lại Reranker"}
                          </strong>
                          <p>
                            {isEn
                              ? "Achieved 100% Hit@5 and 95.83% Hit@1 on the V2 holdout benchmark with heading-aware chunking."
                              : "Đạt 100% Hit@5 và 95,83% Hit@1 trên tập kiểm định V2 kết hợp tách đoạn nhận diện đề mục."}
                          </p>
                        </div>
                        <span className="help-pill accent">RAG Core</span>
                      </div>
                      <div className="help-row">
                        <div>
                          <strong>
                            {isEn
                              ? "Grounded Quiz & 3D Flashcards Studio"
                              : "Phòng ôn tập Trắc nghiệm & Thẻ nhớ 3D"}
                          </strong>
                          <p>
                            {isEn
                              ? "Generates interactive multiple-choice quizzes and 3D flashcards with strict chunk_id validation."
                              : "Tự động sinh câu hỏi trắc nghiệm và thẻ lật 3D kiểm chứng chặt chẽ nguồn thật."}
                          </p>
                        </div>
                        <span className="help-pill">Active Recall</span>
                      </div>
                      <div className="help-row">
                        <div>
                          <strong>
                            {isEn
                              ? "Full Bilingual UI + Fit-Page PDF Viewer"
                              : "Đổi ngôn ngữ toàn diện & PDF tự động Vừa trang"}
                          </strong>
                          <p>
                            {isEn
                              ? "One-click Globe switcher changes both UI and AI responses; PDF viewer opens fitted to page."
                              : "Icon quả địa cầu đổi đồng thời giao diện & câu trả lời AI; PDF tự động căn vừa trang khi mở."}
                          </p>
                        </div>
                        <span className="help-pill">UX Polish</span>
                      </div>
                    </div>
                  </div>
                </section>
              )}

              {activeSection === "policies" && (
                <section className="help-section">
                  <header className="help-section-header">
                    <h2>
                      {isEn
                        ? "Grounding & Privacy Policies"
                        : "Nguyên tắc trích dẫn & Bảo mật"}
                    </h2>
                    <p>
                      {isEn
                        ? "How Smart Learning RAG prevents hallucinations and protects user documents."
                        : "Cam kết trung thực nguồn học liệu, chống suy diễn và bảo vệ quyền truy cập tài liệu."}
                    </p>
                  </header>
                  <div className="help-block">
                    <div className="help-card-list">
                      <div className="help-row">
                        <div>
                          <strong>
                            {isEn
                              ? "Zero Outside Knowledge"
                              : "Tuyệt đối bám sát tài liệu nguồn"}
                          </strong>
                          <p>
                            {isEn
                              ? "The assistant only answers from retrieved chunks in your selected scope and refuses out-of-scope questions."
                              : "Hệ thống chỉ trả lời dựa trên đoạn trích thuộc phạm vi đã chọn và từ chối rõ ràng khi tài liệu thiếu thông tin."}
                          </p>
                        </div>
                        <span className="help-pill accent">100% OOS</span>
                      </div>
                      <div className="help-row">
                        <div>
                          <strong>
                            {isEn
                              ? "Strict Scope Isolation"
                              : "Cô lập quyền truy cập theo vai trò"}
                          </strong>
                          <p>
                            {isEn
                              ? "Private documents are never visible to other students; SUBJECT documents enforce enrollment policies."
                              : "Tài liệu cá nhân được bảo mật tuyệt đối; tài liệu môn học tuân thủ đăng ký lớp và phân công giảng viên."}
                          </p>
                        </div>
                        <span className="help-pill">RBAC</span>
                      </div>
                      <div className="help-row">
                        <div>
                          <strong>
                            {isEn
                              ? "Manage Account & Quotas"
                              : "Quản lý tài khoản & hạn mức"}
                          </strong>
                          <p>
                            {isEn
                              ? "Inspect daily Q&A quotas, storage limits, and password security inside Account Settings."
                              : "Quản lý hồ sơ, đăng nhập và hạn mức sử dụng hàng ngày tại mục Tài khoản."}
                          </p>
                        </div>
                        <span className="help-pill">
                          {isEn ? "Account" : "Tài khoản"}
                        </span>
                      </div>
                    </div>
                  </div>
                </section>
              )}

              {activeSection === "faq" && (
                <section className="help-section">
                  <header className="help-section-header">
                    <h2>
                      {isEn
                        ? "Frequently Asked Questions"
                        : "Câu hỏi thường gặp"}
                    </h2>
                    <p>
                      {isEn
                        ? "Quick answers to common questions about PDFs, citations, and sign-in."
                        : "Giải đáp nhanh các thắc mắc phổ biến trong quá trình sử dụng hệ thống."}
                    </p>
                  </header>
                  <div className="help-block">
                    <div className="help-card-list">
                      <details className="help-faq-item" open>
                        <summary>
                          {isEn
                            ? "Why did the assistant say there is not enough information?"
                            : "Vì sao trợ lý báo không tìm thấy đủ thông tin trong tài liệu?"}
                        </summary>
                        <p>
                          {isEn
                            ? "To prevent hallucinations, Smart Learning RAG refuses questions whose answers do not appear in the indexed text of the selected scope. Check that the right document or subject is selected."
                            : "Để chống bịa thông tin, hệ thống chủ động từ chối nếu câu hỏi nằm ngoài nội dung văn bản đã lập chỉ mục của tài liệu/môn học đang chọn. Hãy kiểm tra lại phạm vi hội thoại."}
                        </p>
                      </details>
                      <details className="help-faq-item">
                        <summary>
                          {isEn
                            ? "Can I ask in Vietnamese and get an English answer (or vice versa)?"
                            : "Tôi có thể hỏi bằng tiếng Việt nhưng nhận câu trả lời bằng tiếng Anh không?"}
                        </summary>
                        <p>
                          {isEn
                            ? "Yes! Click the Globe icon on the top bar and select English or Tiếng Việt. Both the interface and all AI answers/quizzes immediately switch to your chosen language."
                            : "Có! Hãy bấm biểu tượng quả địa cầu ở góc trên bên phải để chọn English hoặc Tiếng Việt. Cả giao diện lẫn mọi câu trả lời AI/trắc nghiệm đều chuyển ngay theo ngôn ngữ bạn chọn."}
                        </p>
                      </details>
                      <details className="help-faq-item">
                        <summary>
                          {isEn
                            ? "Why can't I sign in with Google on 127.0.0.1?"
                            : "Vì sao đăng nhập Google báo lỗi khi truy cập bằng 127.0.0.1?"}
                        </summary>
                        <p>
                          {isEn
                            ? "Google OAuth restricts raw IP origins. Open the app via http://localhost:5173 instead."
                            : "Google OAuth không chấp nhận địa chỉ IP trực tiếp. Hãy truy cập hệ thống qua địa chỉ http://localhost:5173."}
                        </p>
                      </details>
                    </div>
                  </div>
                </section>
              )}
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
