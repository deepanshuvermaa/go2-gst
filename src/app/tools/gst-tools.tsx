"use client";

import { useState } from "react";
import { searchHSN } from "@/lib/hsn";
import { STATE_CODES, validateGSTIN } from "@/lib/validate";

export function GstTools() {
  const [gstin, setGSTIN] = useState("");
  const [gstinResult, setGSTINResult] = useState<ReturnType<typeof validateGSTIN>>();
  const [query, setQuery] = useState("");
  const normalized = query.trim();
  const matches = normalized.length >= 2 ? searchHSN(normalized, 12) : [];

  return (
    <div className="grid items-start gap-4 md:grid-cols-2">
      <form className="space-y-4 rounded-xl border border-slate-200 p-5" onSubmit={(event) => {
        event.preventDefault();
        setGSTINResult(validateGSTIN(gstin.trim().toUpperCase()));
      }}>
        <h2 className="text-lg font-semibold">GSTIN format check</h2>
        <label className="grid gap-1 text-sm">
          GSTIN
          <input autoComplete="off" spellCheck={false} maxLength={18} value={gstin}
            onChange={(event) => { setGSTIN(event.target.value); setGSTINResult(undefined); }}
            className="rounded-md border border-slate-300 px-3 py-2 font-mono uppercase" />
        </label>
        <button type="submit" disabled={!gstin.trim()} className="rounded-md bg-[#F6B02A] px-4 py-2 text-sm text-[#121212] disabled:opacity-50">Check GSTIN</button>
        {gstinResult && (
          <p role="status" className="text-sm">
            {gstinResult.valid
              ? `Format and checksum passed. ${gstinResult.stateCode && STATE_CODES[gstinResult.stateCode] ? STATE_CODES[gstinResult.stateCode] + ". " : ""}Registration status is unverified.`
              : "The GSTIN format or checksum is invalid."}
          </p>
        )}
      </form>
      <section className="space-y-4 rounded-xl border border-slate-200 p-5">
        <h2 className="text-lg font-semibold">HSN/SAC finder</h2>
        <label className="grid gap-1 text-sm">
          Code or description
          <input maxLength={80} value={query} onChange={(event) => setQuery(event.target.value)}
            className="rounded-md border border-slate-300 px-3 py-2" />
        </label>
        {normalized.length >= 2 && (
          <div aria-live="polite">
            {matches.length ? (
              <ul className="divide-y divide-slate-200">
                {matches.map((entry) => (
                  <li key={entry.code} className="flex gap-3 py-2 text-sm">
                    <span className="font-mono">{entry.code}</span><span>{entry.description}</span>
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm">No match in the reference catalog.</p>}
          </div>
        )}
      </section>
    </div>
  );
}
