import { useEffect, useId, useRef, useState } from 'react';
import { loadArt } from './Drawing';

/** Technique (b): the finished picture as a flat image, revealed by a thick zig-zag brush stroke used as a mask. */
export function BrushReveal({ id, duration = 2000 }: { id: string; duration?: number }) {
  const mask = useId().replace(/:/g, '');
  const ref = useRef<SVGPathElement>(null);
  const [box, setBox] = useState<[number, number] | null>(null);
  useEffect(() => { loadArt(id).then(s => { const m = s.match(/viewBox="0 0 (\d+) (\d+)"/); setBox(m ? [+m[1], +m[2]] : [400, 400]); }); }, [id]);
  useEffect(() => {
    const p = ref.current; if (!p) return;
    const a = p.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration, fill: 'both', easing: 'ease-in-out' });
    return () => a.cancel();
  }, [box, duration]);
  if (!box) return null;
  const [w, h] = box, rows = 7, bw = (h / rows) * 1.7;
  let d = '';
  for (let r = 0; r < rows; r++) { // back-and-forth sweeps, like painting a wall
    const y = (r + 0.5) * (h / rows), [a, b] = r % 2 ? [w + 20, -20] : [-20, w + 20];
    d += (r ? ` L${a} ${y}` : `M${a} ${y}`) + ` L${b} ${y}`;
  }
  return (
    <div className="drawing">
      <svg viewBox={`0 0 ${w} ${h}`}>
        <mask id={mask}><path ref={ref} d={d} pathLength={1} fill="none" stroke="#fff" strokeWidth={bw} strokeLinecap="round" strokeLinejoin="round" strokeDasharray="1 2" filter="url(#wc)" /></mask>
        <image href={`/art/${id}.svg`} width={w} height={h} mask={`url(#${mask})`} />
      </svg>
    </div>
  );
}
