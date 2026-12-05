/** Pencil "thinking" scribbles shown in a slot until its drawing arrives. */
export function Thinking() {
  return (
    <div className="drawing thinking" aria-label="drawing…">
      <svg viewBox="0 0 400 400">
        <path pathLength={1} d="M120 230c20-60 60-80 90-60s20 70-20 70-50-50-10-80 90-10 90 30-40 60-70 40-10-60 30-60 60 30 30 50" />
        <path pathLength={1} d="M150 300q50-20 100 0" />
      </svg>
    </div>
  );
}
