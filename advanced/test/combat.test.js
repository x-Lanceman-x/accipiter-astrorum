import test from 'node:test';
import assert from 'node:assert/strict';
import { ship } from './helpers.js';
import { COMBAT_TABLE } from '../tables.js';
import { defenseUsed, isHalved, weaponRange, checkIcm, icmHelpers, spendIcm, isHit, combatControlPenalty } from '../combat.js';
import { advOf } from '../ship.js';

const cruiser = (type) => ship('c', 'heavyCruiser', 'A', { screen: type && { type } });
const against = (weapon, target, attacker) => COMBAT_TABLE[weapon][defenseUsed(weapon, target, attacker)];

test('the best defense counts, unless one of them draws the weapon in (p. 11)', () => {
  assert.equal(against('laserCannon', cruiser('protonScreen')), 60); // reflective hull is better
  assert.equal(against('protonBattery', cruiser('protonScreen')), 25);
  assert.equal(against('electronBattery', cruiser('protonScreen')), 70); // drawn in, despite the hull
  assert.equal(against('protonBattery', cruiser('electronScreen')), 70);
  assert.equal(against('electronBattery', cruiser('electronScreen')), 25);
  assert.equal(against('disruptorCannon', cruiser('electronScreen')), 50);
  assert.equal(against('disruptorCannon', cruiser('stasisScreen')), 40);
  for (const [w, n] of [['torpedo', 75], ['mine', 80], ['seeker', 90]]) assert.equal(against(w, cruiser('stasisScreen')), n);
});

test('a ship with no defense at all uses the None column', () => {
  assert.equal(against('laserBattery', ship('f', 'freighter')), 65);
});

test('masking works on lasers in both directions, for full table effect', () => {
  const masked = ship('f', 'frigate', 'A', { screen: { type: 'maskingScreen' } });
  const plain = ship('d', 'destroyer', 'B');
  assert.equal(against('laserCannon', masked), 25);
  assert.equal(against('laserCannon', plain, masked), 25);
  assert.equal(against('electronBattery', plain, masked), 60);
});

test('which hits are halved', () => {
  assert.equal(isHalved('laserBattery', 'maskingScreen'), true);
  assert.equal(isHalved('laserCannon', 'maskingScreen'), true);
  assert.equal(isHalved('laserCannon', 'maskingScreen', { laserCannonHalvedByMask: false }), false);
  assert.equal(isHalved('protonBattery', 'protonScreen'), true);
  assert.equal(isHalved('electronBattery', 'electronScreen'), true);
  assert.equal(isHalved('protonBattery', 'maskingScreen'), false);
});

test('electron beam range is 12 and can be flipped to 10', () => {
  assert.equal(weaponRange('electronBattery'), 12);
  assert.equal(weaponRange('electronBattery', { electronBatteryRange: 10 }), 10);
  assert.equal(weaponRange('protonBattery', { electronBatteryRange: 10 }), 12);
});

test('p. 11 example: two destroyers cover an ore carrier in their hex', () => {
  const ore = ship('ore', 'freighter');
  const d1 = ship('d1', 'destroyer'), d2 = ship('d2', 'destroyer');
  const away = ship('away', 'destroyer', 'A', { hex: '1111' });
  const enemy = ship('enemy', 'destroyer', 'B');
  const state = { ships: { ore, d1, d2, away, enemy } };
  assert.deepEqual(icmHelpers(state, ore).map((s) => s.id), ['d1', 'd2']);
  assert.equal(checkIcm(state, ore, { d1: 5, d2: 1 }), null);
  assert.match(checkIcm(state, ore, { away: 1 }), /cannot launch/);
  assert.match(checkIcm(state, ore, { enemy: 1 }), /cannot launch/);
  assert.match(checkIcm(state, ore, { d1: 6 }), /that many/);
  assert.deepEqual(spendIcm(state, ore, 7), { d1: 5, d2: 2 });
  assert.equal(d2.defenses.icm, 3);
  advOf(d2).power = true;
  assert.deepEqual(icmHelpers(state, ore), []);
});

test('01-05 hits, 96-00 misses, whatever the chance', () => {
  assert.deepEqual([isHit(5, -40), isHit(6, -40), isHit(95, 120), isHit(96, 120), isHit(60, 60), isHit(61, 60)],
    [true, false, true, false, true, false]);
});

test('damaged combat control costs 10%', () => {
  const s = ship('d', 'destroyer');
  assert.equal(combatControlPenalty(s), 0);
  advOf(s).combatControl = true;
  assert.equal(combatControlPenalty(s), -10);
});
