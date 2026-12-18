"use client";

import { useState, useCallback, useRef } from "react";
import { RecaptchaVerifier, signInWithPhoneNumber, signInWithEmailAndPassword, sendPasswordResetEmail, ConfirmationResult } from "firebase/auth";
import { LEGAL_VERSION } from "@/lib/legal";
import { getFirebaseAuth, linkEmailPassword, authMessage } from "@/lib/firebase";
import { Button, Input } from "@/components/ui";
import { LoginHook } from "@/components/landing/login-hook";

type Step = "phone" | "password" | "otp" | "profile" | "business" | "done";

async function sendJSON(url: string, method: string, body: object) {
  const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? "Something went wrong. Try again.");
  return data;
}

function continueAfterSignIn() {
  const flow = new URLSearchParams(window.location.search).get("flow");
  window.location.assign(flow === "accountant" ? "/ca" : "/dashboard");
}

export default function LoginPage() {
  const [step, setStep] = useState<Step>("phone");
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [notice, setNotice] = useState("");
  const [business, setBusiness] = useState("");
  const [gstin, setGstin] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const confirmationRef = useRef<ConfirmationResult | null>(null);
  const recaptchaRef = useRef<RecaptchaVerifier | null>(null);

  const getRecaptcha = () => {
    if (!recaptchaRef.current) {
      const auth = getFirebaseAuth();
      recaptchaRef.current = new RecaptchaVerifier(auth, "recaptcha-container", { size: "invisible" });
    }
    return recaptchaRef.current;
  };

  const sendOTP = useCallback(async () => {
    setError("");
    const formatted = phone.startsWith("+") ? phone : `+91${phone.replace(/\D/g, "")}`;
    if (formatted.length < 12) { setError("Enter a valid 10-digit phone number"); return; }
    if (!agreed) { setError("Accept the terms and privacy notice to continue"); return; }
    setLoading(true);
    try {
      const auth = getFirebaseAuth();
      const result = await signInWithPhoneNumber(auth, formatted, getRecaptcha());
      confirmationRef.current = result;
      setStep("otp");
    } catch (e) {
      recaptchaRef.current?.clear();
      recaptchaRef.current = null;
      setError(authMessage(e, "We could not send the OTP. Try again."));
    }
    finally { setLoading(false); }
  }, [phone, agreed]);

  // Returning users who linked a password skip the SMS entirely.
  const signInWithPassword = async () => {
    setError(""); setNotice("");
    if (!email.trim() || !password) { setError("Enter your email and password"); return; }
    if (!agreed) { setError("Accept the terms and privacy notice to continue"); return; }
    setLoading(true);
    try {
      const cred = await signInWithEmailAndPassword(getFirebaseAuth(), email.trim(), password);
      await sendJSON("/api/auth/session", "POST", { idToken: await cred.user.getIdToken(), acceptedTerms: LEGAL_VERSION });
      setStep("done");
      continueAfterSignIn();
    } catch (e) { setError(authMessage(e, "We could not sign you in. Try your phone OTP instead.")); }
    finally { setLoading(false); }
  };

  const resetPassword = async () => {
    setError(""); setNotice("");
    if (!email.trim()) { setError("Enter your email first, then press Forgot password"); return; }
    try {
      await sendPasswordResetEmail(getFirebaseAuth(), email.trim());
      setNotice("If that email has a Go2GST password, a reset link is on its way. Check your inbox.");
    } catch (e) { setError(authMessage(e, "We could not send the reset email. Try again.")); }
  };

  const verifyOTP = useCallback(async () => {
    setError("");
    if (otp.length !== 6) { setError("Enter the 6-digit OTP"); return; }
    setLoading(true);
    try {
      const cred = await confirmationRef.current!.confirm(otp);
      const idToken = await cred.user.getIdToken();
      const data = await sendJSON("/api/auth/session", "POST", { idToken, acceptedTerms: LEGAL_VERSION });
      // New accounts finish their profile; returning users go straight in.
      if (!data.user?.name) { setStep("profile"); }
      else { setStep("done"); continueAfterSignIn(); }
    } catch (e) { setError(authMessage(e, "We could not verify that OTP. Try again.")); }
    finally { setLoading(false); }
  }, [otp]);

  const saveProfile = async () => {
    setError("");
    if (!name.trim()) { setError("Enter your name"); return; }
    setLoading(true);
    try {
      if (password && !email.trim()) { setError("Add your email to sign in with a password"); return; }
      if (password && password.length < 8) { setError("Use a password with at least 8 characters"); return; }
      await sendJSON("/api/auth/profile", "PUT", { name: name.trim(), email: email.trim() || null });
      if (password) await linkEmailPassword(email.trim(), password);
      setPassword("");
      setStep("business");
    } catch (e) { setError(authMessage(e, "Could not save your details.")); }
    finally { setLoading(false); }
  };

  const saveBusiness = async (skip = false) => {
    setError("");
    const cleanGstin = gstin.trim().toUpperCase();
    if (!skip && !business.trim()) { setError("Enter your business name, or skip for now"); return; }
    if (!skip && cleanGstin && !/^[0-9A-Z]{15}$/.test(cleanGstin)) { setError("A GSTIN has 15 letters and numbers"); return; }
    setLoading(true);
    try {
      if (!skip) await sendJSON("/api/settings", "PUT", { name: business.trim(), gstin: cleanGstin || null });
      if (new URLSearchParams(window.location.search).get("flow") === "accountant") {
        await sendJSON("/api/ca", "POST", { action: "becomeAccountant" });
      }
      setStep("done");
      continueAfterSignIn();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not save your business."); }
    finally { setLoading(false); }
  };

  return (
    <main className="grid min-h-screen bg-[#f4f5f3] md:grid-cols-[1.05fr_1fr]">
      <LoginHook />
      <div className="flex items-start justify-center px-5 py-8 md:items-center md:py-12">
      <div className="w-full max-w-sm space-y-8">
        <div>
          <h1 className="text-[28px] font-semibold leading-tight tracking-[-0.02em] text-[#121212]">
            {step === "phone" && "Sign in or create an account"}
            {step === "password" && "Sign in with a password"}
            {step === "otp" && "Check your SMS"}
            {step === "profile" && "About you"}
            {step === "business" && "Your business"}
            {step === "done" && "Opening Go2GST"}
          </h1>
          <p className="text-[15px] text-[#5f635e] mt-3">
            {step === "phone" && "We will text a one-time password to your mobile number."}
            {step === "password" && "Use the email and password you added to your account."}
            {step === "otp" && `Enter the 6-digit OTP sent to ${phone.startsWith("+") ? phone : `+91 ${phone}`}.`}
            {step === "profile" && "Tell us who you are"}
            {step === "business" && (new URLSearchParams(typeof window === "undefined" ? "" : window.location.search).get("flow") === "accountant"
              ? "Your practice name appears on client invitations"
              : "Your GSTIN fills in your returns and checks your bills")}
            {step === "done" && "Taking you to your workspace."}
          </p>
        </div>

        {step === "phone" && (
          <div className="space-y-4">
            <Input label="Phone Number" type="tel" placeholder="98765 43210" value={phone} onChange={(e) => setPhone(e.target.value)} error={error} autoFocus />
            <label className="flex items-start gap-2 text-[13px] text-[#475569]">
              <input type="checkbox" className="mt-0.5" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
              <span>
                I agree to the <a href="/legal/terms" target="_blank" className="text-[#121212] underline">terms</a> and consent to processing of my data as described in the{" "}
                <a href="/legal/privacy" target="_blank" className="text-[#121212] underline">privacy notice</a>.
              </span>
            </label>
            <Button variant="primary" size="lg" className="w-full" onClick={sendOTP} loading={loading} disabled={!agreed}>Send OTP</Button>
            <button onClick={() => { setStep("password"); setError(""); }} className="w-full text-[13px] text-[#121212] underline">I have a password</button>
          </div>
        )}

        {step === "password" && (
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void signInWithPassword(); }}>
            <Input label="Email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus />
            <Input label="Password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} error={error} />
            {notice && <p role="status" className="text-[13px] text-[#1e7f4f]">{notice}</p>}
            <label className="flex items-start gap-2 text-[13px] text-[#475569]">
              <input type="checkbox" className="mt-0.5" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
              <span>I agree to the <a href="/legal/terms" target="_blank" className="underline">terms</a> and the <a href="/legal/privacy" target="_blank" className="underline">privacy notice</a>.</span>
            </label>
            <Button type="submit" variant="primary" size="lg" className="w-full" loading={loading} disabled={!agreed}>Sign in</Button>
            <div className="flex justify-between text-[13px]">
              <button type="button" onClick={resetPassword} className="text-[#121212] underline">Forgot password</button>
              <button type="button" onClick={() => { setStep("phone"); setError(""); setNotice(""); }} className="text-[#121212] underline">Use phone OTP instead</button>
            </div>
          </form>
        )}

        {step === "otp" && (
          <div className="space-y-4">
            <Input label="OTP" type="text" inputMode="numeric" placeholder="000000" maxLength={6} value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))} error={error} autoFocus />
            <Button variant="primary" size="lg" className="w-full" onClick={verifyOTP} loading={loading}>Verify and continue</Button>
            <button onClick={sendOTP} disabled={loading} className="w-full text-[13px] text-[#121212] underline disabled:opacity-50">Send a new OTP</button>
            <button onClick={() => { setStep("phone"); setOtp(""); setError(""); }} className="w-full text-[13px] text-[#121212] underline">← Change number</button>
          </div>
        )}

        {step === "profile" && (
          <div className="space-y-4">
            <Input label="Your Name" placeholder="Rahul Sharma" value={name} onChange={(e) => setName(e.target.value)} error={error} autoFocus />
            <Input label="Email (optional)" type="email" autoComplete="email" placeholder="rahul@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
            <Input label="Password (optional)" type="password" autoComplete="new-password" placeholder="At least 8 characters" value={password} onChange={(e) => setPassword(e.target.value)} />
            <p className="-mt-2 text-[13px] text-[#5f635e]">Add a password to sign in with your email next time, without waiting for an SMS. Your phone OTP always works too.</p>
            <Button variant="primary" size="lg" className="w-full" onClick={saveProfile} loading={loading}>Continue</Button>
          </div>
        )}

        {step === "business" && (
          <div className="space-y-4">
            <Input label="Business or practice name" placeholder="Sharma Traders" value={business} onChange={(e) => setBusiness(e.target.value)} error={error} autoFocus />
            <Input label="GSTIN (optional)" placeholder="29ABCDE1234F1Z5" maxLength={15} value={gstin} onChange={(e) => setGstin(e.target.value.toUpperCase())} />
            <Button variant="primary" size="lg" className="w-full" onClick={() => saveBusiness()} loading={loading}>Save and open Go2GST</Button>
            <button onClick={() => saveBusiness(true)} disabled={loading} className="w-full text-[13px] text-[#121212] underline disabled:opacity-50">Skip for now</button>
          </div>
        )}

        <div id="recaptcha-container" />
      </div>
      </div>
    </main>
  );
}
