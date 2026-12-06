"use client";

export function TopBar({ title = "Go2GST" }: { title?: string }) {
  return (
    <header className="md:hidden sticky top-0 z-40 h-[56px] bg-[rgba(252,252,252,0.92)] backdrop-blur-[16px] border-b border-[#e4e6e3] flex items-center justify-between px-5">
      <span className="font-[family-name:var(--font-serif-display)] font-normal text-[15px] font-semibold text-[#121212]">{title}</span>
      <div className="w-7 h-7 rounded-[8px] bg-[#eef1fb] flex items-center justify-center">
        <span className="text-[11px] font-semibold text-[#3b5bdb]">U</span>
      </div>
    </header>
  );
}
