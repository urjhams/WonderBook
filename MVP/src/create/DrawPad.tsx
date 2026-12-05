import { useRef, useState } from 'react';
import { toD, type Pt } from '../vectorise';
import { BackButton, HomeButton } from '../Corner';

// crayons from the book palette, plus pencil
const CRAYONS = [
  { name: 'pencil', c: '#2b2724' }, { name: 'pink', c: '#d9847a' }, { name: 'yellow', c: '#e3b94a' },
  { name: 'blue', c: '#6f93c8' }, { name: 'green', c: '#7faa5f' }, { name: 'brown', c: '#9a6a52' },
];
type Stroke = { pts: Pt[]; c: string; w: number };

/** The child draws their own character with a finger. Kept in memory only, never uploaded or stored. */
export function DrawPad({ onDone, onBack, onHome }: { onDone: (svg: string) => void; onBack: () => void; onHome?: () => void }) {
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [crayon, setCrayon] = useState(CRAYONS[0].c);
  const [thick, setThick] = useState(false);
  const pad = useRef<SVGSVGElement>(null);
  const cur = useRef<Stroke | null>(null);

  const at = (e: React.PointerEvent): Pt => {
    const r = pad.current!.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * 400, ((e.clientY - r.top) / r.height) * 400];
  };
  const down = (e: React.PointerEvent) => {
    try { pad.current!.setPointerCapture(e.pointerId); } catch { /* synthetic events */ }
    const st = { pts: [at(e)], c: crayon, w: thick ? 14 : 6 };
    cur.current = st;
    setStrokes(s => [...s, st]);
  };
  const move = (e: React.PointerEvent) => {
    if (!cur.current) return;
    const p = at(e), last = cur.current.pts[cur.current.pts.length - 1];
    if (Math.hypot(p[0] - last[0], p[1] - last[1]) < 2.5) return;
    cur.current.pts.push(p);
    const snap = { ...cur.current, pts: [...cur.current.pts] }; // the stroke may end before React applies this
    setStrokes(s => [...s.slice(0, -1), snap]);
  };
  const up = () => { cur.current = null; };
  const d = (s: Stroke) => (s.pts.length > 1 ? toD(s.pts) : `M${s.pts[0][0]} ${s.pts[0][1]} l.1 .1`);

  const done = () => onDone(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"><g class="wash"></g><g class="ink" fill="none" stroke-linecap="round" stroke-linejoin="round">` +
    strokes.map(s => `<path d="${d(s)}" stroke="${s.c}" stroke-width="${s.w}"/>`).join('') + `</g></svg>`);

  return (
    <main className="cover drawpad">
      <BackButton onClick={onBack} />
      {onHome && <HomeButton onClick={onHome} />}
      <h1>Draw your character</h1>
      <div className="pad-wrap">
        <div className="pad-box">
        <svg ref={pad} className="pad" viewBox="0 0 400 400" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
          fill="none" strokeLinecap="round" strokeLinejoin="round" aria-label="Drawing paper">
          {strokes.map((s, i) => <path key={i} d={d(s)} stroke={s.c} strokeWidth={s.w} />)}
        </svg>
        {!strokes.length && <p className="pad-hint">Draw here with your finger</p>}
        </div>
        <div className="tools" role="toolbar" aria-label="Crayons">
          {CRAYONS.map(k => (
            <button key={k.c} className={'crayon' + (crayon === k.c ? ' on' : '')} style={{ ['--c' as string]: k.c }} aria-label={k.name} aria-pressed={crayon === k.c} onClick={() => setCrayon(k.c)} />
          ))}
          <button className={'tool' + (thick ? ' on' : '')} aria-pressed={thick} aria-label={thick ? 'Thick line' : 'Thin line'} onClick={() => setThick(t => !t)}>
            <svg viewBox="0 0 40 40"><path d="M8 28 Q20 10 32 24" fill="none" stroke="currentColor" strokeWidth={thick ? 9 : 4} strokeLinecap="round" /></svg>
          </button>
          <button className="tool" aria-label="Undo" disabled={!strokes.length} onClick={() => setStrokes(s => s.slice(0, -1))}>
            <svg viewBox="0 0 40 40" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"><path d="M14 12 L7 19 L14 26" /><path d="M8 19 H24 Q33 19 33 27 Q33 33 25 33" /></svg>
          </button>
          <button className="tool" aria-label="Start again" disabled={!strokes.length} onClick={() => setStrokes([])}>
            <svg viewBox="0 0 40 40" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"><path d="M9 12 H31" /><path d="M13 12 L15 33 H25 L27 12" /><path d="M16 12 V8 H24 V12" /></svg>
          </button>
        </div>
      </div>
      <div className="cover-actions">
        <button className="big go" disabled={!strokes.length} onClick={done}>That's my character!</button>
      </div>
    </main>
  );
}
