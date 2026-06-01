"use client";

import { useState } from "react";
import { Button, Badge } from "@/components/ui";

interface ReconEntry { gstin: string; invoiceNo: string; date: string; taxable: number; igst: number; cgst: number; sgst: number; status: "matched" | "mismatch" | "missing_in_books" | "missing_in_2b" }

const MOCK_RECON: ReconEntry[] = [
  { gstin: "27AABCU9603R1ZX", invoiceNo: "SGE/2024/0187", date: "15-11-2024", taxable: 85500, igst: 15390, cgst: 0, sgst: 0, status: "matched" },
  { gstin: "06AARCA1234B1Z5", invoiceNo: "AIR/NOV/001", date: "10-11-2024", taxable: 1000, igst: 0, cgst: 90, sgst: 90, status: "matched" },
  { gstin: "29AABCS1234C1Z8", invoiceNo: "SWG/44521", date: "08-11-2024", taxable: 848, igst: 0, cgst: 21, sgst: 21, status: "mismatch" },
  { gstin: "33AADCM1234F1Z9", invoiceNo: "MFG/2024/992", date: "03-11-2024", taxable: 45000, igst: 8100, cgst: 0, sgst: 0, status: "missing_in_books" },
  { gstin: "27AABCU1234D1Z2", invoiceNo: "UBER/7892", date: "07-11-2024", taxable: 324, igst: 0, cgst: 8, sgst: 8, status: "missing_in_2b" },
];

export default function ReconciliationPage() {
  const [data, setData] = useState<ReconEntry[] | null>(null);
  const [uploading, setUploading] = useState(false);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    // Simulate processing
    await new Promise((r) => setTimeout(r, 1500));
    setData(MOCK_RECON);
    setUploading(false);
  };

  const stats = data ? {
    total: data.length,
    matched: data.filter((d) => d.status === "matched").length,
    mismatch: data.filter((d) => d.status === "mismatch").length,
    missingBooks: data.filter((d) => d.status === "missing_in_books").length,
    missing2B: data.filter((d) => d.status === "missing_in_2b").length,
  } : null;

  const statusLabel = { matched: "Matched", mismatch: "Amount Mismatch", missing_in_books: "Missing in Books", missing_in_2b: "Missing in 2B" };
  const statusVariant = { matched: "success" as const, mismatch: "warning" as const, missing_in_books: "error" as const, missing_in_2b: "primary" as const };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-[var(--font-heading)] text-[24px] font-semibold text-[#1a1a2e]">GSTR-2B Reconciliation</h1>
        <p className="text-[13px] text-[#94a3b8] mt-1">Match supplier-filed data against your purchase register</p>
      </div>

      {!data ? (
        <div className="rounded-[16px] border-2 border-dashed border-[#e2e8f0] p-12 text-center">
          <div className="w-14 h-14 mx-auto rounded-[14px] bg-[#eef2fb] border border-[#d6e4ff] flex items-center justify-center mb-4">
            <span className="text-[24px]">📋</span>
          </div>
          <p className="text-[15px] font-medium text-[#1a1a2e]">Upload GSTR-2B JSON</p>
          <p className="text-[13px] text-[#94a3b8] mt-1">Download from GST portal → Returns → GSTR-2B → Download JSON</p>
          <label className="inline-flex items-center h-[44px] px-5 bg-[#3b5bdb] text-white text-[13px] font-medium rounded-[10px] mt-5 cursor-pointer hover:bg-[#4c6ef5] transition-colors">
            {uploading ? "Processing..." : "Upload GSTR-2B JSON"}
            <input type="file" accept=".json" className="hidden" onChange={handleUpload} />
          </label>
        </div>
      ) : (
        <>
          {/* Summary */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-[12px] bg-[#22c55e]/5 border border-[#22c55e]/20 p-4 text-center">
              <p className="text-[22px] font-semibold text-[#22c55e]">{stats!.matched}</p>
              <p className="text-[11px] text-[#4a5568] mt-1">Matched</p>
            </div>
            <div className="rounded-[12px] bg-[#f59e0b]/5 border border-[#f59e0b]/20 p-4 text-center">
              <p className="text-[22px] font-semibold text-[#f59e0b]">{stats!.mismatch}</p>
              <p className="text-[11px] text-[#4a5568] mt-1">Mismatch</p>
            </div>
            <div className="rounded-[12px] bg-[#ef4444]/5 border border-[#ef4444]/20 p-4 text-center">
              <p className="text-[22px] font-semibold text-[#ef4444]">{stats!.missingBooks}</p>
              <p className="text-[11px] text-[#4a5568] mt-1">Missing in Books</p>
            </div>
            <div className="rounded-[12px] bg-[#3b5bdb]/5 border border-[#3b5bdb]/20 p-4 text-center">
              <p className="text-[22px] font-semibold text-[#3b5bdb]">{stats!.missing2B}</p>
              <p className="text-[11px] text-[#4a5568] mt-1">Missing in 2B</p>
            </div>
          </div>

          {/* Table */}
          <div className="rounded-[14px] border border-[#e2e8f0] overflow-hidden">
            <table className="w-full text-[12px]">
              <thead><tr className="bg-[#eef2fb] border-b border-[#e2e8f0]"><th className="text-left py-2.5 px-3 font-medium text-[#4a5568]">Supplier GSTIN</th><th className="text-left py-2.5 px-3 font-medium text-[#4a5568]">Invoice</th><th className="text-right py-2.5 px-3 font-medium text-[#4a5568]">Taxable</th><th className="text-right py-2.5 px-3 font-medium text-[#4a5568]">Tax</th><th className="text-center py-2.5 px-3 font-medium text-[#4a5568]">Status</th></tr></thead>
              <tbody>
                {data.map((row, i) => (
                  <tr key={i} className="border-b border-[#e2e8f0] last:border-0 hover:bg-[#eef2fb]/50">
                    <td className="py-2.5 px-3 font-[var(--font-mono)] text-[11px] text-[#1a1a2e]">{row.gstin}</td>
                    <td className="py-2.5 px-3"><span className="text-[#1a1a2e]">{row.invoiceNo}</span><br /><span className="text-[10px] text-[#94a3b8]">{row.date}</span></td>
                    <td className="py-2.5 px-3 text-right tabular-nums text-[#1a1a2e]">₹{row.taxable.toLocaleString("en-IN")}</td>
                    <td className="py-2.5 px-3 text-right tabular-nums text-[#1a1a2e]">₹{(row.igst + row.cgst + row.sgst).toLocaleString("en-IN")}</td>
                    <td className="py-2.5 px-3 text-center"><Badge variant={statusVariant[row.status]}>{statusLabel[row.status]}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex gap-3">
            <Button variant="secondary" onClick={() => setData(null)}>Upload New</Button>
            <Button variant="primary">Export Mismatch Report</Button>
          </div>
        </>
      )}
    </div>
  );
}
