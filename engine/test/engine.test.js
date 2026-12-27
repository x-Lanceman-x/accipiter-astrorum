import test from 'node:test';
import assert from 'node:assert/strict';
import * as kh from '../index.js';

const HULL = { reflectiveHull: true };
let n = 0;
function game(ships, { planets = [], dice = [], options = {}, ...def } = {}) {
  return kh.createGame({
    id: `test-${n++}`, victory: () => null, ...def,
    setup: () => ({ planets, ships: ships.map((s) => ({ name: s.id, defenses: HULL, ...s })) }),
  }, { seed: 7, dice, options });
}
const run = (state, ...actions) => {
  let events = [];
  for (const a of actions) { const r = kh.applyAction(state, a); state = r.state; events = events.concat(r.events); }
  return { state, events };
};
const END = { type: 'endMovement' };
const planet = [{ id: 'p', name: 'Planet', hex: '2020' }];
const idle = { id: 'far', side: 'B', cls: 'destroyer', hex: '5001', facing: 3 };

// --- worked examples from the book, printed pages 3 to 6 ---

test('p. 3: speed 5 with ADF 2 can move 3, 4, 5, 6 or 7, and 6 becomes the new speed', () => {
  const s = game([{ id: 'a', side: 'A', cls: 'battleship', hex: '1010', speed: 5 }, idle]);
  assert.deepEqual([...new Set(kh.reachable(s, 'a').map((r) => r.speed))].sort(), [3, 4, 5, 6, 7]);
  for (const bad of [2, 8]) assert.ok(kh.checkAction(s, { type: 'move', ship: 'a', steps: 'F'.repeat(bad) }));
  assert.equal(run(s, { type: 'move', ship: 'a', steps: 'FFFFFF' }).state.ships.a.speed, 6);
});

test('p. 3: a ship can stop only from a speed within its ADF, and does not move that turn', () => {
  const at = (speed) => game([{ id: 'a', side: 'A', cls: 'battleship', hex: '1010', speed }, idle]);
  assert.ok(kh.checkAction(at(3), { type: 'move', ship: 'a', steps: '' }));
  const r = run(at(2), { type: 'move', ship: 'a', steps: '', facing: 4 }).state.ships.a;
  assert.deepEqual([r.hex, r.speed, r.facing], ['1010', 0, 4]);
  assert.deepEqual([...new Set(kh.reachable(at(0), 'a').map((x) => x.speed))].sort(), [0, 1, 2]);
});

test('p. 3: the frigate at speed 7 and MR 3 makes its wide turn', () => {
  const s = game([{ id: 'f', side: 'A', cls: 'frigate', hex: '1010', facing: 1, speed: 7 }, idle]);
  const { state } = run(s, { type: 'move', ship: 'f', steps: 'FFFLFFLFLF' });
  const f = state.ships.f;
  // Three hexes, two, one and one, along courses each one hexside further left.
  let hex = kh.step('1010', 1, 3); hex = kh.step(hex, 0, 2); hex = kh.step(hex, 5, 1); hex = kh.step(hex, 4, 1);
  assert.deepEqual([f.hex, f.facing, f.speed, f.path.length], [hex, 4, 7, 8]);
  assert.ok(kh.checkAction(s, { type: 'move', ship: 'f', steps: 'FLFLFLFLFFF' }), 'a fourth turn');
  assert.ok(kh.checkAction(s, { type: 'move', ship: 'f', steps: 'FLLFFFFFF' }), 'two turns in one hex');
  assert.ok(kh.checkAction(s, { type: 'move', ship: 'f', steps: 'LFFFFFFF' }), 'a turn before moving');
});

test('p. 4: a clockwise orbit follows the diagram and closes in six turns', () => {
  const ring = [4, 5, 0, 1, 2, 3].map((d) => kh.neighbor('2020', d)); // start, then 1 to 5 in the diagram
  let s = game([{ id: 'a', side: 'A', cls: 'frigate', hex: ring[0], speed: 0 }, idle], { planets: planet });
  s = run(s, { type: 'orbit', ship: 'a', dir: 'cw' }).state;
  const seen = [s.ships.a.hex];
  for (let i = 0; i < 5; i++) { s = run(s, END, END).state; s = run(s, { type: 'orbit', ship: 'a' }).state; seen.push(s.ships.a.hex); }
  assert.deepEqual(seen, [...ring.slice(1), ring[0]]);
  s = run(s, END, END).state;
  assert.match(kh.checkAction(s, { type: 'orbit', ship: 'a', dir: 'ccw' }), /leave orbit/);
});

