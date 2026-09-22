/**
 * Raid formation: an inner ring of 8 and an outer ring of 12 around a marker.
 *
 * The prototype built #raidDots twice; the second pass overwrote the first, so
 * this is the arrangement the approved design actually shows.
 */
const DOTS = Array.from({ length: 20 }, (_, i) => {
  const ring = i < 8 ? 70 : 150;
  const n = i < 8 ? 8 : 12;
  const k = i < 8 ? i : i - 8;
  const a = (k / n) * Math.PI * 2 + (i < 8 ? 0 : 0.26);
  return {
    cx: 200 + Math.cos(a) * ring,
    cy: 200 + Math.sin(a) * ring,
    r: i < 8 ? 6 : 5,
    opacity: i < 8 ? 1 : 0.75,
  };
});

export default function RaidFormation() {
  return (
    <svg className="raid-visual" viewBox="0 0 400 400" aria-hidden="true">
      <defs>
        <radialGradient id="rg" cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="#e3263a" stopOpacity=".55" />
          <stop offset="1" stopColor="#e3263a" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx="200" cy="200" r="200" fill="url(#rg)" />
      <g fill="none" stroke="#e3263a" strokeOpacity=".5">
        <circle cx="200" cy="200" r="150" />
        <circle cx="200" cy="200" r="110" strokeDasharray="4 8" />
        <circle cx="200" cy="200" r="70" />
      </g>
      <g fill="#ff4d5e">
        {DOTS.map((d, i) => (
          <circle key={i} cx={d.cx} cy={d.cy} r={d.r} opacity={d.opacity} />
        ))}
        <circle cx="200" cy="200" r="12" fill="#f4ede8" />
      </g>
    </svg>
  );
}
