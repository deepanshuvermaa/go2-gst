"use client";

import { useState } from "react";

export function Why({ children }: { children: string }) {
  const [open, setOpen] = useState(false);
  return (
    <span className="relative inline-block">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="ml-1 text-[12px] font-medium text-[#8a5a00] underline">
        Why?
      </button>
      {open && <span role="note" className="absolute left-0 z-10 mt-1 w-[240px] rounded-[10px] border border-[#e4e6e3] bg-white p-3 text-[12px] leading-snug text-[#3d413c] shadow-lg">{children}</span>}
    </span>
  );
}
