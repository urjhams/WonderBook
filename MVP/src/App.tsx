import { useEffect, useRef, useState } from 'react';
import storyData from './story.json';
import timmyData from './story-timmy.json';
import { Drawing } from './Drawing';
import { estimateMs, narrate, tts, words, type Line } from './narrate';
import { Lab } from './Lab';
import { Create } from './create/Create';
import { Logo } from './Logo';
import { HomeButton, RestartButton, WorldButton } from './Corner';
import { Music } from './Music';

type Option = { id: string; label: string; reaction: string; recap: string; hero?: string; lines?: Line[]; outcome?: string };
type Scene = { id: string; gray?: boolean; background: string; dimi: string; scenery?: string; extra?: string; outcomeArt?: string; outcomeBg?: string; narration: string; lines?: Line[]; question: string; options: Option[]; outcome: string };
type Story = { title: string; hero?: string; scenes: Scene[]; ending: { background: string; dimi: string; scenery: string; extra?: string; pre?: Line[]; intro?: Line[]; line: string; theEnd: string } };
const dimiStory = storyData as Story;
const timmyStory = timmyData as Story;

/** One piece of art: Dimi's are pencil drawings (SVG, drawn stroke by stroke); Timmy's (ids starting with t/) are finished pictures that pop in. */
function Art({ id, duration, delay = 0, className, instant }: { id: string; duration?: number; delay?: number; className?: string; instant?: boolean }) {
  if (!id.startsWith('t/')) return <Drawing id={id} duration={duration} delay={delay} className={className} instant={instant} />;
  return <div className={'pic ' + (className ?? '')} data-id={id.slice(2).replace(/\..*/, '')}><img src={import.meta.env.BASE_URL + 'timmy/' + id.slice(2)} alt="" style={instant ? { animation: 'none' } : { animationDelay: delay + 'ms' }} /></div>;
}

const FROM = Number(new URLSearchParams(location.search).get('from')) || 0;
type Slot = 'bg' | 'dimi' | 'prop' | 'sky' | 'extra';
type Layer = { key: string; id: string; slot: Slot; duration: number; delay?: number };
type Phase = 'cover' | 'story' | 'choose' | 'book';
type Caption = Line & { word: number };

export default function App() {
  const [create, setCreate] = useState(new URLSearchParams(location.search).has('create'));
  if (new URLSearchParams(location.search).has('lab')) return <Lab />;
  const [world, setWorld] = useState<'dimi' | 'timmy'>(location.hash.startsWith('#timmy') ? 'timmy' : 'dimi');
  if (world === 'timmy') return <TimmyWorld onBack={() => setWorld('dimi')} />;
  if (create) return <><Create onExit={() => setCreate(false)} /><Music /></>;
  return <><Book onCreate={() => setCreate(true)} /><Music /><WorldButton to="timmy" onClick={() => { tts?.cancel(); setWorld('timmy'); }} /></>;
}

// Timmy the bear's world: the second story style, running as its own app next to this one (port 4173)
const TIMMY_URL = (import.meta.env.VITE_TIMMY_URL as string | undefined) || `${location.protocol}//${location.hostname}:4173/`;
// Timmy's own colours: scarf red, sun yellow, boot blue, grass green
const TIMMY_COLORS = ['#e02b3c', '#ffc61a', '#1a63ee', '#7fcf3f'];
let timmyIntroPlayed = false;
function TimmyWorld({ onBack }: { onBack: () => void }) {
  const [mode, setMode] = useState<'adventure' | 'free' | 'create' | null>(location.hash === '#timmy-story' ? 'adventure' : null);
  const [voice, setVoice] = useState(true);
  const [intro] = useState(!timmyIntroPlayed); timmyIntroPlayed = true;
  // the whole app wears Timmy's theme while we are in his world
  useEffect(() => { document.documentElement.dataset.world = 'timmy'; return () => { delete document.documentElement.dataset.world; }; }, []);
  // Create works exactly like in Dimi's world (draw / describe), then the story plays in Timmy's free world
  if (mode === 'create') return <><Create onExit={() => setMode(null)} onSetting={() => setMode('free')} /><Music /></>;
  if (mode === 'adventure') return <><Book story={timmyStory} onHome={() => setMode(null)} /><Music /></>;
  if (mode) return (
    <main className="timmy-world">
      <iframe key={mode} src={TIMMY_URL + '#go-' + mode} title="Timmy's World" allow="microphone; autoplay" />
      <HomeButton onClick={() => setMode(null)} />
    </main>
  );
  return (
    <>
      <main className="cover home timmy-home">
        <div className="brand">
          <img className={'timmy-hero' + (intro ? ' pop' : '')} src={import.meta.env.BASE_URL + 'timmy/bear-waving.png'} alt="Timmy the bear waving" />
          <Logo animate={intro} delay={500} colors={TIMMY_COLORS} />
        </div>
        <div className="modes">
          <button className="mode" onClick={() => setMode('adventure')}>
            <div className="mode-art"><img src={import.meta.env.BASE_URL + 'timmy/bear-walking.png'} alt="" /><img src={import.meta.env.BASE_URL + 'timmy/school.png'} alt="" /></div>
            <strong>Read a story</strong><small>Timmy and the Lost Rainbow</small>
          </button>
          <button className="mode" onClick={() => setMode('create')}>
            <div className="mode-art"><img src={import.meta.env.BASE_URL + 'timmy/bear-thinking.png'} alt="" /><img src={import.meta.env.BASE_URL + 'timmy/book.png'} alt="" /></div>
            <strong>Create a story</strong><small>Make up your own</small>
          </button>
        </div>
        <div className="modes-foot"><Volume on={voice} set={setVoice} /></div>
      </main>
      <Music />
      <WorldButton to="dimi" onClick={onBack} />
    </>
  );
}

