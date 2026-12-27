import test from 'node:test';
import assert from 'node:assert/strict';
import { SATHAR, UPF } from '../roster.js';
import {
  checkSatharSetup, checkUpfSetup, EDGES, fortressKdikit, hexesFromEdge, setup, suggestedSathar, suggestedUpf, victory,
} from '../scenario.js';

const find = (id) => [...UPF, ...SATHAR].find((s) => s.id === id);

// Typed from the scanned page separately from roster.js:
// hull, ADF, MR, laser cannon, laser battery, torpedo, assault rocket, rocket battery, masking screen, ICM
const BOOK = {
  'admiral-clinton': [120, 2, 2, 0, 4, 8, 0, 10, 4, 9],
  'fortress-kdikit': [100, 0, 0, 0, 3, 0, 0, 12, 2, 8],
  'upf-fighter-a': [8, 5, 5, 0, 0, 0, 3, 0, 0, 0],
  'upf-fighter-b': [8, 5, 5, 0, 0, 0, 3, 0, 0, 0],
  'allison-may': [50, 3, 2, 1, 1, 0, 0, 4, 1, 2],
  driadia: [40, 3, 3, 1, 1, 2, 0, 0, 0, 2],
  dauntless: [15, 5, 4, 0, 1, 0, 4, 0, 0, 0],
  razor: [15, 5, 4, 0, 1, 0, 4, 0, 0, 0],
  infamous: [75, 2, 1, 0, 2, 0, 0, 6, 0, 4],
  'sathar-fighter-a': [8, 5, 5, 0, 0, 0, 3, 0, 0, 0],
  'sathar-fighter-b': [8, 5, 5, 0, 0, 0, 3, 0, 0, 0],
  'sathar-fighter-c': [8, 5, 5, 0, 0, 0, 3, 0, 0, 0],
  'sathar-fighter-d': [8, 5, 5, 0, 0, 0, 3, 0, 0, 0],
  'sathar-fighter-e': [8, 5, 5, 0, 0, 0, 3, 0, 0, 0],
  'star-scourge': [80, 1, 1, 1, 2, 4, 0, 4, 0, 6],
  vicious: [50, 3, 2, 1, 1, 2, 0, 0, 2, 0],
  pestilence: [50, 3, 2, 1, 0, 2, 0, 4, 2, 0],
  doomfist: [50, 3, 2, 1, 1, 2, 0, 0, 2, 0],
  stinger: [40, 3, 3, 1, 0, 1, 0, 4, 1, 2],
};

test('fleet lists match printed p. 9', () => {
  assert.deepEqual([...UPF, ...SATHAR].map((s) => s.id).sort(), Object.keys(BOOK).sort());
  for (const [id, row] of Object.entries(BOOK)) {
    const { hull, adf, mr, weapons: w, defenses: d } = find(id);
    assert.deepEqual([hull, adf, mr, w.laserCannon ?? 0, w.laserBattery ?? 0, w.torpedo ?? 0, w.assaultRocket ?? 0,
      w.rocketBattery ?? 0, d.maskingScreen ?? 0, d.icm ?? 0], row, id);
    assert.equal(d.reflectiveHull, true, id);
  }
});

test('suggested set-ups are legal on every edge', () => {
  assert.deepEqual(checkUpfSetup(suggestedUpf()), []);
  for (const edge of EDGES) assert.deepEqual(checkSatharSetup(suggestedSathar(edge)), [], edge);
});

test('planet must be 15 hexes from every edge', () => {
  assert.equal(hexesFromEdge('1616'), 15);
  for (const hex of ['1520', '4120', '2815', '2825']) {
    const upf = { ...suggestedUpf(), planet: hex };
    assert.match(checkUpfSetup(upf).join(' '), /15 hexes/, hex);
  }
  for (const hex of ['1616', '4024']) {
    assert.doesNotMatch(checkUpfSetup({ ...suggestedUpf(), planet: hex }).join(' '), /15 hexes/, hex);
  }
});

test('station must orbit the planet, and ships stay out of the planet hex', () => {
  const upf = suggestedUpf();
  upf.station.hex = '2520';
  upf.ships.razor.hex = upf.planet;
  const said = checkUpfSetup(upf).join(' ');
  assert.match(said, /next to the planet/);
  assert.match(said, /Razor cannot start/);
});

test('UPF ships may have different starting speeds', () => {
  const upf = suggestedUpf();
  upf.ships.razor.speed = 9;
  upf.ships.driadia.speed = 0;
  assert.deepEqual(checkUpfSetup(upf), []);
});

test('Sathar ships share one edge and one speed', () => {
  const sathar = suggestedSathar('left', 7);
  sathar.ships.stinger.hex = '5520';
  assert.match(checkSatharSetup(sathar).join(' '), /Stinger must start on the left edge/);
  const { ships } = setup({ sathar: suggestedSathar('left', 7) });
  const speeds = ships.filter((s) => s.side === 'A' && !s.docked).map((s) => s.speed);
  assert.deepEqual([...new Set(speeds)], [7]);
});

test('fighters begin aboard their bases; Sathar are side A', () => {
  const { ships } = setup();
  const hosts = ships.filter((s) => s.cls === 'fighter').map((s) => `${s.side}:${s.docked}`);
  assert.deepEqual(hosts, [...Array(5).fill('A:infamous'), ...Array(2).fill('B:fortress-kdikit')]);
  assert.equal(fortressKdikit.sides.A.name, 'Sathar');
});

const fleet = (...list) => ({
  ships: Object.fromEntries(list.map(([side, cls, status = 'active'], i) => [i, { side, cls, status }])),
});

test('victory: last fleet standing, with the station counted', () => {
  assert.equal(victory(fleet(['A', 'frigate'], ['B', 'spaceStation'])), null);
  assert.equal(victory(fleet(['A', 'frigate'], ['B', 'spaceStation', 'destroyed'])).winner, 'A');
  assert.equal(victory(fleet(['A', 'frigate', 'left'], ['B', 'spaceStation'])).winner, 'B');
});

test('victory: only fighters left is a draw', () => {
  assert.equal(victory(fleet(['A', 'fighter'], ['B', 'frigate', 'destroyed'])).winner, 'draw');
  assert.equal(victory(fleet(['A', 'fighter'], ['B', 'fighter'])), null);
  assert.equal(victory(fleet(['A', 'fighter'], ['A', 'frigate'], ['B', 'frigate', 'destroyed'])).winner, 'A');
  assert.equal(victory(fleet(['A', 'fighter', 'destroyed'], ['B', 'frigate', 'destroyed'])).winner, 'draw');
});
