// Features an admin can switch off for one account. Each one hides its pages and
// blocks its API routes for that account.
export const FEATURES = {
  scan: { label: "Scan and import bills", pages: ["/scan", "/import"], api: ["extract", "documents", "import"] },
  bills: { label: "Bills and invoices", pages: ["/bills", "/invoices", "/leak-finder"], api: ["transactions", "export", "invoices", "leak-finder"] },
  vendors: { label: "Suppliers", pages: ["/vendors"], api: ["vendors"] },
  bank: { label: "Bank statements", pages: ["/bank-statements"], api: ["bank-statement"] },
  reconciliation: { label: "GSTR-2B matching", pages: ["/reconciliation"], api: ["reconciliation"] },
  returns: { label: "GST returns", pages: ["/reports"], api: ["gstr1", "gstr3b", "return-reviews", "tally"] },
  itr: { label: "Income tax return", pages: ["/itr"], api: ["itr"] },
  financials: { label: "P&L and CA report", pages: ["/financials", "/ca-report"], api: ["financials", "reports", "ca-report"] },
  assistant: { label: "Tax assistant", pages: ["/chat"], api: ["chat"] },
  accountant: { label: "Accountant access", pages: ["/ca"], api: ["ca"] },
  audit: { label: "Audit and segregation", pages: ["/audit", "/segregation"], api: ["audit", "segregation"] },
} as const;

export type FeatureKey = keyof typeof FEATURES;
export const FEATURE_KEYS = Object.keys(FEATURES) as FeatureKey[];

export function isFeatureKey(value: unknown): value is FeatureKey {
  return typeof value === "string" && value in FEATURES;
}

// Maps a request path to the feature that owns it, for API routes and pages.
export function featureForPath(pathname: string): FeatureKey | null {
  const api = pathname.match(/^\/api\/([^/]+)/)?.[1];
  for (const key of FEATURE_KEYS) {
    const feature = FEATURES[key];
    if (api ? (feature.api as readonly string[]).includes(api)
      : feature.pages.some((page) => pathname === page || pathname.startsWith(`${page}/`))) return key;
  }
  return null;
}

// Superadmins are named by verified phone number in SUPERADMIN_PHONES (E.164,
// comma-separated). Email is never trusted for this because users set it themselves.
export function isSuperAdminPhone(phone: string | null | undefined) {
  if (!phone) return false;
  return (process.env.SUPERADMIN_PHONES ?? "").split(",").map((p) => p.trim()).filter(Boolean).includes(phone);
}
