import test from 'node:test';
import assert from 'node:assert/strict';
import { applyAction, checkAction, createGame, distance, viewFor, whoActs } from '../js/rules.js';
import { computerPlayer } from '../js/ai.js';
import { SIZES, TEAMS, fleetText, normalize, problems, scenarioFor } from '../js/custom.js';
import { FIRST_BONUS, STRENGTH, randomBattle, strength, turned } from '../js/random.js';

const rng = a => () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const classes = (spec, team) => spec.ships.filter(s => s.team === team).map(s => s.cls).sort();
const each = (n, fn) => { for (const rules of Object.keys(STRENGTH)) for (const size of Object.keys(SIZES)) for (let i = 0; i < n; i++) fn(randomBattle({ rules, size }, rng(i)), rules, size); };

test('half a turn round the map keeps distances and comes back', () => {
  for (const h of ['0101', '1220', '2807', '5539']) assert.equal(turned(turned(h)), h);
  assert.equal(turned('0101'), '5539'); assert.equal(distance('1012', '2307'), distance(turned('1012'), turned('2307')));
});
test('every draw is ready to play, with different fleets of nearly the same strength', () => each(120, (spec, rules, size) => {
  assert.deepEqual(problems(spec), []); assert.equal(spec.rules, rules); assert.equal(spec.drawn, size);
  const [u, s] = TEAMS.map(t => classes(spec, t)), a = strength(rules, u), b = strength(rules, s), [first, second] = spec.first === 'UPF' ? [a, b] : [b, a];
  assert.notDeepEqual(u, s); assert.ok(Math.abs(second * FIRST_BONUS[rules] / first - 1) <= 0.031, `${first} ${second}`);
  assert.deepEqual(normalize(JSON.parse(JSON.stringify(spec))).ships, spec.ships);
  assert.equal(new Set(spec.ships.map(q => q.name)).size, spec.ships.length);
  const out = spec.ships.filter(q => !q.docked).map(q => q.hex); assert.equal(new Set(out).size, out.length); assert.ok(spec.ships.every(q => q.cls !== 'fighter' || q.docked));
}));
test('neither fleet gets the better ground: planets lie the same way for both', () => each(40, spec => {
  // One planet can only be beside the exact middle, which falls between two hexes.
  for (const p of spec.planets) assert.ok(spec.planets.some(q => distance(q.hex, turned(p.hex)) <= 1));
  assert.equal(new Set(spec.ships.filter(s => !s.docked).map(s => s.speed)).size, 1);
}));
test('a bigger size means bigger fleets, and both teams get either end and the first move', () => {
  const mean = size => { let n = 0; for (let i = 0; i < 40; i++) { const s = randomBattle({ size }, rng(i)); n += strength('basic', classes(s, 'UPF')); } return n; };
  assert.ok(mean('small') < mean('medium') && mean('medium') < mean('large'));
  const seen = new Set(); for (let i = 0; i < 40; i++) { const s = randomBattle({}, rng(i)); seen.add('first ' + s.first).add('left ' + s.ships.find(q => q.facing === 0).team); } assert.equal(seen.size, 4);
});
test('a fleet in words', () => { const s = randomBattle({}, rng(1)); s.ships = ['frigate', 'battleship', 'frigate'].map(cls => ({ ...s.ships[0], cls, team: 'UPF' })); assert.equal(fleetText(s, 'UPF'), 'battleship, 2 frigates'); });
for (const rules of Object.keys(STRENGTH)) test(`computer against computer plays a random ${rules} battle to a winner`, () => {
  const spec = randomBattle({ rules, size: 'small' }, rng(3)); let s = createGame(scenarioFor(spec), { seed: 2, params: spec }); const p = { A: computerPlayer('cadet'), B: computerPlayer('cadet') };
  for (let side; (side = whoActs(s)) && s.turn <= 80;) { const a = p[side].decide(viewFor(s, side), side); assert.equal(checkAction(s, a), null); s = applyAction(s, a).state; }
  assert.ok(s.winner);
});
