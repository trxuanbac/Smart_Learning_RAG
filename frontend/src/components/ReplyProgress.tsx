import { Check } from "lucide-react";
import type { ComponentType } from "react";
import type { ChatStage } from "../api/chatStream";
import {
  AnswerIcon,
  HourglassIcon,
  HybridSearchIcon,
  VerifyIcon,
} from "./icons/TopicIcons";

const steps: {
  stage: ChatStage;
  label: string;
  icon: ComponentType<{ size?: number; live?: boolean }>;
}[] = [
  { stage: "retrieving", label: "Tìm nguồn", icon: HybridSearchIcon },
  { stage: "generating", label: "Viết câu trả lời", icon: AnswerIcon },
  { stage: "validating", label: "Kiểm chứng trích dẫn", icon: VerifyIcon },
  { stage: "saving", label: "Lưu hội thoại", icon: HourglassIcon },
];

/**
 * Pipeline stepper for a pending answer. It only advances on stages the server
 * reported, so it never suggests progress that has not happened. The adjacent
 * role="status" line remains the announced text; this view is visual only.
 */
export function ReplyProgress({
  stage,
  sourceCount,
}: {
  stage?: ChatStage;
  sourceCount?: number;
}) {
  const current = stage ? steps.findIndex((step) => step.stage === stage) : -1;
  return (
    <ol className="reply-progress" aria-hidden="true">
      {steps.map((step, index) => {
        const state =
          index < current ? "done" : index === current ? "active" : "pending";
        const label =
          step.stage === "retrieving" &&
          sourceCount !== undefined &&
          sourceCount > 0
            ? `${step.label} (${sourceCount} đoạn)`
            : step.label;
        return (
          <li
            key={step.stage}
            className="reply-progress-step"
            data-state={state}
          >
            <span className="reply-progress-marker">
              {state === "done" && <Check size={11} strokeWidth={3} />}
            </span>
            <span className="reply-progress-label">
              <step.icon size={14} live={state === "active"} />
              {label}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
