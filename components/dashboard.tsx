"use client";

import { useMemo, useRef, useState } from "react";
import { format } from "date-fns";
import { id } from "date-fns/locale";
import { ArrowUpRight, ChevronLeft, ChevronRight, Download, FilterX, Phone, Search } from "lucide-react";
import { toast } from "sonner";
import { activeStatuses, lostReasonDetailMaxLength, lostReasons, type Conversation, type ConversationStatus, type LastMessageSender, type LostReason, type Priority } from "@/db/schema";
import type { StatusChange, StatusUpdate } from "@/lib/conversations";
import type { MetaPurchaseResult } from "@/lib/meta-purchase";
import { buildConversationCsv } from "@/lib/conversation-csv";
import { conversationLabels as labels } from "@/lib/conversation-labels";
import { calculateConversionRate, isWithinDateRange } from "@/lib/metrics";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Toaster } from "@/components/ui/sonner";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectSeparator, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";

type MetricFilter = ConversationStatus | "active" | "all" | "conversion_rate";

const priorityOrder: Record<Priority, number> = { urgent: 0, high: 1, medium: 2, low: 3 };

const priorityClass: Record<Priority, string> = {
  urgent: "border-red-200 bg-red-50 text-red-700 ring-1 ring-red-100",
  high: "border-orange-300 bg-orange-200 text-orange-950",
  medium: "border-amber-200 bg-amber-50 text-amber-700",
  low: "border-slate-200 bg-slate-100 text-slate-600",
};

const senderClass: Record<LastMessageSender, string> = {
  customer: "border-emerald-200 bg-emerald-100 text-emerald-800",
  cs: "border-indigo-200 bg-indigo-100 text-indigo-800",
  system: "border-slate-200 bg-slate-100 text-slate-600",
};

const finalStatuses = ["converted", "closed", "not_a_lead"] as const;

const statusMetrics = {
  pending: { color: "bg-blue-500", definition: "Menunggu tindak lanjut CS, termasuk balasan baru dari customer." },
  actioned: { color: "bg-violet-500", definition: "Sedang ditindaklanjuti oleh CS." },
  postponed: { color: "bg-orange-500", definition: "Tindak lanjut ditunda untuk sementara." },
  pending_payment: { color: "bg-cyan-600", definition: "Menunggu pembayaran atau verifikasi pembayaran." },
  converted: { color: "bg-emerald-600", definition: "Pembayaran customer sudah terverifikasi." },
  closed: { color: "bg-rose-500", definition: "Conversation selesai tanpa berhasil menjadi Deal." },
  not_a_lead: { color: "bg-slate-400", definition: "Conversation yang bukan calon customer yang relevan." },
};

