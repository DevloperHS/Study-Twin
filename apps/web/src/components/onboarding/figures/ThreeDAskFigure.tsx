/** Slide 2: a 3D cube with a molecule inside, next to a phone where a formula is circled. Original flat art. */
export function ThreeDAskFigure() {
  return (
    <svg viewBox="0 0 390 420" className="h-full w-full" role="img" aria-hidden="true" focusable="false" preserveAspectRatio="xMidYMid meet">
      <circle cx="120" cy="250" r="118" fill="#1E9A81" />
      <circle cx="300" cy="120" r="54" fill="#1E9A81" />
      {/* Cube (isometric) */}
      <g strokeLinejoin="round">
        <path d="M120 150 L205 199 L120 248 L35 199 Z" fill="#E3FDF7" />
        <path d="M35 199 L120 248 L120 346 L35 297 Z" fill="#BFEDE2" />
        <path d="M205 199 L120 248 L120 346 L205 297 Z" fill="#8FD9C7" />
        <path d="M120 150 L205 199 L120 248 L35 199 Z M35 199 L35 297 L120 346 L205 297 L205 199 M120 248 L120 346" fill="none" stroke="#0B685F" strokeWidth="4" />
      </g>
      {/* Molecule on the front faces */}
      <g fill="none" stroke="#0B685F" strokeWidth="4" strokeLinecap="round">
        <path d="M78 262 L120 288 L160 262 M120 288 L120 320" />
      </g>
      <circle cx="78" cy="262" r="11" fill="#FDC602" stroke="#0B685F" strokeWidth="3.5" />
      <circle cx="160" cy="262" r="11" fill="#FDC602" stroke="#0B685F" strokeWidth="3.5" />
      <circle cx="120" cy="288" r="14" fill="#FFFFFF" stroke="#0B685F" strokeWidth="3.5" />
      <circle cx="120" cy="322" r="9" fill="#FDC602" stroke="#0B685F" strokeWidth="3.5" />
      {/* Rotate arrow */}
      <path d="M64 128 Q120 96 176 128" fill="none" stroke="#FFFFFF" strokeWidth="4" strokeLinecap="round" />
      <path d="M168 114 L178 130 L160 134" fill="none" stroke="#FFFFFF" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      {/* Phone */}
      <rect x="232" y="132" width="128" height="236" rx="22" fill="#FFFFFF" stroke="#0B685F" strokeWidth="5" />
      <rect x="276" y="146" width="40" height="7" rx="3.5" fill="#0B685F" />
      <g fill="#BFEDE2">
        <rect x="250" y="176" width="92" height="9" rx="4.5" />
        <rect x="250" y="194" width="70" height="9" rx="4.5" />
        <rect x="250" y="292" width="92" height="9" rx="4.5" />
        <rect x="250" y="310" width="56" height="9" rx="4.5" />
      </g>
      {/* Formula and the circle drawn around it */}
      <text x="296" y="254" textAnchor="middle" fontFamily="Georgia, serif" fontStyle="italic" fontSize="26" fill="#051438">F = ma</text>
      <ellipse cx="296" cy="245" rx="54" ry="27" fill="none" stroke="#FDC602" strokeWidth="5" transform="rotate(-6 296 245)" />
      {/* Explanation bubble */}
      <path d="M258 336 h76 a10 10 0 0 1 10 10 v8 a10 10 0 0 1 -10 10 h-50 l-12 10 v-10 h-14 a10 10 0 0 1 -10 -10 v-8 a10 10 0 0 1 10 -10 Z" fill="#0B685F" />
      <rect x="262" y="346" width="58" height="6" rx="3" fill="#FFFFFF" opacity="0.85" />
    </svg>
  );
}
