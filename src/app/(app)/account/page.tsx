"use client";

import { useState } from "react";
import { Button, Input } from "@/components/ui";

export default function AccountDataPage() {
  const [confirmation, setConfirmation] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [deletionAfter, setDeletionAfter] = useState<string>();

  async function remove() {
    setPending(true);
    setError("");
    try {
      const response = await fetch("/api/account/deletion", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmation }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Could not request deletion");
      setDeletionAfter(result.deletionAfter);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not request deletion.");
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="mx-auto max-w-2xl space-y-5">
      <h1 className="text-2xl font-semibold">Account data</h1>
      {deletionAfter ? (
        <p role="status">Account access has been removed. Deletion is scheduled after {new Date(deletionAfter).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST.</p>
      ) : (
        <>
          <section className="space-y-2 rounded-xl border border-slate-200 p-5">
            <h2 className="font-semibold">Export your account</h2>
            <p className="text-sm text-slate-600">Download your profile, financial records, and account activity as JSON. Original bills are available on the Bills page.</p>
            <a className="inline-block text-sm underline" href="/api/account/export" download>Download account data</a>
          </section>
          <form className="space-y-3 rounded-xl border border-red-200 p-5" onSubmit={(event) => { event.preventDefault(); void remove(); }}>
            <h2 className="font-semibold">Delete your account</h2>
            <p className="text-sm text-slate-600">Your access ends immediately. Account data is queued for deletion after 24 hours. Subscription tax invoices are retained for accounting.</p>
            <Input label="Type DELETE to confirm" value={confirmation} autoComplete="off" onChange={(event) => setConfirmation(event.target.value)} />
            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
            <Button type="submit" disabled={confirmation !== "DELETE" || pending} loading={pending}>Request deletion</Button>
          </form>
        </>
      )}
    </main>
  );
}