function Book({ onCreate, story = dimiStory, onHome }: { onCreate?: () => void; story?: Story; onHome?: () => void }) {
  const who = (story.hero ?? 'dimi') as Line['speaker'];
  const [phase, setPhase] = useState<Phase>('cover');
  const [run, setRun] = useState(0);
  const [voice, setVoice] = useState(!!tts && !new URLSearchParams(location.search).has('mute'));
  const voiceRef = useRef(voice); voiceRef.current = voice;
  const [layers, setLayers] = useState<Layer[]>([]);
  const [caption, setCaption] = useState<Caption | null>(null);
  const [recap, setRecap] = useState<string[]>([]);
  const [scene, setScene] = useState(0);
  const [choices, setChoices] = useState<Option[]>([]);
  const pick = useRef<(o: Option) => void>(() => {});

  useEffect(() => {
    if (!run) return;
    const ctl = new AbortController(), { signal } = ctl;
    const say = async (line: Line) => {
      setCaption({ ...line, word: -1 });
      await narrate(line, w => setCaption(c => c && { ...c, word: w }), signal, voiceRef.current);
      if (signal.aborted) throw signal.reason;
    };
    const put = (l: Layer) => setLayers(ls => [...ls.filter(x => x.slot !== l.slot), { ...l, key: run + ':' + l.key }]);
    const set = (ls: Layer[]) => setLayers(ls.map(l => ({ ...l, key: run + ':' + l.key })));
    (async () => {
      const chosen: Option[] = [];
      setChoices([]); setRecap([]);
      for (const [i, s] of story.scenes.entries()) {
        if (i < FROM) { chosen.push(s.options[0]); setChoices([...chosen]); continue; } // ?from=N: jump straight to scene N (demo shortcut)
        setScene(i); setPhase('story');
        const D = estimateMs(s.narration);
        set([
          { key: s.id + s.background, id: s.background, slot: 'bg', duration: D * 0.65 },
          { key: s.id + s.dimi, id: s.dimi, slot: 'dimi', duration: D * 0.5, delay: D * 0.45 },
          ...(s.scenery ? [{ key: s.id + s.scenery, id: s.scenery, slot: 'sky' as Slot, duration: D * 0.45, delay: D * 0.5 }] : []),
          ...(s.extra ? [{ key: s.id + s.extra, id: s.extra, slot: 'extra' as Slot, duration: D * 0.45, delay: D * 0.6 }] : []),
        ]);
        await say({ text: s.narration, speaker: 'narrator' });
        for (const l of s.lines ?? []) await say(l);
        await say({ text: s.question, speaker: who });
        setPhase('choose');
        const o = await new Promise<Option>((res, rej) => { pick.current = res; signal.addEventListener('abort', () => rej(signal.reason)); });
        chosen.push(o); setChoices([...chosen]); setPhase('story');
        put({ key: s.id + o.id, id: o.id, slot: 'prop', duration: estimateMs(o.reaction) * 0.9 });
        if (o.hero) put({ key: s.id + o.id + o.hero, id: o.hero, slot: 'dimi', duration: 600 });
        await say({ text: o.reaction, speaker: who });
        for (const l of o.lines ?? []) await say(l);
        if (s.outcomeBg) put({ key: s.id + s.outcomeBg, id: s.outcomeBg, slot: 'bg', duration: 800 });
        if (s.outcomeArt) put({ key: s.id + s.outcomeArt, id: s.outcomeArt, slot: 'sky', duration: estimateMs(s.outcome) * 0.9 });
        if (o.outcome ?? s.outcome) await say({ text: o.outcome ?? s.outcome, speaker: 'narrator' });
      }
      // Ending: recap built from one pre-written clip per choice, then the fixed last line.
      const e = story.ending;
      for (const l of e.pre ?? []) await say(l);
      setScene(story.scenes.length);
      const E = estimateMs(chosen[0].recap);
      set([
        { key: 'end-bg', id: e.background, slot: 'bg', duration: E * 0.65 },
        { key: 'end-sky', id: e.scenery, slot: 'sky', duration: E * 0.45, delay: E * 0.3 },
        { key: 'end-dimi', id: e.dimi, slot: 'dimi', duration: E * 0.5, delay: E * 0.45 },
        ...(e.extra ? [{ key: 'end-extra', id: e.extra, slot: 'extra' as Slot, duration: 800, delay: 600 }] : []),
      ]);
      for (const l of e.intro ?? []) await say(l);
      for (const o of chosen) {
        put({ key: 'end-' + o.id, id: o.id, slot: 'prop', duration: estimateMs(o.recap) * 0.9 });
        await say({ text: o.recap, speaker: 'narrator' });
        setCaption(null); setRecap(r => [...r, o.recap]);
      }
      setRecap([]);
      await say({ text: e.line, speaker: 'narrator' });
      await say({ text: e.theEnd, speaker: 'narrator' });
      setCaption(null); setPhase('book');
    })().catch(() => {});
    return () => ctl.abort();
  }, [run]);
  // a story opened from another screen (Timmy's home) starts straight away
  useEffect(() => { if (onHome || location.hash === '#dimi-story') setRun(r => r + 1); return () => { tts?.cancel(); }; }, []);

  const start = () => { tts?.cancel(); setRun(r => r + 1); };
  const home = () => { tts?.cancel(); setRun(0); setCaption(null); setLayers([]); setPhase('cover'); onHome?.(); };

  if (phase === 'cover' && onHome) return null;
  if (phase === 'cover') return <Cover onRead={start} onCreate={onCreate ?? (() => {})} toggle={<Toggle voice={voice} setVoice={setVoice} />} />;

  if (phase === 'book') return <BookView story={story} choices={choices} again={start} home={home} />;

  const s = story.scenes[scene];
  return (
    <main className="reader">
      <HomeButton onClick={home} />
      <Toggle voice={voice} setVoice={setVoice} /><RestartButton onClick={start} />
      <div className={'stage' + (story.hero ? ' ' + story.hero : '') + (s ? ' sc-' + s.id + (s.gray ? ' gray' : '') : ' sc-end')}>
        {layers.map(l => <Art key={l.key} id={l.id} duration={l.duration} delay={l.delay} className={'layer ' + l.slot} />)}
      </div>
      <p className={'caption ' + (caption ? (caption.speaker === 'narrator' ? 'narrator' : 'dimi ' + caption.speaker) : '')} aria-live="polite">
        {recap.map((r, i) => <span key={i} className="said">{r} </span>)}
        {caption && words(caption.text).map((w, i) => <span key={i} className={i === caption.word ? 'now' : i < caption.word ? 'said' : 'todo'}>{w} </span>)}
      </p>
      {phase === 'choose' && s && (
        <div className="cards" role="group" aria-label={s.question}>
          {s.options.map((o, i) => (
            <button key={o.id} className="card" style={{ rotate: `${[-2, 1.5, -1, 2][i]}deg` }} aria-label={o.label} title={o.label} onClick={() => pick.current(o)}>
              <Art id={o.id} duration={1100} delay={i * 220} />
              <small>{o.label}</small>
            </button>
          ))}
        </div>
      )}
    </main>
  );
}

