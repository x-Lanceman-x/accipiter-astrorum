import test from 'node:test';
import assert from 'node:assert/strict';
import { applyAction, createGame, viewFor, whoActs, checkAction } from '../js/rules.js';
import { computerPlayer, fortressArrival } from '../js/ai.js';
import { BATTLES } from '../js/battles.js';
import { checkSatharSetup, fortressKdikit } from '../js/fortress.js';

test('every battle names what the start screen shows', () => {
  for (const b of Object.values(BATTLES)) for (const k of ['scenario', 'title', 'text', 'sides', 'place', 'art']) assert.ok(b[k], `${b.title} ${k}`);
});

test('the computer brings the Sathar in on a legal edge', () => {
  for (const planet of ['1620', '2820', '4020']) for (const level of ['cadet', 'captain', 'admiral']) assert.deepEqual(checkSatharSetup(fortressArrival(planet, level)), []);
});

test('the computer takes the orbit when that is the only way past a planet', () => {
  let s = createGame({ ...fortressKdikit, id: 'fortress-kdikit', setup: () => ({ planets: [{ id: 'p', name: 'P', hex: '2820' }], data: {}, ships: [
    { id: 'cv', name: 'CV', side: 'A', cls: 'assaultCarrier', hex: '2821', facing: 5, speed: 6, weapons: { laserBattery: 1 }, defenses: { reflectiveHull: true } },
    { id: 'foe', name: 'Foe', side: 'B', cls: 'frigate', hex: '5005', facing: 0, speed: 0, weapons: { laserBattery: 1 }, defenses: { reflectiveHull: true } }] }) }, { seed: 1 });
  if (s.phase === 'screens') s = applyAction(s, { type: 'screens', raise: {} }).state;
  const a = computerPlayer('captain').decide(viewFor(s, 'A'), 'A');
  assert.equal(a.type, 'orbit'); assert.equal(checkAction(s, a), null);
});

test('computer against computer plays Fortress Kdikit to a winner', () => {
  let s = createGame(fortressKdikit, { seed: 5 }); const p = { A: computerPlayer('cadet'), B: computerPlayer('cadet') };
  for (let side, i = 0; (side = whoActs(s)) && i < 5000; i++) s = applyAction(s, p[side].decide(viewFor(s, side), side)).state;
  assert.ok(s.winner);
});
