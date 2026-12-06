"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { HERO_COOKIE, HERO_EXPERIMENT, HERO_VARIANTS, isHeroVariant } from "@/lib/hero-variants";

const MUSTARD = "#F6B02A"; // sampled from the illustration's background, so the image has no visible edge
const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#121212]";

function track(event: "view" | "refresh" | "cta", variant: string) {
  fetch("/api/experiment", {
    method: "POST", keepalive: true, headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ experiment: HERO_EXPERIMENT, variant, event }),
  }).catch(() => undefined);
}

// Falling notes and coins for the last scroll stage. Fixed positions keep the
// server and client render identical.
const RAIN = [
  { kind: "500", left: 4, dur: 3.0, delay: 0 }, { kind: "coin", left: 14, dur: 2.4, delay: 0.4 },
  { kind: "2000", left: 24, dur: 3.4, delay: 1.1 }, { kind: "coin", left: 36, dur: 2.2, delay: 0.2 },
  { kind: "500", left: 58, dur: 3.2, delay: 0.8 }, { kind: "coin", left: 68, dur: 2.6, delay: 1.5 },
  { kind: "2000", left: 78, dur: 2.9, delay: 0.3 }, { kind: "coin", left: 87, dur: 2.3, delay: 1.0 },
  { kind: "500", left: 93, dur: 3.3, delay: 1.7 },
] as const;

