// Headlines under A/B test. Each visitor is assigned one variant per experiment on
// the first visit and keeps it; a new account is credited to the variants that
// visitor was shown. Change an experiment id whenever its copy changes, so old
// results are not mixed with new ones.
export type Variant = { id: string; lead: string; punch: string; sub: string };
export type Experiment = { id: string; name: string; cookie: string; variants: readonly Variant[] };

export const EXPERIMENTS = {
  hero: {
    id: "hero-2026-12",
    name: "Landing page headline",
    cookie: "go2gst_hv",
    variants: [
      { id: "onions", lead: "She doesn't eat onions. Cool.", punch: "Go2GST won't let her eat your tax benefits either.", sub: "Every bill you forget to claim is GST you hand back. Click a photo of the bill and Go2GST tells you how much money comes back to you." },
      { id: "leaks", lead: "Your profits aren't shrinking.", punch: "You're ignoring the GST leaks. Go2GST fixes them.", sub: "Credit you never claimed, suppliers who never filed, late fees on a forgotten return. Go2GST finds each leak and shows it in rupees." },
      { id: "popcorn", lead: "Even if they invent a 4th tax slab for popcorn,", punch: "Go2GST calculates it before you blink.", sub: "Tax rates and the CGST, SGST and IGST split are worked out from the bill itself, so a rate change never ruins your weekend." },
      { id: "sanity", lead: "She takes the tax.", punch: "You keep your sanity.", sub: "Bills in seconds, missing credit found automatically, and returns your accountant can approve. No spreadsheets, no late fees." },
    ],
  },
  login: {
    id: "login-2026-12",
    name: "Sign-in page headline",
    cookie: "go2gst_lv",
    variants: [
      { id: "daddy", lead: "Save your tax, daddy ji.", punch: "The CA fee can stay in your pocket.", sub: "Photograph a bill. Go2GST works out the GST you can get back and prepares the return for you." },
      { id: "optional", lead: "Paying tax is compulsory.", punch: "Overpaying it is optional.", sub: "Most small businesses miss credit on bills they already paid for. Go2GST finds it for you." },
      { id: "mummy", lead: "Mummy was right about keeping receipts.", punch: "Now they pay you back.", sub: "Every purchase bill with GST on it is money you can claim. Go2GST reads the bill and keeps count." },
      { id: "chai", lead: "No finance degree? No problem.", punch: "If you can click a photo, you can do your GST.", sub: "Plain language, no jargon, and your accountant only steps in when you want them to." },
    ],
  },
} as const satisfies Record<string, Experiment>;

export type ExperimentKey = keyof typeof EXPERIMENTS;
export const EXPERIMENT_EVENTS = ["view", "refresh", "cta"] as const;

export function findExperiment(id: unknown): Experiment | undefined {
  return Object.values(EXPERIMENTS).find((e) => e.id === id);
}

export const isVariantOf = (experiment: Experiment, value: unknown) => experiment.variants.some((v) => v.id === value);
