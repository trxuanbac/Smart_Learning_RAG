import { Moon, Sun } from "lucide-react";
import type { MouseEvent } from "react";
import { useTheme } from "../utils/themeStore";

type ViewTransitionDocument = Document & {
  startViewTransition?: (update: () => void) => { finished: Promise<void> };
};

/**
 * Switch themes. Where View Transitions are supported and motion is allowed,
 * the new theme spreads from the button; otherwise it switches instantly.
 */
export function ThemeToggle({ className = "" }: { className?: string }) {
  const { isDark, toggleTheme } = useTheme();
  const label = isDark
    ? "Chuyển sang giao diện sáng"
    : "Chuyển sang giao diện tối";

  function onClick(event: MouseEvent<HTMLButtonElement>) {
    const doc = document as ViewTransitionDocument;
    const reduced =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!doc.startViewTransition || reduced) {
      toggleTheme();
      return;
    }
    const box = event.currentTarget.getBoundingClientRect();
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    const radius = Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y),
    );
    const root = document.documentElement;
    root.style.setProperty("--reveal-x", `${x}px`);
    root.style.setProperty("--reveal-y", `${y}px`);
    root.style.setProperty("--reveal-r", `${radius}px`);
    root.classList.add("theme-transition");
    doc
      .startViewTransition(toggleTheme)
      .finished.finally(() => root.classList.remove("theme-transition"));
  }

  return (
    <button
      type="button"
      className={`theme-toggle-button ${className}`.trim()}
      onClick={onClick}
      aria-label={label}
      title={label}
    >
      {isDark ? (
        <Sun size={15} aria-hidden="true" />
      ) : (
        <Moon size={15} aria-hidden="true" />
      )}
    </button>
  );
}
