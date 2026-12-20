import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "../../utils/cn";
import "./paper-select.css";

export type PaperOption = { value: string; label: string };

type Props = {
  /** Accessible name; the visible caption stays in the surrounding label. */
  label: string;
  value: string;
  options: PaperOption[];
  onChange: (value: string) => void;
  disabled?: boolean;
  className?: string;
};

/**
 * A select whose list is drawn by the page instead of the operating system:
 * a combobox button with a listbox of paper slips. The list is rendered in a
 * portal so a wrapping <label> never re-opens it and no card clips it.
 */
export function PaperSelect({
  label,
  value,
  options,
  onChange,
  disabled,
  className,
}: Props) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [place, setPlace] = useState<CSSProperties>({});
  const selected = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  );
  const current = options.find((option) => option.value === value);

  const position = useCallback(() => {
    const box = button.current?.getBoundingClientRect();
    if (!box) return;
    const want = Math.min(280, options.length * 40 + 12);
    const below = window.innerHeight - box.bottom - 12;
    const up = below < want && box.top > below;
    setPlace({
      left: box.left,
      minWidth: box.width,
      maxWidth: Math.max(box.width, Math.min(420, window.innerWidth - 24)),
      ...(up
        ? { bottom: window.innerHeight - box.top + 6 }
        : { top: box.bottom + 6 }),
      ["--origin" as string]: up ? "bottom" : "top",
    });
  }, [options.length]);

  useLayoutEffect(() => {
    if (!open) return;
    position();
    const follow = () => position();
    window.addEventListener("resize", follow);
    window.addEventListener("scroll", follow, true);
    return () => {
      window.removeEventListener("resize", follow);
      window.removeEventListener("scroll", follow, true);
    };
  }, [open, position]);

  useEffect(() => {
    if (!open) return;
    const away = (event: PointerEvent) => {
      const target = event.target as Node;
      if (button.current?.contains(target) || list.current?.contains(target))
        return;
      setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    list.current
      ?.querySelector<HTMLElement>(`[data-index="${active}"]`)
      ?.scrollIntoView?.({ block: "nearest" });
  }, [open, active]);

  const show = () => {
    setActive(selected);
    setOpen(true);
  };

  const pick = (index: number) => {
    const option = options[index];
    setOpen(false);
    button.current?.focus();
    if (option && option.value !== value) onChange(option.value);
  };

  const keys = (event: KeyboardEvent<HTMLButtonElement>) => {
    const last = options.length - 1;
    const move = (next: number) => {
      event.preventDefault();
      if (!open) show();
      setActive(Math.max(0, Math.min(last, next)));
    };
    switch (event.key) {
      case "ArrowDown":
        return open ? move(active + 1) : move(selected);
      case "ArrowUp":
        return open ? move(active - 1) : move(selected);
      case "Home":
        return open && move(0);
      case "End":
        return open && move(last);
      case "Enter":
      case " ":
        event.preventDefault();
        return open ? pick(active) : show();
      case "Escape":
        if (open) {
          event.preventDefault();
          setOpen(false);
        }
        return;
      case "Tab":
        return setOpen(false);
      default:
        if (event.key.length === 1 && open) {
          const letter = event.key.toLowerCase();
          const hit = options.findIndex(
            (option, index) =>
              index > active && option.label.toLowerCase().startsWith(letter),
          );
          const wrap = options.findIndex((option) =>
            option.label.toLowerCase().startsWith(letter),
          );
          if (hit >= 0 || wrap >= 0) move(hit >= 0 ? hit : wrap);
        }
    }
  };

  return (
    <>
      <button
        ref={button}
        type="button"
        role="combobox"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? `${id}-list` : undefined}
        aria-activedescendant={open ? `${id}-${active}` : undefined}
        className={cn("paper-select", className)}
        data-open={open || undefined}
        disabled={disabled}
        onClick={(event) => {
          event.preventDefault();
          if (open) setOpen(false);
          else show();
        }}
        onKeyDown={keys}
      >
        <span className="paper-select-value">{current?.label ?? ""}</span>
        <ChevronDown size={16} aria-hidden="true" />
      </button>
      {open &&
        createPortal(
          <ul
            ref={list}
            id={`${id}-list`}
            role="listbox"
            aria-label={label}
            className="paper-select-list"
            style={place}
          >
            {options.map((option, index) => (
              <li
                key={option.value}
                id={`${id}-${index}`}
                role="option"
                data-index={index}
                aria-selected={index === selected}
                data-active={index === active || undefined}
                style={{ ["--i" as string]: Math.min(index, 8) }}
                onPointerEnter={() => setActive(index)}
                onPointerDown={(event) => event.preventDefault()}
                onClick={() => pick(index)}
              >
                <span>{option.label}</span>
                {index === selected && <Check size={15} aria-hidden="true" />}
              </li>
            ))}
          </ul>,
          document.body,
        )}
    </>
  );
}
