// Planning assumptions, not customer data, revenue recognition or a provider quote.
import { plans } from "../src/lib/pricing.ts";

const defaults = {
  paid: 100, free: 300, trials: 50, utilization: 0.6,
  fx: 95, gst: 0.18, paymentFee: 0.03, refundReserve: 0.02,
  inputTokens: 3000, outputTokens: 700, inputUsdPerMillion: 0.8, outputUsdPerMillion: 4,
  smsUsd: 0.07, paidSms: 2, freeSms: 1, trialSms: 2,
  fileMiB: 1, retainedMonths: 24, storageUsdPerGiB: 0.025, transferUsdPerGiB: 0.18,
  railway: 2500, backupMonitoringDomain: 1000, paidSupport: 30, freeSupport: 2, trialSupport: 5,
};
const assumptions = { ...defaults };
for (const arg of process.argv.slice(2)) {
  const [key, raw, ...extra] = arg.split("=");
  const value = Number(raw);
  if (!Object.hasOwn(defaults, key) || extra.length || !raw?.trim() || !Number.isFinite(value) || value < 0 ||
      (["paid", "free", "trials"].includes(key) && !Number.isSafeInteger(value)) ||
      (key === "paid" && value === 0) ||
      (["gst", "paymentFee", "refundReserve", "utilization"].includes(key) && value > 1)) {
    throw new Error("Use non-negative name=value assumptions. Counts are integers, paid > 0 and rates are fractions.");
  }
  assumptions[key] = value;
}

function estimate(a) {
  const price = plans.pro.monthlyPricePaise / 100;
  const revenue = price / (1 + a.gst);
  const aiPerRequest = (a.inputTokens * a.inputUsdPerMillion + a.outputTokens * a.outputUsdPerMillion) * a.fx / 1e6;
  function serving(plan, sms, support) {
    const gib = plan.captures * a.utilization * a.fileMiB / 1024;
    return {
      ai: plan.requests * a.utilization * aiPerRequest,
      otp: sms * a.smsUsd * a.fx,
      documents: gib * (a.retainedMonths * a.storageUsdPerGiB + a.transferUsdPerGiB) * a.fx,
      support,
    };
  }
  const sum = parts => Object.values(parts).reduce((total, cost) => total + cost, 0);
  const free = sum(serving(plans.free, a.freeSms, a.freeSupport));
  const trial = sum(serving(plans.trial, a.trialSms, a.trialSupport));
  const costs = {
    ...serving(plans.pro, a.paidSms, a.paidSupport),
    payment: price * a.paymentFee * (1 + a.gst),
    refunds: price * a.refundReserve,
    infrastructure: (a.railway + a.backupMonitoringDomain) / a.paid,
    unpaidAccounts: (free * a.free + trial * a.trials) / a.paid,
  };
  const cost = sum(costs);
  return { free, trial, price, revenue, costs, cost, contribution: revenue - cost,
    marginPercent: 100 * (revenue - cost) / revenue, monthlyContribution: (revenue - cost) * a.paid };
}

console.log(JSON.stringify({
  assumptions,
  monthlyINR: estimate(assumptions),
  fullUsageINR: estimate({ ...assumptions, utilization: 1 }),
}, (_, value) => typeof value === "number" ? Math.round(value * 10000) / 10000 : value, 2));
