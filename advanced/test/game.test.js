// The Advanced rules running inside the engine.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, applyAction, checkAction, whoActs, viewFor, allShots, orbitOptions, movableShips, shotOptions, neighbor } from '../../engine/index.js';
import { CLASSES, createAdvancedRules, laidBeforehand, legalMoves, moveRisk, repairable, screenOptions, dropHexes, eventsFor } from '../index.js';
import { registerRules } from '../../engine/index.js';

const spec = (id, cls, side, hex, facing, speed, over = {}) =>
  ({ id, name: id, cls, side, hex, facing, speed, weapons: CLASSES[cls]?.weapons, defenses: CLASSES[cls]?.defenses, ...over });

function game(ships, { planets = [], data = {}, dice = [], seed = 1, rules = 'advanced' } = {}) {
  let state = createGame({ id: 'test', name: 'test', rules, setup: () => ({ planets, ships, data }) }, { seed, dice });
  const g = {
    events: [],
    get state() { return state; },
    set dice(d) { state.dice = [...d]; },
    do(type, rest = {}) {
      const out = applyAction(state, { type, ...rest });
      state = out.state;
      g.events = out.events;
      return g;
    },
    /** Gives the least possible answer until the game reaches this phase for this side. */
    until(phase, active = state.active) {
      for (let i = 0; i < 200 && !(state.phase === phase && state.active === active && !state.reaction); i++) g.idle();
      return g;
    },
    idle() {
      if (state.reaction) return g.do('react', { icm: 0 });
      return g.do(...({ screens: ['screens'], seekers: ['seekers', { activate: [] }], movement: ['endMovement'],
        defensiveFire: ['fire', { shots: [] }], offensiveFire: ['fire', { shots: [] }], repairA: ['repair'], repairB: ['repair'] })[state.phase]);
    },
    ev: (type) => g.events.filter((e) => e.type === type),
  };
  return g;
}
const far = spec('far', 'freighter', 'B', '5035', 0, 0);

test('a hit goes through the damage table', () => {
  const g = game([spec('a', 'destroyer', 'A', '1010', 0, 0), spec('b', 'destroyer', 'B', '1310', 3, 0)]).until('offensiveFire', 'A');
  g.dice = [20, 53]; // hit; the drive is lost
  g.do('fire', { shots: [{ ship: 'a', mount: 'LC1', target: 'b' }] });
  assert.equal(g.state.ships.b.adf, 0);
  assert.equal(g.state.ships.b.hull, 50);
});

test('p. 13: a ship with no MR cannot change its facing, stopped, in orbit or docked', () => {
  const planets = [{ id: 'p', name: 'p', hex: '2010' }];
  const base = spec('base', 'spaceStation', 'A', '1910', 0, 0, { hull: 100, weapons: { laserBattery: 1 }, defenses: { reflectiveHull: true }, orbit: { planet: 'p', dir: 'cw' } });
  for (const over of [{}, { hex: '2110', orbit: { planet: 'p', dir: 'cw' } }, { docked: 'base' }]) {
    const at = (mr) => game([base, spec('a', 'frigate', 'A', '1010', 0, 0, { mr, ...over }), far], { planets }).until('movement', 'A').state;
    const facings = (s) => new Set(legalMoves(s, 'a').filter((m) => m.speed === 0).map((m) => m.facing)).size;
    const turn = { type: over.orbit ? 'orbit' : 'move', ship: 'a', facing: 3 };
    assert.equal(checkAction(at(1), turn), null);
    assert.equal(facings(at(1)), 6);
    assert.match(checkAction(at(0), turn), /no MR left/);
    assert.equal(facings(at(0)), 1);
    assert.equal(checkAction(at(0), { ...turn, facing: 0 }), null);
  }
});

test('proton beam: 60% less range, plus 10 on the table, attracted by an electron screen', () => {
  const g = game([spec('a', 'heavyCruiser', 'A', '1010', 0, 0), spec('b', 'heavyCruiser', 'B', '1610', 3, 0)]);
  const chance = () => shotOptions(g.state, 'a', 'PB1', 'b')[0].chance;
  g.until('offensiveFire', 'A');
  assert.equal(chance(), 30); // 60 - 6 x 5
  g.until('screens', 'B').do('screens', { raise: { b: 'electronScreen' } }).until('offensiveFire', 'A');
  assert.equal(chance(), 40); // 70 - 30
});

