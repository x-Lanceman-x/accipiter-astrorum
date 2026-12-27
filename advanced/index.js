// The Advanced rules as a rule set for the engine. See README.md.
import { basicRules, extendRules, registerRules, getRules, whoActs, checkAction, reachable, moveOrigin, neighbor, turnBy, parseHex, onMap } from '../engine/index.js';
import { WEAPONS, COMBAT_TABLE, HALF_DAMAGE, CLASSES, OPTIONS } from './tables.js';
import { advOf, canRaise, currentDcr, POWERED_SCREENS } from './ship.js';
import { rollDamage, burnFires, breakChance, rollBreakApart } from './damage.js';
import { checkRepairs, makeRepairs, repairable, isRepairTurn } from './repair.js';
import { defenseUsed, isHalved, weaponRange, icmHelpers, checkIcm, spendIcm, spendNamed, combatControlPenalty } from './combat.js';
import { gravityAlong } from './gravity.js';
import {
  ordnance, emptyOrdnance, place, checkDrop, drop, dropHexes, triggerMines, moveSeekers, meetSeekers, resolveAttack, maxAttackIcm, sharesHex, attackChance,
} from './ordnance.js';
import { hideSecrets, eventsFor } from './view.js';

export { OPTIONS, CLASSES, WEAPONS, COMBAT_TABLE, eventsFor, repairable, currentDcr, breakChance, dropHexes, icmHelpers, advOf, defenseUsed, isHalved };

const ALL_SCREENS = [...POWERED_SCREENS, 'maskingScreen'];
const other = (side) => (side === 'A' ? 'B' : 'A');
const active = (s) => s?.status === 'active';
const fleet = (state, side) => Object.values(state.ships).filter((s) => active(s) && s.side === side);
const count = (steps, letters) => [...(steps ?? '')].filter((c) => letters.includes(c)).length;

// --- navigation damage ---

/** Is this ship flying out of control this turn? */
const outOfControl = (ship) => advOf(ship).navigation && advOf(ship).navTurn !== null && ship.mr > 0;

/** The only course an out-of-control ship can fly at a given speed: one turn in each hex until its MR is gone. */
export const forcedSteps = (ship, speed) =>
  Array.from({ length: speed }, (_, i) => (i < ship.mr ? `F${advOf(ship).navTurn}` : 'F')).join('');

function navigationProblem(ship, steps) {
  const speed = count(steps, 'F');
  if (!outOfControl(ship) || speed === 0 || steps === forcedSteps(ship, speed)) return null;
  const way = advOf(ship).navTurn === 'L' ? 'left' : 'right';
  return `${ship.name}'s navigation is damaged: it must turn ${way} in every hex it enters until its MR is used.`;
}

/** Speeds at which an out-of-control ship has a legal move, slowest first. */
function forcedMoves(state, ship) {
  const moves = [];
  for (let n = Math.max(0, ship.startSpeed - ship.adf); n <= ship.startSpeed + ship.adf; n++) {
    const action = { type: 'move', ship: ship.id, steps: forcedSteps(ship, n) };
    if (!checkAction(state, action)) moves.push(action);
  }
  return moves;
}

// --- screens during movement ---
// The engine drops any screen when a ship turns or changes speed. That is right for a masking cloud but
// not for a powered screen, so powered screens are set aside while the engine moves ships.

function setScreensAside(ctx) {
  for (const s of Object.values(ctx.state.ships)) {
    if (POWERED_SCREENS.includes(s.screen?.type)) { advOf(s).aside = s.screen; s.screen = null; }
  }
}
function putScreensBack(ctx) {
  for (const s of Object.values(ctx.state.ships)) {
    const a = advOf(s);
    if (a.aside) { if (active(s)) s.screen = a.aside; delete a.aside; }
  }
}

// --- mine and seeker attacks waiting to be resolved ---

/** Resolves them in order. Returns false if it has to stop and ask about interceptors. */
function resolvePending(ctx, options) {
  const o = ordnance(ctx.state);
  while (o.pending.length) {
    const attack = o.pending[0];
    const target = ctx.state.ships[attack.target];
    const maxIcm = active(target) ? maxAttackIcm(ctx.state, attack) : 0;
    if (maxIcm > 0) {
      ctx.state.reaction = { shot: { ...attack, ...attackChance(ctx.state, attack) }, side: target.side, maxIcm, canEvade: false };
      ctx.emit({ type: 'reactionNeeded', ...ctx.state.reaction });
      return false;
    }
    o.pending.shift();
    resolveAttack(ctx, attack, 0, options);
  }
  return true;
}

