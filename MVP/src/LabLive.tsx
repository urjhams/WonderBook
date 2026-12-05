import { useEffect, useState } from 'react';
import { Drawing } from './Drawing';
import { traceImage } from './vectorise';

// Phase A: real ElevenLabs image -> vectorise.ts -> Drawing. Nothing runs until a button is pressed (paid calls).
const MODELS = ['gemini-3.1-flash-lite-image', 'gemini-3.1-flash-image'] as const;
const PROMPT = 'a small round dinosaur sitting under a night lamp';
type Run = { model: string; genMs?: number; traceMs?: number; strokes?: number; svg?: string; png?: string; error?: string };

const api = async (path: string, init?: RequestInit) => {
  const r = await fetch(path, init); const b = await r.json();
  if (!r.ok) throw Object.assign(new Error(b.error || r.statusText), { status: r.status, code: b.detail?.code });
  return b;
};
const stat = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return xs.length ? `median ${s[(s.length - 1) >> 1]} ms, max ${s.at(-1)} ms` : '—'; };

export function LabLive() {
  const [health, setHealth] = useState<{ elevenlabs: boolean } | null>(null);
  const [runs, setRuns] = useState<Run[]>([]);
  const [credits, setCredits] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const [stop, setStop] = useState('');
  useEffect(() => { api('/api/health').then(setHealth, () => setHealth(null)); }, []);

  async function one(model: string) {
    const run: Run = { model };
    try {
      const d = await api('/api/draw', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ image_prompt: PROMPT, model, fresh: true }) });
      run.genMs = d.ms; run.png = d.url;
      const t = performance.now(); const tr = await traceImage(d.url); run.traceMs = Math.round(performance.now() - t);
      run.svg = tr.svg; run.strokes = tr.strokes;
    } catch (e) {
      const err = e as Error & { status?: number; code?: string };
      run.error = `${err.status ?? ''} ${err.code ?? ''} ${err.message}`;
      if (err.status === 402 || err.status === 403 || /paid_plan|permission/.test(run.error)) setStop('Stopped: ' + run.error);
      throw Object.assign(err, { run });
    } finally { setRuns(rs => [...rs, run]); }
    return run;
  }
  async function bench(perModel: number) {
    setBusy(true); setStop('');
    const before = await api('/api/credits').catch(() => null);
    try { for (let i = 0; i < perModel; i++) for (const m of MODELS) await one(m); } catch { /* stop on first error */ }
    const after = await api('/api/credits').catch(() => null);
    if (before && after) setCredits(`credits used: ${after.used - before.used} (tier ${after.tier})`);
    setBusy(false);
  }

  if (!health) return <p className="lab-note">Phase A needs the API server: <code>npm run server</code>.</p>;
  if (!health.elevenlabs) return <p className="lab-note">Phase A needs ELEVENLABS_API_KEY in MVP/.env.</p>;
  return (
    <section className="lab-live">
      <h2>Phase A — real image chain (paid)</h2>
      <p>
        <button disabled={busy} onClick={() => bench(1)}>Price check: 1 image per model</button>{' '}
        <button disabled={busy} onClick={() => bench(5)}>Bench: 5 per model</button>{' '}
        {credits} {stop && <strong className="lab-stop">{stop}</strong>}
      </p>
      <table><tbody>
        {MODELS.map(m => { const ok = runs.filter(r => r.model === m && !r.error); return (
          <tr key={m}><td>{m}</td><td>{ok.length} runs</td><td>generation {stat(ok.map(r => r.genMs!))}</td><td>trace {stat(ok.map(r => r.traceMs!))}</td></tr>); })}
      </tbody></table>
      <div className="lab-grid">
        {runs.map((r, i) => [
          <div key={i + 'p'} className="lab-cell">{r.png ? <img className="lab-png" src={r.png} alt="" /> : <div className="drawing" />}<small>{r.model}{r.error ? ' — ' + r.error : ` — ${r.genMs} ms`}</small></div>,
          <div key={i + 's'} className="lab-cell">{r.svg ? <Drawing id={'live' + i} source={r.svg} duration={3000} /> : <div className="drawing" />}<small>{r.svg ? `${r.strokes} strokes, traced in ${r.traceMs} ms` : ''}</small></div>,
        ])}
      </div>
    </section>
  );
}
