"use client";

import { useState, useEffect, useCallback } from "react";
import { useRouter, usePathname } from "next/navigation";

interface TourStep {
  title: string;
  description: string;
  icon: string;
  href: string;
  highlight?: string; // sidebar link selector
}

const STEPS: TourStep[] = [
  {
    title: "Dashboard",
    description: "Your financial command center. See total expenses, GST paid, and ITC claimable at a glance — updated in real-time as you scan bills.",
    icon: "🏠",
    href: "/dashboard",
  },
  {
    title: "Scan Bill",
    description: "Upload or photograph any invoice. Our AI extracts seller details, GSTIN, line items, HSN codes, and tax breakdowns in seconds.",
    icon: "📷",
    href: "/scan",
  },
  {
    title: "Bills",
    description: "All your scanned and manually entered bills in one place. Filter by category, expand for full details, and track ITC eligibility.",
    icon: "📄",
    href: "/bills",
  },
  {
    title: "Create Invoice",
    description: "Generate GST-compliant tax invoices with auto-calculated CGST/SGST/IGST. Supports inter-state and intra-state supply.",
    icon: "🧾",
    href: "/invoices/create",
  },
  {
    title: "Vendors",
    description: "Track your suppliers, their GSTINs, and purchase history. Quickly verify vendor compliance status.",
    icon: "👥",
    href: "/vendors",
  },
  {
    title: "Bank Statements",
    description: "Upload bank statements to auto-match transactions with bills. Identify unreconciled payments instantly.",
    icon: "🏦",
    href: "/bank-statements",
  },
  {
    title: "Reconciliation",
    description: "Match your purchase register against GSTR-2B data. Spot mismatches, missing invoices, and ITC at risk before filing.",
    icon: "🔄",
    href: "/reconciliation",
  },
  {
    title: "Reports & Filing",
    description: "Export GSTR-1, GSTR-3B in JSON format ready for the GST portal. Generate Tally XML for seamless ERP integration.",
    icon: "📊",
    href: "/reports",
  },
  {
    title: "ITR Calculator",
    description: "Estimate your income tax liability under old and new regimes. Factor in business income, deductions, and advance tax.",
    icon: "🧮",
    href: "/itr",
  },
  {
    title: "Settings",
    description: "Configure your business profile, bank details, and Telegram bot integration for instant bill scanning via chat.",
    icon: "⚙️",
    href: "/settings",
  },
];

export function OnboardingTour() {
  const [active, setActive] = useState(false);
  const [step, setStep] = useState(0);
  const [animating, setAnimating] = useState(false);
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (typeof window === "undefined") return;
    const seen = localStorage.getItem("go2gst_tour_v2");
    if (!seen) setTimeout(() => setActive(true), 600);
  }, []);

  // Navigate to the step's page
  useEffect(() => {
    if (!active) return;
    const target = STEPS[step]?.href;
    if (target && pathname !== target) {
      router.push(target);
    }
  }, [active, step, pathname, router]);

  const finish = useCallback(() => {
    setActive(false);
    localStorage.setItem("go2gst_tour_v2", "1");
  }, []);

  const goTo = useCallback((dir: 1 | -1) => {
    setAnimating(true);
    setTimeout(() => {
      setStep((s) => s + dir);
      setAnimating(false);
    }, 150);
  }, []);

  const next = () => (step < STEPS.length - 1 ? goTo(1) : finish());
  const back = () => step > 0 && goTo(-1);

  if (!active) return null;

  const current = STEPS[step];

  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 z-[9999] bg-[#1a1a2e]/30 flex items-center justify-center p-4"
        onClick={finish}
        role="dialog"
        aria-modal="true"
        aria-label="Feature tour"
      >
        {/* Modal */}
        <div
          className={`relative w-full max-w-[420px] bg-white rounded-[20px] shadow-[0_24px_80px_rgba(26,26,46,0.25)] overflow-hidden transition-all duration-150 ${animating ? "opacity-0 scale-95" : "opacity-100 scale-100"}`}
          onClick={(e) => e.stopPropagation()}
        >
          {/* Top accent bar */}
          <div className="h-1 bg-gradient-to-r from-[#3b5bdb] to-[#4c6ef5]" />

          {/* Content */}
          <div className="px-7 pt-7 pb-6">
            {/* Icon + Step counter */}
            <div className="flex items-center justify-between mb-5">
              <div className="w-12 h-12 rounded-[14px] bg-[#eef2fb] border border-[#d6e4ff] flex items-center justify-center">
                <span className="text-[22px]">{current.icon}</span>
              </div>
              <span className="text-[12px] font-medium text-[#94a3b8] tabular-nums">
                {step + 1} / {STEPS.length}
              </span>
            </div>

            {/* Title */}
            <h2 className="font-[var(--font-heading)] text-[20px] font-semibold text-[#1a1a2e] leading-tight">
              {current.title}
            </h2>

            {/* Description */}
            <p className="text-[14px] text-[#4a5568] leading-[1.6] mt-3">
              {current.description}
            </p>

            {/* Progress dots */}
            <div className="flex gap-1.5 mt-6">
              {STEPS.map((_, i) => (
                <div
                  key={i}
                  className={`h-[5px] rounded-full transition-all duration-300 ${
                    i === step
                      ? "w-6 bg-[#3b5bdb]"
                      : i < step
                      ? "w-[5px] bg-[#3b5bdb]/40"
                      : "w-[5px] bg-[#e2e8f0]"
                  }`}
                />
              ))}
            </div>
          </div>

          {/* Footer */}
          <div className="px-7 pb-6 flex items-center justify-between">
            <button
              onClick={finish}
              className="text-[13px] font-medium text-[#94a3b8] hover:text-[#4a5568] transition-colors"
            >
              Skip tour
            </button>
            <div className="flex gap-2.5">
              {step > 0 && (
                <button
                  onClick={back}
                  className="h-[38px] px-4 text-[13px] font-medium text-[#4a5568] border border-[#e2e8f0] rounded-[10px] hover:bg-[#eef2fb] transition-colors"
                >
                  Back
                </button>
              )}
              <button
                onClick={next}
                className="h-[38px] px-5 text-[13px] font-medium text-white bg-[#3b5bdb] rounded-[10px] hover:bg-[#4c6ef5] transition-colors shadow-[0_2px_8px_rgba(59,91,219,0.25)]"
              >
                {step === STEPS.length - 1 ? "Get Started" : "Next"}
              </button>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
