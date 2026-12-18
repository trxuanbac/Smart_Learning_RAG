import type { ReactNode, SVGProps } from "react";

/**
 * Topic icons: one small animated drawing for each thing the system does
 * (styles/topic-icons.css). They sit still until the pointer or keyboard
 * focus reaches the control around them (a link, button, label, list item or
 * any `.ti-host`), then act out what they stand for: the page turns, the
 * lens scans, the hourglass flips. Pass `live` where the work is happening
 * right now (a document being processed, an answer being written) to keep it
 * moving. Reduced motion keeps every icon still.
 */
type TopicIconProps = Omit<SVGProps<SVGSVGElement>, "children"> & {
  size?: number;
  /** Keep moving without hover, for work in progress. */
  live?: boolean;
};

function Base({
  name,
  size = 18,
  live,
  className,
  children,
  ...rest
}: TopicIconProps & { name: string; children: ReactNode }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className ? `topic-icon ${className}` : "topic-icon"}
      data-icon={name}
      data-live={live ? "" : undefined}
      data-no-translate="true"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      {children}
    </svg>
  );
}

/** #1 Open book: a page turns over the spine. */
export function BookFlipIcon(props: TopicIconProps) {
  return (
    <Base name="book-flip" {...props}>
      <path d="M12 7a4 4 0 0 0-4-4H3a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1h6a3 3 0 0 1 3 3" />
      <path d="M12 7a4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3z" />
      <path
        className="ti-page ti-pale"
        d="M12 7a4 4 0 0 1 4-4h3.6v14.5H15a3 3 0 0 0-3 2.5z"
      />
    </Base>
  );
}

/** #2 Course PDF: a PDF stamp comes down, the corner lifts. */
export function PdfIcon(props: TopicIconProps) {
  return (
    <Base name="pdf" {...props}>
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <path className="ti-fold" d="M14 2v6h6" />
      <g className="ti-stamp">
        <rect
          className="ti-y"
          x={6.2}
          y={12}
          width={11.6}
          height={6.4}
          rx={1.6}
        />
        <text className="ti-t ti-t-ink" x={12} y={17}>
          PDF
        </text>
      </g>
    </Base>
  );
}

/** #3 Upload: the arrow flies up, the tray dips as it lands. */
export function UploadIcon(props: TopicIconProps) {
  return (
    <Base name="upload" {...props}>
      <path className="ti-tray" d="M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4" />
      <g className="ti-arrow-up">
        <path d="M12 15V3" />
        <path d="m7 8 5-5 5 5" />
      </g>
    </Base>
  );
}

/** #4 Chunking: the page is cut into passages. */
export function ChunkIcon(props: TopicIconProps) {
  return (
    <Base name="chunk" {...props}>
      <rect className="ti-c1" x={4} y={3} width={16} height={5} rx={1.4} />
      <rect className="ti-c2" x={4} y={9.5} width={16} height={5} rx={1.4} />
      <rect className="ti-c3" x={4} y={16} width={16} height={5} rx={1.4} />
      <path
        className="ti-cut"
        d="M2 8.8h2M20 8.8h2M2 15.3h2M20 15.3h2"
        opacity={0}
      />
    </Base>
  );
}

/** #5 Personal documents: the padlock springs open and shuts. */
export function PrivateFolderIcon(props: TopicIconProps) {
  return (
    <Base name="private-folder" {...props}>
      <path d="M10 20H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.7.9l.8 1.2a2 2 0 0 0 1.7.9H20a2 2 0 0 1 2 2v2.5" />
      <path className="ti-shackle" d="M16 16.5v-2a2 2 0 1 1 4 0v2" />
      <rect x={14} y={16.5} width={8} height={5} rx={1.2} />
    </Base>
  );
}

/** #6 Embedding: points land in space and the vector draws itself. */
export function EmbedIcon(props: TopicIconProps) {
  return (
    <Base name="embed" {...props}>
      <path d="M4 3v17h17" />
      <path className="ti-vec ti-dash" pathLength={1} d="M4 20 17.5 7" />
      <circle className="ti-pt ti-fb ti-solid" cx={9} cy={14.5} r={1.6} />
      <circle
        className="ti-pt ti-pt2 ti-fb ti-solid"
        cx={13}
        cy={9.5}
        r={1.6}
      />
      <circle className="ti-pt ti-pt3 ti-fb ti-solid" cx={18} cy={13} r={1.6} />
    </Base>
  );
}

/** #7 Semantic search: the lens sweeps the lines, the match lights up. */
export function SemanticSearchIcon(props: TopicIconProps) {
  return (
    <Base name="semantic-search" {...props}>
      <rect
        className="ti-hl ti-lb ti-y"
        x={2.5}
        y={8.6}
        width={10}
        height={3.2}
        rx={1}
        stroke="none"
      />
      <path d="M3 5h10M3 10.2h9M3 15.4h6" />
      <g className="ti-lens">
        <circle cx={16} cy={15} r={4} />
        <path d="m19 18 3 3" />
      </g>
    </Base>
  );
}

/** #8 Hybrid search: vector and BM25 results flow into one. */
export function HybridSearchIcon(props: TopicIconProps) {
  return (
    <Base name="hybrid-search" {...props}>
      <path className="ti-flow" d="M3 5c5 0 6 7 9 7" />
      <path className="ti-flow" d="M3 19c5 0 6-7 9-7" />
      <path className="ti-flow" d="M12 12h8" />
      <path className="ti-head" d="m17.5 9 3 3-3 3" />
      <circle className="ti-solid" cx={3} cy={5} r={1.4} />
      <circle className="ti-solid" cx={3} cy={19} r={1.4} />
    </Base>
  );
}

