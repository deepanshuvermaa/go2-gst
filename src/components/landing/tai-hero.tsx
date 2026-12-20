"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { FACE_X, MUSTARD, TaiArt } from "./tai-art";
import { useExperiment } from "./use-experiment";

const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#121212]";
const HERO_JOBS = [
  "Scan a bill",
  "Check before you buy",
  "Find leaking GST",
  "Match GSTR-2B",
  "Bank statements",
  "GST and tax drafts",
  "Share with your CA",
] as const;

// Scroll stages, as a share of the hero's scroll distance.
const stage = (p: number, from: number, to: number) => Math.min(Math.max((p - from) / (to - from), 0), 1);

export function TaiHero() {
  const section = useRef<HTMLElement>(null);
  const [progress, setProgress] = useState(0);
  const [spin, setSpin] = useState(0);
  const [fading, setFading] = useState(false);
  const { variant, next, clicked } = useExperiment("hero");

  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      const el = section.current;
      if (!el) return;
      const distance = el.offsetHeight - window.innerHeight;
      setProgress(distance > 0 ? stage(-el.getBoundingClientRect().top / distance, 0, 1) : 1);
    };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(update); };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => { window.removeEventListener("scroll", onScroll); window.removeEventListener("resize", onScroll); cancelAnimationFrame(frame); };
  }, []);

  function refresh() {
    setSpin((s) => s + 360);
    setFading(true);
    setTimeout(() => { next(); setFading(false); }, 160);
  }

  const rain = stage(progress, 0.55, 0.7);

  return (
    <section ref={section} aria-label="Go2GST" className="relative -mt-14 h-[168vh]" style={{ background: MUSTARD }}>
      <div className="sticky top-0 flex h-[100svh] flex-col overflow-hidden lg:block">
        {/* Headline column. On large screens it takes the left half; on phones it sits above the art. */}
        <div className="pointer-events-none relative z-20 mx-auto flex w-full max-w-[1180px] flex-col px-5 pt-[80px] lg:h-full lg:justify-center lg:pt-14">
          <div className="pointer-events-auto lg:w-1/2 lg:pr-8" aria-live="polite">
            <p className="mb-3 font-[family-name:var(--font-geist-mono)] text-[12px] uppercase tracking-[0.08em] text-[#121212]/70">Tax helper for freelancers, creators and small businesses</p>
            <h1 className={`text-[#121212] transition-opacity duration-150 ${fading ? "opacity-0" : "opacity-100"}`}>
              <span className="block text-[clamp(27px,3.6vw,54px)] font-semibold leading-[1.04] tracking-[-0.03em]">{variant.lead}</span>
              <span className="mt-1 block font-[family-name:var(--font-serif-display)] text-[clamp(29px,3.9vw,58px)] italic leading-[1.04]">{variant.punch}</span>
            </h1>
            <p className={`mt-4 max-w-[460px] text-[15px] leading-relaxed text-[#121212]/80 transition-opacity duration-150 [@media(max-height:760px)_and_(max-width:1023px)]:hidden md:text-[17px] lg:mt-5 ${fading ? "opacity-0" : "opacity-100"}`}>{variant.sub}</p>
            <div className="mt-5 flex flex-wrap items-center gap-2.5 lg:mt-7">
              <Link href="/login?from=hero" onClick={clicked}
                className={`inline-flex items-center gap-2 rounded-[12px] border-2 border-[#121212] bg-[#121212] px-5 py-3 text-[15px] font-semibold text-white shadow-[3px_3px_0_#fff6df] active:translate-x-0.5 active:translate-y-0.5 lg:px-6 lg:py-3.5 ${focus}`}>
                Start free
                <svg viewBox="0 0 16 16" className="h-4 w-4" aria-hidden><path d="M3 8h9m-4-4 4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.8" /></svg>
              </Link>
              <Link href="#features" className={`rounded-[12px] border-2 border-[#121212] bg-[#fff6df] px-4 py-3 text-[14px] font-semibold text-[#121212] shadow-[3px_3px_0_#121212] lg:px-5 lg:py-3.5 ${focus}`}>
                See every feature
              </Link>
            </div>
            <ul className="mt-4 flex max-w-[460px] flex-wrap gap-1.5 lg:mt-5">
              {HERO_JOBS.map((job) => (
                <li key={job} className="rounded-full border border-[#121212]/20 bg-[#fff6df]/80 px-2.5 py-1 text-[12px] font-medium text-[#121212]">{job}</li>
              ))}
            </ul>
            <p className={`mt-4 hidden text-[13px] text-[#121212]/70 transition-opacity lg:block ${progress > 0.05 ? "opacity-0" : "opacity-100"}`}>Scroll for what Go2GST does and every feature.</p>
          </div>
        </div>

        {/* The art is anchored so her face sits at the centre of the right half (large
            screens) or of the screen (phones). On phones it fills the space under the buttons. */}
        <div className="relative min-h-0 flex-1 lg:static">
        <div className="absolute bottom-[-4%] left-1/2 h-[min(104%,118vw)] lg:left-[calc(50%+min(295px,25vw))] lg:h-[min(80svh,calc(100svh-110px))]"
          style={{ transform: `translateX(-${FACE_X}%)` }}>
          <TaiArt glasses={stage(progress, 0.12, 0.45)} rain={rain} scroll={progress} priority sizes="(min-width: 1024px) 80vh, 160vw">
            <div className="absolute bottom-[22%] w-[260px] rounded-[14px] border-2 border-[#121212] bg-[#121212] p-3 text-white shadow-[3px_3px_0_#fff6df] lg:bottom-[24%]"
              style={{ left: `${FACE_X}%`, opacity: rain, transform: `translate(-50%, ${(1 - rain) * 20}px)` }} aria-hidden={rain < 0.5}>
              <p className="text-[12px] font-medium text-[#5fd49a]">Credit protected this month</p>
              <p className="mt-0.5 font-[family-name:var(--font-geist-mono)] text-[20px] font-semibold tabular-nums">₹48,250</p>
              <p className="text-[12px] text-white/60">Matched with the GST portal · 0 notices</p>
            </div>
            <button type="button" onClick={refresh} style={{ left: `${FACE_X}%` }}
              className={`absolute bottom-[10%] inline-flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-full border-2 border-[#121212] bg-[#fff6df] px-4 py-2 text-[14px] font-semibold text-[#121212] shadow-[3px_3px_0_#121212] hover:bg-white active:translate-y-0.5 ${focus}`}>
              Refresh Tai&apos;s mood
              <svg viewBox="0 0 16 16" className="h-4 w-4 transition-transform duration-300" style={{ transform: `rotate(${spin}deg)` }} aria-hidden>
                <path d="M13 8a5 5 0 1 1-1.5-3.6M13 2.5v2.5h-2.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              </svg>
            </button>
          </TaiArt>
        </div>
        </div>
      </div>
    </section>
  );
}
