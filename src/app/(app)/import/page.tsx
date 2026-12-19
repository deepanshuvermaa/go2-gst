"use client";

import { useState, useRef } from "react";
import { Button, Badge } from "@/components/ui";
import { IconTile } from "@/components/ui/icon-tile";
import { PageIntro } from "@/components/page-intro";

export default function ImportPage() {
  const [uploading, setUploading] = useState(false);
  const [result, setResult] = useState<{ imported: number; skipped: number; failed: number; format: string; errors: string[]; warnings: string[] } | null>(null);
  const [error, setError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const handleUpload = async (file: File) => {
    if (uploading) return;
    setUploading(true);
    setError("");
    setResult(null);

    const formData = new FormData();
    formData.append("file", file);

    try {
      const res = await fetch("/api/import", { method: "POST", body: formData });
      const data = await res.json();
      if (!res.ok) throw new Error(data.details?.slice(0, 5).join(" ") || data.error || "Import failed");
      setResult(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Import failed");
    }
    setUploading(false);
  };

  return (
    <div className="space-y-5">
      <PageIntro
        id="import"
        title="Bring in old records"
        summary="Already keep accounts in Tally or a spreadsheet? Upload a CSV or Tally XML and your old sales and purchase bills move into Go2GST."
        steps={[
          "Export Tally XML or use CSV columns: date, invoice, type, party, gstin, amount, cgst, sgst, igst, pos, hsn. Amount is before tax.",
          "Use Sale or Purchase for type. Without a type, rows are purchases. For other-state sales without a customer GSTIN, enter the place-of-supply state code in pos.",
          "Drop the file in the box below.",
          "Check the count of bills added and skipped. Skipped rows are usually duplicates or unreadable dates.",
        ]}
        question="How do I export my data from Tally?"
      />

      {/* Supported Formats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
        {[
          { name: "Tally XML", desc: "Sales and purchase vouchers", ext: ".xml" },
          { name: "CSV", desc: "Accounting export with dates and amounts", ext: ".csv" },
          { name: "GSTR-2B", desc: "Upload on Find missing credit", ext: "not here" },
          { name: "Bank CSV", desc: "Upload on Bank statements", ext: "not here" },
        ].map((f) => (
          <div key={f.name} className="bg-[#ffffff] border border-[#e4e6e3] rounded-[10px] p-3">
            <p className="text-[12px] font-semibold text-[#121212]">{f.name}</p>
            <p className="text-[10px] text-[#7c817b]">{f.desc}</p>
            <p className="text-[10px] text-[#8a5a00] font-mono mt-0.5">{f.ext}</p>
          </div>
        ))}
      </div>

      {/* Upload Area */}
      <div
        role="button"
        tabIndex={0}
        onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); fileRef.current?.click(); } }}
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => { event.preventDefault(); const file = event.dataTransfer.files[0]; if (file) void handleUpload(file); }}
        onClick={() => fileRef.current?.click()}
        className="border-2 border-dashed border-[#7c817b] rounded-[14px] p-10 text-center cursor-pointer hover:border-[#121212] hover:bg-[#fff6df]/30 transition-colors"
      >
        <input ref={fileRef} type="file" disabled={uploading} accept=".csv,.xml,.json" className="hidden" onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) void handleUpload(file); }} />
        {uploading ? (
          <>
            <div className="w-8 h-8 border-2 border-[#F6B02A] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
            <p className="text-[14px] font-medium text-[#121212]">Importing transactions...</p>
          </>
        ) : (
          <>
            <IconTile name="folder" size={52} className="mx-auto mb-3" />
            <p className="text-[15px] font-semibold text-[#121212]">Drop your file or tap to upload</p>
            <p className="text-[12px] text-[#7c817b] mt-1">Tally XML or CSV. Excel, bank files and GSTR-2B are not imported here.</p>
          </>
        )}
      </div>

      {error && (
        <div className="bg-[#fde8e8] border border-[#c2410c]/20 rounded-[10px] p-3">
          <p className="text-[13px] text-[#c2410c]">{error}</p>
        </div>
      )}

      {result && (
        <div className="bg-[#1e7f4f]/5 border border-[#1e7f4f]/20 rounded-[12px] p-4">
          <p role="status" className="text-[15px] font-semibold">{result.failed || result.warnings.length ? "Import needs review" : "Import complete"}</p>
          <div className="grid grid-cols-3 gap-3 mt-3">
            <div className="text-center">
              <p className="text-[20px] font-bold text-[#121212]">{result.imported}</p>
              <p className="text-[10px] text-[#7c817b]">Imported</p>
            </div>
            <div className="text-center">
              <p className="text-[20px] font-bold text-[#7c817b]">{(result.skipped || 0) + (result.failed || 0)}</p>
              <p className="text-[10px] text-[#7c817b]">Skipped</p>
            </div>
            <div className="text-center">
              <Badge variant="muted">{result.format}</Badge>
            </div>
          </div>
          <ul className="mt-2 max-h-56 overflow-y-auto text-[13px] text-[#92400e]">
            {[...result.errors, ...result.warnings].map((message, index) => <li key={index}>{message}</li>)}
          </ul>
        </div>
      )}

      {/* Instructions */}
      <div className="bg-[#fff6df] rounded-[12px] p-4 space-y-2">
        <p className="text-[13px] font-semibold text-[#121212]">How to export from Tally</p>
        <ol className="text-[11px] text-[#5f635e] space-y-1 list-decimal list-inside">
          <li>Open Tally → Gateway of Tally → Display → Day Book</li>
          <li>Press Alt+E → Export → XML format</li>
          <li>Save the file and upload here</li>
        </ol>
        <p className="text-[13px] font-semibold text-[#121212] mt-3">GSTR-2B and bank files</p>
        <p className="text-[11px] text-[#5f635e]">Upload GSTR-2B on Find missing credit, and bank statements on Bank statements. Those files are not turned into bills here.</p>
      </div>
    </div>
  );
}
