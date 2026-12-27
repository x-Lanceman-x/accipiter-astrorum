import test from 'node:test';
import assert from 'node:assert/strict';
import { checkAction, createGame, distance, reachable, surpriseSetup } from './kit.js';
import { ends, shareOut, afterShot, ahead, at } from '../js/judge.js';
import { upfSetup, satharSetup } from '../js/ai.js';
import { forwardField } from '../js/rules.js';

test('looking ahead finds the same places as the rules do', () => {
  const s = createGame({ ships: [['cv', 'A', '2520', 0, 5]] });
  const real = new Set(reachable(s, 'cv').filter(o => !o.left).map(o => `${o.hex}/${o.facing}/${o.speed}`)), me = s.ships.cv;
  const mine = new Set(ends(me.hex, me.facing, me.speed, me.adf, me.mr, new Set(['2820']), false, false).map(o => `${o.hex}/${o.facing}/${o.speed}`));
  assert.deepEqual([...mine].sort(), [...real].sort());
});
test('the quick forward arc agrees with the rules', () => {
  for (const to of ['2520', '2620', '2720', '2919', '2921', '2922', '2020', '2510', '3020']) for (let f = 0; f < 6; f++) assert.equal(ahead(at('2520'), f, at(to)), to === '2520' ? 2 : { center: 2, side: 1 }[forwardField('2520', f, to)] || 0, `${to} ${f}`);
});
test('chances after a shot add up, and a volley finishes a cripple instead of scratching two ships', () => {
  const d = afterShot([0, 0, 0, 0, 0, 1], 0.5, 1, 0, false); assert.ok(Math.abs(d.reduce((a, b) => a + b) - 1) < 1e-9); assert.ok(Math.abs(d[0] - 0.3) < 1e-9);
  const shot = target => ({ target, chance: 0.6, dice: 2, plus: 0, half: false }), guns = [1, 2].map(key => ({ key, options: [shot('hurt'), shot('fresh')] }));
  assert.deepEqual(shareOut(guns, { hurt: { hull: 14, maxHull: 50, worth: 20 }, fresh: { hull: 50, maxHull: 50, worth: 20 } }).map(o => o.target), ['hurt', 'hurt']);
  assert.deepEqual(shareOut(guns.slice(0, 1), { hurt: { hull: 14, maxHull: 50, worth: 1 }, fresh: { hull: 50, maxHull: 50, worth: 40 } }).map(o => o.target), ['fresh']);
});
test('the computer sets up Surprise Attack legally on both sides', () => {
  for (const level of ['cadet', 'captain', 'admiral']) for (const r of [0.1, 0.9]) { const p = upfSetup(level, () => r); assert.equal(distance(p.planet, p.station), 1); const s = surpriseSetup({ ...p, ...satharSetup(p.planet, level, () => r) }); assert.equal(checkAction(s, { type: 'nonsense' }), 'Unknown action: nonsense'); }
});
