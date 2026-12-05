// Plays one whole story against the live agent over the text WebSocket and checks the tool-call contract.
// Usage: node --env-file=.env scripts/agent-smoke.mjs ["seed"]   (needs npm run server). ~7 text messages.
const seed = process.argv[2] || 'a shy dinosaur who is afraid of the dark';
const ARC = ['beginning', 'the problem', 'trying', 'trying again', 'the solution', 'the ending'];
const { signed_url, error } = await (await fetch('http://127.0.0.1:8787/api/signed-url')).json();
if (!signed_url) throw new Error(error);
const ws = new WebSocket(signed_url);
const send = o => ws.send(JSON.stringify(o));
const beats = []; let beat = 0, cur = null, done;
const finished = new Promise(r => (done = r));
const turn = text => { beat++; cur = { beat, input: text, lines: [], draws: [], choices: null, end: false }; beats.push(cur);
  send({ type: 'contextual_update', text: `Beat ${beat} of 6: ${ARC[beat - 1]}.` }); send({ type: 'user_message', text }); };
let idle;
const settle = () => { clearTimeout(idle); idle = setTimeout(() => {
  if (cur.end || beat >= 6) return done();
  if (cur.choices?.length) return turn('The child picked: ' + cur.choices[0].label);
  console.log('beat', beat, 'ended without show_choices'); done();
}, 9000); };
ws.onopen = () => send({ type: 'conversation_initiation_client_data', conversation_config_override: { conversation: { text_only: true } } });
ws.onmessage = m => {
  const e = JSON.parse(m.data);
  if (e.type === 'ping') return send({ type: 'pong', event_id: e.ping_event.event_id });
  if (e.type === 'conversation_initiation_metadata') return turn(seed);
  if (e.type === 'agent_response') { cur.lines.push(e.agent_response_event.agent_response); settle(); }
  if (e.type === 'client_tool_call') {
    const { tool_name, tool_call_id, parameters } = e.client_tool_call;
    if (tool_name === 'draw') cur.draws.push(parameters);
    if (tool_name === 'show_choices') cur.choices = parameters.options;
    if (tool_name === 'end_story') cur.end = true;
    if (tool_name === 'effect' || tool_name === 'animate') (cur.fx ??= []).push(tool_name + ':' + (parameters.kind || parameters.target + '/' + parameters.action));
    send({ type: 'client_tool_result', tool_call_id, result: 'ok', is_error: false }); settle();
  }
};
ws.onerror = e => { console.error('ws error', e.message); done(); };
ws.onclose = e => { console.log('closed', e.code, e.reason); done(); };
setTimeout(done, 240000);
await finished; ws.close();
const issues = [];
for (const b of beats) {
  const first = b.beat === 1;
  if (!b.lines.length) issues.push(`beat ${b.beat}: no speech`);
  if (first && !(b.draws.some(d => d.slot === 'hero') && b.draws.some(d => d.slot === 'setting'))) issues.push('beat 1: missing hero or setting draw');
  if (!first && b.draws.length > 1) issues.push(`beat ${b.beat}: ${b.draws.length} draws`);
  if (!first && b.draws.some(d => d.slot === 'hero')) issues.push(`beat ${b.beat}: redrew hero`);
  if (b.beat < 6 && b.choices?.length !== 4) issues.push(`beat ${b.beat}: choices ${b.choices?.length ?? 'missing'}`);
  if (b.beat === 6 && !b.end) issues.push('beat 6: no end_story');
}
for (const b of beats) console.log(`\n#${b.beat} > ${b.input}\n  says: ${b.lines.join(' ')}\n  draw: ${b.draws.map(d => d.slot + ':' + d.id + ' (' + d.image_prompt + ')').join(' | ')}\n  fx: ${(b.fx || []).join(' ')}\n  choices: ${(b.choices || []).map(c => c.label).join(' / ')}${b.end ? '\n  END' : ''}`);
console.log('\nISSUES:', issues.length ? issues.join('; ') : 'none');
process.exit(0);
