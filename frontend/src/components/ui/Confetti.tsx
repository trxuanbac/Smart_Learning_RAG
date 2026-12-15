import { useEffect, useRef, useState } from "react";

const COLORS = [
  "#ffd565",
  "#ffa34c",
  "#ffdcb6",
  "#15803d",
  "#2563eb",
  "#1f1f1f",
];
const PIECES = 18;
const LIFETIME_MS = 1600;

function reducedMotion() {
  return (
    typeof window.matchMedia !== "function" ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/**
 * A short burst of paper pieces (WeatherGen `Confetti`) when `fire` turns
 * true, e.g. a quiz finished with a high score. Decorative, never repeats
 * while `fire` stays true, and off under reduced motion.
 */
export function Confetti({ fire }: { fire: boolean }) {
  const [burst, setBurst] = useState(0);
  const fired = useRef(false);

  useEffect(() => {
    if (!fire) {
      fired.current = false;
      return;
    }
    if (fired.current || reducedMotion()) return;
    fired.current = true;
    setBurst((value) => value + 1);
    const timer = window.setTimeout(() => setBurst(0), LIFETIME_MS);
    return () => window.clearTimeout(timer);
  }, [fire]);

  if (!burst) return null;
  return (
    <span className="confetti" aria-hidden="true" key={burst}>
      {Array.from({ length: PIECES }, (_, index) => {
        const spread = (index / (PIECES - 1)) * 2 - 1;
        return (
          <span
            key={index}
            className="confetti-piece"
            style={
              {
                "--x": `${spread * 160}px`,
                "--y": `${-60 - (index % 5) * 18}px`,
                "--r": `${(index % 2 ? 1 : -1) * (180 + index * 23)}deg`,
                "--delay": `${(index % 6) * 30}ms`,
                background: COLORS[index % COLORS.length],
              } as React.CSSProperties
            }
          />
        );
      })}
    </span>
  );
}
