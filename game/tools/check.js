// Judges balance from play.js games of battles as the game makes them, each played several times.
// node check.js games.jsonl...
import { readFileSync } from 'node:fs';
const all = process.argv.slice(2).flatMap(f => readFileSync(f, 'utf8').trim().split('\n').map(JSON.parse));
const group = (l, f) => l.reduce((m, g) => m.set(f(g), [...(m.get(f(g)) || []), g]), new Map()), pct = (n, d) => `${Math.round(100 * n / d)}%`;
for (const [name, l] of [...group(all, g => g.rules), ...group(all, g => `${g.rules} ${g.size}`)].sort()) {
  const done = l.filter(g => g.won), upf = done.filter(g => g.won === 'UPF').length, first = done.filter(g => g.won === g.first).length;
  // How far single battles are from even: the spread of their win rates beyond what the dice alone give.
  const b = [...group(done, g => g.battle).values()].filter(x => x.length > 2).map(x => { const n = x.length, p = x.filter(g => g.won === 'UPF').length / n; return (p - 0.5) ** 2 - p * (1 - p) / (n - 1); });
  console.log(name.padEnd(16), `${l.length} games, ${b.length} battles; UPF ${pct(upf, done.length)}, first to move ${pct(first, done.length)}, undecided ${l.length - done.length}, typical battle within ${Math.round(100 * Math.sqrt(Math.max(0, b.reduce((x, y) => x + y, 0) / b.length)))} points of even, ${(l.reduce((n, g) => n + g.turn, 0) / l.length).toFixed(0)} turns`);
}
