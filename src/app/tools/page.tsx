import type { Metadata } from "next";
import Link from "next/link";
import { GstTools } from "./gst-tools";
import { SalaryTaxEstimator } from "./salary-tax-estimator";

export const metadata: Metadata = {
  title: "GST and income tax tools | Go2GST",
  description: "Check GSTIN format, find HSN and SAC codes, and compare salary tax regimes for AY 2026–27.",
};

export default function ToolsPage() {
  return (
    <main className="mx-auto max-w-5xl space-y-6 px-5 py-10">
      <nav aria-label="Site navigation" className="flex items-center justify-between gap-4 pb-3">
        <Link href="/" className="font-semibold">Go2GST</Link>
        <Link href="/login" className="text-sm underline">Sign in</Link>
      </nav>
      <h1 className="text-3xl font-semibold">GST and income tax tools</h1>
      <GstTools />
      <SalaryTaxEstimator />
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#eef2fb] p-5">
        <p className="text-sm">Scan a purchase bill and check it against your own records.</p>
        <Link href="/scan" className="rounded-md bg-[#3b5bdb] px-4 py-2 text-sm text-white">Scan a bill</Link>
      </div>
    </main>
  );
}
