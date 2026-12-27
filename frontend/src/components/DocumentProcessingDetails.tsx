import { Check, X } from "lucide-react";
import type { Document } from "../types/domain";
import { ChunkIcon, EmbedIcon, HourglassIcon } from "./icons/TopicIcons";

/** The stage's own icon: cutting passages, building vectors, or waiting. */
function StageIcon({ stage }: { stage?: string | null }) {
  if (stage === "CHUNKING") return <ChunkIcon size={14} live />;
  if (stage === "EMBEDDING" || stage === "STORING")
    return <EmbedIcon size={14} live />;
  return <HourglassIcon size={14} live />;
}

const stageLabels: Record<string, string> = {
  QUEUED: "Đang chờ xử lý",
  CLEANUP: "Dọn dữ liệu xử lý dở",
  LOADING: "Đọc tài liệu",
  OCR: "Nhận dạng chữ OCR",
  CLEANING: "Chuẩn hóa văn bản",
  CHUNKING: "Chia đoạn văn bản",
  EMBEDDING: "Tạo vector tìm kiếm",
  STORING: "Lưu dữ liệu tìm kiếm",
  SAVING: "Hoàn tất tài liệu",
};

const PIPELINE_STEPS: readonly { stage: string; shortLabel: string }[] = [
  { stage: "LOADING", shortLabel: "Đọc tệp" },
  { stage: "OCR", shortLabel: "OCR" },
  { stage: "CLEANING", shortLabel: "Làm sạch" },
  { stage: "CHUNKING", shortLabel: "Cắt đoạn" },
  { stage: "EMBEDDING", shortLabel: "Vector" },
  { stage: "STORING", shortLabel: "Lưu kho" },
];

type StepState = "done" | "active" | "failed" | "pending";

function resolveStepStates(
  document: Document,
  detailed: boolean,
): StepState[] | null {
  const status = document.processing_status;
  const currentStage = document.processing_stage ?? "";
  const stageIndex = PIPELINE_STEPS.findIndex(
    (item) => item.stage === currentStage,
  );
  if (status === "READY" || currentStage === "SAVING") {
    return detailed ? PIPELINE_STEPS.map(() => "done") : null;
  }
  if (status === "FAILED") {
    if (stageIndex < 0 && !detailed) return null;
    return PIPELINE_STEPS.map((_, index) => {
      if (stageIndex < 0) return index === 0 ? "failed" : "pending";
      if (index < stageIndex) return "done";
      if (index === stageIndex) return "failed";
      return "pending";
    });
  }
  if (status === "UPLOADED" || status === "PROCESSING") {
    return PIPELINE_STEPS.map((_, index) => {
      if (stageIndex < 0) return "pending";
      if (index < stageIndex) return "done";
      if (index === stageIndex) return "active";
      return "pending";
    });
  }
  return null;
}

export function DocumentProcessingDetails({
  document,
  detailed = false,
}: {
  document: Document;
  detailed?: boolean;
}) {
  const active =
    document.processing_status === "UPLOADED" ||
    document.processing_status === "PROCESSING";
  const stage = active
    ? ((Object.hasOwn(stageLabels, document.processing_stage ?? "")
        ? stageLabels[document.processing_stage ?? ""]
        : undefined) ??
      (document.processing_status === "UPLOADED"
        ? "Đang chờ xử lý"
        : "Đang xử lý tài liệu"))
    : "";
  const failure =
    document.processing_status === "FAILED"
      ? document.processing_error ||
        "Không xử lý được tài liệu. Bạn có thể thử xử lý lại hoặc kiểm tra tệp gốc."
      : "";
  const stepStates = resolveStepStates(document, detailed);
  if (!stage && !failure && !document.processing_attempts && !stepStates)
    return null;
  return (
    <div
      className={
        detailed
          ? "mt-2 text-xs leading-relaxed"
          : "mt-2 max-w-64 break-words text-xs leading-relaxed"
      }
      aria-live="polite"
    >
      {stage && (
        <p className="muted processing-stage">
          <StageIcon stage={document.processing_stage} />
          {stage}
        </p>
      )}
      {stepStates && (
        <ol
          className={`pipeline-stepper${detailed ? " pipeline-stepper-detailed" : ""}`}
          aria-hidden="true"
          data-testid="document-pipeline-stepper"
        >
          {PIPELINE_STEPS.map((step, index) => {
            const state = stepStates[index];
            return (
              <li
                key={step.stage}
                className="pipeline-step"
                data-state={state}
                title={`${index + 1}/6 · ${step.shortLabel}`}
              >
                <span className="pipeline-step-dot">
                  {state === "done" ? (
                    <Check size={10} strokeWidth={3} />
                  ) : state === "failed" ? (
                    <X size={10} strokeWidth={3} />
                  ) : (
                    <span>{index + 1}</span>
                  )}
                </span>
                <span className="pipeline-step-label">{step.shortLabel}</span>
              </li>
            );
          })}
        </ol>
      )}
      {!!document.processing_attempts && (
        <p className="muted">Lần xử lý {document.processing_attempts}</p>
      )}
      {failure && <p className="mt-1 text-destructive">{failure}</p>}
    </div>
  );
}
