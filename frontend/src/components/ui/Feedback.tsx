import { AlertCircle, LoaderCircle } from "lucide-react";
import { Button } from "./Button";
import { EmptyArt, type EmptyArtKind } from "./EmptyArt";
export function ErrorNotice({
  message,
  retry,
}: {
  message: string;
  retry?: () => void;
}) {
  return (
    <div role="alert" className="error-notice">
      <AlertCircle size={18} />
      <span>{message}</span>
      {retry && (
        <Button variant="outline" onClick={retry}>
          Thử lại
        </Button>
      )}
    </div>
  );
}
export function Loading({ label = "Đang tải dữ liệu…" }: { label?: string }) {
  return (
    <div role="status" className="loading">
      <LoaderCircle size={18} className="animate-spin" />
      {label}
    </div>
  );
}
/**
 * Placeholder shaped like the content that is loading, so nothing jumps when
 * data arrives. The label stays available to assistive technology.
 */
export function SkeletonRows({
  rows = 4,
  label = "Đang tải dữ liệu…",
}: {
  rows?: number;
  label?: string;
}) {
  return (
    <div role="status" className="skeleton-rows">
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }, (_, index) => (
        <div className="skeleton-row" aria-hidden="true" key={index}>
          <span className="skeleton skeleton-icon" />
          <span className="skeleton-lines">
            <span className="skeleton skeleton-line" />
            <span className="skeleton skeleton-line short" />
          </span>
          <span className="skeleton skeleton-pill" />
        </div>
      ))}
    </div>
  );
}
export function DashboardSkeleton({
  stats = 3,
  label,
}: {
  stats?: number;
  label: string;
}) {
  return (
    <div role="status" className="dashboard-skeleton">
      <span className="sr-only">{label}</span>
      <div
        className="dashboard-skeleton-stats"
        style={{ gridTemplateColumns: `repeat(${stats}, minmax(0, 1fr))` }}
        aria-hidden="true"
      >
        {Array.from({ length: stats }, (_, index) => (
          <span className="skeleton skeleton-stat" key={index} />
        ))}
      </div>
      <div className="dashboard-skeleton-panel" aria-hidden="true">
        <SkeletonRows rows={3} label="" />
      </div>
    </div>
  );
}
export function EmptyState({
  title,
  description,
  art,
  children,
}: {
  title: string;
  description: string;
  /** Page-level empty states get a small illustration; compact ones omit it. */
  art?: EmptyArtKind;
  children?: React.ReactNode;
}) {
  return (
    <div className={art ? "empty-state has-art" : "empty-state"}>
      {art && <EmptyArt kind={art} />}
      <h3>{title}</h3>
      <p>{description}</p>
      {children}
    </div>
  );
}
