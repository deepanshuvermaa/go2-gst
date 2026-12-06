import Link from "next/link";

// Header and footer shared by the public tool pages.
export function ToolsChrome({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-[#f4f5f3] text-[#121212]">
      <header className="border-b border-[#e4e6e3] bg-white">
        <nav aria-label="Site" className="mx-auto flex h-14 max-w-[1080px] items-center justify-between px-5">
          <Link href="/" className="text-[19px] font-semibold tracking-[-0.03em]">Go2GST</Link>
          <div className="flex items-center gap-1">
            <Link href="/tools" className="rounded-[8px] px-3 py-2 text-[14px] text-[#4b4f4a] hover:text-[#121212]">All calculators</Link>
            <Link href="/login" className="rounded-[9px] bg-[#121212] px-3.5 py-2 text-[14px] font-medium text-white">Start free</Link>
          </div>
        </nav>
      </header>
      <main className="mx-auto max-w-[1080px] px-5 py-8 md:py-12">{children}</main>
      <section className="mx-auto max-w-[1080px] px-5 pb-12">
        <div className="flex flex-col gap-4 rounded-[18px] bg-[#F6B02A] p-6 md:flex-row md:items-center md:justify-between md:p-8">
          <div>
            <p className="text-[20px] font-semibold tracking-[-0.02em]">Running a business? Go2GST does your GST for you.</p>
            <p className="mt-1 text-[15px] text-[#121212]/75">Click a photo of a bill. We find the GST you can claim back and prepare your return. No accountant needed for the routine work.</p>
          </div>
          <Link href="/login?from=tools" className="shrink-0 rounded-[12px] bg-[#121212] px-5 py-3 text-center text-[15px] font-semibold text-white">Try it free</Link>
        </div>
        <p className="mt-6 text-[13px] text-[#6b7069]">These calculators give estimates under the rules for FY 2025-26. For a large decision, confirm with the income tax or GST portal.</p>
      </section>
    </div>
  );
}
