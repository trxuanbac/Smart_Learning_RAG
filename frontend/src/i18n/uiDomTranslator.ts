import { useLayoutEffect, useRef } from "react";
import type { AnswerLanguage } from "../types/domain";
import { translateViToEn } from "./enDictionary";

const EXCLUDED_SELECTOR =
  "[data-no-translate], script, style, textarea, code, pre, .katex, .message-text, .answer-content, .docx-wrapper";

const TRANSLATABLE_ATTRS = ["placeholder", "title", "aria-label"] as const;

interface TranslationPair {
  vi: string;
  en: string;
}

const textRecords = new WeakMap<Text, TranslationPair>();
const attrRecords = new WeakMap<Element, Map<string, TranslationPair>>();

function isExcludedElement(element: Element | null): boolean {
  if (!element) return true;
  return Boolean(element.closest(EXCLUDED_SELECTOR));
}

function applyEnglishToText(node: Text, setApplying: (v: boolean) => void) {
  if (isExcludedElement(node.parentElement)) return;
  const current = node.data;
  if (!current || !current.trim()) return;
  const record = textRecords.get(node);
  if (record && current === record.en) return;
  const en = translateViToEn(current);
  if (en !== current) {
    textRecords.set(node, { vi: current, en });
    setApplying(true);
    node.data = en;
    setApplying(false);
  }
}

function applyEnglishToElementAttrs(
  element: Element,
  setApplying: (v: boolean) => void,
) {
  // A textarea's typed text is never touched, but its labels and hint are UI.
  const host = element.tagName === "TEXTAREA" ? element.parentElement : element;
  if (isExcludedElement(host)) return;
  for (const attr of TRANSLATABLE_ATTRS) {
    const current = element.getAttribute(attr);
    if (!current || !current.trim()) continue;
    let map = attrRecords.get(element);
    const record = map?.get(attr);
    if (record && current === record.en) continue;
    const en = translateViToEn(current);
    if (en !== current) {
      if (!map) {
        map = new Map();
        attrRecords.set(element, map);
      }
      map.set(attr, { vi: current, en });
      setApplying(true);
      element.setAttribute(attr, en);
      setApplying(false);
    }
  }
}

function translateSubtreeToEnglish(
  root: Node,
  setApplying: (v: boolean) => void,
) {
  if (root.nodeType === Node.TEXT_NODE) {
    applyEnglishToText(root as Text, setApplying);
    return;
  }
  if (
    root.nodeType !== Node.ELEMENT_NODE &&
    root.nodeType !== Node.DOCUMENT_FRAGMENT_NODE
  ) {
    return;
  }
  if (root.nodeType === Node.ELEMENT_NODE) {
    const el = root as Element;
    if (isExcludedElement(el)) return;
    applyEnglishToElementAttrs(el, setApplying);
  }
  const walker = document.createTreeWalker(
    root,
    NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
  );
  let current: Node | null = walker.nextNode();
  while (current) {
    if (current.nodeType === Node.TEXT_NODE) {
      applyEnglishToText(current as Text, setApplying);
    } else if (current.nodeType === Node.ELEMENT_NODE) {
      applyEnglishToElementAttrs(current as Element, setApplying);
    }
    current = walker.nextNode();
  }
}

function restoreSubtreeToVietnamese(
  root: Node,
  setApplying: (v: boolean) => void,
) {
  const walker = document.createTreeWalker(
    root,
    NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
  );
  let current: Node | null = walker.nextNode();
  while (current) {
    if (current.nodeType === Node.TEXT_NODE) {
      const textNode = current as Text;
      const record = textRecords.get(textNode);
      if (record && textNode.data === record.en) {
        setApplying(true);
        textNode.data = record.vi;
        setApplying(false);
      }
    } else if (current.nodeType === Node.ELEMENT_NODE) {
      const element = current as Element;
      const map = attrRecords.get(element);
      if (map) {
        for (const attr of TRANSLATABLE_ATTRS) {
          const record = map.get(attr);
          if (record && element.getAttribute(attr) === record.en) {
            setApplying(true);
            element.setAttribute(attr, record.vi);
            setApplying(false);
          }
        }
      }
    }
    current = walker.nextNode();
  }
}

/**
 * Synchronizes the entire rendered UI chrome between Vietnamese ("vi") and English ("en")
 * while keeping user input, chat messages, and document previews untouched.
 */
export function useUiDomTranslator(language: AnswerLanguage) {
  const hadEnglishApplied = useRef(false);

  useLayoutEffect(() => {
    if (typeof document === "undefined" || !document.body) return;
    document.documentElement.lang = language;

    let isApplying = false;
    const setApplying = (value: boolean) => {
      isApplying = value;
    };

    if (language === "vi") {
      if (hadEnglishApplied.current) {
        restoreSubtreeToVietnamese(document.body, setApplying);
        hadEnglishApplied.current = false;
      }
      return;
    }

    hadEnglishApplied.current = true;
    translateSubtreeToEnglish(document.body, setApplying);

    const observer = new MutationObserver((mutations) => {
      if (isApplying) return;
      for (const mutation of mutations) {
        if (mutation.type === "characterData") {
          if (mutation.target.nodeType === Node.TEXT_NODE) {
            applyEnglishToText(mutation.target as Text, setApplying);
          }
        } else if (mutation.type === "attributes") {
          if (mutation.target.nodeType === Node.ELEMENT_NODE) {
            applyEnglishToElementAttrs(mutation.target as Element, setApplying);
          }
        } else if (mutation.type === "childList") {
          mutation.addedNodes.forEach((added) => {
            translateSubtreeToEnglish(added, setApplying);
          });
        }
      }
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: [...TRANSLATABLE_ATTRS],
    });

    return () => {
      observer.disconnect();
    };
  }, [language]);
}
