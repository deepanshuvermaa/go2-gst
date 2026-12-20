import { aiCatalog } from "./ai-catalog";
import { isAIProcessingEnabled, sharedProviders } from "./ai-provider";
import { keyStorageReady } from "./ai-keys";
import { getLegalOperator } from "./legal";
import { plans, sharedCeiling } from "./pricing";
import { getCheckoutConfig } from "./razorpay";

export function sharedScansConfigured() {
  return !!process.env.FIREBASE_STORAGE_BUCKET?.trim() && isAIProcessingEnabled()
    && sharedProviders().some(provider => aiCatalog[provider].vision) && sharedCeiling() > 0;
}

// New sales must stop if the advertised service is unavailable. Existing
// renewals, signed webhook processing and cancellations use the provider config directly.
export function newCheckoutConfig() {
  const config = getCheckoutConfig();
  if (!config || sharedCeiling() < plans.pro.requests) return null;
  if (process.env.RAZORPAY_KEY_ID?.startsWith("rzp_live_") &&
    (!getLegalOperator() || !sharedScansConfigured() || !keyStorageReady())) return null;
  return config;
}
