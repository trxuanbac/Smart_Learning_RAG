import { useSyncExternalStore } from "react";
import type { AnswerLanguage } from "../types/domain";

const STORAGE_KEY = "smart-learning-rag.answer-language";
const listeners = new Set<() => void>();

function readInitialLanguage(): AnswerLanguage {
  if (typeof window === "undefined") return "vi";
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored === "vi" || stored === "en") return stored;
  } catch {
    /* Ignore storage restrictions in private contexts. */
  }
  return "vi";
}

let currentLanguage: AnswerLanguage = readInitialLanguage();

export const languageStore = {
  get(): AnswerLanguage {
    return currentLanguage;
  },
  set(next: AnswerLanguage) {
    if (next !== "vi" && next !== "en") return;
    if (currentLanguage === next) return;
    currentLanguage = next;
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      /* Storage may be unavailable. */
    }
    listeners.forEach((listener) => listener());
  },
  toggle() {
    languageStore.set(currentLanguage === "vi" ? "en" : "vi");
  },
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};

export function useAnswerLanguageStore() {
  const answerLanguage = useSyncExternalStore(
    languageStore.subscribe,
    languageStore.get,
    () => "vi" as AnswerLanguage,
  );
  return {
    answerLanguage,
    setAnswerLanguage: languageStore.set,
    toggleAnswerLanguage: languageStore.toggle,
  };
}
