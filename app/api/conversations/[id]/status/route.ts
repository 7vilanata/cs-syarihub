import { NextResponse } from "next/server";
import { isAuthenticated } from "@/lib/auth";
import { statusSchema, updateConversationStatus } from "@/lib/conversations";
import { sendStatusWebhook } from "@/lib/status-webhook";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ success: false, error: "Sesi tidak valid." }, { status: 401 });
  }
  const body = await request.json().catch(() => null);
  const parsed = statusSchema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const error = issue.code === "custom" || issue.code === "too_big" ? issue.message : "Status tidak valid.";
    return NextResponse.json({ success: false, error }, { status: 422 });
  }
  const { id } = await context.params;
  try {
    const updated = await updateConversationStatus(id, parsed.data);
    if (!updated) return NextResponse.json({ success: false, error: "Conversation tidak ditemukan." }, { status: 404 });
    const changed = updated.previous_status !== updated.status;
    const webhook = changed ? await sendStatusWebhook(updated) : null;
    return NextResponse.json({ success: true, conversation: updated, changed, webhook });
  } catch {
    return NextResponse.json({ success: false, error: "Status gagal disimpan." }, { status: 500 });
  }
}
