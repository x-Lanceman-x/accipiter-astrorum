// The Basic game: data tables and the rules that an extra rule set may replace.
// Page numbers are the printed ones in the Knight Hawks tactical manual.
import { onMap } from './hex.js';
import * as mv from './movement.js';
import * as cb from './combat.js';

export const basicRules = {
  id: 'basic',
  sequence: ['screens', 'movement', 'defensiveFire', 'offensiveFire'],

  // Ranges and damage: p. 6.
  weapons: {
    laserCannon: { name: 'laser cannon', abbr: 'LC', range: 10, forward: true, diffusion: true, laser: true, damage: { dice: 2, plus: 0 } },
    laserBattery: { name: 'laser battery', abbr: 'LB', range: 9, diffusion: true, laser: true, battery: true, damage: { dice: 1, plus: 0 } },
    torpedo: { name: 'torpedo', abbr: 'T', range: 4, movingOnly: true, limited: true, evadable: true, damage: { dice: 4, plus: 0 } },
    assaultRocket: { name: 'assault rocket', abbr: 'AR', range: 4, forward: true, movingOnly: true, limited: true, damage: { dice: 2, plus: 4 } },
    rocketBattery: { name: 'rocket battery', abbr: 'RB', range: 3, limited: true, battery: true, damage: { dice: 2, plus: 0 } },
  },

  // Percent to hit against each defence, change per interceptor, and defences that halve damage: p. 6.
  combatTable: {
    laserCannon: { reflectiveHull: 60, maskingScreen: 20, icm: 0, halved: ['maskingScreen'] },
    laserBattery: { reflectiveHull: 50, maskingScreen: 10, icm: 0, halved: ['maskingScreen'] },
    torpedo: { reflectiveHull: 70, maskingScreen: 70, icm: -10, halved: [] },
    assaultRocket: { reflectiveHull: 60, maskingScreen: 60, icm: -5, halved: [] },
    rocketBattery: { reflectiveHull: 40, maskingScreen: 40, icm: -3, halved: [] },
  },
  screenTypes: ['maskingScreen'],

  // Class figures: pp. 7-8. Weapons and defences are set for each ship by the scenario.
  classes: {
    fighter: { name: 'fighter', hull: 8, adf: 5, mr: 5, evades: true, safeWhenDocked: true, rearmsAt: ['spaceStation', 'assaultCarrier'] },
    assaultScout: { name: 'assault scout', hull: 15, adf: 5, mr: 4, evades: true, safeWhenDocked: true, rearmsAt: ['spaceStation'] },
    frigate: { name: 'frigate', hull: 40, adf: 3, mr: 3 },
    destroyer: { name: 'destroyer', hull: 50, adf: 3, mr: 2 },
    heavyCruiser: { name: 'heavy cruiser', hull: 80, adf: 1, mr: 1 },
    battleship: { name: 'battleship', hull: 120, adf: 2, mr: 2 },
    assaultCarrier: { name: 'assault carrier', hull: 75, adf: 2, mr: 1, hosts: ['fighter'], capacity: 10 },
    spaceStation: { name: 'space station', adf: 0, mr: 0, station: true, hosts: 'any' },
  },

  // --- movement ---
  planetHex: 'blocked',
  onMap: (state, hex) => onMap(state.map, hex),
  /** ADF or MR as it stands now. */
  stat: (state, ship, name) => ship[name],
  /** Facing after entering a hex, before the ship's own turn. */
  facingOnEntry: (state, ship, from, toHex) => from.facing,
  /** Called for each hex entered: step = { from, to, facing, index }. */
  enterHex(ctx, ship, step) {},
  leaveMap(ctx, ship) {
    ship.status = 'left';
    ctx.emit({ type: 'leftMap', ship: ship.id });
    for (const s of Object.values(ctx.state.ships)) {
      if (mv.isActive(s) && s.docked?.host === ship.id) ctx.rules.leaveMap(ctx, s);
    }
  },
  /** A ship with no legal move and a planet dead ahead. */
  crash: (ctx, ship) => ctx.destroy(ship, 'crashed into a planet'),

  // --- combat ---
  /** Which defence the shot is resolved against: { type, value, halved }. */
  defenseFor(state, shot) {
    const row = this.combatTable[shot.weapon];
    const shooter = state.ships[shot.ship], target = state.ships[shot.target];
    const types = [];
    if (target.defenses.reflectiveHull) types.push('reflectiveHull');
    if (target.screen) types.push(target.screen.type);
    // A laser fired out of a masking screen is treated as if the target were masked.
    if (this.weapons[shot.weapon].laser && shooter.screen?.type === 'maskingScreen') types.push('maskingScreen');
    if (!types.length) types.push('none');
    return types.map((type) => ({ type, value: row[type], halved: row.halved.includes(type) }))
      .reduce((best, d) => (d.value < best.value ? d : best));
  },
  /** The to-hit sum as labelled parts. */
  chanceParts(state, shot) {
    const w = this.weapons[shot.weapon];
    const target = state.ships[shot.target];
    const d = this.defenseFor(state, shot);
    const parts = [{ label: d.type, value: d.value }];
    if (shot.headOn) parts.push({ label: 'headOn', value: 10 });
    if (w.diffusion && shot.range) parts.push({ label: 'range', value: -5 * shot.range });
    if (w.evadable && target.evading) parts.push({ label: 'evasion', value: -5 * this.stat(state, target, 'mr') });
    if (shot.icm) parts.push({ label: 'icm', value: this.combatTable[shot.weapon].icm * shot.icm });
    return parts;
  },
  maxIcm(state, shot) {
    const target = state.ships[shot.target];
    return this.combatTable[shot.weapon].icm && !target.docked ? target.defenses.icm || 0 : 0;
  },
  canEvade(state, shot) {
    const target = state.ships[shot.target];
    return !!(this.classes[target.cls].evades && this.weapons[shot.weapon].evadable && !target.docked && !target.evading
      && this.stat(state, target, 'mr') > 0);
  },
  applyHit(ctx, shot) {
    const { damage } = this.weapons[shot.weapon];
    const dice = ctx.d10(damage.dice);
    let amount = dice.reduce((a, b) => a + b, 0) + damage.plus;
    if (shot.halved) amount = ctx.state.options.laserHalfRounding === 'down' ? Math.floor(amount / 2) : Math.ceil(amount / 2);
    ctx.damage(ctx.state.ships[shot.target], amount, { by: shot.ship, weapon: shot.weapon, dice, halved: !!shot.halved });
  },

  // --- turn end ---
  endTurn(ctx) {
    const { state } = ctx;
    for (const ship of Object.values(state.ships)) {
      if (!mv.isActive(ship) || !ship.docked) continue;
      const host = state.ships[ship.docked.host];
      if (!ship.docked.sinceTurnStart) { ship.docked.sinceTurnStart = true; continue; }
      ship.dockedTurns[host.id] = (ship.dockedTurns[host.id] || 0) + 1;
      const rearms = this.classes[ship.cls].rearmsAt?.includes(host.cls);
      if (rearms && host.attackedTurn !== state.turn && ship.mounts.some((m) => m.ammo !== null && m.ammo < m.maxAmmo)) {
        for (const m of ship.mounts) if (m.ammo !== null) m.ammo = m.maxAmmo;
        ctx.emit({ type: 'rearmed', ship: ship.id, host: host.id });
      }
    }
  },
  victory(state) {
    const alive = ['A', 'B'].filter((side) => Object.values(state.ships).some((s) => s.side === side && mv.isActive(s)));
    if (alive.length === 2) return null;
    return alive.length ? { winner: alive[0], reason: 'The other side has no ships left.' } : { winner: 'draw', reason: 'Neither side has a ship left.' };
  },
  /** What one side may know. The Basic game hides only the coming dice. */
  view: (state, side) => ({ ...structuredClone(state), rng: 1, dice: [] }),

  // --- phases ---
  phases: {
    screens: {
      side: 'active',
      enter: (ctx) => (activeShips(ctx.state).some((s) => screenChoices(ctx.rules, s).length) ? undefined : 'skip'),
    },
    movement: {
      side: 'active',
      enter(ctx) {
        const { state, rules } = ctx;
        for (const s of activeShips(state)) {
          s.moved = false;
          s.startSpeed = s.speed;
          if (s.docked) {
            const host = state.ships[s.docked.host];
            s.startSpeed = state.options.launchSpeed === 'zero' ? 0 : host.speed;
            if (s.startSpeed > 0) s.facing = host.facing;
          }
          s.path = [{ hex: s.hex, facing: s.facing }];
        }
        // Stations have no choices to make, so they go round before anyone else moves.
        for (const s of activeShips(state)) if (s.orbit && rules.classes[s.cls].station) goRound(ctx, s, {});
      },
      exit(ctx) {
        for (const s of Object.values(ctx.state.ships)) delete s.departHex;
      },
    },
    defensiveFire: { side: 'other', enter: (ctx) => (anyShot(ctx) ? undefined : 'skip') },
    offensiveFire: {
      side: 'active',
      enter: (ctx) => (anyShot(ctx) ? undefined : 'skip'),
      exit(ctx) { for (const s of Object.values(ctx.state.ships)) s.evading = false; },
    },
  },

  // --- actions ---
  actions: {
    screens: {
      phase: 'screens',
      check(state, action, rules) {
        for (const [id, type] of Object.entries(action.raise || {})) {
          const ship = state.ships[id];
          if (!mv.isActive(ship) || ship.side !== state.active) return `${id} is not one of the moving side's ships.`;
          if (!screenChoices(rules, ship).includes(type)) return `${ship.name} cannot raise that screen now.`;
        }
        return null;
      },
      apply(ctx, action) {
        for (const [id, type] of Object.entries(action.raise || {})) {
          const ship = ctx.state.ships[id];
          ship.defenses[type] -= 1;
          ship.screen = { type, hex: ship.hex };
          ctx.emit({ type: 'screenUp', ship: id, screen: type });
        }
        ctx.nextPhase();
      },
    },
    move: { phase: 'movement', check: checkMove, apply: applyMove },
    orbit: { phase: 'movement', check: checkOrbit, apply: (ctx, a) => goRound(ctx, ctx.state.ships[a.ship], a) },
    endMovement: {
      phase: 'movement',
      check(state, action, rules) {
        for (const ship of unordered(state)) {
          const problem = carryOnProblem(state, rules, ship);
          if (problem) return problem;
        }
        return null;
      },
      apply(ctx) {
        for (const ship of unordered(ctx.state)) {
          if (!mv.isActive(ship)) continue;
          if (ship.orbit) goRound(ctx, ship, {});
          else if (isTrapped(ctx.state, ctx.rules, ship)) ctx.rules.crash(ctx, ship);
          else applyMove(ctx, { ship: ship.id, steps: 'F'.repeat(ship.startSpeed) });
        }
        ctx.nextPhase();
      },
    },
    fire: { phase: ['defensiveFire', 'offensiveFire'], check: checkFire, apply: applyFire },
    react: {
      phase: ['defensiveFire', 'offensiveFire'],
      reaction: true,
      check(state, action) {
        const { maxIcm, canEvade } = state.reaction;
        const icm = action.icm ?? 0;
        if (!Number.isInteger(icm) || icm < 0 || icm > maxIcm) return `Choose from 0 to ${maxIcm} interceptor missiles.`;
        if (action.evade && !canEvade) return 'That ship cannot evade this attack.';
        return null;
      },
      apply(ctx, action) {
        const { state } = ctx;
        const shot = state.queue[0];
        const target = state.ships[shot.target];
        shot.icm = action.icm ?? 0;
        if (shot.icm) target.defenses.icm -= shot.icm;
        if (action.evade) target.evading = target.mustEvade = true;
        shot.answered = true;
        state.reaction = null;
        resolveQueue(ctx);
      },
    },
  },
};

