export type Speaker = 'narrator' | 'dimi' | 'timmy' | 'dragon' | 'bird' | 'turtle' | 'star';
const PITCH: Record<Speaker, number> = { narrator: 1, dimi: 1.45, timmy: 1.35, dragon: 0.75, bird: 1.9, turtle: 0.6, star: 1.7 };
export type Line = { text: string; speaker: Speaker };

export const words = (t: string) => t.split(/\s+/).filter(Boolean);

// ?speed=4 plays the book 4x faster (demos, recordings)
const SPEED = Number(new URLSearchParams(location.search).get('speed')) || 1;
const WORD_MS = 380 / SPEED;
// ponytail: estimated timing for sample mode; ElevenLabs character timestamps replace this in phase 2.
function wordTimes(t: string): number[] {
  let ms = 0;
  return words(t).map(w => { const at = ms; ms += WORD_MS + (/[.!?]$/.test(w) ? 380 : /[,;:]$/.test(w) ? 160 : 0) / SPEED; return at; });
}
export function estimateMs(t: string) {
  const ts = wordTimes(t);
  return Math.max(1600 / SPEED, (ts.at(-1) ?? 0) + 700 / SPEED);
}

export const tts = 'speechSynthesis' in window ? window.speechSynthesis : null;
const keep: SpeechSynthesisUtterance[] = []; // Chrome drops onend for GC'd utterances
// Chrome fills getVoices() asynchronously; wait (briefly) once so the first line isn't in a different voice.
const voicesReady = tts && new Promise<void>(res => {
  if (tts.getVoices().length) return res();
  tts.addEventListener('voiceschanged', () => res(), { once: true });
  setTimeout(res, 1000);
});
function pickVoice() {
  const vs = tts!.getVoices().filter(v => v.lang.startsWith('en') && v.localService); // local only: works offline
  return vs.find(v => /Samantha|Karen|Moira|Daniel/.test(v.name)) ?? vs[0];
}

// ElevenLabs narration baked by scripts/bake-voice.mjs (public/voice): real voices + word timestamps, works offline.
type Baked = { file: string; words: number[]; ms: number };
let baked: Record<string, Baked> = {};
const bakedReady = fetch('/voice/manifest.json').then(r => (r.ok ? r.json() : {})).then(m => { baked = m; }, () => {});
let current: HTMLAudioElement | null = null;
/** Stop the baked voice right away (sound toggled off). */
export function hush() { current?.pause(); }

function playBaked(b: Baked, onWord: (i: number) => void, signal: AbortSignal): Promise<boolean> {
  return new Promise(resolve => {
    const a = new Audio('/voice/' + b.file); a.playbackRate = SPEED; current = a;
    const timers: number[] = []; let done = false;
    const finish = (ok: boolean) => { if (done) return; done = true; timers.forEach(clearTimeout); signal.removeEventListener('abort', abort); a.pause(); if (current === a) current = null; resolve(ok); };
    const abort = () => finish(true);
    signal.addEventListener('abort', abort);
    let scheduled = false;
    a.onplaying = () => { if (scheduled) return; scheduled = true; const t0 = a.currentTime * 1000; b.words.forEach((at, i) => timers.push(window.setTimeout(() => !done && onWord(i), Math.max(0, at - t0) / SPEED))); };
    a.onended = () => { onWord(b.words.length); window.setTimeout(() => finish(true), 250 / SPEED); };
    // sound switched off mid-line: finish the line silently on its own word timings
    a.onpause = () => { if (done || a.ended) return; const left = Math.max(0, b.ms - a.currentTime * 1000) / SPEED; timers.push(window.setTimeout(() => { onWord(b.words.length); finish(true); }, left + 250 / SPEED)); };
    a.onerror = () => finish(false);
    a.play().catch(() => finish(false));
    timers.push(window.setTimeout(() => finish(true), (b.ms * 2 + 4000) / SPEED)); // safety net
  });
}

/** Speaks one line (browser voice if enabled, else silent timer) and reports the current word index. */
export async function narrate(line: Line, onWord: (i: number) => void, signal: AbortSignal, voice: boolean): Promise<void> {
  if (voice) {
    await bakedReady;
    const b = baked[line.speaker + '|' + line.text];
    if (b && !signal.aborted && await playBaked(b, onWord, signal)) return;
  }
  voice = voice && !!tts;
  if (voice) await voicesReady;
  return new Promise(resolve => {
    if (signal.aborted) return resolve();
    const ts = wordTimes(line.text);
    const est = estimateMs(line.text);
    const timers: number[] = [];
    const t0 = performance.now();
    let gotBoundary = false, done = false;
    const finish = () => { if (done) return; done = true; timers.forEach(clearTimeout); signal.removeEventListener('abort', abort); resolve(); };
    const abort = () => { if (voice) tts!.cancel(); finish(); };
    const word = (i: number) => { if (!done) onWord(i); };
    signal.addEventListener('abort', abort);
    ts.forEach((at, i) => timers.push(window.setTimeout(() => !gotBoundary && word(i), at)));
    if (voice) {
      const starts: number[] = []; line.text.replace(/\S+/g, (m, off: number) => (starts.push(off), m));
      const u = new SpeechSynthesisUtterance(line.text);
      u.voice = pickVoice() ?? null;
      u.pitch = PITCH[line.speaker] ?? 1;
      u.rate = Math.min(10, (line.speaker === 'narrator' ? 0.92 : line.speaker === 'turtle' ? 0.85 : 1.05) * SPEED);
      u.onboundary = e => { if (e.name !== 'word') return; gotBoundary = true; let i = 0; while (i + 1 < starts.length && starts[i + 1] <= e.charIndex) i++; word(i); };
      u.onend = () => { word(ts.length); window.setTimeout(finish, 250); };
      // voice failed or was switched off mid-line: carry on silently on the estimated timing
      u.onerror = () => { gotBoundary = false; timers.push(window.setTimeout(finish, Math.max(0, est - (performance.now() - t0)))); };
      keep.push(u); if (keep.length > 8) keep.shift();
      tts!.speak(u);
      timers.push(window.setTimeout(finish, est * 3 + 3000)); // safety net if onend never fires
    } else {
      timers.push(window.setTimeout(() => word(ts.length), est - 400 / SPEED), window.setTimeout(finish, est));
    }
  });
}
