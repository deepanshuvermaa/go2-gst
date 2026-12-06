"use client";

import { useEffect, useState } from "react";
import { askAssistant } from "@/components/tax-assistant";

// The top of every workspace page: what this page does for you, in plain words,
// and the steps to get it done. The steps start open on a first visit and stay
// closed once the person has closed them.
export function PageIntro({ id, title, summary, steps, question, action }: {
  id: string;
  title: string;
  summary: string;
  steps?: string[];
  question?: string;
  action?: React.ReactNode;
}) {
  const key = `go2gst:intro:${id}`;
  const [open, setOpen] = useState(false);
  useEffect(() => { setOpen(localStorage.getItem(key) !== "closed"); }, [key]);
  const toggle = () => { localStorage.setItem(key, open ? "closed" : "open"); setOpen(!open); };

  return (
    <header className="mb-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 max-w-[640px]">
          <h1 className="text-[26px] font-semibold leading-tight tracking-[-0.02em] text-[#121212] md:text-[30px]">{title}</h1>
          <p className="mt-1.5 text-[15px] leading-relaxed text-[#5f635e]">{summary}</p>
        </div>
        {action}
      </div>
      {(steps?.length || question) && (
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[14px]">
          {steps?.length ? (
            <button onClick={toggle} aria-expanded={open} className="font-medium text-[#8a5a00] hover:underline">
              {open ? "Hide the steps" : "How to do this"}
            </button>
          ) : null}
          {question && <button onClick={() => askAssistant(question)} className="font-medium text-[#8a5a00] hover:underline">Ask about this page</button>}
        </div>
      )}
      {open && steps?.length ? (
        <ol className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {steps.map((step, i) => (
            <li key={i} className="flex gap-3 rounded-[12px] border border-[#e4e6e3] bg-white p-3.5 text-[14px] leading-snug text-[#3d413c]">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#121212] text-[12px] font-semibold text-white">{i + 1}</span>
              <span>{step}</span>
            </li>
          ))}
        </ol>
      ) : null}
    </header>
  );
}