const activeShips = (state) => Object.values(state.ships).filter((s) => s.side === state.active && mv.isActive(s));

export function screenChoices(rules, ship) {
  return ship.screen ? [] : rules.screenTypes.filter((t) => ship.defenses[t] > 0);
}

const dockedAt = (state, host) => Object.values(state.ships).filter((s) => mv.isActive(s) && s.docked?.host === host.id);

// --- movement ---

const unordered = (state) => activeShips(state).filter((s) => !s.moved && !s.docked);

function shipProblem(state, id) {
  const ship = state.ships[id];
  if (!mv.isActive(ship) || ship.side !== state.active) return `${id} is not one of the moving side's ships.`;
  return ship.moved ? `${ship.name} has already moved this turn.` : null;
}

export function dockProblem(state, rules, ship, hostId, hex, count) {
  const host = state.ships[hostId];
  if (!mv.isActive(host) || host.side !== ship.side || host.id === ship.id) return 'There is no friendly base there to dock at.';
  if (ship.docked?.host === hostId) return `${ship.name} is already docked there.`;
  const cls = rules.classes[host.cls];
  if (!cls.hosts || (cls.hosts !== 'any' && !cls.hosts.includes(ship.cls)) || rules.classes[ship.cls].station) return `${ship.name} cannot dock at ${host.name}.`;
  if (cls.capacity && dockedAt(state, host).length >= cls.capacity) return `${host.name} is full.`;
  if (hex !== host.hex) return `${ship.name} must end its move in ${host.name}'s hex to dock.`;
  const adf = rules.stat(state, ship, 'adf');
  if (count > adf) return `${ship.name} is too fast to stop: it can dock after moving ${adf} hexes or fewer.`;
  if (dockedAt(state, ship).length) return `${ship.name} is carrying other ships.`;
  return null;
}

