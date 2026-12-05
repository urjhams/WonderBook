import { useEffect, useRef, useState } from 'react';

type Opt = { id: string; label: string };

// extra words a child might say for a card (the label and id words always count)
const ALSO: Record<string, string[]> = {
  telescope: ['look', 'see', 'scope'], owl: ['bird', 'hoot'], balloon: ['fly', 'float', 'up'], flashlight: ['torch', 'light', 'shine'],
  ladder: ['climb', 'steps'], rocket: ['space', 'blast'], wings: ['fly', 'wing', 'flap'], train: ['choo', 'ride'],
  feather: ['tickle', 'giggle'], wand: ['magic', 'spell'], fan: ['blow', 'wind', 'whoosh'], music: ['sing', 'song', 'singing'],
  fireworks: ['firework', 'boom', 'bang'], 'stars-dance': ['dance', 'dancing', 'star'], picnic: ['eat', 'food', 'cake'], dream: ['home', 'sleep', 'bed'],
};
const ORD = [['first', '1'], ['second', '2'], ['third', '3'], ['fourth', '4']];
const NUM = ['one', 'two', 'three', 'four'];
const STOP = new Set('a an the and with it to in of on use go have i we let lets let\'s do want pick choose please'.split(' '));
const norm = (w: string) => w.replace(/(ies)$/, 'y').replace(/(es|s)$/, '');
const toks = (s: string) => s.toLowerCase().replace(/[^a-z0-9'\s-]/g, ' ').split(/[\s-]+/).filter(w => w && !STOP.has(w)).map(norm);

/** Best card for what the child said, or null when nothing (or more than one card equally) fits. */
export function matchChoice<T extends Opt>(heard: string, options: T[]): T | null {
  const said = toks(heard);
  const scores = options.map((o, i) => {
    const own = new Set([...toks(o.label), ...toks(o.id), ...(ALSO[o.id] ?? []).map(norm)]);
    let s = said.filter(w => own.has(w)).length * 2;
    if (said.some(w => ORD[i]?.includes(w)) || new RegExp('number ' + NUM[i] + '\\b').test(heard.toLowerCase())) s += 3;
    if (i === options.length - 1 && said.includes('last')) s += 3;
    return s;
  });
  const best = Math.max(...scores);
  return best > 0 && scores.filter(s => s === best).length === 1 ? options[scores.indexOf(best)] : null;
}

type State = 'idle' | 'listening' | 'thinking' | 'miss' | 'error';

/** Tap, say the choice, the matching card is picked. ElevenLabs Scribe transcribes on the server; nothing is stored. */
export function SayChoice<T extends Opt>({ options, onPick }: { options: T[]; onPick: (o: T) => void }) {
  const [state, setState] = useState<State>('idle');
  const [heard, setHeard] = useState('');
  const rec = useRef<MediaRecorder | null>(null);
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; const r = rec.current; if (r && r.state !== 'inactive') r.stop(); }, []);

  async function listen() {
    if (state === 'listening') { rec.current?.stop(); return; }
    if (state === 'thinking') return;
    setHeard('');
    let stream: MediaStream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
    catch { setState('error'); return; }
    const r = new MediaRecorder(stream); rec.current = r;
    const parts: Blob[] = [];
    r.ondataavailable = e => e.data.size && parts.push(e.data);
    r.onstop = async () => {
      stream.getTracks().forEach(t => t.stop());
      if (!alive.current) return;
      setState('thinking');
      try {
        const res = await fetch('/api/stt', { method: 'POST', headers: { 'content-type': r.mimeType || 'audio/webm' }, body: new Blob(parts, { type: r.mimeType }) });
        const { text = '' } = await res.json();
        if (!alive.current) return;
        setHeard(text);
        const o = matchChoice(text, options);
        if (o) { setState('idle'); onPick(o); } else setState('miss');
      } catch { if (alive.current) setState('error'); }
    };
    r.start(); setState('listening');
    setTimeout(() => { if (r.state === 'recording') r.stop(); }, 4000); // short answers: stop on its own
  }

  const label = state === 'listening' ? 'Listening… tap when done' : state === 'thinking' ? 'Hmm…' : state === 'miss' ? 'Say it again, or tap a picture' : state === 'error' ? 'No microphone: tap a picture' : 'Tap and say your choice';
  return (
    <div className="record-dock say-choice">
      <p className="record-label">{heard && state !== 'listening' ? <><q>{heard}</q><br /></> : null}{label}</p>
      <button className={'record' + (state === 'listening' ? ' live' : '')} aria-label={label} onClick={listen} disabled={state === 'thinking'}>
        <svg viewBox="0 0 64 64" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round"><rect x="23" y="8" width="18" height="32" rx="9" fill="currentColor" fillOpacity=".25" /><path d="M14 30 Q14 48 32 48 Q50 48 50 30" /><path d="M32 48 V57" /><path d="M23 57 H41" /></svg>
      </button>
    </div>
  );
}
