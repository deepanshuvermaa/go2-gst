import assert from "node:assert/strict";
import { test } from "node:test";
import { plans, proPrice, includedRequests, sharedCeiling } from "../src/lib/pricing.ts";
import { newCheckoutConfig } from "../src/lib/sales.ts";
import { getCheckoutConfig } from "../src/lib/razorpay.ts";

test("launch limits cover two requests per scan and keep room for retries", () => {
  delete process.env.AI_SHARED_MONTHLY_LIMIT;
  assert.equal(proPrice, "₹499");
  for (const [name, plan] of Object.entries(plans)) {
    assert.equal(includedRequests(name), plan.requests);
    assert.ok(plan.requests > plan.captures * 2);
  }
  assert.equal(sharedCeiling(), 220);
});

test("an operator cap stops new sales without breaking payment management", () => {
  Object.assign(process.env, {
    RAZORPAY_ENABLE_CHECKOUT: "true", RAZORPAY_KEY_ID: "rzp_test_example",
    RAZORPAY_KEY_SECRET: "synthetic", RAZORPAY_PRO_MONTHLY_PLAN_ID: "plan_Example",
    RAZORPAY_WEBHOOK_SECRET: "synthetic", RAZORPAY_LOCAL_API_PORT: "9000",
    AI_SHARED_MONTHLY_LIMIT: "50",
  });
  assert.equal(includedRequests("pro"), 50);
  assert.equal(includedRequests("free"), 12);
  assert.equal(newCheckoutConfig(), null);
  assert.ok(getCheckoutConfig());
  process.env.AI_SHARED_MONTHLY_LIMIT = "invalid";
  assert.equal(includedRequests("pro"), 0);
  process.env.AI_SHARED_MONTHLY_LIMIT = "500";
  assert.equal(includedRequests("pro"), 220);
  assert.ok(newCheckoutConfig());
  delete process.env.RAZORPAY_LOCAL_API_PORT;
  process.env.RAZORPAY_KEY_ID = "rzp_live_synthetic";
  process.env.AI_PROCESSING_ENABLED = "false";
  assert.equal(newCheckoutConfig(), null);
});
