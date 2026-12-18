import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "./ui/Button";

export function PaginationControls({
  total,
  offset,
  limit,
  onOffsetChange,
  loading = false,
  noun = "kết quả",
}: {
  total?: number;
  offset: number;
  limit: number;
  onOffsetChange: (offset: number) => void;
  loading?: boolean;
  noun?: string;
}) {
  const count = total ?? 0;
  return (
    <div
      className="table-footer flex flex-wrap items-center justify-between gap-3"
      aria-label="Phân trang"
    >
      <span role="status">
        {total === undefined
          ? loading
            ? "Đang tải số kết quả…"
            : "Chưa tải được số kết quả."
          : `${count ? offset + 1 : 0}–${Math.min(offset + limit, count)} / ${count} ${noun}`}
      </span>
      <nav className="flex items-center gap-2" aria-label="Điều hướng trang">
        <Button
          variant="outline"
          disabled={loading || offset === 0}
          onClick={() => onOffsetChange(Math.max(0, offset - limit))}
        >
          <ChevronLeft size={15} />
          Trước
        </Button>
        <span className="text-xs whitespace-nowrap">
          {`Trang ${Math.floor(offset / limit) + 1}${
            total !== undefined
              ? ` / ${Math.max(1, Math.ceil(count / limit))}`
              : ""
          }`}
        </span>
        <Button
          variant="outline"
          disabled={loading || total === undefined || offset + limit >= count}
          onClick={() => onOffsetChange(offset + limit)}
        >
          Sau
          <ChevronRight size={15} />
        </Button>
      </nav>
    </div>
  );
}
