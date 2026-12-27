import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { libraryApi } from "../api/studyLibrary";
import { studySetApi, teachingApi, type StudyItem } from "../api/learningApi";
import { documentApi } from "../api/documentApi";
import { useAsync } from "../hooks/useAsync";
import { Button, buttonClass } from "../components/ui/Button";
import { ErrorNotice, SkeletonRows } from "../components/ui/Feedback";
import { sourceLocation } from "../utils/documentFormat";
import { saveBlob } from "../utils/format";
import { pushToast } from "../utils/toastStore";
import "./study-tools.css";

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
      <header>
        <div>
          <p className="eyebrow">GIẢNG DẠY</p>
          <h1>Ngân hàng câu hỏi</h1>
        </div>
        <Link className={buttonClass("outline")} to="/lecturer/study-sets">
          Bộ ôn tập
        </Link>
      </header>
      <p>Kho riêng theo môn. Sửa câu ở đây sẽ không thay đổi đề đã giao.</p>
      {subjects.error ? (
        <ErrorNotice message={subjects.error} retry={subjects.reload} />
      ) : subjects.loading ? (
        <SkeletonRows rows={3} />
      ) : selected ? (
        <>
          <select
            aria-label="Chọn môn học"
            value={selected.subject_id}
            onChange={(e) => setParams({ subject_id: e.target.value })}
          >
            {subjects.data?.map((s) => (
              <option key={s.subject_id} value={s.subject_id}>
                {s.subject_code} · {s.subject_name}
              </option>
            ))}
          </select>
          <Bank key={selected.subject_id} subject={selected.subject_id} />
        </>
      ) : (
        <p>Chưa có môn phụ trách.</p>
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
          Tải mẫu Excel
        </Button>
        <select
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
        </select>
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
          <ol className="st-scroll">
            {items.map((i) => (
              <li key={i.id}>
                {i.question} · <b>{i.options[i.correct_index]}</b>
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
  const task = useTask(),
    navigate = useNavigate();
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
  return (
    <section className="st-tools">
      {!insert && (
        <details>
          <summary>Tự viết câu hỏi</summary>
          <WriteQuestion
            subject={subject}
            done={() => {
              setQ("");
              setLevel("");
              list.reload();
            }}
          />
        </details>
      )}
      {!insert && (
        <details>
          <summary>Nhập câu hỏi từ Excel</summary>
          <ExcelImport
            subject={subject}
            accept={async (items) => {
              await libraryApi.save(subject, items);
              list.reload();
              notice("Đã nhập vào ngân hàng");
            }}
          />
        </details>
      )}
      <div className="st-line">
        <input
          type="search"
          placeholder="Tìm câu hỏi hoặc tài liệu…"
          aria-label="Tìm câu hỏi"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <select
          aria-label="Độ khó"
          value={level}
          onChange={(e) => setLevel(e.target.value)}
        >
          <option value="">Mọi mức độ</option>
          <option value="remember">Nhận biết</option>
          <option value="understand">Thông hiểu</option>
          <option value="apply">Vận dụng</option>
        </select>
      </div>
      {list.error ? (
        <ErrorNotice message={list.error} retry={list.reload} />
      ) : list.loading ? (
        <SkeletonRows rows={2} />
      ) : !filtered?.length ? (
        <p>
          Không có câu phù hợp. Bạn có thể lưu câu từ trình soạn hoặc nhập tệp
          Excel.
        </p>
      ) : null}
      {selected.length > 0 && (
        <div className="st-line">
          {!insert && (
            <input
              aria-label="Tên bộ mới"
              maxLength={200}
              value={title}
              placeholder="Tên bộ mới"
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
            {insert ? "Thêm vào đề" : "Tạo bộ mới"} ({selected.length})
          </Button>
          <Button variant="ghost" onClick={() => setChosen([])}>
            Bỏ chọn
          </Button>
        </div>
      )}
      {task.message}
      <div className={insert ? "st-scroll st-tools" : "st-tools"}>
        {filtered?.map(({ id, item }) => (
          <article key={id}>
            <label className="st-line">
              <input
                type="checkbox"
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
              <b>{item.question}</b>
            </label>
            <small>
              {item.source.document_name} ·{" "}
              {sourceLocation(
                item.source.document_name,
                item.source.page_number,
              )}
            </small>
            {edit?.id === id ? (
              <div className="st-tools">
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
                <p>Đáp án đúng · {item.options[item.correct_index]}</p>
                {!insert && (
                  <div className="st-line">
                    <Button
                      variant="outline"
                      onClick={() => setEdit({ id, item })}
                    >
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
                      Chuyển vào thùng rác
                    </Button>
                  </div>
                )}
              </>
            )}
          </article>
        ))}
      </div>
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
          AI viết lại câu này
        </Button>
      </div>
      {task.busy && <span role="status">Đang xử lý…</span>}
      {task.message}
      {draft && draft.before === current && (
        <article>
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
    <section className="st-tools">
      <h2>Thùng rác</h2>
      {task.message}
      {list.error ? (
        <ErrorNotice message={list.error} retry={list.reload} />
      ) : list.loading ? (
        <SkeletonRows rows={2} />
      ) : !list.data?.length ? (
        <p>Thùng rác trống.</p>
      ) : (
        list.data.map((r) => (
          <article key={r.id}>
            <b>{r.title}</b>
            <p>
              {r.kind === "bank" ? "Câu hỏi" : "Bộ ôn tập"} ·{" "}
              {new Date(r.deleted_at).toLocaleString("vi-VN")}
            </p>
            <Button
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
              Khôi phục
            </Button>
          </article>
        ))
      )}
    </section>
  );
}

export function History({ id }: { id: string }) {
  const list = useAsync(() => libraryApi.history(id), [id]);
  const task = useTask(),
    navigate = useNavigate();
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
          <details key={r.id}>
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
  const task = useTask();
  return (
    <form
      className="st-tools"
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const data = new FormData(form);
        const text = (k: string) => String(data.get(k) ?? "").trim();
        void task.run(async () => {
          const doc = docs.data?.find((d) => d.id === text("source"));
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
              level: text("level") as StudyItem["level"],
              source: {
                document_id: doc.id,
                document_name: doc.file_name,
                page_number: Number(text("page")),
              },
            },
          ]);
          form.reset();
          done();
          notice("Đã lưu vào ngân hàng câu hỏi");
        });
      }}
    >
      {docs.error && <ErrorNotice message={docs.error} retry={docs.reload} />}
      <div className="st-line">
        <select
          name="source"
          aria-label="Chọn tài liệu để viết câu hỏi"
          required
        >
          <option value="">Chọn tài liệu nguồn</option>
          {docs.data?.map((d) => (
            <option key={d.id} value={d.id}>
              {d.file_name}
            </option>
          ))}
        </select>
        <label>
          Trang / đoạn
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
        <select name="level" aria-label="Mức độ câu mới">
          <option value="remember">Nhận biết</option>
          <option value="understand">Thông hiểu</option>
          <option value="apply">Vận dụng</option>
        </select>
        <Button type="submit" disabled={task.busy}>
          Lưu câu hỏi
        </Button>
      </div>
      {task.message}
    </form>
  );
}
