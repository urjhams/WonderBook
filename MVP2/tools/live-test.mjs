// Drive headless Chrome over CDP: open live adventure, type lines, collect logs + screenshots.
import { spawn } from "node:child_process"; import fs from "node:fs";
const OUT=new URL('./test-output',import.meta.url).pathname; fs.mkdirSync(OUT,{recursive:true});
const chrome=spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless=new','--remote-debugging-port=9333','--window-size=1180,820','--autoplay-policy=no-user-gesture-required','--user-data-dir='+OUT+'/prof','about:blank'],{stdio:'ignore'});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
await sleep(1500);
const tabs=await (await fetch('http://127.0.0.1:9333/json')).json(); const ws=new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl);
await new Promise(r=>ws.onopen=r); let id=0; const pend={};
ws.onmessage=e=>{const m=JSON.parse(e.data); if(m.id&&pend[m.id]){pend[m.id](m.result);delete pend[m.id];} if(m.method==='Runtime.consoleAPICalled') console.log('  [console]',m.params.args.map(a=>a.value??a.description??'').join(' ').slice(0,300)); if(m.method==='Runtime.exceptionThrown') console.log('  [EXC]',m.params.exceptionDetails.exception?.description?.slice(0,300));};
const cdp=(method,params={})=>new Promise(r=>{const i=++id;pend[i]=r;ws.send(JSON.stringify({id:i,method,params}));});
const ev=async x=>(await cdp('Runtime.evaluate',{expression:x,awaitPromise:true,returnByValue:true}))?.result?.value;
const shot=async n=>{const r=await cdp('Page.captureScreenshot',{format:'png'});fs.writeFileSync(`${OUT}/${n}.png`,Buffer.from(r.data,'base64'));};
await cdp('Runtime.enable'); await cdp('Page.enable');
await cdp('Page.navigate',{url:'http://localhost:4173/?director=realtime'}); await sleep(2000);
await ev(`document.querySelector('.mode[data-mode=${process.env.MODE||'adventure'}]').click()`);
const t0=Date.now(); await sleep(9000); console.log('label:',await ev(`document.querySelector('#rtLabel').textContent`)); await shot('0-hello');
const lines=process.argv.slice(2);
for(const [i,l] of lines.entries()){ console.log('\n> '+l); await ev(`hear(${JSON.stringify(l)})`); await sleep(14000);
  console.log('  caption:',await ev(`document.querySelector('#line').textContent`));
  console.log('  log:',await ev(`[...document.querySelector('#log .turn').querySelectorAll('.ev')].map(n=>n.textContent).join(' | ')`));
  await shot(`${i+1}`); }
console.log('\nworld:',await ev(`JSON.stringify(rtWorld())`)); console.log('end visible:',await ev(`!document.querySelector('#end').classList.contains('hide')`));
console.log('cost: $'+(await ev('RT.cost')).toFixed(4),'usage',JSON.stringify(await ev('RT.usage')));
await ev('RT.on&&rtHang()'); ws.close(); chrome.kill(); process.exit(0);
