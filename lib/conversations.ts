import { z } from "zod";
import {
  blockers, lastMessageSenders, lostReasonDetailMaxLength, lostReasons, priorities, stages, statuses,
  type Conversation, type ConversationStatus, type LastMessageSender,
} from "@/db/schema";
import { getDb } from "@/db";

const isoDateTime = z.string().datetime({ offset: true });

export const ingestSchema = z.object({
  conversation_id: z.string().trim().min(1).max(255),
  conversation_url: z.string().url().max(2048),
  contact_name: z.string().trim().max(255).nullable().optional().default(null),
  contact_phone: z.string().trim().min(7).max(30).nullable().optional().default(null),
  created_at: isoDateTime,
  last_message_at: isoDateTime,
  last_message_sender: z.enum(lastMessageSenders),
  summary: z.string().trim().min(1).max(5000),
  stage: z.enum(stages),
  blocker: z.enum(blockers).optional().default("none"),
  priority: z.enum(priorities),
  next_action: z.string().trim().min(1).max(5000),
  analyzed_at: isoDateTime,
}).strict();

export const statusSchema = z.object({
  status: z.enum(statuses),
  purchase_value: z.number().int().positive().safe().optional(),
  lost_reason: z.enum(lostReasons).optional(),
  lost_reason_detail: z.string().trim().max(lostReasonDetailMaxLength, {
    message: `Keterangan alasan maksimal ${lostReasonDetailMaxLength} karakter.`,
  }).optional(),
}).strict().superRefine((payload, ctx) => {
  if (payload.status !== "converted" && payload.purchase_value !== undefined) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["purchase_value"], message: "Nominal pembayaran hanya berlaku untuk status Deal." });
  }

  if (payload.status === "closed" && !payload.lost_reason) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["lost_reason"], message: "Pilih alasan Lost." });
  } else if (payload.status !== "closed" && payload.lost_reason !== undefined) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["lost_reason"], message: "Alasan hanya berlaku untuk status Lost." });
  }

  if (payload.status === "closed" && payload.lost_reason === "other_reasons") {
    if (!payload.lost_reason_detail) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["lost_reason_detail"], message: "Isi keterangan untuk Other Reasons." });
    }
  } else if (payload.lost_reason_detail !== undefined) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["lost_reason_detail"], message: "Keterangan hanya berlaku untuk Other Reasons." });
  }
});
export type IngestPayload = z.infer<typeof ingestSchema>;
export type StatusChange = z.infer<typeof statusSchema>;
export type StatusUpdate = Pick<Conversation, "id" | "conversation_id" | "conversation_url" | "contact_name" | "contact_phone" | "status" | "lost_reason" | "lost_reason_detail"> & {
  previous_status: ConversationStatus;
};

export function resolveStatusAfterSync(currentStatus: ConversationStatus, oldDate: Date, newDate: Date, sender: LastMessageSender) {
  return currentStatus === "actioned" && sender === "customer" && newDate > oldDate
    ? "pending" : currentStatus;
}

export async function listConversations(): Promise<Conversation[]> {
  const sql = getDb();
  const rows = await sql<Conversation[]>`
    SELECT id, conversation_id, conversation_url, contact_name, contact_phone, created_at::text,
           last_message_at::text, last_message_sender, summary, stage, blocker,
           priority, next_action, status, lost_reason, lost_reason_detail, analyzed_at::text
    FROM conversations
    ORDER BY CASE priority
      WHEN 'urgent' THEN 1 WHEN 'high' THEN 2 WHEN 'medium' THEN 3 ELSE 4
    END, last_message_at DESC
  `;
  return [...rows];
}

export async function upsertConversation(payload: IngestPayload) {
  const sql = getDb();
  const rows = await sql<{ inserted: boolean }[]>`
    INSERT INTO conversations (
      conversation_id, conversation_url, contact_name, contact_phone, created_at, last_message_at,
      last_message_sender, summary, stage, blocker, priority, next_action, analyzed_at
    ) VALUES (
      ${payload.conversation_id}, ${payload.conversation_url}, ${payload.contact_name}, ${payload.contact_phone},
      ${payload.created_at}, ${payload.last_message_at}, ${payload.last_message_sender}, ${payload.summary},
      ${payload.stage}, ${payload.blocker}, ${payload.priority}, ${payload.next_action}, ${payload.analyzed_at}
    )
    ON CONFLICT (conversation_id) DO UPDATE SET
      conversation_url = EXCLUDED.conversation_url,
      contact_name = EXCLUDED.contact_name,
      contact_phone = EXCLUDED.contact_phone,
      created_at = LEAST(conversations.created_at, EXCLUDED.created_at),
      last_message_at = EXCLUDED.last_message_at,
      last_message_sender = EXCLUDED.last_message_sender,
      summary = EXCLUDED.summary,
      stage = EXCLUDED.stage,
      blocker = EXCLUDED.blocker,
      priority = EXCLUDED.priority,
      next_action = EXCLUDED.next_action,
      analyzed_at = EXCLUDED.analyzed_at,
      status = CASE
        WHEN conversations.status = 'actioned'
          AND EXCLUDED.last_message_sender = 'customer'
          AND EXCLUDED.last_message_at > conversations.last_message_at
        THEN 'pending'::conversation_status ELSE conversations.status END
    RETURNING (xmax = 0) AS inserted
  `;
  return rows[0]?.inserted ? "created" : "updated";
}

export async function updateConversationStatus(id: string, { status, lost_reason, lost_reason_detail }: StatusChange) {
  const sql = getDb();
  const rows = await sql<StatusUpdate[]>`
    WITH previous AS (
      SELECT id, status FROM conversations WHERE id = ${id} FOR UPDATE
    )
    UPDATE conversations AS c SET
      status = ${status},
      lost_reason = CASE WHEN c.status = ${status} THEN c.lost_reason ELSE ${lost_reason ?? null} END,
      lost_reason_detail = CASE WHEN c.status = ${status} THEN c.lost_reason_detail ELSE ${lost_reason_detail ?? null} END
    FROM previous
    WHERE c.id = previous.id
    RETURNING c.id, c.conversation_id, c.conversation_url, c.contact_name,
              c.contact_phone, previous.status AS previous_status, c.status, c.lost_reason, c.lost_reason_detail
  `;
  return rows[0] ?? null;
}
