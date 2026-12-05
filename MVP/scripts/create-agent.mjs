// Creates the client tools and the "WonderBook Storyteller" agent from agent/storyteller.json. PAID resource (agent minutes); run only after OK.
// Usage: node --env-file=.env scripts/create-agent.mjs [--force]
import { readFile, writeFile, access } from 'node:fs/promises';
const key = process.env.ELEVENLABS_API_KEY;
if (!key) throw new Error('ELEVENLABS_API_KEY missing (MVP/.env)');
// Usage: ... [--force | --update]   --update PATCHes the existing agent with the current config
const out = new URL('../agent/agent-id.json', import.meta.url);
const existing = await access(out).then(() => true, () => false);
const update = process.argv.includes('--update');
if (existing && !update && !process.argv.includes('--force')) throw new Error('agent/agent-id.json exists; pass --update to change it or --force to create another');
const cfg = JSON.parse(await readFile(new URL('../agent/storyteller.json', import.meta.url), 'utf8'));
const el = async (path, body, method = 'POST') => {
  const r = await fetch('https://api.elevenlabs.io' + path, { method, headers: { 'xi-api-key': key, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const b = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(path + ' ' + r.status + ' ' + JSON.stringify(b).slice(0, 800));
  return b;
};
// tools are created once and reused on rerun (agent/tools-id.json)
const toolsFile = new URL('../agent/tools-id.json', import.meta.url);
const saved = JSON.parse(await readFile(toolsFile, 'utf8').catch(() => '{}'));
const tool_ids = [];
for (const t of cfg.tools) { const id = saved[t.name] ?? (await el('/v1/convai/tools', { tool_config: t })).id; saved[t.name] = id; tool_ids.push(id); console.log('tool', t.name, id); }
await writeFile(toolsFile, JSON.stringify(saved, null, 2) + '\n');
cfg.agent.conversation_config.agent.prompt.tool_ids = tool_ids;
if (update) {
  const { agent_id } = JSON.parse(await readFile(out, 'utf8'));
  await el('/v1/convai/agents/' + agent_id, cfg.agent, 'PATCH');
  console.log('updated', agent_id); process.exit(0);
}
const { agent_id } = await el('/v1/convai/agents/create', cfg.agent);
await writeFile(out, JSON.stringify({ agent_id, tool_ids }, null, 2) + '\n');
console.log('agent', agent_id, '-> agent/agent-id.json');
