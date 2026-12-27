import test from 'node:test';
import assert from 'node:assert/strict';
import {
  allShots, applyAction, checkAction, createGame, movableShips, orbitOptions, reachable, whoActs,
} from '../../engine/index.js';
import { distance } from '../../engine/hex.js';
import { fortressKdikit, STATION, victory } from '../scenario.js';

const FIGHTER = { cls: 'fighter', weapons: { assaultRocket: 3 }, defenses: { reflectiveHull: true } };
const CARRIER = { cls: 'assaultCarrier', weapons: { laserBattery: 2, rocketBattery: 6 }, defenses: { reflectiveHull: true, icm: 4 } };

// A small board with the scenario's carrier rules: a Sathar carrier with one fighter, and a UPF frigate far away.
function board({ carrier = {}, fighter = {}, extra = [], planets = [], options = {} } = {}) {
  return createGame({
    ...fortressKdikit,
    id: 'carrier-test',
    victory: () => null,
    setup: () => ({
      planets, data: {},
      ships: [
        { id: 'cv', name: 'Carrier', side: 'A', hex: '1020', facing: 0, speed: 0, ...CARRIER, ...carrier },
        { id: 'f', name: 'Fighter', side: 'A', hex: '1020', facing: 0, speed: 0, docked: 'cv', ...FIGHTER, ...fighter },
        { id: 'foe', name: 'Foe', side: 'B', cls: 'frigate', hex: '5005', facing: 0, speed: 0,
          weapons: { laserBattery: 1 }, defenses: { reflectiveHull: true } },
        ...extra,
      ],
    }),
  }, { seed: 1, options });
}

const NOTHING = {
  screens: { type: 'screens', raise: {} }, movement: { type: 'endMovement' },
  defensiveFire: { type: 'fire', shots: [] }, offensiveFire: { type: 'fire', shots: [] },
};
const step = (s) => applyAction(s, s.reaction ? { type: 'react', icm: 0, evade: false } : NOTHING[s.phase]).state;
/** Do nothing until `test` holds. */
function until(state, test) {
  for (let i = 0; i < 100; i += 1) {
    if (test(state)) return state;
    assert.ok(whoActs(state), 'game ended early');
    state = step(state);
  }
  throw new Error('never got there');
}
const moving = (side, turn) => (s) => s.phase === 'movement' && s.active === side && s.turn === turn;
const go = (state, action) => applyAction(state, action).state;
const rockets = (s, id = 'f') => s.ships[id].mounts.find((m) => m.type === 'assaultRocket');
const spend = (state, id = 'f', left = 0) => {
  const copy = structuredClone(state);
  rockets(copy, id).ammo = left;
  return copy;
};

test('fighters can launch on the first turn', () => {
  let s = until(board(), moving('A', 1));
  s = go(s, { type: 'move', ship: 'f', steps: 'FFFFF' });
  assert.equal(s.ships.f.hex, '1520');
  assert.equal(s.ships.f.docked, null);
});

test('fighters aboard travel with the carrier', () => {
  let s = until(board({ carrier: { speed: 4 } }), moving('A', 1));
  s = go(s, { type: 'move', ship: 'cv', steps: 'FFFF' });
  s = until(s, moving('B', 1));
  assert.equal(s.ships.f.hex, '1420');
  assert.equal(s.ships.f.docked.host, 'cv');
});

test('launch from a moving carrier starts at the carrier\'s speed and facing', () => {
  const s = until(board({ carrier: { speed: 8 } }), moving('A', 1));
  assert.equal(go(s, { type: 'move', ship: 'f', steps: 'F'.repeat(13) }).ships.f.hex, '2320');
  assert.ok(checkAction(s, { type: 'move', ship: 'f', steps: 'F'.repeat(14) }), '14 is too fast');
  assert.ok(checkAction(s, { type: 'move', ship: 'f', steps: 'FF' }), '2 is too slow');
  assert.ok(checkAction(s, { type: 'move', ship: 'f', steps: 'F'.repeat(8), facing: 3 }), 'no free turn');
});

test('launching after the carrier has moved still uses the hex it left', () => {
  let s = until(board({ carrier: { speed: 4 } }), moving('A', 1));
  s = go(s, { type: 'move', ship: 'cv', steps: 'FFFF' });
  s = go(s, { type: 'move', ship: 'f', steps: 'FFFFFF' });
  assert.equal(s.ships.f.hex, '1620');
});

test('option launchSpeed zero launches from a standstill', () => {
  const s = until(board({ carrier: { speed: 8 }, options: { launchSpeed: 'zero' } }), moving('A', 1));
  assert.ok(checkAction(s, { type: 'move', ship: 'f', steps: 'FFFFFF' }));
  assert.equal(checkAction(s, { type: 'move', ship: 'f', steps: 'FF', facing: 3 }), null);
});

const outside = { docked: undefined };

