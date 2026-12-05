"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Icon, type IconName } from "@/components/ui/icon";

const mainTabs: { href: string; label: string; icon: IconName }[] = [
  { href: "/dashboard", label: "Home", icon: "dashboard" },
  { href: "/scan", label: "Scan", icon: "scan" },
  { href: "/chat", label: "Ask AI", icon: "chat" },
  { href: "/bills", label: "Bills", icon: "bills" },
];

const moreItems: { href: string; label: string; icon: IconName }[] = [
  { href: "/import", label: "Import Data", icon: "import" },
  { href: "/vendors", label: "Vendors", icon: "vendors" },
  { href: "/bank-statements", label: "Bank Statement", icon: "bank" },
  { href: "/itr", label: "ITR Filing", icon: "itr" },
  { href: "/financials", label: "P&L / Balance Sheet", icon: "financials" },
  { href: "/reports", label: "GST Returns", icon: "reports" },
  { href: "/ca-report", label: "CA Report", icon: "ca-report" },
  { href: "/ca", label: "Accountant access", icon: "ca-report" },
  { href: "/reconciliation", label: "Reconciliation", icon: "reconciliation" },
  { href: "/segregation", label: "Segregation", icon: "segregation" },
  { href: "/audit", label: "Audit", icon: "audit" },
  { href: "/settings", label: "Settings", icon: "settings" },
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
            {moreItems.map(({ href, label, icon }) => (
              <Link key={href} href={href} onClick={() => setShowMore(false)} className={`flex items-center gap-2.5 px-3 py-2.5 rounded-[8px] text-[13px] font-medium ${pathname === href ? "bg-[#eef2fb] text-[#3b5bdb]" : "text-[#4a5568]"}`}>
                <Icon name={icon} size={16} />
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
                <Icon name={icon} size={20} />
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
