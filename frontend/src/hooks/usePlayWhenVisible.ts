import { useEffect, type RefObject } from "react";

/**
 * Sets data-playing on an element: "true" only while it is on screen and the
 * tab is visible, so a looping CSS animation never runs unseen.
 */
export function usePlayWhenVisible(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    let onScreen = true;
    const sync = () => {
      element.dataset.playing = String(onScreen && !document.hidden);
    };
    const observer =
      typeof IntersectionObserver === "function"
        ? new IntersectionObserver(([entry]) => {
            onScreen = entry.isIntersecting;
            sync();
          })
        : null;
    observer?.observe(element);
    document.addEventListener("visibilitychange", sync);
    sync();
    return () => {
      observer?.disconnect();
      document.removeEventListener("visibilitychange", sync);
    };
  }, [ref]);
}
