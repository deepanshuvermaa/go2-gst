"use client";

import { useState, useEffect } from "react";
import { Input, Button, Badge } from "@/components/ui";
import { PageIntro } from "@/components/page-intro";
import { gstRateWarning, parseGstRate } from "@/lib/gst-rates";
import { stateCodeFromGstin } from "@/lib/validate";

interface LineItem { description: string; hsnCode: string; quantity: string; rate: string; gstRate: string }
interface CompanyProfile { name: string; gstin: string; address: string; city: string; state: string; stateCode: string; phone: string; email: string; bankName: string; bankAccount: string; bankIfsc: string; upiId: string }

const emptyItem = (): LineItem => ({ description: "", hsnCode: "", quantity: "1", rate: "", gstRate: "18" });

export default function CreateInvoicePage() {
  const [company, setCompany] = useState<CompanyProfile | null>(null);
  const [buyer, setBuyer] = useState({ name: "", gstin: "", address: "", state: "", stateCode: "" });
  const [items, setItems] = useState<LineItem[]>([emptyItem()]);
  const [invoiceNo, setInvoiceNo] = useState("INV/2026-27/001");
  const [invoiceDate, setInvoiceDate] = useState("2026-04-01");
  const [generating, setGenerating] = useState(false);

  useEffect(() => {
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
    const year = Number(today.slice(0, 4));
    const fyStart = Number(today.slice(5, 7)) >= 4 ? year : year - 1;
    setInvoiceDate(today);
    setInvoiceNo(`INV/${fyStart}-${String(fyStart + 1).slice(2)}/${String(Math.floor(Math.random() * 900) + 100)}`);
    fetch("/api/settings").then(async (res) => {
      if (res.ok) setCompany((await res.json()).org);
    }).catch(() => {});
  }, []);

  const updateItem = (idx: number, key: keyof LineItem, val: string) => {
    const updated = [...items];
    updated[idx] = { ...updated[idx], [key]: val };
    setItems(updated);
  };

  const addItem = () => setItems([...items, emptyItem()]);
  const removeItem = (idx: number) => items.length > 1 && setItems(items.filter((_, i) => i !== idx));

  // Calculations
  const customerState = buyer.stateCode.trim() || stateCodeFromGstin(buyer.gstin);
  const isInterState = company?.stateCode && customerState && company.stateCode !== customerState;
  const computedItems = items.map((item) => {
    const qty = parseFloat(item.quantity) || 0;
    const rate = parseFloat(item.rate) || 0;
    const gstRate = parseGstRate(item.gstRate, 0);
    const taxable = qty * rate;
    const gstAmt = taxable * gstRate / 100;
    return { ...item, taxable, gstAmt, total: taxable + gstAmt };
  });
  const subtotal = computedItems.reduce((s, i) => s + i.taxable, 0);
  const totalGst = computedItems.reduce((s, i) => s + i.gstAmt, 0);
  const grandTotal = subtotal + totalGst;

  const generate = async () => {
    if (!company?.name) { alert("Please set up your company profile in Settings first."); return; }
    if (!buyer.name) { alert("Please enter buyer name."); return; }
    setGenerating(true);
    try {
      const res = await fetch("/api/invoices/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          invoiceNumber: invoiceNo,
          invoiceDate,
          seller: { name: company.name, gstin: company.gstin, address: `${company.address}, ${company.city}`, state: company.state, stateCode: company.stateCode, phone: company.phone, email: company.email },
          buyer: { name: buyer.name, gstin: buyer.gstin.trim() || undefined, address: buyer.address, state: buyer.state, stateCode: customerState },
          items: computedItems.map((i) => ({ description: i.description, hsnCode: i.hsnCode, quantity: parseFloat(i.quantity) || 1, unit: "NOS", rate: parseFloat(i.rate) || 0, gstRate: parseGstRate(i.gstRate, 0) })),
          supplyType: isInterState ? "inter_state" : "intra_state",
          reverseCharge: false,
          bankDetails: company.bankName ? { name: company.bankName, account: company.bankAccount, ifsc: company.bankIfsc } : undefined,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Invoice generation failed");
      }
      const html = await res.text();
      const win = window.open("", "_blank");
      if (win) { win.document.write(html); win.document.close(); }
    } catch (error) { alert(error instanceof Error ? error.message : "Generation failed"); }
    setGenerating(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <PageIntro
        id="create-invoice"
        title="Make a sales bill"
        summary="Fill in who you sold to and what you sold. We save the sale in your books, add GST, and make a tax invoice you can print. The sale is included in GSTR-1."
        steps={[
          "Add your customer's name, and their GST number if they have one.",
          "Add each item with its price before GST and the GST rate.",
          "Press the button at the bottom to open the invoice, then print or save it as PDF.",
        ]}
        question="What must a GST tax invoice show?"
      />
        {company?.name && <Badge variant="success">Profile: {company.name}</Badge>}
        {!company?.name && <Badge variant="error">Set up profile in Settings first</Badge>}
      </div>

      {/* Invoice Meta */}
      <div className="grid grid-cols-2 gap-3 max-w-[400px]">
        <Input label="Invoice Number" value={invoiceNo} onChange={(e) => setInvoiceNo(e.target.value)} />
        <Input label="Date" type="date" value={invoiceDate} onChange={(e) => setInvoiceDate(e.target.value)} />
      </div>

      {/* Buyer Details */}
      <div className="rounded-[14px] border border-[#e4e6e3] p-5 space-y-3">
        <h2 className="text-[14px] font-semibold text-[#121212]">Bill To</h2>
        <div className="grid grid-cols-2 gap-3">
          <Input label="Name" value={buyer.name} onChange={(e) => setBuyer({ ...buyer, name: e.target.value })} placeholder="Customer name" />
          <Input label="GSTIN" value={buyer.gstin} onChange={(e) => setBuyer({ ...buyer, gstin: e.target.value })} placeholder="Optional" />
        </div>
        <Input label="Address" value={buyer.address} onChange={(e) => setBuyer({ ...buyer, address: e.target.value })} placeholder="Full address" />
        <div className="grid grid-cols-2 gap-3">
          <Input label="State" value={buyer.state} onChange={(e) => setBuyer({ ...buyer, state: e.target.value })} placeholder="Maharashtra" />
          <Input label="State Code" value={buyer.stateCode} onChange={(e) => setBuyer({ ...buyer, stateCode: e.target.value })} placeholder={customerState || "27"} />
        </div>
      </div>

      {/* Line Items */}
      <div className="rounded-[14px] border border-[#e4e6e3] overflow-hidden">
        <div className="px-5 py-3 bg-[#ffffff] border-b border-[#e4e6e3] flex items-center justify-between">
          <h2 className="text-[14px] font-semibold text-[#121212]">Items</h2>
          <button onClick={addItem} className="text-[12px] font-medium text-[#8a5a00] hover:underline">+ Add Item</button>
        </div>
        <div className="divide-y divide-[#e4e6e3]">
          {items.map((item, idx) => {
            const warning = gstRateWarning(parseGstRate(item.gstRate, 0));
            return (
            <div key={idx} className="space-y-1 px-5 py-3">
              <div className="grid grid-cols-2 gap-2 md:grid-cols-[1fr_100px_60px_80px_70px_30px] md:items-end">
              <Input label={idx === 0 ? "Description" : undefined} value={item.description} onChange={(e) => updateItem(idx, "description", e.target.value)} placeholder="Item name" />
              <Input label={idx === 0 ? "HSN" : undefined} value={item.hsnCode} onChange={(e) => updateItem(idx, "hsnCode", e.target.value)} placeholder="HSN" />
              <Input label={idx === 0 ? "Qty" : undefined} value={item.quantity} onChange={(e) => updateItem(idx, "quantity", e.target.value)} placeholder="1" />
              <Input label={idx === 0 ? "Rate (₹)" : undefined} value={item.rate} onChange={(e) => updateItem(idx, "rate", e.target.value)} placeholder="0" />
              <Input label={idx === 0 ? "GST%" : undefined} value={item.gstRate} onChange={(e) => updateItem(idx, "gstRate", e.target.value)} placeholder="18" />
              <button type="button" onClick={() => removeItem(idx)} className="h-[44px] text-[#c2410c] text-[16px] hover:bg-[#c2410c]/5 rounded-[8px]">×</button>
              </div>
              {warning && <p className="text-[12px] text-[#9a3412]">{warning}</p>}
            </div>
            );
          })}
        </div>
      </div>

      {/* Totals */}
      <div className="rounded-[14px] border border-[#e4e6e3] p-5 max-w-[300px] ml-auto space-y-2">
        <div className="flex justify-between text-[13px]"><span className="text-[#7c817b]">Subtotal</span><span className="text-[#121212] tabular-nums">₹{subtotal.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></div>
        <div className="flex justify-between text-[13px]"><span className="text-[#7c817b]">{isInterState ? "IGST" : "CGST + SGST"}</span><span className="text-[#121212] tabular-nums">₹{totalGst.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></div>
        <div className="border-t border-[#e4e6e3] pt-2 flex justify-between"><span className="text-[14px] font-semibold text-[#121212]">Grand Total</span><span className="text-[14px] font-semibold text-[#121212] tabular-nums">₹{grandTotal.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span></div>
      </div>

      <Button variant="primary" size="lg" onClick={generate} loading={generating}>Generate Invoice →</Button>
    </div>
  );
}
