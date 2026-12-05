import type { CSSProperties, JSX, ReactNode } from 'react';
import type { Effect } from './effects-cues';
import './effects.css';

export { EFFECTS, ACTIONS, cuesFromText } from './effects-cues';
export type { Effect, Action } from './effects-cues';
import type { Action } from './effects-cues';

/** Class for a .layer element: a finite playful move (2-3 s; 'tap' ~0.5 s) that ends at rest. */
export const actionClass = (a: Action) => 'act-' + a;

const INK = '#2b2724';
const W = 800, H = 500;

// Seeded PRNG (mulberry32): the same scene always scatters the same way.
function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type P = { x: number; y: number; s: number; dur: number; delay: number; dur2: number; vars?: Record<string, string | number> };
type Spec = { n: number; seed: number; y?: [number, number]; dur: [number, number]; dur2?: [number, number]; scale?: [number, number]; move: string; inner?: string; shape: (i: number, r: () => number) => ReactNode; vars?: (r: () => number) => Record<string, string | number> };

function particles(spec: Spec) {
  const r = rng(spec.seed);
  const lerp = (a: [number, number]) => a[0] + r() * (a[1] - a[0]);
  const out: ReactNode[] = [];
  for (let i = 0; i < spec.n; i++) {
    const p: P = {
      x: Math.round(((i + r()) / spec.n) * (W + 60) - 30), // stratified so nothing clumps
      y: Math.round(lerp(spec.y ?? [0, H])),
      s: +lerp(spec.scale ?? [1, 1]).toFixed(2),
      dur: +lerp(spec.dur).toFixed(2),
      dur2: +lerp(spec.dur2 ?? [2, 4]).toFixed(2),
      delay: 0,
      vars: spec.vars?.(r),
    };
    p.delay = -+(r() * p.dur).toFixed(2); // negative delay: already mid-flight when mounted
    const shape = spec.shape(i, r);
    out.push(
      <g key={i} transform={`translate(${p.x} ${p.y}) scale(${p.s})`} style={{ '--y': p.y / p.s, ...p.vars } as CSSProperties}>
        <g className={spec.move} style={{ animationDuration: p.dur + 's', animationDelay: p.delay + 's' }}>
          {spec.inner ? <g className={spec.inner} style={{ animationDuration: p.dur2 + 's', animationDelay: -(p.dur2 * r()).toFixed(2) + 's' }}>{shape}</g> : shape}
        </g>
      </g>,
    );
  }
  return out;
}

const star = (k = 1) => `M0 ${-9 * k}Q${1.6 * k} ${-1.6 * k} ${9 * k} 0Q${1.6 * k} ${1.6 * k} 0 ${9 * k}Q${-1.6 * k} ${1.6 * k} ${-9 * k} 0Q${-1.6 * k} ${-1.6 * k} 0 ${-9 * k}Z`;
const starSpec = (n: number, seed: number): Spec => ({
  n, seed, y: [15, 300], dur: [1.4, 3], scale: [0.6, 1.25], move: 'fx-twinkle',
  shape: () => <path d={star()} fill="#f3dc8e" fillOpacity={0.55} />,
});

