"use client";

import { useState, useCallback, useRef } from "react";
import { RecaptchaVerifier, signInWithPhoneNumber, ConfirmationResult } from "firebase/auth";
import { getFirebaseAuth } from "@/lib/firebase";
import { Button, Input } from "@/components/ui";

type Step = "phone" | "otp" | "profile" | "done";

export default function LoginPage() {
  const [step, setStep] = useState<Step>("phone");
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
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
    setLoading(true);
    try {
      const auth = getFirebaseAuth();
      const result = await signInWithPhoneNumber(auth, formatted, getRecaptcha());
      confirmationRef.current = result;
      setStep("otp");
    } catch (e) { setError(e instanceof Error ? e.message : "Failed to send OTP"); }
    finally { setLoading(false); }
  }, [phone]);

  const verifyOTP = useCallback(async () => {
    setError("");
    if (otp.length !== 6) { setError("Enter the 6-digit OTP"); return; }
    setLoading(true);
    try {
      const cred = await confirmationRef.current!.confirm(otp);
      const idToken = await cred.user.getIdToken();
      const res = await fetch("/api/auth/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken }),
      });
      if (!res.ok) throw new Error("Session creation failed");
      const data = await res.json();
      // If user has no name yet, ask for it
      if (!data.user?.name) { setStep("profile"); }
      else { setStep("done"); window.location.href = "/dashboard"; }
    } catch (e) { setError(e instanceof Error ? e.message : "Invalid OTP"); }
    finally { setLoading(false); }
  }, [otp]);

  const saveProfile = async () => {
    if (!name.trim()) { setError("Please enter your name"); return; }
    setLoading(true);
    try {
      await fetch("/api/auth/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), email: email.trim() || null }),
      });
      window.location.href = "/dashboard";
    } catch { setError("Failed to save"); }
    finally { setLoading(false); }
  };

  return (
    <main className="min-h-screen flex items-center justify-center bg-[#fcfcfc] px-4">
      <div className="w-full max-w-sm space-y-8">
        <div className="text-center">
          <h1 className="text-[28px] font-semibold text-[#1a1a2e]">Go2GST</h1>
          <p className="text-[14px] text-[#94a3b8] mt-2">
            {step === "phone" && "Enter your phone number to get started"}
            {step === "otp" && "Enter the OTP sent to your phone"}
            {step === "profile" && "Almost done! Tell us your name"}
            {step === "done" && "Redirecting..."}
          </p>
        </div>

        {step === "phone" && (
          <div className="space-y-4">
            <Input label="Phone Number" type="tel" placeholder="98765 43210" value={phone} onChange={(e) => setPhone(e.target.value)} error={error} autoFocus />
            <Button variant="primary" size="lg" className="w-full" onClick={sendOTP} loading={loading}>Send OTP</Button>
          </div>
        )}

        {step === "otp" && (
          <div className="space-y-4">
            <Input label="OTP" type="text" inputMode="numeric" placeholder="000000" maxLength={6} value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))} error={error} autoFocus />
            <Button variant="primary" size="lg" className="w-full" onClick={verifyOTP} loading={loading}>Verify & Login</Button>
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

        <div id="recaptcha-container" />
      </div>
    </main>
  );
}
