import { createContext, useContext, useState, type ReactNode } from "react";
import type { AnswerLanguage } from "../types/domain";
import { useAnswerLanguageStore } from "../utils/languageStore";
import { useUiDomTranslator } from "../i18n/uiDomTranslator";

interface AnswerLanguageContextValue {
  answerLanguage: AnswerLanguage;
  setAnswerLanguage: (next: AnswerLanguage) => void;
  languageLocked: boolean;
  setLanguageLocked: (locked: boolean) => void;
}

const AnswerLanguageContext = createContext<AnswerLanguageContextValue | null>(
  null,
);

export function AnswerLanguageProvider({ children }: { children: ReactNode }) {
  const parent = useContext(AnswerLanguageContext);
  const { answerLanguage, setAnswerLanguage } = useAnswerLanguageStore();
  const [languageLocked, setLanguageLocked] = useState(false);

  // Only the outermost AnswerLanguageProvider drives DOM UI localization.
  useUiDomTranslator(parent ? "vi" : answerLanguage);

  if (parent) return <>{children}</>;

  return (
    <AnswerLanguageContext.Provider
      value={{
        answerLanguage,
        setAnswerLanguage,
        languageLocked,
        setLanguageLocked,
      }}
    >
      {children}
    </AnswerLanguageContext.Provider>
  );
}

/**
 * Uses the shared workspace language switcher when mounted inside AnswerLanguageProvider,
 * while falling back to isolated component state when rendered standalone in unit tests.
 */
export function useWorkspaceAnswerLanguage(): AnswerLanguageContextValue {
  const context = useContext(AnswerLanguageContext);
  const [fallbackLanguage, setFallbackLanguage] =
    useState<AnswerLanguage>("vi");
  const [fallbackLocked, setFallbackLocked] = useState(false);
  if (context) return context;
  return {
    answerLanguage: fallbackLanguage,
    setAnswerLanguage: setFallbackLanguage,
    languageLocked: fallbackLocked,
    setLanguageLocked: setFallbackLocked,
  };
}
