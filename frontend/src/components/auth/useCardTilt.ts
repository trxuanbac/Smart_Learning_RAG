import { useCallback, useEffect, useRef } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";

/**
 * Tilts a 3D card toward the pointer by writing CSS variables on the stage
 * element (no React state, so typing never re-renders for it):
 * --px / --py run from -1 to 1, --mx / --my are the pointer in percent for
 * the sheen. Mouse and pen only, and off under reduced motion.
 */
export function useCardTilt<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const frame = useRef(0);

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  const allowed = () =>
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(hover: hover) and (pointer: fine)").matches &&
    !window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const onPointerMove = useCallback((event: ReactPointerEvent<T>) => {
    const element = ref.current;
    if (!element || event.pointerType === "touch" || !allowed()) return;
    const box = element.getBoundingClientRect();
    if (!box.width || !box.height) return;
    const x = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
    const y = Math.min(1, Math.max(0, (event.clientY - box.top) / box.height));
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      element.style.setProperty("--px", (x * 2 - 1).toFixed(3));
      element.style.setProperty("--py", (y * 2 - 1).toFixed(3));
      element.style.setProperty("--mx", `${(x * 100).toFixed(1)}%`);
      element.style.setProperty("--my", `${(y * 100).toFixed(1)}%`);
      element.dataset.tilting = "";
    });
  }, []);

  const onPointerLeave = useCallback(() => {
    const element = ref.current;
    if (!element) return;
    cancelAnimationFrame(frame.current);
    element.style.setProperty("--px", "0");
    element.style.setProperty("--py", "0");
    delete element.dataset.tilting;
  }, []);

  return { ref, onPointerMove, onPointerLeave };
}
