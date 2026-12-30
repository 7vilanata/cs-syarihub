import { beforeEach, describe, expect, it, vi } from "vitest";
import { PATCH } from "./route";
import { isAuthenticated } from "@/lib/auth";
import { updateConversationStatus, type StatusUpdate } from "@/lib/conversations";
import { sendStatusWebhook } from "@/lib/status-webhook";
import { getMetaPurchaseConfig, sendMetaPurchase } from "@/lib/meta-purchase";

vi.mock("@/lib/auth", () => ({ isAuthenticated: vi.fn() }));
vi.mock(import("@/lib/conversations"), async (importOriginal) => ({
  ...await importOriginal(),
  updateConversationStatus: vi.fn(),
}));
vi.mock("@/lib/status-webhook", () => ({ sendStatusWebhook: vi.fn() }));
vi.mock("@/lib/meta-purchase", () => ({ getMetaPurchaseConfig: vi.fn(), sendMetaPurchase: vi.fn() }));

const request = (body: unknown = { status: "converted" }) => new Request("http://localhost/api/conversations/lead-1/status", {
  method: "PATCH",
  headers: { "Content-Type": "application/json", "User-Agent": "Test browser" },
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
    vi.mocked(getMetaPurchaseConfig).mockReturnValue(null);
    vi.mocked(sendMetaPurchase).mockResolvedValue("sent");
  });

  it("mengirim webhook setelah status berubah", async () => {
    const response = await PATCH(request(), context);
    expect(response.status).toBe(200);
    expect(sendStatusWebhook).toHaveBeenCalledExactlyOnceWith(update);
    expect(sendMetaPurchase).not.toHaveBeenCalled();
    expect(await response.json()).toMatchObject({ success: true, changed: true, webhook: "sent", meta_purchase: null });
  });

  it("tidak mengirim webhook bila status sama", async () => {
    vi.mocked(updateConversationStatus).mockResolvedValue({ ...update, previous_status: "converted" });
    const response = await PATCH(request(), context);
    expect(sendStatusWebhook).not.toHaveBeenCalled();
    expect(await response.json()).toMatchObject({ success: true, changed: false, webhook: null });
  });

  describe("Meta Purchase aktif", () => {
    const config = { datasetId: "123", accessToken: "test", testEventCode: undefined };
    const deal = { status: "converted", purchase_value: 150000 };

    beforeEach(() => vi.mocked(getMetaPurchaseConfig).mockReturnValue(config));

    it("mengirim Purchase setelah perubahan ke Deal tersimpan", async () => {
      const response = await PATCH(request(deal), context);
      expect(sendMetaPurchase).toHaveBeenCalledExactlyOnceWith(config, update, 150000, "Test browser");
      expect(updateConversationStatus).toHaveBeenCalledBefore(vi.mocked(sendMetaPurchase));
      expect(await response.json()).toMatchObject({ changed: true, meta_purchase: "sent" });
    });

    it("tidak mengirim Purchase ketika Deal dikirim ulang", async () => {
      vi.mocked(updateConversationStatus).mockResolvedValue({ ...update, previous_status: "converted" });
      const response = await PATCH(request(deal), context);
      expect(sendMetaPurchase).not.toHaveBeenCalled();
      expect(await response.json()).toMatchObject({ changed: false, meta_purchase: null });
    });

    it("tidak mengirim Purchase untuk status lain", async () => {
      vi.mocked(updateConversationStatus).mockResolvedValue({ ...update, status: "actioned" });
      const response = await PATCH(request({ status: "actioned" }), context);
      expect(sendMetaPurchase).not.toHaveBeenCalled();
      expect(await response.json()).toMatchObject({ changed: true, meta_purchase: null });
    });

    it.each([undefined, 0, 1.5, -1, "150000"])("menolak nominal Deal yang tidak valid (%s)", async (purchase_value) => {
      const response = await PATCH(request({ ...deal, purchase_value }), context);
      expect(response.status).toBe(422);
      expect(updateConversationStatus).not.toHaveBeenCalled();
      expect(sendMetaPurchase).not.toHaveBeenCalled();
    });

    it("melaporkan kegagalan pengiriman Purchase dengan status Deal tersimpan", async () => {
      vi.mocked(sendMetaPurchase).mockResolvedValue("failed");
      const response = await PATCH(request(deal), context);
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({ success: true, webhook: "sent", meta_purchase: "failed" });
    });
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
