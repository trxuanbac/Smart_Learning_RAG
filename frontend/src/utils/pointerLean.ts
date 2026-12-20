import type { PointerEvent } from "react";

/**
 * A 3D object leans after the mouse: the stage's first child receives
 * --rx/--ry (tilt) and --sx/--sy (where the light falls). Touch and pen
 * leave it alone, so scrolling a phone never wobbles the page.
 */
export function lean(event: PointerEvent<HTMLElement>) {
  if (event.pointerType !== "mouse") return;
  const stage = event.currentTarget;
  const target = stage.firstElementChild as HTMLElement | null;
  if (!target) return;
  const box = stage.getBoundingClientRect();
  const x = (event.clientX - box.left) / box.width - 0.5;
  const y = (event.clientY - box.top) / box.height - 0.5;
  stage.dataset.live = "";
  target.style.setProperty("--ry", `${(x * 30).toFixed(1)}deg`);
  target.style.setProperty("--rx", `${(-y * 14).toFixed(1)}deg`);
  target.style.setProperty("--sx", `${Math.round((x + 0.5) * 100)}%`);
  target.style.setProperty("--sy", `${Math.round((y + 0.5) * 100)}%`);
}

/** Leaving the stage lets the object settle back to its resting pose. */
export function settle(event: PointerEvent<HTMLElement>) {
  const stage = event.currentTarget;
  const target = stage.firstElementChild as HTMLElement | null;
  delete stage.dataset.live;
  for (const name of ["--ry", "--rx", "--sx", "--sy"])
    target?.style.removeProperty(name);
}
