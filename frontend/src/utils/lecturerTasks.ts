import type {
  StudySet,
  SubjectInsights,
  TeachingSubject,
} from "../api/learningApi";
import { dueLabel } from "./studyTiming";

const DAY = 86_400_000;
/** Sets due within this many days count as "due soon". */
const SOON_DAYS = 3;
/** A finished deadline stays on the to-do list this long, to read results. */
const RECENT_DAYS = 7;

export type Tone = "bad" | "warn" | "info" | "wait";
export interface Task {
  key: string;
  tone: Tone;
  rank: number;
  title: string;
  detail: string;
  to: string;
  action: string;
}

/** What a lecturer should look at today, most urgent first. */
export function attentionTasks(
  base: string,
  subjects: TeachingSubject[],
  sets: StudySet[],
  now = Date.now(),
): Task[] {
  const tasks: Task[] = [];
  for (const row of subjects) {
    if (row.failed_count > 0)
      tasks.push({
        key: `failed-${row.subject_id}`,
        tone: "bad",
        rank: 0,
        title: `${row.failed_count} tài liệu ${row.subject_code} xử lý lỗi`,
        detail: "Học viên chưa hỏi được trên các tài liệu này.",
        to: `${base}/documents?subject_id=${row.subject_id}&status=FAILED`,
        action: "Xử lý lại",
      });
    else if (row.ready_count === 0 && row.processing_count === 0)
      tasks.push({
        key: `empty-${row.subject_id}`,
        tone: "info",
        rank: 5,
        title: `${row.subject_code} chưa có tài liệu sẵn sàng`,
        detail: "Tải giáo trình lên để học viên hỏi đáp và để sinh câu hỏi.",
        to: `${base}/documents?subject_id=${row.subject_id}`,
        action: "Tải tài liệu",
      });
    else if (row.processing_count > 0)
      tasks.push({
        key: `processing-${row.subject_id}`,
        tone: "wait",
        rank: 6,
        title: `${row.processing_count} tài liệu ${row.subject_code} đang xử lý`,
        detail: "Tài liệu sẽ dùng được khi chuyển sang Sẵn sàng.",
        to: `${base}/documents?subject_id=${row.subject_id}`,
        action: "Xem",
      });
    if (row.ready_count > 0 && row.study_set_count === 0)
      tasks.push({
        key: `noset-${row.subject_id}`,
        tone: "info",
        rank: 4,
        title: `${row.subject_code} chưa có bộ ôn tập`,
        detail: `Sinh câu hỏi từ ${row.ready_count} tài liệu đã sẵn sàng.`,
        to: `${base}/study-sets/new?subject_id=${row.subject_id}`,
        action: "Soạn bộ",
      });
  }
  for (const set of sets) {
    if (!set.can_manage) continue;
    const takers = set.taker_count ?? 0;
    if (!set.published) {
      tasks.push({
        key: `draft-${set.id}`,
        tone: "info",
        rank: 2,
        title: `“${set.title}” còn là bản nháp`,
        detail: `${set.subject_code} · ${set.item_count} câu · học viên chưa thấy bộ này.`,
        to: `${base}/study-sets/${set.id}`,
        action: "Hoàn tất",
      });
      continue;
    }
    if (!set.due_at) continue;
    const left = new Date(set.due_at).getTime() - now;
    if (left >= 0 && left <= SOON_DAYS * DAY)
      tasks.push({
        key: `soon-${set.id}`,
        tone: "warn",
        rank: 1,
        title: `“${set.title}” đến hạn ${dueLabel(set.due_at)}`,
        detail: `${set.subject_code} · ${takers} học viên đã làm.`,
        to: `${base}/study-sets/${set.id}/results`,
        action: "Theo dõi",
      });
    else if (left < 0 && -left <= RECENT_DAYS * DAY)
      tasks.push({
        key: `closed-${set.id}`,
        tone: "info",
        rank: 3,
        title: `“${set.title}” đã hết hạn`,
        detail: `${set.subject_code} · ${takers} học viên đã làm; xem câu lớp hay sai.`,
        to: `${base}/study-sets/${set.id}/results`,
        action: "Xem kết quả",
      });
  }
  return tasks.sort((a, b) => a.rank - b.rank);
}

export interface ClassActivity {
  questions: number;
  answers: number;
  sourced: number;
  helpful: number;
  unhelpful: number;
  daily: { day: string; count: number }[];
  keywords: { term: string; count: number }[];
  pages: {
    document_id: string;
    document_name: string;
    page_number: number;
    count: number;
    subject_code: string;
  }[];
}

/** Sum the anonymous insights of every subject a lecturer teaches. */
export function mergeInsights(list: SubjectInsights[]): ClassActivity {
  const days = new Map<string, number>();
  const terms = new Map<string, number>();
  const pages: ClassActivity["pages"] = [];
  let questions = 0;
  let answers = 0;
  let sourced = 0;
  let helpful = 0;
  let unhelpful = 0;
  for (const row of list) {
    questions += row.question_count;
    answers += row.answer_count;
    sourced += row.sourced_answer_count;
    helpful += row.helpful_count;
    unhelpful += row.unhelpful_count;
    for (const point of row.daily_questions)
      days.set(point.day, (days.get(point.day) ?? 0) + point.count);
    for (const keyword of row.keywords)
      terms.set(keyword.term, (terms.get(keyword.term) ?? 0) + keyword.count);
    for (const page of row.top_pages)
      pages.push({ ...page, subject_code: row.subject_code });
  }
  return {
    questions,
    answers,
    sourced,
    helpful,
    unhelpful,
    daily: [...days]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([day, count]) => ({ day, count })),
    keywords: [...terms]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "vi"))
      .slice(0, 10)
      .map(([term, count]) => ({ term, count })),
    pages: pages.sort((a, b) => b.count - a.count).slice(0, 3),
  };
}

export interface WeekDay {
  key: string;
  date: Date;
  sets: StudySet[];
}

/** Today and the next six days, each with the published sets due that day. */
export function weekAhead(sets: StudySet[], now = Date.now()): WeekDay[] {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(start);
    date.setDate(start.getDate() + index);
    const next = new Date(date);
    next.setDate(date.getDate() + 1);
    return {
      key: date.toDateString(),
      date,
      sets: sets.filter((set) => {
        if (!set.published || !set.due_at) return false;
        const due = new Date(set.due_at).getTime();
        return due >= date.getTime() && due < next.getTime();
      }),
    };
  });
}
