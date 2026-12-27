export function BrandMark({ compact = false }: { compact?: boolean }) {
  return (
    <span className={`brand ${compact ? "brand--compact" : ""}`}>
      <svg
        className="brand__mark"
        viewBox="0 0 44 44"
        role="img"
        aria-label="Terra Lens 标志"
      >
        <circle cx="22" cy="22" r="16.5" fill="none" stroke="currentColor" strokeWidth="1.3" opacity="0.55" />
        <path
          d="M2.5 24.5c6-5.4 12.2-5.4 17.3 0s11.7 5.5 21.7-1.1"
          fill="none"
          stroke="#F0EDE8"
          strokeWidth="1.7"
          strokeLinecap="round"
        />
        <path
          d="M22 5.5v10M35.8 11.4l-6.4 8.2"
          fill="none"
          stroke="#7A9E7E"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
        <circle cx="22" cy="24" r="2.8" fill="#C9A86A" />
      </svg>
      {!compact && (
        <span className="brand__word">
          Terra <em>Lens</em>
        </span>
      )}
    </span>
  );
}
