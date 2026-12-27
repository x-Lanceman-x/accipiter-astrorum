import test from 'node:test';
import assert from 'node:assert/strict';
import { applyAction, checkAction, createGame, viewFor, whoActs } from '../js/rules.js';
import { computerPlayer } from '../js/ai.js';
import { CLASSES, TEMPLATES, blank, changeRules, classesFor, edgeBeyond, makeShip, normalize, problems, scenarioFor, sideFor, victory } from '../js/custom.js';

const game = (spec, seed = 1) => createGame(scenarioFor(spec), { seed, params: spec });
const duel = goal => { const s = TEMPLATES.skirmish.make(); s.goal = { ...s.goal, ...goal }; return s; };
const pass = s => applyAction(s, { screens: { type: 'screens', raise: {} }, movement: { type: 'endMovement' } }[s.phase] || { type: 'fire', shots: [] }).state;
function play(spec, level = 'cadet', seed = 1, turns = 60) {
  let s = game(spec, seed); const p = computerPlayer(level);
  for (let side; (side = whoActs(s)) && s.turn <= turns;) { const a = p.decide(viewFor(s, side), side); assert.equal(checkAction(s, a), null); s = applyAction(s, a).state; }
  return s;
}

test('every starting point but the empty map is ready to play', () => {
  for (const [k, t] of Object.entries(TEMPLATES)) if (k !== 'empty') assert.deepEqual(problems(t.make()), [], k);
  assert.equal(problems(blank()).length, 2);
});
test('copies of the book scenarios keep every ship, weapon and docking', () => {
  const s = game(TEMPLATES.fortress.make()), f = Object.values(s.ships);
  assert.equal(f.length, 19); assert.equal(f.filter(x => x.docked).length, 7);
  assert.equal(f.find(x => x.cls === 'battleship').mounts.find(m => m.type === 'torpedo').ammo, 8);
});
test('every class builds for both sides with its full load', () => {
  const s = duel(); for (const team of ['UPF', 'Sathar']) for (const cls of Object.keys(CLASSES)) { const q = { ...makeShip(s, team, cls), hex: team === 'UPF' ? '4510' : '1010' }; if (cls === 'spaceStation') Object.assign(q, { hex: team === 'UPF' ? '2920' : '2720', orbit: { planet: 'p1', dir: 'cw' } }); s.ships.push(q); }
  assert.deepEqual(problems(s), []); assert.deepEqual(normalize(JSON.parse(JSON.stringify(s))).ships, s.ships);
});
test('a pasted code is cleaned and junk is refused', () => {
  assert.throws(() => normalize('hello')); assert.throws(() => normalize({}));
  const s = duel(); s.ships[0].load.torpedo = 99; s.ships[0].speed = -4; s.ships[1].cls = 'constructor'; s.ships.push(null); s.planets.push({ id: 'x', name: 'Edge', hex: '0101' });
  const n = normalize(s); assert.equal(n.ships.length, 1); assert.equal(n.ships[0].load.torpedo, 2); assert.equal(n.ships[0].speed, 0); assert.equal(n.planets.length, 1);
});
test('either side can move first', () => {
  const s = duel(); assert.equal(game(s).sides.A.name, 'Sathar'); s.first = 'UPF';
  const g = game(s); assert.equal(g.sides[g.active].name, 'UPF'); assert.equal(sideFor(s, 'UPF'), 'A');
});
test('goals', () => {
  const who = (spec, change) => { const s = game(spec); change(s); const v = victory(s); return v && (v.winner === 'draw' ? 'draw' : s.sides[v.winner].name); };
  const [u, x] = ['s1', 's2'], gone = (id, status, hex, facing) => s => Object.assign(s.ships[id], { status }, hex ? { hex, facing } : {}), late = s => { s.data.timeUp = true; };
  assert.equal(who(duel(), () => {}), null); assert.equal(who(duel(), gone(u, 'left')), 'Sathar'); assert.equal(who(duel(), late), 'draw');
  const d = duel({ type: 'destroy', team: 'Sathar', ship: u, turns: 5 });
  assert.equal(who(d, gone(u, 'destroyed')), 'Sathar'); assert.equal(who(d, gone(x, 'destroyed')), 'UPF'); assert.equal(who(d, late), 'UPF'); assert.equal(who(d, gone(u, 'left')), 'Sathar');
  const e = duel({ type: 'escape', team: 'UPF', ship: u, edge: 'right' });
  assert.equal(who(e, gone(u, 'left', '5520', 0)), 'UPF'); assert.equal(who(e, gone(u, 'left', '0120', 3)), 'Sathar'); assert.equal(who(e, gone(u, 'destroyed')), 'Sathar'); assert.equal(who(e, gone(x, 'destroyed')), 'UPF'); assert.equal(who(e, late), 'Sathar');
  assert.deepEqual(['0:5', '5605', '5:0', '0540', '0505'].map(edgeBeyond), ['left', 'right', 'top', 'bottom', null]);
});
test('the turn limit ends the game after that whole turn', () => {
  const spec = duel({ turns: 2 }); for (const s of spec.ships) s.speed = 0; let s = game(spec);
  while (!s.winner) { assert.ok(s.turn <= 2); s = pass(s); } assert.equal(s.winner, 'draw'); assert.equal(s.turn, 2);
});
test('the computer takes its runner off by the right edge, and off that edge only', () => {
  for (const edge of ['any', 'left', 'right', 'top', 'bottom']) {
    const spec = duel({ type: 'escape', team: 'UPF', ship: 's1', edge }); Object.assign(spec.ships[0], { hex: '3010', facing: 2 }); Object.assign(spec.ships[1], { hex: '0139', speed: 0 }); for (const k in spec.ships[1].load) spec.ships[1].load[k] = 0;
    const s = play(spec); assert.equal(s.sides[s.winner]?.name, 'UPF', `${edge}: ${s.winReason}`); assert.equal(s.ships.s1.status, 'left', edge);
  }
});
test('the computer goes after the ship it must destroy', () => {
  const spec = duel({ type: 'destroy', team: 'Sathar', ship: 's3', turns: 40 }); spec.ships.push({ ...makeShip(spec, 'UPF', 'spaceStation'), hull: 40, hex: '2920', orbit: { planet: 'p1', dir: 'cw' } }); spec.ships.push({ ...makeShip(spec, 'Sathar', 'battleship'), hex: '1418', speed: 3 });
  const s = play(spec); assert.ok(s.winner); assert.ok(s.ships.s3.hull < 40, 'the station was attacked');
});
for (const k of ['skirmish', 'surprise', 'fortress']) test(`computer against computer finishes: ${k}`, () => { const spec = TEMPLATES[k].make(); spec.first = 'UPF'; assert.ok(play(spec, 'captain', 3, 80).winner); });
test('an Advanced scenario: every class builds, keeps its load through a code, and refits when the rules change', () => {
  const s = duel(); assert.equal(changeRules(s, 'advanced'), null); assert.equal(s.ships[0].load.maskingScreen, 2);
  for (const team of ['UPF', 'Sathar']) for (const cls of Object.keys(classesFor(s))) { const q = { ...makeShip(s, team, cls), hex: team === 'UPF' ? '4510' : '1010' }; if (cls === 'spaceStation') Object.assign(q, { hex: team === 'UPF' ? '2920' : '2720', orbit: { planet: 'p1', dir: 'cw' } }); s.ships.push(q); }
  assert.deepEqual(problems(s), []); assert.deepEqual(normalize(JSON.parse(JSON.stringify(s))).ships, s.ships); assert.equal(normalize(s).rules, 'advanced');
  const g = game(s), cruiser = Object.values(g.ships).find(x => x.cls === 'lightCruiser'), freighter = Object.values(g.ships).find(x => x.cls === 'freighter');
  assert.equal(g.rules, 'advanced'); assert.equal(cruiser.defenses.electronScreen, true); assert.equal(freighter.defenses.reflectiveHull, undefined);
  assert.match(changeRules(s, 'basic'), /Remove it first/); const d = duel(); changeRules(d, 'advanced'); assert.equal(changeRules(d, 'basic'), null); assert.deepEqual(d.ships[0].load, duel().ships[0].load);
});
test('a scenario saved before there was a choice of rules is a Basic one', () => { const s = duel(); delete s.rules; assert.equal(normalize(s).rules, 'basic'); assert.equal(game(s).rules, 'basic'); });
test('in an Advanced scenario the runner still wins by crossing the right edge', () => {
  for (const edge of ['any', 'right']) { const s = duel({ type: 'escape', team: 'UPF', ship: 's1', edge }); changeRules(s, 'advanced'); Object.assign(s.ships[0], { hex: '4010', facing: 0, speed: 4 }); Object.assign(s.ships[1], { hex: '0139', speed: 0 }); for (const k in s.ships[1].load) s.ships[1].load[k] = 0;
    const end = play(s); assert.equal(end.sides[end.winner]?.name, 'UPF', `${edge}: ${end.winReason}`); assert.equal(end.ships.s1.status, 'left'); }
});
