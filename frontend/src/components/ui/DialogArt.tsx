/* Small hand-built illustrations for confirmation dialogs. All decorative:
   ConfirmDialog wraps them in an aria-hidden slot. */

/** A door that swings open. `exit-door-lg` for dialogs, plain for inline use. */
export function ExitDoor({ className = "" }: { className?: string }) {
  return (
    <span className={`exit-door ${className}`} aria-hidden="true">
      <span className="exit-door-frame" />
      <span className="exit-door-light" />
      <span className="exit-door-leaf">
        <span className="exit-door-knob" />
      </span>
    </span>
  );
}

/** A bin whose lid tips open while a crumpled page drops in. */
export function TrashArt() {
  return (
    <span className="art-bin" aria-hidden="true">
      <span className="art-bin-paper" />
      <span className="art-bin-lid" />
      <span className="art-bin-body">
        <span />
        <span />
        <span />
      </span>
    </span>
  );
}

/** A padlock; `unlock` lifts the shackle, otherwise it snaps shut. */
export function PadlockArt({ unlock = false }: { unlock?: boolean }) {
  return (
    <span
      className="art-lock"
      data-unlock={unlock || undefined}
      aria-hidden="true"
    >
      <span className="art-lock-shackle" />
      <span className="art-lock-body">
        <span className="art-lock-hole" />
      </span>
    </span>
  );
}

/** A tilted sticky note with a mark, for confirmations that change rather than remove. */
export function NoteArt({ mark = "?" }: { mark?: string }) {
  return (
    <span className="art-note" aria-hidden="true">
      <span className="art-note-tape" />
      <span className="art-note-mark">{mark}</span>
    </span>
  );
}
