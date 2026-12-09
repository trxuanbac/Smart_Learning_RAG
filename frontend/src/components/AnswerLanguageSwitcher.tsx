import { Globe } from "lucide-react";
import { useWorkspaceAnswerLanguage } from "../contexts/AnswerLanguageContext";

export function AnswerLanguageSwitcher() {
  const { answerLanguage, setAnswerLanguage, languageLocked } =
    useWorkspaceAnswerLanguage();

  return (
    <div
      className="topbar-lang-switcher"
      role="group"
      aria-label="Đổi ngôn ngữ trả lời"
      title={
        answerLanguage === "en"
          ? "Ngôn ngữ trả lời hiện tại: Tiếng Anh (English)"
          : "Ngôn ngữ trả lời hiện tại: Tiếng Việt"
      }
    >
      <Globe size={14} className="topbar-lang-icon" aria-hidden="true" />
      <div className="topbar-lang-options">
        <button
          type="button"
          className={`topbar-lang-btn${answerLanguage === "vi" ? " active" : ""}`}
          aria-pressed={answerLanguage === "vi"}
          disabled={languageLocked}
          onClick={() => setAnswerLanguage("vi")}
        >
          Tiếng Việt
        </button>
        <button
          type="button"
          className={`topbar-lang-btn${answerLanguage === "en" ? " active" : ""}`}
          aria-pressed={answerLanguage === "en"}
          disabled={languageLocked}
          onClick={() => setAnswerLanguage("en")}
        >
          English
        </button>
      </div>
    </div>
  );
}
