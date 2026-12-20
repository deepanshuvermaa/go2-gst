"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { PageIntro } from "@/components/page-intro";
import { Why } from "@/components/why";

type Leak = { demo: boolean; blocked: number; claimable: number; rows: { id: string; seller: string; tax: number; itcEligible: boolean; reason: string }[] };
const money = (n: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(n);

export default function LeakFinderPage() {
  const [data, setData] = useState<Leak | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    fetch("/api/leak-finder", { cache: "no-store" })
      .then(async (response) => {
        const body = await response.json();
        if (!response.ok) throw new Error(body.error || "Could not check your bills");
        setData(body);
      })
      .catch((cause) => setError(cause instanceof Error ? cause.message : "Could not check your bills"));
  }, []);

  return (
    <div className="space-y-5">
      <PageIntro
        id="leak-finder"
        title="Find money leaking"
        summary="See which bills can give GST back, and which ones cannot. This check uses the same rules as your scanned bills."
        steps={["Scan or add your purchase bills.", "Open this page to see blocked credit.", "Match claimable bills with GSTR-2B before you file."]}
        question="Why can some GST on bills not be claimed back?"
      />
      {error && <p role="alert" className="rounded-[12px] bg-[#fff1e8] px-4 py-3 text-sm text-[#9a3412]">{error}</p>}
      {!data && !error && <p>Checking your bills…</p>}
      {data && (
        <>
          {data.demo && <p className="rounded-[12px] bg-[#fff6df] px-4 py-3 text-sm">No bills yet, so this is a sample. Scan a bill to see your own numbers.</p>}
          <section className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-[18px] border border-[#e4e6e3] bg-white p-4">
              <p className="text-[13px] text-[#5f635e]">GST you may still claim <Why>You can claim GST only after the bill is in your books and appears in GSTR-2B. CGST Act, Section 16(2).</Why></p>
              <p className="mt-1 text-[24px] font-semibold tabular-nums">{money(data.claimable)}</p>
            </div>
            <div className="rounded-[18px] border border-[#e4e6e3] bg-white p-4">
              <p className="text-[13px] text-[#5f635e]">GST that looks blocked <Why>Food, cars, and bills without a valid GST number usually cannot give credit. CGST Act, Section 17(5) and Section 16(2).</Why></p>
              <p className="mt-1 text-[24px] font-semibold tabular-nums text-[#c2410c]">{money(data.blocked)}</p>
            </div>
          </section>
          <ul className="divide-y divide-[#eceeeb] rounded-[18px] border border-[#e4e6e3] bg-white">
            {data.rows.map((row) => (
              <li key={row.id} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3">
                <div>
                  <p className="text-[14px] font-medium">{row.seller}</p>
                  <p className="text-[12px] text-[#7c817b]">{row.reason}</p>
                </div>
                <div className="text-right">
                  <p className="text-[14px] font-medium tabular-nums">{money(row.tax)}</p>
                  <p className={`text-[12px] ${row.itcEligible ? "text-[#1e7f4f]" : "text-[#c2410c]"}`}>{row.itcEligible ? "May be claimable" : "Blocked"}</p>
                </div>
              </li>
            ))}
          </ul>
          <Link href="/scan" className="inline-block text-[14px] font-medium text-[#8a5a00] underline">Scan a bill</Link>
        </>
      )}
    </div>
  );
}
