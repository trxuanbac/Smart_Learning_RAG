import type { ConversationDetail } from "../types/domain";
import { sourceLocation } from "./documentFormat";
export type ConversationExportFormat = "markdown" | "json";

export function safeExportFilename(
  title: string,
  format: ConversationExportFormat,
): string {
  let name = title
    .normalize("NFC")
    .replace(/[/\\<>:"|?*\p{Cc}\p{Cf}]/gu, " ")
    .replace(/\s+/g, " ")
    .replace(/^[.\s]+|[.\s]+$/g, "");
  if (!name || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name))
    name = "hoi-thoai";
  const encoder = new TextEncoder();
  let bytes = 0;
  let bounded = "";
  for (const character of Array.from(name).slice(0, 100)) {
    const size = encoder.encode(character).length;
    if (bytes + size > 180) break;
    bytes += size;
    bounded += character;
  }
  name = bounded.replace(/[.\s]+$/g, "");
  return `${name}.${format === "markdown" ? "md" : "json"}`;
}

/** Export only fields intended for reading, using the already authorized detail. */
export function buildConversationExport(
  conversation: ConversationDetail,
  format: ConversationExportFormat,
) {
  const readable = {
    title: conversation.title,
    scope: conversation.scope,
    created_at: conversation.created_at,
    updated_at: conversation.updated_at,
    messages: conversation.messages.map((message) => ({
      role: message.role,
      content: message.content,
      created_at: message.created_at,
      sources: message.sources.map((source) => ({
        document_name: source.document_name,
        page_number: source.page_number,
        excerpt: source.text ?? null,
      })),
    })),
  };
  const escape = (value: string) =>
    value.replace(/[\\`*_[\]<>#]/g, "\\$&").replace(/\r?\n/g, " ");
  const content =
    format === "json"
      ? JSON.stringify(readable, null, 2)
      : [
          `# ${escape(readable.title)}`,
          "",
          `Phạm vi: ${readable.scope}`,
          `Tạo: ${readable.created_at}`,
          "",
          ...readable.messages.flatMap((message) => [
            `## ${message.role === "USER" ? "Bạn" : "Trợ lý"}`,
            "",
            message.content,
            "",
            ...(message.sources.length
              ? [
                  "### Nguồn tham khảo",
                  "",
                  ...message.sources.flatMap((source) => [
                    `- ${escape(source.document_name)} — ${sourceLocation(source.document_name, source.page_number).toLocaleLowerCase("vi-VN")}`,
                    ...(source.excerpt
                      ? [
                          "",
                          ...source.excerpt
                            .split(/\r?\n/)
                            .map((line) => `> ${line}`),
                          "",
                        ]
                      : []),
                  ]),
                  "",
                ]
              : []),
          ]),
        ].join("\n");
  return {
    content,
    filename: safeExportFilename(conversation.title, format),
    mimeType:
      format === "json"
        ? "application/json;charset=utf-8"
        : "text/markdown;charset=utf-8",
  };
}
