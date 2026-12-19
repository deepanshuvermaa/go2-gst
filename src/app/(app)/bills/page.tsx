"use client";

import { useState, useEffect, useCallback, useRef, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Badge, Button, Input } from "@/components/ui";
import { PageIntro } from "@/components/page-intro";
import { gstRateWarning } from "@/lib/gst-rates";
import { filingYears } from "@/lib/reporting-period";

interface LineItem {
  id: string;
  description: string | null;
  hsnCode: string | null;
  sacCode: string | null;
  productType: string;
  unit: string | null;
  cessAmount: string | null;
  quantity: string | null;
  unitPrice: string | null;
  taxableValue: string | null;
  gstRatePercent: string | null;
  cgstAmount: string | null;
  sgstAmount: string | null;
  igstAmount: string | null;
}

interface Bill {
  id: string;
  hasOriginal: boolean;
  sellerName: string | null;
  sellerGstin: string | null;
  sellerState: string | null;
  buyerName: string | null;
  buyerGstin: string | null;
  buyerState: string | null;
  buyerStateCode: string | null;
  placeOfSupplyCode: string | null;
  reverseCharge: boolean;
  totalCess: string | null;
  grandTotal: string | null;
  subtotal: string | null;
  totalCgst: string | null;
  totalSgst: string | null;
  totalIgst: string | null;
  invoiceNumber: string | null;
  invoiceDate: string | null;
  category: string | null;
  itcEligible: boolean | null;
  supplyType: string | null;
  documentType: string;
  transactionDirection: "INCOME" | "EXPENSE";
  lineItems: LineItem[];
}

const now = new Date();

export default function BillsPage() {
  return (
    <Suspense fallback={<p>Loading bills…</p>}>
      <BillsScreen />
    </Suspense>
  );
}

