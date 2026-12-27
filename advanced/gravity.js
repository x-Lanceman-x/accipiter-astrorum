// Gravity (printed p. 10).
import { facingTo } from '../engine/hex.js';

/**
 * What gravity does when a ship enters `hex` by moving in direction `heading`.
 *   'crash'  it hit the planet, or came straight at it and cannot pull away
 *   -1 / +1  the ship is turned one hexside left / right
 *   0        nothing
 * Following the printed diagram, a ship is turned once per pass, in the hex where the planet has
 * dropped behind its beam. (Turning on entry would aim it at the planet.)
 */
export function gravityAt(planetHexes, hex, heading, alreadyPulled = null) {
  if (planetHexes.includes(hex)) return { effect: 'crash', planet: hex };
  for (const planet of planetHexes) {
    const dir = facingTo(hex, planet);
    if (dir < 0) continue;
    const bearing = (dir - heading + 6) % 6; // 0 dead ahead, 1-2 to the right, 4-5 to the left
    if (bearing === 0) return { effect: 'crash', planet };
    if (alreadyPulled === planet) return { effect: 0, planet };
    if (bearing === 2) return { effect: 1, planet };
    if (bearing === 4) return { effect: -1, planet };
    return { effect: 0, planet };
  }
  return { effect: 0, planet: null };
}

/**
 * Follows gravity along a path of { hex, facing } entries, facings being those the ship LEFT each hex
 * with. `pulled` is the planet that has already turned the ship on this pass. Returns the last result
 * and the new value of `pulled`.
 */
export function gravityAlong(planetHexes, path, pulled = null) {
  let last = { effect: 0, planet: null };
  for (let i = 1; i < path.length; i++) {
    last = gravityAt(planetHexes, path[i].hex, path[i - 1].facing, pulled);
    if (last.planet === null) pulled = null;
    else if (last.effect === 1 || last.effect === -1) pulled = last.planet;
  }
  return { ...last, pulled };
}