test('p. 4: the range in the diagram is five hexes', () => {
  assert.equal(kh.distance('1010', kh.step(kh.step('1010', 5, 4), 0, 1)), 5);
});

test('p. 4: the forward field of fire matches the shaded hexes', () => {
  const from = '1011';
  const lit = { center: [], side: [] };
  for (let c = 1; c < 30; c++) for (let r = 1; r < 30; r++) {
    const f = kh.forwardField(from, 0, kh.hexId(c, r));
    if (f) lit[f].push(kh.hexId(c, r));
  }
  assert.deepEqual(lit.center.slice(0, 6), ['1111', '1211', '1311', '1411', '1511', '1611']);
  assert.ok(['1110', '1510', '1112', '1512'].every((h) => lit.side.includes(h)));
  assert.ok(!lit.side.includes('1010') && !lit.side.includes('1012'), 'hexes beside the bow are outside it');
});

// Two ships ready for side A's offensive fire.
const duel = (a, b, extra = {}) => run(game([
  { id: 'a', side: 'A', cls: 'destroyer', hex: '1010', facing: 0, speed: 0, ...a },
  { id: 'b', side: 'B', cls: 'destroyer', hex: '1410', facing: 0, speed: 0, ...b }], extra), END).state;
const fire = (mount, more = {}) => ({ type: 'fire', shots: [{ ship: 'a', mount, target: 'b', ...more }] });
const shotOf = (r) => r.events.find((e) => e.type === 'shot');

test('pp. 4-5: aimed weapons are spent even when the target is already gone', () => {
  const s = duel({ weapons: { laserBattery: 2, torpedo: 2, rocketBattery: 1 } }, { hex: '1210', hull: 20 },
    { dice: [1, 5, 1, 5, 1, 4, 4, 4, 4] });
  const r = run(s, { type: 'fire', shots: ['LB1', 'LB2', 'T', 'RB'].map((mount) => ({ ship: 'a', mount, target: 'b' })) });
  assert.deepEqual(r.events.filter((e) => e.type === 'shot').map((e) => e.wasted), [false, false, false, true]);
  assert.deepEqual(r.state.ships.a.mounts.map((m) => m.ammo), [null, null, 1, 0]);
});

test('p. 5: 26 hits a reflective hull and misses a masking screen', () => {
  // The example quotes the table before range diffusion, so fire inside one hex.
  const open = run(duel({ weapons: { laserBattery: 1 } }, { hex: '1010' }, { dice: [26, 5] }), fire('LB1'));
  assert.deepEqual([shotOf(open).chance, shotOf(open).hit], [50, true]);
  let s = game([{ id: 'b', side: 'A', cls: 'destroyer', hex: '1010', defenses: { ...HULL, maskingScreen: 1 } },
    { id: 'a', side: 'B', cls: 'destroyer', hex: '1010', weapons: { laserBattery: 1 } }], { dice: [26] });
  s = run(s, { type: 'screens', raise: { b: 'maskingScreen' } }, END).state;
  assert.equal(s.phase, 'defensiveFire');
  const masked = run(s, fire('LB1'));
  assert.deepEqual([shotOf(masked).chance, shotOf(masked).hit], [10, false]);
});

test('p. 5: laser cannon, head-on at four hexes, needs 50', () => {
  const s = duel({ weapons: { laserCannon: 1 } }, {}, { dice: [50, 1, 1] });
  const shot = shotOf(run(s, fire('LC1')));
  assert.deepEqual([shot.range, shot.headOn, shot.chance, shot.hit], [4, true, 50, true]);
});

test('p. 5: 11 then 6 points destroy an assault scout with 15 hull points', () => {
  const s = duel({ weapons: { laserBattery: 1, rocketBattery: 1 } }, { cls: 'assaultScout', hex: '1210' }, { dice: [1, 5, 6, 1, 6] });
  const r = run(s, { type: 'fire', shots: [{ ship: 'a', mount: 'RB', target: 'b' }, { ship: 'a', mount: 'LB1', target: 'b' }] });
  assert.deepEqual(r.events.filter((e) => e.type === 'damage').map((e) => e.hull), [4, 0]);
  assert.equal(r.state.ships.b.status, 'destroyed');
});

