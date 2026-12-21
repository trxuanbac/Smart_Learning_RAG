import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";
import { documentApi } from "../api/documentApi";
import { ApiError } from "../api/http";
import type { Document } from "../types/domain";
import { UploadDocumentForm } from "./UploadDocumentForm";
import { chooseOption } from "../test/choose";

vi.mock("../api/documentApi", () => ({
  documentApi: { upload: vi.fn() },
}));

function saved(file_name: string, id = file_name): Document {
  return {
    id,
    uploader_id: "student",
    subject_id: null,
    file_name,
    mime_type: "application/pdf",
    file_size: 24,
    visibility: "PRIVATE",
    processing_status: "UPLOADED",
    created_at: "",
    updated_at: "",
  };
}
function file(name: string, text = "document bytes") {
  return new File([text], name, { lastModified: 1 });
}
function openForm() {
  const onUploaded = vi.fn();
  const onCancel = vi.fn();
  const onPendingChange = vi.fn();
  const view = render(
    <UploadDocumentForm
      role="LECTURER"
      subjects={[
        {
          id: "network",
          code: "NET",
          name: "Mạng máy tính",
          major_id: "it",
          description: null,
          created_at: "",
          updated_at: "",
        },
      ]}
      onUploaded={onUploaded}
      onCancel={onCancel}
      onPendingChange={onPendingChange}
    />,
  );
  return { ...view, onUploaded, onCancel, onPendingChange };
}
function choose(files: File[]) {
  fireEvent.change(screen.getByLabelText(/Tệp PDF hoặc Word/), {
    target: { files },
  });
}
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(documentApi.upload).mockImplementation(async (file) =>
    saved(file.name),
  );
});

test("accepts multiple PDF, DOC and DOCX files and sends one request per file", async () => {
  const { onUploaded, onCancel } = openForm();
  const files = [
    file("Chương 1.pdf"),
    file("English.DOC"),
    file("Bài học.docx"),
  ];
  choose(files);
  expect(screen.getByLabelText(/Tệp PDF hoặc Word/)).toHaveAttribute(
    "multiple",
  );
  await userEvent.click(screen.getByRole("button", { name: "Lưu 3 tài liệu" }));
  expect(documentApi.upload).toHaveBeenCalledTimes(3);
  files.forEach((file, index) => {
    expect(documentApi.upload).toHaveBeenNthCalledWith(
      index + 1,
      file,
      "PRIVATE",
      undefined,
    );
  });
  expect(onUploaded).toHaveBeenCalledTimes(3);
  expect(onCancel).not.toHaveBeenCalled();
  expect(screen.getByRole("status")).toHaveTextContent("Đã lưu 3 / 3 tệp");
  expect(screen.getByRole("button", { name: "Xong" })).toBeEnabled();
});

test("continues after a rejected file and retries failed files without uploading accepted ones again", async () => {
  const { onUploaded } = openForm();
  vi.mocked(documentApi.upload)
    .mockResolvedValueOnce(saved("Đã nhận.pdf"))
    .mockRejectedValueOnce(new ApiError(429, "Đã đạt hạn mức tài liệu."))
    .mockResolvedValueOnce(saved("Tiếp theo.docx"))
    .mockResolvedValueOnce(saved("Thử lại.doc"));
  choose([file("Đã nhận.pdf"), file("Thử lại.doc"), file("Tiếp theo.docx")]);
  await userEvent.click(screen.getByRole("button", { name: "Lưu 3 tài liệu" }));
  expect(documentApi.upload).toHaveBeenCalledTimes(3);
  const queue = screen.getByRole("list", { name: "Các tệp đã chọn" });
  expect(
    within(queue).getByText("Đã đạt hạn mức tài liệu."),
  ).toBeInTheDocument();
  expect(onUploaded).toHaveBeenCalledTimes(2);
  await userEvent.click(screen.getByRole("button", { name: "Thử lại 1 tệp" }));
  expect(documentApi.upload).toHaveBeenCalledTimes(4);
  expect(vi.mocked(documentApi.upload).mock.calls[3][0].name).toBe(
    "Thử lại.doc",
  );
  expect(onUploaded).toHaveBeenCalledTimes(3);
});

