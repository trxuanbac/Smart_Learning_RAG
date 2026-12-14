import * as Popover from "@radix-ui/react-popover";
import { Check, Globe } from "lucide-react";
import { useState } from "react";
import { useWorkspaceAnswerLanguage } from "../contexts/AnswerLanguageContext";
import type { AnswerLanguage } from "../types/domain";

const OPTIONS: Array<{ code: AnswerLanguage; label: string; badge: string }> = [
  { code: "vi", label: "Tiếng Việt", badge: "VI" },
  { code: "en", label: "English", badge: "EN" },
];

export function AnswerLanguageSwitcher({
  className = "",
}: {
  className?: string;
}) {
  const { answerLanguage, setAnswerLanguage, languageLocked } =
    useWorkspaceAnswerLanguage();
  const [open, setOpen] = useState(false);

  const label =
    answerLanguage === "en" ? "Change language" : "Đổi ngôn ngữ";

  function choose(code: AnswerLanguage) {
    setAnswerLanguage(code);
    setOpen(false);
  }

  return (
    <Popover.Root
      open={languageLocked ? false : open}
      onOpenChange={(next) => {
        if (!languageLocked) setOpen(next);
      }}
    >
      <Popover.Trigger asChild>
        <button
          type="button"
          data-no-translate="true"
          className={`theme-toggle-button lang-icon-trigger ${className}`.trim()}
          disabled={languageLocked}
          aria-label={label}
          title={`${label} (${answerLanguage === "en" ? "English" : "Tiếng Việt"})`}
        >
          <Globe size={15} aria-hidden="true" />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          data-no-translate="true"
          className="lang-popover"
          side="bottom"
          align="end"
          sideOffset={8}
          collisionPadding={12}
          aria-label={
            answerLanguage === "en" ? "Select language" : "Chọn ngôn ngữ"
          }
        >
          <p className="lang-popover-caption">
            {answerLanguage === "en"
              ? "Language · Interface & AI"
              : "Ngôn ngữ · Giao diện & AI"}
          </p>
          <div className="lang-popover-list" role="menu">
            {OPTIONS.map((option) => {
              const active = answerLanguage === option.code;
              return (
                <button
                  key={option.code}
                  type="button"
                  role="menuitemradio"
                  aria-checked={active}
                  disabled={languageLocked}
                  className={`lang-popover-item${active ? " active" : ""}`}
                  onClick={() => choose(option.code)}
                >
                  <span className="lang-popover-badge">{option.badge}</span>
                  <span className="lang-popover-label">{option.label}</span>
                  {active && (
                    <Check
                      size={14}
                      className="lang-popover-check"
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