/** The rule set. `changes` flips entries of OPTIONS; give a changed set its own id if both are used. */
export function createAdvancedRules({ id = 'advanced', ...changes } = {}) {
  for (const key of Object.keys(changes)) if (!(key in OPTIONS)) throw new Error(`Unknown Advanced option: ${key}`);
  const options = { ...OPTIONS, ...changes };
  const base = basicRules;

  const weapons = {}, combatTable = {}, classes = {};
  for (const [type, w] of Object.entries(WEAPONS)) {
    weapons[type] = {
      ...base.weapons[type], name: w.name, abbr: w.code, range: w.placed ? -1 : weaponRange(type, options), // -1: can never be fired
      forward: w.ff, diffusion: w.rd, movingOnly: w.mpo, limited: w.ltd, placed: !!w.placed,
      battery: type.endsWith('Battery'), damage: { dice: w.dice[0], plus: w.dice[1] }, dtm: w.dtm,
    };
    combatTable[type] = { ...COMBAT_TABLE[type], halved: (HALF_DAMAGE[type] ?? []).filter((d) => isHalved(type, d, options)) };
  }
  for (const [cls, c] of Object.entries(CLASSES)) {
    const { weapons: _w, defenses: _d, ...numbers } = c;
    classes[cls] = { ...base.classes[cls], ...numbers };
  }

  const targetOf = (state, reaction) => state.ships[reaction.shot.target];
  const hexTest = (state, reaction) => (isOrdnancePhase(state) ? sharesHex(reaction.shot) : undefined);
  const isOrdnancePhase = (state) => state.phase === 'seekers' || state.phase === 'mines';

  /** Rolls for breaking apart; true if the ship is gone. */
  function tornApart(ctx, ship, adfUsed, mrUsed) {
    if (!rollBreakApart(ctx, ship, adfUsed, mrUsed)) return false;
    ship.moved = true;
    ctx.destroy(ship, 'broke apart while maneuvering');
    return true;
  }

  function moveShip(ctx, action) {
    const ship = ctx.state.ships[action.ship];
    if (tornApart(ctx, ship, Math.abs(count(action.steps, 'F') - ship.startSpeed), count(action.steps, 'LR'))) return;
    setScreensAside(ctx);
    base.actions.move.apply(ctx, action);
    putScreensBack(ctx);
  }

  const repairPhase = (side, isSecond) => ({
    side: side === 'B' ? 'active' : 'other', // side B is always the one moving when a turn ends
    enter(ctx) {
      const { state } = ctx;
      if (state.active !== 'B' || !isRepairTurn(state.turn, options)) return 'skip';
      return fleet(state, side).some((s) => Object.keys(repairable(s, options)).length) ? undefined : 'skip';
    },
    exit(ctx) {
      if (!isSecond) return;
      const { plans } = ordnance(ctx.state);
      for (const s of ['A', 'B']) {
        for (const [shipId, plan] of Object.entries(plans[s] ?? {})) makeRepairs(ctx, ctx.state.ships[shipId], plan);
        delete plans[s];
      }
    },
  });

  return extendRules(base, {
    id,
    advanced: options,
    sequence: ['screens', 'seekers', 'movement', 'mines', 'fires', 'defensiveFire', 'offensiveFire', 'repairA', 'repairB'],
    weapons, combatTable, classes,
    screenTypes: ALL_SCREENS,

    // Ships may fly beyond the printed edge and come back, up to a limit.
    onMap(state, hex) {
      const { col, row } = parseHex(hex), m = options.mapMargin;
      return col >= 1 - m && col <= state.map.cols + m && row >= 1 - m && row <= state.map.rows + m;
    },

    facingOnEntry(state, ship, from, toHex) {
      const { effect } = gravityAlong(state.planets.map((p) => p.hex), [...from.path, { hex: toHex }], ship.startSpeed ? advOf(ship).pulled : null);
      return typeof effect === 'number' ? (from.facing + effect + 6) % 6 : from.facing;
    },

    enterHex(ctx, ship, step) {
      // A ship whose scenario has it leave by the map edge is gone as soon as it crosses.
      if (ordnance(ctx.state).exits?.includes(ship.id) && !onMap(ctx.state.map, step.to)) {
        Object.assign(ship, { hex: step.from, facing: step.fromFacing });
        ctx.rules.leaveMap(ctx, ship);
        return;
      }
      const a = advOf(ship);
      if (step.orbit) a.pulled = null;
      else {
        if (step.index === 1 && !ship.startSpeed) a.pulled = null;
        const g = gravityAlong(ctx.state.planets.map((p) => p.hex), [{ hex: step.from, facing: step.fromFacing }, { hex: step.to }], a.pulled);
        a.pulled = g.pulled;
        if (g.effect === 'crash') { ctx.rules.crash(ctx, ship); return; }
        if (g.effect) ctx.emit({ type: 'gravity', ship: ship.id, hex: step.to, turn: g.effect < 0 ? 'L' : 'R' });
      }
      ordnance(ctx.state).pending.push(...meetSeekers(ctx, ship));
    },

    defenseFor(state, shot) {
      const type = defenseUsed(shot.weapon, state.ships[shot.target], state.ships[shot.ship]);
      const row = this.combatTable[shot.weapon];
      return { type, value: row[type], halved: row.halved.includes(type) };
    },

    chanceParts(state, shot) {
      const parts = base.chanceParts.call(this, state, shot);
      const penalty = combatControlPenalty(state.ships[shot.ship]);
      return penalty ? [...parts, { label: 'combatControl', value: penalty }] : parts;
    },

    maxIcm(state, shot) {
      if (!this.combatTable[shot.weapon].icm) return 0;
      return icmHelpers(state, state.ships[shot.target]).reduce((n, s) => n + s.defenses.icm, 0);
    },

    applyHit(ctx, shot) {
      rollDamage(ctx, ctx.state.ships[shot.target], WEAPONS[shot.weapon], { half: !!shot.halved, cause: shot.weapon, by: shot.ship, options });
    },

    view: (state, side) => hideSecrets(base.view(state, side), side),

    phases: {
      screens: {
        side: 'active',
        enter(ctx) {
          for (const s of Object.values(ctx.state.ships)) advOf(s); // note what every ship was built with
          ordnance(ctx.state);
          return fleet(ctx.state, ctx.state.active).some((s) => s.screen || screensFor(s).length) ? undefined : 'skip';
        },
      },
      seekers: {
        side: 'active',
        enter(ctx) {
          const { state } = ctx;
          const mine = ordnance(state).seekers.filter((s) => s.side === state.active);
          if (mine.some((s) => !s.active)) return undefined; // the owner chooses
          ordnance(state).pending.push(...moveSeekers(ctx, state.active));
          return resolvePending(ctx, options) ? 'skip' : undefined;
        },
      },
      movement: {
        side: 'active',
        enter(ctx) {
          setScreensAside(ctx);
          base.phases.movement.enter(ctx);
          putScreensBack(ctx);
          for (const s of fleet(ctx.state, ctx.state.active)) {
            const a = advOf(s);
            if (!a.navigation) continue;
            s.mustEvade = false; // it is turning in every hex anyway
            const [roll] = ctx.d10(1);
            a.navTurn = roll <= 5 ? 'L' : 'R';
            ctx.emit({ type: 'navigationRoll', ship: s.id, roll, turn: a.navTurn });
          }
        },
        exit(ctx) {
          putScreensBack(ctx);
          base.phases.movement.exit(ctx);
        },
      },
      mines: {
        side: 'active',
        enter(ctx) {
          ordnance(ctx.state).pending.push(...triggerMines(ctx, ctx.state.active));
          return resolvePending(ctx, options) ? 'skip' : undefined;
        },
      },
      fires: { side: 'active', enter(ctx) { burnFires(ctx, options); return 'skip'; } },
      repairA: repairPhase('A', false),
      repairB: repairPhase('B', true),
    },

    actions: {
      // { raise: { shipId: type }, lower: [shipId] }. Raising a screen replaces the one that is up.
      screens: {
        phase: 'screens',
        check(state, action) {
          const ids = [...Object.keys(action.raise ?? {}), ...(action.lower ?? [])];
          if (new Set(ids).size !== ids.length) return 'Raise or lower one screen on each ship.';
          for (const shipId of ids) {
            const ship = state.ships[shipId];
            if (!active(ship) || ship.side !== state.active) return `${shipId} is not one of the moving side's ships.`;
            const type = action.raise?.[shipId];
            if (type ? !screensFor(ship).includes(type) : !ship.screen) return `${ship.name} cannot do that with its screens now.`;
          }
          return null;
        },
        apply(ctx, action) {
          for (const shipId of [...(action.lower ?? []), ...Object.keys(action.raise ?? {})]) {
            const ship = ctx.state.ships[shipId];
            if (ship.screen) ctx.emit({ type: 'screenDown', ship: shipId, screen: ship.screen.type });
            ship.screen = null;
            const type = action.raise?.[shipId];
            if (!type) continue;
            if (type === 'maskingScreen') ship.defenses[type] -= 1;
            ship.screen = { type, hex: ship.hex };
            ctx.emit({ type: 'screenUp', ship: shipId, screen: type });
          }
          ctx.nextPhase();
        },
      },
      seekers: {
        phase: 'seekers',
        check(state, action) {
          if (!Array.isArray(action.activate)) return 'List the seekers to activate, or an empty list.';
          const own = ordnance(state).seekers.filter((s) => s.side === state.active && !s.active).map((s) => s.id);
          return action.activate.every((x) => own.includes(x)) ? null : 'That is not one of your waiting seekers.';
        },
        apply(ctx, action) {
          ordnance(ctx.state).pending.push(...moveSeekers(ctx, ctx.state.active, action.activate));
          if (resolvePending(ctx, options)) ctx.nextPhase();
        },
      },
      place: {
        phase: 'movement',
        check(state, action) {
          const ship = state.ships[action.ship];
          if (!active(ship) || ship.side !== state.active) return `${action.ship} is not one of the moving side's ships.`;
          if (!Array.isArray(action.items) || !action.items.length) return 'List what to place, and where.';
          if (ship.docked) return `${ship.name} is docked.`;
          return checkDrop(state, ship, action.items);
        },
        apply: (ctx, action) => drop(ctx, ctx.state.ships[action.ship], action.items),
      },
      move: {
        phase: 'movement',
        check(state, action, rules) {
          const problem = base.actions.move.check(state, action, rules);
          return problem || navigationProblem(state.ships[action.ship], action.steps ?? '');
        },
        apply: moveShip,
      },
      orbit: {
        ...base.actions.orbit,
        apply(ctx, action) {
          const ship = ctx.state.ships[action.ship];
          // Stopping to orbit uses ADF. A ship already in orbit is not changing speed.
          if (!ship.orbit && tornApart(ctx, ship, Math.min(ship.startSpeed, ship.adf), 0)) return;
          setScreensAside(ctx);
          base.actions.orbit.apply(ctx, action);
          putScreensBack(ctx);
        },
      },
      endMovement: {
        phase: 'movement',
        check(state, action, rules) {
          const copy = structuredClone(state);
          for (const s of wayward(copy)) {
            if (forcedMoves(copy, s).length && checkAction(copy, { type: 'move', ship: s.id, steps: forcedSteps(s, s.startSpeed) })) {
              return `${s.name} needs a move: a planet is in its way.`;
            }
            s.moved = true;
          }
          return base.actions.endMovement.check(copy, action, rules);
        },
        apply(ctx, action) {
          for (const s of wayward(ctx.state)) {
            if (forcedMoves(ctx.state, s).length) moveShip(ctx, { ship: s.id, steps: forcedSteps(s, s.startSpeed) });
            else ctx.rules.crash(ctx, s);
          }
          setScreensAside(ctx); // put back as the phase ends
          base.actions.endMovement.apply(ctx, action);
        },
      },
      react: {
        reaction: true,
        phase: ['defensiveFire', 'offensiveFire', 'seekers', 'mines'],
        // icm is a number (the target's own go first) or { shipId: count }.
        check(state, action, rules) {
          const { reaction } = state;
          if (typeof action.icm !== 'object' || action.icm === null) return base.actions.react.check(state, action, rules);
          if (action.evade && !reaction.canEvade) return 'That ship cannot evade this attack.';
          return checkIcm(state, targetOf(state, reaction), action.icm, hexTest(state, reaction));
        },
        apply(ctx, action) {
          const { state } = ctx;
          const icm = action.icm ?? 0;
          if (isOrdnancePhase(state)) {
            const attack = ordnance(state).pending.shift();
            state.reaction = null;
            resolveAttack(ctx, attack, icm, options);
            if (resolvePending(ctx, options)) ctx.nextPhase();
            return;
          }
          const target = targetOf(state, state.reaction);
          const launched = typeof icm === 'number' ? spendIcm(state, target, icm) : spendNamed(state, icm);
          const total = Object.values(launched).reduce((a, b) => a + b, 0);
          if (total) {
            ctx.emit({ type: 'interceptors', target: target.id, launched });
            // The engine takes the whole number from the target, so lend it what was just spent.
            target.defenses.icm = (target.defenses.icm || 0) + total;
          }
          base.actions.react.apply(ctx, { ...action, icm: total });
        },
      },
      // { plans: { shipId: [{ system: 'adf', points: 50 }] } }. See repairable(ship) for the systems.
      repair: {
        phase: ['repairA', 'repairB'],
        check(state, action) {
          for (const [shipId, plan] of Object.entries(action.plans ?? {})) {
            const ship = state.ships[shipId];
            if (!active(ship) || ship.side !== whoActs(state)) return `${shipId} is not one of your ships.`;
            const problem = checkRepairs(ship, plan, options);
            if (problem) return problem;
          }
          return null;
        },
        apply(ctx, action) {
          ordnance(ctx.state).plans[whoActs(ctx.state)] = action.plans ?? {};
          ctx.nextPhase();
        },
      },
    },
  });
}

