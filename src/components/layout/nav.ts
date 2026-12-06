import type { IconName } from "@/components/ui/icon";
import type { Tone } from "@/components/ui/icon-3d";
import type { FeatureKey } from "@/lib/features";

export type NavItem = { href: string; label: string; icon: IconName; tone: Tone; feature?: FeatureKey };

// Grouped by the job a business owner is doing, in the order they usually do it.
export const NAV_GROUPS: { title: string; items: NavItem[] }[] = [
  { title: "Start", items: [
    { href: "/dashboard", label: "Home", icon: "dashboard", tone: "blue" },
    { href: "/scan", label: "Scan a bill", icon: "scan", tone: "green", feature: "scan" },
    { href: "/import", label: "Import data", icon: "import", tone: "teal", feature: "scan" },
  ] },
  { title: "Records", items: [
    { href: "/bills", label: "Bills", icon: "bills", tone: "amber", feature: "bills" },
    { href: "/vendors", label: "Suppliers", icon: "vendors", tone: "coral", feature: "vendors" },
    { href: "/bank-statements", label: "Bank statements", icon: "bank", tone: "slate", feature: "bank" },
  ] },
  { title: "File and save", items: [
    { href: "/reconciliation", label: "GSTR-2B matching", icon: "reconciliation", tone: "violet", feature: "reconciliation" },
    { href: "/reports", label: "GST returns", icon: "reports", tone: "blue", feature: "returns" },
    { href: "/itr", label: "Income tax return", icon: "itr", tone: "pink", feature: "itr" },
    { href: "/financials", label: "P&L and balance sheet", icon: "financials", tone: "green", feature: "financials" },
  ] },
  { title: "Work with your CA", items: [
    { href: "/ca", label: "Accountant access", icon: "handshake", tone: "teal", feature: "accountant" },
    { href: "/ca-report", label: "CA report", icon: "ca-report", tone: "amber", feature: "financials" },
    { href: "/audit", label: "Audit checks", icon: "audit", tone: "coral", feature: "audit" },
    { href: "/segregation", label: "Expense groups", icon: "segregation", tone: "violet", feature: "audit" },
  ] },
  { title: "Account", items: [
    { href: "/how-it-works", label: "Guide", icon: "guide", tone: "blue" },
    { href: "/billing", label: "Plan and usage", icon: "wallet", tone: "green" },
    { href: "/settings", label: "Settings", icon: "settings", tone: "slate" },
  ] },
];

export const ADMIN_ITEM: NavItem = { href: "/admin", label: "Admin console", icon: "users", tone: "coral" };

export type Me = { name: string | null; role: string; plan: string; disabledFeatures: string[] };

export function visibleGroups(me: Me | null) {
  const groups = NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => !item.feature || !me?.disabledFeatures.includes(item.feature)),
  })).filter((group) => group.items.length);
  if (me?.role === "ADMIN") groups.push({ title: "Admin", items: [ADMIN_ITEM] });
  return groups;
}
