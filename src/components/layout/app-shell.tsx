import Link from "next/link";
import { Sidebar } from "./sidebar";
import { MobileNav } from "./mobile-nav";
import type { Me } from "./nav";

export function AppShell({ me, children, overlay }: { me: Me; children: React.ReactNode; overlay?: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-[#f4f5f3]">
      <Sidebar me={me} />
      <header className="sticky top-0 z-40 flex h-[56px] items-center justify-between border-b border-[#e4e6e3] bg-white/95 px-5 backdrop-blur md:hidden">
        <Link href="/dashboard" className="font-[family-name:var(--font-serif-display)] text-[24px] leading-none text-[#121212]">Go2GST</Link>
        <Link href="/settings" aria-label="Settings" className="flex h-8 w-8 items-center justify-center rounded-full bg-[#121212] text-[12px] font-semibold text-white">
          {(me.name || "U")[0].toUpperCase()}
        </Link>
      </header>
      <main className="pb-[calc(96px+env(safe-area-inset-bottom))] md:ml-[248px] md:pb-10">
        <div className="mx-auto max-w-[1080px] px-5 py-6 md:px-10 md:py-10">{children}</div>
      </main>
      <MobileNav me={me} />
      {overlay}
    </div>
  );
}
