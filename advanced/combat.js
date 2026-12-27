// To-hit rules that change in the Advanced game (printed pp. 11-13).
import { WEAPONS, COMBAT_TABLE, HALF_DAMAGE, OPTIONS } from './tables.js';
import { advOf, usableIcm } from './ship.js';

/** One row of the combat table and the range for a weapon, with the disputed numbers filled in. */
export const weaponRange = (weapon, options = OPTIONS) =>
  weapon === 'electronBattery' ? options.electronBatteryRange : WEAPONS[weapon].range;

/** Defenses working on the target now. */
export function activeDefenses(ship) {
  const up = [];
  if (ship.defenses?.reflectiveHull) up.push('reflectiveHull');
  if (ship.screen) up.push(ship.screen.type);
  return up;
}

/**
 * The combat table column to use. A defense that draws the weapon in (worse than having none) always
 * counts; otherwise the best one does. A laser fired out of a masking cloud is treated as fired into one.
 */
export function defenseUsed(weapon, target, attacker = null) {
  const row = COMBAT_TABLE[weapon];
  const up = activeDefenses(target);
  const laser = weapon === 'laserCannon' || weapon === 'laserBattery';
  if (laser && attacker?.screen?.type === 'maskingScreen' && !up.includes('maskingScreen')) up.push('maskingScreen');
  if (!up.length) return 'none';
  const attracting = up.filter((d) => row[d] > row.none);
  if (attracting.length) return attracting.reduce((a, b) => (row[b] > row[a] ? b : a));
  return up.reduce((a, b) => (row[b] < row[a] ? b : a));
}

export const isHalved = (weapon, defense, options = OPTIONS) =>
  weapon === 'laserCannon' && !options.laserCannonHalvedByMask ? false : (HALF_DAMAGE[weapon]?.includes(defense) ?? false);

/** Interceptors that can defend `target`: its own and those of friendly ships in the same hex. */
export function icmHelpers(state, target, sameHex = (s) => s.hex === target.hex) {
  return Object.values(state.ships)
    .filter((s) => s.side === target.side && usableIcm(s) > 0 && (s.id === target.id || sameHex(s)))
    .sort((a, b) => (b.id === target.id) - (a.id === target.id));
}

/** Null if these launches ({ shipId: count }) are allowed for the target, or a sentence. */
export function checkIcm(state, target, launches, sameHex) {
  const helpers = icmHelpers(state, target, sameHex).map((s) => s.id);
  for (const [id, n] of Object.entries(launches)) {
    if (!Number.isInteger(n) || n < 0) return 'Launch a whole number of interceptors.';
    if (n > 0 && !helpers.includes(id)) return 'That ship cannot launch interceptors for this target.';
    if (n > (state.ships[id] ? usableIcm(state.ships[id]) : 0)) return 'That ship does not have that many interceptors.';
  }
  return null;
}

/** Spends `n` interceptors, the target's own first, then its neighbours'. Returns { shipId: count }. */
export function spendIcm(state, target, n, sameHex) {
  const used = {};
  for (const s of icmHelpers(state, target, sameHex)) {
    const take = Math.min(n, usableIcm(s));
    if (take > 0) { s.defenses.icm -= take; used[s.id] = take; n -= take; }
  }
  return used;
}

/** Spends exactly what was named: { shipId: count }. */
export function spendNamed(state, launches) {
  for (const [id, n] of Object.entries(launches)) if (n) state.ships[id].defenses.icm -= n;
  return launches;
}

/** 01-05 always hits and 96-00 always misses. */
export const isHit = (roll, chance) => roll <= 5 || (roll < 96 && roll <= chance);

/** The extra -10% for a ship whose combat control is damaged. */
export const combatControlPenalty = (attacker) => (attacker && advOf(attacker).combatControl ? -10 : 0);