function checkMove(state, action, rules) {
  const problem = shipProblem(state, action.ship);
  if (problem) return problem;
  const ship = state.ships[action.ship];
  if (rules.classes[ship.cls].station) return `${ship.name} has no engines.`;
  const evasive = mv.mustFlyEvasively(state, rules, ship);
  const node = mv.walk(state, rules, ship, action, evasive);
  if (typeof node === 'string') return node;
  const end = mv.endProblem(state, rules, ship, node, evasive);
  if (end) return end;
  if (action.dock) {
    if (node.left) return `${ship.name} leaves the map before it can dock.`;
    return dockProblem(state, rules, ship, action.dock, node.hex, node.count);
  }
  return null;
}

function applyMove(ctx, action) {
  const { state, rules } = ctx;
  const ship = state.ships[action.ship];
  const node = mv.walk(state, rules, ship, action, false);
  const steady = !node.left && !action.dock && !ship.orbit && !ship.docked && node.turns === 0
    && node.count === ship.startSpeed && node.facing === ship.facing;
  const from = { hex: mv.originOf(ship), facing: ship.facing };
  // Carried ships travel with the host, so note them before anything changes.
  ship.orbit = null;
  ship.docked = null;
  delete ship.departHex;
  ship.moved = true;
  ship.mustEvade = false;
  ship.speed = node.count;
  ship.path = [node.path[0]];
  ship.hex = node.path[0].hex;
  ship.facing = node.path[0].facing;
  ctx.emit({ type: 'moved', ship: ship.id, from, path: node.path, steps: node.steps, speed: node.count, leaves: node.left });
  for (let i = 1; i < node.path.length; i++) {
    const { hex, facing } = node.path[i];
    const step = { from: ship.hex, fromFacing: ship.facing, to: hex, facing, index: i };
    ship.path.push({ hex, facing });
    ship.hex = hex;
    ship.facing = facing;
    rules.enterHex(ctx, ship, step);
    if (!mv.isActive(ship)) return;
  }
  if (!steady) dropScreen(ctx, ship);
  carry(ctx, ship, from.hex, steady);
  if (node.left) { rules.leaveMap(ctx, ship); return; }
  if (action.dock) {
    ship.docked = { host: action.dock, sinceTurnStart: false };
    ship.speed = 0;
    ctx.emit({ type: 'docked', ship: ship.id, host: action.dock });
  }
}

