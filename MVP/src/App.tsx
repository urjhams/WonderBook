import { useEffect, useRef, useState } from 'react';
import storyData from './story.json';
import { Drawing } from './Drawing';
import { estimateMs, hush, narrate, tts, words, type Line } from './narrate';
import { Lab } from './Lab';
import { Create } from './create/Create';
import { Logo } from './Logo';
import { RestartButton } from './Corner';
import { Music } from './Music';
import { SayChoice } from './SayChoice';

type Option = { id: string; label: string; reaction: string; recap: string };
type Scene = { id: string; background: string; dimi: string; scenery?: string; outcomeArt?: string; narration: string; question: string; options: Option[]; outcome: string };
const story = storyData as { title: string; scenes: Scene[]; ending: { background: string; dimi: string; scenery: string; line: string; theEnd: string } };

type Slot = 'bg' | 'dimi' | 'prop' | 'sky';
type Layer = { key: string; id: string; slot: Slot; duration: number; delay?: number };
type Phase = 'cover' | 'story' | 'choose' | 'book';
type Caption = Line & { word: number };

export default function App() {
  const [create, setCreate] = useState(new URLSearchParams(location.search).has('create'));
  if (new URLSearchParams(location.search).has('lab')) return <Lab />;
  if (create) return <><Create onExit={() => setCreate(false)} /><Music /></>;
  return <><Book onCreate={() => setCreate(true)} /><Music /></>;
}

function Book({ onCreate }: { onCreate: () => void }) {
  const [phase, setPhase] = useState<Phase>('cover');
  const [run, setRun] = useState(0);
  const [voice, setVoice] = useState(!new URLSearchParams(location.search).has('mute'));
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
        setScene(i); setPhase('story');
        const D = estimateMs(s.narration);
        set([
          { key: s.id + s.background, id: s.background, slot: 'bg', duration: D * 0.65 },
          { key: s.id + s.dimi, id: s.dimi, slot: 'dimi', duration: D * 0.5, delay: D * 0.45 },
          ...(s.scenery ? [{ key: s.id + s.scenery, id: s.scenery, slot: 'sky' as Slot, duration: D * 0.45, delay: D * 0.5 }] : []),
        ]);
        await say({ text: s.narration, speaker: 'narrator' });
        await say({ text: s.question, speaker: 'dimi' });
        setPhase('choose');
        const o = await new Promise<Option>((res, rej) => { pick.current = res; signal.addEventListener('abort', () => rej(signal.reason)); });
        chosen.push(o); setChoices([...chosen]); setPhase('story');
        put({ key: s.id + o.id, id: o.id, slot: 'prop', duration: estimateMs(o.reaction) * 0.9 });
        await say({ text: o.reaction, speaker: 'dimi' });
        if (s.outcomeArt) put({ key: s.id + s.outcomeArt, id: s.outcomeArt, slot: 'sky', duration: estimateMs(s.outcome) * 0.9 });
        await say({ text: s.outcome, speaker: 'narrator' });
      }
      // Ending: recap built from one pre-written clip per choice, then the fixed last line.
      const e = story.ending;
      setScene(story.scenes.length);
      const E = estimateMs(chosen[0].recap);
      set([
        { key: 'end-bg', id: e.background, slot: 'bg', duration: E * 0.65 },
        { key: 'end-sky', id: e.scenery, slot: 'sky', duration: E * 0.45, delay: E * 0.3 },
        { key: 'end-dimi', id: e.dimi, slot: 'dimi', duration: E * 0.5, delay: E * 0.45 },
      ]);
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

  const start = () => { tts?.cancel(); hush(); setRun(r => r + 1); };

  if (phase === 'cover') return <Cover onRead={start} onCreate={onCreate} toggle={<Toggle voice={voice} setVoice={setVoice} />} />;

  if (phase === 'book') return <BookView choices={choices} again={start} />;

  const s = story.scenes[scene];
  return (
    <main className="reader">
      <Toggle voice={voice} setVoice={setVoice} /><RestartButton onClick={start} />
      <div className="stage">
        {layers.map(l => <Drawing key={l.key} id={l.id} duration={l.duration} delay={l.delay} className={'layer ' + l.slot} />)}
      </div>
      <p className={'caption ' + (caption?.speaker ?? '')} aria-live="polite">
        {recap.map((r, i) => <span key={i} className="said">{r} </span>)}
        {caption && words(caption.text).map((w, i) => <span key={i} className={i === caption.word ? 'now' : i < caption.word ? 'said' : 'todo'}>{w} </span>)}
      </p>
      {phase === 'choose' && s && (
        <div className="cards" role="group" aria-label={s.question}>
          {s.options.map((o, i) => (
            <button key={o.id} className="card" style={{ rotate: `${[-2, 1.5, -1, 2][i]}deg` }} aria-label={o.label} title={o.label} onClick={() => pick.current(o)}>
              <Drawing id={o.id} duration={1100} delay={i * 220} />
              <small>{o.label}</small>
            </button>
          ))}
        </div>
      )}
      {phase === 'choose' && s && <SayChoice key={s.id} options={s.options} onPick={o => pick.current(o)} />}
    </main>
  );
}

/** Big sound button, top right (iPad thumb reach): clearly ON (yellow, sound waves) or OFF (grey, crossed). */
function Toggle({ voice, setVoice }: { voice: boolean; setVoice: (v: boolean) => void }) {
  return <Volume on={voice} set={v => { setVoice(v); if (!v) { tts?.cancel(); hush(); } }} />;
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

function BookView({ choices, again }: { choices: Option[]; again: () => void }) {
  return (
    <main className="bookview">
      <h1>{story.title}</h1>
      <div className="pages">
        {story.scenes.map((s, i) => (
          <figure className="page" key={s.id}>
            <div className="stage small">
              <Drawing id={s.background} instant className="layer bg" />
              {(s.outcomeArt ?? s.scenery) && <Drawing id={(s.outcomeArt ?? s.scenery)!} instant className="layer sky" />}
              <Drawing id={s.dimi} instant className="layer dimi" />
              {choices[i] && <Drawing id={choices[i].id} instant className="layer prop" />}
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
