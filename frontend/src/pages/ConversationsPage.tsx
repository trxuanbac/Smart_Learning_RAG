import { useState, type CSSProperties } from "react";
import "./collections.css";
import "./subjects.css";
import "../components/qa-desk.css";
import { Link, useNavigate } from "react-router-dom";
import { Plus, Search, Trash2 } from "lucide-react";
import { ChatAskIcon } from "../components/icons/TopicIcons";
import { conversationApi } from "../api/conversationApi";
import { useAuth } from "../contexts/AuthContext";
import {
  useCollectionPage,
  useDebouncedValue,
} from "../hooks/useCollectionPage";
import type { Conversation, ConversationScope } from "../types/domain";
import { roleHome } from "../utils/roles";
import { formatDate } from "../utils/format";
import { NewConversationForm } from "../components/NewConversationForm";
import { scopeLabel } from "../components/DocumentStatus";
import { Button } from "../components/ui/Button";
import { CountUp } from "../components/ui/CountUp";
import {
  EmptyState,
  ErrorNotice,
  SkeletonRows,
} from "../components/ui/Feedback";
import { ConfirmDialog } from "../components/ui/ConfirmDialog";
import { ConversationActions } from "../components/ConversationActions";
import { PaginationControls } from "../components/PaginationControls";
import { PaperSelect } from "../components/ui/PaperSelect";
export function ConversationsPage({
  startNew = false,
}: {
  startNew?: boolean;
}) {
  const { currentUser } = useAuth();
  const base = roleHome[currentUser!.role];
  const navigate = useNavigate();
  const [creating, setCreating] = useState(startNew);
  const [deleting, setDeleting] = useState<Conversation | null>(null);
  const [search, setSearch] = useState("");
  const [scope, setScope] = useState<ConversationScope | "">("");
  const q = useDebouncedValue(search.trim());
  const conversations = useCollectionPage<Conversation>(
    JSON.stringify([currentUser!.id, q, scope]),
    (options) =>
      conversationApi.listPage({
        ...options,
        q: q || undefined,
        scope: scope || undefined,
      }),
  );
  const filtered = !!(q || scope);
  return (
    <div className="collection-page conversation-collection">
      <header className="subject-hero qa-hero">
        <div className="subject-hero-text">
          <p className="eyebrow">HỎI ĐÁP CÓ NGUỒN</p>
          <h1>
            <span className="subject-hl">
              {startNew ? "Hỏi đáp tài liệu" : "Lịch sử hội thoại"}
            </span>
          </h1>
          <p className="subject-hero-lead">
            Chọn tài liệu hoặc môn học, đặt câu hỏi và kiểm chứng câu trả lời từ
            nguồn.
          </p>
        </div>
        <div className="qa-hero-side">
          <dl className="subject-tally">
            <div>
              <dt>Hội thoại</dt>
              <dd>
                {conversations.data ? (
                  <CountUp value={conversations.data.total} />
                ) : (
                  "–"
                )}
              </dd>
            </div>
          </dl>
          {/* The open form already is the new conversation; no second button. */}
          {!creating && (
            <Button onClick={() => setCreating(true)}>
              <Plus size={16} />
              Hội thoại mới
            </Button>
          )}
        </div>
      </header>
      {creating && (
        <NewConversationForm
          onCreated={(conversation) =>
            navigate(`${base}/conversations/${conversation.id}`)
          }
          onCancel={() => setCreating(false)}
        />
      )}
      <section
        className="panel collection-surface"
        aria-busy={conversations.loading}
      >
        <div className="collection-toolbar">
          <div className="collection-search">
            <Search size={17} aria-hidden="true" />
            <label className="sr-only" htmlFor="conversation-search">
              Tìm hội thoại
            </label>
            <input
              id="conversation-search"
              type="search"
              className="search-input"
              placeholder="Tìm theo tên hội thoại…"
              maxLength={200}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
          <div className="collection-filters">
            <label className="sr-only" htmlFor="conversation-scope">
              Lọc phạm vi hội thoại
            </label>
            <PaperSelect
              id="conversation-scope"
              className="compact-select"
              value={scope}
              onChange={(event) =>
                setScope(event.target.value as ConversationScope | "")
              }
            >
              <option value="">Mọi phạm vi</option>
              {Object.entries(scopeLabel).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </PaperSelect>
          </div>
        </div>
        <div className="collection-summary">
          <h2>Hội thoại của bạn</h2>
          <p
            className="collection-result-count"
            data-testid="library-result-count"
          >
            {conversations.data
              ? `${conversations.data.total} hội thoại${filtered ? " phù hợp" : ""}`
              : conversations.error
                ? "Chưa tải được số kết quả"
                : "Đang tải…"}
          </p>
        </div>
        {conversations.error && conversations.data && (
          <ErrorNotice
            message={conversations.error}
            retry={conversations.reload}
          />
        )}
        {conversations.loading && !conversations.data ? (
          <SkeletonRows label="Đang tải hội thoại…" />
        ) : conversations.error && !conversations.data ? (
          <ErrorNotice
            message={conversations.error}
            retry={conversations.reload}
          />
        ) : conversations.data?.items.length ? (
          <div className="qa-bubbles">
            {conversations.data.items.map((conversation, index) => (
              <div
                key={conversation.id}
                className="resource-row conversation-library-row ti-host"
                data-scope={conversation.scope}
                style={{ "--i": index } as CSSProperties}
              >
                <span className="subject-icon" aria-hidden="true">
                  <ChatAskIcon size={20} />
                </span>
                <Link
                  className="conversation-library-link"
                  to={`${base}/conversations/${conversation.id}`}
                >
                  <h3 title={conversation.title}>{conversation.title}</h3>
                  <p className="conversation-library-metadata">
                    <span className="conversation-scope">
                      {scopeLabel[conversation.scope]}
                    </span>
                    <span>Cập nhật {formatDate(conversation.updated_at)}</span>
                  </p>
                </Link>
                <div className="collection-row-actions">
                  <ConversationActions
                    conversation={conversation}
                    onRenamed={conversations.reload}
                  />
                  <button
                    className="icon-button danger"
                    onClick={() => setDeleting(conversation)}
                    aria-label={`Xóa ${conversation.title}`}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState
            art={filtered ? "search" : "chat"}
            title={
              filtered
                ? "Không có hội thoại phù hợp"
                : "Bắt đầu cuộc trò chuyện đầu tiên"
            }
            description={
              filtered
                ? "Thử tên khác hoặc bỏ bộ lọc phạm vi."
                : "Tạo một hội thoại để hỏi đáp dựa trên tài liệu cá nhân hoặc tài liệu môn học."
            }
          >
            {filtered ? (
              <Button
                variant="outline"
                onClick={() => {
                  setSearch("");
                  setScope("");
                }}
              >
                Xóa bộ lọc
              </Button>
            ) : (
              <Button onClick={() => setCreating(true)}>Tạo hội thoại</Button>
            )}
          </EmptyState>
        )}
        <PaginationControls
          total={conversations.data?.total}
          offset={conversations.offset}
          limit={conversations.limit}
          onOffsetChange={conversations.setOffset}
          loading={conversations.loading}
          noun="hội thoại"
        />
      </section>
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
        title="Xóa hội thoại?"
        description="Nội dung hỏi đáp và nguồn tham khảo của hội thoại này sẽ bị xóa."
        confirmLabel="Xóa hội thoại"
        onConfirm={async () => {
          if (deleting) {
            await conversationApi.delete(deleting.id);
            conversations.reload();
          }
        }}
      />
    </div>
  );
}
