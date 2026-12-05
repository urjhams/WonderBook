import { useEffect, useRef, useState } from 'react';
import { ConversationProvider, useConversation } from '@elevenlabs/react';
import { Drawing } from '../Drawing';
import { Thinking } from './Thinking';
import { fetchArt } from './art';
import { DEMO } from './demo';
import { DrawPad } from './DrawPad';
import { BackButton, HomeButton } from '../Corner';
import { composeStoryMusic, setStoryMusic } from '../Music';
import { EffectLayer, actionClass, cuesFromText, EFFECTS, ACTIONS, type Effect, type Action } from './effects';
import { tracePhoto, traceImage } from '../vectorise';
import { styleOf, isDrawing, PENCIL, type BookStyle } from './style';
import { estimateMs, words } from '../narrate';

const DEBUG = new URLSearchParams(location.search).has('debug');
type Slot = 'hero' | 'setting' | 'left' | 'right' | 'sky' | 'ground';
const SLOTS: Slot[] = ['hero', 'setting', 'left', 'right', 'sky', 'ground'];
const ARC = ['the beginning', 'the problem', 'trying', 'trying again', 'the solution', 'the ending'];
const LAST = 6;
type Layer = { key: string; slot: Slot; prompt: string; svg: string | null; duration: number };
type Act = { action: Action; n: number };
type Page = { beat: number; input: string; text: string; layers: Layer[]; effects: Effect[]; acts: Partial<Record<Slot, Act>> };
// sketching takes 1-10 s, not the whole reading time
const DRAW_MS: Record<Slot, number> = { setting: 4500, hero: 2600, left: 2000, right: 2000, sky: 1800, ground: 1800 };
type Card = { label: string; prompt: string; svg: string | null };
type Mode = 'text' | 'voice';
type RecBeat = { input: string; text: string; draws: Record<string, unknown>[]; fx?: Record<string, unknown>[]; choices: Record<string, unknown>[] | null; end: boolean; audio?: string };
type Rehearsal = { seed: string; beats: RecBeat[] };

/** onSetting: another world (Timmy's) takes over once the hero is drawn or the setting is chosen. */
export function Create({ onExit, onSetting }: { onExit: () => void; onSetting?: () => void }) {
  return <ConversationProvider><Studio onExit={onExit} onSetting={onSetting} /></ConversationProvider>;
}

