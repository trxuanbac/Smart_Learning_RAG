import { afterEach, expect, test, vi } from "vitest";
import { conversationApi } from "./conversationApi";
import { tokenStore } from "../utils/tokenStore";

const exchange = {
  user_message: {
    id: "u1",
    conversation_id: "c1",
    role: "USER",
    content: "Câu hỏi?",
    sources: [],
    created_at: "",
  },
  assistant_message: {
    id: "a1",
    conversation_id: "c1",
    role: "ASSISTANT",
    content: "Đã kiểm tra.",
    sources: [],
    created_at: "",
    evidence_status: "NO_SOURCES",
  },
};
const complete = `event: complete\ndata: ${JSON.stringify(exchange)}\n\n`;

function streamResponse(chunks: Uint8Array[]) {
  return new Response(
    new ReadableStream<Uint8Array>({
      start(controller) {
        chunks.forEach((chunk) => controller.enqueue(chunk));
        controller.close();
      },
    }),
    { headers: { "Content-Type": "text/event-stream; charset=utf-8" } },
  );
}
function serve(text: string) {
  const fetcher = vi
    .fn()
    .mockResolvedValue(streamResponse([new TextEncoder().encode(text)]));
  vi.stubGlobal("fetch", fetcher);
  return fetcher;
}
afterEach(() => vi.unstubAllGlobals());

test("saves and removes answer feedback using the owned message route", async () => {
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({
        ...exchange.assistant_message,
        feedback_rating: "UNHELPFUL",
      }),
    )
    .mockResolvedValueOnce(new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", fetcher);
  await conversationApi.saveFeedback("c1", "a1", {
    rating: "UNHELPFUL",
    reason: "UNCLEAR",
    note: "Cần giải thích thêm.",
  });
  await conversationApi.deleteFeedback("c1", "a1");
  expect(fetcher.mock.calls[0][0]).toMatch(
    /\/conversations\/c1\/messages\/a1\/feedback$/,
  );
  expect(fetcher.mock.calls[0][1].method).toBe("PUT");
  expect(JSON.parse(fetcher.mock.calls[0][1].body)).toEqual({
    rating: "UNHELPFUL",
    reason: "UNCLEAR",
    note: "Cần giải thích thêm.",
  });
  expect(fetcher.mock.calls[1][1].method).toBe("DELETE");
});

test("adds the selected English answer language to streaming and ordinary requests", async () => {
  const fetcher = vi
    .fn()
    .mockImplementation(async () => Response.json(exchange));
  vi.stubGlobal("fetch", fetcher);
  await conversationApi.sendStream("c1", "What is a primary key?", {
    answerLanguage: "en",
  });
  await conversationApi.send("c1", "Giải thích khóa chính?", "en");
  expect(fetcher).toHaveBeenCalledTimes(2);
  for (const [, options] of fetcher.mock.calls) {
    expect(JSON.parse(options.body)).toMatchObject({ answer_language: "en" });
  }
});

test("keeps the original Vietnamese request body compatible", async () => {
  const fetcher = vi
    .fn()
    .mockImplementation(async () => Response.json(exchange));
  vi.stubGlobal("fetch", fetcher);
  await conversationApi.send("c1", "Câu hỏi?", "vi");
  await conversationApi.sendStream("c1", "Câu hỏi?", { answerLanguage: "vi" });
  for (const [, options] of fetcher.mock.calls) {
    expect(JSON.parse(options.body)).toEqual({ content: "Câu hỏi?" });
  }
});

test("relays real SSE events across every UTF-8 byte and split CRLF with multiline JSON", async () => {
  const raw = `: heartbeat\r\nevent: status\r\ndata: {"stage":"retrieving"}\r\n\r\nevent: delta\r\ndata: {\r\ndata: "text":"Tiếng Việt 📚"\r\ndata: }\r\n\r\n${complete.replaceAll("\n", "\r\n")}`;
  const bytes = new TextEncoder().encode(raw);
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValue(
        streamResponse(Array.from(bytes, (byte) => new Uint8Array([byte]))),
      ),
  );
  const deltas: string[] = [];
  const stages: string[] = [];
  const modes: string[] = [];
  const result = await conversationApi.sendStream("c1", "Câu hỏi?", {
    onDelta: (text) => deltas.push(text),
    onStatus: (stage) => stages.push(stage),
    onMode: (mode) => modes.push(mode),
  });
  expect(deltas).toEqual(["Tiếng Việt 📚"]);
  expect(stages).toEqual(["retrieving"]);
  expect(modes).toEqual(["stream"]);
  expect(result).toEqual(exchange);
});