test('p. 6: two interceptors bring a torpedo down from 70 to 50', () => {
  const s = duel({ weapons: { torpedo: 1 } }, { defenses: { ...HULL, icm: 4 } }, { dice: [50, 1, 1, 1, 1] });
  const asked = run(s, fire('T')).state;
  assert.deepEqual([kh.whoActs(asked), asked.reaction.maxIcm, asked.reaction.shot.chance], ['B', 4, 70]);
  const r = run(asked, { type: 'react', icm: 2 });
  assert.deepEqual([shotOf(r).chance, shotOf(r).hit, r.state.ships.b.defenses.icm], [50, true, 2]);
});

// --- rules without a worked example ---

test('5 always hits and 96 always misses', () => {
  assert.equal(shotOf(run(duel({ weapons: { laserBattery: 1 } }, { hex: '1910' }, { dice: [5, 1] }), fire('LB1'))).hit, true);
  assert.equal(shotOf(run(duel({ weapons: { torpedo: 1 } }, {}, { dice: [96] }), fire('T'))).hit, false);
});

test('defensive fire can use any hex a ship passed through, but not torpedoes', () => {
  let s = game([{ id: 'b', side: 'A', cls: 'destroyer', hex: '0110', speed: 20 },
    { id: 'a', side: 'B', cls: 'destroyer', hex: '1010', weapons: { laserBattery: 1, torpedo: 1 } }]);
  s = run(s, END).state;
  const options = kh.shotOptions(s, 'a', 'LB1', 'b');
  assert.equal(options.length, 18); // columns 02 to 19
  assert.deepEqual([options[0].hex, options[0].range], ['1010', 0]);
  assert.match(kh.checkAction(s, fire('T')), /own side/);
  const aimed = shotOf(run(s, fire('LB1', { at: 4 })));
  assert.deepEqual([aimed.hex, aimed.range], ['0510', 5]);
});

test('forward weapons in one hex: the mover always may, a defender only if it came from ahead', () => {
  const build = (mover, defenderFacing) => run(game([
    { id: 'm', side: 'A', cls: 'destroyer', hex: '0710', speed: 3, weapons: { laserCannon: 1 } },
    { id: 'd', side: 'B', cls: 'destroyer', hex: '1010', facing: defenderFacing, weapons: { laserCannon: 1 } }]), END).state;
  assert.equal(kh.shotOptions(build(0, 3), 'd', 'LC1', 'm')[0].range, 0);
  const behind = build(0, 0);
  assert.equal(behind.phase, 'offensiveFire', 'the defender has no shot at all');
  assert.equal(kh.shotOptions(behind, 'm', 'LC1', 'd')[0].chance, 70);
});

test('a planet blocks movement and any shot that must cross it', () => {
  const s = run(game([{ id: 'a', side: 'A', cls: 'destroyer', hex: '1820', weapons: { laserBattery: 1 } },
    { id: 'b', side: 'B', cls: 'destroyer', hex: '2220' }, { id: 'c', side: 'B', cls: 'destroyer', hex: '2121' }], { planets: planet }), END).state;
  assert.equal(kh.shotOptions(s, 'a', 'LB1', 'b').length, 0);
  assert.equal(kh.shotOptions(s, 'a', 'LB1', 'c').length, 1);
  const m = game([{ id: 'a', side: 'A', cls: 'destroyer', hex: '1820', speed: 3 }, idle], { planets: planet });
  assert.match(kh.checkAction(m, { type: 'move', ship: 'a', steps: 'FF' }), /planet/);
  assert.match(kh.checkAction(m, END), /planet/);
});

test('half laser damage rounds up, or down if the option says so', () => {
  for (const [laserHalfRounding, amount] of [['up', 4], ['down', 3]]) {
    let s = game([{ id: 'b', side: 'A', cls: 'destroyer', hex: '1010', defenses: { ...HULL, maskingScreen: 1 } },
      { id: 'a', side: 'B', cls: 'destroyer', hex: '1010', weapons: { laserBattery: 1 } }], { dice: [1, 7], options: { laserHalfRounding } });
    s = run(s, { type: 'screens', raise: { b: 'maskingScreen' } }, END).state;
    assert.equal(run(s, fire('LB1')).events.find((e) => e.type === 'damage').amount, amount);
  }
});

