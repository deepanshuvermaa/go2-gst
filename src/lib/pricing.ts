// The catalog is mirrored by migration 0017 and checked against the database in CI.
export const plans = {
  free: { captures: 5, requests: 12 },
  trial: { captures: 20, requests: 44, days: 14 },
  pro: { captures: 100, requests: 220, monthlyPricePaise: 49_900 },
} as const;

export const proPrice = `₹${plans.pro.monthlyPricePaise / 100}`;

// An emergency operator limit can lower, but never expand, the included plan.
export function sharedCeiling() {
  const value = process.env.AI_SHARED_MONTHLY_LIMIT?.trim();
  if (!value) return plans.pro.requests;
  return /^\d{1,7}$/.test(value) ? Number(value) : 0;
}

export function includedRequests(plan: keyof typeof plans) {
  return Math.min(plans[plan].requests, sharedCeiling());
}
