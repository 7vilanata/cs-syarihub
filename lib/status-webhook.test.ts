import { afterEach, describe, expect, it, vi } from "vitest";
import { sendStatusWebhook } from "./status-webhook";
import type { StatusUpdate } from "./conversations";

const update: StatusUpdate = {
  id: "lead-1", conversation_id: "SYR-1001", conversation_url: "https://example.com/chat/1",
  contact_name: "Aisyah", contact_phone: "+628123456789",
  previous_status: "pending", status: "converted",
  lost_reason: null, lost_reason_detail: null,
};

describe("webhook perubahan status", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("mengirim payload JSON dengan status asli dan label tampilan", async () => {
    vi.stubEnv("N8N_STATUS_WEBHOOK_URL", "https://n8n.example.com/webhook/status");
    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal("fetch", fetchMock);

    expect(await sendStatusWebhook(update)).toBe("sent");
    const [url, options] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://n8n.example.com/webhook/status");
    expect(options.method).toBe("POST");
    expect(JSON.parse(options.body as string)).toMatchObject({
      event: "conversation.status_changed", conversation_id: "SYR-1001",
      previous_status: "pending", previous_status_label: "Pending",
      status: "converted", status_label: "Deal",
    });
  });

  it("melewati pengiriman bila URL belum diatur", async () => {
    vi.stubEnv("N8N_STATUS_WEBHOOK_URL", "");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    expect(await sendStatusWebhook(update)).toBe("not_configured");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    ["postponed", "Postponed"],
    ["pending_payment", "Pending Payment"],
  ] as const)("mengirim kode dan label status %s", async (status, label) => {
    vi.stubEnv("N8N_STATUS_WEBHOOK_URL", "https://n8n.example.com/webhook/status");
    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal("fetch", fetchMock);

    expect(await sendStatusWebhook({ ...update, previous_status: "actioned", status })).toBe("sent");
    const options = fetchMock.mock.calls[0][1] as RequestInit;
    expect(JSON.parse(options.body as string)).toMatchObject({
      previous_status: "actioned", previous_status_label: "In Progress", status, status_label: label,
    });
  });

  it("menyertakan kategori dan keterangan pada perubahan ke Lost", async () => {
    vi.stubEnv("N8N_STATUS_WEBHOOK_URL", "https://n8n.example.com/webhook/status");
    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal("fetch", fetchMock);

    expect(await sendStatusWebhook({
      ...update, status: "closed", lost_reason: "other_reasons", lost_reason_detail: "Jadwal bentrok",
    })).toBe("sent");
    const options = fetchMock.mock.calls[0][1] as RequestInit;
    expect(JSON.parse(options.body as string)).toMatchObject({
      status: "closed", status_label: "Lost", lost_reason: "other_reasons", lost_reason_detail: "Jadwal bentrok",
    });
  });
});
