// Landing hero headlines under A/B test. Each visitor is assigned one on the first
// visit and keeps it; sign-ups are credited to that first headline. Change an id
// only when the copy changes, so old results are not mixed with new ones.
export const HERO_EXPERIMENT = "hero-2026-12";

export const HERO_VARIANTS = [
  {
    id: "onions",
    lead: "She doesn't eat onions. Cool.",
    punch: "Go2GST won't let her eat your tax benefits either.",
    sub: "Every bill you forget to claim is input tax credit you hand back. Scan it, match it with GSTR-2B, and keep the rupee.",
  },
  {
    id: "leaks",
    lead: "Your profits aren't shrinking.",
    punch: "You're ignoring the GST leaks. Go2GST fixes them.",
    sub: "Missed credit, suppliers who never filed, late fees on a forgotten return. Go2GST finds each leak and puts a rupee figure on it.",
  },
  {
    id: "popcorn",
    lead: "Even if they invent a 4th tax slab for popcorn,",
    punch: "Go2GST calculates it before you blink.",
    sub: "Rates, HSN codes and CGST, SGST and IGST splits are worked out from the bill itself, so a rate change never becomes your weekend.",
  },
  {
    id: "sanity",
    lead: "She takes the tax.",
    punch: "You keep your sanity.",
    sub: "Bills in seconds, GSTR-2B matched automatically, and returns your CA can approve. No spreadsheets, no late fees.",
  },
] as const;

export type HeroVariantId = (typeof HERO_VARIANTS)[number]["id"];
export const HERO_EVENTS = ["view", "refresh", "cta"] as const;
export const HERO_COOKIE = "go2gst_hv";

export const isHeroVariant = (value: unknown): value is HeroVariantId =>
  HERO_VARIANTS.some((v) => v.id === value);
