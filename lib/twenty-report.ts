import { unstable_cache } from "next/cache";
import { z } from "zod";

export const taskReports = [
  { key: "conversion", label: "Conversion", titleTag: "C -" },
  { key: "retention", label: "Retention", titleTag: "R -" },
  { key: "kelas-ngajiku", label: "Kelas Ngajiku", titleTag: "K -" },
] as const;

type TitleTag = (typeof taskReports)[number]["titleTag"];
type Period = { year: number; month?: number };
type ReportRow = { date: string; remaining: number; total: number };

export const reportTimeZone = "Asia/Jakarta";
const localDayFormat = new Intl.DateTimeFormat("sv-SE", { timeZone: reportTimeZone });

export function reportDay(date: Date) {
  return localDayFormat.format(date);
}

const pageSchema = z.object({
  data: z.object({
    tasks: z.array(z.object({
      id: z.string().min(1),
      dueAt: z.string().datetime({ offset: true }).nullable(),
      status: z.string().nullable(),
    })),
  }),
  pageInfo: z.object({ hasNextPage: z.boolean(), endCursor: z.string().nullish() }),
});

export const reportErrors = {
  config: "Konfigurasi API Twenty untuk laporan belum lengkap atau tidak valid.",
  access: "Twenty menolak akses. Periksa API key dan izin baca objek serta field laporan.",
  unavailable: "Data Twenty belum bisa dimuat. Coba lagi atau hubungi admin jika masalah berlanjut.",
};

export class TaskReportError extends Error {}

function getSettings() {
  const { TWENTY_API_URL = "https://leads.syarihub.id", TWENTY_API_KEY } = process.env;
  if (!TWENTY_API_KEY?.trim()) {
    throw new TaskReportError(reportErrors.config);
  }

  try {
    const base = new URL(TWENTY_API_URL);
    if (!["https:", "http:"].includes(base.protocol) || base.username || base.password || base.search || base.hash) {
      throw new Error();
    }
    return { base: base.href.replace(/\/+$/, ""), apiKey: TWENTY_API_KEY.trim() };
  } catch {
    throw new TaskReportError(reportErrors.config);
  }
}

function getRange({ year, month }: Period) {
  const monthIndex = month === undefined ? 0 : month - 1;
  const start = new Date(Date.UTC(year, monthIndex, 1, -7));
  const end = new Date(Date.UTC(year, month === undefined ? 12 : month, 1, -7));
  return { start, end, firstDay: reportDay(start), nextPeriod: reportDay(end) };
}

async function fetchReport(base: string, apiKey: string, titleTag: TitleTag, period: Period): Promise<ReportRow[]> {
  const { start, end, firstDay, nextPeriod } = getRange(period);
  const conditions = [
    `title[ilike]:'%${titleTag}%'`,
    `dueAt[gte]:'${start.toISOString()}'`,
    `dueAt[lt]:'${end.toISOString()}'`,
  ];

  const url = new URL(`${base}/rest/tasks`);
  url.searchParams.set("limit", "200");
  url.searchParams.set("depth", "0");
  url.searchParams.set("fields", "id,dueAt,status");
  url.searchParams.set("filter", `and(${conditions.join(",")})`);

  const rows = new Map<string, ReportRow>();
  const seenIds = new Set<string>();
  const seenCursors = new Set<string>();

  for (;;) {
    const response = await fetch(url.href, {
      headers: { Authorization: `Bearer ${apiKey}`, Accept: "application/json" },
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(12_000),
    });
    if (response.status === 401 || response.status === 403) throw new TaskReportError(reportErrors.access);
    if (!response.ok) throw new TaskReportError(reportErrors.unavailable);

    const page = pageSchema.parse(await response.json());
    for (const { id, dueAt, status } of page.data.tasks) {
      if (!dueAt || seenIds.has(id)) continue;
      seenIds.add(id);
      const day = reportDay(new Date(dueAt));
      if (day < firstDay || day >= nextPeriod) continue;

      const key = period.month === undefined ? day.slice(0, 7) : day;
      const row = rows.get(key) ?? { date: key, remaining: 0, total: 0 };
      row.total += 1;
      if (status !== "DONE") row.remaining += 1;
      rows.set(key, row);
    }

    const { hasNextPage, endCursor } = page.pageInfo;
    if (!hasNextPage) break;
    if (!endCursor || seenCursors.has(endCursor)) throw new TaskReportError(reportErrors.unavailable);
    seenCursors.add(endCursor);
    url.searchParams.set("starting_after", endCursor);
  }

  return [...rows.values()].sort((a, b) => b.date.localeCompare(a.date));
}

export async function getTaskReport(titleTag: TitleTag, period: Period) {
  const { base, apiKey } = getSettings();
  return unstable_cache(
    (dateRange: Period) => fetchReport(base, apiKey, titleTag, dateRange),
    ["twenty-task-report", base, titleTag],
    { revalidate: 300 },
  )(period);
}
