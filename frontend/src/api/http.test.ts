import { afterEach, expect, test, vi } from "vitest";
import { apiRequest, collection } from "./http";
import { tokenStore } from "../utils/tokenStore";
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function abortableFetch() {
  vi.stubGlobal(
    "fetch",
    (_url: string, options: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        const signal = options.signal!;
        if (signal.aborted) reject(signal.reason);
        else
          signal.addEventListener("abort", () => reject(signal.reason), {
            once: true,
          });
      }),
  );
}

test("metadata requests retain the timeout when a lifecycle cancellation signal is provided", async () => {
  vi.useFakeTimers();
  abortableFetch();
  const lifecycle = new AbortController();
  const outcome = apiRequest("/documents/doc1", {
    signal: lifecycle.signal,
  }).catch((failure: unknown) => failure);
  await vi.advanceTimersByTimeAsync(180_000);
  const stillPending = Symbol("still pending");
  const result = await Promise.race([outcome, Promise.resolve(stillPending)]);
  expect(result).not.toBe(stillPending);
  expect(result).toMatchObject({
    status: 0,
    message: "Yêu cầu mất quá nhiều thời gian. Vui lòng thử lại.",
  });
  lifecycle.abort();
  await outcome;
});

test("caller cancellation remains an AbortError rather than a timeout message", async () => {
  vi.useFakeTimers();
  abortableFetch();
  const lifecycle = new AbortController();
  const outcome = apiRequest("/documents/doc1", {
    signal: lifecycle.signal,
  }).catch((failure: unknown) => failure);
  lifecycle.abort();
  expect(await outcome).toMatchObject({ name: "AbortError" });
  expect(vi.getTimerCount()).toBe(0);
});
test("adds the current Bearer token and serializes JSON once", async () => {
  tokenStore.set("test-token");
  const fetcher = vi
    .fn()
    .mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), { status: 200 }),
    );
  vi.stubGlobal("fetch", fetcher);
  expect(
    await apiRequest("/conversations", {
      method: "POST",
      body: { scope: "SUBJECT", subject_id: "s1" },
    }),
  ).toEqual({ ok: true });
  const options = fetcher.mock.calls[0][1];
  expect(options.headers.get("Authorization")).toBe("Bearer test-token");
  expect(options.headers.get("Content-Type")).toBe("application/json");
  expect(JSON.parse(options.body)).toEqual({
    scope: "SUBJECT",
    subject_id: "s1",
  });
});
test("preserves multipart boundaries by leaving Content-Type to the browser", async () => {
  const fetcher = vi.fn().mockResolvedValue(new Response("{}"));
  vi.stubGlobal("fetch", fetcher);
  const body = new FormData();
  body.set("visibility", "PRIVATE");
  await apiRequest("/documents", { method: "POST", body });
  expect(fetcher.mock.calls[0][1].headers.has("Content-Type")).toBe(false);
  expect(fetcher.mock.calls[0][1].body).toBe(body);
});
test("401 invalidates the session instead of leaving a stale profile", async () => {
  tokenStore.set("expired-token");
  const expired = vi.fn();
  window.addEventListener("auth:expired", expired);
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValue(
        new Response('{"detail":"bad token"}', { status: 401 }),
      ),
  );
  await expect(apiRequest("/auth/me")).rejects.toMatchObject({ status: 401 });
  expect(tokenStore.get()).toBeNull();
  expect(expired).toHaveBeenCalledOnce();
  window.removeEventListener("auth:expired", expired);
});
test.each(["replacement-session", null])(
  "a delayed 401 for an old session preserves the current session (%s)",
  async (replacementToken) => {
    tokenStore.set("old-session");
    let respond!: (response: Response) => void;
    const fetcher = vi.fn(
      (_url: string, _options: RequestInit) =>
        new Promise<Response>((resolve) => {
          respond = resolve;
        }),
    );
    vi.stubGlobal("fetch", fetcher);
    const expired = vi.fn();
    window.addEventListener("auth:expired", expired);
    try {
      const outcome = apiRequest("/auth/me").catch(
        (failure: unknown) => failure,
      );
      expect(
        (fetcher.mock.calls[0][1].headers as Headers).get("Authorization"),
      ).toBe("Bearer old-session");
      if (replacementToken) tokenStore.set(replacementToken);
      else tokenStore.clear();
      respond(new Response('{"detail":"bad token"}', { status: 401 }));

      expect(await outcome).toMatchObject({ status: 401 });
      expect(tokenStore.get()).toBe(replacementToken);
      expect(expired).not.toHaveBeenCalled();
    } finally {
      window.removeEventListener("auth:expired", expired);
      tokenStore.clear();
    }
  },
);