test('landing needs a stop in the carrier\'s hex', () => {
  const stopped = until(board({ fighter: { ...outside, speed: 5 } }), moving('A', 1));
  const s = go(stopped, { type: 'move', ship: 'f', steps: '', dock: 'cv' });
  assert.equal(until(s, moving('B', 1)).ships.f.docked.host, 'cv');
  const fast = until(board({ fighter: { ...outside, speed: 6 } }), moving('A', 1));
  assert.ok(checkAction(fast, { type: 'move', ship: 'f', steps: '', dock: 'cv' }), 'speed 6 cannot stop');
  const away = until(board({ fighter: { ...outside, hex: '1220', speed: 0 } }), moving('A', 1));
  assert.ok(checkAction(away, { type: 'move', ship: 'f', steps: '', dock: 'cv' }), 'wrong hex');
});

test('assault scouts and enemy fighters cannot use the carrier', () => {
  const s = until(board({ extra: [
    { id: 'scout', name: 'Scout', side: 'A', cls: 'assaultScout', hex: '1020', facing: 0, speed: 0, weapons: { assaultRocket: 4 }, defenses: { reflectiveHull: true } },
    { id: 'enemy', name: 'Enemy', side: 'B', hex: '1020', facing: 0, speed: 0, ...FIGHTER },
  ] }), moving('A', 1));
  assert.ok(checkAction(s, { type: 'move', ship: 'scout', steps: '', dock: 'cv' }));
  const b = until(s, moving('B', 1));
  assert.ok(checkAction(b, { type: 'move', ship: 'enemy', steps: '', dock: 'cv' }));
});

test('rearming takes one complete game turn aboard', () => {
  let s = spend(until(board({ fighter: outside }), moving('A', 1)));
  s = go(s, { type: 'move', ship: 'f', steps: '', dock: 'cv' });
  s = until(s, moving('A', 2));
  assert.equal(rockets(s).ammo, 0, 'the landing turn does not count');
  s = until(s, moving('B', 2));
  assert.equal(rockets(s).ammo, 0, 'half a turn is not enough');
  s = until(s, moving('A', 3));
  assert.equal(rockets(s).ammo, 3);
});

test('an attack on the base, even a miss, costs that turn of rearming', () => {
  const near = { hex: '1220' };
  let s = createGame({
    ...fortressKdikit, id: 'carrier-attacked', victory: () => null,
    setup: () => ({ planets: [], data: {}, ships: [
      { id: 'cv', name: 'Carrier', side: 'A', hex: '1020', facing: 0, speed: 0, ...CARRIER },
      { id: 'f', name: 'Fighter', side: 'A', hex: '1020', facing: 0, speed: 0, docked: 'cv', ...FIGHTER },
      { id: 'foe', name: 'Foe', side: 'B', cls: 'frigate', ...near, facing: 0, speed: 0, weapons: { laserBattery: 1 }, defenses: { reflectiveHull: true } },
    ] }),
  }, { seed: 1, options: { dice: [100] } });
  s = spend(until(s, (x) => x.phase === 'offensiveFire' && x.active === 'B' && x.turn === 1));
  const mount = s.ships.foe.mounts[0].id;
  s = go(s, { type: 'fire', shots: [{ ship: 'foe', mount, target: 'cv' }] });
  assert.equal(s.ships.cv.hull, 75, 'the shot missed');
  s = until(s, moving('A', 2));
  assert.equal(rockets(s).ammo, 0);
  s = until(s, moving('A', 3));
  assert.equal(rockets(s).ammo, 3, 'a quiet turn finishes the job');
});

test('fighters aboard cannot be targeted or fire', () => {
  let s = until(board({ extra: [{ id: 'near', name: 'Near', side: 'B', cls: 'frigate', hex: '1220', facing: 3, speed: 0,
    weapons: { laserBattery: 1 }, defenses: { reflectiveHull: true } }] }), (x) => x.phase === 'defensiveFire');
  const lb = s.ships.near.mounts[0].id;
  assert.ok(checkAction(s, { type: 'fire', shots: [{ ship: 'near', mount: lb, target: 'f' }] }));
  assert.equal(checkAction(s, { type: 'fire', shots: [{ ship: 'near', mount: lb, target: 'cv' }] }), null);
  s = until(s, (x) => x.phase === 'offensiveFire');
  assert.ok(checkAction(s, { type: 'fire', shots: [{ ship: 'f', mount: rockets(s).id, target: 'near' }] }));
});

test('fighters aboard are lost with their carrier', () => {
  const s0 = createGame({
    ...fortressKdikit, id: 'carrier-lost', victory: () => null,
    setup: () => ({ planets: [], data: {}, ships: [
      { id: 'cv', name: 'Carrier', side: 'A', hex: '1020', facing: 0, speed: 0, ...CARRIER },
      { id: 'f', name: 'Fighter', side: 'A', hex: '1020', facing: 0, speed: 0, docked: 'cv', ...FIGHTER },
      { id: 'foe', name: 'Foe', side: 'B', cls: 'frigate', hex: '1120', facing: 3, speed: 0, weapons: { laserBattery: 1 }, defenses: { reflectiveHull: true } },
    ] }),
  }, { seed: 1, options: { dice: [1, 5] } });
  const s = structuredClone(until(s0, (x) => x.phase === 'defensiveFire'));
  s.ships.cv.hull = 1;
  const after = go(s, { type: 'fire', shots: [{ ship: 'foe', mount: s.ships.foe.mounts[0].id, target: 'cv' }] });
  assert.equal(after.ships.cv.status, 'destroyed');
  assert.equal(after.ships.f.status, 'destroyed');
});

