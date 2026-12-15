// npm run usage            how many tokens the agents building this game have used so far
// npm run usage -- --write ...and store the totals in progress/progress.json for the progress page
//
// Adds up the token counts that Claude Code writes next to every reply in its session records
// (~/.claude/projects/<project>/*.jsonl, the agents' records in subagents/ folders below them).
// It reads only the numbers: no text of any conversation leaves this machine or goes into the file.
// One reply can be written on several lines (one per part), so each reply id is counted once.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { tokensText as M } from '../progress/calc.js';

const progressFile = fileURLToPath(new URL('../progress/progress.json', import.meta.url));
const data = JSON.parse(fs.readFileSync(progressFile, 'utf8'));
const since = Date.parse(data.started);
const root = process.env.CLAUDE_PROJECTS || path.join(os.homedir(), '.claude', 'projects');

const walk = (d) => (fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith('.jsonl') ? [path.join(d, e.name)] : []) : []);

const seen = new Set();
const sum = { output: 0, input: 0, cacheRead: 0, cacheWrite: 0, replies: 0 };
for (const f of walk(root)) {
  for (const line of fs.readFileSync(f, 'utf8').split('\n')) {
    if (!line.includes('"usage"')) continue;
    let e; try { e = JSON.parse(line); } catch { continue; }
    const m = e && e.message;
    if (!m || m.role !== 'assistant' || !m.usage) continue;
    if (e.timestamp && Date.parse(e.timestamp) < since) continue;   // only this game's build
    const id = m.id || e.requestId || e.uuid;
    if (seen.has(id)) continue;
    seen.add(id);
    const u = m.usage;
    sum.output += u.output_tokens || 0; sum.input += u.input_tokens || 0;
    sum.cacheRead += u.cache_read_input_tokens || 0; sum.cacheWrite += u.cache_creation_input_tokens || 0;
    sum.replies++;
  }
}
const total = sum.output + sum.input + sum.cacheRead + sum.cacheWrite;

// What the same tokens would cost at the API's list prices (USD per million), for a sense of
// size: the subscription pays for them, not per token. Opus 5.5: input 4, output 20, reading
// the cache 0.20, writing it 1.25x (kept 5 minutes) to 2x (kept an hour) the input price.
const P = { input: 4, output: 20, cacheRead: 0.2, cacheWrite: [5, 8] };
const base = (sum.input * P.input + sum.output * P.output + sum.cacheRead * P.cacheRead) / 1e6;
const usd = P.cacheWrite.map((w) => Math.round(base + sum.cacheWrite * w / 1e6));


console.log(`Tokens used building Hollow Spring since ${data.started} (${sum.replies} replies)`);
console.log(`  written by the agents    ${M(sum.output)}`);
console.log(`  read again from cache    ${M(sum.cacheRead)}   (the files and notes each agent keeps re-reading)`);
console.log(`  put into the cache       ${M(sum.cacheWrite)}`);
console.log(`  new input                ${M(sum.input)}`);
console.log(`  in all                   ${M(total)}`);
console.log(`  at API list prices       about USD ${usd[0]} to ${usd[1]} (paid by the subscription instead)`);

if (process.argv.includes('--write')) {
  data.usage = { measured: new Date().toISOString().slice(0, 16) + 'Z', ...sum, total, usd };
  fs.writeFileSync(progressFile, JSON.stringify(data, null, 1) + '\n');
  console.log('Stored in progress/progress.json');
}
