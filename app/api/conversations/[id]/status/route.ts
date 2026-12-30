import { NextResponse } from "next/server";
import { isAuthenticated } from "@/lib/auth";
import { statusSchema, updateConversationStatus } from "@/lib/conversations";
import { getMetaPurchaseConfig, sendMetaPurchase } from "@/lib/meta-purchase";
import { sendStatusWebhook } from "@/lib/status-webhook";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ success: false, error: "Sesi tidak valid." }, { status: 401 });
  }
  const body = await request.json().catch(() => null);
  const parsed = statusSchema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const error = issue.code === "custom" ? issue.message
      : issue.path[0] === "purchase_value" ? "Masukkan nominal pembayaran IDR dalam bilangan bulat lebih dari nol."
      : issue.code === "too_big" ? issue.message : "Status tidak valid.";
    return NextResponse.json({ success: false, error }, { status: 422 });
  }
  const metaConfig = parsed.data.status === "converted" ? getMetaPurchaseConfig() : null;
  const purchaseValue = parsed.data.purchase_value;
  if (metaConfig && purchaseValue === undefined) {
    return NextResponse.json({ success: false, error: "Masukkan nominal pembayaran untuk status Deal." }, { status: 422 });
  }

  const { id } = await context.params;
  try {
    const updated = await updateConversationStatus(id, parsed.data);
    if (!updated) return NextResponse.json({ success: false, error: "Conversation tidak ditemukan." }, { status: 404 });
    const changed = updated.previous_status !== updated.status;
    const [webhook, meta_purchase] = await Promise.all([
      changed ? sendStatusWebhook(updated) : null,
      changed && updated.status === "converted" && metaConfig && purchaseValue !== undefined
        ? sendMetaPurchase(metaConfig, updated, purchaseValue, request.headers.get("user-agent")) : null,
    ]);
    return NextResponse.json({ success: true, conversation: updated, changed, webhook, meta_purchase });
  } catch {
    return NextResponse.json({ success: false, error: "Status gagal disimpan." }, { status: 500 });
  }
}