test('range 12 for electron beams, or 10 in a rule set with that option', () => {
  registerRules(createAdvancedRules({ id: 'advanced-eb10', electronBatteryRange: 10 }));
  for (const [rules, n] of [['advanced', 1], ['advanced-eb10', 0]]) {
    const g = game([spec('a', 'destroyer', 'A', '1010', 0, 0), spec('b', 'destroyer', 'B', '2210', 3, 0)], { rules });
    // Nothing reaches at 12 with the shorter range, so the engine passes the whole phase over.
    g.do('screens').do('endMovement');
    assert.equal(allShots(g.state).filter((s) => s.mount === 'EB1').length, n, rules);
  }
});

test('powered screens stay up through a turn; masking clouds do not', () => {
  const g = game([spec('l', 'lightCruiser', 'A', '1010', 0, 4), spec('f', 'frigate', 'A', '1020', 0, 4), far]);
  assert.deepEqual(screenOptions(g.state).l, { up: null, canRaise: ['electronScreen', 'stasisScreen'] });
  g.do('screens', { raise: { l: 'stasisScreen', f: 'maskingScreen' } });
  g.do('move', { ship: 'l', steps: 'FFLFF' }).do('move', { ship: 'f', steps: 'FFLFF' });
  assert.equal(g.state.ships.l.screen.type, 'stasisScreen');
  assert.equal(g.state.ships.f.screen, null);
  g.until('screens', 'B').until('screens', 'A').do('screens', { raise: { l: 'electronScreen' } });
  assert.equal(g.state.ships.l.screen.type, 'electronScreen'); // only one at a time
  assert.equal(g.state.ships.l.defenses.stasisScreen, true); // and it is not used up
});

test('ships in the same hex launch interceptors for each other, and the right ship pays', () => {
  const g = game([
    spec('a', 'destroyer', 'A', '1010', 0, 0),
    spec('ore', 'freighter', 'B', '1210', 0, 0), spec('d1', 'destroyer', 'B', '1210', 0, 0), spec('d2', 'destroyer', 'B', '1210', 0, 0),
  ]).until('offensiveFire', 'A');
  g.do('fire', { shots: [{ ship: 'a', mount: 'T', target: 'ore' }] });
  assert.equal(g.state.reaction.maxIcm, 10);
  assert.match(checkAction(g.state, { type: 'react', icm: { a: 1 } }), /cannot launch/);
  g.dice = [31]; // 50 - 20 = 30
  g.do('react', { icm: { d1: 1, d2: 1 } });
  assert.equal(g.ev('shot')[0].hit, false);
  assert.deepEqual(['d1', 'd2'].map((s) => g.state.ships[s].defenses.icm), [4, 4]);
  assert.ok(!g.state.ships.ore.defenses.icm);
});

test('mines go off after movement, before any shooting, and the target may use interceptors', () => {
  const data = laidBeforehand([{ side: 'B', kind: 'mine', hex: '1210' }]);
  const g = game([spec('a', 'destroyer', 'A', '1010', 0, 4), far], { data });
  assert.equal(viewFor(g.state, 'A').data.adv.mines.length, 0);
  g.do('screens').do('endMovement');
  assert.deepEqual([g.state.phase, whoActs(g.state), g.state.reaction.maxIcm], ['mines', 'A', 5]);
  g.dice = [60, 40, 1, 1, 1];
  g.do('react', { icm: 0 });
  assert.equal(g.state.ships.a.hull, 42);
  assert.equal(g.state.data.adv.mines.length, 0);
});

test('a minelayer lays mines along its path; the enemy is not told', () => {
  const g = game([spec('m', 'minelayer', 'A', '1010', 0, 3), far]);
  g.until('movement').do('move', { ship: 'm', steps: 'FFF' });
  assert.deepEqual(dropHexes(g.state.ships.m), ['1010', '1110', '1210', '1310']);
  const before = JSON.stringify(viewFor(g.state, 'B'));
  g.do('place', { ship: 'm', items: [{ kind: 'mine', hex: '1110' }, { kind: 'seeker', hex: '1210' }] });
  assert.equal(JSON.stringify(viewFor(g.state, 'B')), before);
  assert.deepEqual(eventsFor(g.events, 'B'), []);
  assert.equal(viewFor(g.state, 'A').data.adv.mines.length, 1);
});

