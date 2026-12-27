// Fits STRENGTH in ../js/random.js to games from play.js.
// node fit.js games.jsonl...   The chance that a fleet wins is taken as a^k / (a^k + b^k), with a and b the sums of its ships' strengths.
import { readFileSync } from 'node:fs';
const games = process.argv.slice(2).flatMap(f => readFileSync(f, 'utf8').trim().split('\n').map(JSON.parse)).filter(g => g.won);
for (const rules of new Set(games.map(g => g.rules))) {
  const mine = games.filter(g => g.rules === rules), classes = [...new Set(mine.flatMap(g => [...Object.keys(g.UPF), ...Object.keys(g.Sathar)]))].sort();
  const sum = (f, v) => classes.reduce((n, c, i) => n + (f[c] || 0) * Math.exp(v[i]), 0);
  const PRIOR = { fighter: 6, assaultScout: 12, frigate: 30, destroyer: 40, lightCruiser: 70, heavyCruiser: 80, assaultCarrier: 50, battleship: 135 };
  // v: log strength of each class, then the power k, then the edge for moving first.
  const start = [...classes.map(c => Math.log(PRIOR[c])), 2, 0], fixed = classes.indexOf('frigate');   // the frigate stays at 30, as the unit
  const cost = (v, data) => { let c = 0; for (const g of data) { const x = v.at(-2) * Math.log(sum(g.UPF, v) / sum(g.Sathar, v)) + (g.first === 'UPF' ? 1 : -1) * v.at(-1); c += Math.log1p(Math.exp(g.won === 'UPF' ? -x : x)); } return c + classes.reduce((n, c, i) => n + 2 * (v[i] - start[i]) ** 2, 0) + 0.5 * (v.at(-2) - 3) ** 2; };   // a weak pull to the first guess
  const fit = data => { let v = [...start], step = v.map(() => 0.2); for (let r = 0, best = cost(v, data); r < 60; r++) for (let i = 0; i < v.length; i++) { if (i === fixed) continue; let won = false; for (const d of [step[i], -step[i]]) { const u = [...v]; u[i] += d; const c = cost(u, data); if (c < best) { best = c; v = u; won = true; break; } } step[i] *= won ? 1.3 : 0.5; } return v; };
  const v = fit(mine), boots = Array.from({ length: 12 }, () => fit(mine.map(() => mine[Math.floor(Math.random() * mine.length)])));
  const sd = i => { const m = boots.reduce((n, b) => n + b[i], 0) / boots.length; return Math.sqrt(boots.reduce((n, b) => n + (b[i] - m) ** 2, 0) / (boots.length - 1)); };
  console.log(rules, mine.length, 'games; power', v.at(-2).toFixed(2), '+-', sd(classes.length).toFixed(2), '; moving first', v.at(-1).toFixed(2), '+-', sd(classes.length + 1).toFixed(2), '(log odds)');
  classes.forEach((c, i) => console.log(' ', c.padEnd(15), Math.exp(v[i]).toFixed(1), `+-${Math.round(sd(i) * 100)}%`));
}
