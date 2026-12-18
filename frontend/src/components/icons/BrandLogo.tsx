import type { SVGProps } from "react";

/**
 * The app logo: a stack of two books, the white one on top smiling, with a
 * yellow sparkle (styles/brand-logo.css). White body, ink outline and one
 * yellow accent, like the rest of the warm theme. The top book hops and the
 * sparkle twinkles when the pointer reaches the brand link; `live` keeps it
 * moving, for the assistant avatar while an answer is being written.
 * public/favicon.svg is the same drawing without motion.
 */
type BrandLogoProps = Omit<SVGProps<SVGSVGElement>, "children"> & {
  size?: number;
  live?: boolean;
};

export function BrandLogo({
  size = 32,
  live,
  className,
  ...rest
}: BrandLogoProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      stroke="#1f1f1f"
      strokeWidth={size < 28 ? 4.6 : 4}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className ? `brand-logo ${className}` : "brand-logo"}
      data-live={live ? "" : undefined}
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      <rect className="bl-y" x={10} y={43} width={44} height={13} rx={4} />
      <path d="M17 43v13" strokeWidth={2.6} />
      <path className="bl-detail" d="M22 49.5h26" strokeWidth={2.6} />
      <g className="bl-hop">
        <rect className="bl-w" x={13} y={18} width={38} height={25} rx={5} />
        <path d="M20 18v25" strokeWidth={2.6} />
        <ellipse className="bl-eye" cx={30} cy={29} rx={2.1} ry={2.8} />
        <ellipse className="bl-eye" cx={42} cy={29} rx={2.1} ry={2.8} />
        <ellipse className="bl-cheek" cx={25.4} cy={33.4} rx={3.2} ry={2.1} />
        <ellipse className="bl-cheek" cx={46.6} cy={33.4} rx={3.2} ry={2.1} />
        <path d="M32.6 32.6q3.4 3.6 6.8 0" strokeWidth={2.8} />
      </g>
      <path
        className="bl-star bl-y"
        d="M52 3l2.2 5.8L60 11l-5.8 2.2L52 19l-2.2-5.8L44 11l5.8-2.2z"
        strokeWidth={2.6}
      />
    </svg>
  );
}