function Studio({ onExit, onSetting }: { onExit: () => void; onSetting?: () => void }) {
  const [pages, setPages] = useState<Page[]>([]);
  const [cards, setCards] = useState<Card[] | null>(null);
  const [ended, setEnded] = useState(false);
  const [book, setBook] = useState(false);
  const [idea, setIdea] = useState('');
  const [ownIdea, setOwnIdea] = useState(false);
  const [step, setStep] = useState<'choose' | 'draw' | 'describe'>('choose');
  const [heroSvg, setHeroSvg] = useState<string | null>(null);
  const [typing, setTyping] = useState(false);
  const [error, setError] = useState('');
  const [word, setWord] = useState(-1);
  const pagesRef = useRef(pages); pagesRef.current = pages;
  const fixed = useRef<{ hero?: Layer; setting?: Layer }>({});
  const startedAt = useRef(0);
  const [replaying, setReplaying] = useState(false);
  const [photo, setPhoto] = useState<{ url: string; svg: string | null; kind?: 'drawing' | 'photo' } | null>(null); // in memory only, never uploaded
  const [bookStyle, setBookStyle] = useState<BookStyle>(PENCIL);
  const [drawingIsHero, setDrawingIsHero] = useState(false); // a drawing seed is a style by default; opt in to make it the hero
  const [burst, setBurst] = useState<{ kind: Effect; n: number } | null>(null);
  const [playing, setPlaying] = useState(false); // replay audio
  const replayRef = useRef(false);
  // typed stories run text-only: each storyteller line is spoken with ElevenLabs TTS (same voice as voice mode)
  const modeRef = useRef<Mode | null>(null);
  const speech = useRef<{ chain: Promise<void>; audio: HTMLAudioElement | null; pending: number; stopped: boolean }>({ chain: Promise.resolve(), audio: null, pending: 0, stopped: false });
  const speak = (text: string) => {
    const q = speech.current; q.pending++; setPlaying(true);
    const audio = fetch('/api/say', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }) })
      .then(r => (r.ok ? r.json() : null)).then(d => d?.audio as string | undefined).catch(() => undefined); // fetch now, play in order
    q.chain = q.chain.then(async () => {
      const b64 = await audio;
      if (b64 && !q.stopped) await new Promise<void>(done => {
        const a = new Audio('data:audio/mpeg;base64,' + b64); q.audio = a;
        a.onended = a.onerror = a.onpause = () => done();
        a.play().catch(() => done());
      });
      q.audio = null;
      if (--q.pending === 0) setPlaying(false);
    });
  };
  const hushSpeech = () => { const q = speech.current; q.stopped = true; q.audio?.pause(); };
  const pickRef = useRef<((label: string) => void) | null>(null);
  const rec = useRef<Rehearsal>({ seed: '', beats: [] });
  const recBeat = () => rec.current.beats[rec.current.beats.length - 1];

  // the newest page gets every update
  const patchPage = (f: (p: Page) => Page) => setPages(ps => ps.length ? [...ps.slice(0, -1), f(ps[ps.length - 1])] : ps);
  const putLayer = (l: Layer) => patchPage(p => ({ ...p, layers: [...p.layers.filter(x => x.slot !== l.slot), l] }));
  const setSvg = (key: string, svg: string) => {
    setPages(ps => ps.map(p => ({ ...p, layers: p.layers.map(l => (l.key === key ? { ...l, svg } : l)) })));
    for (const k of ['hero', 'setting'] as const) if (fixed.current[k]?.key === key) fixed.current[k] = { ...fixed.current[k]!, svg };
  };
  const beat = () => pagesRef.current.length;

  const tools = {
      draw: ({ id, image_prompt, slot }: Record<string, unknown>) => {
        recBeat()?.draws.push({ id, image_prompt, slot });
        const s = (SLOTS.includes(slot as Slot) ? slot : 'right') as Slot;
        if ((s === 'hero' || s === 'setting') && fixed.current[s]) return `${s} already drawn; reuse it`;
        const layer: Layer = { key: `${beat()}-${String(id || s)}-${s}`, slot: s, prompt: String(image_prompt || id), svg: null, duration: DRAW_MS[s] };
        if (s === 'hero' || s === 'setting') fixed.current[s] = layer;
        putLayer(layer);
        fetchArt({ id: String(id || ''), image_prompt: layer.prompt, slot: s }).then(svg => setSvg(layer.key, svg), e => setError(String(e)));
        return 'drawn';
      },
      show_choices: ({ options }: Record<string, unknown>) => {
        if (beat() >= LAST) { setEnded(true); return 'story is over'; }
        if (recBeat()) recBeat().choices = options as Record<string, unknown>[];
        const opts = (Array.isArray(options) ? options : []).slice(0, 4) as { label: string; image_prompt: string }[];
        const cs = opts.map(o => ({ label: String(o.label), prompt: String(o.image_prompt || o.label), svg: null }));
        setCards(cs);
        cs.forEach((c, i) => fetchArt({ image_prompt: c.prompt, slot: 'right' }).then(svg => setCards(cur => cur && cur.map((x, j) => (j === i && x.label === c.label ? { ...x, svg } : x))), () => {}));
        return 'shown';
      },
      effect: ({ kind }: Record<string, unknown>) => {
        if (!EFFECTS.includes(kind as Effect)) return 'unknown effect';
        (recBeat()?.fx ?? (recBeat() && (recBeat().fx = [])))?.push({ tool: 'effect', kind });
        addEffect(kind as Effect); return 'shown';
      },
      animate: ({ target, action }: Record<string, unknown>) => {
        if (!ACTIONS.includes(action as Action)) return 'unknown action';
        (recBeat()?.fx ?? (recBeat() && (recBeat().fx = [])))?.push({ tool: 'animate', target, action });
        act((SLOTS.includes(target as Slot) ? target : 'hero') as Slot, action as Action); return 'moving';
      },
      // the arc is the app's job: an early end_story is ignored, the story always ends on beat 6
      end_story: () => { if (beat() < LAST) return 'Not yet: the story ends on beat ' + LAST + '. Wait for the next choice.'; if (recBeat()) recBeat().end = true; setEnded(true); setCards(null); return 'ended'; },
  };
  const addEffect = (e: Effect) => patchPage(p => (p.effects.includes(e) ? p : { ...p, effects: [...p.effects, e].slice(-2) }));
  const act = (slot: Slot, action: Action) => patchPage(p => ({ ...p, acts: { ...p.acts, [slot]: { action, n: (p.acts[slot]?.n ?? 0) + 1 } } }));
  const agentText = (text: string) => {
    if (!text || /^[\s_.\-–—…*]*$/.test(text)) return; // "silent" filler after tool results
    // fallback cues from the words themselves, in case the agent skips effect/animate
    const cue = cuesFromText(text);
    setTimeout(() => { cue.effects.forEach(addEffect); if (cue.action) act('hero', cue.action); }, 900);
    if (modeRef.current === 'text' && !replayRef.current && !pagesRef.current.at(-1)?.text.includes(text.slice(0, 60))) speak(text);
    const b = recBeat(); if (b && !b.text.includes(text.slice(0, 60))) b.text = (b.text + ' ' + text).trim();
    patchPage(p => (p.text.includes(text.slice(0, 60)) ? p : { ...p, text: (p.text + ' ' + text).trim() })); // agent repeating itself
  };

  const conv = useConversation({
    clientTools: tools,
    onMessage: ({ message, role }) => {
      const text = message.trim();
      if (DEBUG) console.info('[conv]', role, JSON.stringify(text));
      if (role === 'user') {
        if (!/[a-z0-9]/i.test(text)) return; // silence or noise transcribed as "...": not a turn
        // voice: the parent's spoken seed or idea arrives as a transcript
        if (!pagesRef.current.length) newPage(text, false);
        else if (cards || ownIdea) newPage(text, false);
        else patchPage(p => ({ ...p, input: p.input || text }));
        return;
      }
      agentText(text);
    },
    onConnect: () => { startedAt.current = Date.now(); },
    onDisconnect: () => {
      if (startedAt.current) navigator.sendBeacon?.('/api/stats', JSON.stringify({ agentSeconds: (Date.now() - startedAt.current) / 1000 }));
      startedAt.current = 0;
    },
    onError: (m: string) => setError(m),
  });

  // Noisy rooms: background voices keep the child's turn open. Tapping the mic means "I'm done": the mic is muted, so the turn
  // ends at once; it opens again when the storyteller has finished answering (or after 15 s).
  const [held, setHeld] = useState(false);
  const spoke = useRef(false);
  const doneTalking = () => { spoke.current = false; conv.setMuted(true); setHeld(true); };
  const reopen = () => { conv.setMuted(false); setHeld(false); };
  useEffect(() => { if (!held) return; const t = setTimeout(reopen, 15000); return () => clearTimeout(t); }, [held]);
  useEffect(() => { if (conv.isSpeaking) spoke.current = true; else if (held && spoke.current) reopen(); }, [conv.isSpeaking]);

  function newPage(input: string, send = true) {
    const b = pagesRef.current.length + 1;
    const carry = [fixed.current.setting, fixed.current.hero].filter(Boolean).map(l => ({ ...l!, duration: b === 1 ? l!.duration : 0 }));
    setPages(ps => [...ps, { beat: b, input, text: '', layers: carry, effects: [], acts: {} }]);
    setCards(null); setOwnIdea(false); setIdea('');
    rec.current.beats.push({ input, text: '', draws: [], choices: null, end: false });
    if (b === 1) composeStoryMusic(input, () => mounted.current); // text to music: a lullaby for this story
    if (replayRef.current) { pickRef.current?.(input); return; }
    conv.sendContextualUpdate(`Beat ${b} of ${LAST}: ${ARC[b - 1]}.` + (b === 1 && (fixed.current.hero?.key === 'my-hero' || fixed.current.hero?.key === 'photo-hero') ? ' The main character comes from the child\'s own picture and is already on the page. Do not draw a hero; give it a name and start the story where the child says.' : ''));
    if (send) conv.sendUserMessage(input);
  }

  /** Offline: play the saved rehearsal of this seed (storyteller text + baked audio, library drawings from the local server). */
  async function replay(seed: string) {
    const r = await fetch('/api/rehearsal?seed=' + encodeURIComponent(seed));
    if (!r.ok) throw new Error('No rehearsal saved for this idea yet.');
    const { beats } = (await r.json()) as Rehearsal;
    replayRef.current = true; setReplaying(true); setError('');
    for (let i = 0; i < beats.length; i++) {
      const b = beats[i];
      if (i === 0) newPage(b.input);
      b.draws.forEach(d => tools.draw(d));
      b.fx?.forEach(f => (f.tool === 'effect' ? tools.effect(f) : tools.animate(f)));
      agentText(b.text);
      setPlaying(true);
      await new Promise<void>(done => {
        if (!b.audio) return setTimeout(done, estimateMs(b.text));
        const a = new Audio(b.audio); a.onended = a.onerror = () => done(); a.play().catch(() => setTimeout(done, estimateMs(b.text)));
      });
      setPlaying(false);
      if (b.end || i === beats.length - 1) { setEnded(true); setCards(null); break; }
      if (b.choices) tools.show_choices({ options: b.choices });
      const next = beats[i + 1].input;
      await new Promise<void>(go => { pickRef.current = () => { pickRef.current = null; go(); }; });
      // any tap follows the rehearsed path
      const nb = pagesRef.current.length + 1, carry = [fixed.current.setting, fixed.current.hero].filter(Boolean).map(l => ({ ...l!, duration: 0 }));
      setPages(ps => (ps.length >= nb ? ps.map((p, j) => (j === nb - 1 ? { ...p, input: next } : p)) : [...ps, { beat: nb, input: next, text: '', layers: carry, effects: [], acts: {} }]));
      await new Promise(r => setTimeout(r, 60)); // let the new page render before drawing into it
    }
  }

  /** The child's own drawing becomes the fixed hero on every page; the storyteller is told not to draw one. */
  function begin(mode: Mode, seed: string) {
    if (heroSvg) fixed.current.hero = { key: 'my-hero', slot: 'hero', prompt: "the child's own drawing", svg: heroSvg, duration: 0 };
    return start(mode, seed);
  }

  async function start(mode: Mode, seed: string) {
    modeRef.current = mode; speech.current.stopped = false;
    setError('');
    rec.current = { seed, beats: [] };
    if (photo?.svg && (photo.kind === 'photo' || drawingIsHero)) {
      fixed.current.hero = { key: 'photo-hero', slot: 'hero', prompt: "the child's picture", svg: photo.svg, duration: DRAW_MS.hero };
    }
    if (!navigator.onLine) return replay(seed).catch(e => setError(String(e)));
    try {
      if (mode === 'text') {
        const { signed_url, error } = await (await fetch('/api/signed-url')).json();
        if (!signed_url) throw new Error(error || 'no signed url');
        conv.startSession({ signedUrl: signed_url, textOnly: true, onConnect: () => { startedAt.current = Date.now(); newPage(seed); } });
      } else {
        await navigator.mediaDevices.getUserMedia({ audio: true });
        const { token, error } = await (await fetch('/api/token')).json();
        if (!token) throw new Error(error || 'no token');
        conv.startSession({ conversationToken: token, connectionType: 'webrtc', onConnect: () => { startedAt.current = Date.now(); if (seed) newPage(seed); } });
      }
    } catch (e) {
      // network down or ElevenLabs unreachable: replay the rehearsal if we have one
      await replay(seed).catch(() => setError(String(e)));
    }
  }
  useEffect(() => () => { if (conv.status === 'connected') conv.endSession(); }, []); // leave = hang up
  const mounted = useRef(true);
  useEffect(() => () => { mounted.current = false; setStoryMusic(null); hushSpeech(); }, []); // back to the default lullaby

  const page = pages[pages.length - 1];
  // caption word highlight, timed to the text length (voice audio and text mode alike)
  useEffect(() => {
    if (!page?.text) return;
    const ws = words(page.text), per = estimateMs(page.text) / Math.max(1, ws.length);
    setWord(0);
    const t = setInterval(() => setWord(w => (w + 1 >= ws.length ? (clearInterval(t), ws.length) : w + 1)), per);
    return () => clearInterval(t);
  }, [page?.text]);
  useEffect(() => { if (ended && conv.status === 'connected' && !conv.isSpeaking) { const t = setTimeout(() => conv.endSession(), 4000); return () => clearTimeout(t); } }, [ended, conv.isSpeaking, conv.status]);

  if (book) return <div className={styleClass(bookStyle)} style={styleVars(bookStyle)}><CreateBook pages={pages} photo={photo?.url} again={onExit} /></div>;

  /** Start from a picture: a photo becomes the hero, a child's drawing sets the book style (or the hero). Traced on this device, never uploaded. */
  async function pickPicture(f?: File) {
    if (!f) return;
    if (photo) URL.revokeObjectURL(photo.url);
    const url = URL.createObjectURL(f);
    setPhoto({ url, svg: null }); setHeroSvg(null); setError(''); setStep('describe');
    try {
      const drawing = await isDrawing(url);
      const { svg } = drawing ? await traceImage(url) : await tracePhoto(url);
      setPhoto({ url, svg, kind: drawing ? 'drawing' : 'photo' });
      setBookStyle(drawing ? styleOf(svg) : PENCIL); // a drawing seed sets the style of the whole book
    } catch (err) { setError(String(err)); setPhoto(null); setStep('choose'); }
  }
  const pictureHero = photo?.svg && (photo.kind === 'photo' || drawingIsHero) ? photo.svg : null;

  if (!pages.length && step === 'draw') return <DrawPad onHome={onExit} onBack={() => setStep('choose')} onDone={svg => { if (onSetting) return onSetting(); setHeroSvg(svg); setStep('describe'); }} />;

  const busy = conv.status !== 'disconnected';

  if (!pages.length && step === 'describe') return (
    <main className={'describe-scene ' + styleClass(bookStyle)} style={styleVars(bookStyle)}>
      <BackButton onClick={() => { if (conv.status === 'connected') conv.endSession(); setStep('choose'); }} />
      <HomeButton onClick={() => { if (conv.status === 'connected') conv.endSession(); onExit(); }} />
      <div className="setting-page">
        {!photo && <Drawing id="wunderbuch-setting" duration={2600} className="layer setting" />}{/* a picture start begins on a blank page: the storyteller draws the place the child names */}
        {heroSvg && <Drawing id="my-hero" source={heroSvg} duration={1400} delay={1800} className="layer hero" />}
        {!heroSvg && pictureHero && <Drawing key={pictureHero.length} id="picture-hero" source={pictureHero} duration={1800} delay={600} className="layer hero" />}
        {photo && !photo.svg && <div className="layer hero"><Thinking /></div>}
        <h1 className="scene-title">{heroSvg || pictureHero ? 'Where does it happen?' : photo?.kind === 'drawing' ? 'Your drawing sets the style. Where does it happen?' : 'Describe your setting'}</h1>
      </div>
      {photo?.kind === 'drawing' && <label className="note picture-hero-toggle"><input type="checkbox" checked={drawingIsHero} onChange={e => setDrawingIsHero(e.target.checked)} /> use my drawing as the hero too</label>}
      {typing && (
        <form className="type-bar" onSubmit={e => { e.preventDefault(); if (idea.trim()) begin('text', idea.trim()); }}>
          <input className="idea" value={idea} onChange={e => setIdea(e.target.value)} placeholder={heroSvg ? 'Where does your character live?' : DEMO.seed} aria-label="Story idea" autoFocus />
          <button className="big" type="submit" disabled={busy || !idea.trim()}>Start</button>
        </form>
      )}
      <div className="record-dock">
        <p className="record-label">{conv.status === 'connected' ? (held ? 'Got it! Thinking…' : 'Listening… tap the mic when you are done') : conv.status === 'connecting' ? 'Getting ready…' : 'Tap and tell me where your story happens'}</p>
        <button className="type-toggle" aria-label="Type it instead" aria-pressed={typing} onClick={() => setTyping(t => !t)}>
          <svg viewBox="0 0 64 64" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"><rect x="6" y="18" width="52" height="30" rx="6" /><path d="M14 27h2M24 27h2M34 27h2M44 27h4M14 37h2M22 37h20M48 37h2" /></svg>
        </button>
        <button className={'record' + (conv.status === 'connected' && !held ? ' live' : '')} disabled={conv.status === 'connecting' || held}
          aria-label={conv.status === 'connected' ? 'Done talking' : 'Tap and tell me'} onClick={() => (conv.status === 'connected' ? doneTalking() : !busy && begin('voice', idea.trim()))}>
          <svg viewBox="0 0 64 64" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round"><rect x="23" y="8" width="18" height="32" rx="9" fill="currentColor" fillOpacity=".25" /><path d="M14 30 Q14 48 32 48 Q50 48 50 30" /><path d="M32 48 V57" /><path d="M23 57 H41" /></svg>
        </button>
      </div>
      {error && <p className="error scene-error">{error}</p>}
    </main>
  );

  if (!pages.length) return (
    <main className={'cover create-seed choose ' + styleClass(bookStyle)} style={styleVars(bookStyle)}>
      <HomeButton onClick={onExit} />
      <h1>Make up your own</h1>
      <div className="modes">
        <button className="mode start-choice" onClick={() => setStep('draw')}>
          <div className="choice-icon draw"><svg viewBox="0 0 120 120" aria-hidden="true" fill="none" stroke="#2b2724" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"><path d="M22 92 Q40 40 60 62 Q78 84 98 30" stroke="#d9847a" strokeWidth="7" /><path d="M76 20 L100 44 L52 92 L30 98 L36 76 Z" fill="#f2d27a" /><path d="M70 26 L94 50" /><path d="M36 76 L52 92" /></svg></div>
          <strong>Draw your character</strong><small>Make your own hero</small>
        </button>
        <button className="mode start-choice" onClick={() => { if (onSetting) return onSetting(); setHeroSvg(null); setStep('describe'); }}>
          <div className="choice-icon scene"><svg viewBox="0 0 120 120" aria-hidden="true" fill="none" stroke="#2b2724" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="88" cy="30" r="13" fill="#f2d27a" /><path d="M88 9 V5 M107 30 H111 M102 16 L105 13 M74 16 L71 13" />
            <path d="M18 34 Q20 26 29 27 Q33 19 42 23 Q50 22 50 30 Q56 33 51 38 H22 Q15 38 18 34 Z" fill="#fffaf0" />
            <path d="M4 84 Q30 54 58 76 Q82 50 116 80 L116 108 Q60 114 4 108 Z" fill="#b9d39a" />
            <path d="M4 96 Q60 84 116 96" stroke="#7faa5f" />
            <path d="M68 72 L68 58 L80 48 L92 58 L92 72 Z" fill="#e9a7a0" /><path d="M77 72 V63 H83 V72" />
            <path d="M28 82 V66" /><path d="M28 50 Q16 54 20 64 Q22 72 28 70 Q36 72 38 64 Q40 54 28 50 Z" fill="#7faa5f" fillOpacity=".7" />
          </svg></div>
          <strong>Describe your setting</strong><small>Tell me where it happens</small>
        </button>
        <label className="mode start-choice">
          <div className="choice-icon picture"><svg viewBox="0 0 120 120" aria-hidden="true" fill="none" stroke="#2b2724" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
            <rect x="14" y="26" width="92" height="72" rx="8" fill="#fffaf0" /><circle cx="42" cy="50" r="9" fill="#f2d27a" />
            <path d="M14 86 L44 62 L62 78 L80 60 L106 84" fill="#b9d39a" /><path d="M46 26 L52 16 H68 L74 26" />
          </svg></div>
          <strong>Start from a picture</strong><small>A photo or a drawing</small>
          <input type="file" accept="image/*" capture="environment" hidden onChange={e => { pickPicture(e.target.files?.[0]); e.target.value = ''; }} />
        </label>
      </div>
      {error && <p className="error">{error}</p>}
      <Counter />
    </main>
  );

  return (
    <main className={'reader create ' + styleClass(bookStyle)} style={styleVars(bookStyle)}>
      <nav className="corner">{replaying && <span className="beat">offline replay ·</span>}<span className="beat">page {page.beat} of {LAST}</span></nav>
      <HomeButton onClick={() => { if (conv.status === 'connected') conv.endSession(); onExit(); }} />
      <div className="stage turn create-stage" key={page.beat}>
        {page.layers.map(l => <Actor key={l.key} layer={l} act={page.acts[l.slot]} onTap={() => {
          setBurst(b => ({ kind: l.slot === 'hero' ? 'hearts' : 'sparkles', n: (b?.n ?? 0) + 1 }));
          if (conv.status === 'connected') conv.sendContextualUpdate(`The child tapped the ${l.slot === 'hero' ? 'hero' : l.prompt.split(/[,.]/)[0]} on the page.`);
        }} />)}
        {page.effects.map(e => <EffectLayer key={e} kind={e} />)}
        {burst && <Burst key={burst.n} kind={burst.kind} />}
      </div>
      <p className="caption narrator" aria-live="polite">
        {page.text ? words(page.text).map((w, i) => <span key={i} className={i === word ? 'now' : i < word ? 'said' : 'todo'}>{w} </span>) : <span className="pencil-wait"><Thinking /><span className="todo">the storyteller is thinking…</span></span>}
      </p>
      {cards && !ended && !conv.isSpeaking && !playing && (
        <div className="cards five" role="group" aria-label="What happens next?">
          {cards.map((c, i) => (
            <button key={c.label} className="card" style={{ rotate: `${[-2, 1.5, -1, 2][i]}deg` }} aria-label={c.label} title={c.label} onClick={() => (replayRef.current ? (setCards(null), pickRef.current?.(c.label)) : newPage('The child picked: ' + c.label))}>
              {c.svg ? <Drawing id={'card' + i + c.label} source={c.svg} duration={1100} delay={i * 200} /> : <Thinking />}
              <small>{c.label}</small>
            </button>
          ))}
          <button className="card idea-card" aria-label="Your idea" onClick={() => setOwnIdea(true)}><span>✎</span><small>your idea</small></button>
        </div>
      )}
      {ownIdea && !ended && !replaying && (
        <form className="own-idea" onSubmit={e => { e.preventDefault(); if (idea.trim()) newPage(idea.trim()); }}>
          <input className="idea" value={idea} onChange={e => setIdea(e.target.value)} placeholder="What happens next?" aria-label="Your idea" autoFocus />
          <button className="big" type="submit">Go</button>
        </form>
      )}
      {ended && <button className="big" onClick={() => {
        if (conv.status === 'connected') conv.endSession();
        // only the team's demo seed is rehearsed: family ideas are never stored
        if (!replayRef.current && !photo && rec.current.seed === DEMO.seed) fetch('/api/rehearsal', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(rec.current) }).catch(() => {});
        setBook(true);
      }}>The end — see our book</button>}
      {error && <p className="error">{error}</p>}
      {conv.status === 'connected' && modeRef.current === 'voice' && !ended && (
        <div className="record-dock talk-dock">
          <p className="record-label">{held ? 'Got it!' : conv.isSpeaking ? 'Listen…' : 'Talk, then tap the mic'}</p>
          <button className={'record' + (!held && !conv.isSpeaking ? ' live' : '')} disabled={held} aria-label="Done talking" onClick={doneTalking}>
            <svg viewBox="0 0 64 64" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round"><rect x="23" y="8" width="18" height="32" rx="9" fill="currentColor" fillOpacity=".25" /><path d="M14 30 Q14 48 32 48 Q50 48 50 30" /><path d="M32 48 V57" /><path d="M23 57 H41" /></svg>
          </button>
        </div>
      )}
      <Counter live={conv.status === 'connected'} />
    </main>
  );
}

