import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  BookOpenCheck,
  Check,
  Download,
  FileSpreadsheet,
  FileText,
  PenLine,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
} from "lucide-react";
import { libraryApi } from "../api/studyLibrary";
import { studySetApi, teachingApi, type StudyItem } from "../api/learningApi";
import { documentApi } from "../api/documentApi";
import { useAsync } from "../hooks/useAsync";
import { useSourcePreview, type PdfSource } from "../hooks/useSourcePreview";
import { SourcePreview } from "../components/SourcePreview";
import { Button, buttonClass } from "../components/ui/Button";
import { CountUp } from "../components/ui/CountUp";
import { ErrorNotice, SkeletonRows } from "../components/ui/Feedback";
import { PaperSelect } from "../components/ui/PaperSelect";
import { sourceLocation } from "../utils/documentFormat";
import { saveBlob } from "../utils/format";
import { LEVEL_LABEL } from "../utils/studyTiming";
import { toneOf } from "../utils/coverTone";
import { pushToast } from "../utils/toastStore";
import "../components/learning/learning.css";
import "../components/learning/dashboard-3d.css";
import "./covers.css";
import "./subjects.css";
import "./study-tools.css";

const LETTERS = ["A", "B", "C", "D"];

function notice(title: string) {
  pushToast({ tone: "success", title });
}

function useTask() {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function run(work: () => Promise<void>) {
    if (busy) return;
    setError("");
    setBusy(true);
    try {
      await work();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return { run, busy, message: error ? <ErrorNotice message={error} /> : null };
}

export default function QuestionBankPage() {
  const subjects = useAsync(() => teachingApi.subjects());
  const [params, setParams] = useSearchParams();
  const selected =
    subjects.data?.find((s) => s.subject_id === params.get("subject_id")) ??
    subjects.data?.[0];

  return (
    <div className="st-tools st-bank">
      <header className="subject-hero qbank-hero">
        <div className="subject-hero-text">
          <p className="eyebrow">GIẢNG DẠY</p>
          <h1>
            <span className="subject-hl">Ngân hàng câu hỏi</span>
          </h1>
          <p className="subject-hero-lead">
            Kho riêng theo môn. Sửa câu ở đây sẽ không thay đổi đề đã giao.
          </p>
        </div>
        <div className="qbank-hero-side">
          {subjects.data && (
            <dl className="subject-tally">
              <div>
                <dt>Môn phụ trách</dt>
                <dd>
                  <CountUp value={subjects.data.length} />
                </dd>
              </div>
            </dl>
          )}
          <Link className={buttonClass("outline")} to="/lecturer/study-sets">
            <BookOpenCheck size={16} aria-hidden="true" />
            Bộ ôn tập
          </Link>
        </div>
      </header>

      {subjects.error ? (
        <ErrorNotice message={subjects.error} retry={subjects.reload} />
      ) : subjects.loading ? (
        <SkeletonRows rows={3} />
      ) : selected ? (
        <>
          <nav className="class-tabs qbank-tabs" aria-label="Chọn môn học">
            {subjects.data?.map((s) => {
              const active = s.subject_id === selected.subject_id;
              return (
                <button
                  key={s.subject_id}
                  type="button"
                  data-tone={toneOf(s.subject_id)}
                  aria-pressed={active}
                  className={`qbank-subject-tab${active ? " selected" : ""}`}
                  onClick={() => setParams({ subject_id: s.subject_id })}
                >
                  <strong>{s.subject_code}</strong>
                  <span>{s.subject_name}</span>
                </button>
              );
            })}
          </nav>
          <Bank key={selected.subject_id} subject={selected.subject_id} />
        </>
      ) : (
        <p className="qbank-empty">Chưa có môn phụ trách.</p>
      )}
    </div>
  );
}

export function ExcelImport({
  subject,
  accept,
}: {
  subject: string;
  accept: (items: StudyItem[]) => Promise<void>;
}) {
  const docs = useAsync(
    () =>
      documentApi.list({
        subject_id: subject,
        processing_status: "READY",
        shared_only: true,
      }),
    [subject],
  );
  const [doc, setDoc] = useState("");
  const [items, setItems] = useState<StudyItem[]>([]);
  const task = useTask();

  return (
    <div className="st-tools">
      <p>
        Chọn một tài liệu nguồn và nhập tối đa 100 câu theo mẫu .xlsx. Cột Trang
        là số trang PDF hoặc số đoạn Word. Đáp án nhập A, B, C hoặc D.
      </p>
      <div className="st-line">
        <Button
          variant="outline"
          disabled={task.busy}
          onClick={() =>
            task.run(async () =>
              saveBlob(await libraryApi.template(), "Mau-cau-hoi.xlsx"),
            )
          }
        >
          <Download size={15} aria-hidden="true" />
          Tải mẫu Excel
        </Button>
        <div className="qbank-select-flex">
          <PaperSelect
            aria-label="Tài liệu nguồn Excel"
            disabled={task.busy}
            value={doc}
            onChange={(e) => {
              setItems([]);
              setDoc(e.target.value);
            }}
          >
            <option value="">Chọn tài liệu nguồn</option>
            {docs.data?.map((d) => (
              <option key={d.id} value={d.id}>
                {d.file_name}
              </option>
            ))}
          </PaperSelect>
        </div>
        <input
          type="file"
          accept=".xlsx"
          aria-label="Chọn tệp Excel"
          disabled={!doc || task.busy}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            setItems([]);
            if (file)
              void task.run(async () => {
                if (file.size > 5242880) throw Error("Tệp vượt quá 5 MB.");
                setItems(await libraryApi.excel(subject, doc, file));
              });
          }}
        />
      </div>
      {docs.error && <ErrorNotice message={docs.error} retry={docs.reload} />}
      {task.message}
      {items.length > 0 && (
        <>
          <ol className="st-scroll qbank-preview-list">
            {items.map((i) => (
              <li key={i.id}>
                <strong>{i.question}</strong> ·{" "}
                <span className="qbank-ans-tag">
                  ✓ {i.options[i.correct_index]}
                </span>
              </li>
            ))}
          </ol>
          <Button
            disabled={task.busy}
            onClick={() =>
              task.run(async () => {
                await accept(items);
                setItems([]);
              })
            }
          >
            <Plus size={15} aria-hidden="true" />
            Nhập {items.length} câu
          </Button>
        </>
      )}
    </div>
  );
}