test("negotiates streaming once and accepts the original 201 JSON fallback", async () => {
  tokenStore.set("fixture-token");
  const fetcher = vi.fn().mockResolvedValue(
    new Response(JSON.stringify(exchange), {
      status: 201,
      headers: { "Content-Type": "application/json" },
    }),
  );
  vi.stubGlobal("fetch", fetcher);
  const modes: string[] = [];
  const deltas: string[] = [];
  expect(
    await conversationApi.sendStream("c1", "Câu hỏi?", {
      onMode: (mode) => modes.push(mode),
      onDelta: (text) => deltas.push(text),
    }),
  ).toEqual(exchange);
  expect(modes).toEqual(["json"]);
  expect(deltas).toEqual([]);
  expect(fetcher).toHaveBeenCalledOnce();
  const [url, options] = fetcher.mock.calls[0];
  expect(url).toMatch(/\/api\/v1\/conversations\/c1\/messages$/);
  expect(options.method).toBe("POST");
  expect(options.headers.get("Accept")).toBe("text/event-stream");
  expect(options.headers.get("Authorization")).toBe("Bearer fixture-token");
  expect(JSON.parse(options.body)).toEqual({ content: "Câu hỏi?" });
});

test.each([
  ["invalid JSON", "event: delta\ndata: {broken}\n\n"],
  ["invalid delta shape", 'event: delta\ndata: {"text":42}\n\n'],
  ["truncated JSON", 'event: complete\ndata: {"user_message":'],
  ["unterminated complete event", complete.trimEnd()],
  ["end without complete", 'event: delta\ndata: {"text":"Chưa xong"}\n\n'],
  [
    "invalid complete payload",
    'event: complete\ndata: {"user_message":{},"assistant_message":{}}\n\n',
  ],
])("rejects %s without retrying the POST", async (_name, text) => {
  const fetcher = serve(text);
  await expect(
    conversationApi.sendStream("c1", "Câu hỏi?", {}),
  ).rejects.toThrow();
  expect(fetcher).toHaveBeenCalledOnce();
});

test("surfaces the safe server error and never accepts provisional text as a final exchange", async () => {
  serve(
    'event: delta\ndata: {"text":"Bản nháp"}\n\nevent: error\ndata: {"message":"Chưa xác thực được trích dẫn."}\n\n',
  );
  await expect(
    conversationApi.sendStream("c1", "Câu hỏi?", {}),
  ).rejects.toThrow("Chưa xác thực được trích dẫn.");
});

test.each([
  [
    "Language provider omitted required source citations",
    "Câu trả lời chưa có trích dẫn nguồn hợp lệ. Vui lòng thử lại.",
  ],
  [
    "Language provider referenced a source outside the supplied context",
    "Không xác thực được trích dẫn nguồn của câu trả lời. Vui lòng thử lại.",
  ],
  [
    "Language provider returned an invalid source destination",
    "Không xác thực được trích dẫn nguồn của câu trả lời. Vui lòng thử lại.",
  ],
  [
    "Language provider exceeded the source citation limit",
    "Không xác thực được trích dẫn nguồn của câu trả lời. Vui lòng thử lại.",
  ],
  [
    "Bản tóm tắt chưa có trích dẫn cho từng tài liệu trong phạm vi.",
    "Bản tóm tắt chưa có trích dẫn cho từng tài liệu trong phạm vi. Vui lòng thử lại.",
  ],
])(
  "translates legacy citation failure without accepting the draft: %s",
  async (message, expected) => {
    const fetcher = serve(
      'event: delta\ndata: {"text":"Bản nháp chưa được xác thực"}\n\n' +
        `event: error\ndata: ${JSON.stringify({ message })}\n\n` +
        complete,
    );
    await expect(
      conversationApi.sendStream("c1", "Câu hỏi?", {}),
    ).rejects.toThrow(expected);
    expect(fetcher).toHaveBeenCalledOnce();
  },
);

test.each([
  "Câu trả lời chưa có trích dẫn nguồn hợp lệ. Vui lòng thử lại.",
  "Không xác thực được trích dẫn nguồn của câu trả lời. Vui lòng thử lại.",
  "Bản tóm tắt chưa có trích dẫn cho từng tài liệu trong phạm vi. Vui lòng thử lại.",
  "Không hoàn tất được câu trả lời. Vui lòng thử lại.",
  "Dịch vụ AI tạm thời không khả dụng. Vui lòng thử lại sau.",
  "Chưa kiểm tra được trích dẫn.",
  "Chưa kiểm tra được nguồn.",
])("preserves the known application-owned error: %s", async (message) => {
  serve(`event: error\ndata: ${JSON.stringify({ message })}\n\n`);
  await expect(
    conversationApi.sendStream("c1", "Câu hỏi?", {}),
  ).rejects.toThrow(message);
});

