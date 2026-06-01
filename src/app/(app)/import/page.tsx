"use client";

import { useState, useRef } from "react";
import { Button, Badge } from "@/components/ui";

export default function ImportPage() {
  const [uploading, setUploading] = useState(false);
  const [result, setResult] = useState<any>(null);
  const [error, setError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const handleUpload = async (file: File) => {
    setUploading(true);
    setError("");
    setResult(null);

    const formData = new FormData();
    formData.append("file", file);

    try {
      const res = await fetch("/api/import", { method: "POST", body: formData });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Import failed");
      setResult(data);
    } catch (e: any) {
      setError(e.message);
    }
    setUploading(false);
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-[22px] font-semibold text-[#1a1a2e]">Import Data</h1>
        <p className="text-[12px] text-[#94a3b8] mt-0.5">Import your existing accounting data from Tally, CSV, Excel, or GST Portal exports.</p>
      </div>

      {/* Supported Formats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
        {[
          { name: "Tally XML", desc: "Day Book / Ledger export", ext: ".xml" },
          { name: "CSV", desc: "Any accounting CSV", ext: ".csv" },
          { name: "GSTR-2B JSON", desc: "From GST Portal", ext: ".json" },
          { name: "Bank CSV", desc: "Bank statement export", ext: ".csv" },
        ].map((f) => (
          <div key={f.name} className="bg-[#fcfcfc] border border-[#e2e8f0] rounded-[10px] p-3">
            <p className="text-[12px] font-semibold text-[#1a1a2e]">{f.name}</p>
            <p className="text-[10px] text-[#94a3b8]">{f.desc}</p>
            <p className="text-[10px] text-[#3b5bdb] font-mono mt-0.5">{f.ext}</p>
          </div>
        ))}
      </div>

      {/* Upload Area */}
      <div
        onClick={() => fileRef.current?.click()}
        className="border-2 border-dashed border-[#94a3b8] rounded-[14px] p-10 text-center cursor-pointer hover:border-[#3b5bdb] hover:bg-[#eef2fb]/30 transition-colors"
      >
        <input ref={fileRef} type="file" accept=".csv,.xml,.json,.xlsx" className="hidden" onChange={(e) => e.target.files?.[0] && handleUpload(e.target.files[0])} />
        {uploading ? (
          <>
            <div className="w-8 h-8 border-2 border-[#3b5bdb] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
            <p className="text-[14px] font-medium text-[#1a1a2e]">Importing transactions...</p>
          </>
        ) : (
          <>
            <p className="text-[28px] mb-2">📂</p>
            <p className="text-[15px] font-semibold text-[#1a1a2e]">Drop your file or tap to upload</p>
            <p className="text-[12px] text-[#94a3b8] mt-1">Tally XML, CSV, GSTR JSON supported</p>
          </>
        )}
      </div>

      {error && (
        <div className="bg-[#fde8e8] border border-[#ef4444]/20 rounded-[10px] p-3">
          <p className="text-[13px] text-[#ef4444]">{error}</p>
        </div>
      )}

      {result && (
        <div className="bg-[#22c55e]/5 border border-[#22c55e]/20 rounded-[12px] p-4">
          <p className="text-[15px] font-semibold text-[#22c55e]">✓ Import Complete</p>
          <div className="grid grid-cols-3 gap-3 mt-3">
            <div className="text-center">
              <p className="text-[20px] font-bold text-[#1a1a2e]">{result.imported}</p>
              <p className="text-[10px] text-[#94a3b8]">Imported</p>
            </div>
            <div className="text-center">
              <p className="text-[20px] font-bold text-[#94a3b8]">{result.total - result.imported}</p>
              <p className="text-[10px] text-[#94a3b8]">Skipped</p>
            </div>
            <div className="text-center">
              <Badge variant="muted">{result.format}</Badge>
            </div>
          </div>
          {result.errors.length > 0 && (
            <p className="text-[11px] text-[#f59e0b] mt-2">{result.errors.length} warnings during import</p>
          )}
        </div>
      )}

      {/* Instructions */}
      <div className="bg-[#eef2fb] rounded-[12px] p-4 space-y-2">
        <p className="text-[13px] font-semibold text-[#1a1a2e]">How to export from Tally</p>
        <ol className="text-[11px] text-[#4a5568] space-y-1 list-decimal list-inside">
          <li>Open Tally → Gateway of Tally → Display → Day Book</li>
          <li>Press Alt+E → Export → XML format</li>
          <li>Save the file and upload here</li>
        </ol>
        <p className="text-[13px] font-semibold text-[#1a1a2e] mt-3">How to download GSTR-2B</p>
        <ol className="text-[11px] text-[#4a5568] space-y-1 list-decimal list-inside">
          <li>Login to gst.gov.in → Returns → GSTR-2B</li>
          <li>Select period → Download → JSON format</li>
          <li>Upload the downloaded file here</li>
        </ol>
      </div>
    </div>
  );
}
