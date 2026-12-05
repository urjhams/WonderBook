import { useEffect, useState } from 'react';
import { Drawing } from './Drawing';
import { BrushReveal } from './BrushReveal';
import { traceImage } from './vectorise';
import { LabLive } from './LabLive';

const ASSETS = ['dimi-looking', 'telescope', 'bg-bedroom'];
// PNG sources for the tracer: a rasterised placeholder (stand-in for an ElevenLabs PNG) and a generated mock child's drawing
const PNGS = [
  { name: 'Dimi as pixels (ElevenLabs stand-in)', src: '/art/dimi-looking.svg' },
  { name: "mock child's drawing (synthetic)", src: '/mock/kid-drawing-mock.png' },
];

/** Phase 0: the two draw-on techniques side by side, plus (a) on traced pixels. Open with ?lab */
export function Lab() {
  const [run, setRun] = useState(0);
  const [ms, setMs] = useState(3000);
  const [own, setOwn] = useState<string | null>(null);
  return (
    <main className="lab">
      <h1>Phase 0 — draw-on test</h1>
      <p>
        <button onClick={() => setRun(r => r + 1)}>Replay</button>{' '}
        <label>duration {ms} ms <input type="range" min={800} max={8000} step={100} value={ms} onChange={e => setMs(+e.target.value)} /></label>
      </p>
      <div className="lab-grid" key={run + '-' + ms}>
        <h2>(a) vector strokes + wash</h2><h2>(b) brush mask over picture</h2>
        {ASSETS.map(id => [
          <div key={id + 'a'} className="lab-cell"><Drawing id={id} duration={ms} /><small>{id}</small></div>,
          <div key={id + 'b'} className="lab-cell"><BrushReveal id={id} duration={ms} /><small>{id}</small></div>,
        ])}
        <h2>PNG in</h2><h2>(a) on pixels: traced in the browser</h2>
        {[...PNGS, ...(own ? [{ name: 'your picture (stays in this tab)', src: own }] : [])].map(p => <Traced key={p.src} {...p} ms={ms} />)}
      </div>
      <label className="lab-drop">Try any picture (traced locally, never uploaded or saved):{' '}
        <input type="file" accept="image/*" onChange={e => { const f = e.target.files?.[0]; if (f) setOwn(URL.createObjectURL(f)); }} />
      </label>
      <LabLive />
    </main>
  );
}

function Traced({ name, src, ms }: { name: string; src: string; ms: number }) {
  const [out, setOut] = useState<{ svg: string; strokes: number; ms: number } | { error: string } | null>(null);
  useEffect(() => {
    const t = performance.now();
    traceImage(src).then(r => setOut({ ...r, ms: Math.round(performance.now() - t) }), e => setOut({ error: String(e) }));
  }, [src]);
  return <>
    <div className="lab-cell"><img src={src} alt={name} className="lab-png" /><small>{name}</small></div>
    <div className="lab-cell">
      {out && 'svg' in out ? <Drawing id={src} source={out.svg} duration={ms} /> : <div className="drawing" />}
      <small>{!out ? 'tracing…' : 'error' in out ? out.error : `${out.strokes} strokes, traced in ${out.ms} ms`}</small>
    </div>
  </>;
}
