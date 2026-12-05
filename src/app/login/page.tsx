"use client";

import { useState, useCallback, useRef } from "react";
import { RecaptchaVerifier, signInWithPhoneNumber, ConfirmationResult } from "firebase/auth";
import { LEGAL_VERSION } from "@/lib/legal";
import { getFirebaseAuth } from "@/lib/firebase";
import { Button, Input } from "@/components/ui";

type Step = "phone" | "otp" | "profile" | "business" | "done";

// Firebase reports codes like "auth/invalid-verification-code"; say what to do instead.
function authMessage(error: unknown, fallback: string) {
  const code = (error as { code?: string })?.code ?? "";
  if (code.includes("invalid-phone-number")) return "Enter a valid 10-digit mobile number.";
  if (code.includes("too-many-requests")) return "Too many attempts. Wait a few minutes and try again.";
  if (code.includes("invalid-verification-code")) return "That OTP is not correct. Check the SMS and try again.";
  if (code.includes("code-expired")) return "That OTP has expired. Send a new one.";
  if (code.includes("quota-exceeded")) return "We could not send an SMS right now. Try again shortly.";
  return error instanceof Error && !code ? error.message : fallback;
}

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
      await sendJSON("/api/auth/profile", "PUT", { name: name.trim(), email: email.trim() || null });
      setStep("business");
    } catch (e) { setError(e instanceof Error ? e.message : "Could not save your details."); }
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
      setStep("done");
      continueAfterSignIn();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not save your business."); }
    finally { setLoading(false); }
  };

  return (
    <main className="grid min-h-screen bg-[#f4f5f3] md:grid-cols-[1fr_1.1fr]">
      <aside className="hidden flex-col justify-between bg-[#121212] p-12 text-white md:flex">
        <a href="/" className="font-[family-name:var(--font-serif-display)] text-[30px]">Go2GST</a>
        <div>
          <p className="max-w-[420px] font-[family-name:var(--font-serif-display)] text-[48px] leading-[1.02]">Every bill you scan is credit you keep.</p>
          <ul className="mt-8 space-y-3 text-[15px] text-white/70">
            <li>25 bill captures a month, free</li>
            <li>GSTR-2B matching, supplier by supplier</li>
            <li>Drafts your CA can approve</li>
          </ul>
        </div>
        <p className="text-[13px] text-white/50">Go2GST prepares drafts for your review. It does not file returns for you.</p>
      </aside>
      <div className="flex items-center justify-center px-5 py-12">
      <div className="w-full max-w-sm space-y-8">
        <div>
          <a href="/" className="font-[family-name:var(--font-serif-display)] text-[30px] text-[#121212] md:hidden">Go2GST</a>
          <h1 className="mt-6 font-[family-name:var(--font-serif-display)] text-[40px] leading-none text-[#121212] md:mt-0">
            {step === "phone" && "Sign in or create an account"}
            {step === "otp" && "Check your SMS"}
            {step === "profile" && "About you"}
            {step === "business" && "Your business"}
            {step === "done" && "Opening Go2GST"}
          </h1>
          <p className="text-[15px] text-[#5f635e] mt-3">
            {step === "phone" && "We will text a one-time password to your mobile number."}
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
                I agree to the <a href="/legal/terms" target="_blank" className="text-[#3b5bdb] underline">terms</a> and consent to processing of my data as described in the{" "}
                <a href="/legal/privacy" target="_blank" className="text-[#3b5bdb] underline">privacy notice</a>.
              </span>
            </label>
            <Button variant="primary" size="lg" className="w-full" onClick={sendOTP} loading={loading} disabled={!agreed}>Send OTP</Button>
          </div>
        )}

        {step === "otp" && (
          <div className="space-y-4">
            <Input label="OTP" type="text" inputMode="numeric" placeholder="000000" maxLength={6} value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))} error={error} autoFocus />
            <Button variant="primary" size="lg" className="w-full" onClick={verifyOTP} loading={loading}>Verify and continue</Button>
            <button onClick={sendOTP} disabled={loading} className="w-full text-[13px] text-[#3b5bdb] hover:underline disabled:opacity-50">Send a new OTP</button>
            <button onClick={() => { setStep("phone"); setOtp(""); setError(""); }} className="w-full text-[13px] text-[#3b5bdb] hover:underline">← Change number</button>
          </div>
        )}

        {step === "profile" && (
          <div className="space-y-4">
            <Input label="Your Name" placeholder="Rahul Sharma" value={name} onChange={(e) => setName(e.target.value)} error={error} autoFocus />
            <Input label="Email (optional)" type="email" placeholder="rahul@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
            <Button variant="primary" size="lg" className="w-full" onClick={saveProfile} loading={loading}>Continue</Button>
          </div>
        )}

        {step === "business" && (
          <div className="space-y-4">
            <Input label="Business or practice name" placeholder="Sharma Traders" value={business} onChange={(e) => setBusiness(e.target.value)} error={error} autoFocus />
            <Input label="GSTIN (optional)" placeholder="29ABCDE1234F1Z5" maxLength={15} value={gstin} onChange={(e) => setGstin(e.target.value.toUpperCase())} />
            <Button variant="primary" size="lg" className="w-full" onClick={() => saveBusiness()} loading={loading}>Save and open Go2GST</Button>
            <button onClick={() => saveBusiness(true)} disabled={loading} className="w-full text-[13px] text-[#3b5bdb] hover:underline disabled:opacity-50">Skip for now</button>
          </div>
        )}

        <div id="recaptcha-container" />
      </div>
      </div>
    </main>
  );
}
