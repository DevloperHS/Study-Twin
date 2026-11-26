/**
 * Slide 3: "Fix the real cause. Revise on time." A memory chart: without revision the memory fades (dashed);
 * each revision (yellow check) lifts it back and it fades more slowly. A "Root cause found" card sits on top.
 * Original flat art.
 */
const CURVE =
  "M64 150C80 186 96 206 120 214C121 190 121 168 120 152C146 182 170 198 200 204C201 182 201 164 200 150C232 170 258 180 290 184C291 172 291 158 290 148C304 152 318 156 330 158";

export function ForgettingCurveFigure() {
  return (
    <svg viewBox="0 0 390 420" className="h-full w-full" role="img" aria-hidden="true" focusable="false" preserveAspectRatio="xMidYMid meet">
      <circle cx="318" cy="88" r="84" fill="#1E9A81" />
      <circle cx="46" cy="380" r="58" fill="#1E9A81" />

      {/* Chart card */}
      <rect x="30" y="96" width="330" height="270" rx="28" fill="#FFFFFF" />
      <g transform="translate(0 26)">
      <path d="M64 296H330" stroke="#E3EBEA" strokeWidth="2" />
      <path d={`${CURVE}L330 296H64Z`} fill="#E3FDF7" />
      <path d="M64 150C100 236 160 274 330 286" fill="none" stroke="#A9DCCF" strokeWidth="4" strokeDasharray="9 8" strokeLinecap="round" />
      <path d={CURVE} fill="none" stroke="#0B685F" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      {[120, 200, 290].map((x, i) => (
        <g key={x} transform={`translate(${x} ${[152, 150, 148][i]})`}>
          <circle r="13" fill="#FDC602" stroke="#FFFFFF" strokeWidth="3" />
          <path d="M-5.5 0.5l3.8 3.8L5.8-3.6" fill="none" stroke="#0B685F" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      ))}
      <circle cx="64" cy="150" r="6" fill="#0B685F" />
      <g fontFamily="system-ui, sans-serif" fontSize="12" fill="#6B7280" textAnchor="middle">
        <text x="64" y="320">Day 1</text>
        <text x="120" y="320">Day 3</text>
        <text x="200" y="320">Day 7</text>
        <text x="290" y="320">Day 14</text>
      </g>
      </g>

      {/* Reminder bell */}
      <g transform="translate(326 128)">
        <circle r="18" fill="#E3FDF7" />
        <path d="M-7.5 4V-1.5a7.5 7.5 0 0 1 15 0V4l3 3.5h-21Z" fill="#0B685F" />
        <circle cy="10.5" r="2.8" fill="#0B685F" />
      </g>

      {/* Root cause card */}
      <g transform="translate(22 52)">
        <rect width="206" height="58" rx="18" fill="#FFFFFF" stroke="#0B685F" strokeWidth="3" />
        <circle cx="30" cy="27" r="10" fill="none" stroke="#0B685F" strokeWidth="3.5" />
        <path d="M37.5 34.5l7 7" stroke="#0B685F" strokeWidth="3.5" strokeLinecap="round" />
        <circle cx="30" cy="27" r="3.5" fill="#FDC602" />
        <text x="58" y="26" fontFamily="system-ui, sans-serif" fontSize="14" fontWeight="700" fill="#051438">Root cause found</text>
        <rect x="58" y="35" width="96" height="7" rx="3.5" fill="#BFEDE2" />
      </g>
    </svg>
  );
}
