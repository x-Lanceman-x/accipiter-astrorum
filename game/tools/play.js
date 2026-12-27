// Plays random battles, computer against computer, and prints one line of JSON for each. For fit.js and check.js.
// node play.js rules sizes games seed level spread [repeats] [seconds]   sizes: such as small,medium, taken in turn. spread: how far apart the fleets' strengths may be, 0 for a battle as the game makes it.
import { applyAction, createGame, viewFor, whoActs } from '../js/rules.js';
import { computerPlayer } from '../js/ai.js';
import { scenarioFor } from '../js/custom.js';
import { PICK, fleets, randomBattle, strength } from '../js/random.js';

export function rng(a) { return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const [rules, sizes, games, seed, level, spread, repeats = 1, seconds = Infinity] = process.argv.slice(2).map((x, i) => (i === 0 || i === 1 || i === 4 ? x : +x)), LAST = 80, start = Date.now();
if (spread) for (const k in PICK) PICK[k] = 3;   // rare classes need measuring as much as common ones
const count = l => l.reduce((o, k) => ({ ...o, [k]: (o[k] || 0) + 1 }), {});
for (let g = 0; g < games && Date.now() - start < seconds * 1000; g++) {
  const size = sizes.split(',')[g % sizes.split(',').length];
  const rand = rng(seed * 100003 + g); let given = null;
  if (spread) for (;;) { const a = fleets(rules, size, rand)[0], b = fleets(rules, size, rand)[0], q = strength(rules, a) / strength(rules, b); if (Math.abs(Math.log(q)) < spread) { given = [a, b]; break; } }
  const spec = randomBattle({ rules, size }, rand, given), own = t => count(spec.ships.filter(s => s.team === t).map(s => s.cls));
  for (let n = 0; n < repeats; n++) {
    let s = createGame(scenarioFor(spec), { seed: seed * 7919 + g * 101 + n, params: spec }); const p = { A: computerPlayer(level), B: computerPlayer(level) }, t0 = Date.now();
    for (let side; (side = whoActs(s)) && s.turn <= LAST;) s = applyAction(s, p[side].decide(viewFor(s, side), side)).state;
    console.log(JSON.stringify({ battle: seed * 1000 + g, rules, size, planets: spec.planets.length, first: spec.first, UPF: own('UPF'), Sathar: own('Sathar'), won: s.winner === 'draw' || !s.winner ? null : s.sides[s.winner].name, turn: s.turn, ms: Date.now() - t0 }));
  }
}
