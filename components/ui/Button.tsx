import { ButtonHTMLAttributes, forwardRef } from "react";
import Link from "next/link";

type Variant = "primary" | "outline" | "danger" | "ghost";

const variantClasses: Record<Variant, string> = {
  primary: "bg-brand-cyan text-ink hover:bg-brand-cyan-deep hover:text-white",
  outline: "border border-line bg-surface text-ink hover:border-brand-cyan-deep",
  danger: "bg-brand-red-deep text-white hover:opacity-90",
  ghost: "bg-transparent text-ink hover:bg-surface-2",
};

const baseCommon =
  "keep-words inline-flex items-center justify-center gap-2 rounded-full min-h-11 text-sm font-semibold transition-colors disabled:opacity-50 disabled:pointer-events-none";
const base = `${baseCommon} px-5`;
/** Narrower sides, for buttons that sit two to a row on a phone. */
const baseCompact = `${baseCommon} px-3`;

export const Button = forwardRef<
  HTMLButtonElement,
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; loading?: boolean; compact?: boolean }
>(({ variant = "primary", loading, compact, className = "", children, disabled, ...props }, ref) => (
  <button
    ref={ref}
    disabled={disabled || loading}
    className={`${compact ? baseCompact : base} ${variantClasses[variant]} ${className}`}
    {...props}
  >
    {loading && (
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
    )}
    {children}
  </button>
));
Button.displayName = "Button";

export function LinkButton({
  href,
  variant = "primary",
  className = "",
  compact,
  ariaLabel,
  children,
}: {
  href: string;
  variant?: Variant;
  compact?: boolean;
  className?: string;
  /** Spoken name when the visible text alone isn't enough (e.g. "Message David Pagni"). */
  ariaLabel?: string;
  children: React.ReactNode;
}) {
  return (
    <Link href={href} aria-label={ariaLabel} className={`${compact ? baseCompact : base} ${variantClasses[variant]} ${className}`}>
      {children}
    </Link>
  );
}