function Badge({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <span className={`inline-flex whitespace-nowrap rounded-full border border-transparent px-2.5 py-1 text-xs font-bold ${className}`}>{children}</span>;
}

function dateLabel(value: string) { return format(new Date(value), "d MMM yyyy, HH.mm", { locale: id }); }

function StatusLabel({ status }: { status: ConversationStatus }) {
  return <span className="inline-flex items-center gap-2">
    <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${statusMetrics[status].color}`} />
    {labels.status[status]}
  </span>;
}

function StatusSelect({ conversation, onChange, disabled }: { conversation: Conversation; onChange: (status: ConversationStatus) => void; disabled: boolean }) {
  return <>
    <Select value={conversation.status} onValueChange={(value) => onChange(value as ConversationStatus)} disabled={disabled}>
      <SelectTrigger aria-label={`Status ${conversation.contact_name ?? conversation.conversation_id}`} className="h-9 w-full min-w-0 border-slate-200 bg-white px-2.5 text-[13px] font-medium shadow-none hover:border-teal-300">
        <SelectValue><StatusLabel status={conversation.status} /></SelectValue>
      </SelectTrigger>
      <SelectContent position="popper" align="end" sideOffset={6} collisionPadding={12} className="min-w-[12rem] rounded-xl border-slate-200 shadow-lg">
        <SelectGroup>
          <SelectLabel className="font-semibold text-slate-500">Lead aktif</SelectLabel>
          {activeStatuses.map((status) => <SelectItem key={status} value={status} textValue={labels.status[status]} className="py-2"><StatusLabel status={status} /></SelectItem>)}
        </SelectGroup>
        <SelectSeparator className="mx-0 bg-slate-100" />
        <SelectGroup>
          <SelectLabel className="font-semibold text-slate-500">Hasil akhir</SelectLabel>
          {finalStatuses.map((status) => <SelectItem key={status} value={status} textValue={labels.status[status]} className="py-2"><StatusLabel status={status} /></SelectItem>)}
        </SelectGroup>
      </SelectContent>
    </Select>
    {conversation.status === "closed" && conversation.lost_reason && <div className="mt-2 text-xs text-slate-600">
      <p className="font-semibold">{labels.lostReason[conversation.lost_reason]}</p>
      {conversation.lost_reason_detail && <p className="mt-1 whitespace-pre-wrap wrap-anywhere">{conversation.lost_reason_detail}</p>}
    </div>}
  </>;
}

function MetricCard({ label, value, definition, color, accent = false, active, onClick }: { label: string; value: string | number; definition: string; color?: string; accent?: boolean; active: boolean; onClick: () => void }) {
  const surface = active ? "border-teal-300 bg-teal-50" : accent ? "border-teal-100 bg-teal-50/70 hover:border-teal-300" : "border-transparent bg-slate-50 hover:border-slate-200 hover:bg-slate-100";
  return <Tooltip>
    <TooltipTrigger asChild>
      <button type="button" aria-pressed={active} onClick={onClick} className={`flex min-h-18 min-w-0 cursor-pointer flex-col justify-between gap-1.5 rounded-xl border px-2.5 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 ${surface}`}>
        <p className="flex items-center gap-1.5 text-xs leading-4 font-semibold text-slate-600">
          {color && <span aria-hidden="true" className={`size-1.5 shrink-0 rounded-full ${color}`} />}
          {label}
        </p>
        <p className={`text-2xl leading-none font-bold tracking-tight tabular-nums ${accent ? "text-teal-800" : "text-slate-900"}`}>{value}</p>
      </button>
    </TooltipTrigger>
    <TooltipContent sideOffset={6} className="max-w-56">{definition}</TooltipContent>
  </Tooltip>;
}

export function Dashboard({ initialConversations, metaPurchaseEnabled }: { initialConversations: Conversation[]; metaPurchaseEnabled: boolean }) {
  const [conversations, setConversations] = useState(initialConversations);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("active"); const [priority, setPriority] = useState("all");
  const [stage, setStage] = useState("all"); const [sender, setSender] = useState("all");
  const [from, setFrom] = useState(""); const [to, setTo] = useState("");
  const [page, setPage] = useState(1); const [pageSize, setPageSize] = useState(20);
  const [activeMetric, setActiveMetric] = useState<MetricFilter>("active");
  const [savingId, setSavingId] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<{ conversation: Conversation; status: ConversationStatus } | null>(null);
  const [lostReason, setLostReason] = useState<LostReason>();
  const [lostReasonDetail, setLostReasonDetail] = useState("");
  const [purchaseValue, setPurchaseValue] = useState("");
  const listRef = useRef<HTMLElement>(null);

  const dateFiltered = useMemo(() => conversations.filter((item) => isWithinDateRange(item.created_at, from, to)), [conversations, from, to]);

  const metrics = useMemo(() => {
    const counts = new Map<ConversationStatus, number>();
    for (const { status } of dateFiltered) counts.set(status, (counts.get(status) ?? 0) + 1);
    const rate = calculateConversionRate({
      converted: counts.get("converted") ?? 0,
      closed: counts.get("closed") ?? 0,
      notALead: counts.get("not_a_lead") ?? 0,
    });
    return { counts, rate };
  }, [dateFiltered]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return dateFiltered.filter((item) => {
      return (!term || item.conversation_id.toLowerCase().includes(term) || item.contact_name?.toLowerCase().includes(term) || item.contact_phone?.toLowerCase().includes(term)) &&
        (status === "all" || (status === "active" ? activeStatuses.some((activeStatus) => item.status === activeStatus) : item.status === status)) && (priority === "all" || item.priority === priority) &&
        (stage === "all" || item.stage === stage) && (sender === "all" || item.last_message_sender === sender);
    }).sort((a, b) =>
      Number(b.last_message_sender === "customer") - Number(a.last_message_sender === "customer") ||
      priorityOrder[a.priority] - priorityOrder[b.priority] ||
      new Date(b.last_message_at).getTime() - new Date(a.last_message_at).getTime()
    );
  }, [dateFiltered, search, status, priority, stage, sender]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pageStart = (currentPage - 1) * pageSize;
  const paginated = filtered.slice(pageStart, pageStart + pageSize);
  const activeFilters = Number(status !== "active") + [priority, stage, sender].filter((value) => value !== "all").length + Number(Boolean(from)) + Number(Boolean(to));
  const clearFilters = () => { setSearch(""); setStatus("active"); setPriority("all"); setStage("all"); setSender("all"); setFrom(""); setTo(""); setPage(1); setActiveMetric("active"); };

  function downloadCsv() {
    const file = new Blob(["\uFEFF", buildConversationCsv(filtered)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = url;
    link.download = `percakapan-${format(new Date(), "yyyy-MM-dd")}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function applyMetricFilter(nextStatus: ConversationStatus | "active" | "all", metric: MetricFilter = nextStatus) {
    setSearch("");
    setStatus(nextStatus);
    setPriority("all");
    setStage("all");
    setSender("all");
    setPage(1);
    setActiveMetric(metric);
    listRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function persistStatus(conversation: Conversation, change: StatusChange) {
    setSavingId(conversation.id);
    try {
      const response = await fetch(`/api/conversations/${conversation.id}/status`, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(change),
      });
      const body = await response.json() as
        | { success: true; conversation: StatusUpdate; webhook: "sent" | "not_configured" | "failed" | null; meta_purchase: MetaPurchaseResult | null }
        | { success: false; error: string };
      if (!response.ok || !body.success) throw new Error(body.success ? "Gagal menyimpan status." : body.error);
      const { status, lost_reason, lost_reason_detail } = body.conversation;
      setConversations((current) => current.map((item) => item.id === conversation.id ? { ...item, status, lost_reason, lost_reason_detail } : item));
      setConfirmation(null);
      if (body.webhook === "failed") toast.warning("Status tersimpan, tetapi webhook n8n gagal dikirim.");
      else if (body.webhook === "not_configured") toast.warning("Status tersimpan, tetapi URL webhook n8n belum diatur.");
      if (body.meta_purchase === "failed") toast.warning("Status Deal tersimpan, tetapi pengiriman Purchase ke Meta gagal.");
      else if (body.meta_purchase === "missing_phone") toast.warning("Status Deal tersimpan, tetapi Purchase memerlukan nomor telepon yang valid.");
      else if (body.webhook !== "failed" && body.webhook !== "not_configured") {
        toast.success(body.meta_purchase === "sent"
          ? "Status Deal tersimpan dan Purchase diterima Meta."
          : `Status ${conversation.contact_name ?? conversation.conversation_id} diperbarui.`);
      }
    } catch (error) { toast.error(error instanceof Error ? error.message : "Status gagal disimpan."); }
    finally { setSavingId(null); }
  }

  function requestStatus(conversation: Conversation, nextStatus: ConversationStatus) {
    if (savingId || conversation.status === nextStatus) return;
    if (finalStatuses.some((status) => status === nextStatus)) {
      setLostReason(undefined);
      setLostReasonDetail("");
      setPurchaseValue("");
      setConfirmation({ conversation, status: nextStatus });
    } else {
      void persistStatus(conversation, { status: nextStatus });
    }
  }

  const isLostConfirmation = confirmation?.status === "closed";
  const requiresPurchaseValue = metaPurchaseEnabled && confirmation?.status === "converted";
  const amount = Number(purchaseValue);
  const canConfirm = !savingId && (!requiresPurchaseValue || (Number.isSafeInteger(amount) && amount > 0)) && (!isLostConfirmation || Boolean(lostReason && (
    lostReason !== "other_reasons" || lostReasonDetail.trim()
  )));

  function renderStatusMetric(status: ConversationStatus) {
    const { definition, color } = statusMetrics[status];
    return <MetricCard key={status} label={labels.status[status]} definition={definition} color={color} value={metrics.counts.get(status) ?? 0} active={activeMetric === status} onClick={() => applyMetricFilter(status)} />;
  }

  return <>
    <main className="mx-auto w-full max-w-[1600px] px-4 py-4 sm:px-6 sm:py-5 lg:px-8 lg:py-6">
      <section aria-label="Ringkasan performa" className="grid gap-3 xl:grid-cols-[5fr_4fr]">
        <TooltipProvider delayDuration={300}>
          <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:px-4">
            <h2 className="mb-2.5 px-0.5 text-sm font-bold">Ringkasan</h2>
            <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-5">
              <MetricCard label="Total" definition="Jumlah percakapan pada rentang tanggal yang dipilih. Klik untuk kembali ke daftar Lead aktif." value={dateFiltered.length} active={activeMetric === "active"} onClick={() => applyMetricFilter("active")} />
              {finalStatuses.map(renderStatusMetric)}
              <div className="col-span-2 grid sm:col-span-1">
                <MetricCard label="Conversion rate" definition="Deal ÷ (Deal + Lost) × 100%." value={`${metrics.rate}%`} accent active={activeMetric === "conversion_rate"} onClick={() => applyMetricFilter("converted", "conversion_rate")} />
              </div>
            </div>
          </div>
          <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:px-4">
            <h2 className="mb-2.5 px-0.5 text-sm font-bold">Lead aktif</h2>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">{activeStatuses.map(renderStatusMetric)}</div>
          </div>
        </TooltipProvider>
      </section>

      <section ref={listRef} aria-labelledby="conversation-heading" className="mt-4 scroll-mt-4 rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="grid gap-2.5 border-b border-slate-200 p-3 sm:px-4 sm:py-3.5">
          <div className="flex min-h-8 flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
              <h2 id="conversation-heading" className="text-base font-bold">Percakapan</h2>
              <p className="text-xs font-medium text-slate-500 tabular-nums" aria-live="polite">{filtered.length} dari {conversations.length} percakapan</p>
            </div>
            <div className="ml-auto flex items-center gap-1.5">
              {(activeFilters > 0 || search) && <Button type="button" variant="ghost" size="sm" onClick={clearFilters} className="text-slate-600"><FilterX aria-hidden="true" className="size-4" />Reset filter</Button>}
              <Button type="button" variant="outline" size="sm" onClick={downloadCsv} className="border-slate-200 bg-white text-slate-700 shadow-none">
                <Download aria-hidden="true" className="size-4" />Download CSV
              </Button>
            </div>
          </div>
          <div className="grid gap-2 xl:grid-cols-2">
            <div className="relative min-w-0">
              <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
              <Input aria-label="Cari percakapan" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="Nama, nomor HP, atau ID" className="h-9 border-slate-200 pl-9 shadow-none" />
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <FilterSelect label="Status" value={status} setValue={(value) => { setStatus(value); setActiveMetric(value as MetricFilter); setPage(1); }} options={{ active: "Lead aktif", ...labels.status }} />
              <FilterSelect label="Prioritas" value={priority} setValue={(value) => { setPriority(value); setPage(1); }} options={labels.priority} />
              <FilterSelect label="Stage" value={stage} setValue={(value) => { setStage(value); setPage(1); }} options={labels.stage} />
              <FilterSelect label="Pengirim" value={sender} setValue={(value) => { setSender(value); setPage(1); }} options={labels.sender} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:flex sm:gap-4">
            <label className="grid min-w-0 gap-1 text-xs font-semibold text-slate-500 sm:flex sm:items-center sm:gap-2">
              Dari tanggal
              <Input type="date" value={from} onChange={(event) => { setFrom(event.target.value); setPage(1); }} className="h-9 min-w-0 border-slate-200 font-normal shadow-none sm:w-[148px]" />
            </label>
            <label className="grid min-w-0 gap-1 text-xs font-semibold text-slate-500 sm:flex sm:items-center sm:gap-2">
              Sampai tanggal
              <Input type="date" value={to} onChange={(event) => { setTo(event.target.value); setPage(1); }} className="h-9 min-w-0 border-slate-200 font-normal shadow-none sm:w-[148px]" />
            </label>
          </div>
        </div>
        {filtered.length === 0 ? <div className="grid min-h-72 place-items-center p-8 text-center"><div><FilterX className="mx-auto size-8 text-slate-300" /><h2 className="mt-3 font-bold">Tidak ada conversation</h2><p className="mt-1 text-sm text-slate-500">Coba ubah pencarian atau filter yang aktif.</p><Button variant="outline" className="mt-4" onClick={clearFilters}>Reset filter</Button></div></div> : <><div className="hidden overflow-x-auto lg:block"><ConversationTable conversations={paginated} savingId={savingId} onStatus={requestStatus} /></div><div className="divide-y divide-slate-200 lg:hidden">{paginated.map((conversation) => <ConversationCard key={conversation.id} conversation={conversation} savingId={savingId} onStatus={requestStatus} />)}</div><Pagination currentPage={currentPage} totalPages={totalPages} pageSize={pageSize} start={pageStart + 1} end={Math.min(pageStart + pageSize, filtered.length)} total={filtered.length} onPageChange={setPage} onPageSizeChange={(size) => { setPageSize(size); setPage(1); }} /></>}
      </section>
    </main>

    <AlertDialog open={Boolean(confirmation)} onOpenChange={(open) => { if (!open && !savingId) setConfirmation(null); }}>
      <AlertDialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <AlertDialogHeader>
          <AlertDialogTitle>Ubah status menjadi {confirmation ? labels.status[confirmation.status] : ""}?</AlertDialogTitle>
          <AlertDialogDescription>
            {isLostConfirmation ? "Pilih alasan conversation ini tidak berlanjut menjadi Deal." :
              confirmation?.status === "converted" ? "Pastikan pembayaran sudah diterima dan terverifikasi." :
              "Pastikan conversation ini memang bukan calon user yang relevan."}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <form className="grid gap-4" onSubmit={(event) => {
          event.preventDefault();
          if (!confirmation || !canConfirm) return;
          const change: StatusChange = { status: confirmation.status };
          if (requiresPurchaseValue) change.purchase_value = amount;
          if (isLostConfirmation) {
            change.lost_reason = lostReason;
            if (lostReason === "other_reasons") change.lost_reason_detail = lostReasonDetail.trim();
          }
          void persistStatus(confirmation.conversation, change);
        }}>
          {isLostConfirmation && <>
            <fieldset disabled={Boolean(savingId)} className="divide-y divide-slate-200 rounded-lg border border-slate-200">
              <legend className="sr-only">Alasan Lost</legend>
              {lostReasons.map((reason) => <label key={reason} className="flex cursor-pointer items-center gap-3 px-4 py-3 text-sm first-of-type:rounded-t-lg last-of-type:rounded-b-lg hover:bg-slate-50 has-checked:bg-teal-50 has-checked:font-semibold">
                <input type="radio" name="lost_reason" value={reason} required checked={lostReason === reason} onChange={() => setLostReason(reason)} className="size-4 accent-teal-700" />
                {labels.lostReason[reason]}
              </label>)}
            </fieldset>
            {lostReason === "other_reasons" && <label className="grid gap-2 text-sm font-medium">
              Keterangan alasan (wajib)
              <Textarea value={lostReasonDetail} onChange={(event) => setLostReasonDetail(event.target.value)} required maxLength={lostReasonDetailMaxLength} disabled={Boolean(savingId)} />
            </label>}
          </>}
          {requiresPurchaseValue && <label className="grid gap-2 text-sm font-medium">
            Nominal pembayaran (IDR)
            <Input type="number" inputMode="numeric" min={1} step={1} required value={purchaseValue}
              onChange={(event) => setPurchaseValue(event.target.value)} disabled={Boolean(savingId)} />
          </label>}
          <AlertDialogFooter>
            <AlertDialogCancel type="button" disabled={Boolean(savingId)}>Batal</AlertDialogCancel>
            <Button type="submit" disabled={!canConfirm}>{savingId ? "Menyimpan…" : "Ya, ubah status"}</Button>
          </AlertDialogFooter>
        </form>
      </AlertDialogContent>
    </AlertDialog>
    <Toaster richColors position="top-right" />
  </>;
}

function Pagination({ currentPage, totalPages, pageSize, start, end, total, onPageChange, onPageSizeChange }: { currentPage: number; totalPages: number; pageSize: number; start: number; end: number; total: number; onPageChange: (page: number) => void; onPageSizeChange: (size: number) => void }) {
  return <div className="flex flex-col gap-3 border-t border-slate-200 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
    <p className="text-sm text-slate-500">Menampilkan <span className="font-semibold text-slate-700">{start}–{end}</span> dari <span className="font-semibold text-slate-700">{total}</span></p>
    <div className="flex flex-wrap items-center gap-2">
      <label className="flex items-center gap-2 text-sm text-slate-500">Per halaman<Select value={String(pageSize)} onValueChange={(value) => onPageSizeChange(Number(value))}><SelectTrigger aria-label="Jumlah conversation per halaman" className="h-9 w-[72px] bg-white"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="10">10</SelectItem><SelectItem value="20">20</SelectItem><SelectItem value="50">50</SelectItem></SelectContent></Select></label>
      <span className="min-w-[96px] text-center text-sm font-semibold text-slate-600">Halaman {currentPage} dari {totalPages}</span>
      <Button type="button" variant="outline" size="sm" aria-label="Halaman sebelumnya" disabled={currentPage === 1} onClick={() => onPageChange(currentPage - 1)}><ChevronLeft className="size-4" /><span className="hidden sm:inline">Sebelumnya</span></Button>
      <Button type="button" variant="outline" size="sm" aria-label="Halaman berikutnya" disabled={currentPage === totalPages} onClick={() => onPageChange(currentPage + 1)}><span className="hidden sm:inline">Berikutnya</span><ChevronRight className="size-4" /></Button>
    </div>
  </div>;
}

function FilterSelect({ label, value, setValue, options }: { label: string; value: string; setValue: (value: string) => void; options: Record<string, string> }) {
  const allLabel = `Semua ${label.toLowerCase()}`;
  return <Select value={value} onValueChange={setValue}>
    <SelectTrigger aria-label={label} className="h-9 w-full min-w-0 border-slate-200 shadow-none">
      <SelectValue>{options[value] ?? (label === "Status" ? allLabel : label)}</SelectValue>
    </SelectTrigger>
    <SelectContent position="popper" align="start" sideOffset={5} collisionPadding={12} className="border-slate-200">
      <SelectItem value="all">{allLabel}</SelectItem>
      {Object.entries(options).map(([key, text]) => <SelectItem key={key} value={key}>{text}</SelectItem>)}
    </SelectContent>
  </Select>;
}

function ConversationLink({ url }: { url: string | null }) {
  return url ? <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded text-xs font-semibold text-teal-700 hover:text-teal-900 hover:underline focus-visible:outline-2 focus-visible:outline-teal-600">
    Buka chat <ArrowUpRight aria-hidden="true" className="size-3.5" />
  </a> : <span className="text-xs text-slate-500">URL belum tersedia</span>;
}

function ConversationTable({ conversations, savingId, onStatus }: { conversations: Conversation[]; savingId: string | null; onStatus: (c: Conversation, s: ConversationStatus) => void }) {
  return <table className="w-full min-w-[1120px] table-fixed border-collapse text-left">
    <thead className="border-b border-slate-200 bg-slate-50 text-[11px] tracking-wide text-slate-600 uppercase">
      <tr className="[&>th]:px-3 [&>th]:py-2.5 [&>th]:font-semibold">
        <th scope="col" className="w-42.5">Calon user</th>
        <th scope="col" className="w-37">Aktivitas terakhir</th>
        <th scope="col">Ringkasan AI</th>
        <th scope="col" className="w-43">Stage & blocker</th>
        <th scope="col" className="w-22">Prioritas</th>
        <th scope="col">Tindakan berikutnya</th>
        <th scope="col" className="w-48">Status</th>
      </tr>
    </thead>
    <tbody className="divide-y divide-slate-100">
      {conversations.map((c) => <tr key={c.id} className="align-top transition-colors hover:bg-slate-50/70 [&>td]:px-3 [&>td]:py-3">
        <td>
          <p className="text-sm font-bold wrap-anywhere text-slate-900">{c.contact_name ?? "Tanpa nama"}</p>
          <p className="mt-1.5 flex items-start gap-1.5 text-xs font-medium wrap-anywhere text-slate-500"><Phone className="mt-0.5 size-3 shrink-0" />{c.contact_phone ?? "Nomor belum tersedia"}</p>
        </td>
        <td>
          <p className="text-xs text-slate-500">{dateLabel(c.last_message_at)}</p>
          <Badge className={`mt-1.5 ${senderClass[c.last_message_sender]}`}>Dari: {labels.sender[c.last_message_sender]}</Badge>
          <p className="mt-1.5"><ConversationLink url={c.conversation_url} /></p>
        </td>
        <td><p className="text-sm leading-5.5 wrap-anywhere text-slate-700">{c.summary}</p></td>
        <td>
          <Badge className="bg-teal-50 text-teal-700">{labels.stage[c.stage]}</Badge>
          <p className="mt-1.5 text-xs leading-4.5 text-slate-500">Hambatan: <span className="font-semibold text-slate-700">{labels.blocker[c.blocker]}</span></p>
        </td>
        <td><Badge className={priorityClass[c.priority]}>{labels.priority[c.priority]}</Badge></td>
        <td><p className="text-sm leading-5.5 font-medium wrap-anywhere text-slate-800">{c.next_action}</p></td>
        <td><StatusSelect conversation={c} onChange={(status) => onStatus(c, status)} disabled={savingId === c.id} /></td>
      </tr>)}
    </tbody>
  </table>;
}

function ConversationCard({ conversation: c, savingId, onStatus }: { conversation: Conversation; savingId: string | null; onStatus: (c: Conversation, s: ConversationStatus) => void }) {
  return <article className="grid gap-3 p-3 sm:p-4">
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="font-bold wrap-anywhere">{c.contact_name ?? "Tanpa nama"}</p>
        <p className="mt-1 flex items-start gap-1.5 text-xs font-medium wrap-anywhere text-slate-500"><Phone className="mt-0.5 size-3 shrink-0" />{c.contact_phone ?? "Nomor belum tersedia"}</p>
      </div>
      <Badge className={priorityClass[c.priority]}>{labels.priority[c.priority]}</Badge>
    </div>
    <p className="text-sm leading-5.5 wrap-anywhere text-slate-700">{c.summary}</p>
    <div className="flex flex-wrap gap-1.5">
      <Badge className="bg-teal-50 text-teal-700">{labels.stage[c.stage]}</Badge>
      <Badge className="bg-slate-100 text-slate-600">{labels.blocker[c.blocker]}</Badge>
    </div>
    <div className="rounded-xl bg-slate-50 p-3">
      <p className="text-xs font-semibold text-slate-500">Tindakan berikutnya</p>
      <p className="mt-1 text-sm leading-5.5 font-medium wrap-anywhere text-slate-800">{c.next_action}</p>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <p className="text-xs text-slate-500">{dateLabel(c.last_message_at)}</p>
        <Badge className={senderClass[c.last_message_sender]}>Dari: {labels.sender[c.last_message_sender]}</Badge>
      </div>
      <ConversationLink url={c.conversation_url} />
    </div>
    <div><StatusSelect conversation={c} onChange={(status) => onStatus(c, status)} disabled={savingId === c.id} /></div>
  </article>;
}
