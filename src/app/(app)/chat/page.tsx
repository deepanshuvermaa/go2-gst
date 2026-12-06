"use client";

import { useEffect } from "react";
import { askAssistant } from "@/components/tax-assistant";
import { IconTile } from "@/components/ui/icon-tile";

// The assistant lives in the floating button on every page; this route opens it.
export default function ChatPage() {
  useEffect(() => { askAssistant(); }, []);
  return (
    <div className="flex flex-col items-center gap-4 py-20 text-center">
      <IconTile name="ai" size={64} />
      <h1 className="text-[26px] font-semibold leading-tight tracking-[-0.02em] md:text-[30px]">Tax assistant</h1>
      <p className="max-w-[460px] text-[15px] text-[#5f635e]">The assistant is always one tap away in the bottom right corner of every page.</p>
      <button onClick={() => askAssistant()} className="rounded-[10px] bg-[#F6B02A] px-5 py-3 text-[14px] font-medium text-[#121212]">Open the assistant</button>
    </div>
  );
}
