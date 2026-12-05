"use client";

import { useState } from "react";
import { Button, Input } from "@/components/ui";
import { buildITRInput, computeITR } from "@/lib/itr";

const currency = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });

export function SalaryTaxEstimator() {
  const [salary, setSalary] = useState("");
  const [estimate, setEstimate] = useState<ReturnType<typeof computeITR>>();
  const [error, setError] = useState("");

  return (
    <section className="space-y-4 rounded-xl border border-slate-200 p-5" aria-labelledby="salary-estimate-heading">
      <div className="space-y-1">
        <h2 id="salary-estimate-heading" className="text-xl font-semibold">Old vs new salary tax estimate</h2>
        <p className="text-sm text-slate-600">AY 2026–27 · Salary income for residents under 60. Applies the standard deduction.</p>
      </div>
      <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => {
        event.preventDefault();
        const amount = Number(salary);
        if (!salary.trim() || !Number.isSafeInteger(amount) || amount < 0) {
          setError("Enter your annual salary in whole rupees.");
          return;
        }
        setEstimate(computeITR(buildITRInput({
          assessmentYear: "2026-27", ageBracket: "BELOW_60", residentialStatus: "RESIDENT",
          income: { salary: amount }, computeInterest: false,
        })));
      }}>
        <Input label="Annual salary before standard deduction (₹)" type="number" required min={0} step={1} value={salary} error={error} onChange={(event) => {
          setSalary(event.target.value);
          setEstimate(undefined);
          setError("");
        }} />
        <Button type="submit">Compare regimes</Button>
      </form>
      {estimate && (
        <div aria-live="polite" className="grid gap-3 sm:grid-cols-2">
          {([["Old regime", estimate.oldRegime], ["New regime", estimate.newRegime]] as const).map(([label, result]) => (
            <dl key={label} className="rounded-lg bg-slate-50 p-4">
              <dt className="text-sm font-medium">{label} estimated tax</dt>
              <dd className="text-2xl font-semibold tabular-nums">{currency.format(result.totalTaxLiability)}</dd>
              <dt className="mt-2 text-sm text-slate-600">Taxable income</dt>
              <dd className="tabular-nums">{currency.format(result.taxableSlabIncome)}</dd>
            </dl>
          ))}
        </div>
      )}
    </section>
  );
}