function checkOrbit(state, action, rules) {
  const problem = shipProblem(state, action.ship);
  if (problem) return problem;
  const ship = state.ships[action.ship];
  if (action.facing !== undefined && ![0, 1, 2, 3, 4, 5].includes(action.facing)) return 'Facing must be 0 to 5.';
  if (action.facing !== undefined && action.facing !== ship.facing && !mv.canRotate(state, rules, ship)) return `${ship.name} has no MR left and cannot change its facing.`;
  if (action.dir !== undefined && !['cw', 'ccw'].includes(action.dir)) return "Orbit direction must be 'cw' or 'ccw'.";
  if (mv.mustFlyEvasively(state, rules, ship)) return `${ship.name} is evading and must keep moving.`;
  if (ship.orbit) {
    if (action.dir && action.dir !== ship.orbit.dir) return `${ship.name} must leave orbit before it can go round the other way.`;
    if (action.planet && action.planet !== ship.orbit.planet) return `${ship.name} is already orbiting another planet.`;
    return null;
  }
  const near = mv.orbitablePlanets(state, ship);
  const planet = action.planet ? near.find((p) => p.id === action.planet) : near[0];
  if (!planet) return `${ship.name} must start its move next to a planet to orbit it.`;
  if (!action.dir) return 'Choose which way round to orbit.';
  return null;
}

