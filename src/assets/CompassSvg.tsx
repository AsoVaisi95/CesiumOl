 const CompassSvg = ({ size, rotation }: { size: number; rotation: number }) => (
  <svg
    xmlns=""
    viewBox="0 0 100 100"
    width={size}
    height={size}
    aria-hidden="true"
    role="img"
    style={{ transform: `rotate(${rotation}rad)` }} 
  >
    <defs>
      <filter id="shadow" x="-50%" y="-50%" width="200%" height="200%">
        <feDropShadow dx="0" dy="1" stdDeviation="2" floodOpacity="0.12" />
      </filter>
    </defs>

    <circle cx="50" cy="50" r="44" fill="#fff" stroke="#e6e6e6" strokeWidth="2" />
    <g stroke="#bbb" strokeWidth="1">
      <line x1="50" y1="6" x2="50" y2="14" />
      <line x1="50" y1="94" x2="50" y2="86" />
      <line x1="6" y1="50" x2="14" y2="50" />
      <line x1="94" y1="50" x2="86" y2="50" />
    </g>

    <g filter="url(#shadow)">
      <polygon points="50,14 56,50 50,44 44,50" fill="#e11d48" />
      <polygon points="50,86 44,50 50,56 56,50" fill="#374151" />
      <circle cx="50" cy="50" r="5" fill="#111827" />
      <circle cx="50" cy="50" r="2.2" fill="#fff" />
    </g>

    <text x="50" y="20" textAnchor="middle" fontFamily="Inter, Arial, sans-serif" fontSize="9" fill="#374151" fontWeight="700">
      N
    </text>
    <text x="82" y="54" textAnchor="middle" fontFamily="Inter, Arial, sans-serif" fontSize="8" fill="#6b7280">
      E
    </text>
    <text x="50" y="88" textAnchor="middle" fontFamily="Inter, Arial, sans-serif" fontSize="9" fill="#6b7280" fontWeight="700">
      S
    </text>
    <text x="18" y="54" textAnchor="middle" fontFamily="Inter, Arial, sans-serif" fontSize="8" fill="#6b7280">
      W
    </text>
  </svg>
);
export default CompassSvg
