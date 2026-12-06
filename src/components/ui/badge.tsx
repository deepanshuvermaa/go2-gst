import { HTMLAttributes } from "react";

type BadgeVariant = "default" | "success" | "warning" | "error" | "primary" | "ai" | "muted" | "info" | "danger";

interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
}

const variants: Record<BadgeVariant, string> = {
  default: "bg-[#eef1fb] text-[#5f635e]",
  muted: "bg-[#eef1fb] text-[#7c817b]",
  success: "bg-[#1e7f4f]/10 text-[#1e7f4f]",
  warning: "bg-[#b45309]/10 text-[#b45309]",
  error: "bg-[#c2410c]/10 text-[#c2410c]",
  danger: "bg-[#c2410c]/10 text-[#c2410c]",
  info: "bg-[#3b82f6]/10 text-[#3b82f6]",
  primary: "bg-[#d6e4ff] text-[#3b5bdb]",
  ai: "bg-gradient-to-r from-[#3b5bdb]/10 to-[#2f4cc4]/10 text-[#3b5bdb]",
};

export function Badge({ variant = "default", className = "", children, ...props }: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[12px] font-medium ${variants[variant]} ${className}`}
      {...props}
    >
      {children}
    </span>
  );
}
