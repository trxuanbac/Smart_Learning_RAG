/**
 * Small ink-line illustrations for empty states, in the WeatherGen manner:
 * 2px ink outline, flat yellow/peach fills, a friendly face. Colours come
 * from CSS custom properties so the drawings follow the light/dark theme.
 * Purely decorative: always aria-hidden.
 */
export type EmptyArtKind = "documents" | "chat" | "search" | "chart";

const ink = "var(--art-ink, #1f1f1f)";
const yellow = "var(--art-yellow, #ffd565)";
const peach = "var(--art-peach, #ffdcb6)";
const paper = "var(--art-paper, #ffffff)";
const blush = "var(--art-blush, #ffa3a3)";

function Face({ x, y }: { x: number; y: number }) {
  return (
    <g>
      <circle cx={x - 7} cy={y} r={2.2} fill={ink} />
      <circle cx={x + 7} cy={y} r={2.2} fill={ink} />
      <path
        d={`M ${x - 4} ${y + 5} q 4 4 8 0`}
        fill="none"
        stroke={ink}
        strokeWidth={2}
        strokeLinecap="round"
      />
      <circle cx={x - 12} cy={y + 5} r={2.4} fill={blush} opacity={0.7} />
      <circle cx={x + 12} cy={y + 5} r={2.4} fill={blush} opacity={0.7} />
    </g>
  );
}

export function EmptyArt({ kind }: { kind: EmptyArtKind }) {
  return (
    <svg
      className="empty-art"
      data-kind={kind}
      viewBox="0 0 140 110"
      width={140}
      height={110}
      aria-hidden="true"
      focusable="false"
    >
      {kind === "documents" && (
        <g strokeLinejoin="round">
          <circle
            cx={104}
            cy={30}
            r={18}
            fill={yellow}
            stroke={ink}
            strokeWidth={2}
          />
          <path
            d="M38 18 h44 l16 16 v62 a4 4 0 0 1 -4 4 h-56 a4 4 0 0 1 -4 -4 v-74 a4 4 0 0 1 4 -4 z"
            fill={paper}
            stroke={ink}
            strokeWidth={2}
          />
          <path d="M82 18 v16 h16" fill={peach} stroke={ink} strokeWidth={2} />
          <Face x={66} y={52} />
          <path
            d="M48 76 h36 M48 86 h24"
            stroke={ink}
            strokeWidth={2}
            strokeLinecap="round"
            opacity={0.35}
          />
        </g>
      )}
      {kind === "chat" && (
        <g strokeLinejoin="round">
          <path
            d="M24 22 h70 a10 10 0 0 1 10 10 v34 a10 10 0 0 1 -10 10 h-42 l-16 14 v-14 h-12 a10 10 0 0 1 -10 -10 v-34 a10 10 0 0 1 10 -10 z"
            fill={paper}
            stroke={ink}
            strokeWidth={2}
          />
          <Face x={59} y={46} />
          <rect
            x={92}
            y={60}
            width={32}
            height={20}
            rx={10}
            fill={yellow}
            stroke={ink}
            strokeWidth={2}
          />
          <text
            x={108}
            y={74.5}
            textAnchor="middle"
            fontSize={12}
            fontWeight={700}
            fill="#1f1f1f"
            fontFamily="Roboto, system-ui, sans-serif"
          >
            1
          </text>
        </g>
      )}
      {kind === "search" && (
        <g strokeLinejoin="round">
          <circle
            cx={60}
            cy={50}
            r={30}
            fill={peach}
            stroke={ink}
            strokeWidth={2}
          />
          <circle
            cx={60}
            cy={50}
            r={21}
            fill={paper}
            stroke={ink}
            strokeWidth={2}
          />
          <Face x={60} y={48} />
          <path
            d="M82 72 l22 22"
            stroke={ink}
            strokeWidth={8}
            strokeLinecap="round"
          />
          <path
            d="M82 72 l22 22"
            stroke={yellow}
            strokeWidth={4}
            strokeLinecap="round"
          />
        </g>
      )}
      {kind === "chart" && (
        <g strokeLinejoin="round">
          <rect
            x={20}
            y={16}
            width={100}
            height={78}
            rx={14}
            fill={paper}
            stroke={ink}
            strokeWidth={2}
          />
          <rect
            x={36}
            y={58}
            width={14}
            height={24}
            rx={4}
            fill={peach}
            stroke={ink}
            strokeWidth={2}
          />
          <rect
            x={58}
            y={44}
            width={14}
            height={38}
            rx={4}
            fill={yellow}
            stroke={ink}
            strokeWidth={2}
          />
          <rect
            x={80}
            y={66}
            width={14}
            height={16}
            rx={4}
            fill={peach}
            stroke={ink}
            strokeWidth={2}
          />
          <Face x={66} y={30} />
        </g>
      )}
    </svg>
  );
}
