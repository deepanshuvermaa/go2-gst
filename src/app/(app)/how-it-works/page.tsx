"use client";

import Link from "next/link";
import { PageIntro } from "@/components/page-intro";

const STEPS = [
  { title: "Scan or type a purchase bill", body: "Photograph a bill, or add the figures yourself if reading is unavailable. Check the supplier, GST number, HSN and tax on Bills and sales. Delete a duplicate if the same bill was saved twice.", href: "/scan" },
  { title: "Find money leaking", body: "See which bills can give GST back and which cannot, with the legal reason in plain words.", href: "/leak-finder" },
  { title: "Check a purchase before you buy", body: "Scan a label, receipt, or bill, say how you will pay, and see if any GST or income-tax benefit is available.", href: "/before-you-buy" },
  { title: "Record sales", body: "Make a sales bill in Go2GST, or mark a scanned invoice as a sale you issued. GSTR-1 is built only from sales.", href: "/invoices/create" },
  { title: "Match GSTR-2B", body: "Download GSTR-2B from the GST portal and upload it on Find missing credit. Credit for GSTR-3B is counted only for bills that appear in that statement.", href: "/reconciliation" },
  { title: "Prepare the monthly return", body: "Download the GSTR-1 file after the checks pass, then copy the GSTR-3B figures into the GST portal. Go2GST does not file the return for you.", href: "/reports" },
  { title: "Ask your accountant to review", body: "Invite your CA. They can see the client's bills and the frozen return drafts after the client accepts.", href: "/ca" },
];

export default function HowItWorksPage() {
  return (
    <div className="space-y-8">
      <PageIntro
        id="how-it-works"
        title="How Go2GST works"
        summary="Scan purchase bills, record sales, match GSTR-2B, and prepare GST drafts you check before filing."
        question="What should I do first in Go2GST?"
      />
      <ol className="space-y-4">
        {STEPS.map((step, index) => (
          <li key={step.title} className="rounded-[14px] border border-[#e4e6e3] bg-white p-5">
            <p className="text-[12px] font-medium text-[#8a5a00]">Step {index + 1}</p>
            <h2 className="mt-1 text-[16px] font-semibold">{step.title}</h2>
            <p className="mt-2 text-[14px] leading-relaxed text-[#5f635e]">{step.body}</p>
            <Link href={step.href} className="mt-3 inline-block text-[14px] font-medium text-[#8a5a00] underline">Open</Link>
          </li>
        ))}
      </ol>
      <p className="text-[14px] text-[#5f635e]">Need a person? <Link href="/support" className="underline">Contact support</Link>.</p>
    </div>
  );
}