function BillsScreen() {
  const params = useSearchParams();
  const [bills, setBills] = useState<Bill[]>([]);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState<string | null>(params.get("id"));
  const pending = useRef<AbortController | null>(null);
  const [tab, setTab] = useState<"EXPENSE" | "INCOME">(params.get("direction") === "INCOME" ? "INCOME" : "EXPENSE");
  const [query, setQuery] = useState("");
  const [month, setMonth] = useState("");
  const [year, setYear] = useState(params.get("year") || String(now.getFullYear()));
  const [filterState, setFilterState] = useState(params.get("state") || "");
  const [filterSupply, setFilterSupply] = useState(params.get("supplyType") || "");
  const [filterProduct, setFilterProduct] = useState(params.get("productType") || "");
  const [filterVendor, setFilterVendor] = useState(params.get("vendorGstin") || params.get("q") || "");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [pagination, setPagination] = useState({ filters: "", page: 1 });
  const [pages, setPages] = useState(0);
  const filters = JSON.stringify([tab, filterState, filterSupply, filterProduct, filterVendor, query, month, year]);
  const page = pagination.filters === filters ? pagination.page : 1;
  const years = filingYears(now);

  const fetchBills = useCallback(() => {
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    setLoading(true);
    setError("");
    const search = new URLSearchParams({ limit: "50", page: String(page), direction: tab });
    if (filterState) search.set("state", filterState);
    if (filterSupply) search.set("supplyType", filterSupply);
    if (filterProduct) search.set("productType", filterProduct);
    if (query.trim()) search.set("q", query.trim());
    else if (filterVendor.trim()) search.set("q", filterVendor.trim());
    if (filterVendor.trim() && /^[0-9A-Z]{15}$/i.test(filterVendor.trim())) search.set("vendorGstin", filterVendor.trim().toUpperCase());
    if (year) search.set("year", year);
    if (month) search.set("month", month);
    fetch(`/api/transactions?${search}`, { signal: controller.signal })
      .then((r) => {
        if (!r.ok) throw new Error("Could not load your records.");
        return r.json();
      })
      .then((d) => {
        if (controller.signal.aborted) return;
        if (page > Math.max(1, d.pages)) {
          setPagination({ filters, page: Math.max(1, d.pages) });
          return;
        }
        setPages(d.pages);
        setBills(d.transactions);
      })
      .catch(() => {
        if (!controller.signal.aborted) { setBills([]); setError("Could not load your records. Try again."); }
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
  }, [tab, filterState, filterSupply, filterProduct, filterVendor, query, month, year, filters, page]);

  useEffect(() => {
    fetchBills();
    return () => pending.current?.abort();
  }, [fetchBills]);

  const fmt = (n: number) =>
    new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(n);

  async function save(bill: Bill, form: FormData) {
    setSaving(true);
    setError("");
    const payload = {
      invoiceNumber: String(form.get("invoiceNumber") || ""),
      invoiceDate: String(form.get("invoiceDate") || ""),
      sellerName: String(form.get("sellerName") || ""),
      sellerGstin: String(form.get("sellerGstin") || "") || null,
      sellerState: String(form.get("sellerState") || ""),
      buyerName: String(form.get("buyerName") || ""),
      buyerGstin: String(form.get("buyerGstin") || "") || null,
      buyerState: String(form.get("buyerState") || ""),
      buyerStateCode: String(form.get("buyerStateCode") || ""),
      placeOfSupplyCode: bill.transactionDirection === "INCOME" ? String(form.get("placeOfSupplyCode") || form.get("buyerStateCode") || "") : undefined,
      reverseCharge: form.get("reverseCharge") === "on",
      subtotal: String(form.get("subtotal") || ""),
      totalCgst: String(form.get("totalCgst") || ""),
      totalSgst: String(form.get("totalSgst") || ""),
      totalIgst: String(form.get("totalIgst") || ""),
      totalCess: String(form.get("totalCess") || ""),
      grandTotal: String(form.get("grandTotal") || ""),
      transactionDirection: String(form.get("direction") || bill.transactionDirection),
      itcEligible: form.get("itcEligible") === "on",
      lineItems: bill.lineItems.length ? bill.lineItems.map((item, index) => ({
        id: item.id,
        description: String(form.get(`desc-${index}`) || item.description || ""),
        hsnCode: item.sacCode && !item.hsnCode ? null : String(form.get(`hsn-${index}`) || ""),
        sacCode: item.sacCode && !item.hsnCode ? String(form.get(`hsn-${index}`) || "") : item.sacCode,
        unit: item.unit,
        productType: item.productType,
        unitPrice: item.unitPrice,
        quantity: String(form.get(`qty-${index}`) || item.quantity || "1"),
        taxableValue: String(form.get(`taxable-${index}`) || item.taxableValue || ""),
        gstRatePercent: String(form.get(`rate-${index}`) || item.gstRatePercent || "0"),
        cgstAmount: form.get(bill.lineItems.length === 1 ? "totalCgst" : `cgst-${index}`),
        sgstAmount: form.get(bill.lineItems.length === 1 ? "totalSgst" : `sgst-${index}`),
        igstAmount: form.get(bill.lineItems.length === 1 ? "totalIgst" : `igst-${index}`),
        cessAmount: form.get(bill.lineItems.length === 1 ? "totalCess" : `cess-${index}`),
      })) : undefined,
    };
    try {
      const res = await fetch(`/api/transactions/${bill.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setError(data.error || "Could not save this record."); return; }
      fetchBills();
    } catch {
      setError("Could not confirm the save. Check your connection and reopen the bill.");
    } finally {
      setSaving(false);
    }
  }

  async function remove(id: string) {
    if (!confirm("Delete this record? This cannot be undone.")) return;
    const res = await fetch(`/api/transactions/${id}`, { method: "DELETE" }).catch(() => null);
    if (!res?.ok) { setError("Could not confirm deletion. Check your connection and reopen Bills."); return; }
    fetchBills();
  }

  return (
    <div className="space-y-6">
      <PageIntro
        id="bills"
        title="Bills and sales"
        summary="Check every purchase and sale. If a figure is wrong, edit it here. If the same bill was scanned twice, delete the extra copy so GST credit is not claimed twice."
        question="Which bills can I claim GST back on?"
        action={<div className="flex flex-wrap gap-2">
          <Link href="/scan" className="inline-flex h-10 items-center rounded-[10px] bg-[#F6B02A] px-4 text-[14px] font-semibold text-[#121212]">Scan a bill</Link>
          <Link href="/bills/new" className="inline-flex h-10 items-center rounded-[10px] border border-[#d9dcd8] px-4 text-[14px] font-medium">Add by hand</Link>
          <Link href="/invoices/create" className="inline-flex h-10 items-center rounded-[10px] border border-[#d9dcd8] px-4 text-[14px] font-medium">Make a sales bill</Link>
        </div>}
      />
      {error && <p role="alert" className="rounded-[12px] bg-[#fff1e8] px-4 py-3 text-[14px] text-[#9a3412]">{error}</p>}

      <div className="flex gap-1 rounded-[12px] bg-[#eceeeb] p-1">
        {([["EXPENSE", "Purchases"], ["INCOME", "Sales"]] as const).map(([value, label]) => (
          <button key={value} onClick={() => setTab(value)} className={`flex-1 rounded-[9px] py-2 text-[14px] font-medium ${tab === value ? "bg-white shadow-sm" : "text-[#5f635e]"}`}>{label}</button>
        ))}
      </div>

      <div className="grid gap-2 rounded-[10px] border border-[#e4e6e3] bg-white p-3 md:grid-cols-4">
        <Input label="Search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Invoice, name or GST number" />
        <label className="grid gap-1.5 text-[13px] font-medium">Month
          <select value={month} onChange={(e) => setMonth(e.target.value)} className="h-11 rounded-[10px] border border-[#e4e6e3] px-3">
            <option value="">Every month</option>
            {["January","February","March","April","May","June","July","August","September","October","November","December"].map((name, i) => <option key={name} value={i + 1}>{name}</option>)}
          </select>
        </label>
        <label className="grid gap-1.5 text-[13px] font-medium">Year
          <select value={year} onChange={(e) => setYear(e.target.value)} className="h-11 rounded-[10px] border border-[#e4e6e3] px-3">
            {years.map((y) => <option key={y}>{y}</option>)}
          </select>
        </label>
        <div className="flex items-end">
          <Button variant="secondary" onClick={() => { setFilterState(""); setFilterSupply(""); setFilterProduct(""); setFilterVendor(""); setQuery(""); setMonth(""); }}>Clear filters</Button>
        </div>
      </div>

      {loading ? <div className="h-24 animate-pulse rounded-[10px] bg-[#fff6df]" /> : error && !bills.length ? (
        <Button variant="secondary" onClick={fetchBills}>Try again</Button>
      ) : bills.length === 0 ? (
        <div className="rounded-[12px] bg-[#fff6df] p-8 text-center">
          <p className="text-[14px] text-[#5f635e]">{tab === "INCOME" ? "No sales recorded yet." : "No purchase bills yet."}</p>
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-[12px] text-[#7c817b]">{bills.length} {tab === "INCOME" ? "sale" : "bill"}{bills.length !== 1 ? "s" : ""}</p>
          {bills.map((bill) => (
            <div key={bill.id} className="overflow-hidden rounded-[10px] border border-[#e4e6e3] bg-white">
              <button onClick={() => setExpanded(expanded === bill.id ? null : bill.id)} className="flex w-full items-center justify-between p-3 text-left">
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-medium">{tab === "INCOME" ? (bill.buyerName || "Customer") : (bill.sellerName || "Unknown supplier")}</p>
                  <p className="text-[11px] text-[#7c817b]">{bill.invoiceNumber || "No invoice number"} · {bill.invoiceDate ? new Date(bill.invoiceDate).toLocaleDateString("en-IN") : "No date"}</p>
                </div>
                <div className="text-right">
                  <p className="text-[13px] font-semibold tabular-nums">{bill.grandTotal ? fmt(Number(bill.grandTotal)) : "—"}</p>
                  {bill.transactionDirection === "EXPENSE" && bill.itcEligible && <Badge variant="success">ITC</Badge>}
                </div>
              </button>
              {expanded === bill.id && (
                <form className="space-y-3 border-t border-[#e4e6e3] bg-[#fff6df]/30 p-3" onSubmit={(event) => { event.preventDefault(); void save(bill, new FormData(event.currentTarget)); }}>
                  {bill.hasOriginal && <a href={`/api/documents/${encodeURIComponent(bill.id)}/download`} className="text-xs font-medium text-[#8a5a00] underline">Download original</a>}
                  <div className="grid gap-2 md:grid-cols-2">
                    <Input name="invoiceNumber" label="Invoice number" defaultValue={bill.invoiceNumber || ""} />
                    <Input name="invoiceDate" label="Date" type="date" defaultValue={bill.invoiceDate ? bill.invoiceDate.slice(0, 10) : ""} />
                    <Input name="sellerName" label="Supplier name" defaultValue={bill.sellerName || ""} />
                    <Input name="sellerGstin" label="Supplier GST number" defaultValue={bill.sellerGstin || ""} />
                    <Input name="sellerState" label="Supplier state" defaultValue={bill.sellerState || ""} />
                    <Input name="buyerName" label="Customer name" defaultValue={bill.buyerName || ""} />
                    <Input name="buyerGstin" label="Customer GST number" defaultValue={bill.buyerGstin || ""} />
                    <Input name="buyerState" label="Customer state" defaultValue={bill.buyerState || ""} />
                    <Input name="buyerStateCode" label="Customer state code" defaultValue={bill.buyerStateCode || ""} />
                    {bill.transactionDirection === "INCOME" && <Input name="placeOfSupplyCode" label="Place of supply code" defaultValue={bill.placeOfSupplyCode || ""} hint="Leave blank to use the customer state." />}
                    <Input name="subtotal" label="Amount before GST" defaultValue={bill.subtotal || ""} />
                    <Input name="totalCgst" label="CGST" defaultValue={bill.totalCgst || ""} />
                    <Input name="totalSgst" label="SGST" defaultValue={bill.totalSgst || ""} />
                    <Input name="totalIgst" label="IGST" defaultValue={bill.totalIgst || ""} />
                    <Input name="totalCess" label="Cess" defaultValue={bill.totalCess || ""} />
                    <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" name="reverseCharge" defaultChecked={bill.reverseCharge} /> Reverse charge applies</label>
                    <Input name="grandTotal" label="Total" defaultValue={bill.grandTotal || ""} />
                    <label className="grid gap-1.5 text-[13px] font-medium">This is a
                      <select name="direction" defaultValue={bill.transactionDirection} className="h-11 rounded-[10px] border border-[#e4e6e3] px-3">
                        <option value="EXPENSE">Purchase bill</option>
                        <option value="INCOME">Sale I issued</option>
                      </select>
                    </label>
                    {bill.transactionDirection === "EXPENSE" && (
                      <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" name="itcEligible" defaultChecked={!!bill.itcEligible} /> Include in estimated credit, subject to GSTR-2B</label>
                    )}
                  </div>
                  {bill.lineItems.map((item, index) => {
                    const warning = gstRateWarning(Number(item.gstRatePercent || 0));
                    return (
                      <div key={item.id} className="grid gap-2 md:grid-cols-4">
                        <Input name={`desc-${index}`} label="Item" defaultValue={item.description || ""} />
                        <Input name={`hsn-${index}`} label="HSN/SAC" defaultValue={item.hsnCode || item.sacCode || ""} />
                        <Input name={`taxable-${index}`} label="Taxable value" defaultValue={item.taxableValue || ""} />
                        <Input name={`rate-${index}`} label="GST %" defaultValue={item.gstRatePercent || "0"} hint={warning || undefined} />
                        <input type="hidden" name={`qty-${index}`} value={item.quantity || "1"} />
                        {bill.lineItems.length > 1 && <>
                          <Input name={`cgst-${index}`} label="Item CGST" defaultValue={item.cgstAmount || ""} />
                          <Input name={`sgst-${index}`} label="Item SGST" defaultValue={item.sgstAmount || ""} />
                          <Input name={`igst-${index}`} label="Item IGST" defaultValue={item.igstAmount || ""} />
                          <Input name={`cess-${index}`} label="Item cess" defaultValue={item.cessAmount || ""} />
                        </>}
                      </div>
                    );
                  })}
                  <div className="flex flex-wrap gap-2">
                    <Button type="submit" disabled={saving}>{saving ? "Saving" : "Save changes"}</Button>
                    <Button type="button" variant="secondary" onClick={() => void remove(bill.id)}>Delete</Button>
                  </div>
                </form>
              )}
            </div>
          ))}
          {pages > 1 && (
            <nav aria-label="Bill pages" className="flex items-center justify-between gap-2">
              <Button variant="secondary" disabled={page === 1} onClick={() => setPagination({ filters, page: page - 1 })}>Previous</Button>
              <span aria-live="polite">Page {page} of {pages}</span>
              <Button variant="secondary" disabled={page === pages} onClick={() => setPagination({ filters, page: page + 1 })}>Next</Button>
            </nav>
          )}
        </div>
      )}
    </div>
  );
}
