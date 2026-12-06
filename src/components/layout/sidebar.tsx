"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "@/components/ui/icon";
import { FeedbackButton } from "@/components/feedback-button";
import { signOut, visibleGroups, type Me } from "./nav";

export function Sidebar({ me }: { me: Me }) {
  const pathname = usePathname();

  return (
    <aside className="fixed left-0 top-0 hidden h-screen w-[240px] flex-col border-r border-[#e4e6e3] bg-white md:flex">
      <div className="flex h-[60px] shrink-0 items-center px-5">
        <Link href="/dashboard" className="text-[19px] font-semibold tracking-[-0.03em] text-[#121212]">Go2GST</Link>
      </div>

      <nav className="flex-1 space-y-4 overflow-y-auto px-3 pb-3" aria-label="Main">
        {visibleGroups(me).map((group) => (
          <div key={group.title}>
            <p className="px-2.5 pb-1 text-[12px] text-[#8a8f88]">{group.title}</p>
            {group.items.map(({ href, label, icon }) => {
              const active = pathname === href || pathname.startsWith(href + "/");
              return (
                <Link
                  key={href}
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={`flex h-9 items-center gap-2.5 rounded-[8px] px-2.5 text-[14px] focus-visible:outline-2 focus-visible:outline-[#121212] ${
                    active ? "bg-[#eef0ed] font-medium text-[#121212]" : "text-[#4b4f4a] hover:bg-[#f5f6f4] hover:text-[#121212]"
                  }`}
                >
                  <Icon name={icon} size={17} className={active ? "text-[#121212]" : "text-[#8a8f88]"} />
                  {label}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="shrink-0 space-y-0.5 border-t border-[#e4e6e3] p-3">
        <FeedbackButton className="h-9 w-full" />
        <div className="flex items-center gap-2.5 rounded-[8px] px-2.5 py-2">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#121212] text-[13px] font-semibold text-white">
            {(me.name || "U")[0].toUpperCase()}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13px] font-medium text-[#121212]">{me.name || "Your account"}</span>
            <span className="block text-[12px] text-[#8a8f88]">{me.role === "ADMIN" ? "Admin" : `${me.plan} plan`}</span>
          </span>
          <button onClick={signOut} aria-label="Sign out" title="Sign out" className="rounded-[6px] p-1.5 text-[#8a8f88] hover:bg-[#f5f6f4] hover:text-[#121212]">
            <Icon name="logout" size={16} />
          </button>
        </div>
      </div>
    </aside>
  );
}
