import { describe, expect, it } from "vitest";
import type { Conversation } from "@/db/schema";
import { buildConversationCsv } from "./conversation-csv";

const conversation: Conversation = {
  id: "internal-id",
  conversation_id: "SYR-1001",
  conversation_url: null,
  contact_name: "Zoë, Aisyah",
  contact_phone: "+62 811 0000 1001",
  created_at: "2026-09-23T07:45:00Z",
  last_message_at: "2026-09-23T08:30:00Z",
  last_message_sender: "customer",
  summary: 'Tanya "jadwal", lalu batal.\nAda kelas lain.',
  stage: "considering",
  blocker: "schedule",
  priority: "high",
  next_action: "  =1+1",
  status: "closed",
  lost_reason: "other_reasons",
  lost_reason_detail: "Pindah jadwal",
  analyzed_at: "2026-09-23T08:32:00Z",
};

describe("ekspor percakapan CSV", () => {
  it("mengutip koma, tanda kutip, dan baris baru serta memakai label dashboard", () => {
    const csv = buildConversationCsv([conversation]);

    expect(csv).toContain('"SYR-1001","Zoë, Aisyah"');
    expect(csv).toContain('"Tanya ""jadwal"", lalu batal.\nAda kelas lain."');
    expect(csv).toContain('"Mempertimbangkan","Jadwal","High"');
    expect(csv).toContain('"Lost","Other Reasons","Pindah jadwal"\r\n');
    expect(csv).not.toContain("internal-id");
  });

  it("menyimpan teks yang menyerupai rumus sebagai nilai literal", () => {
    const csv = buildConversationCsv([conversation]);

    expect(csv).toContain('"\'+62 811 0000 1001"');
    expect(csv).toContain('"\'  =1+1"');
  });

  it("menghasilkan header saat tidak ada percakapan yang cocok", () => {
    const csv = buildConversationCsv([]);

    expect(csv).toMatch(/^conversation_id,.*status,lost_reason,lost_reason_detail\r\n$/);
  });
});
