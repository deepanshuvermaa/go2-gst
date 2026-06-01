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
    </div>
  );
}
