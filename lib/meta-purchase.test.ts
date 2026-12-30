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
