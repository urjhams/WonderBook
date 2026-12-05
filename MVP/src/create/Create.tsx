import { useEffect, useRef, useState } from 'react';
import { ConversationProvider, useConversation } from '@elevenlabs/react';
import { Drawing } from '../Drawing';
import { Thinking } from './Thinking';
import { fetchArt } from './art';
import { DEMO } from './demo';
import { estimateMs, words } from '../narrate';

type Slot = 'hero' | 'setting' | 'left' | 'right' | 'sky' | 'ground';
const SLOTS: Slot[] = ['hero', 'setting', 'left', 'right', 'sky', 'ground'];
const ARC = ['the beginning', 'the problem', 'trying', 'trying again', 'the solution', 'the ending'];
const LAST = 6;
type Layer = { key: string; slot: Slot; prompt: string; svg: string | null; duration: number };
type Page = { beat: number; input: string; text: string; layers: Layer[] };
type Card = { label: string; prompt: string; svg: string | null };
type Mode = 'text' | 'voice';

export function Create({ onExit }: { onExit: () => void }) {
  return <ConversationProvider><Studio onExit={onExit} /></ConversationProvider>;
}

function Studio({ onExit }: { onExit: () => void }) {
  const [pages, setPages] = useState<Page[]>([]);
  const [cards, setCards] = useState<Card[] | null>(null);
  const [ended, setEnded] = useState(false);
  const [book, setBook] = useState(false);
  const [idea, setIdea] = useState('');
  const [ownIdea, setOwnIdea] = useState(false);
  const [error, setError] = useState('');
  const [word, setWord] = useState(-1);
  const pagesRef = useRef(pages); pagesRef.current = pages;
  const fixed = useRef<{ hero?: Layer; setting?: Layer }>({});
  const startedAt = useRef(0);

  // the newest page gets every update
  const patchPage = (f: (p: Page) => Page) => setPages(ps => ps.length ? [...ps.slice(0, -1), f(ps[ps.length - 1])] : ps);
  const putLayer = (l: Layer) => patchPage(p => ({ ...p, layers: [...p.layers.filter(x => x.slot !== l.slot), l] }));
  const setSvg = (key: string, svg: string) => {
    setPages(ps => ps.map(p => ({ ...p, layers: p.layers.map(l => (l.key === key ? { ...l, svg } : l)) })));
    for (const k of ['hero', 'setting'] as const) if (fixed.current[k]?.key === key) fixed.current[k] = { ...fixed.current[k]!, svg };
  };
  const beat = () => pagesRef.current.length;

  const conv = useConversation({
    clientTools: {
      draw: ({ id, image_prompt, slot }: Record<string, unknown>) => {
        const s = (SLOTS.includes(slot as Slot) ? slot : 'right') as Slot;
        if ((s === 'hero' || s === 'setting') && fixed.current[s]) return `${s} already drawn; reuse it`;
        const layer: Layer = { key: `${beat()}-${String(id || s)}-${s}`, slot: s, prompt: String(image_prompt || id), svg: null, duration: 4200 };
        if (s === 'hero' || s === 'setting') fixed.current[s] = layer;
        putLayer(layer);
        fetchArt({ id: String(id || ''), image_prompt: layer.prompt, slot: s }).then(svg => setSvg(layer.key, svg), e => setError(String(e)));
        return 'drawn';
      },
      show_choices: ({ options }: Record<string, unknown>) => {
        if (beat() >= LAST) { setEnded(true); return 'story is over'; }
        const opts = (Array.isArray(options) ? options : []).slice(0, 4) as { label: string; image_prompt: string }[];
        const cs = opts.map(o => ({ label: String(o.label), prompt: String(o.image_prompt || o.label), svg: null }));
        setCards(cs);
        cs.forEach((c, i) => fetchArt({ image_prompt: c.prompt, slot: 'right' }).then(svg => setCards(cur => cur && cur.map((x, j) => (j === i && x.label === c.label ? { ...x, svg } : x))), () => {}));
        return 'shown';
      },
      // the arc is the app's job: an early end_story is ignored, the story always ends on beat 6
      end_story: () => { if (beat() < LAST) return 'Not yet: the story ends on beat ' + LAST + '. Wait for the next choice.'; setEnded(true); setCards(null); return 'ended'; },
    },
    onMessage: ({ message, role }) => {
      const text = message.trim();
      if (role === 'user') {
        // voice: the parent's spoken seed or idea arrives as a transcript
        if (!pagesRef.current.length) newPage(text);
        else if (cards || ownIdea) newPage(text, false);
        else patchPage(p => ({ ...p, input: p.input || text }));
        return;
      }
      if (!text || /^[\s_.\-–—…*]*$/.test(text)) return; // "silent" filler after tool results
      patchPage(p => {
        if (p.text.includes(text.slice(0, 60))) return p; // agent repeating itself
        return { ...p, text: (p.text + ' ' + text).trim() };
      });
    },
    onConnect: () => { startedAt.current = Date.now(); },
    onDisconnect: () => {
      if (startedAt.current) navigator.sendBeacon?.('/api/stats', JSON.stringify({ agentSeconds: (Date.now() - startedAt.current) / 1000 }));
      startedAt.current = 0;
    },
    onError: (m: string) => setError(m),
  });

  function newPage(input: string, send = true) {
    const b = pagesRef.current.length + 1;
    const carry = [fixed.current.setting, fixed.current.hero].filter(Boolean).map(l => ({ ...l!, duration: 0 }));
    setPages(ps => [...ps, { beat: b, input, text: '', layers: carry }]);
    setCards(null); setOwnIdea(false); setIdea('');
    conv.sendContextualUpdate(`Beat ${b} of ${LAST}: ${ARC[b - 1]}.`);
    if (send) conv.sendUserMessage(input);
  }

  async function start(mode: Mode, seed: string) {
    setError('');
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
    } catch (e) { setError(String(e)); }
  }
  useEffect(() => () => { if (conv.status === 'connected') conv.endSession(); }, []); // leave = hang up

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

  if (book) return <CreateBook pages={pages} again={onExit} />;

  if (!pages.length) return (
    <main className="cover create-seed">
      <h1>Create a story</h1>
      <p>What should our story be about?</p>
      <form onSubmit={e => { e.preventDefault(); if (idea.trim()) start('text', idea.trim()); }}>
        <input className="idea" value={idea} onChange={e => setIdea(e.target.value)} placeholder={DEMO.seed} aria-label="Story idea" autoFocus />
        <button className="big" type="submit" disabled={conv.status !== 'disconnected' || !idea.trim()}>Start</button>
      </form>
      <p className="or">
        <button onClick={() => setIdea(DEMO.seed)}>use the demo idea</button> ·{' '}
        <button onClick={() => start('voice', idea.trim())} disabled={conv.status !== 'disconnected'}>🎙 say it out loud</button> ·{' '}
        <button onClick={onExit}>back</button>
      </p>
      {conv.status === 'connected' && <p>Listening… tell the storyteller your idea.</p>}
      {error && <p className="error">{error}</p>}
      <Counter />
    </main>
  );

  return (
    <main className="reader create">
      <nav className="corner"><span className="beat">page {page.beat} of {LAST}</span> <button onClick={() => { conv.endSession(); onExit(); }}>Leave</button></nav>
      <div className="stage turn" key={page.beat}>
        {page.layers.map(l => l.svg
          ? <Drawing key={l.key} id={l.key} source={l.svg} duration={l.duration && Math.max(l.duration, estimateMs(page.text || 'a b c d e f g h'))} instant={!l.duration} className={'layer ' + l.slot} />
          : <div key={l.key} className={'layer ' + l.slot}><Thinking /></div>)}
      </div>
      <p className="caption narrator" aria-live="polite">
        {page.text ? words(page.text).map((w, i) => <span key={i} className={i === word ? 'now' : i < word ? 'said' : 'todo'}>{w} </span>) : <span className="todo">…</span>}
      </p>
      {cards && !ended && (
        <div className="cards five" role="group" aria-label="What happens next?">
          {cards.map((c, i) => (
            <button key={c.label} className="card" style={{ rotate: `${[-2, 1.5, -1, 2][i]}deg` }} aria-label={c.label} title={c.label} onClick={() => newPage('The child picked: ' + c.label)}>
              {c.svg ? <Drawing id={'card' + i + c.label} source={c.svg} duration={1100} delay={i * 200} /> : <Thinking />}
              <small>{c.label}</small>
            </button>
          ))}
          <button className="card idea-card" aria-label="Your idea" onClick={() => setOwnIdea(true)}><span>✎</span><small>your idea</small></button>
        </div>
      )}
      {ownIdea && !ended && (
        <form className="own-idea" onSubmit={e => { e.preventDefault(); if (idea.trim()) newPage(idea.trim()); }}>
          <input className="idea" value={idea} onChange={e => setIdea(e.target.value)} placeholder="What happens next?" aria-label="Your idea" autoFocus />
          <button className="big" type="submit">Go</button>
        </form>
      )}
      {ended && <button className="big" onClick={() => { if (conv.status === 'connected') conv.endSession(); setBook(true); }}>The end — see our book</button>}
      {error && <p className="error">{error}</p>}
      <Counter live={conv.status === 'connected'} />
    </main>
  );
}

function CreateBook({ pages, again }: { pages: Page[]; again: () => void }) {
  return (
    <main className="bookview">
      <h1>Our story</h1>
      <div className="pages">
        {pages.map(p => (
          <figure className="page" key={p.beat}>
            <div className="stage small">
              {p.layers.filter(l => l.svg).map(l => <Drawing key={l.key} id={l.key} source={l.svg!} instant className={'layer ' + l.slot} />)}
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
