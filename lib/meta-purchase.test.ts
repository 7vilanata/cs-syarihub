import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { StatusUpdate } from "./conversations";
import { sendMetaPurchase } from "./meta-purchase";

const config = { datasetId: "123456", accessToken: "token", testEventCode: "TEST123" };
const update: StatusUpdate = {
  id: "lead-1", conversation_id: "SYR-1001", conversation_url: null,
  contact_name: "Aisyah", contact_phone: "0812 3456-7890",
  previous_status: "pending_payment", status: "converted",
  lost_reason: null, lost_reason_detail: null,
};
const websiteTest = { ...update, conversation_id: "CAPI-WEB-TEST-0001", contact_phone: "+12025550100" };

describe("Meta CAPI Purchase", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("mengirim nominal IDR dan hash nomor dengan kode negara", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ events_received: 1 }));
    vi.stubGlobal("fetch", fetchMock);

    expect(await sendMetaPurchase(config, update, 150000)).toBe("sent");
    const [url, options] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://graph.facebook.com/v25.0/123456/events");
    expect(options.method).toBe("POST");
    expect(options.headers).toMatchObject({ Authorization: "Bearer token" });
    expect(JSON.parse(options.body as string)).toEqual({
      data: [{
        event_name: "Purchase",
        event_time: expect.any(Number),
        event_id: "cs-purchase-lead-1",
        action_source: "chat",
        user_data: { ph: [createHash("sha256").update("6281234567890").digest("hex")] },
        custom_data: { value: 150000, currency: "IDR" },
      }],
      test_event_code: "TEST123",
    });
  });

  it("mengirim sintetis sebagai website dengan URL dan user agent saat kode uji aktif", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ events_received: 1 }));
    vi.stubGlobal("fetch", fetchMock);

    expect(await sendMetaPurchase(config, websiteTest, 150000, "Test browser")).toBe("sent");
    const [, options] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(options.body as string)).toMatchObject({
      data: [{
        action_source: "website",
        event_source_url: "https://syarihub.id/",
        user_data: {
          ph: [createHash("sha256").update("12025550100").digest("hex")],
          client_user_agent: "Test browser",
        },
      }],
      test_event_code: "TEST123",
    });
  });

  it.each([
    [{ ...config, testEventCode: undefined }, websiteTest],
    [config, { ...websiteTest, contact_phone: update.contact_phone }],
    [config, { ...websiteTest, conversation_id: update.conversation_id }],
  ] as const)("mempertahankan sumber chat di luar kondisi uji website", async (settings, conversation) => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ events_received: 1 }));
    vi.stubGlobal("fetch", fetchMock);

    expect(await sendMetaPurchase(settings, conversation, 150000, "Test browser")).toBe("sent");
    const [, options] = fetchMock.mock.calls[0] as [string, RequestInit];
    const { data: [event] } = JSON.parse(options.body as string);
    expect(event.action_source).toBe("chat");
    expect(event).not.toHaveProperty("event_source_url");
    expect(event.user_data).not.toHaveProperty("client_user_agent");
  });

  it("tidak mengirim uji website tanpa user agent browser", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    expect(await sendMetaPurchase(config, websiteTest, 150000)).toBe("failed");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([null, "unknown"])("melewati pengiriman dengan nomor tidak valid (%s)", async (contact_phone) => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    expect(await sendMetaPurchase(config, { ...update, contact_phone }, 150000)).toBe("missing_phone");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("melaporkan kegagalan jika Meta menerima nol event", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ events_received: 0 })));
    expect(await sendMetaPurchase(config, update, 150000)).toBe("failed");
  });
});