test('a fighter may fly into the base\'s hex and stop there, within its ADF', () => {
  const near = until(board({ carrier: { hex: '1520' }, fighter: { ...outside, speed: 5 } }), moving('A', 1));
  const s = go(near, { type: 'move', ship: 'f', steps: 'FFFFF', dock: 'cv' });
  assert.equal(s.ships.f.docked.host, 'cv');
  assert.equal(s.ships.f.speed, 0);
  const far = until(board({ carrier: { hex: '1620' }, fighter: { ...outside, speed: 6 } }), moving('A', 1));
  assert.ok(checkAction(far, { type: 'move', ship: 'f', steps: 'FFFFFF', dock: 'cv' }), '6 hexes is more than ADF 5');
});

test('Kdikit\'s fighters can launch, land on the orbiting station and rearm', () => {
  const id = 'upf-fighter-a';
  let s = until(createGame(fortressKdikit, { seed: 3 }), moving('B', 1));
  assert.equal(s.ships[id].docked.host, STATION);
  const out = reachable(s, id).find((m) => !m.left && distance(m.hex, s.ships[STATION].hex) === 2);
  s = go(s, out.action);
  assert.equal(s.ships[id].docked, null);
  assert.equal(s.ships['upf-fighter-b'].docked.host, STATION);
  s = spend(until(s, moving('B', 2)), id);
  const home = reachable(s, id).find((m) => m.dock.includes(STATION));
  assert.ok(home, 'can get back');
  s = go(s, { ...home.action, dock: STATION });
  s = until(s, moving('A', 4));
  assert.equal(rockets(s, id).ammo, 3);
});

// Rough play for both sides: approach, keep fighters aboard until rearmed, and fire every legal weapon.
function playOut(seed) {
  let x = seed;
  const pick = (list) => { x = (x * 48271) % 2147483647; return list[x % list.length]; };
  let s = createGame(fortressKdikit, { seed });
  const waiting = (id) => s.ships[id].docked && s.ships[id].mounts.some((m) => m.type === 'assaultRocket' && m.ammo < m.maxAmmo);
  let launched = 0;
  const act = (action) => { s = go(s, action); };
  for (let i = 0; i < 20000 && whoActs(s); i += 1) {
    if (s.reaction) act({ type: 'react', icm: Math.min(1, s.reaction.maxIcm), evade: false });
    else if (s.phase === 'movement') {
      const id = movableShips(s).find((k) => !waiting(k) && reachable(s, k).length);
      if (!id) {
        const orbit = movableShips(s).flatMap((k) => (waiting(k) ? [] : orbitOptions(s, k)))[0];
        act(orbit ?? { type: 'endMovement' });
        continue;
      }
      const any = reachable(s, id);
      const inside = any.filter((m) => !m.left);
      const slow = inside.filter((m) => m.speed <= 6);
      const all = [slow, inside, any].find((list) => list.length);
      const was = s.ships[id].docked;
      const homes = all.filter((m) => m.dock.length);
      // Ships close with the enemy; a fighter that has fired heads for its nearest base instead.
      const me = s.ships[id];
      const empty = me.cls === 'fighter' && rockets(s, id).ammo < 3;
      const goals = Object.values(s.ships).filter((t) => t.status === 'active'
        && (empty ? t.side === me.side && ['assaultCarrier', 'spaceStation'].includes(t.cls) : t.side !== me.side && !t.docked));
      const gap = (m) => (m.hex ? Math.min(99, ...goals.map((t) => distance(m.hex, t.hex))) : 99);
      const m = empty && homes.length ? pick(homes)
        : Array.from({ length: 12 }, () => pick(all)).reduce((a, b) => (gap(b) < gap(a) ? b : a));
      act(empty && m.dock.length ? { ...m.action, dock: m.dock[0] } : m.action);
      if (was && !s.ships[id].docked) launched += 1;
    } else if (s.phase.endsWith('Fire')) {
      const used = new Set();
      const shots = allShots(s).filter((o) => { const k = `${o.ship}/${o.mount}`; return !used.has(k) && used.add(k); })
        .map(({ ship, mount, target, at }) => ({ ship, mount, target, at }));
      act({ type: 'fire', shots: checkAction(s, { type: 'fire', shots }) ? [] : shots });
    } else act(NOTHING[s.phase]);
  }
  return { s, launched };
}

// Fighters rarely live to come home in this rough play; landing and rearming are covered above.
test('whole games run to a finish that matches the victory rule', () => {
  for (const seed of [11, 22, 33, 44, 55, 66]) {
    const { s, launched } = playOut(seed);
    assert.ok(s.winner, `seed ${seed} finished (turn ${s.turn})`);
    assert.equal(s.winner, victory(s).winner);
    assert.ok(launched > 0, `seed ${seed} launched fighters`);
  }
});
