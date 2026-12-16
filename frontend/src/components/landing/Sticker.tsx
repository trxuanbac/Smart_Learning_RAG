/**
 * Round ink stickers with a small face (WeatherGen hero manner, our own
 * subjects: book, chat, search, bulb, quiz). Decorative: aria-hidden.
 */
export type StickerKind = "book" | "chat" | "search" | "bulb" | "quiz";

const ink = "var(--art-ink, #1f1f1f)";
const yellow = "var(--art-yellow, #ffd565)";
const paper = "var(--art-paper, #ffffff)";
const blush = "var(--art-blush, #ffa3a3)";

function Face({ x, y, size = 1 }: { x: number; y: number; size?: number }) {
  const d = 6 * size;
  return (
    <g>
      <circle cx={x - d} cy={y} r={2.4 * size} fill={ink} />
      <circle cx={x + d} cy={y} r={2.4 * size} fill={ink} />
      <path
        d={`M ${x - 3.5 * size} ${y + 4.5 * size} q ${3.5 * size} ${4 * size} ${7 * size} 0`}
        fill="none"
        stroke={ink}
        strokeWidth={2.2}
        strokeLinecap="round"
      />
      <circle
        cx={x - d - 5 * size}
        cy={y + 5 * size}
        r={2.4 * size}
        fill={blush}
        opacity={0.75}
      />
      <circle
        cx={x + d + 5 * size}
        cy={y + 5 * size}
        r={2.4 * size}
        fill={blush}
        opacity={0.75}
      />
    </g>
  );
}

export function Sticker({
  kind,
  className,
}: {
  kind: StickerKind;
  className?: string;
}) {
  return (
    <svg
      className={className ? `sticker ${className}` : "sticker"}
      data-kind={kind}
      viewBox="0 0 120 120"
      aria-hidden="true"
      focusable="false"
    >
      <circle
        className="sticker-disc"
        cx={60}
        cy={60}
        r={56}
        stroke={ink}
        strokeWidth={2.5}
      />
      {kind === "book" && (
        <g strokeLinejoin="round">
          <path
            d="M24 44 q18 -8 36 2 q18 -10 36 -2 v40 q-18 -8 -36 2 q-18 -10 -36 -2 z"
            fill={paper}
            stroke={ink}
            strokeWidth={2.5}
          />
          <path d="M60 46 v40" stroke={ink} strokeWidth={2.5} />
          <Face x={60} y={62} size={0.8} />
        </g>
      )}
      {kind === "chat" && (
        <g strokeLinejoin="round">
          <path
            d="M30 34 h60 a10 10 0 0 1 10 10 v26 a10 10 0 0 1 -10 10 h-34 l-14 12 v-12 h-12 a10 10 0 0 1 -10 -10 v-26 a10 10 0 0 1 10 -10 z"
            fill={paper}
            stroke={ink}
            strokeWidth={2.5}
          />
          <Face x={60} y={54} />
        </g>
      )}
      {kind === "search" && (
        <g>
          <circle
            cx={52}
            cy={52}
            r={24}
            fill={paper}
            stroke={ink}
            strokeWidth={2.5}
          />
          <Face x={52} y={50} size={0.85} />
          <path
            d="M70 70 l20 20"
            stroke={ink}
            strokeWidth={9}
            strokeLinecap="round"
          />
          <path
            d="M70 70 l20 20"
            stroke={yellow}
            strokeWidth={4}
            strokeLinecap="round"
          />
        </g>
      )}
      {kind === "bulb" && (
        <g strokeLinejoin="round">
          <path
            d="M60 22 a26 26 0 0 1 16 46 q-4 4 -4 10 h-24 q0 -6 -4 -10 a26 26 0 0 1 16 -46 z"
            fill={yellow}
            stroke={ink}
            strokeWidth={2.5}
          />
          <rect
            x={48}
            y={80}
            width={24}
            height={14}
            rx={4}
            fill={paper}
            stroke={ink}
            strokeWidth={2.5}
          />
          <Face x={60} y={50} size={0.9} />
          <path
            d="M22 30 l6 4 M98 30 l-6 4 M60 8 v6"
            stroke={ink}
            strokeWidth={2.5}
            strokeLinecap="round"
          />
        </g>
      )}
      {kind === "quiz" && (
        <g strokeLinejoin="round">
          <rect
            x={32}
            y={26}
            width={56}
            height={70}
            rx={10}
            fill={paper}
            stroke={ink}
            strokeWidth={2.5}
          />
          <Face x={60} y={44} size={0.8} />
          <rect
            x={42}
            y={60}
            width={10}
            height={10}
            rx={3}
            fill={yellow}
            stroke={ink}
            strokeWidth={2}
          />
          <path
            d="M44 65 l3 3 l6 -8"
            fill="none"
            stroke={ink}
            strokeWidth={2}
            strokeLinecap="round"
          />
          <path
            d="M58 65 h20 M42 82 h36"
            stroke={ink}
            strokeWidth={2.5}
            strokeLinecap="round"
            opacity={0.4}
          />
        </g>
      )}
    </svg>
  );
}