export function TaiHero() {
  const track_ = useRef<HTMLElement>(null);
  const [variant, setVariant] = useState(0);
  const [assigned, setAssigned] = useState<string | null>(null);
  const [visible, setVisible] = useState(false);
  const [progress, setProgress] = useState(0);
  const [spin, setSpin] = useState(0);

  // A/B assignment: the first headline a visitor sees sticks to them.
  useEffect(() => {
    const stored = localStorage.getItem(HERO_COOKIE);
    const id = isHeroVariant(stored) ? stored : HERO_VARIANTS[Math.floor(Math.random() * HERO_VARIANTS.length)].id;
    localStorage.setItem(HERO_COOKIE, id);
    document.cookie = `${HERO_COOKIE}=${id}; path=/; max-age=2592000; samesite=lax`;
    setVariant(HERO_VARIANTS.findIndex((v) => v.id === id));
    setAssigned(id);
    setVisible(true);
    track("view", id);
  }, []);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { setProgress(0.8); return; }
    let frame = 0;
    const update = () => {
      frame = 0;
      const el = track_.current;
      if (!el) return;
      const distance = el.offsetHeight - window.innerHeight;
      setProgress(distance > 0 ? Math.min(Math.max(-el.getBoundingClientRect().top / distance, 0), 1) : 1);
    };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(update); };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => { window.removeEventListener("scroll", onScroll); window.removeEventListener("resize", onScroll); cancelAnimationFrame(frame); };
  }, []);

  function refresh() {
    setSpin((s) => s + 360);
    setVisible(false);
    setTimeout(() => { setVariant((v) => (v + 1) % HERO_VARIANTS.length); setVisible(true); }, 180);
    if (assigned) track("refresh", assigned);
  }

  // Stage 2: the shades drop onto her eyes with a small overshoot.
  const g = Math.min(Math.max((progress - 0.15) / 0.4, 0), 1);
  const eased = g === 0 ? 0 : 1 + 2.70158 * (g - 1) ** 3 + 1.70158 * (g - 1) ** 2;
  // Stage 3: money rain and the credit card.
  const rain = Math.min(Math.max((progress - 0.6) / 0.15, 0), 1);
  const copy = HERO_VARIANTS[variant];

  return (
    <section ref={track_} aria-label="Go2GST" className="relative -mt-14 h-[200vh]" style={{ background: MUSTARD }}>
      <div className="sticky top-0 flex h-[100svh] flex-col overflow-hidden md:block">
        <div className="relative z-10 mx-auto w-full max-w-[1240px] px-5 pt-24 md:pt-[18vh]">
          <div className="max-w-[560px]" aria-live="polite">
            <h1 className={`text-[#121212] transition-opacity duration-200 ${visible ? "opacity-100" : "opacity-0"}`}>
              <span className="block text-[clamp(30px,4.2vw,58px)] font-semibold leading-[1.02] tracking-[-0.03em]">{copy.lead}</span>
              <span className="mt-1 block font-[family-name:var(--font-serif-display)] text-[clamp(32px,4.4vw,62px)] italic leading-[1.02]">{copy.punch}</span>
            </h1>
            <p className={`mt-5 max-w-[470px] text-[16px] leading-relaxed text-[#121212]/80 transition-opacity duration-200 md:text-[17px] ${visible ? "opacity-100" : "opacity-0"}`}>{copy.sub}</p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Link href="/login?from=hero" onClick={() => assigned && track("cta", assigned)}
                className={`inline-flex items-center gap-2 rounded-[14px] border-2 border-[#121212] bg-[#121212] px-6 py-3.5 text-[15px] font-semibold text-white shadow-[4px_4px_0_#fff6df] transition-transform active:translate-x-0.5 active:translate-y-0.5 ${focus}`}>
                Protect my margins free
                <svg viewBox="0 0 16 16" className="h-4 w-4" aria-hidden><path d="M3 8h9m-4-4 4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.8" /></svg>
              </Link>
              <Link href="/tools" onClick={() => assigned && track("cta", assigned)}
                className={`rounded-[14px] border-2 border-[#121212] bg-[#fff6df] px-5 py-3.5 text-[14px] font-semibold text-[#121212] shadow-[3px_3px_0_#121212] ${focus}`}>
                Check my lost credit
              </Link>
            </div>
            <p className={`mt-6 hidden text-[13px] text-[#121212]/70 transition-opacity md:block ${progress > 0.08 ? "opacity-0" : "opacity-100"}`}>Scroll down. Tai has a look for the taxman.</p>
          </div>
        </div>

        {/* The illustration. Overlays are positioned in percentages of the image itself. */}
        <div className="relative mt-auto aspect-[1024/576] w-[150%] -translate-x-[16%] self-start md:absolute md:bottom-0 md:right-[-4vw] md:mt-0 md:w-[min(64vw,1120px)] md:translate-x-0">
          <Image src="/hero-tai.webp" alt="Sketch of Tai smiling, in a saree" fill priority sizes="(min-width: 768px) 64vw, 150vw" className="select-none object-contain" />

          <div className="pointer-events-none absolute left-[49%] top-[25.6%] w-[22.7%]"
            style={{ transform: `translate(-50%, ${(-260 * (1 - eased)).toFixed(1)}%) rotate(-2deg)`, opacity: Math.min(g * 3.5, 1) }}>
            <svg viewBox="0 0 130 34" className="h-auto w-full drop-shadow-[0_4px_4px_rgba(0,0,0,0.28)]" aria-hidden>
              <path fill="#121212" d="M0 6h16v5H0zM0 10h6v5H0zM14 2h46v6H14zM16 8h42v12H16zM20 20h34v5H20zM58 4h14v6H58zM70 2h46v6H70zM72 8h42v12H72zM76 20h34v5H76zM114 5h16v5h-16z" />
              <path fill="#fff" d="M22 8h4v4h-4zM26 12h4v4h-4zM30 8h4v4h-4zM34 12h4v4h-4zM78 8h4v4h-4zM82 12h4v4h-4zM86 8h4v4h-4zM90 12h4v4h-4z" />
              {g > 0.92 && <g className="motion-safe:animate-[glint_2.6s_ease-in-out_infinite]"><path fill={MUSTARD} d="M28 4h6v18h-6zM84 4h6v18h-6z" /></g>}
            </svg>
          </div>

          <div aria-hidden className="pointer-events-none absolute inset-x-0 -top-[10%] bottom-0 overflow-hidden motion-reduce:hidden" style={{ opacity: rain }}>
            {rain > 0 && RAIN.map((r, i) => (
              <span key={i} className="absolute top-0 animate-[money-fall_linear_infinite]" style={{ left: `${r.left}%`, animationDuration: `${r.dur}s`, animationDelay: `${r.delay}s` }}>
                {r.kind === "coin" ? (
                  <span className="flex h-6 w-6 items-center justify-center rounded-full border-[1.5px] border-[#121212] bg-[#ffe066] text-[11px] font-bold">₹</span>
                ) : (
                  <span className={`flex h-7 w-14 items-center justify-between rounded-[5px] border-[1.5px] border-[#121212] px-1.5 font-[family-name:var(--font-geist-mono)] text-[9px] font-bold ${r.kind === "500" ? "bg-[#d4dfc7]" : "bg-[#f5c6ec]"}`}>
                    ₹{r.kind === "500" ? "500" : "2K"}<span className="h-3 w-3 rounded-full border border-[#121212]/50" />
                  </span>
                )}
              </span>
            ))}
          </div>

          <div className="absolute left-[4%] top-[50%] hidden w-[260px] md:block rounded-[16px] border-2 border-[#121212] bg-[#121212] p-3 text-white shadow-[4px_4px_0_#fff6df] transition-all duration-300"
            style={{ opacity: rain, transform: `translateY(${(1 - rain) * 24}px)` }} aria-hidden={rain < 0.5}>
            <p className="text-[12px] font-medium text-[#5fd49a]">Credit protected this month</p>
            <p className="mt-0.5 font-[family-name:var(--font-geist-mono)] text-[20px] font-semibold tabular-nums">₹48,250</p>
            <p className="text-[12px] text-white/60">Matched with GSTR-2B · 0 notices</p>
          </div>

          <button type="button" onClick={refresh}
            className={`absolute bottom-[7%] left-[49%] inline-flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-full border-2 border-[#121212] bg-[#fff6df] px-4 py-2 text-[14px] font-semibold text-[#121212] shadow-[3px_3px_0_#121212] hover:bg-white active:translate-y-0.5 ${focus}`}>
            Refresh Tai&apos;s mood
            <svg viewBox="0 0 16 16" className="h-4 w-4 transition-transform duration-300" style={{ transform: `rotate(${spin}deg)` }} aria-hidden>
              <path d="M13 8a5 5 0 1 1-1.5-3.6M13 2.5v2.5h-2.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
          </button>
        </div>
      </div>
    </section>
  );
}
