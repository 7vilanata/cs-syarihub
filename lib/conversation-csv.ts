import type { Conversation } from "@/db/schema";
import { conversationLabels as labels } from "@/lib/conversation-labels";

const columns = [
  "conversation_id", "contact_name", "contact_phone", "conversation_url",
  "created_at", "last_message_at", "last_message_sender", "summary",
  "stage", "blocker", "priority", "next_action", "status", "lost_reason", "lost_reason_detail",
] as const satisfies readonly (keyof Conversation)[];

function csvField(value: string | null) {
  const text = value ?? "";
  // Keep user-provided text from becoming a spreadsheet formula.
  const literal = /^(?:[\t\r\n]|\s*[=+\-@＝＋－＠])/u.test(text) ? `'${text}` : text;
  return `"${literal.replaceAll('"', '""')}"`;
}

export function buildConversationCsv(conversations: readonly Conversation[]) {
  const rows = conversations.map((conversation) => {
    const fields = {
      ...conversation,
      last_message_sender: labels.sender[conversation.last_message_sender],
      stage: labels.stage[conversation.stage],
      blocker: labels.blocker[conversation.blocker],
      priority: labels.priority[conversation.priority],
      status: labels.status[conversation.status],
      lost_reason: conversation.lost_reason ? labels.lostReason[conversation.lost_reason] : null,
    };
    return columns.map((column) => csvField(fields[column])).join(",");
  });

  return [columns.join(","), ...rows].join("\r\n") + "\r\n";
}
