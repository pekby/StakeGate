// Each wafer represents an equal share of the example deposit.
// Both sides use the same number of wafers, with one wallet per stack.
const mark =
  "M 0 -17 L 17 -7 L 17 12 L 10 16 L 10 -3 L 0 -9 L -10 -3 L -10 16 L -17 12 L -17 -7 Z M -4 18 L -4 1 L 0 -1 L 4 1 L 4 18 L 0 20 Z";

export function Mark() {
  return (
    <svg width="32" height="36" viewBox="-18 -18 36 40" aria-hidden="true">
      <path d={mark} fill="currentColor" />
    </svg>
  );
}

function Stack({
  x,
  y,
  layers,
  scale,
}: {
  x: number;
  y: number;
  layers: number;
  scale: number;
}) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <path
        d="M-77 8 0 -30 77 8 0 47Z"
        fill="#03020a"
        opacity=".85"
        filter="url(#shadow)"
      />
      <path
        d="M-85 8 0 -35 85 8 0 51Z"
        stroke="#8279b8"
        strokeDasharray="3 4"
        strokeWidth="1"
        fill="none"
        opacity=".55"
      />
      {Array.from({ length: layers }, (_, i) => (
        <g key={i} transform={`translate(0 ${-i * 8.7})`}>
          <path
            d="M-71 0 V8 L0 44 71 8 V0Z"
            fill="url(#wall)"
            stroke="#302156"
            strokeWidth=".8"
          />
          <path
            d="M-70 6 L0 41.5 70 6 M0 35V43"
            fill="none"
            stroke="#d7caff"
            strokeWidth="1"
            opacity=".7"
          />
          <path
            d="M-71 0 0 -36 71 0 0 36Z"
            fill={i === layers - 1 ? "url(#glass)" : "#7956d9"}
            stroke="#d7caff"
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          {i === layers - 1 && (
            <>
              <path
                d="M-58 0 0 -29.5 58 0 0 29.5Z"
                stroke="white"
                strokeOpacity=".58"
                fill="none"
              />
              <path
                d={mark}
                transform="scale(1.45 .85) translate(0 -2)"
                fill="#42307e"
              />
              <path
                d="M-60 -2L-9 -28 22 23 -1 35Z"
                fill="#fff"
                fillOpacity=".11"
              />
            </>
          )}
        </g>
      ))}
    </g>
  );
}
export default function Collateral({ n }: { n: number }) {
  const points =
    n === 10
      ? [
          [400, 47],
          [470, 47],
          [540, 47],
          [365, 81],
          [435, 81],
          [505, 81],
          [575, 81],
          [400, 115],
          [470, 115],
          [540, 115],
        ]
      : n === 5
        ? [
            [470, 39],
            [400, 74],
            [470, 74],
            [540, 74],
            [470, 109],
          ]
        : [
            [412, 100],
            [528, 100],
          ];
  return (
    <svg
      className="wafer"
      role="img"
      aria-label={`Ten equal shares of collateral in one stack and in ${n} stacks`}
      viewBox="0 0 640 194"
    >
      <defs>
        <linearGradient id="glass" x1="0" x2="1" y1="0" y2=".45">
          <stop stopColor="#7962e3" />
          <stop offset=".48" stopColor="#d6cdff" />
          <stop offset="1" stopColor="#a391fb" />
        </linearGradient>
        <linearGradient id="wall">
          <stop stopColor="#6746d7" />
          <stop offset=".48" stopColor="#ab98ff" />
          <stop offset=".51" stopColor="#4b3396" />
          <stop offset="1" stopColor="#7562de" />
        </linearGradient>
        <pattern
          id="lattice"
          width="72"
          height="36"
          patternUnits="userSpaceOnUse"
        >
          <path
            d="M0 0L72 36M72 0L0 36"
            fill="none"
            stroke="#7c7897"
            opacity=".19"
            strokeWidth=".8"
          />
          <circle cx="36" cy="18" r="1" fill="#858294" opacity=".48" />
        </pattern>
        <radialGradient id="fade">
          <stop stopColor="#fff" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
        <mask id="field">
          <ellipse cx="320" cy="111" rx="380" ry="110" fill="url(#fade)" />
        </mask>
        <filter id="shadow" x="-50%" y="-100%" width="200%" height="300%">
          <feGaussianBlur stdDeviation="9" />
        </filter>
      </defs>
      <rect width="640" height="194" mask="url(#field)" fill="url(#lattice)" />
      <path
        d="M81 132H47V32H81M47 82h-6m6-25h-4m4 50h-4"
        stroke="#787387"
        fill="none"
        strokeDasharray="2 3"
      />
      <path d="M43 32h8m-8 100h8" stroke="#b4aec7" />
      <Stack x={155} y={128} layers={10} scale={0.91} />
      <g key={n} className="spread">
        {points.map(([x, y], i) => (
          <Stack
            key={i}
            x={x + 20}
            y={y + 15}
            scale={n === 2 ? 0.69 : n === 5 ? 0.46 : 0.415}
            layers={10 / n}
          />
        ))}
      </g>
      <path
        d="M292 85h27m-27 10h27"
        stroke="#dedbea"
        strokeWidth="3.5"
        strokeLinecap="round"
      />
    </svg>
  );
}
