"use client";

import { useState } from "react";
import { PageIntro } from "@/components/page-intro";
import { Why } from "@/components/why";

export default function NoticesPage() {
  const [text, setText] = useState("Show cause demand under DRC-07 for outstanding tax.");
  const [result, setResult] = useState<{ severity: string; citation: string; summary: string } | null>(null);
  const [error, setError] = useState("");

  async function readNotice() {
    setError("");
    const response = await fetch("/api/notices", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }) });
    const body = await response.json();
    if (!response.ok) { setError(body.error || "Could not read the notice"); return; }
    setResult(body);
  }

  return (
    <div className="space-y-5">
      <PageIntro
        id="notices"
        title="Read a tax notice"
        summary="Paste the notice. We tell you in plain words whether it is a payment demand, an audit, a late fee, or a mismatch question. This is a reading aid for you and your CA, not a reply to the department."
        steps={["Copy the notice text from email or the GST portal.", "Paste it below.", "Share the result with your CA before the date on the notice."]}
        question="What should I do if I get a GST notice?"
      />
      <textarea aria-label="Notice text" value={text} onChange={(event) => setText(event.target.value)} rows={8} className="w-full rounded-[14px] border border-[#e4e6e3] bg-white p-4 text-sm" />
      <button onClick={() => void readNotice()} className="rounded-[12px] bg-[#F6B02A] px-4 py-2.5 text-[14px] font-medium text-[#121212]">Read this notice</button>
      {error && <p role="alert" className="text-sm text-[#9a3412]">{error}</p>}
      {result && (
        <section className="rounded-[18px] border border-[#e4e6e3] bg-white p-5">
          <p className="text-[13px] text-[#5f635e]">{result.severity.replaceAll("_", " ")} <Why>{result.citation}</Why></p>
          <p className="mt-2 text-[16px]">{result.summary}</p>
          <p className="mt-2 text-[13px] text-[#7c817b]">{result.citation}</p>
        </section>
      )}
    </div>
  );
}
