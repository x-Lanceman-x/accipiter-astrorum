import test from 'node:test';
import assert from 'node:assert/strict';
import { applyAction, checkAction, createGame, viewFor, whoActs } from '../js/rules.js';
import { computerPlayer, suggestRepairs } from '../js/ai.js';
import { ADVANCED, ESCORT, STAND, FREIGHTER, STOCK, computerPlaces } from '../js/advanced-battles.js';
import { checkAction as check } from '../js/rules.js';

const start = (battle, p, seed = 1) => createGame(battle.scenario(p), { seed, params: p });
function play(s, levels = { A: 'cadet', B: 'cadet' }, turns = 80, watch = () => {}) {
  const p = { A: computerPlayer(levels.A), B: computerPlayer(levels.B) };
  for (let side; (side = whoActs(s)) && s.turn <= turns;) {
    const a = p[side].decide(viewFor(s, side), side); assert.equal(checkAction(s, a), null);
    const out = applyAction(s, a); watch(a, s, out.events); s = out.state;
  }
  return s;
}

test('suggested and computer set-ups are legal for both sides and both edges', () => {
  for (const b of Object.values(ADVANCED)) for (const edge of ['left', 'right']) for (const team of ['UPF', 'Sathar']) {
    assert.deepEqual(b.check(b.suggested(edge, 5), team), []);
    for (let i = 0; i < 20; i++) assert.deepEqual(b.check(computerPlaces(b, team, edge, 5), team), []);
    start(b, computerPlaces(b, team, edge, 5));
  }
});
test('p. 15 fleets of Close Escort', () => {
  const s = start(ESCORT, ESCORT.suggested()).ships;
  assert.deepEqual(Object.values(s).map(x => [x.hull, x.adf, x.mr]), [[70, 3, 2], [15, 5, 4], [15, 5, 4], [75, 1, 1], [70, 3, 2], [50, 3, 3]]);
  assert.deepEqual(s.nemesis.mounts.map(m => m.id), ['LC1', 'RB', 'LB1', 'LB2', 'EB1']);
});
test('either side can win the roll to move first', () => {
  for (const first of ['UPF', 'Sathar']) { const s = start(ESCORT, { ...ESCORT.suggested(), first }); assert.equal(s.sides[s.active].name, first); assert.equal(s.ships[FREIGHTER].side, ESCORT.sideFor({ first }, 'UPF')); }
});
test('the freighter holds its course, leaves by the far edge, and then the escorts decide it', () => {
  let s = start(ESCORT, ESCORT.suggested()); for (const x of Object.values(s.ships)) if (x.id !== FREIGHTER) x.speed = 0;
  const pass = () => { s = applyAction(s, { screens: { type: 'screens' }, movement: { type: 'endMovement' }, repairA: { type: 'repair' }, repairB: { type: 'repair' } }[s.phase] || { type: 'fire', shots: [] }).state; };
  while (!(s.phase === 'movement' && s.active === 'B')) pass();
  assert.match(checkAction(s, { type: 'move', ship: FREIGHTER, steps: 'FFFFFL' }), /hold its course/);
  while (s.ships[FREIGHTER].status === 'active') { assert.ok(s.turn < 13); pass(); }
  assert.equal(s.ships[FREIGHTER].status, 'left'); assert.equal(s.winner, null);
  const v = ESCORT.scenario({ first: 'Sathar' }), sink = (...ids) => { const c = structuredClone(s); for (const id of ids) c.ships[id].status = 'destroyed'; return v.victory(c)?.winner; };
  assert.equal(sink('courageous', 'scimitar', 'dagger'), 'draw'); assert.equal(sink('faminewind', 'nemesis'), 'B');
});
test('The Stand: mines laid before the battle come out of the minelayer, and the Sathar cannot see them', () => {
  const p = STAND.suggested(), s = start(STAND, p), m = s.ships['zrakt-zoz'].mounts;
  assert.equal(m.find(x => x.type === 'mine').ammo, STOCK.mine - p.mines.length); assert.equal(m.find(x => x.type === 'seeker').ammo, STOCK.seeker - p.seekers.length);
  const seen = viewFor(s, 'A'); assert.deepEqual([seen.data.adv.mines, seen.data.adv.seekers], [[], []]); assert.equal(seen.ships['zrakt-zoz'].mounts.find(x => x.type === 'mine').ammo, null);
  assert.equal(Object.values(s.ships).length, 22); assert.equal(s.ships['kenzah-station'].data.adv.dcr, 100);
  assert.match(STAND.check({ ...p, mines: [...p.mines.slice(1), p.mines[1]] }, 'UPF')[0], /one group/); assert.match(STAND.check({ ...p, mines: Array.from({ length: 21 }, (_, i) => `10${10 + i}`) }, 'UPF')[0], /more than/);
});
test('the computer never spends more damage control than it has', () => {
  const s = start(ESCORT, ESCORT.suggested()), c = s.ships.courageous; Object.assign(c.data.adv, { fire: true, navigation: true, damageControl: true }); c.adf = 0; c.hull = 20; for (const m of c.mounts) m.disabled = true;
  const plan = suggestRepairs(c); assert.ok(plan.length && plan.reduce((n, x) => n + x.points, 0) <= 50); assert.equal(plan[0].system, 'fire');
  s.phase = 'repairA'; assert.equal(check({ ...s, active: 'B' }, { type: 'repair', plans: { [c.id]: plan } }) ?? null, c.side === 'A' ? null : 'courageous is not one of your ships.');
});
for (const [name, b, seed, levels] of [['Close Escort', ESCORT, 3, { A: 'captain', B: 'captain' }], ['Close Escort again', ESCORT, 4, { A: 'cadet', B: 'admiral' }], ['The Stand', STAND, 5, { A: 'cadet', B: 'cadet' }]]) test(`computer against computer: ${name}`, () => {
  const used = {}; let s = play(start(b, computerPlaces(b, 'UPF', 'left', 5), seed), levels, 80, (a, st, ev) => { used[a.type] = (used[a.type] || 0) + 1; for (const e of ev) used['e:' + e.type] = (used['e:' + e.type] || 0) + 1; });
  if (process.env.SHOW) console.log(name, s.turn, s.winner, s.winReason, JSON.stringify(used));
  assert.ok(s.winner, `still going on turn ${s.turn}`);
});
