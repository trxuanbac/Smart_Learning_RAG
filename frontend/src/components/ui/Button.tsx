import type { ButtonHTMLAttributes } from "react";
import { cn } from "../../utils/cn";
type Variant = "primary" | "outline" | "ghost" | "danger";
export function buttonClass(variant: Variant = "primary") {
  return `button button-${variant}`;
}
export function Button({
  variant = "primary",
  className,
  type = "button",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      type={type}
      className={cn(buttonClass(variant), className)}
      {...props}
    />
  );
}
