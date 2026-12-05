// Voice test for ?director=elevenlabs (Adventure). Run with the server up: node tools/el-voice-test.mjs
// The page's getUserMedia is stubbed: a synthetic child voice (ElevenLabs TTS, generated once into test-output/)
// speaks each line only when Timmy is quiet. Prints tool calls, the agent's raw replies (with voice tags),
// child-stops → reply-audio latency, and saves screenshots to tools/test-output/.
import { spawn } from "node:child_process"; import fs from "node:fs"; import path from "node:path";
const DIR = new URL("./test-output", import.meta.url).pathname; fs.mkdirSync(DIR, { recursive: true });
const env = Object.fromEntries((fs.existsSync(new URL("../.env", import.meta.url)) ? fs.readFileSync(new URL("../.env", import.meta.url), "utf8") : "").split("\n").map(l => l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)$/)).filter(Boolean).map(m => [m[1], m[2]]));
const LINES = ["Timmy meets a friendly dragon called Pip.", "Then it starts to snow!", "Pip flies Timmy over the river!", "Pip makes a magic light so they can see!", "They run all the way to school!", "The end!"];
// child voice clips (Jessica, eleven_flash_v2_5, 16 kHz) + 0.5 s silence; generated once
for (const [i, t] of LINES.entries()) { const f = path.join(DIR, `u${i}.wav`); if (fs.existsSync(f)) continue;
  const r = await fetch("https://api.elevenlabs.io/v1/text-to-speech/cgSgspJ2msm6clMCkdW9?output_format=pcm_16000", { method: "POST",
    headers: { "xi-api-key": env.ELEVENLABS_API_KEY, "Content-Type": "application/json" }, body: JSON.stringify({ text: t, model_id: "eleven_flash_v2_5" }) });
  if (!r.ok) { console.log("TTS failed", r.status, await r.text()); process.exit(1); }
  const pcm = Buffer.concat([Buffer.from(await r.arrayBuffer()), Buffer.alloc(16000)]), h = Buffer.alloc(44);
  h.write("RIFF", 0); h.writeUInt32LE(36 + pcm.length, 4); h.write("WAVEfmt ", 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(16000, 24); h.writeUInt32LE(32000, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write("data", 36); h.writeUInt32LE(pcm.length, 40);
  fs.writeFileSync(f, Buffer.concat([h, pcm])); }
const chrome = spawn("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", ["--headless=new", "--remote-debugging-port=9336",
  "--window-size=1180,820", "--autoplay-policy=no-user-gesture-required", "--user-data-dir=" + DIR + "/prof-el", "about:blank"], { stdio: "ignore" });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let tabs; for (let i = 0; i < 40; i++) { await sleep(500); try { tabs = await (await fetch("http://127.0.0.1:9336/json")).json(); if (tabs.some(t => t.type === "page")) break; } catch (_) {} }
const ws = new WebSocket(tabs.find(t => t.type === "page").webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
let id = 0; const pend = {}; const t0 = Date.now(); const ts = () => ((Date.now() - t0) / 1000).toFixed(1).padStart(6);
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pend[m.id]) { pend[m.id](m.result); delete pend[m.id]; }
  if (m.method === "Runtime.consoleAPICalled") console.log(`[${ts()}]`, m.params.args.map(a => a.value ?? a.description ?? "").join(" ").slice(0, 300));
  if (m.method === "Runtime.exceptionThrown") console.log(`[${ts()}] EXC`, m.params.exceptionDetails.exception?.description?.slice(0, 400)); };
const cdp = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async x => (await cdp("Runtime.evaluate", { expression: x, awaitPromise: true, returnByValue: true }))?.result?.value;
const shot = async n => { const r = await cdp("Page.captureScreenshot", { format: "jpeg", quality: 75 }); fs.writeFileSync(`${DIR}/${n}.jpg`, Buffer.from(r.data, "base64")); };
await cdp("Runtime.enable"); await cdp("Page.enable");
await cdp("Page.navigate", { url: "http://localhost:4173/?director=elevenlabs" }); await sleep(2500);
await ev(`(()=>{ let C,D; navigator.mediaDevices.getUserMedia=async()=>{ C=new AudioContext(); D=C.createMediaStreamDestination(); return D.stream; };
  window.__say=async i=>{ const b=await (await fetch('/tools/test-output/u'+i+'.wav')).arrayBuffer(); const buf=await C.decodeAudioData(b);
    const s=C.createBufferSource(); s.buffer=buf; s.connect(D); s.start(); await new Promise(r=>s.onended=r); window.__sayEnd=performance.now(); window.__lat=null; };
  const o=elPlay; elPlay=function(...a){ if(window.__sayEnd&&window.__lat==null) window.__lat=performance.now()-window.__sayEnd; return o.apply(this,a); }; })()`);
await ev(`document.querySelector('.mode[data-mode=adventure]').click()`);
const idle = async () => { let quiet = 0; for (let k = 0; k < 120; k++) { await sleep(250); const busy = await ev("EL.on&&(elPlaying()||EL.srcs.length>0)"); quiet = busy ? 0 : quiet + 250; if (quiet >= 1500) return true; if (!(await ev("EL.on"))) return false; } return true; };
for (let k = 0; k < 60 && !(await ev('EL.on')); k++) await sleep(250);
await sleep(1500); await idle();
const lat = [];
for (const [i, l] of LINES.entries()) {
  if (!(await ev("EL.on"))) { console.log("session ended"); break; }
  console.log(`[${ts()}] CHILD SAYS: ${l}`); await ev(`__say(${i})`);
  for (let k = 0; k < 40 && (await ev("window.__lat")) == null; k++) await sleep(250);
  const L = await ev("window.__lat"); lat.push(L == null ? null : Math.round(L)); console.log(`[${ts()}]   reply audio ${L == null ? "none" : Math.round(L) + " ms"} after the child stopped`);
  await idle(); await shot(`turn-${i + 1}`);
}
await sleep(4000); await shot("final");
console.log("\nEVENTS LOG:\n" + await ev(`[...document.querySelectorAll('#log .turn')].map(t=>t.innerText.replace(/\\n+/g,' | ')).reverse().join('\\n')`));
console.log("\nworld:", await ev("JSON.stringify(rtWorld())"), "\nend screen:", await ev("!document.querySelector('#end').classList.contains('hide')"));
console.log("latency ms (child stops → reply audio):", JSON.stringify(lat));
console.log("story:", await ev("JSON.stringify(state.story)"));
await ev("EL.on&&elHang()"); ws.close(); chrome.kill(); process.exit(0);