test("uploads sequentially and locks shared scope and file controls while sending", async () => {
  let complete!: (value: Document) => void;
  vi.mocked(documentApi.upload).mockReturnValueOnce(
    new Promise((resolve) => {
      complete = resolve;
    }),
  );
  const { onPendingChange } = openForm();
  choose([file("Một.pdf"), file("Hai.docx")]);
  await chooseOption(
    userEvent,
    screen.getByLabelText("Phạm vi chia sẻ"),
    "SUBJECT",
  );
  await chooseOption(userEvent, screen.getByLabelText("Môn học"), "network");
  await userEvent.click(screen.getByRole("button", { name: "Lưu 2 tài liệu" }));
  expect(documentApi.upload).toHaveBeenCalledTimes(1);
  expect(screen.getByLabelText("Phạm vi chia sẻ")).toBeDisabled();
  expect(screen.getByLabelText(/Tệp PDF hoặc Word/)).toBeDisabled();
  expect(screen.getByRole("button", { name: "Hủy" })).toBeDisabled();
  expect(onPendingChange).toHaveBeenLastCalledWith(true);
  await act(async () => {
    complete(saved("Một.pdf"));
  });
  expect(documentApi.upload).toHaveBeenCalledTimes(2);
  expect(documentApi.upload).toHaveBeenLastCalledWith(
    expect.any(File),
    "SUBJECT",
    "network",
  );
  expect(onPendingChange).toHaveBeenLastCalledWith(false);
  expect(screen.getByLabelText("Phạm vi chia sẻ")).toBeDisabled();
});

test("appends selections, ignores already selected file identities, and can remove a waiting file", async () => {
  openForm();
  const first = file("Một.pdf");
  choose([first]);
  choose([first, file("Hai.doc")]);
  expect(screen.getAllByRole("listitem")).toHaveLength(2);
  await userEvent.click(screen.getByRole("button", { name: "Bỏ Hai.doc" }));
  await userEvent.click(screen.getByRole("button", { name: "Lưu tài liệu" }));
  expect(documentApi.upload).toHaveBeenCalledTimes(1);
  expect(documentApi.upload).toHaveBeenCalledWith(first, "PRIVATE", undefined);
});

test("invalid extension and empty files remain visible as errors and are never sent", async () => {
  openForm();
  choose([file("Script.exe"), file("Rỗng.docx", ""), file("Hợp lệ.pdf")]);
  expect(
    screen.getByText("Chỉ nhận tệp PDF, DOC hoặc DOCX."),
  ).toBeInTheDocument();
  expect(
    screen.getByText("Tệp rỗng. Hãy chọn lại bản có nội dung."),
  ).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Lưu tài liệu" }));
  expect(documentApi.upload).toHaveBeenCalledTimes(1);
  expect(vi.mocked(documentApi.upload).mock.calls[0][0].name).toBe(
    "Hợp lệ.pdf",
  );
});

test("caps each queue at twenty files and tells the user to split the selection", () => {
  openForm();
  choose(Array.from({ length: 21 }, (_, index) => file(`${index}.pdf`)));
  expect(screen.getAllByRole("listitem")).toHaveLength(20);
  expect(screen.getByRole("alert")).toHaveTextContent("20 tệp");
});

test("submit without files shows a validation error without calling the API", async () => {
  openForm();
  await userEvent.click(screen.getByRole("button", { name: "Lưu tài liệu" }));
  expect(screen.getByRole("alert")).toHaveTextContent("chọn ít nhất một tệp");
  expect(documentApi.upload).not.toHaveBeenCalled();
});