test('a screen weakens lasers fired out, and goes when the ship turns or changes speed', () => {
  const start = game([{ id: 'a', side: 'A', cls: 'destroyer', hex: '1010', speed: 2, weapons: { laserBattery: 1 }, defenses: { ...HULL, maskingScreen: 1 } },
    { id: 'b', side: 'B', cls: 'destroyer', hex: '1210' }]);
  const up = run(start, { type: 'screens', raise: { a: 'maskingScreen' } }).state;
  assert.equal(kh.shotOptions(run(up, END).state, 'a', 'LB1', 'b')[0].chance, 10);
  for (const steps of ['FFF', 'FFL']) assert.equal(run(up, { type: 'move', ship: 'a', steps }).state.ships.a.screen, null);
});

test('a screen raised in orbit lasts one full orbit', () => {
  let s = game([{ id: 'a', side: 'A', cls: 'spaceStation', hull: 25, hex: '2120', orbit: { planet: 'p', dir: 'cw' }, defenses: { ...HULL, maskingScreen: 1 } }, idle], { planets: planet });
  s = run(s, { type: 'screens', raise: { a: 'maskingScreen' } }).state;
  for (let i = 0; i < 5; i++) { assert.ok(s.ships.a.screen); s = run(s, END, END).state; }
  assert.equal(s.ships.a.hex, '2120');
  assert.equal(s.ships.a.screen, null);
});

test('evading costs a torpedo 5 per MR point and binds the next move', () => {
  const s = duel({ weapons: { torpedo: 1 } }, { cls: 'assaultScout' }, { dice: [99] });
  const r = run(s, fire('T'), { type: 'react', evade: true });
  assert.equal(shotOf(r).chance, 50);
  const move = (steps) => kh.checkAction(r.state, { type: 'move', ship: 'b', steps });
  assert.match(move('FFFF'), /every hex/);
  assert.match(move('FLFR'), /at least 4/);
  assert.equal(move('FLFRFLFRF'), null);
  assert.ok(kh.checkAction(r.state, END));
  assert.ok(kh.reachable(r.state, 'b').every((x) => x.speed >= 4 || x.left));
});

test('docking, protection while docked, and rearming after a full turn', () => {
  const base = { id: 's', side: 'A', cls: 'spaceStation', hull: 25, hex: '2120', orbit: { planet: 'p', dir: 'cw' } };
  let s = game([base, { id: 'a', side: 'A', cls: 'fighter', hex: '1620', speed: 5, facing: 0, weapons: { assaultRocket: 3 } }, idle], { planets: planet });
  s.ships.a.mounts[0].ammo = 0;
  // The station has already gone round to 2021.
  const dock = kh.reachable(s, 'a').filter((r) => r.dock.includes('s'));
  assert.ok(dock.length && dock.every((r) => r.speed <= 5 && r.hex === s.ships.s.hex));
  s = run(s, { ...dock[0].action, dock: 's' }, END, END).state;
  assert.equal(s.ships.a.mounts[0].ammo, 0);
  const r = run(s, END, END);
  assert.equal(r.state.ships.a.mounts[0].ammo, 3);
  assert.equal(r.state.ships.a.hex, r.state.ships.s.hex);
  assert.equal(r.state.ships.a.dockedTurns.s, 1);
});

test('fighters launch from where the carrier began, on its course, and carriers take only fighters', () => {
  const ships = [{ id: 'c', side: 'A', cls: 'assaultCarrier', hex: '1010', speed: 3, facing: 0 },
    { id: 'f', side: 'A', cls: 'fighter', docked: 'c' }, idle];
  let s = run(game(ships), { type: 'move', ship: 'c', steps: 'FFFF' }).state;
  assert.equal(s.ships.f.hex, '1410');
  assert.equal(kh.moveOrigin(s, 'f'), '1010');
  assert.ok(kh.checkAction(s, { type: 'move', ship: 'f', steps: 'FF', facing: 2 }));
  assert.equal(run(s, { type: 'move', ship: 'f', steps: 'FF' }).state.ships.f.hex, '1210');
  s = game(ships, { options: { launchSpeed: 'zero' } });
  assert.equal(kh.checkAction(s, { type: 'move', ship: 'f', steps: 'FF', facing: 2 }), null);
  assert.throws(() => game([ships[0], { id: 'x', side: 'A', cls: 'assaultScout', docked: 'c' }]), /cannot dock/);
});

