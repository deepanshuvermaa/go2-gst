"use client";

import { FACE_X, MUSTARD, TaiArt } from "./tai-art";
import { useExperiment } from "./use-experiment";

// The sign-in page's left panel (top banner on phones), with its own headline test.
export function LoginHook() {
  const { variant, next } = useExperiment("login");
  return (
    <aside className="relative flex flex-col overflow-hidden px-6 pb-0 pt-6 md:min-h-screen md:px-12 md:pt-12" style={{ background: MUSTARD }}>
      <a href="/" className="text-[20px] font-semibold tracking-[-0.03em] text-[#121212]">Go2GST</a>
      <div className="relative z-10 mt-6 max-w-[480px] md:mt-[10vh]" aria-live="polite">
        <p className="text-[clamp(24px,3vw,40px)] font-semibold leading-[1.05] tracking-[-0.03em] text-[#121212]">{variant.lead}</p>
        <p className="mt-1 font-[family-name:var(--font-serif-display)] text-[clamp(26px,3.2vw,44px)] italic leading-[1.05] text-[#121212]">{variant.punch}</p>
        <p className="mt-4 hidden max-w-[420px] text-[15px] leading-relaxed text-[#121212]/75 md:block">{variant.sub}</p>
        <button type="button" onClick={next} className="mt-4 rounded-full border-2 border-[#121212] bg-[#fff6df] px-3.5 py-1.5 text-[13px] font-semibold text-[#121212] shadow-[2px_2px_0_#121212] hover:bg-white">
          Another one
        </button>
      </div>
      <div className="relative mt-4 h-[150px] md:mt-auto md:h-[min(46vh,30vw)]">
        <div className="absolute bottom-0 left-1/2 h-full" style={{ transform: `translateX(-${FACE_X}%)` }}>
          <TaiArt glasses={1} sizes="(min-width: 768px) 55vw, 270px" />
        </div>
      </div>
    </aside>
  );
}
