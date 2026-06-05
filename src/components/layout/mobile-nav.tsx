"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

const mainTabs = [
  { href: "/dashboard", label: "Home", icon: "M3 9.5L9 4l6 5.5V16a1 1 0 01-1 1H4a1 1 0 01-1-1V9.5z" },
  { href: "/scan", label: "Scan", icon: "M1 5V3a2 2 0 012-2h2M13 1h2a2 2 0 012 2v2M17 13v2a2 2 0 01-2 2h-2M5 17H3a2 2 0 01-2-2v-2" },
  { href: "/chat", label: "Ask AI", icon: "M2 4h14a1 1 0 011 1v7a1 1 0 01-1 1H5l-3 3V5a1 1 0 011-1z" },
  { href: "/bills", label: "Bills", icon: "M3 1h12a1 1 0 011 1v14l-2.5-1.5L11 16l-2-1.5L7 16l-2.5-1.5L2 16V2a1 1 0 011-1z" },
];

const moreItems = [
  { href: "/import", label: "Import Data" },
  { href: "/vendors", label: "Vendors" },
  { href: "/financials", label: "P&L / Balance Sheet" },
  { href: "/reports", label: "GST Returns" },
  { href: "/ca-report", label: "CA Report" },
  { href: "/reconciliation", label: "Reconciliation" },
  { href: "/segregation", label: "Segregation" },
  { href: "/audit", label: "Audit" },
  { href: "/settings", label: "Settings" },
];

export function MobileNav() {
  const pathname = usePathname();
  const [showMore, setShowMore] = useState(false);

  return (
    <>
      {showMore && (
        <div className="md:hidden fixed inset-0 z-[60]" onClick={() => setShowMore(false)}>
          <div className="absolute inset-0 bg-black/30" />
          <div className="absolute bottom-[68px] left-0 right-0 bg-[#fcfcfc] border-t border-[#e2e8f0] rounded-t-[16px] p-4 space-y-1" onClick={e => e.stopPropagation()}>
            {moreItems.map(({ href, label }) => (
              <Link key={href} href={href} onClick={() => setShowMore(false)} className={`block px-3 py-2.5 rounded-[8px] text-[13px] font-medium ${pathname === href ? "bg-[#eef2fb] text-[#3b5bdb]" : "text-[#4a5568]"}`}>
                {label}
              </Link>
            ))}
          </div>
        </div>
      )}

      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-50 h-[68px] bg-[rgba(252,252,252,0.92)] backdrop-blur-[16px] border-t border-[#e2e8f0]" aria-label="Mobile">
        <div className="flex items-center justify-around h-full px-2">
          {mainTabs.map(({ href, label, icon }) => {
            const active = pathname === href;
            return (
              <Link key={href} href={href} className={`flex flex-col items-center gap-0.5 min-w-[44px] min-h-[44px] justify-center ${active ? "text-[#3b5bdb]" : "text-[#94a3b8]"}`}>
                <svg className="w-[20px] h-[20px]" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d={icon} /></svg>
                <span className="text-[10px] font-medium">{label}</span>
              </Link>
            );
          })}
          <button onClick={() => setShowMore(!showMore)} className={`flex flex-col items-center gap-0.5 min-w-[44px] min-h-[44px] justify-center ${showMore ? "text-[#3b5bdb]" : "text-[#94a3b8]"}`}>
            <svg className="w-[20px] h-[20px]" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><circle cx="9" cy="3" r="1.5"/><circle cx="9" cy="9" r="1.5"/><circle cx="9" cy="15" r="1.5"/></svg>
            <span className="text-[10px] font-medium">More</span>
          </button>
        </div>
      </nav>
    </>
  );
}
