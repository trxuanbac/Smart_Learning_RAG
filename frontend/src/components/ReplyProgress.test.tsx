import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { ReplyProgress } from "./ReplyProgress";
import { MessageList } from "./MessageList";
import type { Message } from "../types/domain";

function states(container: HTMLElement) {
  return Array.from(
    container.querySelectorAll<HTMLElement>(".reply-progress-step"),
  ).map((step) => step.dataset.state);
}

test("shows no progress before the server reports a stage", () => {
  const { container } = render(<ReplyProgress />);
  expect(states(container)).toEqual([
    "pending",
    "pending",
    "pending",
    "pending",
  ]);
});

test("marks earlier stages done and the reported stage active", () => {
  const { container } = render(<ReplyProgress stage="validating" />);
  expect(states(container)).toEqual(["done", "done", "active", "pending"]);
  // Visual only: the adjacent role="status" line is what gets announced.
  expect(container.querySelector(".reply-progress")).toHaveAttribute(
    "aria-hidden",
    "true",
  );
});

test("a pending answer shows the stepper beside the announced status", () => {
  const { container } = render(
    <MessageList
      messages={[]}
      pendingQuestion="Câu hỏi"
      pendingStatus="Đang kiểm tra trích dẫn…"
      pendingStage="validating"
    />,
  );
  expect(screen.getByRole("status")).toHaveTextContent(
    "Đang kiểm tra trích dẫn…",
  );
  expect(states(container)).toEqual(["done", "done", "active", "pending"]);
});

test("a summary request keeps the plain status line", () => {
  const { container } = render(
    <MessageList messages={[]} pendingQuestion="Tóm tắt" pendingSummary />,
  );
  expect(container.querySelector(".reply-progress")).toBeNull();
});

const cited: Message = {
  id: "m1",
  conversation_id: "c1",
  role: "ASSISTANT",
  content: "Theo tài liệu [Trang 3](source:chunk1).",
  created_at: "",
  evidence_status: "CITED",
  sources: [
    {
      id: "s1",
      document_id: "d1",
      document_chunk_id: null,
      document_name: "Tài liệu.pdf",
      chunk_id: "chunk1",
      page_number: 3,
      score: 0.8,
      rank: 1,
    },
    {
      id: "s2",
      document_id: "d1",
      document_chunk_id: null,
      document_name: "Tài liệu.pdf",
      chunk_id: "chunk2",
      page_number: 7,
      score: 0.6,
      rank: 2,
    },
  ],
};

test("hovering or focusing a citation lights up only its source card", () => {
  const { container } = render(
    <MessageList messages={[cited]} pendingQuestion="" />,
  );
  const citation = container.querySelector<HTMLElement>(
    '.answer-citation[data-chunk-id="chunk1"]',
  )!;
  const [first, second] = Array.from(
    container.querySelectorAll<HTMLElement>(".source-card"),
  );
  fireEvent.pointerOver(citation);
  expect(first).toHaveClass("is-evidence-linked");
  expect(second).not.toHaveClass("is-evidence-linked");
  expect(citation).toHaveClass("is-evidence-linked");
  fireEvent.pointerOut(citation);
  expect(first).not.toHaveClass("is-evidence-linked");

  // Reverse direction, by keyboard focus on the source card's action.
  fireEvent.focus(first.querySelector("button")!);
  expect(citation).toHaveClass("is-evidence-linked");
  fireEvent.blur(first.querySelector("button")!);
  expect(citation).not.toHaveClass("is-evidence-linked");
});

test("only messages received in this session animate in", () => {
  const { container } = render(
    <MessageList
      messages={[cited, { ...cited, id: "m2" }]}
      pendingQuestion=""
      freshIds={new Set(["m2"])}
    />,
  );
  const articles = container.querySelectorAll("article.message");
  expect(articles[0]).not.toHaveClass("message-fresh");
  expect(articles[1]).toHaveClass("message-fresh");
});

test("displays retrieved source chunk count on the retrieval step and matches multi-line PDF excerpts", async () => {
  const { matchEvidenceText } = await import("../utils/pdfEvidence");
  const { container } = render(
    <ReplyProgress stage="generating" sourceCount={5} />,
  );
  expect(container).toHaveTextContent("Tìm nguồn (5 đoạn)");
  expect(states(container)).toEqual(["done", "active", "pending", "pending"]);

  const matched = matchEvidenceText(
    [
      { str: "Giao thức OSPF hoạt động theo trạng thái liên kết" },
      { str: "(header trang 12)" },
      { str: "và sử dụng thuật toán Dijkstra để tìm đường đi ngắn nhất." },
    ],
    "[Chương 3 > Định tuyến động]\n\nGiao thức OSPF hoạt động theo trạng thái liên kết và sử dụng thuật toán Dijkstra để tìm đường đi ngắn nhất.",
  );
  expect(matched.status).toBe("matched");
  expect(matched.itemIndexes).toContain(0);
  expect(matched.itemIndexes).toContain(2);
});
