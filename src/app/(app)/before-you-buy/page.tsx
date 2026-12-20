"use client";

import { useRef, useState } from "react";
import { PageIntro } from "@/components/page-intro";
import { Why } from "@/components/why";

const money = (n: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(n);

export default function BeforeYouBuyPage() {
  const fileRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const [itemCategory, setItemCategory] = useState("laptop");
  const [basePrice, setBasePrice] = useState("100000");
  const [gstRate, setGstRate] = useState("18");
  const [businessIncome, setBusinessIncome] = useState("1800000");
  const [taxRegime, setTaxRegime] = useState<"old" | "new">("new");
  const [capital, setCapital] = useState(true);
  const [paymentMode, setPaymentMode] = useState<"business" | "personal" | "cash">("business");
  const [includesGst, setIncludesGst] = useState(false);
  const [documentType, setDocumentType] = useState<string | null>(null);
  const [sellerGstinValid, setSellerGstinValid] = useState<boolean | null>(null);
  const [result, setResult] = useState<any>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function check(extra?: Record<string, unknown>) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/before-you-buy", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          itemCategory, basePrice: Number(basePrice), gstRate: Number(gstRate), businessIncome: Number(businessIncome),
          taxRegime, capital, paymentMode, includesGst, documentType, sellerGstinValid, ...extra,
        }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Could not work this out");
      setResult(body);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not work this out");
    } finally {
      setBusy(false);
    }
  }

  async function scan(file: File) {
    setBusy(true);
    setError("");
    setResult(null);
    try {
      const form = new FormData();
      form.set("file", file);
      form.set("paymentMode", paymentMode);
      form.set("businessIncome", businessIncome);
      form.set("taxRegime", taxRegime);
      form.set("capital", String(capital));
      const response = await fetch("/api/before-you-buy", { method: "POST", body: form });
      const body = await response.json();
      if (body.scan) {
        if (body.scan.itemCategory) setItemCategory(body.scan.itemCategory);
        if (body.scan.basePrice != null) setBasePrice(String(body.scan.basePrice));
        if (body.scan.gstRate != null) setGstRate(String(body.scan.gstRate));
        setIncludesGst(!!body.scan.includesGst);
        setDocumentType(body.scan.documentType ?? "unknown");
        setSellerGstinValid(!!body.scan.sellerGstinValid);
        if (typeof body.scan.capital === "boolean") setCapital(body.scan.capital);
      }
      if (!response.ok) throw new Error(body.error || "Could not read this photo");
      setResult(body);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not read this photo");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <PageIntro
        id="before-you-buy"
        title="Before you buy"
        summary="Scan a product label, receipt, or bill on your phone. Tell us how you will pay. We say if GST or income tax can come back, and the safer way to pay."
        steps={["Choose how you will pay.", "Take a photo of the label, receipt, or bill.", "Read the benefit and ask the seller for a tax invoice with your GSTIN if GST can come back."]}
        question="Can I claim GST on a laptop for my business?"
      />

      <section className="space-y-3 rounded-[18px] border border-[#e4e6e3] bg-white p-5">
        <label className="grid gap-1 text-sm">How will you pay?
          <select className="rounded-md border border-[#d9dcd8] px-3 py-2" value={paymentMode} onChange={(event) => {
            const next = event.target.value as typeof paymentMode;
            setPaymentMode(next);
            if (result) void check({ paymentMode: next });
          }}>
            <option value="business">Business UPI, card, or bank</option>
            <option value="personal">Personal UPI or card</option>
            <option value="cash">Cash</option>
          </select>
        </label>
        <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void scan(file);
        }} />
        <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className="hidden" onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void scan(file);
        }} />
        <button type="button" disabled={busy} onClick={() => cameraRef.current?.click()} className="w-full rounded-[12px] bg-[#121212] px-4 py-3 text-[14px] font-medium text-white">
          {busy ? "Reading…" : "Scan label, receipt, or bill"}
        </button>
        <button type="button" disabled={busy} onClick={() => fileRef.current?.click()} className="w-full rounded-[12px] border border-[#d9dcd8] px-4 py-2.5 text-[14px] font-medium">
          Choose a photo or PDF
        </button>
        <p className="text-[12px] text-[#7c817b]">This check does not save a bill and does not use a scan from your monthly limit.</p>
      </section>

      <form className="grid gap-3 rounded-[18px] border border-[#e4e6e3] bg-white p-5 sm:grid-cols-2" onSubmit={(event) => { event.preventDefault(); void check(); }}>
        <label className="grid gap-1 text-sm">What are you buying?
          <input className="rounded-md border border-[#d9dcd8] px-3 py-2" value={itemCategory} onChange={(event) => setItemCategory(event.target.value)} />
        </label>
        <label className="grid gap-1 text-sm">{includesGst ? "Price including GST" : "Price before GST"}
          <input className="rounded-md border border-[#d9dcd8] px-3 py-2" inputMode="decimal" value={basePrice} onChange={(event) => setBasePrice(event.target.value)} />
        </label>
        <label className="grid gap-1 text-sm">GST rate
          <input className="rounded-md border border-[#d9dcd8] px-3 py-2" inputMode="decimal" value={gstRate} onChange={(event) => setGstRate(event.target.value)} />
        </label>
        <label className="grid gap-1 text-sm">Yearly business income
          <input className="rounded-md border border-[#d9dcd8] px-3 py-2" inputMode="decimal" value={businessIncome} onChange={(event) => setBusinessIncome(event.target.value)} />
        </label>
        <label className="grid gap-1 text-sm">Tax regime
          <select className="rounded-md border border-[#d9dcd8] px-3 py-2" value={taxRegime} onChange={(event) => setTaxRegime(event.target.value === "old" ? "old" : "new")}>
            <option value="new">New regime</option>
            <option value="old">Old regime</option>
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={capital} onChange={(event) => setCapital(event.target.checked)} />
          This is a machine or laptop I will keep
        </label>
        <button disabled={busy} className="rounded-[12px] bg-[#F6B02A] px-4 py-2.5 text-[14px] font-medium text-[#121212] sm:col-span-2">{busy ? "Working…" : "Show the real cost"}</button>
      </form>
      {error && <p role="alert" className="rounded-[12px] bg-[#fff1e8] px-4 py-3 text-sm text-[#9a3412]">{error}</p>}
      {result && (
        <section className="space-y-3 rounded-[18px] border border-[#e4e6e3] bg-white p-5">
          <p className="text-[15px] font-medium">{result.gstSaved > 0 || result.incomeTaxSaved > 0 ? "You can get a tax benefit on this purchase." : "This purchase does not give a tax benefit with the current bill and payment."}</p>
          <p className="text-[13px] text-[#5f635e]">Effective price after tax relief <Why>{`${result.credit.reason} ${result.credit.legalCitation}. ${result.citation}.`}</Why></p>
          <p className="text-[28px] font-semibold tabular-nums">{money(result.effectivePrice)}</p>
          <p className="text-sm text-[#5f635e]">GST saved {money(result.gstSaved)} · Income tax saved {money(result.incomeTaxSaved)}</p>
          <p className="text-sm font-medium">{result.bestMethod}</p>
          <p className="text-sm">{result.paymentNote}</p>
          <p className="text-sm">{result.vendorHint}</p>
        </section>
      )}
    </div>
  );
}