/** #9 Reranking (RRF): results swap so the best passage rises. */
export function RerankIcon(props: TopicIconProps) {
  return (
    <Base name="rerank" {...props}>
      <g>
        <circle className="ti-solid" cx={4} cy={6} r={1.5} />
        <path d="M8 6h13" />
      </g>
      <g className="ti-r2">
        <circle className="ti-solid" cx={4} cy={12} r={1.5} />
        <path d="M8 12h6" />
      </g>
      <g className="ti-r3">
        <circle className="ti-solid" cx={4} cy={18} r={1.5} />
        <path d="M8 18h10" />
      </g>
    </Base>
  );
}

/** #10 Processing: sand runs down, then the glass turns over. */
export function HourglassIcon(props: TopicIconProps) {
  return (
    <Base name="hourglass" {...props}>
      <g className="ti-hg">
        <path d="M5 22h14M5 2h14" />
        <path d="M17 22v-4.2a2 2 0 0 0-.6-1.4L12 12l-4.4 4.4a2 2 0 0 0-.6 1.4V22M7 2v4.2a2 2 0 0 0 .6 1.4L12 12l4.4-4.4a2 2 0 0 0 .6-1.4V2" />
        <path
          className="ti-sand-top ti-y"
          stroke="none"
          d="M8.6 6.8h6.8L12 10.4z"
        />
        <path
          className="ti-sand-bottom ti-y"
          stroke="none"
          d="M12 15.2 15.8 19.6H8.2z"
        />
        <path className="ti-grain" d="M12 12v2.4" strokeWidth={1.2} />
      </g>
    </Base>
  );
}

/** #11 Ask: the bubble wobbles and three dots type. */
export function ChatAskIcon(props: TopicIconProps) {
  return (
    <Base name="chat-ask" {...props}>
      <path
        className="ti-bubble"
        d="M20.5 11.5a8 8 0 0 1-11.4 7.2L4 20.2l1.4-4.5a8 8 0 1 1 15.1-4.2z"
      />
      <circle className="ti-dot ti-fb ti-solid" cx={8.8} cy={11.6} r={1.05} />
      <circle
        className="ti-dot ti-d2 ti-fb ti-solid"
        cx={12.5}
        cy={11.6}
        r={1.05}
      />
      <circle
        className="ti-dot ti-d3 ti-fb ti-solid"
        cx={16.2}
        cy={11.6}
        r={1.05}
      />
    </Base>
  );
}

/** #12 Answer: the bulb lights and its rays spread. */
export function AnswerIcon(props: TopicIconProps) {
  const bulb =
    "M12 3a6 6 0 0 0-4 10.5c.8.8 1 1.5 1 2.5h6c0-1 .2-1.7 1-2.5A6 6 0 0 0 12 3z";
  return (
    <Base name="answer" {...props}>
      <path className="ti-glow ti-y" stroke="none" d={bulb} opacity={0} />
      <path d={bulb} />
      <path d="M9.5 19h5M10.5 22h3" />
      <g className="ti-rays" opacity={0}>
        <path d="M12 0v-1.5M3.5 3.5 2.4 2.4M20.5 3.5l1.1-1.1M1 10H-.5M23 10h1.5" />
      </g>
    </Base>
  );
}

/** #13 Citation: a footnote number pops up, the quoted line underlines. */
export function CitationIcon(props: TopicIconProps) {
  return (
    <Base name="citation" {...props}>
      <path d="M3 6h12M3 11h9M3 16h12M3 21h7" />
      <rect
        className="ti-ul ti-lb ti-y"
        x={2.5}
        y={12.2}
        width={10}
        height={1.6}
        rx={0.8}
        stroke="none"
      />
      <g className="ti-badge ti-fb">
        <circle className="ti-y" cx={19} cy={6.5} r={3.6} />
        <text className="ti-t ti-t-ink" x={19} y={8.3}>
          1
        </text>
      </g>
    </Base>
  );
}

/** #14 Verify source: a tick draws itself inside the shield. */
export function VerifyIcon(props: TopicIconProps) {
  return (
    <Base name="verify" {...props}>
      <path
        className="ti-shield"
        d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"
      />
      <path
        className="ti-check ti-dash"
        pathLength={1}
        d="m8.5 12 2.5 2.5 4.5-5"
      />
    </Base>
  );
}

/** #15 Open the source page: the page opens, the used passage is swept. */
export function OpenSourceIcon(props: TopicIconProps) {
  return (
    <Base name="open-source" {...props}>
      <rect x={3} y={2} width={14} height={20} rx={2} />
      <rect
        className="ti-sweep ti-lb ti-y"
        x={5.5}
        y={9.4}
        width={9}
        height={3}
        rx={1}
        stroke="none"
      />
      <path d="M6 6h8M6 11h8M6 16h5" />
      <g className="ti-point">
        <path d="M15 21l6-6M16.5 15H21v4.5" />
      </g>
    </Base>
  );
}

/** #16 Vietnamese · English: the VI and EN labels trade places. */
export function BilingualIcon(props: TopicIconProps) {
  return (
    <Base name="bilingual" {...props}>
      <g className="ti-vi">
        <rect className="ti-y" x={2} y={3} width={11} height={8} rx={2} />
        <text className="ti-t ti-t-ink" x={7.5} y={8.8}>
          VI
        </text>
      </g>
      <g className="ti-en">
        <rect x={11} y={13} width={11} height={8} rx={2} />
        <text className="ti-t" x={16.5} y={18.8}>
          EN
        </text>
      </g>
      <g className="ti-swap">
        <path d="M17 4.5a4 4 0 0 1 3 3.5M7 19.5a4 4 0 0 1-3-3.5" />
      </g>
    </Base>
  );
}
