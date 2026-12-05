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
