import { Check } from "lucide-react";
import type { ChatStage } from "../api/chatStream";

const steps: { stage: ChatStage; label: string }[] = [
  { stage: "retrieving", label: "Tìm nguồn" },
  { stage: "generating", label: "Viết câu trả lời" },
  { stage: "validating", label: "Kiểm chứng trích dẫn" },
  { stage: "saving", label: "Lưu hội thoại" },
];

/**
 * Pipeline stepper for a pending answer. It only advances on stages the server
 * reported, so it never suggests progress that has not happened. The adjacent
 * role="status" line remains the announced text; this view is visual only.
 */
export function ReplyProgress({ stage }: { stage?: ChatStage }) {
  const current = stage ? steps.findIndex((step) => step.stage === stage) : -1;
  return (
    <ol className="reply-progress" aria-hidden="true">
      {steps.map((step, index) => {
        const state =
          index < current ? "done" : index === current ? "active" : "pending";
        return (
          <li
            key={step.stage}
            className="reply-progress-step"
            data-state={state}
          >
            <span className="reply-progress-marker">
              {state === "done" && <Check size={11} strokeWidth={3} />}
            </span>
            <span className="reply-progress-label">{step.label}</span>
          </li>
        );
      })}
    </ol>
  );
}
