import type { Metadata } from "next";
import Link from "next/link";
import { Icon, type IconName } from "@/components/ui/icon";
import { ToolsChrome } from "./chrome";
import { TOOLS } from "./registry";

export const metadata: Metadata = {
  title: "Free income tax, salary and GST calculators | Go2GST",
  description: "Free calculators for India in plain language: income tax old vs new regime, take-home salary from CTC, GST, HRA, gratuity and GST late fee.",
  alternates: { canonical: "/tools" },
};

const ICONS: Record<string, IconName> = {
  "income-tax-calculator": "itr", "salary-calculator": "wallet", "gst-calculator": "rupee", "hra-calculator": "dashboard",
  "gratuity-calculator": "savings", "gst-late-fee-calculator": "reports", "gst-number-check": "search",
};

export default function ToolsPage() {
  return (
    <ToolsChrome>
      <h1 className="text-[32px] font-semibold leading-tight tracking-[-0.03em] md:text-[44px]">Money questions, answered in seconds</h1>
      <p className="mt-3 max-w-[560px] text-[17px] text-[#4b4f4a]">Free calculators for tax, salary and GST. No sign-up, no jargon. Pick the question you have.</p>
      <ul className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {TOOLS.map((tool) => (
          <li key={tool.slug}>
            <Link href={`/tools/${tool.slug}`} className="flex h-full flex-col rounded-[16px] border border-[#e4e6e3] bg-white p-5 hover:border-[#121212]">
              <span className="flex h-10 w-10 items-center justify-center rounded-[10px] bg-[#f6f7f5]"><Icon name={ICONS[tool.slug]} size={20} /></span>
              <span className="mt-4 text-[17px] font-semibold leading-snug tracking-[-0.01em]">{tool.question}</span>
              <span className="mt-1.5 text-[14px] text-[#6b7069]">{tool.blurb}</span>
              <span className="mt-auto pt-4 text-[14px] font-medium text-[#3b5bdb]">{tool.name}</span>
            </Link>
          </li>
        ))}
      </ul>
    </ToolsChrome>
  );
}
