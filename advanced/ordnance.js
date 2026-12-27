// Mines and seeker missiles (printed pp. 11 and 14).
// state.data.adv.mines    [{ id, side, hex }]
// state.data.adv.seekers  [{ id, side, hex, active, speed }]
// Both are secret from the other side until they go off or are activated; see view.js.
import { neighbor, distance } from '../engine/hex.js';
import { WEAPONS, COMBAT_TABLE } from './tables.js';
import { defenseUsed, isHit, icmHelpers, spendIcm, spendNamed } from './combat.js';
import { rollWeaponDamage } from './damage.js';

export const SEEKER_STEP = 2;
export const SEEKER_LAST_MOVE = 12;

export const emptyOrdnance = () => ({ mines: [], seekers: [], nextId: 1, activated: 0, pending: [], plans: {} });
export const ordnance = (state) => (state.data.adv ??= emptyOrdnance());

const isStation = (s) => s.cls === 'spaceStation';
const targetable = (s) => s.status === 'active' && !(s.docked && ['fighter', 'assaultScout'].includes(s.cls));
/** Seekers ignore stations. */
const drawsSeekers = (s) => targetable(s) && !isStation(s);

/** Null, or why `side` cannot put this there. Never hints at the other side's mines. */
export function checkPlace(state, side, kind, hex) {
  if (kind !== 'mine' && kind !== 'seeker') return 'Only mines and seekers can be placed.';
  if (state.planets.some((p) => p.hex === hex)) return 'A planet is in that hex.';
  if (kind === 'mine' && ordnance(state).mines.some((m) => m.side === side && m.hex === hex)) return 'You have already mined that hex.';
  return null;
}

export function place(state, side, kind, hex) {
  const o = ordnance(state);
  const item = { id: `${kind}-${o.nextId++}`, side, hex };
  if (kind === 'mine') o.mines.push(item);
  else o.seekers.push({ ...item, active: false, speed: 0 });
  return item;
}

/** Hexes a ship can drop into this turn: everything it passed through, or where it sits. */
export const dropHexes = (ship) => [...new Set((ship.path?.length ? ship.path : [ship]).map((p) => p.hex))];

export function checkDrop(state, ship, drops) {
  const left = { mine: 0, seeker: 0 };
  for (const m of ship.mounts) if (m.type in left) left[m.type] += m.ammo;
  const mined = new Set();
  for (const { kind, hex } of drops) {
    const why = checkPlace(state, ship.side, kind, hex);
    if (why) return why;
    if (!dropHexes(ship).includes(hex)) return 'The ship did not pass through that hex.';
    if (kind === 'mine' && mined.has(hex)) return 'Only one group of mines fits in a hex.';
    if (kind === 'mine') mined.add(hex);
    if (--left[kind] < 0) return `${ship.name ?? ship.id} has none of those left.`;
  }
  return null;
}

export function drop(ctx, ship, drops) {
  for (const { kind, hex } of drops) {
    ship.mounts.find((m) => m.type === kind && m.ammo > 0).ammo -= 1;
    place(ctx.state, ship.side, kind, hex);
    ctx.emit({ type: 'placed', kind, hex, ship: ship.id, visibleTo: ship.side });
  }
}

/** Hexes a ship entered in its latest move. path[0] is where it started, so that one does not count. */
export const enteredHexes = (ship) => new Set((ship.path ?? []).slice(1).map((p) => p.hex));

/**
 * After all movement: sets off every mined hex the moving side entered, and returns the attacks to
 * resolve, one for each ship and hex. The mines are used up even if every attack misses.
 */
export function triggerMines(ctx, side) {
  const o = ordnance(ctx.state);
  const attacks = [];
  const movers = Object.values(ctx.state.ships).filter((s) => s.side === side && targetable(s));
  o.mines = o.mines.filter((mine) => {
    if (mine.side === side) return true;
    const hit = movers.filter((s) => enteredHexes(s).has(mine.hex));
    if (!hit.length) return true;
    ctx.emit({ type: 'minesExplode', hex: mine.hex, side: mine.side, ships: hit.map((s) => s.id) });
    for (const s of hit) attacks.push({ weapon: 'mine', side: mine.side, target: s.id, hex: mine.hex });
    return false;
  });
  return attacks;
}

const pick = (ctx, list) => (list.length > 1 ? list[(ctx.d100() - 1) % list.length] : list[0]);

function detonate(ctx, seeker, ships) {
  const o = ordnance(ctx.state);
  o.seekers = o.seekers.filter((s) => s !== seeker);
  const size = Math.max(...ships.map((s) => s.maxHull));
  const target = ships.length ? pick(ctx, ships.filter((s) => s.maxHull === size)) : null;
  ctx.emit({ type: 'seekerExplodes', id: seeker.id, hex: seeker.hex, target: target?.id ?? null });
  return target && { weapon: 'seeker', side: seeker.side, target: target.id, hex: seeker.hex };
}

