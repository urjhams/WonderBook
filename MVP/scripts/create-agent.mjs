// Creates the client tools and the "WonderBook Storyteller" agent from agent/storyteller.json. PAID resource (agent minutes); run only after OK.
// Usage: node --env-file=.env scripts/create-agent.mjs [--force]
import { readFile, writeFile, access } from 'node:fs/promises';
const key = process.env.ELEVENLABS_API_KEY;
if (!key) throw new Error('ELEVENLABS_API_KEY missing (MVP/.env)');
const out = new URL('../agent/agent-id.json', import.meta.url);
if (!process.argv.includes('--force') && await access(out).then(() => true, () => false)) throw new Error('agent/agent-id.json exists; pass --force to create another');
const cfg = JSON.parse(await readFile(new URL('../agent/storyteller.json', import.meta.url), 'utf8'));
const el = async (path, body) => {
  const r = await fetch('https://api.elevenlabs.io' + path, { method: 'POST', headers: { 'xi-api-key': key, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const b = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(path + ' ' + r.status + ' ' + JSON.stringify(b).slice(0, 800));
  return b;
};
const tool_ids = [];
for (const t of cfg.tools) { const { id } = await el('/v1/convai/tools', { tool_config: t }); tool_ids.push(id); console.log('tool', t.name, id); }
cfg.agent.conversation_config.agent.prompt.tool_ids = tool_ids;
const { agent_id } = await el('/v1/convai/agents/create', cfg.agent);
await writeFile(out, JSON.stringify({ agent_id, tool_ids }, null, 2) + '\n');
console.log('agent', agent_id, '-> agent/agent-id.json');
