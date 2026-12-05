import { useLayoutEffect, useRef, useState } from 'react';

const WORD = 'WUNDERBUCH';
// watercolour wash per letter, from the story palette (Dimi pink, moon yellow, night blue, leaf green)
const WASH = ['#e9a7a0', '#f2d27a', '#9fb8d8', '#b9d39a', '#e9a7a0', '#f2d27a', '#9fb8d8', '#b9d39a', '#e9a7a0', '#f2d27a'];
const TILT = [-4, 2, -2, 3, -3, 2, -2, 4, -3, 2];
const LIFT = [0, -8, 4, -6, 2, -10, 3, -4, 6, -2];

/** The WUNDERBUCH word mark: each letter is written in pencil, then its watercolour wash fades in. */
export function Logo({ animate, delay = 0, onDone, colors = WASH }: { animate: boolean; delay?: number; onDone?: () => void; colors?: string[] }) {
  const svg = useRef<SVGSVGElement>(null);
  const [xs, setXs] = useState<number[] | null>(null);
  const [w, setW] = useState(1000);

  // lay the letters out from their real widths so any fallback font still spaces well
  const [fontReady, setFontReady] = useState(false);
  useLayoutEffect(() => { const done = () => setFontReady(true);
    Promise.all(['Fredoka', 'Butterfly Kids', 'Henny Penny', 'Chewy'].map(f => document.fonts.load(`600 150px "${f}"`))).then(done, done); }, []);
  useLayoutEffect(() => {
    if (!fontReady) return;
    const ts = [...svg.current!.querySelectorAll<SVGTextElement>('.measure text')];
    let x = 10; const out: number[] = [];
    ts.forEach(t => { const lw = t.getComputedTextLength(); out.push(x + lw / 2); x += lw + 14; });
    setXs(out); setW(x + 4);
  }, [fontReady]);

  useLayoutEffect(() => {
    const el = svg.current;
    if (!xs || !el) return;
    if (!animate || matchMedia('(prefers-reduced-motion: reduce)').matches) { onDone?.(); return; }
    const anims: Animation[] = [];
    const step = 150, ink = 520;
    el.querySelectorAll<SVGGElement>('.letter').forEach((g, i) => {
      const t0 = delay + i * step;
      anims.push(g.animate([{ transform: 'translateY(14px) scale(.7)', opacity: 0 }, { transform: 'none', opacity: 1 }],
        { duration: 380, delay: t0, fill: 'both', easing: 'cubic-bezier(.3,1.6,.5,1)' }));
      anims.push(g.querySelector('.l-ink')!.animate([{ strokeDashoffset: 1400 }, { strokeDashoffset: 0 }],
        { duration: ink, delay: t0, fill: 'both', easing: 'ease-in-out' }));
      anims.push(g.querySelector('.l-wash')!.animate([{ opacity: 0 }, { opacity: 1 }],
        { duration: 500, delay: t0 + ink * .6, fill: 'both', easing: 'ease-in' }));
      anims.push(g.querySelector('.l-ink')!.animate([{ fillOpacity: 0 }, { fillOpacity: 1 }],
        { duration: 450, delay: t0 + ink * .55, fill: 'both', easing: 'ease-in' }));
    });
    const last = anims[anims.length - 1];
    last.finished.then(() => onDone?.(), () => {});
    return () => anims.forEach(a => a.cancel());
  }, [xs, animate]);

  return (
    <svg ref={svg} className="logo" viewBox={`0 -30 ${w} 210`} role="img" aria-label="Wunderbuch">
      <g className="measure" opacity="0" aria-hidden="true">{[...WORD].map((c, i) => <text key={i} className="l-font">{c}</text>)}</g>
      {xs && [...WORD].map((c, i) => (
        <g key={i} className="letter" style={{ transformOrigin: `${xs[i]}px 120px`, transformBox: 'view-box' }}>
          <g transform={`translate(${xs[i]} ${140 + LIFT[i]}) rotate(${TILT[i]})`}>
            <text className="l-font l-wash" textAnchor="middle" fill={colors[i % colors.length]} filter="url(#wc)" transform="translate(3 4)">{c}</text>
            <text className="l-font l-ink" textAnchor="middle" fill={colors[i % colors.length]}>{c}</text>
          </g>
        </g>
      ))}
    </svg>
  );
}
