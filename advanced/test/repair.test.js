import test from 'node:test';
import assert from 'node:assert/strict';
import { ship, table } from './helpers.js';
import { advOf, currentDcr } from '../ship.js';
import { rollWeaponDamage } from '../damage.js';
import { checkRepairs, makeRepairs, repairable, isRepairTurn } from '../repair.js';

const wreck = (s, ...rolls) => { for (const r of rolls) rollWeaponDamage(table([s], [r]), s, 'laserCannon'); };

test('a repair turn follows every third turn', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6].map((t) => isRepairTurn(t)), [false, false, true, false, false, true]);
});

test('p. 14 example: battleship, DCR 200, four blocks of 50', () => {
  const s = ship('b', 'battleship');
  wreck(s, 53, 67, 69, 85, 98); // all ADF, torpedoes, a laser battery, combat control, fire
  assert.deepEqual(repairable(s), { adf: 2, T: 1, LB1: 1, fire: 1, combatControl: 1 });
  const plan = [{ system: 'fire', points: 50 }, { system: 'T', points: 50 }, { system: 'adf', points: 50 }, { system: 'adf', points: 50 }];
  assert.equal(checkRepairs(s, plan), null);
  makeRepairs(table([s], [89, 24, 62, 30]), s, plan);
  assert.equal(advOf(s).fire, true);
  assert.deepEqual(s.mounts.find((m) => m.type === 'torpedo'), { id: 'T', type: 'torpedo', ammo: 8, maxAmmo: 8, disabled: false });
  assert.equal(s.adf, 1);
  assert.deepEqual(repairable(s), { adf: 1, LB1: 1, fire: 1, combatControl: 1 });
});

test('points: no more than the DCR, no more blocks than damage, nothing that is not broken', () => {
  const s = ship('d', 'destroyer'); // DCR 75
  wreck(s, 60); // all 3 MR
  const mr = (...p) => p.map((points) => ({ system: 'mr', points }));
  assert.equal(checkRepairs(s, mr(25, 25, 25)), null);
  assert.match(checkRepairs(s, mr(30, 30, 30)), /only 75/);
  assert.match(checkRepairs(s, mr(10, 10, 10, 10)), /more repair attempts/);
  assert.match(checkRepairs(s, [{ system: 'fire', points: 5 }]), /nothing to repair/);
  assert.match(checkRepairs(s, mr(0)), /at least 1/);
});

test('hull repair restores 1d10, never past the original', () => {
  const s = ship('d', 'destroyer', 'A', { hull: 40 });
  makeRepairs(table([s], [50, 6]), s, [{ system: 'hull', points: 75 }]);
  assert.equal(s.hull, 46);
  makeRepairs(table([s], [50, 9]), s, [{ system: 'hull', points: 75 }]);
  assert.equal(s.hull, 50);
});

test('90 and up always fails; 99 and 00 end repairs to that system', () => {
  const s = ship('b', 'battleship');
  wreck(s, 53, 98);
  makeRepairs(table([s], [90, 99]), s, [{ system: 'adf', points: 100 }, { system: 'fire', points: 100 }]);
  assert.deepEqual([s.adf, advOf(s).fire], [0, true]);
  assert.deepEqual(repairable(s), { adf: 2 });
  makeRepairs(table([s], [100]), s, [{ system: 'adf', points: 100 }]);
  assert.deepEqual(repairable(s), {});
});

test('putting out a disastrous fire leaves the rest of its damage', () => {
  const s = ship('b', 'battleship');
  rollWeaponDamage(table([s], [100]), s, 'disruptorCannon');
  makeRepairs(table([s], [10]), s, [{ system: 'fire', points: 50 }]);
  assert.equal(advOf(s).fire, false);
  assert.deepEqual([s.adf, s.mr, advOf(s).combatControl, currentDcr(s)], [0, 0, true, 100]);
});

test('repaired defenses, damage control and power come back as they were', () => {
  const s = ship('f', 'frigate');
  s.defenses.icm = 3;
  wreck(s, 71, 81);
  const plan = ['icm', 'power'].map((system) => ({ system, points: 30 }));
  assert.equal(checkRepairs(s, plan), null);
  makeRepairs(table([s], [30, 30]), s, plan);
  assert.equal(s.defenses.icm, 3);
  assert.equal(advOf(s).power, false);
});