test('a waiting seeker gives its owner a choice each turn, and cannot be seen by the other side', () => {
  const data = laidBeforehand([{ side: 'A', kind: 'seeker', hex: '2020' }]);
  const g = game([spec('a', 'destroyer', 'A', '0505', 0, 0), spec('b', 'freighter', 'B', '2220', 0, 0)], { data }).do('screens');
  assert.equal(g.state.phase, 'seekers');
  const seen = viewFor(g.state, 'B');
  assert.deepEqual([seen.phase, seen.data.adv.seekers], ['screens', []]);
  assert.ok(!eventsFor(g.events, 'B').some((e) => e.phase === 'seekers'));
  g.dice = [75, 45, 2, 2, 2, 2, 2]; // hit; 45 - 20 = 25
  g.do('seekers', { activate: [g.state.data.adv.seekers[0].id] });
  assert.equal(g.state.ships.b.hull, 65);
  assert.equal(g.state.phase, 'movement');
});

test('a ship that runs into an active seeker is attacked once movement is over', () => {
  const g = game([spec('a', 'freighter', 'A', '1010', 0, 3), far, spec('far2', 'freighter', 'A', '5030', 0, 0)], {
    data: { adv: { ...laidBeforehand([{ side: 'B', kind: 'seeker', hex: '1210' }]).adv } } });
  g.until('movement');
  g.state.data.adv.seekers[0].active = true;
  g.dice = [70, 40, 1, 1, 1, 1, 1];
  g.do('move', { ship: 'a', steps: 'FFF' });
  assert.equal(g.state.ships.a.hull, 75);
  g.do('endMovement');
  assert.equal(g.state.ships.a.hull, 70);
});

test('gravity bends the path the engine plans and flies, once per pass', () => {
  const P = '2020', planets = [{ id: 'p', name: 'P', hex: P }];
  const start = neighbor(neighbor(P, 2), 3);
  const go = (steps) => {
    const g = game([spec('a', 'frigate', 'A', start, 0, 4), far], { planets }).until('movement').do('move', { ship: 'a', steps });
    return g.state.ships.a.path.map((p) => p.facing);
  };
  assert.deepEqual(go('FFFF'), [0, 0, 5, 5, 5]);
  assert.deepEqual(go('FFRFF'), [0, 0, 0, 0, 0]);
  const g = game([spec('a', 'frigate', 'A', start, 0, 2), far], { planets }).until('movement').do('move', { ship: 'a', steps: 'FF' });
  g.until('movement', 'B').until('movement', 'A').do('move', { ship: 'a', steps: 'FF' });
  assert.deepEqual(g.state.ships.a.path.map((p) => p.facing), [5, 5, 5]); // remembered from last turn
});

test('flying straight at a planet: legalMoves warns, and the ship is lost', () => {
  const planets = [{ id: 'p', name: 'P', hex: '2020' }];
  const g = game([spec('a', 'frigate', 'A', '1720', 0, 3), spec('a2', 'frigate', 'A', '0505', 0, 0), far], { planets }).until('movement');
  const move = { type: 'move', ship: 'a', steps: 'FFRF' };
  assert.equal(moveRisk(g.state, move).crashes, true);
  assert.ok(legalMoves(g.state, 'a').some((m) => !m.crashes));
  g.do('move', move);
  assert.equal(g.state.ships.a.status, 'destroyed');
});

test('ships may leave the map and come back', () => {
  const g = game([spec('a', 'frigate', 'A', '5505', 0, 2), far]).until('movement').do('move', { ship: 'a', steps: 'FF' });
  assert.equal(g.state.ships.a.status, 'active');
  assert.equal(g.state.ships.a.hex, '5705');
  // 15 hexes out is the end of the road, and a ship its scenario lets go is gone at the edge itself.
  const run = (hex, data) => game([spec('a', 'frigate', 'A', hex, 0, 2), spec('a2', 'frigate', 'A', '0505', 0, 0), far], { data }).until('movement').do('move', { ship: 'a', steps: 'FF' }).state.ships.a;
  assert.equal(run('6905').status, 'left');
  const gone = run('5505', laidBeforehand([], ['a']));
  assert.deepEqual([gone.status, gone.hex, gone.facing], ['left', '5505', 0]);
});