/** Ships with damaged navigation that are under way and have no orders yet. */
const wayward = (state) => fleet(state, state.active)
  .filter((s) => !s.moved && !s.docked && !s.orbit && s.startSpeed > 0 && outOfControl(s));

/** Screens this ship could raise now, instead of the one that is up. */
export const screensFor = (ship) => ALL_SCREENS.filter((t) => ship.screen?.type !== t && canRaise(ship, t));

/** What the screens phase offers: { shipId: { up: type | null, canRaise: [types] } }. */
export const screenOptions = (state) => Object.fromEntries(fleet(state, state.active)
  .map((s) => [s.id, { up: s.screen?.type ?? null, canRaise: screensFor(s) }])
  .filter(([, o]) => o.up || o.canRaise.length));

/**
 * Every move a ship may make, in the engine's reachable() form. Use this instead of reachable() in the
 * Advanced game: it knows about damaged navigation, and marks moves that end in the planet (`crashes`)
 * or risk tearing the ship apart (`breakChance`, in percent).
 */
export function legalMoves(state, shipId) {
  const ship = state.ships[shipId];
  const forced = outOfControl(ship);
  const free = reachable(state, shipId);
  const moves = !forced ? free : [
    ...free.filter((m) => m.speed === 0),
    ...(free.length ? forcedMoves(state, ship) : []).filter((a) => a.steps).map((action) => {
      return { action, ...trace(state, action).path.at(-1), speed: count(action.steps, 'F'), left: false, dock: [] };
    }),
  ];
  return moves.map((m) => ({ ...m, ...moveRisk(state, m.action) }));
}

