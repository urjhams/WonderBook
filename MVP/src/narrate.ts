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

/** Speaks one line (browser voice if enabled, else silent timer) and reports the current word index. */
export async function narrate(line: Line, onWord: (i: number) => void, signal: AbortSignal, voice: boolean): Promise<void> {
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