test('p. 13 example in play: accelerating by 3 and turning once with 32 of 50 gone', () => {
  for (const [roll, status] of [[28, 'destroyed'], [29, 'active']]) {
    const g = game([spec('a', 'destroyer', 'A', '1010', 0, 2), spec('a2', 'fighter', 'A', '0505', 0, 0), far]).until('movement');
    g.state.ships.a.hull = 18;
    const move = { ship: 'a', steps: 'FFFFFL' };
    assert.equal(moveRisk(g.state, { type: 'move', ...move }).breakChance, 28);
    g.dice = [roll];
    g.do('move', move);
    assert.equal(g.state.ships.a.status, status);
  }
});

test('navigation damage: 1d10 picks a side, and the ship turns that way in each hex until its MR is gone', () => {
  const g = game([spec('a', 'destroyer', 'A', '2020', 0, 5), far]);
  g.state.ships.a.data.adv.navigation = true;
  g.dice = [6];
  g.do('screens');
  assert.match(checkAction(g.state, { type: 'move', ship: 'a', steps: 'FFFFF' }), /must turn right/);
  const moves = legalMoves(g.state, 'a');
  assert.deepEqual(moves.map((m) => m.action.steps), ['FRFR', 'FRFRFR', 'FRFRFRF', 'FRFRFRFF', 'FRFRFRFFF', 'FRFRFRFFFF', 'FRFRFRFFFFF']);
  g.do('endMovement'); // no orders: it still flies the forced course
  assert.equal(g.state.ships.a.path.length, 6);
  assert.equal(g.state.ships.a.facing, 3);
  const still = game([spec('a', 'destroyer', 'A', '2020', 0, 0), far]);
  still.state.ships.a.data.adv.navigation = true;
  still.dice = [6];
  still.do('screens');
  assert.equal(checkAction(still.state, { type: 'move', ship: 'a', steps: '', facing: 2 }), null); // stopped ships ignore it
});

test('fire burns at the start of the enemy combat phase', () => {
  const g = game([spec('a', 'freighter', 'A', '1010', 0, 0), spec('b', 'freighter', 'B', '5010', 0, 0)]);
  g.state.ships.b.data.adv.fire = true;
  g.dice = [15, 7];
  g.until('movement').do('endMovement');
  assert.equal(g.state.ships.b.hull, 68);
});

test('the repair turn comes after three turns, both sides plan before any dice', () => {
  const g = game([spec('a', 'destroyer', 'A', '1010', 0, 0), spec('b', 'destroyer', 'B', '5010', 0, 0)]);
  Object.assign(g.state.ships.a, { hull: 40 });
  Object.assign(g.state.ships.b, { mr: 1 });
  g.until('repairA', 'B');
  assert.equal(g.state.turn, 3);
  assert.equal(whoActs(g.state), 'A');
  g.do('repair', { plans: { a: [{ system: 'hull', points: 75 }] } });
  assert.equal(whoActs(g.state), 'B');
  assert.equal(viewFor(g.state, 'B').data.adv.plans.A, undefined);
  assert.equal(g.state.ships.a.hull, 40);
  assert.deepEqual(repairable(g.state.ships.b), { mr: 2 });
  g.dice = [75, 8, 40, 41];
  g.do('repair', { plans: { b: [{ system: 'mr', points: 35 }, { system: 'mr', points: 40 }] } });
  assert.deepEqual([g.state.ships.a.hull, g.state.ships.b.mr, g.state.turn], [48, 1, 4]);
});

test('Basic games are untouched by loading this module', () => {
  const s = game([spec('a', 'frigate', 'A', '1010', 0, 0, { weapons: { torpedo: 1 } }), spec('b', 'frigate', 'B', '1210', 3, 0, { weapons: { torpedo: 1 } })], { rules: 'basic' });
  s.until('offensiveFire', 'A');
  assert.equal(shotOptions(s.state, 'a', 'T', 'b')[0].chance, 70);
  assert.equal(s.state.ships.a.adf, 3);
});

