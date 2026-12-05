import { traceImage } from '../vectorise';

const cache = new Map<string, Promise<string>>();

/** Ask the server for a drawing (library sketch or live PNG) and return SVG in the art contract. */
export function fetchArt(req: { id?: string; image_prompt: string; slot: string }): Promise<string> {
  const k = req.slot + '|' + req.image_prompt;
  if (!cache.has(k)) cache.set(k, (async () => {
    const r = await fetch('/api/draw', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(req) });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error || r.statusText);
    if (d.kind === 'svg') return (await fetch(d.url)).text();
    return (await traceImage(d.url)).svg;
  })());
  const p = cache.get(k)!;
  p.catch(() => cache.delete(k));
  return p;
}
