// Per-ship Advanced record, kept on ship.data.adv.
// The engine reads ship.adf, ship.mr, mount.disabled and ship.defenses, so those always hold what works NOW.
// What damage took away is remembered here until it is repaired.
import { CLASSES } from './tables.js';

const LIMITED = ['maskingScreen', 'icm'];
export const POWERED_SCREENS = ['protonScreen', 'electronScreen', 'stasisScreen'];

/** The ship's Advanced record, created from its undamaged numbers on first use. */
export function advOf(ship) {
  ship.data ??= {};
  ship.data.adv ??= {
    baseAdf: ship.adf,
    baseMr: ship.mr,
    dcr: ship.data.dcr ?? CLASSES[ship.cls]?.dcr ?? Math.ceil(ship.maxHull / 2), // stations: half their hull points
    fitted: Object.keys(ship.defenses ?? {}).filter((d) => ship.defenses[d]),
    wreckedDefenses: {},
    power: false,
    combatControl: false,
    navigation: false,
    navTurn: null,
    damageControl: false,
    fire: false,
    beyondRepair: [],
    pulled: null,
  };
  return ship.data.adv;
}

/** Points of damage control available: half, rounded up, after a damage control hit. */
export const currentDcr = (ship) => {
  const a = advOf(ship);
  return a.damageControl ? Math.ceil(a.dcr / 2) : a.dcr;
};

export const hullDamage = (ship) => ship.maxHull - ship.hull;

/** Fitted and not wrecked. A limited system with none left still counts, because it can still be hit. */
export const hasDefense = (ship, type) => advOf(ship).fitted.includes(type) && !(type in advOf(ship).wreckedDefenses);

/** Interceptor missiles this ship could launch now. */
export const usableIcm = (ship) =>
  ship.status === 'active' && !ship.docked && !advOf(ship).power && hasDefense(ship, 'icm') ? ship.defenses.icm : 0;

/** Can this screen be raised now? */
export const canRaise = (ship, type) =>
  type !== 'icm' && type !== 'reflectiveHull' && !advOf(ship).power && hasDefense(ship, type) &&
  (!LIMITED.includes(type) || ship.defenses[type] > 0);

/** Drifting ships have lost all of both ADF and MR. Stations never had any, so they do not count. */
export const isDrifting = (ship) => {
  const a = advOf(ship);
  return ship.adf === 0 && ship.mr === 0 && a.baseAdf + a.baseMr > 0;
};
