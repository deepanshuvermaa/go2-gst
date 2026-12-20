// Headlines under A/B test. Each visitor is assigned one variant per experiment on
// the first visit and keeps it; a new account is credited to the variants that
// visitor was shown. Change an experiment id whenever its copy changes, so old
// results are not mixed with new ones.
type Variant = { id: string; lead: string; punch: string; sub: string };
type Experiment = { id: string; name: string; cookie: string; variants: readonly Variant[] };

export const EXPERIMENTS = {
  hero: {
    id: "hero-2026-12-offer",
    name: "Landing page headline",
    cookie: "go2gst_hv",
    variants: [
      { id: "plain", lead: "Scan bills. Check tax.", punch: "Keep what you can claim.", sub: "Go2GST scans purchase bills, checks a product before you pay, finds GST that can come back, matches GSTR-2B, and prepares drafts for your CA." },
      { id: "scan", lead: "Scan the bill or the label.", punch: "See the tax benefit first.", sub: "Photograph a purchase bill, receipt or product label. Say how you will pay. Go2GST says if GST or income tax can come back, and the safer way to pay." },
      { id: "leaks", lead: "Find the GST that leaks.", punch: "See which bills can pay back.", sub: "Go2GST flags blocked credit, missing GST numbers, and supplier bills missing from GSTR-2B, with the legal reason in plain words." },
      { id: "ca", lead: "Scan, match, and draft.", punch: "Share one set of books.", sub: "From the same bills, prepare GSTR-1, GSTR-3B and income-tax drafts. Your CA reviews a frozen copy. You file on the GST and income-tax portals." },
    ],
  },
  login: {
    id: "login-2026-12-launch",
    name: "Sign-in page headline",
    cookie: "go2gst_lv",
    variants: [
      { id: "drafts", lead: "Working on your return?", punch: "Pick up where you left off.", sub: "Review purchases, check tax amounts and prepare drafts for your CA." },
      { id: "optional", lead: "Check your purchases.", punch: "Spot differences before filing.", sub: "Match bills with your GSTR-2B statement and review potential credit." },
      { id: "receipts", lead: "Keep those receipts.", punch: "They help explain your numbers.", sub: "Not all GST is eligible for credit. Keep the bill handy when you review it with your accountant." },
      { id: "access", lead: "Working with a CA?", punch: "You choose when to share.", sub: "Accept an invitation to share purchases, then submit the monthly drafts you want reviewed." },
    ],
  },
} as const satisfies Record<string, Experiment>;

export type ExperimentKey = keyof typeof EXPERIMENTS;
export const EXPERIMENT_EVENTS = ["view", "refresh", "cta"] as const;

export function findExperiment(id: unknown): Experiment | undefined {
  return Object.values(EXPERIMENTS).find((e) => e.id === id);
}

export const isVariantOf = (experiment: Experiment, value: unknown) => experiment.variants.some((v) => v.id === value);
