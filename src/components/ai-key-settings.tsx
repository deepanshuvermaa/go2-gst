"use client";

import { useEffect, useRef, useState } from "react";
import { aiCatalog, isProvider, type AiSettings, type Provider } from "@/lib/ai-catalog";
import { Button } from "@/components/ui";

const path = "/api/settings/ai";

export function AiKeySettings({ onboarding = false }: { onboarding?: boolean }) {
  const [settings, setSettings] = useState<AiSettings>();
  const [provider, setProvider] = useState<Provider>("groq");
  const [fallback, setFallback] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [retry, setRetry] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  function sync(data: AiSettings) {
    setSettings(data);
    setProvider(data.provider ?? data.available[0] ?? "groq");
    setFallback(data.allowFallback);
  }

  useEffect(() => {
    const controller = new AbortController();
    fetch(path, { cache: "no-store", signal: AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]) })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const data = await response.json();
        if (!controller.signal.aborted) sync(data);
      })
      .catch(() => { if (!controller.signal.aborted) setError("Could not load AI settings."); });
    return () => controller.abort();
  }, [retry]);

  async function save(remove = false) {
    if (!settings || busy) return;
    if (remove && !confirm("Remove your key from Go2GST? Future AI requests will use the shared allowance when available.")) return;
    const key = input.current?.value.trim();
    setError("");
    setMessage("");
    if (!remove && !key && provider !== settings.provider) {
      setError("Paste your key before saving.");
      return;
    }
    setBusy(true);
    try {
      const response = await fetch(path, {
        method: remove ? "DELETE" : "PUT",
        headers: { "Content-Type": "application/json" },
        body: remove ? undefined : JSON.stringify({ provider, allowFallback: fallback, key: key || undefined }),
        signal: AbortSignal.timeout(15000),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data.error || "Could not update AI settings.");
        return;
      }
      sync(data);
      setMessage(remove ? "Key removed from Go2GST. You can also revoke it with your provider."
        : key ? "Key saved securely. Your provider will check it on your next AI request." : "Fallback preference saved.");
    } catch {
      setError("Could not confirm your changes. Reopen Settings to check.");
    } finally {
      if (input.current) input.current.value = "";
      setBusy(false);
    }
  }

  const info = aiCatalog[provider];
  const shared = settings?.shared.map((p) => aiCatalog[p].name).join(", ");
  const choices = settings?.available ?? [];
  const configured = settings?.provider === provider;
  const canSave = settings?.storageReady && choices.includes(provider);
  return (
    <details id="ai-key" open={!onboarding} className="rounded-2xl border border-[#e4e6e3] bg-white text-sm text-[#121212]">
      <summary className="cursor-pointer p-5 font-semibold">
        {onboarding ? "Optional: use your own AI key" : "AI for bills and tax questions"}
        <span className="mt-1 block font-normal text-[#5f635e]">
          {settings?.provider ? `${aiCatalog[settings.provider].name} personal key saved` : "Use your own provider or the shared monthly allowance."}
        </span>
      </summary>
      <div className="space-y-4 border-t border-[#eceeeb] p-5">
        {!settings && !error && <p role="status">Loading your allowance…</p>}
        {!settings && error && <button className="underline" onClick={() => { setError(""); setRetry((n) => n + 1); }}>Try again</button>}
        {settings && <>
          <div className="space-y-1 rounded-xl bg-[#fff6df] p-4">
            <p className="font-medium">Shared AI: {settings.used} of {settings.limit} requests used this month</p>
            <p>Resets on the first of each month in India. A clear bill can be saved with no AI request. Other bills usually take one request. Each shared attempt counts, even if it fails. Personal requests don’t count here. Your plan’s scan limit still applies.</p>
            <p>{!settings.enabled ? "AI processing is currently off." : shared ? `Shared providers: ${shared}.` : "Shared AI is not configured."}</p>
          </div>
          {!settings.storageReady && <p role="status">Personal key storage is not set up yet. Don’t send a key to support.</p>}
          {choices.length > 0 && <form onSubmit={(event) => { event.preventDefault(); void save(); }} autoComplete="off" className="space-y-4">
            <label className="grid gap-1.5 font-medium">Choose your provider
              <select className="h-11 rounded-lg border border-[#d9dcd8] bg-white px-3" value={provider} disabled={busy}
                onChange={(event) => {
                  if (isProvider(event.target.value)) setProvider(event.target.value);
                  setError(""); setMessage("");
                  if (input.current) input.current.value = "";
                }}>
                {!choices.includes(provider) && <option value={provider} disabled>{info.name} (unavailable)</option>}
                {choices.map((p) => <option key={p} value={p}>{aiCatalog[p].name}{aiCatalog[p].vision ? "" : " · text only"}</option>)}
              </select>
            </label>
            <ol className="list-decimal space-y-1.5 pl-5 leading-relaxed">
              <li><a className="font-medium text-[#805300] underline" href={info.url} target="_blank" rel="noopener noreferrer">Open {info.name}’s API key page</a> in a new tab.</li>
              <li>{info.step}</li>
              <li>Return here and paste the key below. It’s like a password, not your sign-in code.</li>
            </ol>
            <p className="text-[#5f635e]">Your provider receives document contents or chat context and may charge you. Check its privacy terms and spending limits first. Free tiers may use data for training. Don’t upload confidential records to an unsuitable plan.</p>
            {canSave && <>
              <label className="grid gap-1.5 font-medium">{configured ? "Replace your key (leave blank to keep it)" : "Your API key"}
                <input ref={input} type="password" autoComplete="new-password" spellCheck={false} autoCapitalize="none" disabled={busy}
                  required={!configured} maxLength={512} placeholder="Paste one key" className="h-11 w-full rounded-lg border border-[#d9dcd8] px-3" />
              </label>
              <p className="text-[#5f635e]">Stored encrypted for your account only. Saving a new key replaces your previous key.</p>
              <label className="flex items-start gap-2 leading-relaxed">
                <input type="checkbox" checked={fallback} onChange={(e) => setFallback(e.target.checked)} disabled={busy} className="mt-1" />
                Allow shared AI as backup during outages or when my provider cannot read images. This may send the same document to another listed provider.
              </label>
              <Button type="submit" disabled={busy}>{busy ? "Updating…" : "Save AI settings"}</Button>
            </>}
          </form>}
          {settings.provider && <button type="button" disabled={busy} onClick={() => void save(true)} className="text-[#9a3412] underline">Remove saved {aiCatalog[settings.provider].name} key</button>}
        </>}
        {error && <p role="alert" className="text-[#9a3412]">{error}</p>}
        {message && <p role="status" className="text-[#1e7148]">{message}</p>}
      </div>
    </details>
  );
}