function CreateBook({ pages, photo, again }: { pages: Page[]; photo?: string; again: () => void }) {
  return (
    <main className="bookview">
      <h1>Our story</h1>
      <div className="pages">
        {pages.map(p => (
          <figure className="page" key={p.beat}>
            <div className="stage small create-stage">
              {p.layers.filter(l => l.svg).map(l => <Drawing key={l.key} id={l.key} source={l.svg!} instant className={'layer ' + l.slot} />)}
              {p.effects.map(e => <EffectLayer key={e} kind={e} />)}
              {photo && p.beat === 1 && <img className="source-photo" src={photo} alt="the photo this hero came from" />}
            </div>
            <figcaption>{p.text}<br /><small><em>{p.input.replace(/^The child picked: /, '★ ')}</em></small></figcaption>
          </figure>
        ))}
      </div>
      <button className="big" onClick={again}>Back to the cover</button>
    </main>
  );
}

/** Small counter of live image generations and agent minutes (server-side totals + this session). */
function Counter({ live = false }: { live?: boolean }) {
  const [s, setS] = useState<{ liveImages: number; agentSeconds: number } | null>(null);
  const [extra, setExtra] = useState(0);
  useEffect(() => {
    const load = () => fetch('/api/stats').then(r => r.json()).then(setS, () => {});
    load(); const t = setInterval(load, 5000); return () => clearInterval(t);
  }, []);
  useEffect(() => { if (!live) return setExtra(0); const t0 = Date.now(); const t = setInterval(() => setExtra((Date.now() - t0) / 1000), 1000); return () => clearInterval(t); }, [live]);
  if (!s) return null;
  const sec = Math.round(s.agentSeconds + extra);
  return <small className="counter">live images {s.liveImages} · agent {Math.floor(sec / 60)}:{String(sec % 60).padStart(2, '0')}</small>;
}

