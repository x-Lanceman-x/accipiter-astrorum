// Public interface of the rules engine. See README.md.
import { neighbors, onMap } from './hex.js';
import * as mv from './movement.js';
import * as cb from './combat.js';
import { basicRules, extendRules, screenChoices, dockProblem } from './basic.js';

export * from './hex.js';
export { basicRules, extendRules };

export class RuleError extends Error {}

const ruleSets = new Map([['basic', basicRules]]);
const scenarios = new Map();
export function registerRules(rules) { ruleSets.set(rules.id, rules); }
export function registerScenario(def) { scenarios.set(def.id, def); }
export const listScenarios = () => [...scenarios.values()];
export function getRules(state) {
  const rules = ruleSets.get(state.rules);
  if (!rules) throw new Error(`Rule set "${state.rules}" is not registered.`);
  return rules;
}
export function getScenario(state) {
  const def = scenarios.get(state.scenario);
  if (!def) throw new Error(`Scenario "${state.scenario}" is not registered.`);
  return def;
}

export const defaultOptions = {
  laserHalfRounding: 'up',      // 'up' or 'down': half damage through a masking screen (p. 6 says both)
  countStartHex: false,         // may defensive fire hit a ship in the hex its move began in?
  launchSpeed: 'inherit',       // a ship leaving a moving carrier: 'inherit' its speed and facing, or start from 'zero'
  rocketBatteryPer: 'gameTurn', // 'gameTurn': one shot, in either side's combat phase; 'phase': one in each
};

// --- setting up ---

export function createGame(scenario, { seed = Date.now(), options = {}, params = {}, dice = [] } = {}) {
  const def = typeof scenario === 'string' ? scenarios.get(scenario) : scenario;
  if (!def) throw new Error(`Scenario "${scenario}" is not registered.`);
  registerScenario(def);
  const setup = def.setup(params);
  const { dice: optionDice = [], ...rest } = options;
  for (const key of Object.keys(rest)) if (!(key in defaultOptions) && !(def.options && key in def.options)) throw new Error(`Unknown option: ${key}`);
  const state = {
    version: 1, scenario: def.id, rules: def.rules || 'basic',
    options: { ...defaultOptions, ...(def.options || {}), ...rest },
    map: setup.map || { cols: 55, rows: 39 },
    turn: 1, active: 'A', phase: null, reaction: null, queue: [],
    winner: null, winReason: null,
    sides: structuredClone(def.sides || { A: { name: 'Side A' }, B: { name: 'Side B' } }),
    planets: (setup.planets || []).map((p) => ({ ...p })),
    ships: {}, data: structuredClone(setup.data || {}),
    rng: seed >>> 0, dice: [...optionDice, ...dice],
  };
  const rules = getRules(state);
  for (const p of state.planets) {
    if (!neighbors(p.hex).every((h) => onMap(state.map, h))) throw new RuleError(`${p.name || p.id} needs a full ring of hexes around it on the map.`);
  }
  for (const spec of setup.ships) {
    if (state.ships[spec.id]) throw new Error(`Two ships share the id ${spec.id}.`);
    state.ships[spec.id] = makeShip(state, rules, spec);
  }
  for (const ship of Object.values(state.ships)) {
    if (!ship.docked) continue;
    const host = state.ships[ship.docked.host];
    if (!host) throw new Error(`${ship.name} is docked at an unknown base.`);
    ship.docked = null;
    ship.hex = host.hex;
    const problem = dockProblem(state, rules, ship, host.id, host.hex, 0);
    if (problem) throw new RuleError(problem);
    ship.docked = { host: host.id, sinceTurnStart: true };
    ship.speed = 0;
    ship.path = [{ hex: ship.hex, facing: ship.facing }];
  }
  const ctx = makeContext(state);
  ctx.start();
  settle(ctx);
  return ctx.state;
}

