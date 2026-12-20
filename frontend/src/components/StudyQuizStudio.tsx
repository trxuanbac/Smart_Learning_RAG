import { Confetti } from "./ui/Confetti";
import {
  BookOpenCheck,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  GraduationCap,
  History,
  Layers,
  Printer,
  RotateCcw,
  Sparkles,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import { useContext, useEffect, useRef, useState, type FormEvent } from "react";
import { studyQuizApi, type QuizQuestionItem } from "../api/studyQuizApi";
import { EvidencePreviewContext } from "../contexts/EvidencePreviewContext";
import type { AnswerLanguage, MessageSource, UserRole } from "../types/domain";
import { sourceLocation } from "../utils/documentFormat";
import {
  exportStudyQuizMarkdown,
  printStudyQuizSheet,
  quizHistoryStore,
  type QuizAttemptRecord,
} from "../utils/studyQuizExport";
import { studySetApi, toStudyItems } from "../api/learningApi";
import { SaveStudySetDialog } from "./learning/SaveStudySetDialog";
import { Button } from "./ui/Button";
import { ErrorNotice, Loading } from "./ui/Feedback";
import "./study-quiz.css";
import { PaperSelect } from "./ui/PaperSelect";

const OPTION_LETTERS = ["A", "B", "C", "D"] as const;

export function StudyQuizStudio({
  conversationId,
  answerLanguage,
  onClose,
  onSourcesGenerated,
  subjectId,
  role,
}: {
  conversationId: string;
  /** The conversation's subject, preselected when saving a study set. */
  subjectId?: string | null;
  /** Lecturers and administrators may save the quiz as a class study set. */
  role?: UserRole;
  answerLanguage: AnswerLanguage;
  onClose: () => void;
  onSourcesGenerated?: (sources: MessageSource[]) => void;
}) {
  const evidencePreview = useContext(EvidencePreviewContext);
  const [mode, setMode] = useState<"quiz" | "flashcards">("quiz");
  const [topic, setTopic] = useState("");
  const [count, setCount] = useState(5);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [items, setItems] = useState<QuizQuestionItem[]>([]);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [cardIndex, setCardIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [mastered, setMastered] = useState<Record<string, boolean>>({});
  const [history, setHistory] = useState<QuizAttemptRecord[]>(() =>
    quizHistoryStore.list(conversationId),
  );
  const recordedCurrentSet = useRef(false);

  useEffect(() => {
    setHistory(quizHistoryStore.list(conversationId));
  }, [conversationId]);

  async function handleGenerate(event: FormEvent) {
    event.preventDefault();
    if (loading) return;
    setLoading(true);
    setError("");
    try {
      const response = await studyQuizApi.generate(conversationId, {
        questionCount: count,
        answerLanguage,
        topic,
      });
      setItems(response.items);
      setAnswers({});
      setCardIndex(0);
      setFlipped(false);
      setMastered({});
      recordedCurrentSet.current = false;
      onSourcesGenerated?.(response.items.map((item) => item.source));
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Không tạo được bộ câu hỏi ôn tập. Vui lòng thử lại.",
      );
    } finally {
      setLoading(false);
    }
  }

  const answeredCount = Object.keys(answers).length;
  const correctCount = items.filter(
    (item) => answers[item.id] === item.correct_index,
  ).length;
  const masteredCount = items.filter((item) => mastered[item.id]).length;
  const activeCard = items[cardIndex];

  useEffect(() => {
    if (
      items.length > 0 &&
      answeredCount === items.length &&
      !recordedCurrentSet.current
    ) {
      recordedCurrentSet.current = true;
      // Keep the server copy for progress across devices; the local history
      // stays the instant view and works offline.
      void studySetApi
        .recordAttempt({
          conversation_id: conversationId,
          mode: "quiz",
          title: topic.trim() || "Ôn tập từ hội thoại",
          correct_count: correctCount,
          total_count: items.length,
          review_items: toStudyItems(
            items.filter((item) => answers[item.id] !== item.correct_index),
          ),
        })
        .catch(() => undefined);
      setHistory(
        quizHistoryStore.add({
          conversationId,
          topic: topic.trim(),
          correctCount,
          totalCount: items.length,
          answerLanguage,
        }),
      );
    }
  }, [
    answeredCount,
    answerLanguage,
    answers,
    conversationId,
    correctCount,
    items,
    topic,
  ]);

  return (
    <section
      className="study-studio"
      aria-label="Không gian ôn tập trắc nghiệm và thẻ ghi nhớ"
    >
      <header className="study-studio-header">
        <div className="study-studio-title">
          <span className="study-studio-icon" aria-hidden="true">
            <GraduationCap size={17} />
          </span>
          <div>
            <h2>Ôn tập chủ động bám nguồn</h2>
            <p className="muted text-xs">
              Trắc nghiệm &amp; Thẻ nhớ 3D sinh trực tiếp từ học liệu kèm định
              vị trang đối chiếu
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {items.length > 0 && (
            <div className="segmented" role="group" aria-label="Chế độ ôn tập">
              <button
                type="button"
                aria-pressed={mode === "quiz"}
                className={mode === "quiz" ? "selected" : ""}
                onClick={() => setMode("quiz")}
              >
                <BookOpenCheck size={13} className="inline mr-1" />
                Trắc nghiệm
              </button>
              <button
                type="button"
                aria-pressed={mode === "flashcards"}
                className={mode === "flashcards" ? "selected" : ""}
                onClick={() => {
                  setMode("flashcards");
                  setFlipped(false);
                }}
              >
                <Layers size={13} className="inline mr-1" />
                Thẻ nhớ 3D
              </button>
            </div>
          )}
          <button
            type="button"
            className="icon-button"
            onClick={onClose}
            aria-label="Đóng không gian ôn tập"
            title="Quay lại hội thoại"
          >
            <X size={17} />
          </button>
        </div>
      </header>

      <form className="study-generator-bar" onSubmit={handleGenerate}>
        <input
          type="text"
          value={topic}
          disabled={loading}
          onChange={(event) => setTopic(event.target.value)}
          placeholder="Chủ đề trọng tâm (bỏ trống = toàn bộ tài liệu trong phạm vi)…"
          aria-label="Chủ đề ôn tập"
          maxLength={300}
        />
        <PaperSelect
          value={count}
          disabled={loading}
          onChange={(event) => setCount(Number(event.target.value))}
          aria-label="Số lượng câu hỏi"
        >
          <option value={3}>3 câu hỏi</option>
          <option value={5}>5 câu hỏi</option>
          <option value={8}>8 câu hỏi</option>
        </PaperSelect>
        <Button type="submit" disabled={loading}>
          <Sparkles size={14} aria-hidden="true" />
          {loading
            ? "Đang biên soạn…"
            : items.length
              ? "Tạo đề mới"
              : "Tạo bộ ôn tập"}
        </Button>
      </form>

      <div className="study-studio-body">
        {error && <ErrorNotice message={error} />}

        {loading ? (
          <div className="study-loading-card">
            <Loading label="Đang trích xuất học liệu, thiết kế câu hỏi và kiểm chứng chunk_id nguồn…" />
          </div>
        ) : items.length === 0 ? (
          <div className="study-empty-card">
            <span className="study-empty-badge" aria-hidden="true">
              <Sparkles size={20} />
            </span>
            <h3>Sẵn sàng kiểm tra mức độ hiểu bài</h3>
            <p className="muted text-xs">
              Bấm <strong>Tạo bộ ôn tập</strong> để hệ thống sinh câu hỏi trắc
              nghiệm 4 đáp án và bộ thẻ ghi nhớ lật 3D. Mỗi đáp án đều được kiểm
              chứng với đoạn trích gốc để bạn mở xem trực tiếp bên khung đối
              chiếu.
            </p>
            {history.length > 0 && (
              <div className="study-history-box">
                <div className="study-history-header">
                  <span>
                    <History size={13} aria-hidden="true" />
                    Lịch sử ôn tập gần đây
                  </span>
                  <button
                    type="button"
                    className="text-link text-xs"
                    onClick={() =>
                      setHistory(quizHistoryStore.clear(conversationId))
                    }
                  >
                    <Trash2
                      size={12}
                      className="inline mr-1"
                      aria-hidden="true"
                    />
                    Xóa lịch sử
                  </button>
                </div>
                <ul className="study-history-list">
                  {history.slice(0, 4).map((entry) => {
                    const pct = Math.round(
                      (entry.correctCount / Math.max(1, entry.totalCount)) *
                        100,
                    );
                    return (
                      <li key={entry.id} className="study-history-row">
                        <span className="truncate">
                          {entry.topic || "Toàn bộ phạm vi"}
                        </span>
                        <span className="badge status-ready">
                          {entry.correctCount}/{entry.totalCount} ({pct}%)
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </div>
        ) : mode === "quiz" ? (
          <div className="study-quiz-view">
            <div className="study-score-banner">
              <Confetti
                fire={
                  items.length > 0 &&
                  answeredCount === items.length &&
                  correctCount / items.length >= 0.8
                }
              />
              <div className="study-score-stats">
                <strong>
                  Kết quả: {correctCount}/{items.length} câu đúng
                </strong>
                <span className="muted text-xs">
                  Đã làm {answeredCount}/{items.length} câu
                </span>
              </div>
              <div className="study-score-track" aria-hidden="true">
                <span
                  style={{
                    width: `${(correctCount / items.length) * 100}%`,
                  }}
                />
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                <Button
                  variant="outline"
                  onClick={() =>
                    exportStudyQuizMarkdown(items, { topic, answerLanguage })
                  }
                  className="study-reset-btn"
                >
                  <Download size={13} aria-hidden="true" />
                  Xuất đề (.md)
                </Button>
                <Button
                  variant="outline"
                  onClick={() =>
                    printStudyQuizSheet(items, { topic, answerLanguage })
                  }
                  className="study-reset-btn"
                >
                  <Printer size={13} aria-hidden="true" />
                  In / Lưu PDF
                </Button>
                {role && role !== "STUDENT" && (
                  <SaveStudySetDialog
                    role={role}
                    items={items}
                    topic={topic}
                    defaultSubjectId={subjectId}
                  />
                )}
                {answeredCount > 0 && (
                  <Button
                    variant="ghost"
                    onClick={() => {
                      setAnswers({});
                      recordedCurrentSet.current = false;
                    }}
                    className="study-reset-btn"
                  >
                    <RotateCcw size={13} />
                    Làm lại
                  </Button>
                )}
              </div>
            </div>

            <div className="study-question-list">
              {items.map((item, qIndex) => {
                const selected = answers[item.id];
                const answered = selected !== undefined;
                return (
                  <article className="study-question-card" key={item.id}>
                    <div className="study-question-top">
                      <span className="study-q-number">Câu {qIndex + 1}</span>
                      <span className="study-q-locator">
                        {item.source.document_name} ·{" "}
                        {sourceLocation(
                          item.source.document_name,
                          item.source.page_number,
                        )}
                      </span>
                    </div>
                    <h3 className="study-q-prompt">{item.question}</h3>
                    <div className="study-options-grid">
                      {item.options.map((opt, optIndex) => {
                        const isChosen = selected === optIndex;
                        const isRight = item.correct_index === optIndex;
                        const stateClass = !answered
                          ? ""
                          : isRight
                            ? " is-correct"
                            : isChosen
                              ? " is-wrong"
                              : " is-dimmed";
                        return (
                          <button
                            key={optIndex}
                            type="button"
                            disabled={answered}
                            className={`study-option-btn${stateClass}`}
                            onClick={() =>
                              setAnswers((prev) => ({
                                ...prev,
                                [item.id]: optIndex,
                              }))
                            }
                          >
                            <span className="study-option-letter">
                              {OPTION_LETTERS[optIndex]}
                            </span>
                            <span className="flex-1 text-left">{opt}</span>
                            {answered && isRight && (
                              <CheckCircle2
                                size={16}
                                className="study-icon-correct shrink-0"
                                aria-hidden="true"
                              />
                            )}
                            {answered && isChosen && !isRight && (
                              <XCircle
                                size={16}
                                className="study-icon-wrong shrink-0"
                                aria-hidden="true"
                              />
                            )}
                          </button>
                        );
                      })}
                    </div>

                    {answered && (
                      <div className="study-explanation-box">
                        <p>
                          <strong>
                            {selected === item.correct_index
                              ? "Chính xác! "
                              : `Chưa đúng (Đáp án chuẩn: ${OPTION_LETTERS[item.correct_index]}). `}
                          </strong>
                          {item.explanation}
                        </p>
                        {evidencePreview && (
                          <button
                            type="button"
                            className="study-source-jump"
                            disabled={evidencePreview.pending}
                            onClick={() =>
                              void evidencePreview.open(item.source)
                            }
                          >
                            <FileText size={13} aria-hidden="true" />
                            Đối chiếu nguồn ·{" "}
                            {sourceLocation(
                              item.source.document_name,
                              item.source.page_number,
                            )}
                          </button>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          </div>
        ) : (
          activeCard && (
            <div className="study-flashcard-view">
              <div className="study-flashcard-meta">
                <span className="font-semibold text-xs">
                  Thẻ {cardIndex + 1} / {items.length}
                </span>
                <span className="study-mastery-pill">
                  Đã thuộc {masteredCount}/{items.length} thẻ
                </span>
              </div>

              <div className="flashcard-scene">
                <div
                  role="button"
                  tabIndex={0}
                  aria-label="Lật thẻ ghi nhớ"
                  className={`flashcard-3d${flipped ? " is-flipped" : ""}`}
                  onClick={() => setFlipped((f) => !f)}
                  onKeyDown={(event) => {
                    if (event.key === " " || event.key === "Enter") {
                      event.preventDefault();
                      setFlipped((f) => !f);
                    }
                  }}
                >
                  <div className="flashcard-face flashcard-front">
                    <span className="flashcard-tag">CÂU HỎI ÔN TẬP</span>
                    <h3>{activeCard.question}</h3>
                    <p className="muted text-xs">
                      Bấm vào thẻ hoặc nhấn phím Space để lật xem đáp án &amp;
                      nguồn
                    </p>
                  </div>

                  <div className="flashcard-face flashcard-back">
                    <span className="flashcard-tag flashcard-tag-answer">
                      ĐÁP ÁN ĐƯỢC TÀI LIỆU CHỨNG MINH
                    </span>
                    <h3>
                      {OPTION_LETTERS[activeCard.correct_index]}.{" "}
                      {activeCard.options[activeCard.correct_index]}
                    </h3>
                    <p className="flashcard-explanation">
                      {activeCard.explanation}
                    </p>
                    {evidencePreview && (
                      <button
                        type="button"
                        className="study-source-jump"
                        onClick={(event) => {
                          event.stopPropagation();
                          void evidencePreview.open(activeCard.source);
                        }}
                      >
                        <FileText size={13} aria-hidden="true" />
                        Mở {activeCard.source.document_name} ·{" "}
                        {sourceLocation(
                          activeCard.source.document_name,
                          activeCard.source.page_number,
                        )}
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="study-flashcard-controls">
                <Button
                  variant="outline"
                  disabled={cardIndex === 0}
                  onClick={() => {
                    setCardIndex((i) => Math.max(0, i - 1));
                    setFlipped(false);
                  }}
                >
                  <ChevronLeft size={15} />
                  Trước
                </Button>

                <Button variant="ghost" onClick={() => setFlipped((f) => !f)}>
                  <RotateCcw size={14} />
                  Lật thẻ
                </Button>

                <Button
                  variant={mastered[activeCard.id] ? "primary" : "outline"}
                  onClick={() =>
                    setMastered((prev) => ({
                      ...prev,
                      [activeCard.id]: !prev[activeCard.id],
                    }))
                  }
                >
                  <CheckCircle2 size={14} />
                  {mastered[activeCard.id]
                    ? "Đã nắm vững"
                    : "Đánh dấu đã thuộc"}
                </Button>

                <Button
                  variant="outline"
                  disabled={cardIndex >= items.length - 1}
                  onClick={() => {
                    setCardIndex((i) => Math.min(items.length - 1, i + 1));
                    setFlipped(false);
                  }}
                >
                  Tiếp
                  <ChevronRight size={15} />
                </Button>
              </div>
            </div>
          )
        )}
      </div>
    </section>
  );
}
