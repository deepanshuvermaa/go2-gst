"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon3D } from "@/components/ui/icon-3d";
import { FeedbackButton } from "@/components/feedback-button";
import { visibleGroups, type Me } from "./nav";

export function Sidebar({ me }: { me: Me }) {
  const pathname = usePathname();

  return (
    <aside className="fixed left-0 top-0 hidden h-screen w-[248px] flex-col border-r border-[#e4e6e3] bg-white md:flex">
      <div className="flex h-[64px] items-center px-5">
        <Link href="/dashboard" className="font-[family-name:var(--font-serif-display)] text-[26px] leading-none text-[#121212]">Go2GST</Link>
      </div>

      <nav className="flex-1 space-y-5 overflow-y-auto px-3 pb-4 pt-1" aria-label="Main">
        {visibleGroups(me).map((group) => (
          <div key={group.title}>
            <p className="px-3 pb-1.5 text-[12px] font-medium text-[#7c817b]">{group.title}</p>
            <div className="space-y-0.5">
              {group.items.map(({ href, label, icon, tone }) => {
                const active = pathname === href || pathname.startsWith(href + "/");
                return (
                  <Link
                    key={href}
                    href={href}
                    aria-current={active ? "page" : undefined}
                    className={`flex h-[38px] items-center gap-3 rounded-[10px] px-2 text-[14px] transition-colors focus-visible:outline-2 focus-visible:outline-[#3b5bdb] ${
                      active ? "bg-[#f1f2f0] font-medium text-[#121212]" : "text-[#5f635e] hover:bg-[#f6f7f5] hover:text-[#121212]"
                    }`}
                  >
                    <Icon3D name={icon} tone={tone} size={26} />
                    {label}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <FeedbackButton className="mx-3 mt-2 h-[38px]" />
      <Link href="/settings" className="m-3flex items-center gap-3 rounded-[12px] border border-[#e4e6e3] p-2.5 hover:bg-[#f6f7f5]">
        <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#121212] text-[13px] font-semibold text-white">
          {(me.name || "U")[0].toUpperCase()}
        </span>
        <span className="min-w-0">
          <span className="block truncate text-[13px] font-medium text-[#121212]">{me.name || "Your account"}</span>
          <span className="block text-[12px] text-[#7c817b]">{me.role === "ADMIN" ? "Admin" : `${me.plan} plan`}</span>
        </span>
      </Link>
    </aside>
  );
}
