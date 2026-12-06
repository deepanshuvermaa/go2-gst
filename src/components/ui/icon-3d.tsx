import { Icon, type IconName } from "./icon";

// Each tone is a lit-from-above gradient, a darker rim and a coloured glow, so the
// tile reads as a raised, glossy object rather than a flat badge.
const TONES = {
  blue: ["#7d97ff", "#3b5bdb", "#2a43a8", "59,91,219"],
  green: ["#5fe0a0", "#1e9e62", "#14704a", "30,158,98"],
  amber: ["#ffd27a", "#f29a16", "#b86a00", "242,154,22"],
  coral: ["#ff9a85", "#e8553c", "#ad3420", "232,85,60"],
  violet: ["#b9a2ff", "#7c5ce8", "#5638b8", "124,92,232"],
  teal: ["#6be3e0", "#139c9a", "#0b6e6c", "19,156,154"],
  pink: ["#ff9dcb", "#e2468f", "#a8296a", "226,70,143"],
  slate: ["#a9b0bb", "#5b6472", "#3a414c", "91,100,114"],
} as const;

export type Tone = keyof typeof TONES;

export function Icon3D({ name, tone = "blue", size = 44, className = "" }: { name: IconName; tone?: Tone; size?: number; className?: string }) {
  const [top, mid, rim, glow] = TONES[tone];
  return (
    <span
      aria-hidden
      className={`relative inline-flex shrink-0 items-center justify-center text-white ${className}`}
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.3,
        background: `linear-gradient(160deg, ${top} 0%, ${mid} 55%, ${rim} 100%)`,
        boxShadow: `inset 0 ${size * 0.04}px 0 rgba(255,255,255,0.45), inset 0 -${size * 0.07}px ${size * 0.1}px rgba(0,0,0,0.18), 0 ${size * 0.14}px ${size * 0.32}px -${size * 0.08}px rgba(${glow},0.55)`,
      }}
    >
      <span
        className="pointer-events-none absolute inset-x-[12%] top-[6%] h-[42%] rounded-[40%]"
        style={{ background: "linear-gradient(180deg, rgba(255,255,255,0.42), rgba(255,255,255,0))" }}
      />
      <Icon name={name} size={Math.round(size * 0.56)} className="relative drop-shadow-[0_1px_1px_rgba(0,0,0,0.25)]" />
    </span>
  );
}
