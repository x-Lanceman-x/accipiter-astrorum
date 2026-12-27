// Repair turns (printed p. 14).
import { OPTIONS } from './tables.js';
import { advOf, currentDcr, hullDamage } from './ship.js';

const FLAGS = ['fire', 'power', 'combatControl', 'navigation', 'damageControl'];

export const isRepairTurn = (turnJustFinished, options = OPTIONS) => turnJustFinished % options.repairInterval === 0;

/** What can be worked on, and in how many separate blocks: { adf: 2, LB1: 1, fire: 1, ... }. */
export function repairable(ship, options = OPTIONS) {
  const a = advOf(ship);
  const out = {};
  if (ship.adf < a.baseAdf) out.adf = a.baseAdf - ship.adf;
  if (ship.mr < a.baseMr) out.mr = a.baseMr - ship.mr;
  for (const m of ship.mounts) if (m.disabled) out[m.id] = 1;
  for (const d of Object.keys(a.wreckedDefenses)) out[d] = 1;
  for (const f of FLAGS) if (a[f]) out[f] = 1;
  if (hullDamage(ship) > 0) out.hull = options.hullRepairsPerTurn;
  for (const key of a.beyondRepair) delete out[key];
  return out;
}

/** Null if the plan is allowed, or a sentence saying why not. plan: [{ system: 'adf', points: 50 }, ...] */
export function checkRepairs(ship, plan, options = OPTIONS) {
  if (!Array.isArray(plan)) return 'Repairs must be a list.';
  const can = repairable(ship, options);
  const used = {};
  let total = 0;
  for (const item of plan) {
    const { system, points } = item ?? {};
    if (!Number.isInteger(points) || points < 1) return 'Each repair needs at least 1 damage control point.';
    if (!Object.hasOwn(can, system)) return `${ship.name ?? ship.id} has nothing to repair there.`;
    used[system] = (used[system] ?? 0) + 1;
    if (used[system] > can[system]) return 'That is more repair attempts than the damage allows.';
    total += points;
  }
  return total > currentDcr(ship) ? `${ship.name ?? ship.id} has only ${currentDcr(ship)} damage control points.` : null;
}

function restore(ctx, ship, system) {
  const a = advOf(ship);
  if (system === 'adf') { ship.adf += 1; return {}; }
  if (system === 'mr') { ship.mr += 1; return {}; }
  if (system === 'hull') {
    const points = Math.min(ctx.d10(1)[0], hullDamage(ship));
    ship.hull += points;
    return { points };
  }
  if (FLAGS.includes(system)) {
    a[system] = false;
    if (system === 'navigation') a.navTurn = null;
    return {};
  }
  if (system in a.wreckedDefenses) {
    ship.defenses[system] = a.wreckedDefenses[system];
    delete a.wreckedDefenses[system];
    return {};
  }
  ship.mounts.find((m) => m.id === system).disabled = false;
  return {};
}

/** Rolls every attempt in a plan that checkRepairs allowed. */
export function makeRepairs(ctx, ship, plan) {
  const a = advOf(ship);
  for (const { system, points } of plan) {
    const roll = ctx.d100();
    const fixed = roll <= points && roll < 90; // 90-00 always fails
    const hopeless = roll >= 99; // needs a dock from now on
    const extra = fixed ? restore(ctx, ship, system) : {};
    if (hopeless && !a.beyondRepair.includes(system)) a.beyondRepair.push(system);
    ctx.emit({ type: 'repair', ship: ship.id, system, chance: Math.min(points, 89), roll, fixed, hopeless, ...extra });
  }
}
