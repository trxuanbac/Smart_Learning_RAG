import { useState } from "react";
import type { FormEvent } from "react";
import type { Major, Subject } from "../types/domain";
import { majorApi } from "../api/majorApi";
import { subjectApi } from "../api/subjectApi";
import { Button } from "./ui/Button";
import { ErrorNotice } from "./ui/Feedback";
import { PaperSelect } from "./ui/PaperSelect";
interface FormActions {
  onSaved: () => void;
  onCancel: () => void;
}
export function MajorForm({
  initial,
  onSaved,
  onCancel,
}: FormActions & { initial?: Major }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const payload = {
      code: String(data.get("code")).trim(),
      name: String(data.get("name")).trim(),
      description: String(data.get("description") || "").trim() || null,
    };
    setPending(true);
    setError("");
    try {
      if (initial) await majorApi.update(initial.id, payload);
      else await majorApi.create(payload);
      onSaved();
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Không lưu được ngành học.",
      );
    } finally {
      setPending(false);
    }
  }
  return (
    <section className="panel mb-5">
      <div className="section-header">
        <h2>{initial ? "Chỉnh sửa ngành học" : "Thêm ngành học"}</h2>
      </div>
      <form onSubmit={submit} className="p-5">
        {error && (
          <div className="mb-4">
            <ErrorNotice message={error} />
          </div>
        )}
        <fieldset disabled={pending}>
          <div className="form-grid">
            <label>
              Mã ngành
              <input
                name="code"
                required
                maxLength={50}
                defaultValue={initial?.code}
              />
            </label>
            <label>
              Tên ngành
              <input
                name="name"
                required
                maxLength={200}
                defaultValue={initial?.name}
              />
            </label>
          </div>
          <label>
            Mô tả (không bắt buộc)
            <textarea
              name="description"
              rows={3}
              maxLength={10000}
              defaultValue={initial?.description ?? ""}
            />
          </label>
          <div className="flex gap-2">
            <Button type="submit" disabled={pending}>
              {pending ? "Đang lưu…" : "Lưu ngành học"}
            </Button>
            <Button variant="outline" onClick={onCancel} disabled={pending}>
              Hủy
            </Button>
          </div>
        </fieldset>
      </form>
    </section>
  );
}
export function SubjectForm({
  initial,
  majors,
  onSaved,
  onCancel,
}: FormActions & { initial?: Subject; majors: Major[] }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const payload = {
      major_id: String(data.get("major_id")),
      code: String(data.get("code")).trim(),
      name: String(data.get("name")).trim(),
      description: String(data.get("description") || "").trim() || null,
    };
    setPending(true);
    setError("");
    try {
      if (initial) await subjectApi.update(initial.id, payload);
      else await subjectApi.create(payload);
      onSaved();
    } catch (failure) {
      setError(
        failure instanceof Error ? failure.message : "Không lưu được môn học.",
      );
    } finally {
      setPending(false);
    }
  }
  return (
    <section className="panel mb-5">
      <div className="section-header">
        <h2>{initial ? "Chỉnh sửa môn học" : "Thêm môn học"}</h2>
      </div>
      <form onSubmit={submit} className="p-5">
        {error && (
          <div className="mb-4">
            <ErrorNotice message={error} />
          </div>
        )}
        <fieldset disabled={pending}>
          <label>
            Ngành học
            <PaperSelect
              name="major_id"
              defaultValue={initial?.major_id ?? ""}
              required
            >
              <option value="">Chọn ngành học</option>
              {majors.map((major) => (
                <option key={major.id} value={major.id}>
                  {major.code} · {major.name}
                </option>
              ))}
            </PaperSelect>
          </label>
          <div className="form-grid">
            <label>
              Mã môn học
              <input
                name="code"
                required
                maxLength={50}
                defaultValue={initial?.code}
              />
            </label>
            <label>
              Tên môn học
              <input
                name="name"
                required
                maxLength={200}
                defaultValue={initial?.name}
              />
            </label>
          </div>
          <label>
            Mô tả (không bắt buộc)
            <textarea
              name="description"
              rows={3}
              maxLength={10000}
              defaultValue={initial?.description ?? ""}
            />
          </label>
          <div className="flex gap-2">
            <Button type="submit" disabled={pending || !majors.length}>
              {pending ? "Đang lưu…" : "Lưu môn học"}
            </Button>
            <Button variant="outline" onClick={onCancel} disabled={pending}>
              Hủy
            </Button>
          </div>
        </fieldset>
      </form>
    </section>
  );
}
