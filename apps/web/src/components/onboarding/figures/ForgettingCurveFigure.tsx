/** Slide 3: a forgetting curve that drops, lifted back up by revision dots each time. Original flat art. */
export function ForgettingCurveFigure() {
  return (
    <svg viewBox="0 0 390 420" className="h-full w-full" role="img" aria-hidden="true" focusable="false" preserveAspectRatio="xMidYMid meet">
      <circle cx="290" cy="150" r="120" fill="#1E9A81" />
      <circle cx="70" cy="330" r="70" fill="#1E9A81" />
      {/* Card */}
      <rect x="34" y="104" width="322" height="252" rx="26" fill="#FFFFFF" />
      {/* Axes */}
      <path d="M70 136 V316 H330" fill="none" stroke="#0B685F" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M70 132 l-7 11 h14 Z M334 316 l-11 -7 v14 Z" fill="#0B685F" />
      {/* Without revision: memory fades */}
      <path d="M72 150 C110 230 150 280 320 300" fill="none" stroke="#BFEDE2" strokeWidth="5" strokeDasharray="10 9" strokeLinecap="round" />
      {/* With revision: each review lifts it back, and it fades more slowly */}
      <path
        d="M72 150 C88 186 102 204 122 212 L122 156 C146 198 166 214 196 220 L196 160 C228 196 256 208 300 212"
        fill="none"
        stroke="#0B685F"
        strokeWidth="5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {[
        [122, 156],
        [196, 160],
      ].map(([x, y]) => (
        <g key={x}>
          <path d={`M${x} 212 V${y + 14}`} stroke="#FDC602" strokeWidth="3" strokeDasharray="4 5" strokeLinecap="round" />
          <circle cx={x} cy={y} r="11" fill="#FDC602" stroke="#0B685F" strokeWidth="3.5" />
        </g>
      ))}
      <circle cx="300" cy="212" r="8" fill="#0B685F" />
      {/* Bell: "bring it back" */}
      <g transform="translate(300 146)">
        <circle r="26" fill="#E3FDF7" />
        <path d="M-11 6 V-2 a11 11 0 0 1 22 0 V6 l4 5 h-30 Z" fill="#0B685F" />
        <circle cy="15" r="4" fill="#0B685F" />
      </g>
    </svg>
  );
}