test("a delayed 401 still expires the same initiating session", async () => {
  tokenStore.set("same-session");
  let respond!: (response: Response) => void;
  vi.stubGlobal(
    "fetch",
    vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          respond = resolve;
        }),
    ),
  );
  const expired = vi.fn();
  window.addEventListener("auth:expired", expired);
  try {
    const outcome = apiRequest("/auth/me").catch((failure: unknown) => failure);
    respond(new Response('{"detail":"bad token"}', { status: 401 }));

    expect(await outcome).toMatchObject({ status: 401 });
    expect(tokenStore.get()).toBeNull();
    expect(expired).toHaveBeenCalledOnce();
  } finally {
    window.removeEventListener("auth:expired", expired);
    tokenStore.clear();
  }
});
test.each([403, 500])(
  "handles HTTP %i without leaking internal response bodies",
  async (status) => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          new Response('{"detail":"private-server-stack"}', { status }),
        ),
    );
    await expect(apiRequest("/documents")).rejects.toMatchObject({ status });
    await expect(apiRequest("/documents")).rejects.not.toThrow(
      "private-server-stack",
    );
  },
);

test.each([
  [
    "Câu trả lời chưa có trích dẫn nguồn hợp lệ. Vui lòng thử lại.",
    "Câu trả lời chưa có trích dẫn nguồn hợp lệ. Vui lòng thử lại.",
  ],
  [
    "Language provider omitted required source citations",
    "Câu trả lời chưa có trích dẫn nguồn hợp lệ. Vui lòng thử lại.",
  ],
  [
    "Không xác thực được trích dẫn nguồn của câu trả lời. Vui lòng thử lại.",
    "Không xác thực được trích dẫn nguồn của câu trả lời. Vui lòng thử lại.",
  ],
  [
    "Dịch vụ AI tạm thời không khả dụng. Vui lòng thử lại sau.",
    "Dịch vụ AI tạm thời không khả dụng. Vui lòng thử lại sau.",
  ],
])(
  "shows only known chat failures for a JSON 502 response: %s",
  async (detail, expected) => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          new Response(JSON.stringify({ detail }), { status: 502 }),
        ),
    );
    await expect(
      apiRequest("/conversations/c1/messages", {
        method: "POST",
        body: { content: "Câu hỏi?" },
      }),
    ).rejects.toMatchObject({ status: 502, message: expected });
  },
);

test.each([
  [502, "/conversations/c1/messages", "private-provider-stack"],
  [502, "/conversations/c1/messages", { secret: "private-provider-stack" }],
  [502, "/conversations/c1/messages", "constructor"],
  [
    502,
    "/documents",
    "Câu trả lời chưa có trích dẫn nguồn hợp lệ. Vui lòng thử lại.",
  ],
  [
    500,
    "/conversations/c1/messages",
    "Câu trả lời chưa có trích dẫn nguồn hợp lệ. Vui lòng thử lại.",
  ],
])(
  "keeps HTTP %i generic outside the approved chat error boundary: %s",
  async (status, path, detail) => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          new Response(JSON.stringify({ detail }), { status }),
        ),
    );
    await expect(apiRequest(path)).rejects.toMatchObject({
      status,
      message: "Máy chủ chưa xử lý được yêu cầu. Vui lòng thử lại.",
    });
  },
);

test("a 204 delete succeeds without trying to read a JSON body", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(new Response(null, { status: 204 })),
  );
  expect(
    await apiRequest("/documents/doc1", { method: "DELETE" }),
  ).toBeUndefined();
});
test("catalog requests continue past the first page without dropping filters", async () => {
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(
      new Response(
        JSON.stringify(Array.from({ length: 100 }, (_, id) => ({ id }))),
      ),
    )
    .mockResolvedValueOnce(new Response(JSON.stringify([{ id: 100 }])));
  vi.stubGlobal("fetch", fetcher);
  const result = await collection<{ id: number }>("/subjects", {
    major_id: "m1",
  });
  expect(result).toHaveLength(101);
  expect(fetcher.mock.calls[1][0]).toContain("major_id=m1");
  expect(fetcher.mock.calls[1][0]).toContain("offset=100");
});

test("presents known conflicts in Vietnamese and hides technical validation details", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ detail: "Email is already registered" }),
          { status: 409 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ detail: [{ msg: "enum: INTERNAL_ENUM_DETAILS" }] }),
          { status: 422 },
        ),
      ),
  );
  await expect(apiRequest("/auth/register")).rejects.toThrow(
    "Email này đã được đăng ký.",
  );
  await expect(apiRequest("/documents")).rejects.toThrow(
    "Dữ liệu chưa hợp lệ. Vui lòng kiểm tra các trường bắt buộc.",
  );
});
