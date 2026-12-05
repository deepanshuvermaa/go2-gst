"use client";

import { useState, useEffect } from "react";
import { Input, Button } from "@/components/ui";

interface OrgProfile {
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

const EMPTY: OrgProfile = { name: "", gstin: "", pan: "", address: "", city: "", state: "", stateCode: "", pincode: "", phone: "", email: "", bankName: "", bankAccount: "", bankIfsc: "", bankBranch: "", upiId: "" };

export default function SettingsPage() {
  const [profile, setProfile] = useState<OrgProfile>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [tgToken, setTgToken] = useState<string | null>(null);
  const [tgLinked, setTgLinked] = useState(false);
  const [tgBotUrl, setTgBotUrl] = useState("https://t.me/Go2GSTBot");
  const [tgLoading, setTgLoading] = useState(false);
  const [tgCopied, setTgCopied] = useState(false);

  useEffect(() => {
    fetch("/api/settings")
      .then((r) => r.json())
      .then((d) => { if (d.org) setProfile({ ...EMPTY, ...d.org }); })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const handleSave = async () => {
    setSaving(true);
    setSaved(false);
    try {
      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(profile),
      });
      if (res.ok) setSaved(true);
    } catch { /* silent */ }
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

  if (loading) {
    return (
      <div className="space-y-6">
        <h1 className="text-[22px] font-semibold text-[#1a1a2e]">Settings</h1>
        <div className="space-y-3">{[1, 2, 3].map((i) => <div key={i} className="h-[44px] rounded-[10px] bg-[#eef2fb] animate-pulse" />)}</div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between">
        <h1 className="text-[22px] font-semibold text-[#1a1a2e]">Settings</h1>
        <div className="flex items-center gap-2">
          <a href="/account" className="text-sm underline">Account data</a>
          {saved && <span className="text-[12px] text-[#22c55e] font-medium">Saved ✓</span>}
          <Button onClick={handleSave} disabled={saving}>{saving ? "Saving..." : "Save"}</Button>
        </div>
      </div>

      <section className="space-y-4">
        <h2 className="text-[15px] font-semibold text-[#1a1a2e]">Business Details</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <Input label="Business Name" value={profile.name} onChange={(e) => update("name", e.target.value)} />
          <Input label="GSTIN" value={profile.gstin} onChange={(e) => update("gstin", e.target.value)} placeholder="22AAAAA0000A1Z5" />
          <Input label="PAN" value={profile.pan} onChange={(e) => update("pan", e.target.value)} />
          <Input label="Phone" value={profile.phone} onChange={(e) => update("phone", e.target.value)} />
          <Input label="Email" value={profile.email} onChange={(e) => update("email", e.target.value)} />
          <Input label="State" value={profile.state} onChange={(e) => update("state", e.target.value)} />
          <Input label="State Code" value={profile.stateCode} onChange={(e) => update("stateCode", e.target.value)} />
          <Input label="City" value={profile.city} onChange={(e) => update("city", e.target.value)} />
          <Input label="Pincode" value={profile.pincode} onChange={(e) => update("pincode", e.target.value)} />
          <Input label="Address" value={profile.address} onChange={(e) => update("address", e.target.value)} className="md:col-span-2" />
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="text-[15px] font-semibold text-[#1a1a2e]">Bank Details</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <Input label="Bank Name" value={profile.bankName} onChange={(e) => update("bankName", e.target.value)} />
          <Input label="Account Number" value={profile.bankAccount} onChange={(e) => update("bankAccount", e.target.value)} />
          <Input label="IFSC" value={profile.bankIfsc} onChange={(e) => update("bankIfsc", e.target.value)} />
          <Input label="Branch" value={profile.bankBranch} onChange={(e) => update("bankBranch", e.target.value)} />
          <Input label="UPI ID" value={profile.upiId} onChange={(e) => update("upiId", e.target.value)} />
        </div>
      </section>

      {/* Telegram Bot */}
      <section className="bg-[#fcfcfc] border border-[#e2e8f0] rounded-[12px] p-4 space-y-3">
        <div className="flex items-center gap-2">
          <svg className="w-5 h-5 text-[#3b5bdb]" viewBox="0 0 24 24" fill="currentColor"><path d="M12 0C5.373 0 0 5.373 0 12s5.373 12 12 12 12-5.373 12-12S18.627 0 12 0zm5.894 8.221l-1.97 9.28c-.145.658-.537.818-1.084.508l-3-2.21-1.447 1.394c-.16.16-.295.295-.605.295l.213-3.053 5.56-5.023c.242-.213-.054-.333-.373-.12l-6.869 4.326-2.96-.924c-.643-.204-.657-.643.136-.953l11.57-4.461c.537-.194 1.006.131.829.94z"/></svg>
          <h2 className="text-[15px] font-semibold text-[#1a1a2e]">Telegram Bot</h2>
          {tgLinked && <span className="text-[11px] bg-[#dcfce7] text-[#16a34a] px-2 py-0.5 rounded-full font-medium">Linked</span>}
        </div>
        <p className="text-[12px] text-[#4a5568]">
          Send bill photos directly from Telegram — they get saved automatically with full GST extraction. Supports multiple images at once.
        </p>

        {!tgToken ? (
          <button
            onClick={generateTgToken}
            disabled={tgLoading}
            className="h-[34px] px-4 bg-[#3b5bdb] text-white text-[13px] font-medium rounded-[8px] hover:bg-[#4c6ef5] transition-colors disabled:opacity-50"
          >
            {tgLoading ? "Generating..." : "Generate Link Token"}
          </button>
        ) : (
          <div className="space-y-2">
            <p className="text-[12px] text-[#4a5568]">
              1.{" "}
              <a href={tgBotUrl} target="_blank" rel="noopener" className="text-[#3b5bdb] underline">
                Open @Go2GSTBot on Telegram
              </a>
            </p>
            <p className="text-[12px] text-[#4a5568]">2. Send this command:</p>
            <div className="flex items-center gap-2 bg-[#eef2fb] rounded-[8px] px-3 py-2">
              <code className="text-[12px] text-[#3b5bdb] font-mono flex-1">/link {tgToken}</code>
              <button
                onClick={copyToken}
                className="text-[11px] text-[#3b5bdb] font-medium hover:underline shrink-0"
              >
                {tgCopied ? "Copied ✓" : "Copy"}
              </button>
            </div>
            <p className="text-[11px] text-[#94a3b8]">Token expires after first use. Generate a new one if needed.</p>
            <button
              onClick={generateTgToken}
              disabled={tgLoading}
              className="text-[11px] text-[#3b5bdb] hover:underline"
            >
              Regenerate token
            </button>
          </div>
        )}
      </section>

      {/* QRMP Recommendation */}
      <section className="bg-gradient-to-br from-[#3b5bdb]/5 to-[#4c6ef5]/5 border border-[#3b5bdb]/20 rounded-[12px] p-4 space-y-3">
        <h2 className="text-[15px] font-semibold text-[#3b5bdb]">📋 Filing Frequency Recommendation</h2>
        <div className="space-y-2 text-[12px] text-[#4a5568]">
          <p><strong>QRMP Scheme</strong> — If your annual turnover is under ₹5 Crore, you can file GST returns <strong>quarterly</strong> instead of monthly.</p>
          <div className="bg-[#fcfcfc] rounded-[8px] p-3 space-y-1.5">
            <div className="flex justify-between"><span>Monthly filing:</span><span className="font-medium">12 returns/year</span></div>
            <div className="flex justify-between"><span>Quarterly (QRMP):</span><span className="font-medium text-[#22c55e]">4 returns/year</span></div>
            <div className="flex justify-between"><span>Cash flow benefit:</span><span className="font-medium text-[#22c55e]">Keep GST money 2 extra months</span></div>
          </div>
          <p className="text-[11px] text-[#94a3b8]">
            💡 To switch: GST Portal → Services → Returns → Opt-in for QRMP. Deadline: last day of the preceding quarter.
            Use IFF (Invoice Furnishing Facility) to report B2B invoices monthly even on quarterly filing.
          </p>
        </div>
      </section>
    </div>
  );
}
