"use client";

import { useState, useRef } from "react";
import { Badge, Button } from "@/components/ui";
import Link from "next/link";

type State = "idle" | "dragging" | "uploading" | "processing" | "done" | "error";

async function scanBill(file: File) {
  const form = new FormData();
  form.append("file", file);
  const response = await fetch("/api/extract", { method: "POST", body: form });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new Error(data?.error || "Could not process the bill");
  return data;
}

export default function ScanPage() {
  const [state, setState] = useState<State>("idle");
  const [result, setResult] = useState<any>(null);
  const [batch, setBatch] = useState<{ saved: number; needsReview: number; failed: number } | null>(null);
  const [error, setError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const handleFile = async (file: File) => {
    if (!file.type.startsWith("image/") && file.type !== "application/pdf") {
      setError("Please upload an image or PDF");
      return;
    }

    setState("uploading");
    setError("");

    try {
      setState("processing");
      const data = await scanBill(file);
      setResult(data);
      setState("done");
    } catch (e: any) {
      setError(e.message || "Something went wrong");
      setState("error");
    }
  };

  const handleMultiple = async (files: File[]) => {
    setState("processing");
    setError("");
    const summary = { saved: 0, needsReview: 0, failed: 0 };
    for (const file of files) {
      try {
        const data = await scanBill(file);
        if (data.needsReview) summary.needsReview++;
        else summary.saved++;
      } catch {
        summary.failed++;
      }
    }
    setBatch(summary);
    setState("done");
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    if (state === "uploading" || state === "processing" || state === "done") return;
    setState("idle");
    const files = Array.from(e.dataTransfer.files);
    if (files.length === 1) handleFile(files[0]);
    else if (files.length > 1) handleMultiple(files);
  };

  const reset = () => {
    setState("idle");
    setResult(null);
    setBatch(null);
    setError("");
  };

  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between">
        <h1 className="text-[22px] font-semibold text-[#1a1a2e]">Scan Bill</h1>
        {state === "done" && <Button onClick={reset}>Scan Another</Button>}
      </div>

      {/* Upload Area */}
      {state !== "done" && (
        <div
          onDragOver={(e) => { e.preventDefault(); if (state === "idle") setState("dragging"); }}
          onDragLeave={() => { if (state === "dragging") setState("idle"); }}
          onDrop={handleDrop}
          onClick={() => { if (state !== "uploading" && state !== "processing") fileRef.current?.click(); }}
          className={`border-2 border-dashed rounded-[16px] p-12 text-center cursor-pointer transition-colors ${
            state === "dragging" ? "border-[#3b5bdb] bg-[#d6e4ff]/30" : "border-[#94a3b8] bg-[#eef2fb]"
          }`}
        >
          <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,application/pdf" multiple className="hidden" onChange={(e) => {
            const files = Array.from(e.target.files || []);
            e.target.value = "";
            if (files.length === 1) handleFile(files[0]);
            else if (files.length > 1) handleMultiple(files);
          }} />

          {state === "idle" || state === "dragging" || state === "error" ? (
            <>
              <div className="text-[32px] mb-3">📄</div>
              <p className="text-[16px] font-semibold text-[#1a1a2e]">Drop bills or tap to upload</p>
              <p className="text-[13px] text-[#94a3b8] mt-1">Supports images and PDFs • Select multiple files</p>
            </>
          ) : (
            <>
              <div className="w-8 h-8 border-2 border-[#3b5bdb] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
              <p className="text-[14px] font-medium text-[#1a1a2e]">
                {state === "uploading" ? "Uploading…" : "Reading document…"}
              </p>
            </>
          )}
        </div>
      )}
      {state !== "done" && (
        <p className="text-xs text-slate-600">
          When AI extraction is enabled, Go2GST sends the bill image or PDF text to GroqCloud. Groq stores any retained customer data in the United States.{" "}
          <a className="underline" href="https://console.groq.com/docs/your-data" rel="noreferrer" target="_blank">Groq data controls</a>
        </p>
      )}

      {error && (
        <div className="bg-[#fde8e8] border border-[#ef4444]/20 rounded-[10px] p-3">
          <p className="text-[13px] text-[#ef4444]">{error}</p>
          <button onClick={reset} className="text-[12px] text-[#ef4444] underline mt-1">Try again</button>
        </div>
      )}

      {/* Result */}
      {state === "done" && batch && (
        <p role="status" className="rounded-lg border border-slate-200 p-4 text-sm">
          {batch.saved} bills saved, {batch.needsReview} documents need review, {batch.failed} uploads failed.
        </p>
      )}
      {state === "done" && result?.needsReview && (
        <div role="status" className="rounded-lg border border-slate-200 p-4 text-sm">
          <p className="font-semibold">Document needs review</p>
          <p>Go2GST saved the extracted text to your account. Your bill totals and tax reports are unchanged.</p>
        </div>
      )}
      {state === "done" && result && !result.needsReview && (
        <div className="space-y-4">
          {/* Confidence & Warnings */}
          <div className="flex items-center gap-2 flex-wrap">
            <Badge variant={result.pipeline.decision.confidence > 0.8 ? "success" : "warning"}>
              {Math.round(result.pipeline.decision.confidence * 100)}% confidence
            </Badge>
            <Badge variant={result.pipeline.decision.itc_eligible ? "success" : "muted"}>
              {result.pipeline.decision.itc_eligible ? "ITC Eligible" : "No ITC"}
            </Badge>
            <Badge variant="info">{result.pipeline.classification.document_type.replace(/_/g, " ")}</Badge>
            {result.pipeline.appliedRules.length > 0 && (
              <Badge variant="info">{result.pipeline.appliedRules.length} rule(s) applied</Badge>
            )}
          </div>

          {result.pipeline.validation.warnings.length > 0 && (
            <div className="bg-[#fef9c3] border border-[#f59e0b]/20 rounded-[10px] p-3">
              <p className="text-[12px] font-medium text-[#a16207] mb-1">Warnings:</p>
              {result.pipeline.validation.warnings.map((w: string, i: number) => (
                <p key={i} className="text-[11px] text-[#a16207]">• {w}</p>
              ))}
            </div>
          )}

          {/* Transaction Summary */}
          <div className="bg-[#fcfcfc] border border-[#e2e8f0] rounded-[12px] p-4 space-y-3">
            <div className="flex justify-between items-start">
              <div>
                <p className="text-[15px] font-semibold text-[#1a1a2e]">{result.transaction.sellerName || "Unknown Seller"}</p>
                <p className="text-[11px] text-[#94a3b8] font-mono">{result.transaction.sellerGstin || "No GSTIN"}</p>
              </div>
              <div className="text-right">
                <p className="text-[18px] font-bold text-[#1a1a2e] tabular-nums">
                  ₹{Number(result.transaction.grandTotal || 0).toLocaleString("en-IN")}
                </p>
                <p className="text-[11px] text-[#94a3b8]">{result.transaction.invoiceNumber || ""}</p>
              </div>
            </div>

            {/* Line Items */}
            {result.transaction.lineItems?.length > 0 && (
              <table className="w-full text-[11px] mt-2">
                <thead><tr className="text-[#94a3b8] border-b border-[#e2e8f0]">
                  <th className="text-left py-1">Item</th><th className="text-right">HSN</th><th className="text-right">Amount</th><th className="text-right">GST</th>
                </tr></thead>
                <tbody>
                  {result.transaction.lineItems.map((li: any) => (
                    <tr key={li.id} className="border-b border-[#e2e8f0]/50">
                      <td className="py-1 text-[#1a1a2e] max-w-[150px] truncate">{li.description || "—"}</td>
                      <td className="text-right text-[#4a5568] font-mono">{li.hsnCode || li.sacCode || "—"}</td>
                      <td className="text-right tabular-nums">₹{Number(li.taxableValue || 0).toLocaleString("en-IN")}</td>
                      <td className="text-right tabular-nums">₹{(Number(li.cgstAmount || 0) + Number(li.sgstAmount || 0) + Number(li.igstAmount || 0)).toLocaleString("en-IN")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            <div className="flex justify-between pt-2 border-t border-[#e2e8f0]">
              <span className="text-[12px] text-[#94a3b8]">Total Tax</span>
              <span className="text-[13px] font-semibold tabular-nums">₹{Number(result.transaction.totalTax || 0).toLocaleString("en-IN")}</span>
            </div>
          </div>

          {/* Tax Intelligence Insights */}
          {result.insights?.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-[13px] font-semibold text-[#1a1a2e] flex items-center gap-1.5">
                <span>💡</span> Tax-Saving Insights
              </h3>
              {result.insights.map((insight: any, i: number) => (
                <div key={i} className={`rounded-[10px] p-3 border ${
                  insight.severity === "high" ? "bg-[#fde8e8]/50 border-[#ef4444]/20" :
                  insight.severity === "medium" ? "bg-[#fef9c3]/50 border-[#f59e0b]/20" :
                  "bg-[#eef2fb] border-[#e2e8f0]"
                }`}>
                  <div className="flex items-start justify-between gap-2">
                    <p className={`text-[13px] font-semibold ${
                      insight.severity === "high" ? "text-[#ef4444]" :
                      insight.severity === "medium" ? "text-[#a16207]" : "text-[#3b5bdb]"
                    }`}>{insight.title}</p>
                    {insight.savingsAmount > 0 && (
                      <span className="text-[11px] font-bold text-[#22c55e] whitespace-nowrap bg-[#22c55e]/10 px-1.5 py-0.5 rounded">save ₹{Math.round(insight.savingsAmount).toLocaleString("en-IN")}</span>
                    )}
                  </div>
                  <p className="text-[12px] text-[#4a5568] mt-1">{insight.explanation}</p>
                  <p className="text-[11px] text-[#3b5bdb] font-medium mt-1.5">→ {insight.action}</p>
                </div>
              ))}
            </div>
          )}

          <div className="flex gap-2">
            <Link href="/bills" className="flex-1 h-[36px] bg-[#eef2fb] text-[#3b5bdb] text-[13px] font-medium rounded-[8px] inline-flex items-center justify-center">
              View in Bills
            </Link>
            <Link href="/dashboard" className="flex-1 h-[36px] bg-[#3b5bdb] text-white text-[13px] font-medium rounded-[8px] inline-flex items-center justify-center">
              Dashboard
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
