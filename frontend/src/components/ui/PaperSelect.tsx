import {
  Children,
  Fragment,
  isValidElement,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "../../utils/cn";
import "./paper-select.css";

export type PaperOption = {
  value: string;
  label: string;
  group?: string;
  disabled?: boolean;
};

/** What a native <select> onChange handler reads: event.target.value. */
export type PaperChangeEvent = {
  target: { value: string; name?: string };
  currentTarget: { value: string; name?: string };
};

type Props = {
  /** Accessible name. Without it the name comes from a <label for=id> or the
   * caption text of the <label> that wraps the control. */
  label?: string;
  value?: string | number;
  defaultValue?: string | number;
  /** Options as data; alternatively pass <option>/<optgroup> children. */
  options?: PaperOption[];
  children?: ReactNode;
  onValueChange?: (value: string) => void;
  /** Native-style handler, so a <select> can be swapped in place. */
  onChange?: (event: PaperChangeEvent) => void;
  disabled?: boolean;
  required?: boolean;
  name?: string;
  id?: string;
  className?: string;
  "aria-label"?: string;
  "aria-labelledby"?: string;
  "aria-describedby"?: string;
};

function textOf(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === "boolean")
    return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (isValidElement<{ children?: ReactNode }>(node))
    return textOf(node.props.children);
  return "";
}

type OptionProps = {
  value?: string | number;
  children?: ReactNode;
  disabled?: boolean;
  label?: string;
};

/** Flatten <option>, <optgroup> and fragments into plain option data. */
function readOptions(nodes: ReactNode, group?: string): PaperOption[] {
  const found: PaperOption[] = [];
  Children.forEach(nodes, (node) => {
    if (!isValidElement<OptionProps>(node)) return;
    if (node.type === Fragment) {
      found.push(...readOptions(node.props.children, group));
    } else if (node.type === "optgroup") {
      found.push(...readOptions(node.props.children, node.props.label));
    } else if (node.type === "option") {
      const label = textOf(node.props.children);
      found.push({
        value: String(node.props.value ?? label),
        label,
        group,
        disabled: node.props.disabled,
      });
    }
  });
  return found;
}

/** The caption a wrapping <label> shows before the control. */
function captionBefore(control: HTMLElement): string {
  const label = control.closest("label");
  if (!label || label.htmlFor) return "";
  let text = "";
  for (const node of Array.from(label.childNodes)) {
    if (node.contains(control)) break;
    text += node.textContent ?? "";
  }
  return text.replace(/\s+/g, " ").trim();
}

/**
 * A select whose list is drawn by the page instead of the operating system:
 * a combobox button with a listbox of paper slips. The list is rendered in a
 * portal so a wrapping <label> never re-opens it and no card clips it. It
 * accepts the same <option>/<optgroup> children and onChange as <select>;
 * with a name it submits through a hidden field, which also carries
 * `required` for the browser's form check.
 */
