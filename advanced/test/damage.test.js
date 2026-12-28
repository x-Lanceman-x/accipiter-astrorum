import test from 'node:test';
import assert from 'node:assert/strict';
import { ship, table } from './helpers.js';
import { rollWeaponDamage, rollDamage, burnFires, breakChance, rollBreakApart, FIRE, fireSide } from '../damage.js';
import { OPTIONS } from '../tables.js';
import { advOf, currentDcr, canRaise, usableIcm, isDrifting } from '../ship.js';

/** Hits `s` with a weapon that has no modifier, unless named, and returns the damage event. */
const hit = (s, dice, weapon = 'laserCannon', opts) => rollWeaponDamage(table([s], dice), s, weapon, opts);

test('p. 12 example: proton beam battery, 73 + 10 = 83, a defense hit', () => {
  // The book calls 83 a "Defensive Control hit"; its table row 81-84 is a defense hit, ICMs first.
  const s = ship('d', 'destroyer');
  const e = hit(s, [73], 'protonBattery');
  assert.equal(e.modified, 83);
  assert.deepEqual([e.effect, e.system], ['defense', 'icm']);
  assert.equal(usableIcm(s), 0);
});

test('p. 13 example: 66 on a destroyer skips the disruptor and wrecks the laser cannon', () => {
  const s = ship('d', 'destroyer');
  const e = hit(s, [66]);
  assert.deepEqual([e.type, e.effect, e.system], ['damageRoll', 'weapon', 'LC1']);
  assert.equal(s.mounts.find((m) => m.type === 'laserCannon').disabled, true);
});

test('hull hits: weapon dice, doubled at 10 or less, halved and rounded up behind the right screen', () => {
  const s = ship('b', 'battleship');
  assert.equal(hit(s, [30, 4, 5]).points, 9);
  assert.equal(s.hull, 111);
  assert.equal(hit(s, [10, 4, 5]).points, 18);
  assert.equal(hit(s, [30, 4, 5], 'laserCannon', { half: true }).points, 5);
  assert.equal(hit(s, [30, 1, 2], 'assaultRocket').points, 7);
  assert.equal(hit(s, [30, 1, 2, 3, 4], 'torpedo').points, 20); // 30 - 20 = 10, so doubled
});

test('drive hits: lose one, half of the original rounded up, or all; then hull hits', () => {
  const one = ship('d', 'destroyer');
  hit(one, [46]);
  assert.equal(one.adf, 2);
  const half = ship('d', 'destroyer');
  hit(half, [50]);
  assert.equal(half.adf, 1); // p. 13: ADF 3 falls to 1
  const twice = ship('s', 'assaultScout');
  hit(twice, [46]);
  hit(twice, [52]);
  assert.equal(twice.adf, 1); // 5 - 1 - 3: half of the ORIGINAL five
  const all = ship('d', 'destroyer');
  hit(all, [53]);
  assert.equal(all.adf, 0);
  const e = hit(all, [46, 3, 3]);
  assert.deepEqual([e.effect, e.points, e.insteadOf], ['hull', 6, 'drive']);
});

test('steering hits lower MR, and a ship without ADF or MR drifts', () => {
  const s = ship('d', 'destroyer');
  hit(s, [54]);
  assert.equal(s.mr, 2);
  hit(s, [60]);
  assert.equal(s.mr, 0);
  assert.equal(isDrifting(s), false);
  hit(s, [53]);
  assert.equal(isDrifting(s), true);
  assert.equal(isDrifting(ship('st', 'spaceStation')), false);
});

test('weapon hits: a missile system goes whole, even when empty; beams go one at a time', () => {
  const s = ship('f', 'frigate');
  s.mounts.find((m) => m.type === 'torpedo').ammo = 0;
  assert.equal(hit(s, [67]).system, 'T');
  const b = ship('b', 'battleship');
  assert.equal(hit(b, [69]).system, 'LB1');
  assert.equal(b.mounts.filter((m) => m.type === 'laserBattery' && !m.disabled).length, 2);
});

test('a ship with none of the listed systems takes a hull hit', () => {
  const s = ship('f', 'freighter');
  assert.deepEqual([hit(s, [61, 2, 3]).effect, s.hull], ['hull', 70]);
});

test('p. 14: a hit on a wrecked system is a hull hit, or goes down the list if the option says so', () => {
  const s = ship('d', 'destroyer');
  hit(s, [61]);
  assert.deepEqual([hit(s, [61, 1, 1]).effect, s.hull], ['hull', 48]);
  assert.ok(!s.mounts.find((m) => m.id === 'LB1').disabled);
  const t = ship('d', 'destroyer');
  const options = { ...OPTIONS, wreckedSystem: 'skip' };
  hit(t, [61], 'laserCannon', { options });
  assert.equal(hit(t, [61], 'laserCannon', { options }).system, 'LB1');
});

