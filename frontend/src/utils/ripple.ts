/**
 * Press ripple for buttons (WeatherGen `ripple.ts`): one document listener
 * draws a circle that grows from the pointer and fades. Buttons stay plain
 * elements; the ripple span is decorative, empty and removed when done.
 * Skipped under reduced motion and for disabled buttons.
 */
const SELECTOR = ".button-primary, .button-outline, .button-danger";

function reducedMotion() {
  return (
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export function drawRipple(event: PointerEvent) {
  if (event.button !== 0 || reducedMotion()) return;
  const target = event.target as Element | null;
  const host = target?.closest<HTMLElement>(SELECTOR);
  if (!host || host.matches(":disabled, [aria-disabled='true']")) return;
  const box = host.getBoundingClientRect();
  const size = Math.hypot(box.width, box.height) * 2;
  const ripple = document.createElement("span");
  ripple.className = "ripple";
  ripple.setAttribute("aria-hidden", "true");
  ripple.style.width = ripple.style.height = `${size}px`;
  ripple.style.left = `${event.clientX - box.left - size / 2}px`;
  ripple.style.top = `${event.clientY - box.top - size / 2}px`;
  host.appendChild(ripple);
  const remove = () => ripple.remove();
  ripple.addEventListener("animationend", remove, { once: true });
  window.setTimeout(remove, 900);
}

export function installRipple() {
  document.addEventListener("pointerdown", drawRipple, { passive: true });
}