export function PaperSelect({
  label,
  value,
  defaultValue,
  options: given,
  children,
  onValueChange,
  onChange,
  disabled,
  required,
  name,
  id: givenId,
  className,
  "aria-label": ariaLabel,
  "aria-labelledby": labelledBy,
  "aria-describedby": describedBy,
}: Props) {
  const autoId = useId();
  const listId = `${autoId}-list`;
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [place, setPlace] = useState<CSSProperties>({});
  const [inner, setInner] = useState(String(defaultValue ?? ""));
  const [caption, setCaption] = useState("");
  const options = given ?? readOptions(children);
  const current = value === undefined ? inner : String(value);
  const selected = options.findIndex((option) => option.value === current);
  const shown = options[selected] ?? options[0];
  const name_ = label ?? ariaLabel;

  // The wrapping label's caption can change with the page (e.g. "Môn học"
  // becoming "Tài liệu sẵn sàng"), so it is re-read after every render. No
  // dependency list on purpose: the caption is DOM text the props do not
  // describe; the equality guard stops any update loop.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    if (name_ || labelledBy || !button.current) return;
    const next = captionBefore(button.current);
    setCaption((previous) => (previous === next ? previous : next));
  });

  const position = useCallback(() => {
    const box = button.current?.getBoundingClientRect();
    if (!box) return;
    const want = Math.min(300, options.length * 40 + 12);
    const below = window.innerHeight - box.bottom - 12;
    const up = below < want && box.top > below;
    setPlace({
      left: Math.min(box.left, window.innerWidth - box.width - 8),
      minWidth: box.width,
      maxWidth: Math.max(box.width, Math.min(440, window.innerWidth - 24)),
      maxHeight: Math.max(160, Math.min(300, (up ? box.top : below) - 12)),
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

  useEffect(() => {
    if (disabled) setOpen(false);
  }, [disabled]);

  const usable = (index: number) => !options[index]?.disabled;

  const show = () => {
    if (!options.length) return;
    setActive(selected >= 0 ? selected : 0);
    setOpen(true);
  };

  const pick = (index: number) => {
    const option = options[index];
    if (!option || option.disabled) return;
    setOpen(false);
    button.current?.focus();
    if (option.value === current) return;
    if (value === undefined) setInner(option.value);
    onValueChange?.(option.value);
    const target = { value: option.value, name };
    onChange?.({ target, currentTarget: target });
  };

  const step = (from: number, by: number) => {
    let next = from;
    for (let tries = 0; tries < options.length; tries += 1) {
      next = Math.max(0, Math.min(options.length - 1, next + by));
      if (usable(next)) return next;
      if (next === 0 || next === options.length - 1) break;
    }
    return from;
  };

  const keys = (event: KeyboardEvent<HTMLButtonElement>) => {
    const move = (next: number) => {
      event.preventDefault();
      if (!open) show();
      setActive(next);
    };
    const start = selected >= 0 ? selected : 0;
    switch (event.key) {
      case "ArrowDown":
        return open ? move(step(active, 1)) : move(start);
      case "ArrowUp":
        return open ? move(step(active, -1)) : move(start);
      case "Home":
        return open && move(step(-1, 1));
      case "End":
        return open && move(step(options.length, -1));
      case "Enter":
      case " ":
        event.preventDefault();
        return open ? pick(active) : show();
      case "Escape":
        if (open) {
          event.preventDefault();
          event.stopPropagation();
          setOpen(false);
        }
        return;
      case "Tab":
        return setOpen(false);
      default:
        if (event.key.length === 1 && open) {
          const letter = event.key.toLowerCase();
          const starts = (index: number) =>
            usable(index) &&
            options[index].label.toLowerCase().startsWith(letter);
          const after = options.findIndex(
            (_, index) => index > active && starts(index),
          );
          const first = options.findIndex((_, index) => starts(index));
          const hit = after >= 0 ? after : first;
          if (hit >= 0) move(hit);
        }
    }
  };

  let lastGroup: string | undefined;

  return (
    <>
      <button
        ref={button}
        id={givenId}
        type="button"
        role="combobox"
        aria-label={name_ ?? (caption || undefined)}
        aria-labelledby={labelledBy}
        aria-describedby={describedBy}
        aria-required={required || undefined}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open ? `${autoId}-${active}` : undefined}
        className={cn("paper-select", className)}
        data-open={open || undefined}
        data-value={current}
        value={current}
        disabled={disabled}
        onClick={(event) => {
          event.preventDefault();
          if (open) setOpen(false);
          else show();
        }}
        onKeyDown={keys}
      >
        <span className="paper-select-value">
          <span>{shown?.label ?? ""}</span>
          {/* Like a native select, size to the longest choice so the control
              does not jump when the value changes. */}
          {options.length <= 40 &&
            options.map((option, index) => (
              <span
                key={`${option.value}-${index}`}
                className="paper-select-sizer"
                data-label={option.label}
                aria-hidden="true"
              />
            ))}
        </span>
        <ChevronDown size={16} aria-hidden="true" />
      </button>
      {name !== undefined && (
        <input
          className="paper-select-proxy"
          name={name}
          value={current}
          required={required}
          disabled={disabled}
          tabIndex={-1}
          aria-hidden="true"
          onChange={() => undefined}
          onInvalid={() => button.current?.focus()}
        />
      )}
      {open &&
        createPortal(
          <ul
            ref={list}
            id={listId}
            role="listbox"
            className="paper-select-list"
            style={place}
          >
            {options.map((option, index) => {
              const heading =
                option.group && option.group !== lastGroup ? option.group : "";
              lastGroup = option.group;
              return (
                <Fragment key={`${option.value}-${index}`}>
                  {heading && (
                    <li
                      className="paper-select-group"
                      role="presentation"
                      aria-hidden="true"
                    >
                      {heading}
                    </li>
                  )}
                  <li
                    id={`${autoId}-${index}`}
                    role="option"
                    data-index={index}
                    data-value={option.value}
                    aria-selected={index === selected}
                    aria-disabled={option.disabled || undefined}
                    data-active={index === active || undefined}
                    style={{ ["--i" as string]: Math.min(index, 8) }}
                    onPointerEnter={() => usable(index) && setActive(index)}
                    onPointerDown={(event) => event.preventDefault()}
                    onClick={() => pick(index)}
                  >
                    <span>{option.label}</span>
                    {index === selected && (
                      <Check size={15} aria-hidden="true" />
                    )}
                  </li>
                </Fragment>
              );
            })}
          </ul>,
          document.body,
        )}
    </>
  );
}
