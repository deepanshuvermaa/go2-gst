"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "@/components/ui/icon";

const navItems: { href: string; label: string; icon: IconName }[] = [
  { href: "/dashboard", label: "Dashboard", icon: "dashboard" },
  { href: "/scan", label: "Scan Bill", icon: "scan" },
  { href: "/import", label: "Import Data", icon: "import" },
  { href: "/chat", label: "Tax Assistant", icon: "chat" },
  { href: "/bills", label: "Bills", icon: "bills" },
  { href: "/vendors", label: "Vendors", icon: "vendors" },
  { href: "/bank-statements", label: "Bank Statement", icon: "bank" },
  { href: "/itr", label: "ITR Filing", icon: "itr" },
  { href: "/financials", label: "P&L / Balance Sheet", icon: "financials" },
  { href: "/reports", label: "GST Returns", icon: "reports" },
  { href: "/ca-report", label: "CA Report", icon: "ca-report" },
  { href: "/ca", label: "Accountant access", icon: "ca-report" },
  { href: "/billing", label: "Plan and usage", icon: "ca-report" },
  { href: "/reconciliation", label: "Reconciliation", icon: "reconciliation" },
  { href: "/segregation", label: "Segregation", icon: "segregation" },
  { href: "/audit", label: "Audit", icon: "audit" },
  { href: "/settings", label: "Settings", icon: "settings" },
];

export function Sidebar() {
  const pathname = usePathname();

  return (
    <aside className="hidden md:flex flex-col w-[220px] h-screen bg-[#fcfcfc] border-r border-[#e2e8f0] fixed left-0 top-0">
      <div className="h-[60px] flex items-center px-5">
        <Link href="/dashboard" className="font-[var(--font-heading)] text-[16px] font-semibold text-[#1a1a2e]">
          Go2GST
        </Link>
      </div>

      <nav className="flex-1 px-3 mt-2 space-y-0.5" aria-label="Main">
        {navItems.map(({ href, label, icon }) => {
          const active = pathname === href || pathname.startsWith(href + "/");
          return (
            <Link
              key={href}
              href={href}
              className={`
                flex items-center gap-2.5 h-[36px] px-3 rounded-[8px] text-[13px] font-medium transition-all duration-150
                ${active
                  ? "bg-[#eef2fb] text-[#3b5bdb]"
                  : "text-[#4a5568] hover:bg-[#eef2fb] hover:text-[#1a1a2e]"
                }
              `}
              aria-current={active ? "page" : undefined}
            >
              <Icon name={icon} size={17} />
              {label}
            </Link>
          );
        })}
      </nav>

      <div className="p-3 border-t border-[#e2e8f0]">
        <UserProfile />
      </div>
    </aside>
  );
}

function UserProfile() {
  const [name, setName] = useState("User");
  useEffect(() => {
    fetch("/api/auth/profile").then(r => r.ok ? r.json() : null).then(d => { if (d?.user?.name) setName(d.user.name); }).catch(() => {});
  }, []);
  return (
    <div className="flex items-center gap-2.5 px-3 py-2">
      <div className="w-7 h-7 rounded-[8px] bg-[#eef2fb] flex items-center justify-center">
        <span className="text-[11px] font-semibold text-[#3b5bdb]">{name[0]?.toUpperCase()}</span>
      </div>
      <div>
        <p className="text-[12px] font-medium text-[#1a1a2e]">{name}</p>
        <p className="text-[11px] text-[#94a3b8]">Free Plan</p>
      </div>
    </div>
  );
}
