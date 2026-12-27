import test from 'node:test';
import assert from 'node:assert/strict';
import { applyAction, createGame, viewFor, whoActs } from '../../engine/index.js';
import { shipOrder, worth } from '../ai.js';
import { fortressKdikit, STATION } from '../scenario.js';

const IDLE = { screens: { type: 'screens', raise: {} }, movement: { type: 'endMovement' }, defensiveFire: { type: 'fire', shots: [] }, offensiveFire: { type: 'fire', shots: [] } };

/** A quiet board: one base, one spent fighter out in space, and a distant enemy. Returns turns until rearmed, or null. */
function flyHome({ base, fighter, limit = 16 }) {
  const side = base.side;
  let s = createGame({
    ...fortressKdikit, id: 'home', victory: () => null,
    setup: () => ({ planets: [{ id: 'p', name: 'P', hex: '2820' }], data: {}, ships: [
      { facing: 0, speed: 0, defenses: { reflectiveHull: true }, weapons: { laserBattery: 1 }, name: 'Base', ...base },
      { id: 'f', name: 'F', side, cls: 'fighter', weapons: { assaultRocket: 3 }, defenses: { reflectiveHull: true }, ...fighter },
      { id: 'foe', name: 'Foe', side: side === 'A' ? 'B' : 'A', cls: 'frigate', hex: '5538', facing: 3, speed: 0, weapons: { laserBattery: 1 }, defenses: { reflectiveHull: true } },
    ] }),
  }, { seed: 1 });
  s = structuredClone(s);
  s.ships.f.mounts[0].ammo = 0;
  while (s.turn <= limit) {
    if (s.ships.f.docked && s.ships.f.mounts[0].ammo === 3) return s.turn;
    let action = IDLE[s.phase];
    if (s.phase === 'movement' && whoActs(s) === side) {
      const view = viewFor(s, side); const before = JSON.stringify(view);
      for (const id of [base.id, 'f']) {
        const o = shipOrder(view, id);
        if (o && o !== 'stay') { action = o; break; }
      }
      assert.equal(JSON.stringify(view), before, 'must not change the state');
    }
    s = applyAction(s, action).state;
  }
  return null;
}

test('spent fighters fly home, land and rearm at the orbiting station', () => {
  const base = { id: STATION, side: 'B', cls: 'spaceStation', hex: '2720', orbit: { planet: 'p', dir: 'cw' }, hull: 100 };
  for (const [hex, facing, speed] of [['2010', 0, 4], ['1025', 3, 7], ['4030', 2, 9], ['2718', 1, 5], ['3510', 5, 6]]) {
    assert.ok(flyHome({ base, fighter: { hex, facing, speed } }), `from ${hex}`);
  }
});

test('spent fighters fly home, land and rearm on a carrier under way', () => {
  for (const speed of [0, 3, 6]) {
    const base = { id: 'cv', side: 'A', cls: 'assaultCarrier', hex: '0820', facing: 0, speed };
    for (const [hex, facing, v] of [['2010', 0, 4], ['1025', 3, 7], ['3005', 2, 9]]) {
      assert.ok(flyHome({ base, fighter: { hex, facing, speed: v } }), `carrier speed ${speed}, fighter from ${hex}`);
    }
  }
});

test('fighters wait aboard until rearmed and until an enemy is near', () => {
  const start = createGame(fortressKdikit, { seed: 1 });
  let s = start;
  while (s.phase !== 'movement') s = applyAction(s, IDLE[s.phase]).state;
  assert.equal(shipOrder(s, 'sathar-fighter-a'), 'stay', 'no enemy near');
  const near = structuredClone(s);
  near.ships.razor.hex = '1020';
  assert.equal(shipOrder(near, 'sathar-fighter-a'), null, 'free to launch');
  near.ships['sathar-fighter-a'].mounts[0].ammo = 1;
  assert.equal(shipOrder(near, 'sathar-fighter-a'), 'stay', 'still rearming');
});

test('a base with fighters rearming aboard is a better target', () => {
  const s = structuredClone(createGame(fortressKdikit, { seed: 1 }));
  const me = s.ships.razor; const carrier = s.ships.infamous;
  const calm = worth(s, me, carrier);
  s.ships['sathar-fighter-a'].mounts[0].ammo = 0;
  assert.ok(worth(s, me, carrier) > calm);
});
