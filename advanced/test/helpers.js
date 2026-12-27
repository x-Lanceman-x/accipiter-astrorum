import { CLASSES, WEAPONS } from '../tables.js';

/** A ship in the engine's format, at full strength unless told otherwise. */
export function ship(id, cls, side = 'A', over = {}) {
  const c = CLASSES[cls] ?? { hull: 100, adf: 0, mr: 0, weapons: {}, defenses: { reflectiveHull: true } };
  const mounts = [];
  for (const [type, n] of Object.entries(over.weapons ?? c.weapons)) {
    const { code, ltd } = WEAPONS[type];
    if (ltd) mounts.push({ id: code, type, ammo: n, maxAmmo: n });
    else for (let i = 1; i <= n; i++) mounts.push({ id: `${code}${i}`, type, ammo: null, maxAmmo: null });
  }
  const { weapons, defenses, ...rest } = over;
  return {
    id, name: id, side, cls, status: 'active', hull: c.hull, maxHull: c.hull, adf: c.adf, mr: c.mr,
    hex: '1010', facing: 0, speed: 0, mounts, defenses: { ...(defenses ?? c.defenses) },
    screen: null, orbit: null, docked: null, data: {}, path: [], ...rest,
  };
}

/** A context whose dice are the ones listed, in order. Running out of dice, or having some left, is an error. */
export function table(ships, dice = [], over = {}) {
  const left = [...dice];
  const events = [];
  const next = () => {
    if (!left.length) throw new Error('unexpected dice roll');
    return left.shift();
  };
  return {
    state: { turn: 1, active: 'A', planets: [], data: {}, ships: Object.fromEntries(ships.map((s) => [s.id, s])), ...over },
    events, left, emit: (e) => events.push(e), d100: next, d10: (n = 1) => Array.from({ length: n }, next),
    damage(s, points) { s.hull = Math.max(0, s.hull - points); },
  };
}
