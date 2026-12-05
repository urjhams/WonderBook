import { useEffect, useRef, useState } from 'react';

// Background music: an ElevenLabs text-to-music theme (public/music/dimi-theme.mp3), otherwise a soft generated music-box lullaby.
const FILE = '/music/dimi-theme.mp3';
// Story music (ElevenLabs text to music): Create mode asks the server for a lullaby composed from the story idea;
// once it arrives the music button switches to it. Default lullaby until then and after leaving.
let track = FILE;
const EVT = 'wunderbuch:music';
export function setStoryMusic(url: string | null) { track = url || FILE; window.dispatchEvent(new Event(EVT)); }
/** Ask the server to compose music for this idea (cached per idea); switch to it when ready. Silent on failure. */
export function composeStoryMusic(idea: string, live: () => boolean = () => true) {
  if (!idea.trim() || !navigator.onLine) return;
  fetch('/api/music', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ idea }) })
    .then(r => (r.ok ? r.json() : null)).then(d => { if (d?.url && live()) setStoryMusic(d.url); }).catch(() => {});
}
const VOL = 0.22;

type Player = { stop: () => void };

function filePlayer(onFail: () => void, src = track): Player {
  const a = new Audio(src); a.loop = true; a.volume = 0;
  a.play().catch(onFail); // started inside the tap: iPad Safari only allows audio from a gesture
  a.onerror = onFail;
  const up = setInterval(() => { a.volume = Math.min(VOL, a.volume + 0.02); if (a.volume >= VOL) clearInterval(up); }, 80);
  return { stop: () => { clearInterval(up); const down = setInterval(() => { a.volume = Math.max(0, a.volume - 0.03); if (!a.volume) { clearInterval(down); a.pause(); } }, 60); } };
}

/** Placeholder: a slow pentatonic music box with a soft echo, quiet enough to sit under the narration. */
function musicBox(): Player {
  const ctx = new AudioContext();
  const master = ctx.createGain(); master.gain.value = 0; master.connect(ctx.destination);
  master.gain.linearRampToValueAtTime(0.09, ctx.currentTime + 1.5);
  const echo = ctx.createDelay(); echo.delayTime.value = 0.42;
  const fb = ctx.createGain(); fb.gain.value = 0.32;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2600;
  echo.connect(fb); fb.connect(lp); lp.connect(echo); lp.connect(master);
  const hz = (n: number) => 440 * 2 ** ((n - 69) / 12);
  // C major pentatonic lullaby (MIDI notes, 0 = rest), one note per beat
  const tune = [72, 76, 79, 76, 74, 72, 74, 0, 76, 79, 81, 79, 76, 74, 72, 0, 79, 81, 84, 81, 79, 76, 74, 0, 72, 74, 76, 74, 72, 67, 72, 0];
  const bass = [48, 45, 41, 43];
  const beat = 60 / 66;
  const note = (n: number, t: number, len: number, g: number, type: OscillatorType) => {
    const o = ctx.createOscillator(), e = ctx.createGain();
    o.type = type; o.frequency.value = hz(n);
    e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(g, t + 0.01); e.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(e); e.connect(master); e.connect(echo);
    o.start(t); o.stop(t + len + 0.05);
  };
  let i = 0, next = ctx.currentTime + 0.2;
  const tick = setInterval(() => {
    while (next < ctx.currentTime + 0.6) {
      const n = tune[i % tune.length];
      if (n) { note(n, next, 1.6, 0.5, 'sine'); note(n + 12, next, 0.5, 0.06, 'triangle'); }
      if (i % 8 === 0) note(bass[(i / 8) % bass.length], next, beat * 7, 0.22, 'sine');
      i++; next += beat;
    }
  }, 120);
  return { stop: () => { clearInterval(tick); master.gain.cancelScheduledValues(ctx.currentTime); master.gain.setValueAtTime(master.gain.value, ctx.currentTime); master.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.8); setTimeout(() => ctx.close(), 1000); } };
}

export function Music() {
  const [on, setOn] = useState(false);
  const player = useRef<Player | null>(null);
  const onRef = useRef(false); onRef.current = on;
  useEffect(() => () => player.current?.stop(), []);
  // a new story track arrived: crossfade to it if music is playing
  useEffect(() => {
    const swap = () => {
      if (!onRef.current) return;
      const old = player.current; const p = filePlayer(() => {}, track); player.current = p; old?.stop();
    };
    window.addEventListener(EVT, swap); return () => window.removeEventListener(EVT, swap);
  }, []);
  const toggle = () => {
    if (on) { player.current?.stop(); player.current = null; setOn(false); return; }
    setOn(true);
    let failed = false;
    const p = filePlayer(() => { if (failed || player.current !== p) return; failed = true; p.stop(); player.current = musicBox(); });
    player.current = p;
  };
  return (
    <button className={'corner-btn music' + (on ? ' on' : '')} aria-pressed={on} aria-label={on ? 'Music on, tap to turn off' : 'Music off, tap to turn on'} onClick={e => { e.stopPropagation(); toggle(); }}>
      <svg viewBox="0 0 64 64" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round">
        <path d="M24 46 V14 L50 9 V40" /><path d="M24 22 L50 17" />
        <ellipse cx="17" cy="46" rx="8" ry="6" fill="currentColor" fillOpacity=".25" /><ellipse cx="43" cy="40" rx="8" ry="6" fill="currentColor" fillOpacity=".25" />
        {!on && <path d="M8 58 L58 6" strokeWidth="4.5" />}
      </svg>
      <span>{on ? 'Music on' : 'Music off'}</span>
    </button>
  );
}
