import { useId } from "react";
import { Moon, Sun } from "lucide-react";
import { useTheme, type ThemeMode } from "../../utils/themeStore";
import { useWorkspaceAnswerLanguage } from "../../contexts/AnswerLanguageContext";
import type { AnswerLanguage } from "../../types/domain";

const THEMES: { value: ThemeMode; label: string; hint: string }[] = [
  { value: "light", label: "Sáng", hint: "Giấy kem, mực đen" },
  { value: "dark", label: "Tối", hint: "Dịu mắt khi học buổi tối" },
];

const LANGUAGES: { value: AnswerLanguage; label: string; hint: string }[] = [
  { value: "vi", label: "Tiếng Việt", hint: "Giao diện và câu trả lời" },
  { value: "en", label: "English", hint: "Interface and answers" },
];

/** Colour mode and language, chosen from small previews instead of icons. */
export function AccountAppearancePanel() {
  const { theme, setTheme } = useTheme();
  const { answerLanguage, setAnswerLanguage, languageLocked } =
    useWorkspaceAnswerLanguage();
  const themeId = useId();
  const languageId = useId();

  return (
    <div className="settings-section">
      <header className="settings-section-header">
        <h2>Giao diện</h2>
        <p>Chọn cách không gian học tập hiển thị trên thiết bị này.</p>
      </header>

      <fieldset className="look-group">
        <legend id={themeId}>Chế độ màu</legend>
        <div className="look-options">
          {THEMES.map((option) => (
            <label
              key={option.value}
              className="look-option"
              data-checked={theme === option.value || undefined}
            >
              <input
                type="radio"
                name={`${themeId}-theme`}
                value={option.value}
                checked={theme === option.value}
                onChange={() => setTheme(option.value)}
              />
              <span
                className="look-preview"
                data-look={option.value}
                aria-hidden="true"
              >
                <i className="look-side" />
                <i className="look-page">
                  <b />
                  <b />
                  <b />
                </i>
              </span>
              <span className="look-caption">
                {option.value === "light" ? (
                  <Sun size={15} aria-hidden="true" />
                ) : (
                  <Moon size={15} aria-hidden="true" />
                )}
                <strong>{option.label}</strong>
              </span>
              <small>{option.hint}</small>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="look-group" disabled={languageLocked}>
        <legend id={languageId}>Ngôn ngữ</legend>
        <div className="look-options">
          {LANGUAGES.map((option) => (
            <label
              key={option.value}
              className="look-option"
              data-checked={answerLanguage === option.value || undefined}
              data-no-translate="true"
            >
              <input
                type="radio"
                name={`${languageId}-language`}
                value={option.value}
                checked={answerLanguage === option.value}
                onChange={() => setAnswerLanguage(option.value)}
              />
              <span className="look-flag" aria-hidden="true">
                {option.value.toUpperCase()}
              </span>
              <span className="look-caption">
                <strong>{option.label}</strong>
              </span>
              <small>{option.hint}</small>
            </label>
          ))}
        </div>
        <p className="account-help">
          {languageLocked
            ? "Đang có câu trả lời được tạo; đổi ngôn ngữ sau khi trả lời xong."
            : "Nội dung tài liệu giữ nguyên ngôn ngữ gốc."}
        </p>
      </fieldset>
    </div>
  );
}
