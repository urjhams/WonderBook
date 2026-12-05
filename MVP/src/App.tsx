import { useEffect, useRef, useState } from 'react';
import storyData from './story.json';
import { Drawing } from './Drawing';
import { estimateMs, narrate, tts, words, type Line } from './narrate';
import { Lab } from './Lab';
import { Create } from './create/Create';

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
  if (create) return <Create onExit={() => setCreate(false)} />;
  return <Book onCreate={() => setCreate(true)} />;
}

function Book({ onCreate }: { onCreate: () => void }) {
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

  const start = () => { tts?.cancel(); setRun(r => r + 1); };

  if (phase === 'cover') return (
    <main className="cover">
      <h1>{story.title}</h1>
      <div className="cover-art"><Drawing id="dimi-looking" duration={2600} /><Drawing id="moon" duration={2000} delay={1800} /></div>
      <div className="cover-actions">
        <button className="big" onClick={start}>Read: Dimi and the Missing Moon</button>
        <button className="big" onClick={onCreate}>Create a story</button>
      </div>
      <Toggle voice={voice} setVoice={setVoice} />
    </main>
  );

  if (phase === 'book') return <BookView choices={choices} again={start} />;

  const s = story.scenes[scene];
  return (
    <main className="reader">
      <nav className="corner"><Toggle voice={voice} setVoice={setVoice} /> <button onClick={start}>Restart</button></nav>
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
            </button>
          ))}
        </div>
      )}
    </main>
  );
}

function Toggle({ voice, setVoice }: { voice: boolean; setVoice: (v: boolean) => void }) {
  if (!tts) return null;
  return <label className="toggle"><input type="checkbox" checked={voice} onChange={e => { setVoice(e.target.checked); if (!e.target.checked) tts?.cancel(); }} /> read aloud</label>;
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
