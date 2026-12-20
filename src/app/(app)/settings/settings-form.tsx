"use client";

import { useState } from "react";
import { Input, Button } from "@/components/ui";
import { AiKeySettings } from "@/components/ai-key-settings";
import { LanguageToggle } from "@/components/plain-language";
import { STATE_CODES, validateGSTIN } from "@/lib/validate";

export interface OrgProfile {
  name: string;
  gstin: string;
  pan: string;
  address: string;
  city: string;
  state: string;
  stateCode: string;
  pincode: string;
  phone: string;
  email: string;
  bankName: string;
  bankAccount: string;
  bankIfsc: string;
  bankBranch: string;
  upiId: string;
}

export const EMPTY_PROFILE: OrgProfile = { name: "", gstin: "", pan: "", address: "", city: "", state: "", stateCode: "", pincode: "", phone: "", email: "", bankName: "", bankAccount: "", bankIfsc: "", bankBranch: "", upiId: "" };

export function SettingsForm({ initial, telegramConfigured }: { initial: OrgProfile; telegramConfigured: boolean }) {
  const [profile, setProfile] = useState<OrgProfile>(initial);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [tgToken, setTgToken] = useState<string | null>(null);
  const [tgLinked, setTgLinked] = useState(false);
  const [tgBotUrl, setTgBotUrl] = useState("https://t.me/Go2GSTBot");
  const [tgLoading, setTgLoading] = useState(false);
  const [tgCopied, setTgCopied] = useState(false);
  const [saveError, setSaveError] = useState("");

  const handleSave = async () => {
    setSaving(true);
    setSaved(false);
    setSaveError("");
    try {
      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(profile),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) setSaved(true);
      else setSaveError(data.error || "Could not save your settings.");
    } catch { setSaveError("Could not save your settings."); }
    setSaving(false);
    setTimeout(() => setSaved(false), 3000);
  };

  const update = (field: keyof OrgProfile, value: string) => setProfile((p) => ({ ...p, [field]: value }));

  const generateTgToken = async () => {
    setTgLoading(true);
    try {
      const res = await fetch("/api/settings", { method: "POST" });
      if (res.ok) {
        const d = await res.json();
        setTgToken(d.token);
        setTgLinked(!!d.telegramChatId);
        if (d.botUrl) setTgBotUrl(d.botUrl);
      }
    } catch { /* silent */ }
    setTgLoading(false);
  };

  const copyToken = () => {
    if (!tgToken) return;
    navigator.clipboard.writeText(`/link ${tgToken}`).then(() => {
      setTgCopied(true);
      setTimeout(() => setTgCopied(false), 2000);
    });
  };

  const setGstin = (value: string) => {
    const gstin = value.toUpperCase().replace(/\s/g, "").slice(0, 15);
    const check = validateGSTIN(gstin);
    setProfile((p) => ({
      ...p, gstin,
      ...(check.valid && check.stateCode ? { stateCode: check.stateCode, state: STATE_CODES[check.stateCode] ?? p.state } : {}),
      ...(check.valid && check.pan && !p.pan ? { pan: check.pan } : {}),
    }));
  };
  const gstinCheck = profile.gstin.length === 15 ? validateGSTIN(profile.gstin) : null;

  return (
    <div className="space-y-6 pb-20 md:pb-0">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[26px] font-semibold tracking-[-0.02em] text-[#121212] md:text-[30px]">Settings</h1>
          <p className="mt-1 text-[15px] text-[#5f635e]">Your business details appear on your GST returns and on invoices you create.</p>
        </div>
        <a href="/account" className="text-[14px] text-[#4b4f4a] underline">Download or delete my data</a>
      </div>

      <Group title="Your business" note="Paste your GST number and we fill in your PAN and state.">
        <Input label="Business name" value={profile.name} onChange={(e) => update("name", e.target.value)} placeholder="As registered for GST" />
        <div>
          <Input label="GST number (GSTIN)" value={profile.gstin} onChange={(e) => setGstin(e.target.value)} placeholder="15 characters, e.g. 27ABCDE1234F1Z5"
            error={gstinCheck && !gstinCheck.valid ? "This GST number has a typing mistake. Check it against your GST certificate." : undefined}
            hint={gstinCheck?.valid ? `Valid. Registered in ${STATE_CODES[gstinCheck.stateCode!] ?? "your state"}.` : "Find it on your GST registration certificate."} />
        </div>
        <Input label="PAN" value={profile.pan} onChange={(e) => update("pan", e.target.value.toUpperCase())} placeholder="Filled from your GST number" />
        <Input label="State" value={profile.state} onChange={(e) => update("state", e.target.value)} placeholder="Filled from your GST number" />
      </Group>

      <Group title="How customers reach you" note="Printed on invoices you create in Go2GST.">
        <Input label="Business phone" value={profile.phone} onChange={(e) => update("phone", e.target.value)} inputMode="tel" />
        <Input label="Business email" value={profile.email} onChange={(e) => update("email", e.target.value)} type="email" />
        <Input label="Street address" value={profile.address} onChange={(e) => update("address", e.target.value)} className="md:col-span-2" />
        <Input label="City" value={profile.city} onChange={(e) => update("city", e.target.value)} />
        <Input label="PIN code" value={profile.pincode} onChange={(e) => update("pincode", e.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" />
      </Group>

      <details className="group rounded-[16px] border border-[#e4e6e3] bg-white">
        <summary className="flex cursor-pointer items-center justify-between gap-3 p-5 md:p-6">
          <span>
            <span className="block text-[16px] font-semibold">Where customers pay you</span>
            <span className="mt-0.5 block text-[14px] text-[#5f635e]">Optional. Shown on your invoices so customers know where to send money.</span>
          </span>
          <span className="text-[14px] text-[#8a5a00] group-open:hidden">Add</span>
        </summary>
        <div className="grid gap-4 border-t border-[#eceeeb] p-5 md:grid-cols-2 md:p-6">
          <Input label="UPI ID" value={profile.upiId} onChange={(e) => update("upiId", e.target.value)} placeholder="yourname@bank" />
          <Input label="Bank name" value={profile.bankName} onChange={(e) => update("bankName", e.target.value)} />
          <Input label="Account number" value={profile.bankAccount} onChange={(e) => update("bankAccount", e.target.value)} inputMode="numeric" />
          <Input label="IFSC code" value={profile.bankIfsc} onChange={(e) => update("bankIfsc", e.target.value.toUpperCase())} placeholder="11 characters, on your cheque book" />
          <Input label="Branch" value={profile.bankBranch} onChange={(e) => update("bankBranch", e.target.value)} />
        </div>
      </details>

      <div className="fixed inset-x-0 bottom-[calc(68px+env(safe-area-inset-bottom))] z-30 border-t border-[#e4e6e3] bg-white/95 px-5 py-3 backdrop-blur md:static md:border-0 md:bg-transparent md:p-0">
        <div className="flex items-center gap-3 md:justify-end">
          {saved && <span role="status" className="text-[14px] font-medium text-[#1e7f4f]">Saved</span>}
          {saveError && <span role="alert" className="text-[14px] font-medium text-[#9a3412]">{saveError}</span>}
          <Button onClick={handleSave} disabled={saving}>{saving ? "Saving" : "Save changes"}</Button>
        </div>
      </div>

      <section className="rounded-[16px] border border-[#e4e6e3] bg-white p-5 md:p-6">
        <h2 className="text-[16px] font-semibold">Language</h2>
        <p className="mt-0.5 text-[14px] text-[#5f635e]">Home can speak in English or simple Hinglish.</p>
        <div className="mt-3"><LanguageToggle /></div>
      </section>

      <AiKeySettings />

      {telegramConfigured && (
      <section className="space-y-3 rounded-[16px] border border-[#e4e6e3] bg-white p-5 md:p-6">
        <div className="flex items-center gap-2">
          <svg className="w-5 h-5 text-[#8a5a00]" viewBox="0 0 24 24" fill="currentColor"><path d="M12 0C5.373 0 0 5.373 0 12s5.373 12 12 12 12-5.373 12-12S18.627 0 12 0zm5.894 8.221l-1.97 9.28c-.145.658-.537.818-1.084.508l-3-2.21-1.447 1.394c-.16.16-.295.295-.605.295l.213-3.053 5.56-5.023c.242-.213-.054-.333-.373-.12l-6.869 4.326-2.96-.924c-.643-.204-.657-.643.136-.953l11.57-4.461c.537-.194 1.006.131.829.94z"/></svg>
          <h2 className="text-[16px] font-semibold text-[#121212]">Send bills from Telegram</h2>
          {tgLinked && <span className="text-[11px] bg-[#dcfce7] text-[#16a34a] px-2 py-0.5 rounded-full font-medium">Linked</span>}
        </div>
        <p className="text-[14px] text-[#5f635e]">
          Send bill photos directly from Telegram. They get saved automatically with full GST extraction. Supports multiple images at once.
        </p>

        {!tgToken ? (
          <button
            onClick={generateTgToken}
            disabled={tgLoading}
            className="h-[34px] px-4 bg-[#F6B02A] text-[#121212] text-[13px] font-medium rounded-[8px] hover:bg-[#e8a01c] transition-colors disabled:opacity-50"
          >
            {tgLoading ? "Generating..." : "Generate Link Token"}
          </button>
        ) : (
          <div className="space-y-2">
            <p className="text-[12px] text-[#5f635e]">
              1.{" "}
              <a href={tgBotUrl} target="_blank" rel="noopener" className="text-[#8a5a00] underline">
                Open @Go2GSTBot on Telegram
              </a>
            </p>
            <p className="text-[12px] text-[#5f635e]">2. Send this command:</p>
            <div className="flex items-center gap-2 bg-[#fff6df] rounded-[8px] px-3 py-2">
              <code className="text-[12px] text-[#8a5a00] font-mono flex-1">/link {tgToken}</code>
              <button
                onClick={copyToken}
                className="text-[11px] text-[#8a5a00] font-medium hover:underline shrink-0"
              >
                {tgCopied ? "Copied" : "Copy"}
              </button>
            </div>
            <p className="text-[11px] text-[#7c817b]">Token expires after first use. Generate a new one if needed.</p>
            <button
              onClick={generateTgToken}
              disabled={tgLoading}
              className="text-[11px] text-[#8a5a00] hover:underline"
            >
              Regenerate token
            </button>
          </div>
        )}
      </section>
      )}

      <section className="space-y-2 rounded-[16px] border border-[#e4e6e3] bg-white p-5 md:p-6">
        <h2 className="text-[16px] font-semibold">File GST every 3 months instead of every month</h2>
        <p className="text-[14px] leading-relaxed text-[#5f635e]">If your yearly sales are under ₹5 crore, you can file your main GST return 4 times a year instead of 12 (the QRMP scheme). You still pay tax monthly, but the paperwork drops by two thirds.</p>
        <p className="text-[13px] text-[#7c817b]">To switch: on the GST portal, open Services, then Returns, then Opt-in for Quarterly Return. Do it before the quarter starts.</p>
      </section>
    </div>
  );
}

function Group({ title, note, children }: { title: string; note: string; children: React.ReactNode }) {
  return (
    <section className="rounded-[16px] border border-[#e4e6e3] bg-white p-5 md:p-6">
      <h2 className="text-[16px] font-semibold">{title}</h2>
      <p className="mt-0.5 text-[14px] text-[#5f635e]">{note}</p>
      <div className="mt-5 grid gap-4 md:grid-cols-2">{children}</div>
    </section>
  );
}