/** Big sound button, top right (iPad thumb reach): clearly ON (yellow, sound waves) or OFF (grey, crossed). */
function Toggle({ voice, setVoice }: { voice: boolean; setVoice: (v: boolean) => void }) {
  return <Volume on={voice} set={v => { setVoice(v); if (!v) tts?.cancel(); }} />;
}
export function Volume({ on, set }: { on: boolean; set: (v: boolean) => void }) {
  return (
    <button className={'corner-btn volume' + (on ? ' on' : '')} aria-pressed={on} aria-label={on ? 'Sound on, tap to turn off' : 'Sound off, tap to turn on'} onClick={e => { e.stopPropagation(); set(!on); }}>
      <svg viewBox="0 0 64 64" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round">
        <path d="M10 25 Q9 32 10 39 L21 39 L35 51 Q37 32 35 13 L21 25 Z" fill="currentColor" fillOpacity=".18" />
        {on ? <><path d="M43 23 Q49 32 43 41" /><path d="M49 16 Q60 32 49 48" /></> : <><path d="M43 24 L57 40" /><path d="M57 24 L43 40" /></>}
      </svg>
      <span>{on ? 'Sound on' : 'Sound off'}</span>
    </button>
  );
}

function BookView({ story, choices, again, home }: { story: Story; choices: Option[]; again: () => void; home: () => void }) {
  return (
    <main className="bookview">
      <HomeButton onClick={home} />
      <h1>{story.title}</h1>
      <div className="pages">
        {story.scenes.map((s, i) => (
          <figure className="page" key={s.id}>
            <div className={'stage small' + (story.hero ? ' ' + story.hero + ' sc-' + s.id : '')}>
              <Art id={s.outcomeBg ?? s.background} instant className="layer bg" />
              {(s.outcomeArt ?? s.scenery) && <Art id={(s.outcomeArt ?? s.scenery)!} instant className="layer sky" />}
              {s.extra && <Art id={s.extra} instant className="layer extra" />}
              <Art id={choices[i]?.hero ?? s.dimi} instant className="layer dimi" />
              {choices[i] && <Art id={choices[i].id} instant className="layer prop" />}
            </div>
            <figcaption><em>{s.question}</em><br /><strong>{choices[i]?.label}</strong> — {choices[i]?.recap}</figcaption>
          </figure>
        ))}
      </div>
      <p className="caption narrator">{story.ending.line} {story.ending.theEnd}</p>
      <button className="big" onClick={again}>Read again</button>
    </main>
  );
}

