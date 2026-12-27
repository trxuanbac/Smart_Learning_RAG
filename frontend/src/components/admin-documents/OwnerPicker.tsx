import * as Popover from "@radix-ui/react-popover";
import { Check, ChevronsUpDown, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { userApi } from "../../api/userApi";
import type { User } from "../../types/domain";
import type { CollectionPage } from "../../api/page";
import { useDebouncedValue } from "../../hooks/useCollectionPage";
import { roleLabel } from "../../utils/roles";
import { PaginationControls } from "../PaginationControls";
import { Button } from "../ui/Button";
import { EmptyState, ErrorNotice, Loading } from "../ui/Feedback";

function initial(name?: string | null) {
  const word = name?.trim().split(/\s+/).pop() ?? "";
  return word ? word[0].toLocaleUpperCase("vi") : "?";
}

export function OwnerPicker({
  selectedId,
  selectedName,
  onSelect,
}: {
  selectedId: string;
  selectedName?: string;
  onSelect: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const q = useDebouncedValue(search.trim(), 350);
  const [position, setPosition] = useState({ q, offset: 0 });
  const offset = position.q === q ? position.offset : 0;
  const key = JSON.stringify([q, offset]);
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState<{
    key: string;
    data?: CollectionPage<User>;
    loading: boolean;
    error: string;
  }>({ key: "", loading: true, error: "" });
  useEffect(() => {
    if (!open) return;
    let current = true;
    const controller = new AbortController();
    setResult((previous) => ({
      key,
      data: previous.key === key ? previous.data : undefined,
      loading: true,
      error: "",
    }));
    void userApi
      .listPage({
        q: q || undefined,
        offset,
        limit: 20,
        signal: controller.signal,
      })
      .then((data) => {
        if (current) setResult({ key, data, loading: false, error: "" });
      })
      .catch((failure: unknown) => {
        if (current)
          setResult({
            key,
            loading: false,
            error:
              failure instanceof Error
                ? failure.message
                : "Không tải được người dùng.",
          });
      });
    return () => {
      current = false;
      controller.abort();
    };
  }, [open, key, q, offset, version]);
  const current = result.key === key;
  const data = current ? result.data : undefined;
  const loading = !current || result.loading;
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <Button
          variant="outline"
          className="admin-doc-owner-trigger"
          data-selected={selectedId ? "true" : undefined}
          aria-label={`${selectedId ? "Đổi" : "Chọn"} người sở hữu${selectedName ? `: ${selectedName}` : ""}`}
        >
          <span>
            {selectedId
              ? selectedName || "Người sở hữu đã chọn"
              : "Người sở hữu"}
          </span>
          <ChevronsUpDown
            size={15}
            className="admin-doc-owner-chevron"
            aria-hidden="true"
          />
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          className="admin-doc-owner-popover"
          align="start"
          sideOffset={6}
          collisionPadding={12}
          aria-label="Chọn người sở hữu tài liệu"
        >
          <div className="collection-search admin-doc-owner-search">
            <Search size={16} aria-hidden="true" />
            <label className="sr-only" htmlFor="owner-picker-search">
              Tìm người sở hữu theo tên hoặc email
            </label>
            <input
              id="owner-picker-search"
              type="search"
              className="search-input"
              value={search}
              maxLength={255}
              placeholder="Tên hoặc email…"
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
          <p className="admin-doc-picker-hint">
            Bao gồm tài khoản đang hoạt động và đã khóa.
          </p>
          {current && result.error ? (
            <ErrorNotice
              message={result.error}
              retry={() => setVersion((value) => value + 1)}
            />
          ) : loading ? (
            <Loading label="Đang tải người dùng…" />
          ) : data?.items.length ? (
            <ul
              className="admin-doc-picker-list"
              aria-label="Kết quả người sở hữu"
            >
              {data.items.map((owner, index) => (
                <li key={owner.id}>
                  <button
                    type="button"
                    className="admin-doc-picker-option"
                    aria-pressed={owner.id === selectedId}
                    style={{ ["--i" as string]: Math.min(index, 8) }}
                    onClick={() => {
                      onSelect(owner.id);
                      setOpen(false);
                    }}
                  >
                    <span
                      className="adl-avatar admin-doc-picker-avatar"
                      data-role={owner.role}
                      aria-hidden="true"
                    >
                      {initial(owner.full_name)}
                    </span>
                    <span className="admin-doc-picker-identity">
                      <strong>{owner.full_name}</strong>
                      <span title={owner.email}>{owner.email}</span>
                    </span>
                    <span className="admin-doc-picker-trailing">
                      <small
                        className="admin-doc-picker-role"
                        data-role={owner.role}
                        data-locked={!owner.is_active || undefined}
                      >
                        {roleLabel[owner.role]}
                        {!owner.is_active ? " · Đã khóa" : ""}
                      </small>
                      {owner.id === selectedId && (
                        <Check
                          size={15}
                          className="admin-doc-picker-check"
                          aria-hidden="true"
                        />
                      )}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState
              title="Không tìm thấy người dùng"
              description="Thử tên hoặc địa chỉ email khác."
            />
          )}
          <PaginationControls
            total={data?.total}
            offset={offset}
            limit={20}
            loading={loading}
            onOffsetChange={(next) => setPosition({ q, offset: next })}
            noun="người dùng"
          />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
