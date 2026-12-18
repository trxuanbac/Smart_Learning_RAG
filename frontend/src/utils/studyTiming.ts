import type { QuestionLevel } from "../api/studyQuizApi";

/** Labels for how deep a question goes (Bloom: remember, understand, apply). */
export const LEVEL_LABEL: Record<QuestionLevel, string> = {
  remember: "Ghi nhớ",
  understand: "Hiểu",
  apply: "Vận dụng",
};

/** ISO instant → value for an <input type="datetime-local"> in local time. */
export function toLocalInput(iso: string | null | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Local datetime-local value → ISO instant with offset, or null when empty. */
export function fromLocalInput(value: string): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** "12:05" style countdown for a number of seconds. */
export function clock(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(safe / 60);
  return `${minutes}:${String(safe % 60).padStart(2, "0")}`;
}

/** Due date as "20/12 23:59", with the year when it is not this year. */
export function dueLabel(iso: string): string {
  const date = new Date(iso);
  const pad = (value: number) => String(value).padStart(2, "0");
  const year =
    date.getFullYear() === new Date().getFullYear()
      ? ""
      : `/${date.getFullYear()}`;
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}${year} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