test('p. 14: the same goes for defenses, and a second weapon of one type is wrecked before the hull is hit', () => {
  const s = ship('d', 'destroyer');
  assert.equal(hit(s, [75]).system, 'maskingScreen');
  assert.equal(hit(s, [75, 1, 1]).effect, 'hull');
  const h = ship('h', 'heavyCruiser');
  assert.deepEqual([hit(h, [69]).system, hit(h, [69]).system, hit(h, [69, 1, 1]).effect], ['LB1', 'LB2', 'hull']);
});

test('power short circuit: no ICMs or screens, but a cloud already out stays', () => {
  const s = ship('l', 'lightCruiser', 'A', { screen: { type: 'electronScreen' } });
  hit(s, [71]);
  assert.equal(s.screen, null);
  assert.equal(usableIcm(s), 0);
  assert.equal(canRaise(s, 'stasisScreen'), false);
  assert.equal(s.defenses.icm, 8); // still aboard for when it is repaired
  const f = ship('f', 'frigate', 'A', { screen: { type: 'maskingScreen' } });
  hit(f, [74]);
  assert.equal(f.screen.type, 'maskingScreen');
  assert.equal(canRaise(f, 'maskingScreen'), false);
  assert.equal(hit(ship('x', 'fighter'), [71, 1, 1]).effect, 'hull');
});

test('defense hits take the first listed system the ship has', () => {
  const s = ship('h', 'heavyCruiser', 'A', { screen: { type: 'protonScreen' } });
  assert.equal(hit(s, [75]).system, 'protonScreen');
  assert.equal(s.screen, null);
  assert.equal(hit(s, [78]).system, 'icm');
  assert.equal(hit(s, [81, 1, 1]).effect, 'hull'); // interceptors are listed first and already wrecked
});

test('combat control, navigation and damage control hits count once, then hull', () => {
  for (const [roll, name] of [[85, 'combatControl'], [92, 'navigation']]) {
    const s = ship('d', 'destroyer');
    assert.equal(hit(s, [roll]).effect, name);
    assert.equal(advOf(s)[name], true);
    assert.equal(hit(s, [roll, 1, 1]).effect, 'hull');
  }
  const s = ship('d', 'destroyer');
  hit(s, [96], 'protonBattery'); // 106
  assert.equal(currentDcr(s), 38); // half of 75, rounded up
  assert.equal(hit(s, [96, 1], 'protonBattery').effect, 'hull');
});

test('fire: starts at 98, burns with +20 and 1d10, and only one at a time', () => {
  const s = ship('d', 'destroyer', 'B');
  hit(s, [98]);
  assert.equal(advOf(s).fire, true);
  const ctx = table([s], [15, 7]);
  burnFires(ctx); // side A is moving, so side B's ship burns (p. 13)
  assert.equal(s.hull, 43);
  assert.deepEqual([ctx.events[0].modified, ctx.left.length], [35, 0]);
  const second = rollDamage(table([s], [80, 4]), s, FIRE); // 100 would be another fire
  assert.deepEqual([second.effect, second.points], ['hull', 4]);
});

test('fire timing can be switched to the p. 10 reading', () => {
  assert.equal(fireSide('A', { fireTiming: 'opponent' }), 'B');
  assert.equal(fireSide('A', { fireTiming: 'own' }), 'A');
});

test('disastrous fire: DCR halved, no ADF or MR, -10% and burning', () => {
  const s = ship('b', 'battleship');
  hit(s, [97], 'disruptorCannon'); // 117
  const a = advOf(s);
  assert.deepEqual([s.adf, s.mr, a.fire, a.combatControl, currentDcr(s)], [0, 0, true, true, 100]);
});

test('p. 13 example: 32 of 50 hull lost, 3 ADF and 1 MR used, 28% to break apart', () => {
  const s = ship('d', 'destroyer', 'A', { hull: 18 });
  assert.equal(breakChance(s, 3, 1), 28);
  assert.equal(rollBreakApart(table([s], [29]), s, 3, 1), false);
  assert.equal(rollBreakApart(table([s], [28]), s, 3, 1), true);
  assert.equal(rollBreakApart(table([s]), s, 0, 0), false); // straight on at the same speed: no roll
  s.hull = 25; // exactly half is not more than half
  assert.equal(breakChance(s, 3, 1), 0);
  assert.equal(breakChance(ship('s', 'assaultScout', 'A', { hull: 7 }), 1, 0), 1); // 8 lost, less 7
});
