import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, ChartNoAxesColumn } from "lucide-react";
import { isAuthenticated } from "@/lib/auth";
import { getTaskReport, reportDay, reportErrors, TaskReportError, taskReports } from "@/lib/twenty-report";

export const metadata: Metadata = { title: "Laporan CRM | Syarihub" };
export const dynamic = "force-dynamic";

const monthLabel = new Intl.DateTimeFormat("id-ID", { month: "long", timeZone: "UTC" });
const dateLabel = new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeZone: "UTC" });
const numberLabel = new Intl.NumberFormat("id-ID");

function periodNumber(value: string | string[] | undefined, min: number, max: number, fallback: number) {
  if (typeof value !== "string" || !/^\d{1,4}$/.test(value)) return fallback;
  const number = Number(value);
  return number >= min && number <= max ? number : fallback;
}

export default async function ReportPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (!(await isAuthenticated())) redirect("/login");

  const params = await searchParams;
  const report = taskReports.find(({ key }) => key === params.jenis) ?? taskReports[0];
  const monthly = params.periode === "bulanan";
  const [thisYear, thisMonth] = reportDay(new Date()).split("-").map(Number);
  const year = periodNumber(params.tahun, 2000, 2099, thisYear);
  const month = periodNumber(params.bulan, 1, 12, thisMonth);
  const reportHref = (key: string, period: string) => `/report?${new URLSearchParams({
    jenis: key, periode: period, tahun: String(year), bulan: String(month),
  })}`;

  let rows: Awaited<ReturnType<typeof getTaskReport>> = [];
  let error: string | undefined;
  try {
    rows = await getTaskReport(report.titleTag, { year, month: monthly ? undefined : month });
  } catch (cause) {
    error = cause instanceof TaskReportError ? cause.message : reportErrors.unavailable;
  }

  return (
    <div className="min-h-screen bg-[#f4f7f7] text-slate-900">
      <header className="border-b border-slate-200 bg-[#0d4744] text-white">
        <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <span className="grid size-10 place-items-center rounded-xl bg-white/12"><ChartNoAxesColumn className="size-5" /></span>
            <div>
              <p className="text-base font-black leading-5">Syarihub</p>
              <p className="text-xs text-teal-100">Laporan CRM</p>
            </div>
          </div>
          <Link href="/" className="inline-flex h-9 items-center gap-2 rounded-lg border border-white/20 px-3 text-sm font-semibold hover:bg-white/10">
            <ArrowLeft className="size-4" /> Dashboard CS
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-[1600px] px-4 py-6 sm:px-6 lg:px-8">
        <h1 className="text-2xl font-bold tracking-tight">Laporan task CRM</h1>
        <p className="mt-1 text-sm text-slate-600">Rekap berdasarkan tanggal jatuh tempo (WIB). Sisa Task menghitung task yang belum berstatus Done.</p>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <nav aria-label="Jenis laporan" className="flex flex-wrap gap-1 rounded-xl border border-slate-200 bg-white p-1">
            {taskReports.map(({ key, label }) => (
              <Link
                key={key}
                href={reportHref(key, monthly ? "bulanan" : "harian")}
                prefetch={false}
                aria-current={key === report.key ? "page" : undefined}
                className="rounded-lg px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100 aria-[current=page]:bg-[#0d4744] aria-[current=page]:text-white"
              >
                {label}
              </Link>
            ))}
          </nav>
          <nav aria-label="Periode rekap" className="flex gap-1 rounded-xl border border-slate-200 bg-white p-1">
            {([ ["harian", "Harian"], ["bulanan", "Bulanan"] ] as const).map(([value, label]) => (
              <Link
                key={value}
                href={reportHref(report.key, value)}
                prefetch={false}
                aria-current={monthly === (value === "bulanan") ? "page" : undefined}
                className="rounded-lg px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100 aria-[current=page]:bg-[#0d4744] aria-[current=page]:text-white"
              >
                {label}
              </Link>
            ))}
          </nav>
        </div>

        <section className="mt-3 overflow-hidden rounded-xl border border-slate-200 bg-white" aria-labelledby="report-title">
          <div className="flex flex-wrap items-end justify-between gap-3 border-b border-slate-200 p-4">
            <h2 id="report-title" className="self-center text-lg font-bold">{report.label} Tasks</h2>
            <form key={`${report.key}-${monthly}-${year}-${month}`} action="/report" className="flex flex-wrap items-end gap-2">
              <input type="hidden" name="jenis" value={report.key} />
              <input type="hidden" name="periode" value={monthly ? "bulanan" : "harian"} />
              {monthly ? <input type="hidden" name="bulan" value={month} /> : (
                <label className="grid gap-1 text-xs font-semibold text-slate-600">
                  Bulan
                  <select name="bulan" defaultValue={month} className="h-9 rounded-md border border-slate-300 bg-white px-2 text-sm text-slate-900">
                    {Array.from({ length: 12 }, (_, index) => (
                      <option key={index} value={index + 1}>{monthLabel.format(Date.UTC(2000, index, 1))}</option>
                    ))}
                  </select>
                </label>
              )}
              <label className="grid gap-1 text-xs font-semibold text-slate-600">
                Tahun
                <input name="tahun" type="number" min={2000} max={2099} required defaultValue={year} className="h-9 w-24 rounded-md border border-slate-300 px-2 text-sm text-slate-900" />
              </label>
              <button className="h-9 rounded-md bg-[#0d4744] px-3 text-sm font-semibold text-white hover:bg-teal-800">Tampilkan</button>
            </form>
          </div>

          {error ? (
            <p role="alert" className="p-4 text-sm text-amber-900">{error}</p>
          ) : rows.length === 0 ? (
            <p className="p-4 text-sm text-slate-600">Tidak ada task pada periode ini.</p>
          ) : (
            <table className="w-full text-sm" aria-labelledby="report-title">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th scope="col" className="px-4 py-2.5 text-left font-semibold">{monthly ? "Bulan" : "Tanggal"}</th>
                  <th scope="col" className="px-4 py-2.5 text-right font-semibold">Sisa Task</th>
                  <th scope="col" className="px-4 py-2.5 text-right font-semibold">Total Task</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map(({ date, remaining, total }) => (
                  <tr key={date}>
                    <th scope="row" className="px-4 py-2.5 text-left font-medium">
                      {monthly ? monthLabel.format(new Date(`${date}-01T00:00:00Z`)) : dateLabel.format(new Date(`${date}T00:00:00Z`))}
                    </th>
                    <td className="px-4 py-2.5 text-right tabular-nums">{numberLabel.format(remaining)}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{numberLabel.format(total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </main>
    </div>
  );
}