test("an accepted document with FAILED processing is saved once and is not retry-uploaded", async () => {
  openForm();
  vi.mocked(documentApi.upload).mockResolvedValueOnce({
    ...saved("Lỗi.pdf"),
    processing_status: "FAILED",
  });
  choose([file("Lỗi.pdf")]);
  await userEvent.click(screen.getByRole("button", { name: "Lưu tài liệu" }));
  expect(screen.getByText("Đã lưu · Xử lý thất bại")).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: /Thử lại/ }),
  ).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Xong" })).toBeEnabled();
});

test("unmount stops the queue after the in-flight request rather than starting more uploads", async () => {
  let complete!: (value: Document) => void;
  vi.mocked(documentApi.upload).mockReturnValueOnce(
    new Promise((resolve) => {
      complete = resolve;
    }),
  );
  const { unmount, onUploaded } = openForm();
  choose([file("Một.pdf"), file("Hai.doc")]);
  await userEvent.click(screen.getByRole("button", { name: "Lưu 2 tài liệu" }));
  unmount();
  await act(async () => {
    complete(saved("Một.pdf"));
  });
  expect(documentApi.upload).toHaveBeenCalledTimes(1);
  expect(onUploaded).not.toHaveBeenCalled();
});

test("keeps the original Word name without claiming a PDF conversion", async () => {
  openForm();
  vi.mocked(documentApi.upload).mockResolvedValueOnce(
    saved("Lecture notes.docx"),
  );
  choose([file("Lecture notes.docx")]);
  await userEvent.click(screen.getByRole("button", { name: "Lưu tài liệu" }));
  expect(screen.getByText("Lecture notes.docx")).toBeInTheDocument();
  expect(screen.queryByText(/Bản PDF:/)).not.toBeInTheDocument();
  expect(screen.getByText(/Word được giữ nguyên tệp gốc/)).toBeInTheDocument();
});

test("honors an authoritative existing filename from compatible servers and distinguishes reuse from a new save", async () => {
  const { onUploaded } = openForm();
  vi.mocked(documentApi.upload)
    .mockResolvedValueOnce({
      ...saved("Original.docx", "existing"),
      reused: true,
    })
    .mockResolvedValueOnce({ ...saved("New.pdf"), reused: false });
  choose([file("Renamed.docx"), file("New.pdf")]);
  await userEvent.click(screen.getByRole("button", { name: "Lưu 2 tài liệu" }));
  expect(screen.getByText("Đã có trong thư viện")).toBeInTheDocument();
  expect(screen.getByText("Tên đã lưu: Original.docx")).toBeInTheDocument();
  expect(screen.getByRole("status")).toHaveTextContent(
    "Đã lưu 1 mới · 1 đã có / 2 tệp",
  );
  expect(onUploaded).toHaveBeenNthCalledWith(
    1,
    expect.objectContaining({ id: "existing" }),
  );
  expect(
    screen.queryByRole("button", { name: /Thử lại/ }),
  ).not.toBeInTheDocument();
});

test("a failed existing duplicate tells the user to retry processing in the library", async () => {
  openForm();
  vi.mocked(documentApi.upload).mockResolvedValueOnce({
    ...saved("Original.pdf"),
    processing_status: "FAILED",
    reused: true,
  });
  choose([file("Renamed.pdf")]);
  await userEvent.click(screen.getByRole("button", { name: "Lưu tài liệu" }));
  expect(screen.getByText("Đã có · Xử lý thất bại")).toBeInTheDocument();
  expect(
    screen.getByText(/Thử xử lý lại từ danh sách tài liệu/),
  ).toBeInTheDocument();
  expect(documentApi.upload).toHaveBeenCalledTimes(1);
});

