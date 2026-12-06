"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "@/components/ui/icon";

type Source = { n: number; id: string; title: string; href: string | null };
type Message = { role: "user" | "assistant"; content: string; sources?: Source[] };

const STARTERS: Record<string, string[]> = {
  "/scan": ["Why is credit on a food bill blocked?", "What makes a bill valid for ITC?"],
  "/reconciliation": ["What should I do about invoices missing from 2B?", "How do I download GSTR-2B?"],
  "/reports": ["When is GSTR-3B due this month?", "How is IGST credit used against CGST?"],
  "/itr": ["Which regime is better for me?", "Do I need to pay advance tax?"],
  default: ["How much input tax credit can I claim?", "When are my GST returns due?", "What is reverse charge?"],
};

const OPEN_EVENT = "go2gst:ask";
// Lets any page open the assistant with a question: askAssistant("...").
export function askAssistant(question?: string) {
  window.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: question }));
}

export function TaxAssistant({ name }: { name: string | null }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const onAsk = (event: Event) => {
      setOpen(true);
      const question = (event as CustomEvent<string | undefined>).detail;
      if (question) void send(question);
    };
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    window.addEventListener(OPEN_EVENT, onAsk);
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener(OPEN_EVENT, onAsk); window.removeEventListener("keydown", onKey); };
  });

  useEffect(() => { listRef.current?.scrollTo({ top: listRef.current.scrollHeight }); }, [messages, loading]);
  useEffect(() => { if (open) inputRef.current?.focus(); }, [open]);

  async function send(text: string) {
    const question = text.trim();
    if (!question || loading) return;
    const history = messages.map(({ role, content }) => ({ role, content }));
    setMessages((m) => [...m, { role: "user", content: question }]);
    setInput("");
    setLoading(true);
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: question, history, page: pathname }),
      });
      const data = await res.json().catch(() => ({}));
      setMessages((m) => [...m, { role: "assistant", content: res.ok ? data.reply : data.error ?? "The assistant could not answer. Try again.", sources: data.sources }]);
    } catch {
      setMessages((m) => [...m, { role: "assistant", content: "You appear to be offline. Check your connection and try again." }]);
    } finally {
      setLoading(false);
    }
  }

  const starters = STARTERS[pathname] ?? STARTERS.default;

  return (
    <>
      {open && (
        <section
          role="dialog"
          aria-label="Tax assistant"
          className="fixed inset-x-3 bottom-[calc(84px+env(safe-area-inset-bottom))] z-[70] flex max-h-[min(640px,calc(100dvh-110px))] flex-col overflow-hidden rounded-[20px] border border-[#e4e6e3] bg-white shadow-[0_24px_60px_rgba(18,18,18,0.18)] md:inset-x-auto md:bottom-24 md:right-6 md:w-[400px]"
        >
          <header className="flex items-center gap-3 bg-[#121212] px-4 py-3 text-white">
            <BotMark size={34} />
            <div className="min-w-0 flex-1">
              <p className="text-[15px] font-medium">Tax assistant</p>
              <p className="text-[12px] text-white/60">GST, income tax and Go2GST</p>
            </div>
            <button onClick={() => setOpen(false)} aria-label="Close assistant" className="rounded-full p-1.5 text-white/70 hover:bg-white/10 hover:text-white">
              <svg viewBox="0 0 16 16" className="h-4 w-4" aria-hidden><path d="m4 4 8 8m0-8-8 8" stroke="currentColor" strokeWidth="1.6" /></svg>
            </button>
          </header>

          <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto p-4" aria-live="polite">
            {messages.length === 0 && (
              <div className="space-y-3">
                <p className="text-[14px] leading-relaxed text-[#121212]">
                  {name ? `Hi ${name.split(" ")[0]}. ` : ""}Ask me about GST, input tax credit, returns, income tax or how to do something in Go2GST. I use your own records when they help.
                </p>
                <div className="flex flex-col gap-2">
                  {starters.map((s) => (
                    <button key={s} onClick={() => send(s)} className="rounded-[12px] border border-[#e4e6e3] px-3 py-2 text-left text-[13px] text-[#121212] hover:border-[#121212] hover:bg-[#fff6df]">{s}</button>
                  ))}
                </div>
              </div>
            )}
            {messages.map((m, i) => (
              <div key={i} className={m.role === "user" ? "flex justify-end" : ""}>
                <div className={`max-w-[88%] whitespace-pre-wrap rounded-[14px] px-3.5 py-2.5 text-[14px] leading-relaxed ${m.role === "user" ? "bg-[#F6B02A] text-[#121212]" : "bg-[#f4f5f3] text-[#121212]"}`}>
                  {m.content}
                  {!!m.sources?.length && (
                    <div className="mt-2.5 space-y-1 border-t border-[#e4e6e3] pt-2">
                      {m.sources.map((s) => (
                        <p key={s.id} className="text-[12px] text-[#5f635e]">
                          [{s.n}] {s.href ? <Link href={s.href} onClick={() => setOpen(false)} className="text-[#8a5a00] underline">{s.title}</Link> : s.title}
                        </p>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
            {loading && <p className="text-[13px] text-[#7c817b]">Checking the rules and your records…</p>}
          </div>

          <form onSubmit={(e) => { e.preventDefault(); void send(input); }} className="flex items-end gap-2 border-t border-[#e4e6e3] p-3">
            <label htmlFor="assistant-input" className="sr-only">Your question</label>
            <textarea
              id="assistant-input"
              ref={inputRef}
              rows={1}
              value={input}
              maxLength={4000}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(input); } }}
              placeholder="Ask a tax question"
              className="max-h-28 min-h-[40px] flex-1 resize-none rounded-[12px] border border-[#e4e6e3] px-3 py-2 text-[14px] outline-none focus:border-[#121212]"
            />
            <button type="submit" disabled={loading || !input.trim()} className="h-10 rounded-[12px] bg-[#F6B02A] px-4 text-[14px] font-medium text-[#121212] disabled:opacity-40">Ask</button>
          </form>
          <p className="px-4 pb-3 text-[11px] text-[#7c817b]">Guidance, not professional advice. Confirm large decisions with your CA.</p>
        </section>
      )}

      <button
        onClick={() => setOpen(!open)}
        aria-label={open ? "Close tax assistant" : "Open tax assistant"}
        aria-expanded={open}
        className="fixed bottom-[calc(84px+env(safe-area-inset-bottom))] right-4 z-[70] rounded-full transition-transform hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#121212] md:bottom-6 md:right-6"
      >
        <BotMark size={58} />
      </button>
    </>
  );
}

function BotMark({ size }: { size: number }) {
  return (
    <span
      aria-hidden
      className="relative inline-flex items-center justify-center rounded-full text-white"
      style={{
        width: size, height: size,
        background: "radial-gradient(circle at 32% 28%, #ffd77a 0%, #F6B02A 52%, #b07a10 100%)",
        boxShadow: `inset 0 ${size * 0.05}px 0 rgba(255,255,255,0.45), inset 0 -${size * 0.08}px ${size * 0.12}px rgba(0,0,0,0.25), 0 ${size * 0.16}px ${size * 0.36}px -${size * 0.1}px rgba(246,176,42,0.7)`,
      }}
    >
      <Icon name="ai" size={Math.round(size * 0.55)} />
      <span className="absolute right-[6%] top-[6%] h-[24%] w-[24%] rounded-full border-2 border-white bg-[#1e9e62]" />
    </span>
  );
}
