import * as Popover from "@radix-ui/react-popover";
import { Bell } from "lucide-react";
import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { studySetApi, type StudySet } from "../api/learningApi";
import { dueLabel } from "../utils/studyTiming";
import "./assignment-bell.css";
export function AssignmentBell({ account }: { account: string }) {
  const key = "study-read:" + account;
  const [rows, setRows] = useState<StudySet[]>([]);
  const [error, setError] = useState(false);
  const [seen, setSeen] = useState<string[]>(() => {
    try {
      const value = JSON.parse(localStorage.getItem(key) || "[]");
      return Array.isArray(value) ? value : [];
    } catch {
      return [];
    }
  });
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let active = true,
      busy = false;
    async function refresh() {
      if (busy || document.hidden) return;
      busy = true;
      try {
        const sets = await studySetApi.list();
        if (active) {
          setRows(sets.filter((s) => s.published && !s.my_attempt_count));
          setError(false);
        }
      } catch {
        if (active) setError(true);
      } finally {
        busy = false;
      }
    }
    void refresh();
    const timer = window.setInterval(refresh, 60000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [open, account]);
  function read(ids: string[]) {
    const next = [...new Set([...ids, ...seen])].slice(0, 1000);
    setSeen(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      /* Continue in memory. */
    }
  }
  const unread = rows.filter((s) => !seen.includes(s.id));
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button
          type="button"
          className="icon-button assignment-bell"
          aria-label={`Thông báo bài tập, ${unread.length} bài mới`}
        >
          <Bell size={17} />
          {unread.length > 0 && (
            <b>{unread.length > 99 ? "99+" : unread.length}</b>
          )}
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          className="assignment-menu"
          align="end"
          sideOffset={10}
          collisionPadding={12}
          aria-label="Bài tập được giao"
        >
          <strong>Bài tập chưa làm</strong>
          {error ? (
            <p>Chưa tải được thông báo.</p>
          ) : !rows.length ? (
            <p>Không có bài nào đang chờ.</p>
          ) : (
            <>
              {unread.length > 0 && (
                <button onClick={() => read(rows.map((s) => s.id))}>
                  Đánh dấu tất cả đã đọc
                </button>
              )}
              {rows.map((s) => (
                <Link
                  key={s.id}
                  data-unread={!seen.includes(s.id)}
                  to={"/student/study?set=" + s.id}
                  onClick={() => {
                    read([s.id]);
                    setOpen(false);
                  }}
                >
                  <b>{s.title}</b>
                  <small>
                    {s.subject_code} · {s.item_count} câu{" "}
                    {s.due_at && " · Hạn " + dueLabel(s.due_at)}
                  </small>
                </Link>
              ))}
            </>
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
