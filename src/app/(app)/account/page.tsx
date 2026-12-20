"use client";

import { useState } from "react";
import { sendPasswordResetEmail } from "firebase/auth";
import { Button, Input } from "@/components/ui";
import { PageIntro } from "@/components/page-intro";
import { getFirebaseAuth, linkEmailPassword, authMessage } from "@/lib/firebase";

const card = "space-y-3 rounded-[16px] border border-[#e4e6e3] bg-white p-5 md:p-6";

export default function AccountDataPage() {
  const [confirmation, setConfirmation] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [deletionAfter, setDeletionAfter] = useState<string>();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [passwordState, setPasswordState] = useState<{ busy?: boolean; error?: string; done?: string }>({});

  async function addPassword() {
    if (password.length < 8) { setPasswordState({ error: "Use a password with at least 8 characters." }); return; }
    setPasswordState({ busy: true });
    try {
      await linkEmailPassword(email.trim(), password);
      setPassword("");
      setPasswordState({ done: `Done. Next time, choose I have a password on the sign-in page and use ${email.trim()}.` });
    } catch (e) {
      setPasswordState({ error: authMessage(e, "Could not add the password. Try again.") });
    }
  }

  async function resetPassword() {
    if (!email.trim()) { setPasswordState({ error: "Enter the email you used for your password." }); return; }
    try {
      await sendPasswordResetEmail(getFirebaseAuth(), email.trim());
      setPasswordState({ done: "If that email has a password, a reset link is on its way." });
    } catch (e) {
      setPasswordState({ error: authMessage(e, "Could not send the reset email.") });
    }
  }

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
      <PageIntro
        id="account"
        title="Your account"
        summary="Choose how you sign in, download a copy of everything you have stored, or close your account."
      />
      {deletionAfter ? (
        <p role="status">Your access has been removed. Your data will be deleted after {new Date(deletionAfter).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST.</p>
      ) : (
        <>
          <form className={card} onSubmit={(event) => { event.preventDefault(); void addPassword(); }}>
            <h2 className="text-[16px] font-semibold">Sign in with a password</h2>
            <p className="text-[14px] text-[#5f635e]">Add an email and password to skip the SMS next time. Your phone OTP keeps working as well.</p>
            <Input label="Email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
            <Input label="New password" type="password" autoComplete="new-password" placeholder="At least 8 characters" value={password} onChange={(event) => setPassword(event.target.value)} />
            {passwordState.error && <p role="alert" className="text-[14px] text-[#c2410c]">{passwordState.error}</p>}
            {passwordState.done && <p role="status" className="text-[14px] text-[#1e7f4f]">{passwordState.done}</p>}
            <div className="flex flex-wrap items-center gap-4">
              <Button type="submit" loading={passwordState.busy}>Add password</Button>
              <button type="button" onClick={resetPassword} className="text-[14px] underline">Forgot or change password</button>
            </div>
          </form>
          <section className={card}>
            <h2 className="text-[16px] font-semibold">Download your data</h2>
            <p className="text-[14px] text-[#5f635e]">Your profile, bills, sales and activity in one file. Original bill images stay on the Bills page.</p>
            <a className="inline-block text-[14px] font-medium underline" href="/api/account/export" download>Download my data</a>
          </section>
          <form className={`${card} border-[#f3c7b0]`} onSubmit={(event) => { event.preventDefault(); void remove(); }}>
            <h2 className="text-[16px] font-semibold">Close your account</h2>
            <p className="text-[14px] text-[#5f635e]">You lose access straight away. Deletion is scheduled for the next daily run after a 24-hour waiting period. We retain subscription invoices for accounting.</p>
            <Input label="Type DELETE to confirm" value={confirmation} autoComplete="off" onChange={(event) => setConfirmation(event.target.value)} />
            {error && <p role="alert" className="text-[14px] text-[#c2410c]">{error}</p>}
            <Button type="submit" disabled={confirmation !== "DELETE" || pending} loading={pending}>Close my account</Button>
          </form>
        </>
      )}
    </main>
  );
}
