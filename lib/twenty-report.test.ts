import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getTaskReport, reportErrors } from "./twenty-report";

vi.mock("next/cache", () => ({ unstable_cache: (callback: unknown) => callback }));

function task(id: string, dueAt: string | null, status: string | null) {
  return { id, dueAt, status };
}

function page(tasks: ReturnType<typeof task>[], endCursor: string | null = null) {
  return Response.json({ data: { tasks }, pageInfo: { endCursor, hasNextPage: endCursor !== null } });
}

describe("rekap task Twenty", () => {
  beforeEach(() => {
    vi.stubEnv("TWENTY_API_URL", "https://twenty.example.com");
    vi.stubEnv("TWENTY_API_KEY", "fixture-key");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("mengambil semua halaman, menghitung status, dan memakai batas tanggal WIB", async () => {
    const completed = task("completed", "2026-11-30T17:00:00.000Z", "DONE");
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(page([completed, task("open", "2026-12-01T16:59:59.999Z", "TODO")], "next-page"))
      .mockResolvedValueOnce(page([
        completed,
        task("missing-status", "2026-12-01T18:00:00.000Z", null),
        task("missing-date", null, "TODO"),
        task("next-month", "2026-12-31T17:00:00.000Z", "TODO"),
      ]));
    vi.stubGlobal("fetch", fetchMock);

    expect(await getTaskReport("C -", { year: 2026, month: 12 })).toEqual([
      { date: "2026-12-02", total: 1, remaining: 1 },
      { date: "2026-12-01", total: 2, remaining: 1 },
    ]);
    const [firstUrl, options] = fetchMock.mock.calls[0] as [string, RequestInit];
    const first = new URL(firstUrl);
    expect(first.pathname).toBe("/rest/tasks");
    expect(options.headers).toMatchObject({ Authorization: "Bearer fixture-key" });
    expect(first.searchParams.get("filter")).toContain("title[ilike]:'%C -%'");
    expect(first.searchParams.get("filter")).toContain("dueAt[gte]:'2026-11-30T17:00:00.000Z'");
    expect(first.searchParams.get("filter")).toContain("dueAt[lt]:'2026-12-31T17:00:00.000Z'");
    expect(first.searchParams.has("starting_after")).toBe(false);
    const [second] = fetchMock.mock.calls[1] as [string];
    expect(new URL(second).searchParams.get("starting_after")).toBe("next-page");
  });

  it.each(["R -", "K -"] as const)("memakai kategori %s dan mengelompokkan task berdasarkan bulan WIB", async (titleTag) => {
    const fetchMock = vi.fn().mockResolvedValue(page([
      task("jan", "2025-12-31T17:00:00.000Z", "DONE"),
      task("dec", "2026-12-31T16:59:59.999Z", "TODO"),
    ]));
    vi.stubGlobal("fetch", fetchMock);

    expect(await getTaskReport(titleTag, { year: 2026 })).toEqual([
      { date: "2026-12", total: 1, remaining: 1 },
      { date: "2026-01", total: 1, remaining: 0 },
    ]);
    const [url] = fetchMock.mock.calls[0] as [string];
    expect(new URL(url).searchParams.get("filter")).toContain(`title[ilike]:'%${titleTag}%'`);
  });

  it("menampilkan penolakan akses sebagai kesalahan laporan", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 401 })));
    await expect(getTaskReport("C -", { year: 2026 })).rejects.toThrow(reportErrors.access);
  });

  it("menolak kursor berulang agar hasil parsial tidak tampil sebagai rekap lengkap", async () => {
    const fetchMock = vi.fn().mockImplementation(() => Promise.resolve(page([], "same-cursor")));
    vi.stubGlobal("fetch", fetchMock);
    await expect(getTaskReport("C -", { year: 2026 })).rejects.toThrow(reportErrors.unavailable);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
