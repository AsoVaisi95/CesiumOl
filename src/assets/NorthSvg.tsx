// North arrow SVG component
const NorthArrowSVG: React.FC<{ rotation: number }> = ({ rotation }) => (
  <svg width="16" height="16" viewBox="0 0 24 24" style={{ transform: `rotate(${(rotation * 180) / Math.PI}deg)` }}>
    <path d="M12 2 L8 10 L12 8 L16 10 Z" fill="currentColor" stroke="currentColor" strokeWidth="1" />
    <path d="M12 8 L8 10 L12 22 L16 10 Z" fill="none" stroke="currentColor" strokeWidth="1" />
    <text x="12" y="4" textAnchor="middle" fontSize="3" fill="currentColor">
      N
    </text>
  </svg>
);

export default NorthArrowSVG;
