import { HTMLAttributes, forwardRef } from "react";

interface CardProps extends HTMLAttributes<HTMLDivElement> {
  variant?: "default" | "surface" | "active" | "ai";
  interactive?: boolean;
}

const variants = {
  default: "bg-[#ffffff] border border-[#e4e6e3]",
  surface: "bg-[#fff6df] border border-[#fde7b8]",
  active: "bg-[#fde7b8] border border-[#F6B02A]/20",
  ai: "bg-[#fff6df] border border-[#fde7b8]",
};

export const Card = forwardRef<HTMLDivElement, CardProps>(
  ({ variant = "default", interactive, className = "", children, ...props }, ref) => (
    <div
      ref={ref}
      className={`
        rounded-[14px] p-5
        ${variants[variant]}
        ${interactive ? "cursor-pointer transition-all duration-200 hover:shadow-[0_4px_16px_rgba(26,26,46,0.06)] hover:border-[#7c817b]" : ""}
        ${className}
      `}
      {...props}
    >
      {children}
    </div>
  )
);

Card.displayName = "Card";