// Move one hex round the planet, starting an orbit if the ship is not in one.
function goRound(ctx, ship, action) {
  const { state } = ctx;
  const staying = !!ship.orbit;
  const from = { hex: mv.originOf(ship), facing: ship.facing };
  if (!staying) {
    const near = mv.orbitablePlanets(state, ship);
    const planet = action.planet ? near.find((p) => p.id === action.planet) : near[0];
    ship.orbit = { planet: planet.id, dir: action.dir };
    ship.docked = null;
    delete ship.departHex;
  }
  const planet = state.planets.find((p) => p.id === ship.orbit.planet);
  ship.facing = action.facing ?? ship.facing;
  ship.hex = mv.nextOrbitHex(planet.hex, from.hex, ship.orbit.dir);
  ship.path = [from, { hex: ship.hex, facing: ship.facing }];
  ship.speed = 0;
  ship.moved = true;
  ship.mustEvade = false;
  ctx.emit({ type: 'moved', ship: ship.id, from, path: ship.path.map((p) => ({ ...p })), steps: '', speed: 0, orbit: { ...ship.orbit }, leaves: false });
  ctx.rules.enterHex(ctx, ship, { from: from.hex, fromFacing: from.facing, to: ship.hex, facing: ship.facing, index: 1, orbit: true });
  if (!mv.isActive(ship)) return;
  if (!staying || ship.screen?.hex === ship.hex) dropScreen(ctx, ship);
  carry(ctx, ship, from.hex, true);
}

function dropScreen(ctx, ship) {
  if (!ship.screen) return;
  ctx.emit({ type: 'screenDown', ship: ship.id, screen: ship.screen.type });
  ship.screen = null;
}

function carry(ctx, host, fromHex, steady) {
  for (const s of dockedAt(ctx.state, host)) {
    if (!s.moved) {
      s.departHex = fromHex;
      s.path = host.path.map((p) => ({ hex: p.hex, facing: s.facing }));
    }
    s.hex = host.hex;
    if (!steady || (host.orbit && s.screen?.hex === s.hex)) dropScreen(ctx, s);
  }
}

function isTrapped(state, rules, ship) {
  return rules.classes[ship.cls].station !== true
    && !mv.expand(state, rules, ship, mv.startNodes(state, rules, ship), false).length
    && !mv.orbitablePlanets(state, ship).length;
}

// Reason a ship without orders cannot simply carry on, or null.
function carryOnProblem(state, rules, ship) {
  if (rules.classes[ship.cls].station) return null;
  if (mv.mustFlyEvasively(state, rules, ship)) return `${ship.name} is evading and needs a move.`;
  if (ship.orbit) return null;
  const node = mv.walk(state, rules, ship, { steps: 'F'.repeat(ship.startSpeed) }, false);
  if (typeof node === 'string') return isTrapped(state, rules, ship) ? null : `${ship.name} needs a move: a planet is in its way.`;
  if (node.left) return `${ship.name} needs a move: carrying on would take it off the map.`;
  return null;
}

