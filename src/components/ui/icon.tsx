import type { CSSProperties } from "react";
import { ICONS, type IconName } from "@/lib/icons/registry";

/**
 * Renders a koboyo icon inline so it inherits `currentColor` and scales from its
 * own viewBox. koboyo icons are hand-drawn and NOT square, so we center them in a
 * square box with the default preserveAspectRatio (xMidYMid meet) — no distortion.
 */
export function Icon({
  name,
  size = 18,
  className,
  style,
  title,
}: {
  name: IconName;
  size?: number;
  className?: string;
  style?: CSSProperties;
  title?: string;
}) {
  const def = ICONS[name];
  if (!def) return null;
  return (
    <span
      className={className}
      style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: size, height: size, flexShrink: 0, lineHeight: 0, ...style }}
      role="img"
      aria-label={title || name}
      aria-hidden={title ? undefined : true}
    >
      <svg viewBox={def.vb} width={size} height={size} fill="currentColor" dangerouslySetInnerHTML={{ __html: def.body }} />
    </span>
  );
}

export type { IconName };
