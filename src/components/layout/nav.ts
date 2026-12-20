import type { IconName } from "@/components/ui/icon";
import type { FeatureKey } from "@/lib/features";

type NavItem = { href: string; label: string; icon: IconName; feature?: FeatureKey };

// Named for what a business owner wants to do, not for the form names the tax
// department uses. Grouped in the order they usually do it.
const NAV_GROUPS: { title: string; items: NavItem[] }[] = [
  { title: "Start", items: [
    { href: "/dashboard", label: "Home", icon: "dashboard" },
    { href: "/scan", label: "Scan a bill", icon: "scan", feature: "scan" },
    { href: "/leak-finder", label: "Find money leaking", icon: "savings", feature: "bills" },
    { href: "/before-you-buy", label: "Before you buy", icon: "calculator" },
    { href: "/import", label: "Bring in old records", icon: "import", feature: "scan" },
  ] },
  { title: "Your records", items: [
    { href: "/bills", label: "Bills and sales", icon: "bills", feature: "bills" },
    { href: "/invoices/create", label: "Make a sales bill", icon: "bills", feature: "bills" },
    { href: "/vendors", label: "Suppliers", icon: "vendors", feature: "vendors" },
    { href: "/bank-statements", label: "Bank statements", icon: "bank", feature: "bank" },
  ] },
  { title: "Taxes to file", items: [
    { href: "/reconciliation", label: "Find missing credit", icon: "reconciliation", feature: "reconciliation" },
    { href: "/reports", label: "Monthly GST return", icon: "reports", feature: "returns" },
    { href: "/itr", label: "Income tax return", icon: "itr", feature: "itr" },
    { href: "/financials", label: "Profit and loss", icon: "financials", feature: "financials" },
  ] },
  { title: "Your accountant", items: [
    { href: "/ca", label: "Work with an accountant", icon: "handshake", feature: "accountant" },
    { href: "/ca-report", label: "Monthly summary", icon: "ca-report", feature: "financials" },
    { href: "/audit", label: "Check my books", icon: "audit", feature: "audit" },
    { href: "/notices", label: "Read a tax notice", icon: "guide" },
    { href: "/segregation", label: "Where you buy from", icon: "segregation", feature: "audit" },
  ] },
  { title: "Account", items: [
    { href: "/tools", label: "Free calculators", icon: "calculator" },
    { href: "/how-it-works", label: "How Go2GST works", icon: "guide" },
    { href: "/billing", label: "Your plan", icon: "wallet" },
    { href: "/account", label: "Your account", icon: "users" },
    { href: "/settings", label: "Settings", icon: "settings" },
    { href: "/support", label: "Support", icon: "message" },
  ] },
];

const ADMIN_ITEM: NavItem = { href: "/admin", label: "Admin console", icon: "users" };

export type Me = { name: string | null; role: string; plan: string; disabledFeatures: string[] };

export function visibleGroups(me: Me | null) {
  const groups = NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => !item.feature || !me?.disabledFeatures.includes(item.feature)),
  })).filter((group) => group.items.length);
  if (me?.role === "ADMIN") groups.push({ title: "Admin", items: [ADMIN_ITEM] });
  return groups;
}

// Ends the session on the server, then leaves the app.
export async function signOut() {
  await fetch("/api/auth/logout", { method: "POST" }).catch(() => undefined);
  window.location.href = "/";
}
