"use client";

import { useState, useRef } from "react";
import { Button, Badge } from "@/components/ui";
import { IconTile } from "@/components/ui/icon-tile";
import { PageIntro } from "@/components/page-intro";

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
      <PageIntro
        id="import"
        title="Bring in old records"
        summary="Already keep accounts in Tally, Excel or another app? Upload the file and your old bills move into Go2GST, so you do not type them again."
        steps={[
          "Export your data from Tally, Excel or your bank as a file.",
          "Drop the file in the box below.",
          "Check the count of bills added and skipped. Skipped ones are usually duplicates.",
        ]}
        question="How do I export my data from Tally?"
      />

      {/* Supported Formats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
        {[
          { name: "Tally XML", desc: "Day Book / Ledger export", ext: ".xml" },
          { name: "CSV", desc: "Any accounting CSV", ext: ".csv" },
          { name: "GSTR-2B JSON", desc: "From GST Portal", ext: ".json" },
          { name: "Bank CSV", desc: "Bank statement export", ext: ".csv" },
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
        onClick={() => fileRef.current?.click()}
        className="border-2 border-dashed border-[#7c817b] rounded-[14px] p-10 text-center cursor-pointer hover:border-[#121212] hover:bg-[#fff6df]/30 transition-colors"
      >
        <input ref={fileRef} type="file" accept=".csv,.xml,.json" className="hidden" onChange={(e) => e.target.files?.[0] && handleUpload(e.target.files[0])} />
        {uploading ? (
          <>
            <div className="w-8 h-8 border-2 border-[#F6B02A] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
            <p className="text-[14px] font-medium text-[#121212]">Importing transactions...</p>
          </>
        ) : (
          <>
            <IconTile name="folder" size={52} className="mx-auto mb-3" />
            <p className="text-[15px] font-semibold text-[#121212]">Drop your file or tap to upload</p>
            <p className="text-[12px] text-[#7c817b] mt-1">Tally XML, CSV, GSTR JSON supported</p>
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
          <p className="text-[15px] font-semibold text-[#1e7f4f]">Import Complete</p>
          <div className="grid grid-cols-3 gap-3 mt-3">
            <div className="text-center">
              <p className="text-[20px] font-bold text-[#121212]">{result.imported}</p>
              <p className="text-[10px] text-[#7c817b]">Imported</p>
            </div>
            <div className="text-center">
              <p className="text-[20px] font-bold text-[#7c817b]">{result.total - result.imported}</p>
              <p className="text-[10px] text-[#7c817b]">Skipped</p>
            </div>
            <div className="text-center">
              <Badge variant="muted">{result.format}</Badge>
            </div>
          </div>
          {result.errors.length > 0 && (
            <p className="text-[11px] text-[#b45309] mt-2">{result.errors.length} warnings during import</p>
          )}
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
        <p className="text-[13px] font-semibold text-[#121212] mt-3">How to download GSTR-2B</p>
        <ol className="text-[11px] text-[#5f635e] space-y-1 list-decimal list-inside">
          <li>Login to gst.gov.in → Returns → GSTR-2B</li>
          <li>Select period → Download → JSON format</li>
          <li>Upload the downloaded file here</li>
        </ol>
      </div>
    </div>
  );
}
