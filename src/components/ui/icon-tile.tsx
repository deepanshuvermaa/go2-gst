import { Icon, type IconName } from "./icon";

// A line icon on a quiet neutral tile. `accent` is for the one thing on a screen
// that should draw the eye (for example the next onboarding step).
export function IconTile({ name, size = 40, accent = false, className = "" }: { name: IconName; size?: number; accent?: boolean; className?: string }) {
  return (
    <span
      aria-hidden
      className={`inline-flex shrink-0 items-center justify-center rounded-[10px] border ${accent ? "border-[#F6B02A] bg-[#F6B02A] text-[#121212]" : "border-[#e4e6e3] bg-[#f6f7f5] text-[#121212]"} ${className}`}
      style={{ width: size, height: size }}
    >
      <Icon name={name} size={Math.round(size * 0.5)} />
    </span>
  );
}