test('a lost station takes half its hull points out of ships docked there', () => {
  const s = run(game([{ id: 'a', side: 'A', cls: 'destroyer', hex: '2320', facing: 3, weapons: { torpedo: 1, laserBattery: 1 } },
    { id: 's', side: 'B', cls: 'spaceStation', hull: 25, hex: '2120', orbit: { planet: 'p', dir: 'cw' } },
    { id: 'z', side: 'B', cls: 'frigate', docked: 's', defenses: { ...HULL, icm: 4 } },
    { id: 'q', side: 'B', cls: 'assaultScout', docked: 's' }], { planets: planet, dice: [1, 10, 10, 10, 10] }), END).state;
  assert.match(kh.checkAction(s, { type: 'fire', shots: [{ ship: 'a', mount: 'LB1', target: 'q' }] }), /while docked/);
  const { ships } = run(s, { type: 'fire', shots: [{ ship: 'a', mount: 'T', target: 's' }] }).state;
  assert.deepEqual([ships.s.status, ships.z.hull, ships.z.docked, ships.q.hull], ['destroyed', 27, null, 2]);
});

test('a rocket battery fires once a game turn, in either combat phase, while lasers fire in both', () => {
  let g = duel({ weapons: { rocketBattery: 4, laserBattery: 1 } }, { hex: '1210', weapons: { rocketBattery: 4 } }, { dice: Array(8).fill(99) });
  // B holds its rockets in A's half and may still use them in its own; A has used its one.
  assert.equal(g.phase, 'defensiveFire');
  g = run(g, { type: 'fire', shots: [] }, fire('RB'), END).state;
  assert.equal(g.phase, 'defensiveFire');
  assert.match(kh.checkAction(g, fire('RB')), /already fired/);
  g = run(g, fire('LB1')).state;
  const back = { type: 'fire', shots: [{ ship: 'b', mount: 'RB', target: 'a' }] };
  g = run(g, back, END).state;
  // A new turn: B may fire defensively, and then not in its own half.
  assert.deepEqual([g.turn, g.phase], [2, 'defensiveFire']);
  g = run(g, back, fire('RB'), END, fire('LB1')).state;
  assert.deepEqual([g.turn, g.phase], [3, 'movement']);
  for (const [rocketBatteryPer, count] of [['phase', 2], ['gameTurn', 1]]) {
    let s = duel({ weapons: { rocketBattery: 4 } }, { hex: '1210' }, { dice: [99, 99], options: { rocketBatteryPer } });
    s = run(s, fire('RB'), END).state;
    if (s.phase === 'defensiveFire') s = run(s, fire('RB')).state;
    assert.equal(4 - s.ships.a.mounts[0].ammo, count);
  }
});

test('add-on rules can replace damage, stats and phases', () => {
  let burned = 0;
  kh.registerRules(kh.extendRules(kh.basicRules, {
    id: 'house', sequence: ['screens', 'movement', 'burn', 'defensiveFire', 'offensiveFire'],
    phases: { burn: { side: 'active', enter() { burned++; return 'skip'; } } },
    stat: (state, ship, name) => ship[name] - (ship.data[name] || 0),
    applyHit(ctx, shot) { ctx.state.ships[shot.target].data.adf = 2; },
  }));
  const s = duel({ weapons: { laserBattery: 1 } }, {}, { rules: 'house', dice: [1] });
  const { state } = run(s, fire('LB1'));
  assert.equal(burned, 1);
  assert.deepEqual([state.ships.b.hull, Math.max(...kh.reachable(state, 'b').map((r) => r.speed))], [50, 1]);
});