function makeShip(state, rules, spec) {
  const cls = rules.classes[spec.cls];
  if (!cls) throw new Error(`Unknown ship class: ${spec.cls}`);
  if (spec.side !== 'A' && spec.side !== 'B') throw new Error(`${spec.name} needs side A or B.`);
  const hull = spec.hull ?? cls.hull;
  if (!(hull > 0)) throw new Error(`${spec.name} needs hull points.`);
  if (!spec.docked) {
    if (!spec.hex || !rules.onMap(state, spec.hex)) throw new RuleError(`${spec.name} is not on the map.`);
    if (mv.planetAt(state, spec.hex)) throw new RuleError(`${spec.name} cannot start in a planet's hex.`);
  }
  if (spec.orbit) {
    const planet = state.planets.find((p) => p.id === spec.orbit.planet);
    if (!planet || !neighbors(planet.hex).includes(spec.hex)) throw new RuleError(`${spec.name} must start next to the planet it orbits.`);
    if (!['cw', 'ccw'].includes(spec.orbit.dir)) throw new Error(`${spec.name} needs an orbit direction.`);
  }
  if (!Number.isInteger(spec.speed ?? 0) || (spec.speed ?? 0) < 0) throw new RuleError(`${spec.name} needs a whole-number speed.`);
  if (![0, 1, 2, 3, 4, 5].includes(spec.facing ?? 0)) throw new RuleError(`${spec.name} needs a facing from 0 to 5.`);
  const mounts = [];
  for (const [type, count] of Object.entries(spec.weapons || {})) {
    const w = rules.weapons[type];
    if (!w) throw new Error(`Unknown weapon: ${type}`);
    if (w.limited) mounts.push({ id: w.abbr, type, ammo: count, maxAmmo: count });
    else for (let i = 1; i <= count; i++) mounts.push({ id: `${w.abbr}${i}`, type, ammo: null, maxAmmo: null });
  }
  const defenses = { ...(spec.defenses || {}) };
  if (!defenses.reflectiveHull && Object.values(rules.combatTable).some((row) => row.none === undefined)) {
    throw new Error(`${spec.name} needs a reflective hull under these rules.`);
  }
  const facing = spec.facing ?? 0;
  return {
    id: spec.id, name: spec.name, side: spec.side, cls: spec.cls, status: 'active',
    hull, maxHull: hull, adf: spec.adf ?? cls.adf, mr: spec.mr ?? cls.mr,
    hex: spec.hex, facing, speed: spec.orbit ? 0 : spec.speed ?? 0, startSpeed: spec.orbit ? 0 : spec.speed ?? 0,
    mounts, defenses, screen: null,
    orbit: spec.orbit ? { ...spec.orbit } : null,
    docked: spec.docked ? { host: spec.docked, sinceTurnStart: true } : null, dockedTurns: {},
    path: [{ hex: spec.hex, facing }], moved: false, evading: false, mustEvade: false,
    data: structuredClone(spec.data || {}),
  };
}

// --- playing ---

const otherSide = (side) => (side === 'A' ? 'B' : 'A');

/** The side that must act now, or null when the game is over. */
export function whoActs(state) {
  if (state.winner) return null;
  if (state.reaction) return state.reaction.side;
  return getRules(state).phases[state.phase].side === 'other' ? otherSide(state.active) : state.active;
}

/** null if the action is legal, otherwise a sentence saying why not. */
export function checkAction(state, action) {
  if (state.winner) return 'The game is over.';
  const rules = getRules(state);
  const def = Object.hasOwn(rules.actions, action?.type) ? rules.actions[action.type] : null;
  if (!def) return `Unknown action: ${action?.type}`;
  if (!!def.reaction !== !!state.reaction) return state.reaction ? 'The target must answer the incoming attack first.' : 'There is no attack to answer.';
  if (![].concat(def.phase).includes(state.phase)) return `That cannot be done in the ${state.phase} phase.`;
  return def.check(state, action, rules) || getScenario(state).checkAction?.(state, action) || null;
}

/** Returns { state, events }. The state passed in is left alone. */
export function applyAction(state, action) {
  const problem = checkAction(state, action);
  if (problem) throw new RuleError(problem);
  const ctx = makeContext(structuredClone(state));
  ctx.rules.actions[action.type].apply(ctx, action);
  settle(ctx);
  return { state: ctx.state, events: ctx.events };
}

function settle(ctx) {
  const { state, rules, scenario } = ctx;
  if (state.winner) return;
  const result = (scenario.victory || rules.victory).call(scenario.victory ? scenario : rules, state);
  if (!result) return;
  state.winner = result.winner;
  state.winReason = result.reason || null;
  state.reaction = null;
  state.queue = [];
  ctx.emit({ type: 'gameOver', winner: result.winner, reason: state.winReason });
}