// the WUNDERBUCH opening plays once per visit; coming back to the cover goes straight to the modes
const STAR_COLORS = ['#f2d27a', '#9fb8d8', '#f2d27a', '#e9a7a0', '#f2d27a', '#b9d39a'];
let introPlayed = new URLSearchParams(location.search).has('nointro');
function Cover({ onRead, onCreate, toggle }: { onRead: () => void; onCreate: () => void; toggle: React.ReactNode }) {
  const [intro, setIntro] = useState(!introPlayed);
  const done = () => { introPlayed = true; setTimeout(() => setIntro(false), 700); };
  const skip = () => { if (intro) { introPlayed = true; setIntro(false); } };
  return (
    <main className={'cover home' + (intro ? ' intro' : '')} onClick={skip} onKeyDown={skip}>
      <div className="brand">
        <div className="brand-art">
          <Drawing id="wunderbuch-book" className="brand-book" duration={intro ? 1500 : 0} instant={!intro} />
          <div className="star-rise" aria-hidden="true">{STAR_COLORS.map((c, i) => <svg key={i} viewBox="0 0 20 20" style={{ ['--i' as string]: i, color: c }}><path d="M10 1 L12.4 7.2 L19 7.6 L13.9 11.8 L15.6 18.4 L10 14.7 L4.4 18.4 L6.1 11.8 L1 7.6 L7.6 7.2 Z" fill="currentColor" stroke="#2b2724" strokeWidth="1.3" strokeLinejoin="round" /></svg>)}</div>
        </div>
        <Logo animate={intro} delay={1100} onDone={done} />
      </div>
      <div className="modes" aria-hidden={intro}>
        <button className="mode" onClick={onRead} tabIndex={intro ? -1 : 0}>
          {!intro && <div className="mode-art"><Drawing id="dimi-looking" duration={1600} /><Drawing id="moon" duration={1200} delay={900} /></div>}
          <strong>Read a story</strong><small>Dimi and the Missing Moon</small>
        </button>
        <button className="mode" onClick={onCreate} tabIndex={intro ? -1 : 0}>
          {!intro && <div className="mode-art"><Drawing id="dimi-asking" duration={1600} delay={300} /><Drawing id="wand" duration={1200} delay={1200} /></div>}
          <strong>Create a story</strong><small>Make up your own</small>
        </button>
      </div>
      <div className="modes-foot">{toggle}</div>
    </main>
  );
}
