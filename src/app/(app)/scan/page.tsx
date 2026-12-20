"use client";

import { useState, useRef } from "react";
import { Badge, Button } from "@/components/ui";
import Link from "next/link";
import { IconTile } from "@/components/ui/icon-tile";
import { PageIntro } from "@/components/page-intro";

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
  const cameraRef = useRef<HTMLInputElement>(null);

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
    let lastError = "";
    for (const file of files) {
      try {
        const data = await scanBill(file);
        summary.saved++;
        if (data.pipeline?.validation?.warnings?.length) summary.needsReview++;
      } catch (error) {
        summary.failed++;
        lastError = error instanceof Error ? error.message : "Could not process the bill";
      }
    }
    if (summary.failed && lastError) setError(lastError);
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
      <PageIntro
        id="scan"
        title="Scan a bill"
        summary="Take a photo of any purchase bill, or upload a PDF. We read the supplier, the items and the GST, and save it. You can scan many bills at once."
        steps={[
          "Lay the bill flat in good light, with all four corners visible.",
          "Tap the box below and take a photo, or choose files from your phone.",
          "Check what we read. If something is wrong, or this is a sale you issued, fix it on the Bills page.",
        ]}
        question="Which bills should I scan for GST?"
        action={<>{state === "done" && <Button onClick={reset}>Scan another bill</Button>}</>}
      />

      {/* Upload Area */}
      {state !== "done" && (
        <div
          onDragOver={(e) => { e.preventDefault(); if (state === "idle") setState("dragging"); }}
          onDragLeave={() => { if (state === "dragging") setState("idle"); }}
          onDrop={handleDrop}
          onClick={() => { if (state !== "uploading" && state !== "processing") fileRef.current?.click(); }}
          className={`border-2 border-dashed rounded-[16px] p-12 text-center cursor-pointer transition-colors ${
            state === "dragging" ? "border-[#F6B02A] bg-[#fde7b8]/30" : "border-[#7c817b] bg-[#fff6df]"
          }`}
        >
          <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,application/pdf" multiple className="hidden" onChange={(e) => {
            const files = Array.from(e.target.files || []);
            e.target.value = "";
            if (files.length === 1) handleFile(files[0]);
            else if (files.length > 1) handleMultiple(files);
          }} />
          <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) void handleFile(file);
          }} />

          {state === "idle" || state === "dragging" || state === "error" ? (
            <>
              <IconTile name="scan" size={56} className="mx-auto mb-3" />
              <p className="text-[16px] font-semibold text-[#121212]">Tap to take a photo or choose bills</p>
              <p className="text-[13px] text-[#7c817b] mt-1">Photos or PDFs. You can choose several at once.</p>
              <button type="button" className="mt-4 rounded-[10px] bg-[#121212] px-4 py-2.5 text-[14px] font-medium text-white" onClick={(event) => { event.stopPropagation(); cameraRef.current?.click(); }}>
                Take a photo
              </button>
            </>
          ) : (
            <>
              <div className="w-8 h-8 border-2 border-[#F6B02A] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
              <p className="text-[14px] font-medium text-[#121212]">
                {state === "uploading" ? "Uploading…" : "Reading document…"}
              </p>
            </>
          )}
        </div>
      )}
      {state !== "done" && (
        <p className="text-xs text-slate-600">
          AI reading sends your bill image or PDF text to your selected provider or a shared provider, which may process it outside India.{" "}
          <a className="underline" href="/settings#ai-key">Check providers and backup settings</a>
        </p>
      )}

      {error && (
        <div className="bg-[#fde8e8] border border-[#c2410c]/20 rounded-[10px] p-3">
          <p className="text-[13px] text-[#c2410c]">{error}</p>
          <button onClick={reset} className="text-[12px] text-[#c2410c] underline mt-1">Try again</button>
        </div>
      )}

      {/* Result */}
      {state === "done" && batch && (
        <p role="status" className="rounded-lg border border-slate-200 p-4 text-sm">
          {batch.saved} bills saved ({batch.needsReview} need review), {batch.failed} uploads failed.
        </p>
      )}
      {(state === "error" || !!batch?.failed) && (
        <p className="text-[14px] text-[#5f635e]">
          You can <Link href="/bills/new" className="font-medium text-[#8a5a00] underline">add this bill by hand</Link> instead.
        </p>
      )}
      {state === "done" && result && (
        <div className="space-y-4">
          {/* Confidence & Warnings */}
          <div className="flex items-center gap-2 flex-wrap">
            <Badge variant={result.pipeline.validation.valid ? "success" : "warning"}>
              {result.pipeline.validation.valid ? "Saved · check against original" : "Saved · needs review"}
            </Badge>
            <Badge variant="muted">
              {result.transaction.transactionDirection === "INCOME" ? "Sale" : result.transaction.itcEligible ? "Check credit against GSTR-2B" : "No estimated credit"}
            </Badge>
            <Badge variant="info">{result.pipeline.classification.document_type.replace(/_/g, " ")}</Badge>
            {result.pipeline.appliedRules.length > 0 && (
              <Badge variant="info">{result.pipeline.appliedRules.length} rule(s) applied</Badge>
            )}
          </div>

          {result.pipeline.validation.warnings.length > 0 && (
            <div className="bg-[#fef9c3] border border-[#b45309]/20 rounded-[10px] p-3">
              <p className="text-[12px] font-medium text-[#a16207] mb-1">Please check:</p>
              {result.pipeline.validation.warnings.map((w: string, i: number) => (
                <p key={i} className="text-[11px] text-[#a16207]">• {w}</p>
              ))}
            </div>
          )}

          {/* Transaction Summary */}
          <div className="bg-[#ffffff] border border-[#e4e6e3] rounded-[12px] p-4 space-y-3">
            <div className="flex justify-between items-start">
              <div>
                <p className="text-[15px] font-semibold text-[#121212]">{result.transaction.sellerName || "Supplier name not found"}</p>
                <p className="text-[11px] text-[#7c817b] font-mono">{result.transaction.sellerGstin || "No GST number"}</p>
              </div>
              <div className="text-right">
                <p className="text-[18px] font-bold text-[#121212] tabular-nums">
                  ₹{Number(result.transaction.grandTotal || 0).toLocaleString("en-IN")}
                </p>
                <p className="text-[11px] text-[#7c817b]">{result.transaction.invoiceNumber || ""}</p>
              </div>
            </div>

            {/* Line Items */}
            {result.transaction.lineItems?.length > 0 && (
              <table className="w-full text-[11px] mt-2">
                <thead><tr className="text-[#7c817b] border-b border-[#e4e6e3]">
                  <th className="text-left py-1">Item</th><th className="text-right">HSN</th><th className="text-right">Amount</th><th className="text-right">GST</th>
                </tr></thead>
                <tbody>
                  {result.transaction.lineItems.map((li: any) => (
                    <tr key={li.id} className="border-b border-[#e4e6e3]/50">
                      <td className="py-1 text-[#121212] max-w-[150px] truncate">{li.description || "—"}</td>
                      <td className="text-right text-[#5f635e] font-mono">{li.hsnCode || li.sacCode || "—"}</td>
                      <td className="text-right tabular-nums">₹{Number(li.taxableValue || 0).toLocaleString("en-IN")}</td>
                      <td className="text-right tabular-nums">₹{(Number(li.cgstAmount || 0) + Number(li.sgstAmount || 0) + Number(li.igstAmount || 0)).toLocaleString("en-IN")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            <div className="flex justify-between pt-2 border-t border-[#e4e6e3]">
              <span className="text-[12px] text-[#7c817b]">Total Tax</span>
              <span className="text-[13px] font-semibold tabular-nums">₹{Number(result.transaction.totalTax || 0).toLocaleString("en-IN")}</span>
            </div>
          </div>

          {/* Tax Intelligence Insights */}
          {result.insights?.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-[13px] font-semibold text-[#121212] flex items-center gap-1.5">
                Tax-saving insights
              </h3>
              {result.insights.map((insight: any, i: number) => (
                <div key={i} className={`rounded-[10px] p-3 border ${
                  insight.severity === "high" ? "bg-[#fde8e8]/50 border-[#c2410c]/20" :
                  insight.severity === "medium" ? "bg-[#fef9c3]/50 border-[#b45309]/20" :
                  "bg-[#fff6df] border-[#e4e6e3]"
                }`}>
                  <div className="flex items-start justify-between gap-2">
                    <p className={`text-[13px] font-semibold ${
                      insight.severity === "high" ? "text-[#c2410c]" :
                      insight.severity === "medium" ? "text-[#a16207]" : "text-[#8a5a00]"
                    }`}>{insight.title}</p>
                    {insight.savingsAmount > 0 && (
                      <span className="text-[11px] font-bold text-[#1e7f4f] whitespace-nowrap bg-[#1e7f4f]/10 px-1.5 py-0.5 rounded">save ₹{Math.round(insight.savingsAmount).toLocaleString("en-IN")}</span>
                    )}
                  </div>
                  <p className="text-[12px] text-[#5f635e] mt-1">{insight.explanation}</p>
                  <p className="text-[11px] text-[#8a5a00] font-medium mt-1.5">→ {insight.action}</p>
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <Link href={`/bills?direction=${result.transaction.transactionDirection}&year=${result.transaction.invoiceDate.slice(0, 4)}&id=${result.transaction.id}`} className="flex-1 h-[36px] bg-[#fff6df] text-[#8a5a00] text-[13px] font-medium rounded-[8px] inline-flex items-center justify-center">
              View in Bills
            </Link>
            {result.transaction.transactionDirection === "EXPENSE" && (
              <button className="flex-1 h-[36px] rounded-[8px] border border-[#d9dcd8] text-[13px] font-medium" onClick={async () => {
                const response = await fetch(`/api/transactions/${result.transaction.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ transactionDirection: "INCOME" }) }).catch(() => null);
                if (!response?.ok) {
                  const data = await response?.json().catch(() => null);
                  setError(data?.error || "Could not confirm this change. Check the record in Bills.");
                  return;
                }
                window.location.href = `/bills?direction=INCOME&year=${result.transaction.invoiceDate.slice(0, 4)}&id=${result.transaction.id}`;
              }}>This is a sale I issued</button>
            )}
            <Link href="/dashboard" className="flex-1 h-[36px] bg-[#F6B02A] text-[#121212] text-[13px] font-medium rounded-[8px] inline-flex items-center justify-center">
              Dashboard
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
