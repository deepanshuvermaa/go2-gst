import Image from "next/image";

export const MUSTARD = "#F6B02A"; // sampled from the illustration's background, so the image has no visible edge

// Measured on the 1024x576 source: eye centres at (478,172) and (568,178), so the
// head tilts 3.8 degrees clockwise. In the glasses' 130x34 viewBox the lens
// centres are 56 units apart at y=13, which sets the width and anchor below.
const EYES = { x: (523 / 1024) * 100, y: (175 / 576) * 100, width: (90.2 / 56) * 130 / 1024 * 100, tilt: 3.8, anchorY: (13 / 34) * 100 };
export const FACE_X = EYES.x; // horizontal centre of the face, in % of the image width

const RAIN = [
  { kind: "500", x: 30, seed: 0.05, spin: 190 }, { kind: "coin", x: 38, seed: 0.55, spin: 360 },
  { kind: "2000", x: 45, seed: 0.3, spin: -210 }, { kind: "coin", x: 52, seed: 0.8, spin: 340 },
  { kind: "500", x: 60, seed: 0.15, spin: 175 }, { kind: "coin", x: 66, seed: 0.65, spin: 360 },
  { kind: "2000", x: 72, seed: 0.4, spin: -195 }, { kind: "coin", x: 79, seed: 0.9, spin: 350 },
  { kind: "500", x: 34, seed: 0.72, spin: 210 },
] as const;

function Note({ kind }: { kind: "500" | "2000" | "coin" }) {
  if (kind === "coin") return <span className="flex h-6 w-6 items-center justify-center rounded-full border-[1.5px] border-[#121212] bg-[#ffe066] text-[11px] font-bold text-[#121212]">₹</span>;
  return (
    <span className={`flex h-7 w-14 items-center justify-between rounded-[5px] border-[1.5px] border-[#121212] px-1.5 font-[family-name:var(--font-geist-mono)] text-[9px] font-bold text-[#121212] ${kind === "500" ? "bg-[#d4dfc7]" : "bg-[#f5c6ec]"}`}>
      ₹{kind === "500" ? "500" : "2K"}<span className="h-3 w-3 rounded-full border border-[#121212]/50" />
    </span>
  );
}

/**
 * The illustration with its overlays, positioned in percentages of the image so
 * they stay on her face at any size. `glasses` and `rain` run from 0 to 1;
 * `scroll` (0 to 1) moves the notes for visitors who switched animations off.
 */
export function TaiArt({ glasses, rain = 0, scroll = 0, priority = false, sizes, children }: {
  glasses: number; rain?: number; scroll?: number; priority?: boolean; sizes: string; children?: React.ReactNode;
}) {
  // Drop from above with a small overshoot as it lands.
  const g = Math.min(Math.max(glasses, 0), 1);
  const landed = g === 0 ? 0 : 1 + 2.70158 * (g - 1) ** 3 + 1.70158 * (g - 1) ** 2;

  return (
    <div className="relative aspect-[1024/576] h-full">
      <Image src="/hero-tai.webp" alt="Sketch of Tai smiling, in a saree" fill priority={priority} sizes={sizes} className="select-none object-contain" />

      <div className="pointer-events-none absolute" style={{ left: `${EYES.x}%`, top: `${EYES.y}%`, width: `${EYES.width}%` }}>
        <div style={{
          transformOrigin: `50% ${EYES.anchorY}%`,
          transform: `translate(-50%, ${-EYES.anchorY - 420 * (1 - landed)}%) rotate(${EYES.tilt}deg)`,
          opacity: Math.min(g * 4, 1),
        }}>
          <svg viewBox="0 0 130 34" className="block h-auto w-full drop-shadow-[0_3px_3px_rgba(0,0,0,0.3)]" aria-hidden>
            <path fill="#121212" d="M0 6h16v5H0zM0 10h6v5H0zM14 2h46v6H14zM16 8h42v12H16zM20 20h34v5H20zM58 4h14v6H58zM70 2h46v6H70zM72 8h42v12H72zM76 20h34v5H76zM114 5h16v5h-16z" />
            <path fill="#fff" d="M22 8h4v4h-4zM26 12h4v4h-4zM30 8h4v4h-4zM34 12h4v4h-4zM78 8h4v4h-4zM82 12h4v4h-4zM86 8h4v4h-4zM90 12h4v4h-4z" />
            {g >= 1 && <path className="opacity-0 motion-safe:animate-[glint_2.6s_ease-in-out_infinite]" fill={MUSTARD} d="M28 4h6v18h-6zM84 4h6v18h-6z" />}
          </svg>
        </div>
      </div>

      {rain > 0 && (
        <div aria-hidden className="pointer-events-none absolute inset-x-0 -top-[30%] bottom-0 overflow-hidden" style={{ opacity: rain }}>
          {RAIN.map((r, i) => {
            const phase = (scroll * 2.5 + r.seed) % 1;
            return (
              <span key={i} className="absolute top-0 motion-safe:![transform:none]"
                style={{ left: `${r.x}%`, transform: `translateY(${phase * 640}px) rotate(${phase * r.spin}deg)` }}>
                <span className="block motion-safe:animate-[money-fall_linear_infinite]" style={{ animationDuration: `${2.4 + (i % 4) * 0.35}s`, animationDelay: `${-r.seed * 3}s` }}>
                  <Note kind={r.kind} />
                </span>
              </span>
            );
          })}
        </div>
      )}
      {children}
    </div>
  );
}
