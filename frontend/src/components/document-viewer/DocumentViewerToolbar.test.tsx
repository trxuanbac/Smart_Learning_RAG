import * as Dialog from "@radix-ui/react-dialog";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Columns2 } from "lucide-react";
import { useState } from "react";
import { afterEach, expect, test, vi } from "vitest";
import { DocumentViewerHeader } from "./DocumentViewerHeader";
import { DocumentViewerToolbar } from "./DocumentViewerToolbar";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function Reader({ close = vi.fn() }: { close?: () => void }) {
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(100);
  const [fit, setFit] = useState(false);
  return (
    <Dialog.Root open onOpenChange={close}>
      <Dialog.Content aria-describedby={undefined}>
        <DocumentViewerHeader
          documentName="Bài học.docx"
          title={<Dialog.Title>Bài học.docx</Dialog.Title>}
          toolbarRef={setHost}
          onClose={close}
        />
        <DocumentViewerToolbar
          label="Điều khiển Word"
          container={host}
          pagination={{
            page,
            total: 7,
            inputLabel: "Trang Word",
            previousLabel: "Trang Word trước",
            nextLabel: "Trang Word tiếp theo",
            onChange: setPage,
          }}
          zoom={{
            percent: zoom,
            label: "Tỷ lệ Word",
            outLabel: "Thu nhỏ Word",
            inLabel: "Phóng to Word",
            onZoomOut: () => setZoom(zoom - 25),
            onZoomIn: () => setZoom(zoom + 25),
          }}
          actions={[
            {
              label: "Vừa chiều ngang Word",
              icon: Columns2,
              onClick: () => setFit(!fit),
              pressed: fit,
            },
          ]}
        />
      </Dialog.Content>
    </Dialog.Root>
  );
}

test("desktop places one live pager and zoom with applicable actions in the filename header", async () => {
  render(<Reader />);
  const header = screen
    .getByRole("heading", { name: "Bài học.docx" })
    .closest("header")!;
  const toolbar = within(header).getByRole("toolbar", {
    name: "Điều khiển Word",
  });
  expect(
    within(toolbar).getByRole("button", { name: "Trang Word trước" }),
  ).toBeDisabled();
  await userEvent.click(
    within(toolbar).getByRole("button", { name: "Trang Word tiếp theo" }),
  );
  expect(screen.getByRole("spinbutton", { name: "Trang Word" })).toHaveValue(2);
  await userEvent.click(
    within(toolbar).getByRole("button", { name: "Phóng to Word" }),
  );
  expect(screen.getByLabelText("Tỷ lệ Word")).toHaveTextContent("125%");
  await userEvent.click(
    within(toolbar).getByRole("button", { name: "Vừa chiều ngang Word" }),
  );
  expect(
    screen.getByRole("button", { name: "Vừa chiều ngang Word" }),
  ).toHaveAttribute("aria-pressed", "true");
  expect(
    screen.queryByRole("button", { name: "Công cụ xem tài liệu" }),
  ).toBeNull();
});

test("tablet keeps paging inline and moves fit controls into More without losing state", async () => {
  vi.stubGlobal("innerWidth", 900);
  render(<Reader />);
  fireEvent.change(screen.getByRole("spinbutton", { name: "Trang Word" }), {
    target: { value: "5" },
  });
  expect(
    screen.queryByRole("button", { name: "Vừa chiều ngang Word" }),
  ).toBeNull();
  await userEvent.click(
    screen.getByRole("button", { name: "Công cụ xem tài liệu" }),
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Vừa chiều ngang Word" }),
  );
  await userEvent.keyboard("{Escape}");
  expect(screen.getByRole("spinbutton", { name: "Trang Word" })).toHaveValue(5);
  expect(
    screen.getByRole("button", { name: "Công cụ xem tài liệu" }),
  ).toHaveFocus();
});

test("mobile exposes one set of tools in More and Escape closes that menu before its document", async () => {
  vi.stubGlobal("innerWidth", 390);
  const close = vi.fn();
  render(<Reader close={close} />);
  expect(screen.queryByRole("spinbutton", { name: "Trang Word" })).toBeNull();
  const more = screen.getByRole("button", { name: "Công cụ xem tài liệu" });
  await userEvent.click(more);
  expect(
    screen.getAllByRole("spinbutton", { name: "Trang Word" }),
  ).toHaveLength(1);
  fireEvent.change(screen.getByRole("spinbutton", { name: "Trang Word" }), {
    target: { value: "6" },
  });
  await userEvent.click(screen.getByRole("button", { name: "Phóng to Word" }));
  expect(screen.getByLabelText("Tỷ lệ Word")).toHaveTextContent("125%");
  await userEvent.keyboard("{Escape}");
  expect(close).not.toHaveBeenCalled();
  expect(more).toHaveFocus();
  await userEvent.click(more);
  expect(screen.getByRole("spinbutton", { name: "Trang Word" })).toHaveValue(6);
  expect(screen.getByLabelText("Tỷ lệ Word")).toHaveTextContent("125%");
});

test("closing More does not steal focus from the reader action chosen immediately afterward", async () => {
  vi.stubGlobal("innerWidth", 900);
  render(<Reader />);
  await userEvent.click(
    screen.getByRole("button", { name: "Công cụ xem tài liệu" }),
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Đóng công cụ xem tài liệu" }),
  );
  const closeDocument = screen.getByRole("button", { name: "Đóng tài liệu" });
  closeDocument.focus();
  // Radix schedules focus restoration after the closing content unmounts.
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
  expect(closeDocument).toHaveFocus();
});

test("closing More restores its trigger when a temporary Radix focus guard receives focus", async () => {
  vi.stubGlobal("innerWidth", 900);
  render(<Reader />);
  const more = screen.getByRole("button", { name: "Công cụ xem tài liệu" });
  await userEvent.click(more);
  fireEvent.click(
    screen.getByRole("button", { name: "Đóng công cụ xem tài liệu" }),
  );
  const guard = document.querySelector<HTMLElement>(
    "[data-radix-focus-guard]",
  )!;
  guard.focus();
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
  expect(more).toHaveFocus();
});