test("a partial failure retry retains the captured subject after the controls are locked", async () => {
  openForm();
  vi.mocked(documentApi.upload)
    .mockResolvedValueOnce(saved("One.pdf"))
    .mockRejectedValueOnce(new ApiError(400, "Thử lại sau."))
    .mockResolvedValueOnce(saved("Two.pdf"));
  choose([file("One.pdf"), file("Two.doc")]);
  await chooseOption(
    userEvent,
    screen.getByLabelText("Phạm vi chia sẻ"),
    "SUBJECT",
  );
  await chooseOption(userEvent, screen.getByLabelText("Môn học"), "network");
  await userEvent.click(screen.getByRole("button", { name: "Lưu 2 tài liệu" }));
  expect(screen.getByLabelText("Môn học")).toBeDisabled();
  await userEvent.click(screen.getByRole("button", { name: "Thử lại 1 tệp" }));
  expect(documentApi.upload).toHaveBeenLastCalledWith(
    expect.any(File),
    "SUBJECT",
    "network",
  );
});

test.each([0, 500, 502])(
  "ambiguous upload status %s is not included when retrying a definite rejection",
  async (status) => {
    const { onUploaded } = openForm();
    vi.mocked(documentApi.upload)
      .mockRejectedValueOnce(new ApiError(400, "Không thể chuyển tệp Word."))
      .mockRejectedValueOnce(
        new ApiError(status, "Không xác nhận được phản hồi."),
      )
      .mockResolvedValueOnce(saved("Rejected.pdf"));
    const uncertain = file("Uncertain.pdf");
    choose([file("Rejected.doc"), uncertain]);
    await userEvent.click(
      screen.getByRole("button", { name: "Lưu 2 tài liệu" }),
    );
    expect(screen.getByText("Chưa xác nhận")).toBeInTheDocument();
    expect(
      screen.getByText(/Làm mới và kiểm tra danh sách tài liệu/),
    ).toBeInTheDocument();
    choose([uncertain]);
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    await userEvent.click(
      screen.getByRole("button", { name: "Thử lại 1 tệp" }),
    );
    expect(documentApi.upload).toHaveBeenCalledTimes(3);
    expect(vi.mocked(documentApi.upload).mock.calls[2][0].name).toBe(
      "Rejected.doc",
    );
    expect(onUploaded).toHaveBeenCalledTimes(1);
    expect(
      screen.queryByRole("button", { name: /Thử lại|Lưu tài liệu/ }),
    ).not.toBeInTheDocument();
  },
);

test("an unexpected upload error has an unknown result and does not offer a blind retry", async () => {
  openForm();
  vi.mocked(documentApi.upload).mockRejectedValueOnce(
    new Error("unexpected technical error"),
  );
  choose([file("Unknown.docx")]);
  await userEvent.click(screen.getByRole("button", { name: "Lưu tài liệu" }));
  expect(screen.getByText("Chưa xác nhận")).toBeInTheDocument();
  expect(
    screen.queryByText("unexpected technical error"),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: /Thử lại|Lưu tài liệu/ }),
  ).not.toBeInTheDocument();
  expect(documentApi.upload).toHaveBeenCalledTimes(1);
});

test("a network interruption pauses the queue and the next explicit save sends only waiting files", async () => {
  openForm();
  vi.mocked(documentApi.upload)
    .mockRejectedValueOnce(new ApiError(0, "Không kết nối được máy chủ."))
    .mockResolvedValueOnce(saved("Waiting.pdf"));
  choose([file("Unconfirmed.pdf"), file("Waiting.pdf")]);
  await userEvent.click(screen.getByRole("button", { name: "Lưu 2 tài liệu" }));
  expect(documentApi.upload).toHaveBeenCalledTimes(1);
  expect(screen.getByText("Chờ tải lên")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Lưu tài liệu" }));
  expect(documentApi.upload).toHaveBeenCalledTimes(2);
  expect(vi.mocked(documentApi.upload).mock.calls[1][0].name).toBe(
    "Waiting.pdf",
  );
  expect(
    screen.queryByRole("button", { name: /Thử lại|Lưu tài liệu/ }),
  ).not.toBeInTheDocument();
});