test('random games stay legal, finish, replay exactly and never change an old state', () => {
  const ship = (id, side, cls, hex, extra) => ({ id, name: id, side, cls, hex, facing: side === 'A' ? 0 : 3, speed: 3,
    defenses: { ...HULL, icm: 2, maskingScreen: 1 }, weapons: { laserCannon: 1, laserBattery: 1, rocketBattery: 2, torpedo: 2 }, ...extra });
  const def = { id: 'fuzz', setup: () => ({ map: { cols: 26, rows: 20 }, planets: [{ id: 'p', name: 'P', hex: '1310' }], ships: [
    ship('a1', 'A', 'destroyer', '0508'), ship('a2', 'A', 'heavyCruiser', '0512', { speed: 1 }),
    ship('ac', 'A', 'assaultCarrier', '0410', { speed: 2 }), ship('af', 'A', 'fighter', undefined, { docked: 'ac', weapons: { assaultRocket: 3 } }),
    ship('b1', 'B', 'frigate', '2008'), ship('b2', 'B', 'assaultScout', '2012', { weapons: { assaultRocket: 4, laserBattery: 1 } }),
    ship('bs', 'B', 'spaceStation', '1410', { hull: 60, speed: 0, orbit: { planet: 'p', dir: 'ccw' }, weapons: { laserBattery: 2 } }),
    ship('b3', 'B', 'destroyer', undefined, { docked: 'bs' })] }) };
  let finished = 0;
  const kinds = new Set();
  for (let seed = 1; seed <= 25; seed++) {
    let r = seed * 7919;
    const pick = (list) => list[(r = (r * 48271) % 2147483647) % list.length];
    const chance = (p) => pick([...Array(100).keys()]) < p;
    const first = kh.createGame(def, { seed });
    let s = first;
    const log = [];
    for (let i = 0; i < 3000 && !s.winner; i++) {
      let action;
      if (s.reaction) action = { type: 'react', icm: chance(50) ? s.reaction.maxIcm : 0, evade: s.reaction.canEvade && chance(60) };
      else if (s.phase === 'screens') action = { type: 'screens', raise: chance(40) ? Object.fromEntries(Object.entries(kh.screenOptions(s)).map(([k, v]) => [k, v[0]])) : {} };
      else if (s.phase === 'movement') {
        const id = kh.movableShips(s)[0];
        const moves = id ? kh.reachable(s, id).filter((m) => !m.left) : [];
        const orbits = id ? kh.orbitOptions(s, id) : [];
        const docks = moves.filter((m) => m.dock.length);
        if (id && s.ships[id].docked && chance(50) || !id) action = END;
        else if (docks.length && chance(50)) { const m = pick(docks); action = { ...m.action, dock: m.dock[0] }; }
        else if (orbits.length && chance(30)) action = pick(orbits);
        else if (moves.length) action = pick(moves).action;
        else action = kh.reachable(s, id)[0]?.action || END;
        if (action === END && kh.checkAction(s, END)) {
          const other = kh.movableShips(s).find((x) => !s.ships[x].docked);
          action = kh.reachable(s, other)[0]?.action || kh.orbitOptions(s, other)[0];
        }
      } else action = { type: 'fire', shots: Object.values(Object.fromEntries(kh.allShots(s).map((o) => [o.ship + o.mount, o]))).map(({ ship: id, mount, target, at }) => ({ ship: id, mount, target, at })) };
      assert.equal(kh.checkAction(s, action), null, JSON.stringify(action));
      const before = JSON.stringify(s);
      const out = kh.applyAction(s, action);
      assert.equal(JSON.stringify(s), before);
      out.events.forEach((e) => kinds.add(e.type));
      log.push(action);
      s = JSON.parse(JSON.stringify(out.state));
      for (const x of Object.values(s.ships)) {
        if (x.status !== 'active') continue;
        assert.ok(x.hull > 0 && kh.onMap(s.map, x.hex) && x.hex !== '1310' && x.mounts.every((m) => m.ammo === null || m.ammo >= 0));
        if (x.docked) assert.equal(x.hex, s.ships[x.docked.host].hex);
      }
    }
    if (s.winner) finished++;
    let again = first;
    for (const a of log) again = kh.applyAction(again, a).state;
    assert.deepEqual(JSON.parse(JSON.stringify(again)), s);
  }
  assert.equal(finished, 25);
  for (const k of ['docked', 'screenDown', 'reactionNeeded', 'destroyed', 'gameOver']) assert.ok(kinds.has(k), `no ${k} event seen`);
});
