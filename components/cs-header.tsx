import Link from "next/link";
import { LogOut, MessageCircleMore } from "lucide-react";

const menu = [
  { href: "/", label: "Dashboard" },
  { href: "/report", label: "Laporan" },
] as const;

export function CsHeader({ activePage }: { activePage: (typeof menu)[number]["href"] }) {
  return (
    <header className="border-b border-slate-200 bg-[#0d4744] text-white">
      <div className="mx-auto flex max-w-[1600px] flex-wrap items-center gap-x-5 gap-y-3 px-4 py-3 sm:px-6 sm:py-4 lg:px-8">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-xl bg-white/12">
            <MessageCircleMore aria-hidden="true" className="size-5" />
          </span>
          <p className="text-base font-black leading-5">CS Syarihub</p>
        </div>
        <nav aria-label="Menu utama" className="order-last flex w-full items-center gap-1 sm:order-none sm:w-auto">
          {menu.map(({ href, label }) => (
            <Link
              key={href}
              href={href}
              prefetch={false}
              aria-current={activePage === href ? "page" : undefined}
              className="inline-flex h-9 items-center rounded-lg px-3 text-sm font-semibold text-teal-50 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white aria-[current=page]:bg-white/18 aria-[current=page]:text-white"
            >
              {label}
            </Link>
          ))}
        </nav>
        <form action="/api/auth/logout" method="post" className="ml-auto">
          <button aria-label="Keluar" className="inline-flex h-9 items-center gap-2 rounded-lg border border-white/20 px-3 text-sm font-semibold text-white/90 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white">
            <LogOut aria-hidden="true" className="size-4" />
            <span className="hidden sm:inline">Keluar</span>
          </button>
        </form>
      </div>
    </header>
  );
}
