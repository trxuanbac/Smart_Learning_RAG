import type { SVGProps } from "react";

/**
 * The app logo: a yellow spiral notebook with a paper label and a smiling
 * face, on a hard ink shadow like the paper cards of the warm theme
 * (styles/brand-logo.css). On hover of the brand link the notebook hops and
 * blinks; `live` keeps it moving, for the assistant avatar while an answer
 * is being written. public/brand/notebook.svg (and favicon.svg) is the same drawing without motion.
 */
type BrandLogoProps = Omit<SVGProps<SVGSVGElement>, "children"> & {
  size?: number;
  live?: boolean;
};

const RINGS = [17, 25, 33, 41];

export function BrandLogo({
  size = 32,
  live,
  className,
  ...rest
}: BrandLogoProps) {
  // Thicker ink when drawn small so the notebook still reads at 16–24px.
  const k = size < 28 ? 1.25 : 1;
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      stroke="#1f1f1f"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className ? `brand-logo ${className}` : "brand-logo"}
      data-live={live ? "" : undefined}
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      <rect
        className="bl-sh"
        x={13.5}
        y={13.5}
        width={42}
        height={46}
        rx={7}
        stroke="none"
      />
      <g className="bl-hop">
        <rect
          className="bl-y"
          x={10}
          y={10}
          width={42}
          height={46}
          rx={7}
          strokeWidth={3.6 * k}
        />
        {RINGS.map((x) => (
          <rect
            key={x}
            className="bl-w"
            x={x}
            y={4.5}
            width={4.5}
            height={11}
            rx={2.25}
            strokeWidth={2.6 * k}
          />
        ))}
        <rect
          className="bl-w"
          x={16.5}
          y={20}
          width={29}
          height={12}
          rx={3.5}
          strokeWidth={2.8 * k}
        />
        <path className="bl-detail" d="M21 26h15" strokeWidth={2.6 * k} />
        <ellipse className="bl-eye" cx={25} cy={41.5} rx={2.1} ry={2.7} />
        <ellipse className="bl-eye" cx={37} cy={41.5} rx={2.1} ry={2.7} />
        <ellipse className="bl-cheek" cx={19.8} cy={46} rx={2.8} ry={1.8} />
        <ellipse className="bl-cheek" cx={42.2} cy={46} rx={2.8} ry={1.8} />
        <path d="M28.5 45q2.5 3 5 0" strokeWidth={2.6 * k} />
      </g>
    </svg>
  );
}
