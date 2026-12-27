// Working out legal shots and their chances. Nothing here changes the state.
import { distance, forwardField, hasClearPath } from './hex.js';
import { isActive } from './movement.js';

/** Why a mount cannot fire at all in this phase, or null. */
export function mountProblem(state, rules, ship, mount) {
  const w = rules.weapons[mount.type];
  if (!isActive(ship)) return `${ship.name} is not in play.`;
  if (mount.disabled) return `${ship.name}'s ${w.name} is out of action.`;
  if (mount.ammo !== null && mount.ammo <= 0) return `${ship.name} has no ${w.name} left.`;
  if (w.movingOnly && state.phase !== 'offensiveFire') return `A ${w.name} can be fired only in its own side's combat phase.`;
  if (ship.docked && !w.battery) return `${ship.name} is docked and can fire only its batteries.`;
  if (w.battery && mount.ammo !== null && state.options.rocketBatteryPer === 'gameTurn' && mount.lastTurn === state.turn) {
    return `${ship.name} has already fired a ${w.name} this game turn.`;
  }
  return null;
}

export function targetProblem(rules, shooter, target) {
  if (!isActive(target)) return 'That target is not in play.';
  if (target.side === shooter.side) return 'That target is on the same side.';
  if (target.docked && rules.classes[target.cls].safeWhenDocked) return `${target.name} cannot be attacked while docked.`;
  return null;
}

// Path entries the target can be shot at in. A ship that moved is not targeted in the hex it left.
function targetIndexes(state, target) {
  const last = target.path.length - 1;
  if (state.phase === 'offensiveFire' || last <= 0) return [Math.max(0, last)];
  const first = state.options.countStartHex ? 0 : 1;
  return target.path.map((_, i) => i).filter((i) => i >= first);
}

/** Every legal way for one mount to shoot one target, best chance first. */
export function shotOptions(state, rules, ship, mount, target) {
  if (mountProblem(state, rules, ship, mount) || targetProblem(rules, ship, target)) return [];
  const w = rules.weapons[mount.type];
  const planets = new Set(state.planets.map((p) => p.hex));
  const out = [];
  for (const at of targetIndexes(state, target)) {
    const hex = target.path[at]?.hex ?? target.hex;
    const range = distance(ship.hex, hex);
    if (range > w.range || !hasClearPath(ship.hex, hex, planets)) continue;
    let headOn = false;
    if (w.forward) {
      if (range > 0) {
        const field = forwardField(ship.hex, ship.facing, hex);
        if (!field) continue;
        headOn = field === 'center';
      } else {
        // Same hex: always allowed for the moving side. A defender must have had the
        // incoming ship in its forward field just before it entered.
        if (state.phase !== 'offensiveFire') {
          const before = target.path[at - 1];
          if (!before || !forwardField(ship.hex, ship.facing, before.hex)) continue;
        }
        headOn = true;
      }
    }
    const shot = { ship: ship.id, mount: mount.id, weapon: mount.type, target: target.id, at, hex, range, headOn };
    shot.parts = rules.chanceParts(state, shot);
    shot.chance = totalChance(shot.parts);
    out.push(shot);
  }
  return out.sort((a, b) => b.chance - a.chance || a.range - b.range);
}

export const totalChance = (parts) => parts.reduce((sum, p) => sum + p.value, 0);

/** 1-5 always hits and 96-100 always misses. */
export const isHit = (roll, chance) => roll <= 5 || (roll < 96 && roll <= chance);