test('whole games of random legal play never break the rules or the records', { timeout: 60000 }, () => {
  const kinds = Object.keys(CLASSES);
  const seenEffects = new Map();
  for (let seed = 1; seed <= 12; seed++) {
    let r = seed * 7919;
    const rnd = (n) => { r = (r * 48271) % 2147483647; return r % n; };
    const any = (list) => list[rnd(list.length)];
    const ships = [];
    for (let i = 0; i < 6; i++) {
      const side = i % 2 ? 'B' : 'A';
      ships.push(spec(`s${i}`, i < 2 ? 'minelayer' : any(kinds), side, side === 'A' ? `2${rnd(3)}1${rnd(9)}` : `3${rnd(3)}1${rnd(9)}`, side === 'A' ? 0 : 3, rnd(4)));
    }
    ships.push(spec('base', 'spaceStation', 'B', '3020', 0, 0, {
      hull: 140, orbit: { planet: 'p', dir: 'cw' }, weapons: { laserBattery: 2, rocketBattery: 8 }, defenses: { reflectiveHull: true, maskingScreen: 2, icm: 10 } }));
    let state = createGame({ id: 'random', name: 'random', rules: 'advanced',
      setup: () => ({ planets: [{ id: 'p', name: 'P', hex: '2920' }], ships }) }, { seed });
    const go = (action) => {
      const side = whoActs(state);
      // A player must be able to decide from its own view alone.
      assert.equal(checkAction(viewFor(state, side), action), checkAction(state, action));
      const out = applyAction(state, action);
      for (const e of out.events) if (e.type === 'damageRoll') seenEffects.set(e.effect, (seenEffects.get(e.effect) ?? 0) + 1);
      state = out.state;
    };
    while (!state.winner && state.turn <= 12) {
      const mine = Object.values(state.ships).filter((s) => s.status === 'active' && s.side === whoActs(state));
      if (state.reaction) go({ type: 'react', icm: rnd(state.reaction.maxIcm + 1) });
      else if (state.phase === 'screens') {
        const raise = {};
        for (const [id, o] of Object.entries(screenOptions(state))) if (o.canRaise.length && rnd(2)) raise[id] = any(o.canRaise);
        go({ type: 'screens', raise });
      } else if (state.phase === 'seekers') {
        go({ type: 'seekers', activate: state.data.adv.seekers.filter((s) => s.side === state.active && !s.active && rnd(2)).map((s) => s.id) });
      } else if (state.phase === 'movement') {
        for (const id of movableShips(state)) {
          if (!movableShips(state).includes(id)) continue;
          const legal = legalMoves(state, id);
          const safe = legal.filter((m) => !m.crashes);
          const slow = safe.filter((m) => m.speed <= 6); // keeps the search small and the ships in range
          const moves = slow.length ? slow : safe;
          const orbits = orbitOptions(state, id);
          if (orbits.length && rnd(3) === 0) go(any(orbits));
          else if (moves.length) go(any(moves).action);
          // Every course may end in the planet. The player still has to order one of them.
          else if (orbits.length || legal.length) go(orbits.length ? any(orbits) : any(legal).action);
          const s = state.ships[id];
          const m = s.status === 'active' && s.mounts.find((x) => (x.type === 'mine' || x.type === 'seeker') && x.ammo);
          if (m) {
            const item = { type: 'place', ship: id, items: [{ kind: m.type, hex: any(dropHexes(s)) }] };
            if (!checkAction(state, item)) go(item);
          }
        }
        if (state.winner) break;
        const stuck = checkAction(state, { type: 'endMovement' });
        assert.equal(stuck, null, stuck);
        go({ type: 'endMovement' });
      } else if (state.phase.startsWith('repair')) {
        const plans = {};
        for (const s of mine) {
          const systems = Object.keys(repairable(s));
          if (systems.length) plans[s.id] = [{ system: any(systems), points: 15 }];
        }
        go({ type: 'repair', plans });
      } else {
        const used = new Set();
        const shots = allShots(state).filter((s) => !used.has(s.ship + s.mount) && used.add(s.ship + s.mount)).map(({ ship, mount, target }) => ({ ship, mount, target }));
        go({ type: 'fire', shots });
      }
      for (const s of Object.values(state.ships)) {
        assert.ok(s.adf >= 0 && s.mr >= 0 && s.hull >= 0 && s.hull <= s.maxHull);
        assert.ok(!(s.defenses.icm < 0));
        assert.equal(s.data.adv?.aside, undefined);
      }
    }
  }
  if (process.env.SHOW) console.log(seenEffects);
  for (const e of ['hull', 'adf', 'mr', 'weapon', 'defense', 'power', 'combatControl', 'navigation', 'fire', 'damageControl']) assert.ok(seenEffects.has(e), e);
});
