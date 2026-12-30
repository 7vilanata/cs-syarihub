import { createHash } from "node:crypto";
import type { StatusUpdate } from "@/lib/conversations";

export type MetaPurchaseResult = "sent" | "missing_phone" | "failed";

export function getMetaPurchaseConfig() {
  const datasetId = process.env.META_CAPI_DATASET_ID?.trim();
  const accessToken = process.env.META_CAPI_ACCESS_TOKEN?.trim();
  if (!datasetId || !accessToken) return null;
  return { datasetId, accessToken, testEventCode: process.env.META_CAPI_TEST_EVENT_CODE?.trim() };
}

function normalizePhone(phone: string | null) {
  const compact = phone?.replace(/[\s().-]/g, "") ?? "";
  const number = compact.startsWith("+") ? compact.slice(1)
    : compact.startsWith("00") ? compact.slice(2)
    : compact.startsWith("0") ? `62${compact.slice(1)}` : compact;
  return /^[1-9]\d{6,14}$/.test(number) ? number : null;
}

export async function sendMetaPurchase(
  config: NonNullable<ReturnType<typeof getMetaPurchaseConfig>>,
  update: StatusUpdate,
  value: number,
  userAgent: string | null = null,
): Promise<MetaPurchaseResult> {
  const phone = normalizePhone(update.contact_phone);
  if (!phone) return "missing_phone";

  const isSyntheticWebsiteTest = Boolean(
    config.testEventCode && update.conversation_id.startsWith("CAPI-WEB-TEST-") && phone === "12025550100",
  );
  if (isSyntheticWebsiteTest && !userAgent) return "failed";

  try {
    const response = await fetch(`https://graph.facebook.com/v25.0/${encodeURIComponent(config.datasetId)}/events`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        data: [{
          event_name: "Purchase",
          event_time: Math.floor(Date.now() / 1000),
          event_id: `cs-purchase-${update.id}`,
          action_source: isSyntheticWebsiteTest ? "website" : "chat",
          ...(isSyntheticWebsiteTest && { event_source_url: "https://syarihub.id/" }),
          user_data: {
            ph: [createHash("sha256").update(phone).digest("hex")],
            ...(isSyntheticWebsiteTest && { client_user_agent: userAgent }),
          },
          custom_data: { value, currency: "IDR" },
        }],
        ...(config.testEventCode && { test_event_code: config.testEventCode }),
      }),
      redirect: "error",
      signal: AbortSignal.timeout(5000),
    });
    if (response.ok) {
      const result = await response.json() as { events_received?: number } | null;
      if (result?.events_received === 1) return "sent";
    }

    console.error("Meta CAPI tidak mengonfirmasi penerimaan Purchase.", { id: update.id, status: response.status });
  } catch {
    console.error("Gagal mengirim Purchase ke Meta CAPI.", { id: update.id });
  }
  return "failed";
}
