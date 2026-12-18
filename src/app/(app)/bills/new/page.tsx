"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Input } from "@/components/ui";
import { PageIntro } from "@/components/page-intro";
import { gstRateWarning, parseGstRate } from "@/lib/gst-rates";

export default function NewBillPage() {
  const router = useRouter();
  const [direction, setDirection] = useState<"EXPENSE" | "INCOME">("EXPENSE");
  const [gstRate, setGstRate] = useState("18");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const warning = gstRateWarning(parseGstRate(gstRate, 0));

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    const form = new FormData(event.currentTarget);
    const taxable = Number(form.get("subtotal") || 0);
    const rate = parseGstRate(gstRate, 0);
    const tax = taxable * rate / 100;
    const inter = String(form.get("igst") || "") === "yes";
    const payload = {
      transactionDirection: direction,
      invoiceNumber: String(form.get("invoiceNumber") || ""),
      invoiceDate: String(form.get("invoiceDate") || ""),
      sellerName: String(form.get("partyName") || ""),
      sellerGstin: direction === "EXPENSE" ? String(form.get("partyGstin") || "") || null : undefined,
      buyerName: direction === "INCOME" ? String(form.get("partyName") || "") : undefined,
      buyerGstin: direction === "INCOME" ? String(form.get("partyGstin") || "") || null : undefined,
      buyerStateCode: String(form.get("stateCode") || ""),
      sellerStateCode: String(form.get("stateCode") || ""),
      subtotal: taxable,
      totalCgst: inter ? 0 : tax / 2,
      totalSgst: inter ? 0 : tax / 2,
      totalIgst: inter ? tax : 0,
      grandTotal: taxable + tax,
      hsnCode: String(form.get("hsnCode") || ""),
      gstRatePercent: rate,
      lineItems: [{
        description: String(form.get("description") || "Item"),
        hsnCode: String(form.get("hsnCode") || ""),
        quantity: 1,
        taxableValue: taxable,
        gstRatePercent: rate,
        cgstAmount: inter ? 0 : tax / 2,
        sgstAmount: inter ? 0 : tax / 2,
        igstAmount: inter ? tax : 0,
      }],
    };
    const res = await fetch("/api/transactions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    const data = await res.json().catch(() => ({}));
    setSaving(false);
    if (!res.ok) { setError(data.error || "Could not save this record."); return; }
    router.push("/bills");
  }

  return (
    <div className="mx-auto max-w-xl space-y-5">
      <PageIntro id="bills-new" title="Add a bill by hand" summary="Use this when scanning is unavailable, or when you already know the figures from the paper bill." />
      {error && <p role="alert" className="rounded-[12px] bg-[#fff1e8] px-4 py-3 text-[14px] text-[#9a3412]">{error}</p>}
      <form onSubmit={submit} className="space-y-3 rounded-[16px] border border-[#e4e6e3] bg-white p-5">
        <label className="grid gap-1.5 text-[13px] font-medium">This is a
          <select value={direction} onChange={(e) => setDirection(e.target.value as "EXPENSE" | "INCOME")} className="h-11 rounded-[10px] border border-[#e4e6e3] px-3">
            <option value="EXPENSE">Purchase from a supplier</option>
            <option value="INCOME">Sale I issued</option>
          </select>
        </label>
        <Input name="invoiceNumber" label="Invoice number" required />
        <Input name="invoiceDate" label="Date" type="date" required />
        <Input name="partyName" label={direction === "INCOME" ? "Customer name" : "Supplier name"} required />
        <Input name="partyGstin" label={direction === "INCOME" ? "Customer GST number (optional)" : "Supplier GST number"} />
        <Input name="stateCode" label="Other party's state code" placeholder="27" />
        <Input name="description" label="Item" />
        <Input name="hsnCode" label="HSN or SAC code" />
        <Input name="subtotal" label="Amount before GST" required />
        <Input label="GST %" value={gstRate} onChange={(e) => setGstRate(e.target.value)} hint={warning || "Current rates are 0, 5, 18 and 40."} />
        <label className="grid gap-1.5 text-[13px] font-medium">Tax type
          <select name="igst" className="h-11 rounded-[10px] border border-[#e4e6e3] px-3">
            <option value="no">Same state (CGST + SGST)</option>
            <option value="yes">Other state (IGST)</option>
          </select>
        </label>
        <Button type="submit" disabled={saving}>{saving ? "Saving" : "Save"}</Button>
      </form>
    </div>
  );
}
