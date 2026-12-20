// Headlines under A/B test. Each visitor is assigned one variant per experiment on
// the first visit and keeps it; a new account is credited to the variants that
// visitor was shown. Change an experiment id whenever its copy changes, so old
// results are not mixed with new ones.
type Variant = { id: string; lead: string; punch: string; sub: string };
type Experiment = { id: string; name: string; cookie: string; variants: readonly Variant[] };

export const EXPERIMENTS = {
  hero: {
    id: "hero-2026-12-launch",
    name: "Landing page headline",
    cookie: "go2gst_hv",
    variants: [
      { id: "onions", lead: "Got a stack of bills?", punch: "See which ones need a second look.", sub: "Compare your purchases with GSTR-2B and review potential input tax credit with your accountant." },
      { id: "leaks", lead: "A bill is missing from GSTR-2B.", punch: "Which supplier do you call?", sub: "Match the statement against your books, see the difference in rupees and draft a follow-up for the supplier." },
      { id: "popcorn", lead: "CGST, SGST or IGST?", punch: "Check the split before you file.", sub: "Review invoice amounts and tax details together. Send your draft to your accountant when the numbers look right." },
      { id: "sanity", lead: "Filing day is close.", punch: "Keep the last-minute questions in one place.", sub: "Compare purchases with GSTR-2B, follow up on differences and share return drafts with your accountant." },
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
