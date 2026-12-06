"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Icon } from "@/components/ui/icon";
import { FeedbackButton } from "@/components/feedback-button";
import { signOut, visibleGroups, type Me } from "./nav";

const TABS = [
  { href: "/dashboard", label: "Home", icon: "dashboard" },
  { href: "/scan", label: "Scan", icon: "scan", feature: "scan" },
  { href: "/bills", label: "Bills", icon: "bills", feature: "bills" },
  { href: "/reports", label: "Returns", icon: "reports", feature: "returns" },
] as const;

export function MobileNav({ me }: { me: Me }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const tabs = TABS.filter((tab) => !("feature" in tab) || !me.disabledFeatures.includes(tab.feature));

  return (
    <>
      {open && (
        <div className="fixed inset-0 z-[60] md:hidden" onClick={() => setOpen(false)}>
          <div className="absolute inset-0 bg-black/30" />
          <div
            role="dialog"
            aria-label="All sections"
            className="absolute inset-x-0 bottom-[calc(68px+env(safe-area-inset-bottom))] max-h-[70vh] space-y-4 overflow-y-auto rounded-t-[20px] bg-white p-4"
            onClick={(e) => e.stopPropagation()}
          >
            {visibleGroups(me).map((group) => (
              <div key={group.title}>
                <p className="px-1 pb-2 text-[12px] font-medium text-[#7c817b]">{group.title}</p>
                <div className="grid grid-cols-2 gap-1">
                  {group.items.map(({ href, label, icon }) => (
                    <Link key={href} href={href} onClick={() => setOpen(false)} className="flex min-h-[44px] items-center gap-2.5 rounded-[10px] px-2.5 text-[14px] text-[#121212] hover:bg-[#f6f7f5]">
                      <Icon name={icon} size={18} className="text-[#8a8f88]" />
                      {label}
                    </Link>
                  ))}
                </div>
              </div>
            ))}
            <div className="grid grid-cols-2 gap-1 border-t border-[#e4e6e3] pt-3">
              <FeedbackButton className="h-11 w-full" />
              <button onClick={signOut} className="flex h-11 items-center gap-2.5 rounded-[10px] px-2.5 text-[14px] text-[#4b4f4a] hover:bg-[#f6f7f5]">
                <Icon name="logout" size={18} className="text-[#8a8f88]" /> Sign out
              </button>
            </div>
          </div>
        </div>
      )}

      <nav className="fixed inset-x-0 bottom-0 z-50 border-t pb-[env(safe-area-inset-bottom)] border-[#e4e6e3] bg-white/95 backdrop-blur md:hidden" aria-label="Mobile">
        <div className="flex h-[68px] items-center justify-around px-2">
          {tabs.map(({ href, label, icon }) => (
            <Link key={href} href={href} className={`flex min-h-[44px] min-w-[52px] flex-col items-center justify-center gap-0.5 ${pathname === href ? "text-[#3b5bdb]" : "text-[#7c817b]"}`}>
              <Icon name={icon} size={20} />
              <span className="text-[11px] font-medium">{label}</span>
            </Link>
          ))}
          <button onClick={() => setOpen(!open)} aria-expanded={open} className={`flex min-h-[44px] min-w-[52px] flex-col items-center justify-center gap-0.5 ${open ? "text-[#3b5bdb]" : "text-[#7c817b]"}`}>
            <svg className="h-5 w-5" viewBox="0 0 18 18" fill="currentColor" aria-hidden><circle cx="3" cy="9" r="1.6" /><circle cx="9" cy="9" r="1.6" /><circle cx="15" cy="9" r="1.6" /></svg>
            <span className="text-[11px] font-medium">More</span>
          </button>
        </div>
      </nav>
    </>
  );
}