const shipsIn = (state, hex) => Object.values(state.ships).filter((s) => drawsSeekers(s) && s.hex === hex);

/** Shortest route that goes round planets. Seekers turn freely, so facing does not matter. */
function route(state, from, to) {
  const blocked = new Set(state.planets.map((p) => p.hex));
  const reach = distance(from, to) + 4;
  const cameFrom = new Map([[from, null]]);
  for (let edge = [from]; edge.length && !cameFrom.has(to); ) {
    const next = [];
    for (const hex of edge) {
      for (let f = 0; f < 6; f++) {
        const n = neighbor(hex, f);
        if (cameFrom.has(n) || blocked.has(n) || distance(n, to) > reach) continue;
        cameFrom.set(n, hex);
        next.push(n);
      }
    }
    edge = next;
  }
  const path = [];
  for (let h = to; h && h !== from; h = cameFrom.get(h)) path.unshift(h);
  return path;
}

/**
 * Start of `side`'s movement phase: activates the chosen seekers, then moves all that side's active
 * ones. Each picks the closest ship of either side once, then flies at it, and goes off in the first
 * hex holding a ship. Returns the attacks to resolve.
 */
export function moveSeekers(ctx, side, activate = []) {
  const { state } = ctx;
  const o = ordnance(state);
  for (const s of o.seekers) {
    if (s.side === side && !s.active && activate.includes(s.id)) {
      s.active = true;
      s.id = `active-${++o.activated}`; // the old number would tell the enemy how many were laid
      ctx.emit({ type: 'seekerActivated', id: s.id, hex: s.hex, side });
    }
  }
  const attacks = [];
  for (const s of o.seekers.filter((x) => x.side === side && x.active)) {
    s.speed += SEEKER_STEP;
    const targets = Object.values(state.ships).filter(drawsSeekers);
    const near = Math.min(...targets.map((t) => distance(s.hex, t.hex)));
    const target = pick(ctx, targets.filter((t) => distance(s.hex, t.hex) === near));
    const path = target ? route(state, s.hex, target.hex) : [];
    const flown = [s.hex];
    let found = shipsIn(state, s.hex);
    while (!found.length && path.length && flown.length <= s.speed) {
      s.hex = path.shift();
      flown.push(s.hex);
      found = shipsIn(state, s.hex);
    }
    ctx.emit({ type: 'seekerMoved', id: s.id, path: flown, target: target?.id ?? null });
    if (found.length || s.speed >= SEEKER_LAST_MOVE) {
      const attack = detonate(ctx, s, found);
      if (attack) attacks.push(attack);
    }
  }
  return attacks;
}

/** A ship has just entered ship.hex: every active seeker waiting there goes off. Returns the attacks. */
export function meetSeekers(ctx, ship) {
  if (!drawsSeekers(ship)) return [];
  return ordnance(ctx.state).seekers
    .filter((s) => s.active && s.hex === ship.hex)
    .map((s) => detonate(ctx, s, shipsIn(ctx.state, s.hex)));
}

/** Which friendly ships count as sharing the hex where this attack happens. */
export const sharesHex = (attack) => (s) => s.hex === attack.hex || (attack.weapon === 'mine' && enteredHexes(s).has(attack.hex));

export const maxAttackIcm = (state, attack) =>
  icmHelpers(state, state.ships[attack.target], sharesHex(attack)).reduce((n, s) => n + s.defenses.icm, 0);

/** What a mine or seeker needs to roll, before interceptors. */
export function attackChance(state, attack) {
  const defense = defenseUsed(attack.weapon, state.ships[attack.target]);
  return { defense, chance: COMBAT_TABLE[attack.weapon][defense] };
}

/** Rolls one mine or seeker attack, after its target's owner has said how many interceptors to launch. */
export function resolveAttack(ctx, attack, icm = 0, options = undefined) {
  const target = ctx.state.ships[attack.target];
  if (target.status !== 'active' || target.hull <= 0) return null;
  const launched = typeof icm === 'number' ? spendIcm(ctx.state, target, icm, sharesHex(attack)) : spendNamed(ctx.state, icm);
  const count = Object.values(launched).reduce((a, b) => a + b, 0);
  const { defense, chance: base } = attackChance(ctx.state, attack);
  const chance = base + COMBAT_TABLE[attack.weapon].icm * count;
  const roll = ctx.d100();
  const hit = isHit(roll, chance);
  ctx.emit({ type: 'ordnanceAttack', ...attack, defense, base, icm: count, launched, chance, roll, hit });
  if (hit) rollWeaponDamage(ctx, target, attack.weapon, { options });
  return hit;
}

/** Mines and seekers: carried, but never fired. */
export const isPlaced = (mount) => WEAPONS[mount.type]?.placed === true;
