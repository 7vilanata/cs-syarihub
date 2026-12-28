import { beforeEach, describe, expect, it, vi } from "vitest";
import { PATCH } from "./route";
import { isAuthenticated } from "@/lib/auth";
import { updateConversationStatus, type StatusUpdate } from "@/lib/conversations";
import { sendStatusWebhook } from "@/lib/status-webhook";

vi.mock("@/lib/auth", () => ({ isAuthenticated: vi.fn() }));
vi.mock(import("@/lib/conversations"), async (importOriginal) => ({
  ...await importOriginal(),
  updateConversationStatus: vi.fn(),
}));
vi.mock("@/lib/status-webhook", () => ({ sendStatusWebhook: vi.fn() }));

const request = (body: unknown = { status: "converted" }) => new Request("http://localhost/api/conversations/lead-1/status", {
  method: "PATCH",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});
const context = { params: Promise.resolve({ id: "lead-1" }) };
const update: StatusUpdate = {
  id: "lead-1", conversation_id: "SYR-1001", conversation_url: null,
  contact_name: "Aisyah", contact_phone: null,
  previous_status: "pending", status: "converted",
  lost_reason: null, lost_reason_detail: null,
};

describe("PATCH status webhook", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(isAuthenticated).mockResolvedValue(true);
    vi.mocked(updateConversationStatus).mockResolvedValue(update);
    vi.mocked(sendStatusWebhook).mockResolvedValue("sent");
  });

  it("mengirim webhook setelah status berubah", async () => {
    const response = await PATCH(request(), context);
    expect(response.status).toBe(200);
    expect(sendStatusWebhook).toHaveBeenCalledExactlyOnceWith(update);
    expect(await response.json()).toMatchObject({ success: true, changed: true, webhook: "sent" });
  });

  it("tidak mengirim webhook bila status sama", async () => {
    vi.mocked(updateConversationStatus).mockResolvedValue({ ...update, previous_status: "converted" });
    const response = await PATCH(request(), context);
    expect(sendStatusWebhook).not.toHaveBeenCalled();
    expect(await response.json()).toMatchObject({ success: true, changed: false, webhook: null });
  });

  it("melaporkan kegagalan webhook tanpa membatalkan status tersimpan", async () => {
    vi.mocked(sendStatusWebhook).mockResolvedValue("failed");
    const response = await PATCH(request(), context);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ success: true, changed: true, webhook: "failed" });
  });

  it.each([
    { status: "closed" },
    { status: "closed", lost_reason: "other_reasons" },
    { status: "closed", lost_reason: "other_reasons", lost_reason_detail: "  \n " },
    { status: "closed", lost_reason: "unknown" },
    { status: "closed", lost_reason: "price_objection", lost_reason_detail: "Catatan" },
    { status: "pending", lost_reason: "price_objection" },
  ])("menolak alasan Lost yang tidak valid %j", async (body) => {
    const response = await PATCH(request(body), context);
    expect(response.status).toBe(422);
    expect(updateConversationStatus).not.toHaveBeenCalled();
    expect(sendStatusWebhook).not.toHaveBeenCalled();
  });

  it.each([
    { status: "closed", lost_reason: "no_initial_response" },
    { status: "closed", lost_reason: "no_further_response" },
    { status: "closed", lost_reason: "price_objection" },
    { status: "closed", lost_reason: "other_reasons", lost_reason_detail: "Jadwal bentrok" },
  ] as const)("menyimpan alasan Lost dan mengembalikannya ke dashboard %j", async (change) => {
    const detail = change.lost_reason_detail ?? null;
    const lostUpdate = { ...update, ...change, lost_reason_detail: detail };
    vi.mocked(updateConversationStatus).mockResolvedValue(lostUpdate);

    const response = await PATCH(request(detail ? { ...change, lost_reason_detail: `  ${detail} ` } : change), context);
    expect(response.status).toBe(200);
    expect(updateConversationStatus).toHaveBeenCalledExactlyOnceWith(update.id, change);
    expect(sendStatusWebhook).toHaveBeenCalledExactlyOnceWith(lostUpdate);
    expect(await response.json()).toMatchObject({ conversation: lostUpdate });
  });
});