function makeContext(state) {
  const rules = getRules(state);
  const scenario = getScenario(state);
  const events = [];
  const nextRandom = () => {
    // mulberry32: small, fast and the same everywhere
    state.rng = (state.rng + 0x6d2b79f5) >>> 0;
    let t = state.rng;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const die = (sides) => {
    if (!state.dice.length) return 1 + Math.floor(nextRandom() * sides);
    const forced = state.dice.shift();
    if (!Number.isInteger(forced) || forced < 1 || forced > sides) throw new Error(`Forced die ${forced} does not fit a d${sides}.`);
    return forced;
  };
  const ctx = {
    state, rules, scenario, events,
    emit(event) {
      events.push(event);
      scenario.onEvent?.(ctx, event);
    },
    d100: () => die(100),
    d10: (n = 1) => Array.from({ length: n }, () => die(10)),

    damage(ship, amount, source = {}) {
      if (!mv.isActive(ship)) return;
      ship.hull = Math.max(0, ship.hull - amount);
      ctx.emit({ type: 'damage', ship: ship.id, amount, hull: ship.hull, ...source });
      if (ship.hull === 0) ctx.destroy(ship, source.reason || 'hull destroyed');
    },

    /** Remove a ship, and spread the blast between a base and the ships docked at it (p. 8). */
    destroy(ship, reason) {
      if (!mv.isActive(ship)) return;
      ship.status = 'destroyed';
      ship.hull = 0;
      ctx.emit({ type: 'destroyed', ship: ship.id, reason });
      const blast = Math.ceil(ship.maxHull / 2);
      const host = ship.docked && state.ships[ship.docked.host];
      ship.docked = null;
      if (host) ctx.damage(host, blast, { reason: `caught in the loss of ${ship.name}` });
      for (const s of Object.values(state.ships)) {
        if (!mv.isActive(s) || s.docked?.host !== ship.id) continue;
        s.docked = null;
        s.orbit = ship.orbit ? { ...ship.orbit } : null;
        s.speed = ship.speed;
        ctx.damage(s, blast, { reason: `caught in the loss of ${ship.name}` });
      }
    },

    start: () => enterFrom(0),
    nextPhase() {
      rules.phases[state.phase].exit?.(ctx);
      enterFrom(rules.sequence.indexOf(state.phase) + 1);
    },
  };

  function enterFrom(index) {
    for (let i = index; ; i++) {
      settle(ctx);
      if (state.winner) return;
      if (i >= rules.sequence.length) {
        if (state.active === 'A') state.active = 'B';
        else {
          rules.endTurn(ctx);
          ctx.emit({ type: 'turnEnd', turn: state.turn });
          settle(ctx);
          if (state.winner) return;
          state.turn += 1;
          state.active = 'A';
        }
        i = 0;
      }
      state.phase = rules.sequence[i];
      const phase = rules.phases[state.phase];
      const skipped = phase.enter?.(ctx) === 'skip';
      if (skipped) { phase.exit?.(ctx); continue; }
      ctx.emit({ type: 'phase', turn: state.turn, active: state.active, phase: state.phase });
      return;
    }
  }
  return ctx;
}

// --- questions a screen or a computer opponent asks ---

export const viewFor = (state, side) => getRules(state).view(state, side);
export const moveOrigin = (state, shipId) => mv.originOf(state.ships[shipId]);

/** Ships that can still be given orders in this movement phase. */
export function movableShips(state) {
  if (state.phase !== 'movement' || state.winner) return [];
  const rules = getRules(state);
  return Object.values(state.ships)
    .filter((s) => mv.isActive(s) && s.side === state.active && !s.moved && !rules.classes[s.cls].station)
    .map((s) => s.id);
}

/** { shipId: [screen types it could raise now] } */
export function screenOptions(state) {
  const rules = getRules(state);
  return Object.fromEntries(Object.values(state.ships)
    .filter((s) => mv.isActive(s) && s.side === state.active)
    .map((s) => [s.id, screenChoices(rules, s)]).filter(([, list]) => list.length));
}

const moveAction = (ship, n) => ({
  type: 'move', ship: ship.id, steps: n.steps, ...(n.path[0].facing !== ship.facing ? { facing: n.path[0].facing } : {}),
});

/**
 * Every place a ship can end a move: [{ action, hex, facing, speed, left, dock }], one path to each.
 * `dock` lists the bases it could dock at there; add `dock: id` to the action to do so.
 */
export function reachable(state, shipId) {
  if (!movableShips(state).includes(shipId)) return [];
  const rules = getRules(state);
  const ship = state.ships[shipId];
  const evasive = mv.mustFlyEvasively(state, rules, ship);
  const nodes = mv.startNodes(state, rules, ship);
  const ends = mv.expand(state, rules, ship, nodes, evasive);
  if (!evasive && mv.canRotate(state, rules, ship) && !mv.mayRotateFreely(state, rules, ship) && mv.speedRange(state, rules, ship).min === 0) {
    // A ship that stops may rotate to any hexside.
    for (let i = 1; i < 6; i++) ends.push(mv.walk(state, rules, ship, { facing: (ship.facing + i) % 6 }));
  }
  const hosts = Object.values(state.ships).filter((s) => rules.classes[s.cls].hosts);
  return ends.map((n) => ({
    action: moveAction(ship, n), hex: n.left ? null : n.hex, facing: n.facing, speed: n.count, left: n.left,
    dock: n.left ? [] : hosts.filter((h) => h.hex === n.hex && !dockProblem(state, rules, ship, h.id, n.hex, n.count)).map((h) => h.id),
  }));
}

/** Orbit actions open to a ship, or an empty list. */
export function orbitOptions(state, shipId) {
  if (!movableShips(state).includes(shipId)) return [];
  const ship = state.ships[shipId];
  const all = ship.orbit
    ? [{ type: 'orbit', ship: shipId }]
    : mv.orbitablePlanets(state, ship).flatMap((p) => ['cw', 'ccw'].map((dir) => ({ type: 'orbit', ship: shipId, planet: p.id, dir })));
  return all.filter((a) => !checkAction(state, a));
}

/**
 * For drawing a move step by step. `next` holds the letters that still lead to a legal end;
 * `canStop` says whether the move is legal as it stands. An illegal start gives { problem }.
 */
export function stepOptions(state, shipId, { steps = '', facing } = {}) {
  if (!movableShips(state).includes(shipId)) return { problem: 'That ship cannot move now.' };
  const rules = getRules(state);
  const ship = state.ships[shipId];
  const evasive = mv.mustFlyEvasively(state, rules, ship);
  const node = mv.walk(state, rules, ship, { steps, facing }, evasive);
  if (typeof node === 'string') return { problem: node };
  const range = mv.speedRange(state, rules, ship);
  const next = ['F', 'L', 'R'].filter((letter) => {
    const n = mv.walk(state, rules, ship, { steps: steps + letter, facing }, evasive);
    return typeof n !== 'string' && n.count <= range.max && mv.expand(state, rules, ship, [n], evasive).length > 0;
  });
  const stopProblem = mv.endProblem(state, rules, ship, node, evasive);
  return {
    hex: node.left ? null : node.hex, facing: node.facing, path: node.path, left: node.left,
    count: node.count, turns: node.turns, mr: rules.stat(state, ship, 'mr'), ...range,
    evasive, next, canStop: !stopProblem, stopProblem,
  };
}

/** Ways for one weapon to hit one target now, best first: [{ at, hex, range, headOn, chance, parts, ... }]. */
export function shotOptions(state, shipId, mountId, targetId) {
  const ship = state.ships[shipId];
  if (!isFirePhase(state) || ship.side !== whoActs(state)) return [];
  return cb.shotOptions(state, getRules(state), ship, ship.mounts.find((m) => m.id === mountId), state.ships[targetId]);
}

/** The best shot for every weapon and target of the side firing now. */
export function allShots(state) {
  if (!isFirePhase(state)) return [];
  const side = whoActs(state);
  const ships = Object.values(state.ships);
  return ships.filter((s) => s.side === side)
    .flatMap((s) => s.mounts.flatMap((m) => ships.flatMap((t) => shotOptions(state, s.id, m.id, t.id).slice(0, 1))));
}
const isFirePhase = (state) => !state.winner && !state.reaction && ['defensiveFire', 'offensiveFire'].includes(state.phase);
