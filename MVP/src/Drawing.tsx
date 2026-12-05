import { useEffect, useLayoutEffect, useRef, useState } from 'react';

const cache = new Map<string, Promise<string>>();
const fallback = (id: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"><g class="wash"><path d="M120 200a80 80 0 1 0 160 0a80 80 0 1 0-160 0" fill="#c9ccd6" opacity=".6"/></g><g class="ink" fill="none" stroke="#2b2724" stroke-width="3.5" stroke-linecap="round"><path d="M118 205c-6-50 40-88 86-84s82 40 76 86-46 76-90 72-66-30-72-74"/><path d="M170 190q8-8 16 0"/><path d="M214 190q8-8 16 0"/><path d="M180 236q20 14 40 0"/></g><!-- missing: ${id} --></svg>`;
export const loadArt = (id: string) => {
  if (!cache.has(id)) cache.set(id, fetch(`${import.meta.env.BASE_URL}art/${id}.svg`).then(r => (r.ok ? r.text() : '')).then(t => (t.trimStart().startsWith('<svg') ? t : fallback(id)), () => fallback(id)));
  return cache.get(id)!;
};

type Props = { id: string; source?: string; duration?: number; delay?: number; instant?: boolean; className?: string };

/** Technique (a): inline SVG; ink paths draw stroke by stroke (time weighted by length), then the wash fades in under them. */
export function Drawing({ id, source, duration = 2000, delay = 0, instant = false, className = '' }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [svg, setSvg] = useState<string | null>(null);
  useEffect(() => { let live = true; (source ? Promise.resolve(source) : loadArt(id)).then(s => live && setSvg(s)); return () => { live = false; }; }, [id, source]);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!svg || !el || instant || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const paths = [...el.querySelectorAll<SVGPathElement>('.ink path')];
    const wash = el.querySelector<SVGGElement>('.wash');
    const lens = paths.map(p => Math.max(1, p.getTotalLength()));
    const total = lens.reduce((a, b) => a + b, 0);
    const inkMs = duration * 0.82;
    const anims: Animation[] = [];
    let t = delay;
    paths.forEach((p, i) => {
      const d = (inkMs * lens[i]) / total;
      p.setAttribute('pathLength', '1');
      p.style.strokeDasharray = '1 2';
      anims.push(p.animate(
        [{ strokeDashoffset: 1, opacity: 0 }, { strokeDashoffset: 0.98, opacity: 1, offset: 0.02 }, { strokeDashoffset: 0, opacity: 1 }],
        { duration: d, delay: t, fill: 'both', easing: 'ease-in-out' }));
      t += d;
    });
    if (wash) anims.push(wash.animate([{ opacity: 0 }, { opacity: 1 }],
      { duration: Math.max(700, duration * 0.4), delay: delay + inkMs * 0.7, fill: 'both', easing: 'ease-in' }));
    return () => anims.forEach(a => a.cancel());
  }, [svg, duration, delay, instant]);

  return <div ref={ref} className={'drawing ' + className} dangerouslySetInnerHTML={svg ? { __html: svg } : undefined} />;
}
