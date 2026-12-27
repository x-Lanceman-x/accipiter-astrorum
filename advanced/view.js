// What one side may know. The computer opponent must only ever be given this, never the real state.
import { ordnance, isPlaced } from './ordnance.js';

/**
 * Hides from a copied state what `side` may not see: enemy mines, enemy seekers not yet activated, how
 * many of either the enemy still carries, its repair plan, and anything that would give those away.
 */
export function hideSecrets(copy, side) {
  const o = ordnance(copy);
  o.mines = o.mines.filter((m) => m.side === side);
  o.seekers = o.seekers.filter((s) => s.side === side || s.active);
  o.nextId = 0;
  for (const other of Object.keys(o.plans)) if (other !== side) delete o.plans[other];
  for (const ship of Object.values(copy.ships)) {
    if (ship.side !== side) for (const m of ship.mounts) if (isPlaced(m)) m.ammo = null; // null: unknown
  }
  // A pause for the enemy to activate seekers would say that it has some.
  if (copy.phase === 'seekers' && copy.active !== side && !copy.reaction) copy.phase = 'screens';
  return copy;
}

/** The events `side` may see. Pass every list of events through this before showing it or giving it to an AI. */
export const eventsFor = (events, side) =>
  events.filter((e) => (!e.visibleTo || e.visibleTo === side) && !(e.type === 'phase' && e.phase === 'seekers' && e.active !== side));
