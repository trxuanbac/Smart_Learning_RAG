import { useEffect, useRef, useState } from "react";

const DURATION_MS = 600;

function canAnimate() {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    typeof window.requestAnimationFrame === "function" &&
    !window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/**
 * Shows a whole number that counts up from the previous value (0 on first
 * view) in 600ms with an ease-out curve, like the WeatherGen dashboard.
 * Without motion support or under reduced motion the final value is shown at
 * once, so the number is never wrong for long and tests see the real value.
 */
export function CountUp({
  value,
  format = String,
}: {
  value: number;
  format?: (n: number) => string;
}) {
  const animate = canAnimate();
  const [shown, setShown] = useState(animate ? 0 : value);
  const from = useRef(animate ? 0 : value);

  useEffect(() => {
    if (!canAnimate() || !Number.isFinite(value)) {
      from.current = value;
      setShown(value);
      return;
    }
    const start = performance.now();
    const origin = from.current;
    let frame = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / DURATION_MS);
      const eased = 1 - Math.pow(1 - t, 3);
      setShown(Math.round(origin + (value - origin) * eased));
      if (t < 1) frame = requestAnimationFrame(tick);
      else from.current = value;
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      from.current = value;
    };
  }, [value]);

  return <span className="count-up">{format(shown)}</span>;
}
