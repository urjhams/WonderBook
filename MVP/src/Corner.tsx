// Big square corner buttons for iPad: back (top left), restart (top right, under the sound button)
export function BackButton({ onClick, label = 'Back' }: { onClick: () => void; label?: string }) {
  return (
    <button className="corner-btn back" aria-label={label} onClick={e => { e.stopPropagation(); onClick(); }}>
      <svg viewBox="0 0 64 64" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round"><path d="M28 14 L11 32 L28 50" /><path d="M13 32 Q34 31 53 33" /></svg>
      <span>{label}</span>
    </button>
  );
}
export function RestartButton({ onClick }: { onClick: () => void }) {
  return (
    <button className="corner-btn restart" aria-label="Start again" onClick={onClick}>
      <svg viewBox="0 0 64 64" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round"><path d="M50 34 Q50 52 32 52 Q14 52 14 33 Q14 15 32 14 Q42 14 48 21" /><path d="M49 9 L49 22 L36 22" /></svg>
      <span>Restart</span>
    </button>
  );
}
export function HomeButton({ onClick }: { onClick: () => void }) {
  return (
    <button className="corner-btn home-btn" aria-label="Home" onClick={e => { e.stopPropagation(); onClick(); }}>
      <svg viewBox="0 0 64 64" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round"><path d="M9 31 L32 11 L55 31" /><path d="M16 27 V52 H48 V27" /><path d="M27 52 V38 H37 V52" /></svg>
      <span>Home</span>
    </button>
  );
}
/** Switches between story worlds: Dimi's (pencil + watercolour) and Timmy the bear's. */
export function WorldButton({ to, onClick }: { to: 'timmy' | 'dimi'; onClick: () => void }) {
  return (
    <button className={'corner-btn world to-' + to} aria-label={to === 'timmy' ? "Go to Timmy's World" : "Back to Dimi's World"} onClick={e => { e.stopPropagation(); onClick(); }}>
      {to === 'timmy' ? (
        <svg viewBox="0 0 64 64" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="15" cy="16" r="9" fill="#b98a62" /><circle cx="49" cy="16" r="9" fill="#b98a62" />
          <path d="M32 10 Q54 10 55 33 Q55 55 32 56 Q9 55 9 33 Q10 10 32 10 Z" fill="#cfa27a" />
          <ellipse cx="32" cy="41" rx="11" ry="9" fill="#f3e2c8" />
          <path d="M28 36 Q32 34 36 36 Q34 41 32 41 Q30 41 28 36 Z" fill="currentColor" /><path d="M32 41 V45 M27 46 Q32 50 37 46" />
          <circle cx="23" cy="28" r="1.8" fill="currentColor" /><circle cx="41" cy="28" r="1.8" fill="currentColor" />
        </svg>
      ) : (
        <svg viewBox="0 0 64 64" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round">
          <path d="M42 10 Q22 14 22 33 Q22 52 43 55 Q14 60 11 34 Q10 8 42 10 Z" fill="#f2d27a" /><path d="M47 22 L49 28 L55 29 L50 33 L52 39 L47 35 L42 39 L44 33 L39 29 L45 28 Z" fill="#f2d27a" strokeWidth="2.5" />
        </svg>
      )}
      <span>{to === 'timmy' ? "Timmy's World" : "Dimi's World"}</span>
    </button>
  );
}