// --- combat ---

function anyShot({ state, rules }) {
  const side = rules.phases[state.phase].side === 'active' ? state.active : state.active === 'A' ? 'B' : 'A';
  const ships = Object.values(state.ships);
  return ships.some((s) => s.side === side && s.mounts.some((m) => ships.some((t) => cb.shotOptions(state, rules, s, m, t).length)));
}

function findShot(state, rules, order) {
  const ship = state.ships[order.ship];
  const mount = ship?.mounts.find((m) => m.id === order.mount);
  const target = state.ships[order.target];
  if (!ship || !mount) return `No such weapon: ${order.ship} ${order.mount}.`;
  if (!target) return `No such target: ${order.target}.`;
  const side = state.phase === 'offensiveFire' ? state.active : state.active === 'A' ? 'B' : 'A';
  if (ship.side !== side) return `${ship.name}'s side is not firing now.`;
  const problem = cb.mountProblem(state, rules, ship, mount) || cb.targetProblem(rules, ship, target);
  if (problem) return problem;
  const options = cb.shotOptions(state, rules, ship, mount, target);
  const found = order.at === undefined ? options[0] : options.find((o) => o.at === order.at);
  return found || `${ship.name}'s ${rules.weapons[mount.type].name} cannot reach ${target.name}${order.at === undefined ? '' : ' in that hex'}.`;
}

function checkFire(state, action, rules) {
  if (!Array.isArray(action.shots)) return 'List the shots, or an empty list to hold fire.';
  const used = new Set();
  for (const order of action.shots) {
    const shot = findShot(state, rules, order);
    if (typeof shot === 'string') return shot;
    const key = `${order.ship}/${order.mount}`;
    if (used.has(key)) return `${state.ships[order.ship].name} can fire each weapon only once, and one of each missile type.`;
    used.add(key);
  }
  return null;
}

function applyFire(ctx, action) {
  const { state, rules } = ctx;
  const shots = action.shots.map((o) => findShot(state, rules, o));
  for (const shot of shots) {
    const mount = state.ships[shot.ship].mounts.find((m) => m.id === shot.mount);
    if (mount.ammo !== null) mount.ammo -= 1;
    mount.lastTurn = state.turn;
  }
  state.queue = shots;
  if (shots.length) ctx.emit({ type: 'fired', shots: structuredClone(shots) });
  resolveQueue(ctx);
}

function resolveQueue(ctx) {
  const { state, rules } = ctx;
  while (state.queue.length) {
    const shot = state.queue[0];
    const target = state.ships[shot.target];
    if (!mv.isActive(target)) {
      state.queue.shift();
      ctx.emit({ type: 'shot', ...shot, wasted: true, hit: false });
      continue;
    }
    if (!shot.answered) {
      const maxIcm = rules.maxIcm(state, shot);
      const canEvade = rules.canEvade(state, shot);
      if (maxIcm > 0 || canEvade) {
        refreshChance(state, rules, shot);
        state.reaction = { shot: { ...shot }, side: target.side, maxIcm, canEvade };
        ctx.emit({ type: 'reactionNeeded', ...state.reaction });
        return;
      }
    }
    state.queue.shift();
    refreshChance(state, rules, shot);
    const defense = rules.defenseFor(state, shot);
    shot.halved = defense.halved;
    target.attackedTurn = state.turn;
    const roll = ctx.d100();
    const hit = cb.isHit(roll, shot.chance);
    ctx.emit({ type: 'shot', ...shot, defense: defense.type, roll, hit, wasted: false });
    if (hit) rules.applyHit(ctx, shot);
  }
  ctx.nextPhase();
}

function refreshChance(state, rules, shot) {
  shot.parts = rules.chanceParts(state, shot);
  shot.chance = cb.totalChance(shot.parts);
}

/** Make a new rule set from another. Tables merge key by key; everything else is replaced. */
export function extendRules(base, changes) {
  const out = { ...base, ...changes };
  for (const key of ['weapons', 'combatTable', 'classes', 'phases', 'actions']) {
    out[key] = { ...base[key], ...(changes[key] || {}) };
  }
  return out;
}
