// The Damage Table (printed pp. 12-13), fires, and ships breaking apart (p. 13).
import { WEAPONS, damageResult, OPTIONS } from './tables.js';
import { advOf, hasDefense, hullDamage, POWERED_SCREENS } from './ship.js';

/** What a fire does: +20 on the table, 1d10 to the hull. */
export const FIRE = { dtm: 20, dice: [1, 0] };

function rollDice(ctx, [count, plus]) {
  return ctx.d10(count).reduce((a, b) => a + b, plus);
}

function hitHull(ctx, ship, source, times, half) {
  const rolled = rollDice(ctx, source.dice) * times;
  const points = half ? Math.ceil(rolled / 2) : rolled;
  return { effect: 'hull', points, times, half };
}

function loseMovement(ship, stat, base, lose) {
  if (ship[stat] <= 0) return null;
  const wanted = lose === 'all' ? ship[stat] : lose === 'half' ? Math.ceil(base / 2) : 1;
  const points = Math.min(wanted, ship[stat]);
  ship[stat] -= points;
  return { effect: stat, points };
}

function wreckWeapon(ship, list, options) {
  for (const type of list) {
    const mount = ship.mounts.find((m) => m.type === type && !m.disabled);
    if (mount) {
      mount.disabled = true;
      return { effect: 'weapon', system: mount.id };
    }
    if (options.wreckedSystem === 'hull' && ship.mounts.some((m) => m.type === type)) return null;
  }
  return null;
}

function wreckDefense(ship, list, options) {
  const a = advOf(ship);
  for (const type of list) {
    if (hasDefense(ship, type)) {
      a.wreckedDefenses[type] = ship.defenses[type];
      ship.defenses[type] = typeof ship.defenses[type] === 'number' ? 0 : false;
      // A masking cloud that is already out stays; a powered screen drops. (The cloud is a guess, by
      // analogy with the power short circuit.)
      if (ship.screen?.type === type && POWERED_SCREENS.includes(type)) ship.screen = null;
      return { effect: 'defense', system: type };
    }
    if (options.wreckedSystem === 'hull' && type in a.wreckedDefenses) return null;
  }
  return null;
}

function shortCircuit(ship) {
  const a = advOf(ship);
  if (a.power || !['icm', 'maskingScreen', ...POWERED_SCREENS].some((d) => hasDefense(ship, d))) return null;
  a.power = true;
  if (POWERED_SCREENS.includes(ship.screen?.type)) ship.screen = null;
  return { effect: 'power' };
}

const flag = (ship, name) => {
  const a = advOf(ship);
  if (a[name]) return null;
  a[name] = true;
  return { effect: name };
};

function disaster(ship) {
  const a = advOf(ship);
  if (a.fire) return null; // it would be a second fire
  Object.assign(a, { fire: true, damageControl: true, combatControl: true });
  ship.adf = 0;
  ship.mr = 0;
  return { effect: 'disaster' };
}

/**
 * One roll on the Damage Table against a ship that has been hit. Does nothing to a ship already gone.
 * `source` is a weapon (or FIRE): anything with { dtm, dice }. `half` halves hull damage.
 */
export function rollDamage(ctx, ship, source, { half = false, cause = 'weapon', by = null, options = OPTIONS } = {}) {
  if (ship.status !== 'active' || ship.hull <= 0) return null;
  const a = advOf(ship);
  const roll = ctx.d100();
  const row = damageResult(roll + source.dtm);
  const did =
    row.kind === 'hull' ? hitHull(ctx, ship, source, row.times, half)
    : row.kind === 'drive' ? loseMovement(ship, 'adf', a.baseAdf, row.lose)
    : row.kind === 'steering' ? loseMovement(ship, 'mr', a.baseMr, row.lose)
    : row.kind === 'weapon' ? wreckWeapon(ship, row.list, options)
    : row.kind === 'defense' ? wreckDefense(ship, row.list, options)
    : row.kind === 'power' ? shortCircuit(ship)
    : row.kind === 'disaster' ? disaster(ship)
    : flag(ship, row.kind);
  // Nothing there left to break: an ordinary hull hit instead.
  const result = did ?? { ...hitHull(ctx, ship, source, 1, half), insteadOf: row.kind };
  const event = { type: 'damageRoll', ship: ship.id, by, cause, roll, modifier: source.dtm, modified: roll + source.dtm, ...result };
  ctx.emit(event);
  if (result.effect === 'hull') ctx.damage(ship, result.points, { by, weapon: cause, halved: half });
  return event;
}

export const rollWeaponDamage = (ctx, ship, weapon, opts) => rollDamage(ctx, ship, WEAPONS[weapon], { cause: weapon, ...opts });

/** Which side's burning ships roll at the start of `active`'s combat phase. */
export const fireSide = (active, options = OPTIONS) =>
  options.fireTiming === 'own' ? active : active === 'A' ? 'B' : 'A';

export function burnFires(ctx, options = OPTIONS) {
  const side = fireSide(ctx.state.active, options);
  const burnt = [];
  for (const ship of Object.values(ctx.state.ships)) {
    if (ship.side === side && ship.status === 'active' && advOf(ship).fire) {
      rollDamage(ctx, ship, FIRE, { cause: 'fire', options });
      burnt.push(ship);
    }
  }
  return burnt;
}

/** Percent chance that a ship with more than half its hull gone breaks apart on this maneuver. */
export function breakChance(ship, adfUsed, mrUsed) {
  const taken = hullDamage(ship);
  if (taken * 2 <= ship.maxHull) return 0;
  return (taken - Math.floor(ship.maxHull / 2)) * (adfUsed + mrUsed);
}

/** Rolls for breaking apart. Returns true if the ship is torn apart; no dice are used when it is not at risk. */
export function rollBreakApart(ctx, ship, adfUsed, mrUsed) {
  const chance = breakChance(ship, adfUsed, mrUsed);
  if (chance <= 0) return false;
  const roll = ctx.d100();
  const broke = roll <= chance;
  ctx.emit({ type: 'breakRoll', ship: ship.id, chance, roll, broke });
  return broke;
}
