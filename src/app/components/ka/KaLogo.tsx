/** The gold laurel "KA" mark from the client's designs. Pure SVG, so it stays sharp at any size. */
export default function KaLogo({ size = 44, className }: { size?: number; className?: string }) {
  // Leaves of the left branch; the right branch is the mirror image.
  const leaves = [
    { x: 17, y: 76, r: 55 },
    { x: 10, y: 65, r: 30 },
    { x: 7.5, y: 52, r: 8 },
    { x: 9, y: 39, r: -14 },
    { x: 14, y: 27, r: -34 },
    { x: 23, y: 17, r: -55 },
  ];
  const branch = (
    <g>
      <path d="M46 88 C20 84 6 66 8 44 C9 30 17 19 30 11" fill="none" stroke="#E9B949" strokeWidth="2.6" strokeLinecap="round" />
      {leaves.map((l, i) => (
        <ellipse key={i} cx={l.x} cy={l.y} rx="4" ry="9" fill="#F2C55C" transform={`rotate(${l.r} ${l.x} ${l.y})`} />
      ))}
    </g>
  );
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" className={className} role="img" aria-label="Karthikeyan Analysis Study Circle">
      {branch}
      <g transform="translate(100 0) scale(-1 1)">{branch}</g>
      <text x="50" y="55" textAnchor="middle" fontSize="33" fontWeight="800" fill="#FFFFFF" fontFamily="Georgia, 'Times New Roman', serif">
        KA
      </text>
      <path d="M50 70 C43 64 33 64 27 67 L27 79 C34 76 43 77 50 82 C57 77 66 76 73 79 L73 67 C67 64 57 64 50 70 Z" fill="#F2C55C" />
      <path d="M50 70 L50 82" stroke="#8A6415" strokeWidth="1.6" />
    </svg>
  );
}