/** One drawing on the stage: draws itself, plays story actions, reacts when tapped. */
function Actor({ layer, act, onTap }: { layer: Layer; act?: Act; onTap: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const play = (cls: string) => {
    const el = ref.current; if (!el) return;
    el.classList.remove(...[...el.classList].filter(c => c.startsWith('act-')));
    void el.offsetWidth; // restart the CSS animation
    el.classList.add(cls);
  };
  useEffect(() => { if (act) play(actionClass(act.action)); }, [act?.n]);
  const tappable = layer.slot !== 'setting' && !!layer.svg;
  const tap = () => { if (!tappable) return; play(actionClass('tap')); onTap(); };
  return (
    <div ref={ref} className={'layer ' + layer.slot + (tappable ? ' tappable' : '')} role={tappable ? 'button' : undefined} tabIndex={tappable ? 0 : undefined}
      aria-label={tappable ? (layer.slot === 'hero' ? 'the hero' : layer.prompt.split(/[,.]/)[0]) : undefined}
      onClick={tap} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tap(); } }}>
      {layer.svg ? <Drawing id={layer.key} source={layer.svg} duration={layer.duration} instant={!layer.duration} /> : <Thinking />}
    </div>
  );
}

/** Short hearts/sparkles burst after a tap. */
function Burst({ kind }: { kind: Effect }) {
  const [on, setOn] = useState(true);
  useEffect(() => { const t = setTimeout(() => setOn(false), 2200); return () => clearTimeout(t); }, []);
  return on ? <EffectLayer kind={kind} /> : null;
}

const styleClass = (s: BookStyle) => 'styled style-' + s.name;
const styleVars = (s: BookStyle) => ({ '--ink-w': String(s.width) } as React.CSSProperties);
