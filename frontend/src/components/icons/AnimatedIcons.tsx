import type { ReactNode, SVGProps } from "react";

/**
 * Hand-drawn navigation icons that move (styles/animated-icons.css).
 *
 * Each icon is drawn on a 24px grid in ballpoint strokes. Its parts carry
 * classes so CSS can give every icon its own small motion when the pointer
 * arrives on the row (the clock winds back, a friend joins in, the flask
 * bubbles), and every stroke has pathLength=1 so the icon can draw itself in
 * when its row becomes active. Nothing loops; reduced motion turns it all off.
 */
type IconProps = Omit<SVGProps<SVGSVGElement>, "children"> & {
  size?: number;
};

function Base({
  name,
  size = 18,
  className,
  children,
  ...rest
}: IconProps & { name: string; children: ReactNode }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className ? `anim-icon ${className}` : "anim-icon"}
      data-icon={name}
      focusable="false"
      {...rest}
    >
      {children}
    </svg>
  );
}

/** Every stroke is normalised to length 1 for the draw-in effect. */
const d = { pathLength: 1, className: "ai-stroke" } as const;

export function DashboardIcon(props: IconProps) {
  return (
    <Base name="dashboard" {...props}>
      <rect
        {...d}
        className="ai-stroke ai-tile"
        x={3}
        y={3}
        width={7}
        height={9}
        rx={1.6}
      />
      <rect
        {...d}
        className="ai-stroke ai-tile"
        x={14}
        y={3}
        width={7}
        height={5}
        rx={1.6}
      />
      <rect
        {...d}
        className="ai-stroke ai-tile"
        x={14}
        y={12}
        width={7}
        height={9}
        rx={1.6}
      />
      <rect
        {...d}
        className="ai-stroke ai-tile"
        x={3}
        y={16}
        width={7}
        height={5}
        rx={1.6}
      />
    </Base>
  );
}

export function MajorsIcon(props: IconProps) {
  return (
    <Base name="majors" {...props}>
      <g className="ai-cap">
        <path {...d} d="M22 9.5 12 4.5 2 9.5l10 5 10-5z" />
        <g className="ai-tassel">
          <path {...d} d="M21.5 10v5.2" />
          <circle
            className="ai-fill"
            cx={21.5}
            cy={16.6}
            r={1.1}
            fill="currentColor"
            stroke="none"
          />
        </g>
      </g>
      <path {...d} d="M6 12v4.6c3.3 2.9 8.7 2.9 12 0V12" />
    </Base>
  );
}

export function SubjectsIcon(props: IconProps) {
  return (
    <Base name="subjects" {...props}>
      <rect
        {...d}
        className="ai-stroke ai-book-a"
        x={3}
        y={4}
        width={4}
        height={16}
        rx={1}
      />
      <rect
        {...d}
        className="ai-stroke ai-book-b"
        x={8.5}
        y={7}
        width={4}
        height={13}
        rx={1}
      />
      <path
        {...d}
        className="ai-stroke ai-book-c"
        d="m14.4 7.6 3.7-1 3.5 12.9-3.7 1z"
      />
    </Base>
  );
}

export function HistoryIcon(props: IconProps) {
  return (
    <Base name="history" {...props}>
      <g className="ai-dial">
        <path {...d} d="M3 12a9 9 0 1 0 2.7-6.4L3 8.2" />
        <path {...d} d="M3 3.5v4.7h4.7" />
      </g>
      <path {...d} className="ai-stroke ai-hands" d="M12 7.5V12l3.2 2" />
    </Base>
  );
}

export function UsersIcon(props: IconProps) {
  return (
    <Base name="users" {...props}>
      <g className="ai-friend">
        <circle {...d} cx={17} cy={8.5} r={2.8} />
        <path {...d} d="M16.5 13.8a5 5 0 0 1 5.5 5.2" />
      </g>
      <g className="ai-person">
        <circle {...d} cx={9} cy={8} r={3.6} />
        <path {...d} d="M2.5 20a6.5 6.5 0 0 1 13 0" />
      </g>
    </Base>
  );
}

export function ResearchIcon(props: IconProps) {
  return (
    <Base name="research" {...props}>
      <path {...d} d="M9 3h6" />
      <path
        {...d}
        d="M10 3v6.2L4.6 18.4A1.8 1.8 0 0 0 6.2 21h11.6a1.8 1.8 0 0 0 1.6-2.6L14 9.2V3"
      />
      <path {...d} className="ai-stroke ai-liquid" d="M7.2 15.2h9.6" />
      <circle
        className="ai-fill ai-bubble-a"
        cx={10.6}
        cy={17.8}
        r={0.95}
        fill="currentColor"
        stroke="none"
      />
      <circle
        className="ai-fill ai-bubble-b"
        cx={13.8}
        cy={18.4}
        r={0.75}
        fill="currentColor"
        stroke="none"
      />
      <circle
        className="ai-fill ai-bubble-c"
        cx={12.2}
        cy={16.6}
        r={0.6}
        fill="currentColor"
        stroke="none"
      />
    </Base>
  );
}

export function QualityIcon(props: IconProps) {
  return (
    <Base name="quality" {...props}>
      <path {...d} d="M3 3v16.5A1.5 1.5 0 0 0 4.5 21H21" />
      <path {...d} className="ai-stroke ai-bar" d="M8 17v-4" />
      <path {...d} className="ai-stroke ai-bar" d="M12.5 17V8" />
      <path {...d} className="ai-stroke ai-bar" d="M17 17v-6" />
    </Base>
  );
}

export function OperationsIcon(props: IconProps) {
  return (
    <Base name="operations" {...props}>
      <path
        {...d}
        className="ai-stroke ai-pulse"
        d="M22 12h-4l-3 8.5L9 3.5 6 12H2"
      />
    </Base>
  );
}
