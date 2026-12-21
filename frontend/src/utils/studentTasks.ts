import type { StudyProgress, StudySet } from "../api/learningApi";
import { dueLabel } from "./studyTiming";

/** One thing a learner should do today, with the link that does it. */
export interface StudentTask {
  key: string;
  tone: "bad" | "warn" | "info";
  title: string;
  /** Parts shown joined by " · ", each translated on its own. */
  detail: string[];
  action: string;
  to: string;
  rank: number;
}

const DAY = 24 * 60 * 60 * 1000;
/** A set due within this many days counts as "soon". */
const SOON_DAYS = 3;

/** Whether the learner finished at least one round of the set. */
export function isDone(set: StudySet): boolean {
  return (set.my_attempt_count ?? 0) > 0;
}

/** Sets still to do, overdue ones included: a late round is still recorded. */
export function pendingSets(sets: StudySet[]): StudySet[] {
  return sets.filter((set) => set.published && !isDone(set));
}

/**
 * Today's list: overdue sets, sets due in three days, the spaced review of
 * missed questions, then new sets without a close deadline.
 */
export function studentTasks(
  base: string,
  sets: StudySet[],
  progress: StudyProgress,
  now = Date.now(),
): StudentTask[] {
  const tasks: StudentTask[] = [];
  const due =
    progress.review_queue?.length ?? progress.review_items?.length ?? 0;
  if (due > 0)
    tasks.push({
      key: "review",
      tone: "warn",
      title: `Ôn lại ${due} câu đã sai`,
      detail: ["Đến hạn hôm nay theo lịch ôn cách quãng"],
      action: "Ôn ngay",
      to: `${base}/study?review=1`,
      rank: 2,
    });
  for (const set of pendingSets(sets)) {
    const when = set.due_at ? new Date(set.due_at).getTime() : null;
    const meta = [
      set.subject_code,
      `${set.item_count} câu`,
      set.time_limit_minutes ? `${set.time_limit_minutes} phút` : "",
    ].filter(Boolean);
    const setTask = {
      key: `set:${set.id}`,
      title: set.title,
      action: "Làm bài",
      to: `${base}/study?set=${set.id}`,
    };
    if (when !== null && when < now)
      tasks.push({
        ...setTask,
        tone: "bad",
        detail: [`Quá hạn ${dueLabel(set.due_at!)}`, ...meta],
        rank: 0,
      });
    else if (when !== null && when - now <= SOON_DAYS * DAY)
      tasks.push({
        ...setTask,
        tone: "warn",
        detail: [`Hạn ${dueLabel(set.due_at!)}`, ...meta],
        rank: 1,
      });
    else
      tasks.push({
        ...setTask,
        tone: "info",
        detail: [
          set.created_by_name ? `Bộ mới của ${set.created_by_name}` : "Bộ mới",
          ...meta,
        ],
        rank: 3,
      });
  }
  const dueAt = (task: StudentTask) => {
    const set = sets.find((row) => `set:${row.id}` === task.key);
    return set?.due_at ? new Date(set.due_at).getTime() : Infinity;
  };
  return tasks.sort((a, b) => a.rank - b.rank || dueAt(a) - dueAt(b));
}