/** Follows a move without the engine's planner, which is slow to call once per move. */
function trace(state, action) {
  const ship = state.ships[action.ship];
  const planets = state.planets.map((p) => p.hex);
  const path = [{ hex: moveOrigin(state, action.ship), facing: action.facing ?? ship.facing }];
  let pulled = ship.startSpeed ? advOf(ship).pulled : null;
  for (const c of action.steps ?? '') {
    const here = path.at(-1);
    if (c === 'F') {
      const hex = neighbor(here.hex, here.facing);
      const g = gravityAlong(planets, [here, { hex }], pulled);
      if (g.effect === 'crash') return { path: [...path, { hex, facing: here.facing }], crashes: true };
      pulled = g.pulled;
      path.push({ hex, facing: turnBy(here.facing, g.effect) });
    } else here.facing = turnBy(here.facing, c === 'R' ? 1 : -1);
  }
  return { path, crashes: false };
}

/** { crashes, breakChance } for a legal move. */
export function moveRisk(state, action) {
  const ship = state.ships[action.ship];
  if (action.type === 'orbit') return { crashes: false, breakChance: ship.orbit ? 0 : breakChance(ship, Math.min(ship.startSpeed, ship.adf), 0) };
  return {
    crashes: trace(state, action).crashes,
    breakChance: breakChance(ship, Math.abs(count(action.steps, 'F') - ship.startSpeed), count(action.steps, 'LR')),
  };
}

/**
 * Mines and seekers laid before the game: spread the result into a scenario's setup().data.
 * items: [{ side, kind: 'mine' | 'seeker', hex }]. Take them off the minelayer's own supply yourself.
 * exits: ids of ships that leave the battle for good when they cross the printed map edge.
 */
export function laidBeforehand(items = [], exits = []) {
  const state = { data: { adv: { ...emptyOrdnance(), exits: [...exits] } } };
  for (const { side, kind, hex } of items) place(state, side, kind, hex);
  return state.data;
}

export const advancedRules = createAdvancedRules();
registerRules(advancedRules);

/** The Advanced options in force for this game. */
export const optionsOf = (state) => getRules(state).advanced;