const SPECS: Partial<Record<Effect, Spec>> = {
  rain: { n: 40, seed: 11, dur: [0.6, 1], scale: [0.8, 1.3], move: 'fx-fall', vars: () => ({ '--dx': '-70px' }),
    shape: () => <path d="M0 0l-5 18" /> },
  snow: { n: 32, seed: 12, dur: [7, 12], scale: [0.9, 1.8], move: 'fx-fall', inner: 'fx-sway', vars: r => ({ '--dx': Math.round(r() * 60 - 30) + 'px' }),
    shape: () => <path d="M-5 0a5 5 0 1 0 10 0a5 5 0 1 0-10 0.9" fill="#fffdf6" /> },
  stars: starSpec(20, 13),
  sparkles: { n: 24, seed: 14, y: [20, 470], dur: [1.4, 2.6], scale: [1, 1.8], move: 'fx-pop',
    shape: (i) => <g><path d="M0-9V9M-9 0H9" />{i % 2 ? <path d="M-3.5-3.5l7 7M3.5-3.5l-7 7" strokeWidth={1.2} /> : null}</g> },
  fireflies: { n: 18, seed: 15, y: [140, 470], dur: [5, 9], dur2: [1.2, 2.6], scale: [0.7, 1.2], move: 'fx-wander', inner: 'fx-blink',
    vars: r => ({ '--wx': Math.round(r() * 80 - 40) + 'px', '--wy': Math.round(r() * 60 - 40) + 'px' }),
    shape: () => <g><circle r="12" fill="url(#fx-glow)" stroke="none" /><circle r="2.6" fill="#f2c94c" stroke="none" /></g> },
  leaves: { n: 16, seed: 16, dur: [6, 10], dur2: [2.5, 5], scale: [0.8, 1.4], move: 'fx-fall', inner: 'fx-tumble', vars: r => ({ '--dx': Math.round(40 + r() * 80) + 'px' }),
    shape: (i) => <g><path d="M0-10C9-6 9 6 0 10C-9 6-9-6 0-10Z" fill={['#e2a35d', '#c9b35b', '#d9894f'][i % 3]} fillOpacity={0.55} /><path d="M0-8V12" strokeWidth={1.2} /></g> },
  bubbles: { n: 18, seed: 17, dur: [5, 9], scale: [1, 2.2], move: 'fx-rise', inner: 'fx-sway',
    shape: () => <g><path d="M-8 0a8 8 0 1 0 16 0a8 8 0 1 0-16 0.6" fill="#cfe3ec" fillOpacity={0.35} /><path d="M-4-4q2-3 5-3" strokeWidth={1.3} /></g> },
  hearts: { n: 14, seed: 18, y: [200, 500], dur: [4, 7], scale: [0.8, 1.5], move: 'fx-rise', inner: 'fx-sway',
    shape: () => <path d="M0 7C-12-1-10-11-3-10Q-.5-9.5 0-6Q.5-9.5 3-10C10-11 12-1 0 7Z" fill="#ec98a6" fillOpacity={0.55} /> },
  music: { n: 12, seed: 19, y: [200, 500], dur: [4.5, 7.5], scale: [0.9, 1.5], move: 'fx-rise', inner: 'fx-sway',
    shape: (i) => i % 3 === 0
      ? <g><ellipse cx="-7" cy="0" rx="4.6" ry="3.3" transform="rotate(-20 -7 0)" fill={INK} /><ellipse cx="9" cy="-3" rx="4.6" ry="3.3" transform="rotate(-20 9 -3)" fill={INK} /><path d="M-3-1V-20L13-23V-4" /></g>
      : <g><ellipse cx="0" cy="0" rx="4.8" ry="3.4" transform="rotate(-20)" fill={INK} /><path d="M4.2-1V-21q8 4 6 13" /></g> },
};

const gust = 'M0 0C40-12 80 10 130 0S210-22 236-6c12 8 0 24-12 14s0-16 10-10';
const sunRays = Array.from({ length: 16 }, (_, i) => {
  const a = (i / 16) * Math.PI * 2, r0 = 58, r1 = i % 2 ? 92 : 118;
  return `M${(Math.cos(a) * r0).toFixed(1)} ${(Math.sin(a) * r0).toFixed(1)}L${(Math.cos(a) * r1).toFixed(1)} ${(Math.sin(a) * r1).toFixed(1)}`;
}).join('');

/** Looping pencil ambience over the 16:10 stage (absolute, inset 0, no pointer events). */
export function EffectLayer({ kind }: { kind: Effect }): JSX.Element {
  let body: ReactNode;
  if (kind === 'wind') {
    const r = rng(20);
    body = Array.from({ length: 7 }, (_, i) => {
      const dur = 3 + r() * 2.5, y = 50 + (i / 7) * 400 + r() * 40;
      return (
        <g key={i} transform={`translate(0 ${y.toFixed(0)}) scale(${(0.7 + r() * 0.6).toFixed(2)})`}>
          <g className="fx-sweep" style={{ animationDuration: dur.toFixed(2) + 's', animationDelay: -(r() * dur).toFixed(2) + 's' }}>
            <path d={gust} /><path d="M20 12C60 4 100 16 150 8" strokeWidth={1.3} />
          </g>
        </g>
      );
    });
  } else if (kind === 'sunshine') {
    body = (
      <g transform="translate(730 60)">
        <circle r="210" fill="url(#fx-sun)" stroke="none" className="fx-pulse" />
        <path d="M-40 2a40 40 0 1 0 80 0a40 40 0 1 0-80 -3" fill="#f6d36b" fillOpacity={0.5} />
        <g className="fx-rotate"><path d={sunRays} /></g>
      </g>
    );
  } else if (kind === 'night') {
    body = (
      <>
        <rect width={W} height={H} fill="#3550a8" fillOpacity={0.34} stroke="none" className="fx-dusk" />
        {particles(starSpec(10, 21))}
      </>
    );
  } else {
    body = particles(SPECS[kind]!);
  }
  return (
    <div className={'fx fx-' + kind} aria-hidden="true">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice">
        <defs>
          <radialGradient id="fx-glow"><stop offset="0" stopColor="#f7d64a" stopOpacity=".9" /><stop offset="1" stopColor="#f7d64a" stopOpacity="0" /></radialGradient>
          <radialGradient id="fx-sun"><stop offset="0" stopColor="#f8d77a" stopOpacity=".55" /><stop offset="1" stopColor="#f8d77a" stopOpacity="0" /></radialGradient>
        </defs>
        <g fill="none" stroke={INK} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">{body}</g>
      </svg>
    </div>
  );
}