function Bank({
  subject,
  insert,
}: {
  subject: string;
  insert?: (items: StudyItem[]) => void;
}) {
  const list = useAsync(() => libraryApi.bank(subject), [subject]);
  const [q, setQ] = useState("");
  const [chosen, setChosen] = useState<string[]>([]);
  const [title, setTitle] = useState("");
  const [level, setLevel] = useState("");
  const [edit, setEdit] = useState<{ id: string; item: StudyItem } | null>(
    null,
  );
  const sourcePreview = useSourcePreview();
  const task = useTask();
  const navigate = useNavigate();

  const selected = (list.data ?? [])
    .filter((r) => chosen.includes(r.id))
    .map((r) => r.item);
  const filtered = list.data?.filter(
    ({ item: i }) =>
      (!level || i.level === level) &&
      [i.question, i.source.document_name]
        .join(" ")
        .toLowerCase()
        .includes(q.toLowerCase().trim()),
  );

  function openSource(source: StudyItem["source"], trigger?: HTMLElement) {
    if (!source.document_id) return;
    const payload: PdfSource = {
      document_id: source.document_id,
      document_name: source.document_name || "Tài liệu nguồn",
      page_number: Math.max(1, source.page_number || 1),
      ...(source.chunk_id ? { chunk_id: source.chunk_id } : {}),
      ...(source.text ? { text: source.text } : {}),
    };
    void sourcePreview.open(payload, false, trigger);
  }

  return (
    <section className="st-tools">
      {!insert && (
        <div className="qbank-drawers">
          <details className="qbank-drawer">
            <summary>
              <span className="qbank-folder-tab" aria-hidden="true">
                SOẠN
              </span>
              <PenLine size={15} aria-hidden="true" />
              <span>Tự viết câu hỏi</span>
            </summary>
            <WriteQuestion
              subject={subject}
              done={() => {
                setQ("");
                setLevel("");
                list.reload();
              }}
            />
          </details>
          <details className="qbank-drawer" data-kind="excel">
            <summary>
              <span className="qbank-folder-tab" aria-hidden="true">
                .XLSX
              </span>
              <FileSpreadsheet size={15} aria-hidden="true" />
              <span>Nhập câu hỏi từ Excel</span>
            </summary>
            <ExcelImport
              subject={subject}
              accept={async (items) => {
                await libraryApi.save(subject, items);
                list.reload();
                notice("Đã nhập vào ngân hàng");
              }}
            />
          </details>
        </div>
      )}

      <div className="qbank-desk-bar">
        <div className="qbank-toolbar">
          <div className="qbank-search">
            <Search size={17} aria-hidden="true" />
            <input
              type="search"
              placeholder="Tìm câu hỏi hoặc tài liệu…"
              aria-label="Tìm câu hỏi"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
          <PaperSelect
            aria-label="Độ khó"
            value={level}
            onChange={(e) => setLevel(e.target.value)}
          >
            <option value="">Mọi mức độ</option>
            <option value="remember">Nhận biết</option>
            <option value="understand">Thông hiểu</option>
            <option value="apply">Vận dụng</option>
          </PaperSelect>
          {list.data && (
            <span className="qbank-count">
              {`${filtered?.length ?? 0}/${list.data.length} câu`}
            </span>
          )}
        </div>
      </div>

      {list.error ? (
        <ErrorNotice message={list.error} retry={list.reload} />
      ) : list.loading ? (
        <SkeletonRows rows={2} />
      ) : !filtered?.length ? (
        <div className="qbank-empty">
          <p>
            Không có câu phù hợp. Bạn có thể lưu câu từ trình soạn hoặc nhập tệp
            Excel.
          </p>
        </div>
      ) : null}

      {selected.length > 0 && (
        <div className="qbank-selection-bar st-line">
          {!insert && (
            <input
              aria-label="Tên bộ mới"
              maxLength={200}
              value={title}
              placeholder="Nhập tên bộ ôn tập mới…"
              onChange={(e) => setTitle(e.target.value)}
            />
          )}
          <Button
            disabled={task.busy || (!insert && !title.trim())}
            onClick={() =>
              task.run(async () => {
                if (insert) {
                  insert(selected);
                  setChosen([]);
                  return;
                }
                const draft = await studySetApi.create({
                  subject_id: subject,
                  title: title.trim(),
                  items: selected.map((i, n) => ({ ...i, id: "bank-" + n })),
                  published: false,
                });
                navigate("/lecturer/study-sets/" + draft.id + "?library=1");
              })
            }
          >
            <Plus size={15} aria-hidden="true" />
            {insert ? "Thêm vào đề" : "Tạo bộ mới"} ({selected.length})
          </Button>
          <Button variant="ghost" onClick={() => setChosen([])}>
            Bỏ chọn
          </Button>
        </div>
      )}

      {task.message}

      <div className={insert ? "st-scroll qbank-deck-list" : "qbank-deck-list"}>
        {filtered?.map(({ id, item }, idx) => (
          <div
            key={id}
            className="qbank-stage"
            style={{ "--i": Math.min(idx, 8) } as React.CSSProperties}
          >
            <span className="qbank-sheet" aria-hidden="true" />
            <article
              data-level={item.level ?? "none"}
              className={`qbank-card${chosen.includes(id) ? " is-selected" : ""}`}
            >
              <div className="qbank-band">
                <label className="st-line qbank-band-check">
                  <input
                    type="checkbox"
                    aria-label={item.question}
                    disabled={!chosen.includes(id) && chosen.length >= 100}
                    checked={chosen.includes(id)}
                    onChange={(e) =>
                      setChosen(
                        e.target.checked
                          ? [...chosen, id]
                          : chosen.filter((x) => x !== id),
                      )
                    }
                  />
                  <span className="qbank-card-no">
                    #{String(idx + 1).padStart(2, "0")}
                  </span>
                </label>
                {item.level ? (
                  <span className="level-badge" data-level={item.level}>
                    {LEVEL_LABEL[item.level]}
                  </span>
                ) : (
                  <span className="qbank-band-tag">Thẻ câu hỏi</span>
                )}
              </div>

              <div className="qbank-body">
                <p className="qbank-question-title">{item.question}</p>

                {edit?.id === id ? (
                  <div className="st-tools qbank-edit-box">
                    <textarea
                      aria-label="Câu hỏi"
                      value={edit.item.question}
                      onChange={(e) =>
                        setEdit({
                          id,
                          item: { ...edit.item, question: e.target.value },
                        })
                      }
                    />
                    {edit.item.options.map((o, n) => (
                      <label key={n} className="st-line">
                        <input
                          type="radio"
                          aria-label={"Đáp án " + (n + 1)}
                          checked={edit.item.correct_index === n}
                          onChange={() =>
                            setEdit({
                              id,
                              item: { ...edit.item, correct_index: n },
                            })
                          }
                        />
                        <span className="composer-letter">{LETTERS[n]}</span>
                        <input
                          aria-label={"Phương án " + (n + 1)}
                          value={o}
                          onChange={(e) =>
                            setEdit({
                              id,
                              item: {
                                ...edit.item,
                                options: edit.item.options.map((v, j) =>
                                  j === n ? e.target.value : v,
                                ),
                              },
                            })
                          }
                        />
                      </label>
                    ))}
                    <textarea
                      aria-label="Giải thích"
                      value={edit.item.explanation}
                      onChange={(e) =>
                        setEdit({
                          id,
                          item: { ...edit.item, explanation: e.target.value },
                        })
                      }
                    />
                    <div className="st-line">
                      <Button
                        disabled={task.busy}
                        onClick={() =>
                          task.run(async () => {
                            await libraryApi.edit(id, edit.item);
                            setEdit(null);
                            list.reload();
                          })
                        }
                      >
                        Lưu câu hỏi
                      </Button>
                      <Button variant="ghost" onClick={() => setEdit(null)}>
                        Hủy
                      </Button>
                    </div>
                  </div>
                ) : (
                  <>
                    <ul className="qbank-options">
                      {item.options.map((opt, optIdx) => {
                        const right = optIdx === item.correct_index;
                        return (
                          <li
                            key={optIdx}
                            className={right ? "is-correct" : undefined}
                          >
                            <span className="composer-letter">
                              {LETTERS[optIdx]}
                            </span>
                            <span>{opt}</span>
                            {right && (
                              <span className="results-key">
                                <Check size={12} aria-hidden="true" /> đúng
                              </span>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                    {item.explanation && (
                      <p className="qbank-explain">{item.explanation}</p>
                    )}
                    <div className="qbank-card-foot">
                      <button
                        type="button"
                        className="results-source-btn"
                        onClick={(event) =>
                          openSource(item.source, event.currentTarget)
                        }
                      >
                        <FileText size={13} aria-hidden="true" />
                        <span>
                          {item.source.document_name} ·{" "}
                          {sourceLocation(
                            item.source.document_name,
                            item.source.page_number,
                          )}
                        </span>
                      </button>
                      {!insert && (
                        <div className="st-line">
                          <Button
                            variant="outline"
                            onClick={() => setEdit({ id, item })}
                          >
                            <PenLine size={14} aria-hidden="true" />
                            Sửa
                          </Button>
                          <Button
                            variant="ghost"
                            disabled={task.busy}
                            onClick={() =>
                              task.run(async () => {
                                await libraryApi.remove(id);
                                setChosen(chosen.filter((x) => x !== id));
                                list.reload();
                                notice("Đã chuyển vào thùng rác");
                              })
                            }
                          >
                            <Trash2 size={14} aria-hidden="true" />
                            Chuyển vào thùng rác
                          </Button>
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>
            </article>
          </div>
        ))}
      </div>

      {sourcePreview.source && (
        <SourcePreview
          enhanced
          openWhenPending
          source={sourcePreview.source}
          url={sourcePreview.url}
          content={sourcePreview.content}
          pending={sourcePreview.pending}
          error={sourcePreview.error}
          contentPending={sourcePreview.contentPending}
          contentError={sourcePreview.contentError}
          onClose={sourcePreview.close}
          onReturnFocus={sourcePreview.restoreFocus}
          onDownload={() => {
            if (sourcePreview.source)
              void sourcePreview.open(sourcePreview.source, true);
          }}
          onLoadContent={() => void sourcePreview.loadContent()}
        />
      )}
    </section>
  );
}

export function ComposerTools({
  subject,
  add,
  room,
}: {
  subject: string;
  add: (items: StudyItem[]) => number;
  room: number;
}) {
  const [mode, setMode] = useState("");
  function insert(items: StudyItem[]) {
    if (items.length > room) throw Error(`Chỉ còn chỗ cho ${room} câu.`);
    const n = add(items);
    notice(`Đã thêm ${n} câu, bỏ qua ${items.length - n} câu trùng`);
  }
  return (
    <section className="st-tools">
      <div className="st-line">
        {["Ngân hàng câu hỏi", "Nhập Excel"].map((m) => (
          <Button
            key={m}
            variant={mode === m ? "primary" : "outline"}
            aria-expanded={mode === m}
            onClick={() => setMode(mode === m ? "" : m)}
          >
            {m}
          </Button>
        ))}
      </div>
      {mode === "Nhập Excel" ? (
        <ExcelImport
          subject={subject}
          accept={async (items) => insert(items)}
        />
      ) : mode ? (
        <Bank subject={subject} insert={insert} />
      ) : null}
    </section>
  );
}

export function ItemTools({
  item,
  subject,
  apply,
}: {
  item: StudyItem;
  subject: string;
  apply: (item: StudyItem) => void;
}) {
  const [draft, setDraft] = useState<{ before: string; after: StudyItem }>();
  const task = useTask();
  const current = JSON.stringify(item);
  return (
    <div className="st-tools">
      <div className="st-line">
        <Button
          variant="outline"
          disabled={task.busy}
          onClick={() =>
            task.run(async () => {
              await libraryApi.save(subject, [item]);
              notice("Đã lưu vào ngân hàng câu hỏi");
            })
          }
        >
          Lưu vào ngân hàng
        </Button>
        <Button
          variant="outline"
          disabled={task.busy}
          onClick={() =>
            task.run(async () => {
              setDraft({
                before: current,
                after: await libraryApi.rewrite(subject, item),
              });
            })
          }
        >
          <Sparkles size={14} aria-hidden="true" />
          AI viết lại câu này
        </Button>
      </div>
      {task.busy && <span role="status">Đang xử lý…</span>}
      {task.message}
      {draft && draft.before === current && (
        <article className="qbank-ai-preview">
          <b>{draft.after.question}</b>
          <ol type="A">
            {draft.after.options.map((o, n) => (
              <li key={n}>
                {o}
                {draft.after.correct_index === n ? " ✓" : ""}
              </li>
            ))}
          </ol>
          <p>{draft.after.explanation}</p>
          <div className="st-line">
            <Button
              onClick={() => {
                apply(draft.after);
                setDraft(undefined);
              }}
            >
              Dùng đề xuất
            </Button>
            <Button variant="ghost" onClick={() => setDraft(undefined)}>
              Giữ câu gốc
            </Button>
          </div>
        </article>
      )}
    </div>
  );
}

export function Trash({ refresh }: { refresh: () => void }) {
  const list = useAsync(() => libraryApi.trash());
  const task = useTask();
  return (
    <section className="st-tools qbank-trash-panel">
      <h2>Thùng rác</h2>
      {task.message}
      {list.error ? (
        <ErrorNotice message={list.error} retry={list.reload} />
      ) : list.loading ? (
        <SkeletonRows rows={2} />
      ) : !list.data?.length ? (
        <p>Thùng rác trống.</p>
      ) : (
        <div className="qbank-trash-list">
          {list.data.map((r) => (
            <article key={r.id} className="qbank-trash-row">
              <div>
                <b>{r.title}</b>
                <p>
                  {r.kind === "bank" ? "Câu hỏi" : "Bộ ôn tập"} ·{" "}
                  {new Date(r.deleted_at).toLocaleString("vi-VN")}
                </p>
              </div>
              <Button
                variant="outline"
                disabled={task.busy}
                onClick={() =>
                  task.run(async () => {
                    await libraryApi.restore(r.id);
                    list.reload();
                    refresh();
                    notice(
                      r.kind === "bank"
                        ? "Đã khôi phục vào ngân hàng"
                        : "Đã khôi phục về bản nháp",
                    );
                  })
                }
              >
                <RotateCcw size={14} aria-hidden="true" />
                Khôi phục
              </Button>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

export function History({ id }: { id: string }) {
  const list = useAsync(() => libraryApi.history(id), [id]);
  const task = useTask();
  const navigate = useNavigate();
  return (
    <section className="st-tools">
      <h3>Phiên bản trước</h3>
      <p>
        Khôi phục tạo bản nháp riêng, giữ nguyên bộ hiện tại và kết quả. Hãy đặt
        lại lịch trước khi giao.
      </p>
      {task.message}
      {list.error ? (
        <ErrorNotice message={list.error} retry={list.reload} />
      ) : list.loading ? (
        <SkeletonRows rows={2} />
      ) : !list.data?.length ? (
        <p>Chưa có phiên bản cũ.</p>
      ) : (
        list.data.map((r) => (
          <details key={r.id} className="qbank-history-item">
            <summary>
              {new Date(r.created_at).toLocaleString("vi-VN")} · {r.title} ·{" "}
              {r.item_count} câu
            </summary>
            <p>
              {r.created_by_name} · {r.class_group_name ?? "Cả môn"}
            </p>
            {r.items?.map((i) => (
              <p key={i.id}>
                {i.question} · <b>{i.options[i.correct_index]}</b>
              </p>
            ))}
            <Button
              disabled={task.busy}
              onClick={() =>
                task.run(async () => {
                  const copy = await libraryApi.recover(id, r.id);
                  navigate("/lecturer/study-sets/" + copy.id + "?library=1");
                })
              }
            >
              Khôi phục thành bản nháp
            </Button>
          </details>
        ))
      )}
    </section>
  );
}

function WriteQuestion({
  subject,
  done,
}: {
  subject: string;
  done: () => void;
}) {
  const docs = useAsync(
    () =>
      documentApi.list({
        subject_id: subject,
        processing_status: "READY",
        shared_only: true,
      }),
    [subject],
  );
  const [sourceId, setSourceId] = useState("");
  const [newLevel, setNewLevel] = useState<StudyItem["level"]>("remember");
  const task = useTask();

  return (
    <form
      className="st-tools qbank-write-form"
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const data = new FormData(form);
        const text = (k: string) => String(data.get(k) ?? "").trim();
        void task.run(async () => {
          const doc = docs.data?.find((d) => d.id === sourceId);
          if (!doc) throw Error("Chọn tài liệu nguồn.");
          const options = ["A", "B", "C", "D"].map(text);
          if (
            new Set(options.map((o) => o.toLowerCase())).size !== 4 ||
            options.includes("")
          )
            throw Error("Nhập bốn phương án khác nhau.");
          await libraryApi.save(subject, [
            {
              id: crypto.randomUUID(),
              question: text("question"),
              options,
              correct_index: Number(text("answer")),
              explanation: text("explanation"),
              level: newLevel,
              source: {
                document_id: doc.id,
                document_name: doc.file_name,
                page_number: Number(text("page")),
              },
            },
          ]);
          form.reset();
          setSourceId("");
          setNewLevel("remember");
          done();
          notice("Đã lưu vào ngân hàng câu hỏi");
        });
      }}
    >
      {docs.error && <ErrorNotice message={docs.error} retry={docs.reload} />}
      <div className="st-line">
        <div className="qbank-select-flex">
          <PaperSelect
            aria-label="Chọn tài liệu để viết câu hỏi"
            value={sourceId}
            onChange={(e) => setSourceId(e.target.value)}
          >
            <option value="">Chọn tài liệu nguồn</option>
            {docs.data?.map((d) => (
              <option key={d.id} value={d.id}>
                {d.file_name}
              </option>
            ))}
          </PaperSelect>
        </div>
        <label className="qbank-page-field">
          <span>Trang / đoạn</span>
          <input name="page" type="number" min={1} required defaultValue={1} />
        </label>
      </div>
      <textarea
        name="question"
        required
        maxLength={1000}
        placeholder="Nội dung câu hỏi"
        aria-label="Nội dung câu hỏi"
      />
      <p>Đánh dấu đáp án đúng bên cạnh một trong bốn phương án.</p>
      {["A", "B", "C", "D"].map((a, n) => (
        <div className="st-line" key={a}>
          <input
            type="radio"
            name="answer"
            value={n}
            required
            aria-label={"Chọn đáp án " + a}
          />
          <span className="composer-letter">{a}</span>
          <input
            name={a}
            aria-label={"Phương án " + a}
            placeholder={"Phương án " + a}
            required
            maxLength={500}
          />
        </div>
      ))}
      <textarea
        name="explanation"
        maxLength={3000}
        placeholder="Giải thích"
        aria-label="Giải thích"
      />
      <div className="st-line">
        <div className="qbank-select-flex">
          <PaperSelect
            aria-label="Mức độ câu mới"
            value={newLevel ?? "remember"}
            onChange={(e) => setNewLevel(e.target.value as StudyItem["level"])}
          >
            <option value="remember">Nhận biết</option>
            <option value="understand">Thông hiểu</option>
            <option value="apply">Vận dụng</option>
          </PaperSelect>
        </div>
        <Button type="submit" disabled={task.busy}>
          Lưu câu hỏi
        </Button>
      </div>
      {task.message}
    </form>
  );
}
