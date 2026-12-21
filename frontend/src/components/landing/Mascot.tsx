/**
 * "Vở" — the Smart Learning RAG mascot: the logo's yellow spiral notebook
 * (paper label, smiling face, hard ink shadow) with ink limbs, drawn in the
 * same ink-line manner as the rest of the warm theme. Decorative only.
 * Colours read the --art-* custom properties so the drawing follows dark mode.
 */
export type MascotPose = "wave" | "cheer" | "read" | "think" | "sad";

const ink = "var(--art-ink, #1f1f1f)";
const cover = "var(--art-yellow, #ffd565)";
const paper = "var(--art-paper, #ffffff)";
const blush = "var(--art-blush, #ffa3a3)";

const arms: Record<MascotPose, [string, string]> = {
  // [left arm, right arm] as "x1 y1 x2 y2"
  wave: ["30 76 16 92", "90 70 108 46"],
  cheer: ["30 70 12 46", "90 70 108 46"],
  read: ["30 78 20 96", "90 78 100 96"],
  think: ["30 78 18 96", "90 74 84 56"],
  sad: ["30 80 24 102", "90 80 96 102"],
};

function Limb({ line }: { line: string }) {
  const [x1, y1, x2, y2] = line.split(" ").map(Number);
  return (
    <g>
      <path
        d={`M ${x1} ${y1} L ${x2} ${y2}`}
        stroke={ink}
        strokeWidth={3}
        strokeLinecap="round"
      />
      <circle
        cx={x2}
        cy={y2}
        r={4.5}
        fill={paper}
        stroke={ink}
        strokeWidth={2.5}
      />
    </g>
  );
}

export function Mascot({
  pose = "wave",
  className,
}: {
  pose?: MascotPose;
  className?: string;
}) {
  const [left, right] = arms[pose];
  const sad = pose === "sad";
  return (
    <svg
      className={className ? `mascot ${className}` : "mascot"}
      data-pose={pose}
      viewBox="0 0 120 140"
      aria-hidden="true"
      focusable="false"
    >
      {/* legs */}
      <path
        d="M48 104 L45 127 M68 104 L71 127"
        stroke={ink}
        strokeWidth={3}
        strokeLinecap="round"
      />
      <ellipse cx={43} cy={129} rx={7} ry={4} fill={ink} />
      <ellipse cx={73} cy={129} rx={7} ry={4} fill={ink} />
      {/* hard shadow, then the notebook cover */}
      <rect x={34} y={30} width={60} height={80} rx={11} fill={ink} />
      <rect
        x={28}
        y={24}
        width={60}
        height={80}
        rx={11}
        fill={cover}
        stroke={ink}
        strokeWidth={2.6}
      />
      {/* spiral rings over the top edge */}
      {[37, 49, 61, 73].map((x) => (
        <rect
          key={x}
          x={x}
          y={15}
          width={6.5}
          height={17}
          rx={3.25}
          fill={paper}
          stroke={ink}
          strokeWidth={2.2}
        />
      ))}
      {/* paper label */}
      <rect
        x={38}
        y={39}
        width={40}
        height={17}
        rx={5}
        fill={paper}
        stroke={ink}
        strokeWidth={2.2}
      />
      <path
        d="M45 47.5 h22"
        stroke={ink}
        strokeWidth={2.2}
        strokeLinecap="round"
      />
      {/* face */}
      <circle className="mascot-eye" cx={51} cy={72} r={3.4} fill={ink} />
      <circle className="mascot-eye" cx={65} cy={72} r={3.4} fill={ink} />
      <circle cx={52.2} cy={70.8} r={1} fill={paper} />
      <circle cx={66.2} cy={70.8} r={1} fill={paper} />
      <path
        d={sad ? "M52 86 q6 -6 12 0" : "M52 80 q6 7 12 0"}
        fill="none"
        stroke={ink}
        strokeWidth={2.5}
        strokeLinecap="round"
      />
      <ellipse cx={42} cy={81} rx={4.2} ry={2.6} fill={blush} opacity={0.8} />
      <ellipse cx={74} cy={81} rx={4.2} ry={2.6} fill={blush} opacity={0.8} />
      {pose === "think" && (
        <path
          d="M100 22 q0 -8 8 -8 q8 0 8 8 q0 6 -8 8 v5 M108 42 v1"
          fill="none"
          stroke={ink}
          strokeWidth={2.5}
          strokeLinecap="round"
        />
      )}
      {sad && (
        <path
          d="M98 40 q4 8 0 12 q-4 -4 0 -12 z"
          fill="#93c5fd"
          stroke={ink}
          strokeWidth={1.5}
        />
      )}
      <Limb line={left} />
      <Limb line={right} />
    </svg>
  );
}
