"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Icon } from "@/components/ui/icon";
import { Icon3D } from "@/components/ui/icon-3d";
import { FeedbackButton } from "@/components/feedback-button";
import { visibleGroups, type Me } from "./nav";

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
                <div className="grid grid-cols-3 gap-2">
                  {group.items.map(({ href, label, icon, tone }) => (
                    <Link key={href} href={href} onClick={() => setOpen(false)} className="flex flex-col items-center gap-1.5 rounded-[12px] p-2 text-center text-[12px] text-[#121212] hover:bg-[#f6f7f5]">
                      <Icon3D name={icon} tone={tone} size={38} />
                      {label}
                    </Link>
                  ))}
                </div>
              </div>
            ))}
            <FeedbackButton className="h-11 w-full" />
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
