"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { Icon } from "@/components/ui/icon";
import { IconTile } from "@/components/ui/icon-tile";

// Feedback goes straight to the admin console, with the page it was sent from.
export function FeedbackButton({ className = "" }: { className?: string }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [rating, setRating] = useState<number | null>(null);
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setState("sending");
    const res = await fetch("/api/feedback", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message, rating, page: pathname }),
    }).catch(() => null);
    setState(res?.ok ? "sent" : "error");
    if (res?.ok) { setMessage(""); setRating(null); }
  }

  return (
    <>
      <button onClick={() => { setOpen(true); setState("idle"); }} className={`flex items-center gap-2.5 rounded-[8px] px-2.5 text-[14px] text-[#4b4f4a] hover:bg-[#f5f6f4] hover:text-[#121212] ${className}`}>
        <Icon name="message" size={17} className="text-[#8a8f88]" />
        Send feedback
      </button>
      {open && (
        <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/30 p-3 md:items-center" onClick={() => setOpen(false)}>
          <form role="dialog" aria-label="Send feedback" onSubmit={submit} onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[440px] rounded-[20px] bg-white p-5 shadow-[0_24px_60px_rgba(18,18,18,0.25)]">
            <div className="flex items-center gap-3">
              <IconTile name="message" size={40} />
              <div>
                <h2 className="text-[17px] font-medium">Tell us what happened</h2>
                <p className="text-[13px] text-[#5f635e]">Something broken, confusing or missing. We read every message. For a person, open Support.</p>
              </div>
            </div>
            {state === "sent" ? (
              <div className="mt-5 space-y-4">
                <p className="rounded-[12px] bg-[#e6f3ec] px-4 py-3 text-[14px] text-[#1e7f4f]">Thanks. Your feedback was sent to the Go2GST team.</p>
                <button type="button" onClick={() => setOpen(false)} className="h-10 w-full rounded-[10px] bg-[#121212] text-[14px] font-medium text-white">Close</button>
              </div>
            ) : (
              <>
                <fieldset className="mt-4">
                  <legend className="text-[13px] text-[#5f635e]">How is Go2GST working for you?</legend>
                  <div className="mt-2 flex gap-2">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button key={n} type="button" aria-pressed={rating === n} onClick={() => setRating(rating === n ? null : n)}
                        className={`h-9 w-9 rounded-[10px] border text-[14px] font-medium ${rating === n ? "border-[#F6B02A] bg-[#fff6df] text-[#8a5a00]" : "border-[#e4e6e3]"}`}>{n}</button>
                    ))}
                    <span className="self-center text-[12px] text-[#7c817b]">1 is poor, 5 is great</span>
                  </div>
                </fieldset>
                <label htmlFor="feedback-message" className="mt-4 block text-[13px] text-[#5f635e]">Your message</label>
                <textarea id="feedback-message" required rows={4} maxLength={2000} value={message} onChange={(e) => setMessage(e.target.value)}
                  className="mt-1 w-full rounded-[12px] border border-[#e4e6e3] px-3 py-2 text-[14px] outline-none focus:border-[#121212]" />
                {state === "error" && <p className="mt-2 text-[13px] text-[#c2410c]">Your feedback was not sent. Check your connection and try again.</p>}
                <div className="mt-4 flex gap-2">
                  <button type="button" onClick={() => setOpen(false)} className="h-10 flex-1 rounded-[10px] border border-[#e4e6e3] text-[14px] font-medium">Cancel</button>
                  <button disabled={state === "sending" || !message.trim()} className="h-10 flex-1 rounded-[10px] bg-[#F6B02A] text-[14px] font-medium text-[#121212] disabled:opacity-50">
                    {state === "sending" ? "Sending" : "Send feedback"}
                  </button>
                </div>
              </>
            )}
          </form>
        </div>
      )}
    </>
  );
}
