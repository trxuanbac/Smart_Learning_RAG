import { BilingualIcon } from "./icons/TopicIcons";
import { useWorkspaceAnswerLanguage } from "../contexts/AnswerLanguageContext";

/**
 * One-click language toggle for the interface and the AI answers: each click
 * switches Tiếng Việt ↔ English. The icon highlights the language in use (VI
 * or EN on the yellow plate) and the title names it, so no menu is needed.
 */
export function AnswerLanguageSwitcher({
  className = "",
}: {
  className?: string;
}) {
  const { answerLanguage, setAnswerLanguage, languageLocked } =
    useWorkspaceAnswerLanguage();

  const english = answerLanguage === "en";
  const label = english ? "Change language" : "Đổi ngôn ngữ";

  return (
    <button
      type="button"
      data-no-translate="true"
      data-lang={answerLanguage}
      className={`theme-toggle-button lang-icon-trigger ${className}`.trim()}
      disabled={languageLocked}
      aria-label={label}
      title={`${label} (${english ? "English" : "Tiếng Việt"})`}
      onClick={() => setAnswerLanguage(english ? "vi" : "en")}
    >
      <BilingualIcon size={17} />
    </button>
  );
}
