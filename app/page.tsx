import { redirect } from "next/navigation";
import { isAuthenticated } from "@/lib/auth";
import { listConversations } from "@/lib/conversations";
import { getMetaPurchaseConfig } from "@/lib/meta-purchase";
import { CsHeader } from "@/components/cs-header";
import { Dashboard } from "@/components/dashboard";

export const dynamic = "force-dynamic";

export default async function Home() {
  if (!(await isAuthenticated())) redirect("/login");
  const conversations = await listConversations().catch(() => null);

  return (
    <div className="flex min-h-screen flex-col bg-[#f4f7f7] text-slate-900">
      <CsHeader activePage="/" />
      {conversations ? <Dashboard initialConversations={conversations} metaPurchaseEnabled={Boolean(getMetaPurchaseConfig())} /> : (
        <main className="grid flex-1 place-items-center bg-slate-100 px-5 py-8">
          <div className="max-w-lg rounded-2xl border border-amber-200 bg-white p-8 shadow-sm">
            <p className="text-sm font-bold uppercase tracking-wider text-amber-700">Dashboard belum tersambung</p>
            <h1 className="mt-2 text-2xl font-bold text-slate-950">Database belum siap</h1>
            <p className="mt-3 leading-7 text-slate-600">Pastikan PostgreSQL berjalan, lalu jalankan migration dan seed sesuai petunjuk di README.</p>
          </div>
        </main>
      )}
    </div>
  );
}