test.each([
  "Provider failed: private token=secret-value",
  "Lỗi nội bộ chứa dữ liệu riêng tư: secret-value",
  "Language provider omitted required source citations token=secret-value",
  "Câu trả lời chưa có trích dẫn nguồn hợp lệ. Vui lòng thử lại. secret-value",
  "<script>alert('secret-value')</script>",
  "constructor",
  "__proto__",
  "",
  "   ",
  null,
  42,
  { detail: "secret-value" },
])("hides unknown or malformed SSE error content: %j", async (message) => {
  serve(`event: error\ndata: ${JSON.stringify({ message })}\n\n`);
  await expect(
    conversationApi.sendStream("c1", "Câu hỏi?", {}),
  ).rejects.toThrow(
    "Câu trả lời chưa hoàn tất. Hãy kiểm tra hội thoại trước khi gửi lại.",
  );
});

test("ignores unknown statuses and extension events while preserving known final data", async () => {
  serve(
    'event: status\ndata: {"stage":"future-stage"}\n\nevent: heartbeat\ndata: {}\n\n' +
      complete,
  );
  const stages: string[] = [];
  expect(
    await conversationApi.sendStream("c1", "Câu hỏi?", {
      onStatus: (stage) => stages.push(stage),
    }),
  ).toEqual(exchange);
  expect(stages).toEqual([]);
});

test("rejects malformed UTF-8 instead of silently replacing bytes", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(streamResponse([new Uint8Array([0xc3, 0x28])])),
  );
  await expect(
    conversationApi.sendStream("c1", "Câu hỏi?", {}),
  ).rejects.toThrow();
});

test.each([
  ["empty LF data lines", "data:\n", 350],
  ["empty CRLF data lines", "data:\r\n", 300],
  ["comment lines", ":x\n", 700],
  ["ignored field lines", "id:\n", 525],
])(
  "bounds the raw frame size for %s before reading the whole stream",
  async (_name, rawLine, batches) => {
    const encoder = new TextEncoder();
    const filler = encoder.encode(rawLine.repeat(1000));
    let sentHeader = false;
    let fillerBatches = 0;
    let cancelled = false;
    const deltas: string[] = [];
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (!sentHeader) {
          sentHeader = true;
          controller.enqueue(encoder.encode("event: delta\n"));
        } else if (fillerBatches < batches) {
          fillerBatches += 1;
          controller.enqueue(filler);
        } else {
          controller.enqueue(
            encoder.encode(
              'data: {"text":"Should never be accepted"}\n\n' + complete,
            ),
          );
          controller.close();
        }
      },
      cancel() {
        cancelled = true;
      },
    });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(body, {
          headers: { "Content-Type": "text/event-stream" },
        }),
      ),
    );
    await expect(
      conversationApi.sendStream("c1", "Câu hỏi?", {
        onDelta: (text) => deltas.push(text),
      }),
    ).rejects.toMatchObject({ name: "ChatStreamError" });
    expect(fillerBatches).toBeLessThan(batches);
    expect(deltas).toEqual([]);
    expect(cancelled).toBe(true);
  },
);

test("cancels a reader waiting for the next event without another POST", async () => {
  let readerCancelled = false;
  const fetcher = vi.fn().mockResolvedValue(
    new Response(
      new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(
            new TextEncoder().encode(
              'event: delta\ndata: {"text":"Đang viết"}\n\n',
            ),
          );
        },
        cancel() {
          readerCancelled = true;
        },
      }),
      { headers: { "Content-Type": "text/event-stream" } },
    ),
  );
  vi.stubGlobal("fetch", fetcher);
  const controller = new AbortController();
  const request = conversationApi.sendStream("c1", "Câu hỏi?", {
    signal: controller.signal,
    onDelta: () => controller.abort(),
  });
  await expect(request).rejects.toMatchObject({ name: "AbortError" });
  expect(readerCancelled).toBe(true);
  expect(fetcher).toHaveBeenCalledOnce();
});

test("streaming shares HTTP auth expiry handling and never exposes server internals", async () => {
  tokenStore.set("expired");
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValue(
        new Response('{"detail":"private stack"}', { status: 401 }),
      ),
  );
  await expect(
    conversationApi.sendStream("c1", "Câu hỏi?", {}),
  ).rejects.toMatchObject({ status: 401 });
  expect(tokenStore.get()).toBeNull();
});
