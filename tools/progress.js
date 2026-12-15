// npm run progress            how much is left, what is being built now, what waits on you
// npm run progress -- --all   ...and every task of every milestone
//
// Reads progress/progress.json, the same file the progress page shows, and works it out with the
// same code (progress/calc.js), so the terminal and the page always say the same thing.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { summary, hoursText, durationText, tokensText } from '../progress/calc.js';

const file = fileURLToPath(new URL('../progress/progress.json', import.meta.url));
const data = JSON.parse(fs.readFileSync(file, 'utf8'));
const S = summary(data);
const all = process.argv.includes('--all');
const tty = process.stdout.isTTY;
const c = (code, s) => (tty ? `\x1b[${code}m${s}\x1b[0m` : s);
const bar = (f, n = 20) => c(36, '█'.repeat(Math.round(f * n))) + c(2, '░'.repeat(n - Math.round(f * n)));
const pad = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s.padEnd(n));
const mark = { done: c(36, '●'), doing: c(33, '◐'), todo: c(2, '○') };
const date = new Date(data.updated).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

const out = [];
out.push(c(1, 'Hollow Spring: build progress') + c(2, `   updated ${date}`));
out.push('');
out.push(`  Left to build      ${c(1, hoursText(S.wall))}   (${hoursText(S.left).replace(/^about /, '')} of agent work, shared by agents working at once; the whole game is about ${Math.round(S.built * 100)}% built)`);
if (data.playLink) out.push(`  Play now          ${data.playLink.url}  (${data.playLink.what})`);
if (data.previewLink) out.push(`  Preview          ${data.previewLink.url}  (${data.previewLink.what})`);
if (data.nextLink) out.push(`  Next playable link in ${c(1, hoursText(data.nextLink.hours))}: ${data.nextLink.what}`);
out.push(`  Built so far       ${durationText(S.worked)},  ${S.counts.done} of ${S.counts.all} tasks done`);
if (data.usage) out.push(`  Tokens used        ${tokensText(data.usage.total)} (${tokensText(data.usage.output)} written by the agents), about USD ${data.usage.usd[0]} to ${data.usage.usd[1]} at API list prices`);
out.push('');
for (const m of S.ms) {
  const left = m.state === 'done' ? c(36, 'done') : hoursText(m.wall).replace(/^about /, '') + ' left';
  out.push(`  ${c(m.state === 'doing' ? 33 : 0, m.id)}  ${pad(m.name, 44)} ${bar(m.frac)} ${String(Math.round(m.frac * 100)).padStart(3)}%  ${left}`);
  if (all) for (const t of m.tasks) out.push(`        ${mark[t.s]} ${t.t}${t.who === 'you' ? c(36, '  (your part)') : ''}`);
}
out.push('');
out.push(c(1, '  Being built right now'));
for (const t of S.now) out.push(`    ${c(33, t.m)}  ${t.t}`);
if (!S.now.length) out.push('    nothing at this moment');
out.push('');
out.push(c(1, '  Waiting on you'));
for (const w of data.waiting || []) out.push(`    - ${w.t}  ${c(2, '(' + w.when + ')')}`);
out.push('');
if (data.notes) out.push(c(2, '  ' + data.notes));
if (!all) out.push(c(2, '  Every task: npm run progress -- --all      The page: progress/index.html (npm run serve, then /progress/)'));
console.log(out.join('\n'));
