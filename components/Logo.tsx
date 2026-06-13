export function Logo({ size = 30, withText = true }: { size?: number; withText?: boolean }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
      <svg width={size} height={size} viewBox="0 0 40 40" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id="atom-g" x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
            <stop stopColor="#7c5cff" />
            <stop offset="1" stopColor="#22d3ee" />
          </linearGradient>
        </defs>
        <rect x="1" y="1" width="38" height="38" rx="11" fill="url(#atom-g)" />
        <circle cx="20" cy="20" r="4.2" fill="#fff" />
        <g stroke="#fff" strokeWidth="2" fill="none" opacity="0.95">
          <ellipse cx="20" cy="20" rx="13" ry="5.4" />
          <ellipse cx="20" cy="20" rx="13" ry="5.4" transform="rotate(60 20 20)" />
          <ellipse cx="20" cy="20" rx="13" ry="5.4" transform="rotate(120 20 20)" />
        </g>
      </svg>
      {withText && (
        <span style={{ fontWeight: 700, fontSize: 17, letterSpacing: "-0.02em" }}>
          Atom<span style={{ color: "var(--text-faint)", fontWeight: 600 }}> Connect</span>
        </span>
      )}
    </span>
  );
}
