import type { ComponentProps, MouseEvent, ReactNode } from "react";

import { cn } from "@/lib/cn";

import { Spinner } from "./Spinner";

type ButtonSize = "sm" | "md" | "lg";
type ButtonVariant = "primary" | "secondary" | "tertiary" | "destructive" | "ghost";

export type ButtonProps = ComponentProps<"button"> & {
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
  size?: ButtonSize;
  variant?: ButtonVariant;
  /** Stretch to the container width. */
  block?: boolean;
  /**
   * Shows a spinner in place of `leftIcon` and ignores presses. The button keeps the focus, which
   * `disabled` would take away from someone who has just pressed it (ADR-0078).
   */
  loading?: boolean;
};

const hasText = (value: unknown) => typeof value === "string" && value.trim().length > 0;

/** Enter in a form's field presses its submit button too, so this also stops the form. */
const ignorePress = (event: MouseEvent) => event.preventDefault();

export const Button = ({
  children,
  leftIcon,
  rightIcon,
  size = "md",
  variant = "primary",
  block = false,
  loading = false,
  className,
  type = "button",
  onClick,
  ...props
}: ButtonProps) => {
  if (process.env.NODE_ENV !== "production") {
    const isIconOnly = !children && Boolean(leftIcon || rightIcon);
    if (isIconOnly && !hasText(props["aria-label"]) && !hasText(props["aria-labelledby"])) {
      console.warn("[Button] Icon-only buttons must have an aria-label for accessibility.");
    }
  }

  const leading = loading ? (
    <Spinner size="sm" />
  ) : leftIcon ? (
    <span className="inline-flex">{leftIcon}</span>
  ) : null;

  return (
    <button
      type={type}
      onClick={loading ? ignorePress : onClick}
      aria-disabled={loading || undefined}
      aria-busy={loading || undefined}
      data-variant={variant}
      data-size={size}
      className={cn("button", block ? "w-full" : "w-auto", className)}
      {...props}
    >
      {leading}
      {children ? <span className="truncate">{children}</span> : null}
      {rightIcon ? <span className="inline-flex">{rightIcon}</span> : null}
    </button>
  );
};
