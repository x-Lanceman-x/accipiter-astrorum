// Working out legal moves. Nothing here changes the state.
import { neighbor, neighbors, turnBy, facingTo } from './hex.js';

export const planetAt = (state, hex) => state.planets.find((p) => p.hex === hex) || null;
export const isActive = (ship) => !!ship && ship.status === 'active';

/** Hex a ship's move starts from. A docked ship leaves from where its host began the turn. */
export const originOf = (ship) => ship.departHex ?? ship.hex;

/** A ship that has lost all its MR cannot change its facing, even when stopped (p. 13). */
export const canRotate = (state, rules, ship) => rules.stat(state, ship, 'mr') > 0;

// A ship launched from a moving carrier starts on the carrier's course instead.
export const mayRotateFreely = (state, rules, ship) =>
  canRotate(state, rules, ship) && !!(ship.orbit || (ship.docked && ship.startSpeed === 0));

export function speedRange(state, rules, ship) {
  const adf = rules.stat(state, ship, 'adf');
  return { min: Math.max(0, ship.startSpeed - adf), max: ship.startSpeed + adf };
}

function startNode(ship, facing) {
  const f = facing ?? ship.facing;
  return { hex: originOf(ship), facing: f, steps: '', count: 0, turns: 0, turned: true, left: false, path: [{ hex: originOf(ship), facing: f }] };
}

// One forward hex. Returns a new node, or a string saying why not.
function forward(state, rules, ship, node) {
  const hex = neighbor(node.hex, node.facing);
  if (!rules.onMap(state, hex)) {
    return { ...node, steps: node.steps + 'F', count: node.count + 1, left: true };
  }
  if (planetAt(state, hex) && rules.planetHex === 'blocked') return `${ship.name} cannot enter the planet's hex ${hex}.`;
  const facing = rules.facingOnEntry(state, ship, node, hex);
  return { hex, facing, steps: node.steps + 'F', count: node.count + 1, turns: node.turns, turned: false, left: false, path: [...node.path, { hex, facing }] };
}

function turn(node, letter) {
  const facing = turnBy(node.facing, letter === 'R' ? 1 : -1);
  const path = node.path.slice();
  path[path.length - 1] = { hex: node.hex, facing };
  return { ...node, facing, steps: node.steps + letter, turns: node.turns + 1, turned: true, path };
}

/** Follow a steps string. Returns the end node, or a string saying why it is illegal. */
export function walk(state, rules, ship, { steps = '', facing } = {}, evasive = false) {
  if (typeof steps !== 'string' || /[^FLR]/.test(steps)) return 'Steps may contain only F, L and R.';
  if (facing !== undefined) {
    if (!Number.isInteger(facing) || facing < 0 || facing > 5) return 'Facing must be 0 to 5.';
    if (facing !== ship.facing && !canRotate(state, rules, ship)) return `${ship.name} has no MR left and cannot change its facing.`;
    if (facing !== ship.facing && steps.includes('F') && !mayRotateFreely(state, rules, ship)) {
      return `${ship.name} can turn on the spot only while stopped, orbiting or docked.`;
    }
  }
  const mr = rules.stat(state, ship, 'mr');
  let node = startNode(ship, facing);
  for (const letter of steps) {
    if (node.left) return `${ship.name} has already left the map.`;
    if (letter === 'F') {
      if (evasive && !node.turned && node.turns < mr) return `${ship.name} is evading and must turn in every hex until its MR is used.`;
      const next = forward(state, rules, ship, node);
      if (typeof next === 'string') return next;
      node = next;
    } else {
      if (node.count === 0) return `${ship.name} must enter a hex before it turns.`;
      if (node.turned) return `${ship.name} can turn only one hexside in each hex.`;
      if (node.turns >= mr) return `${ship.name} has used its MR of ${mr}.`;
      node = turn(node, letter);
    }
  }
  return node;
}

/** Why a move cannot end at this node, or null. */
export function endProblem(state, rules, ship, node, evasive) {
  const { min, max } = speedRange(state, rules, ship);
  if (node.count > max) return `${ship.name} can move at most ${max} hexes this turn.`;
  if (node.left) return null;
  if (node.count < min) return `${ship.name} must move at least ${min} hexes this turn.`;
  if (evasive) {
    const mr = rules.stat(state, ship, 'mr');
    if (node.count < mr) return `${ship.name} is evading and must move at least ${mr} hexes.`;
    if (!node.turned && node.turns < mr) return `${ship.name} is evading and must turn in every hex until its MR is used.`;
  }
  return null;
}

/** Every distinct legal end (hex, facing, speed) reachable from the given nodes, with one path to each. */
export function expand(state, rules, ship, nodes, evasive) {
  const { max } = speedRange(state, rules, ship);
  const mr = rules.stat(state, ship, 'mr');
  const ends = new Map();
  const record = (n) => {
    if (endProblem(state, rules, ship, n, evasive)) return;
    const key = n.left ? 'left' : `${n.hex}|${n.facing}|${n.count}`;
    const old = ends.get(key);
    if (!old || old.turns > n.turns) ends.set(key, n);
  };
  const withTurns = (n) => {
    if (n.turned || n.left || n.turns >= mr) return [n];
    const turned = [turn(n, 'L'), turn(n, 'R')];
    return evasive ? turned : [n, ...turned];
  };
  let byCount = new Map();
  for (const n of nodes) byCount.set(n.count, [...(byCount.get(n.count) || []), n]);
  let layer = [];
  for (let count = Math.min(...byCount.keys()); count <= max; count++) {
    const seen = new Map();
    for (const n of [...layer, ...(byCount.get(count) || [])].flatMap(withTurns)) {
      const key = n.left ? 'left' : `${n.hex}|${n.facing}|${n.turns}`;
      if (!seen.has(key)) seen.set(key, n);
    }
    layer = [];
    for (const n of seen.values()) {
      record(n);
      if (n.left || count === max) continue;
      const next = forward(state, rules, ship, n);
      if (typeof next !== 'string') layer.push(next);
    }
  }
  return [...ends.values()];
}

export function startNodes(state, rules, ship) {
  if (!mayRotateFreely(state, rules, ship)) return [startNode(ship)];
  return [0, 1, 2, 3, 4, 5].map((i) => startNode(ship, turnBy(ship.facing, i)));
}

/** Evasion binds the next move, unless the ship has no legal way to carry it out on the map. */
export function mustFlyEvasively(state, rules, ship) {
  return !!ship.mustEvade && expand(state, rules, ship, startNodes(state, rules, ship), true).some((n) => !n.left);
}

/** Planets this ship could orbit from where it starts its move. */
export const orbitablePlanets = (state, ship) => state.planets.filter((p) => neighbors(p.hex).includes(originOf(ship)));

export function nextOrbitHex(planetHex, hex, dir) {
  return neighbor(planetHex, turnBy(facingTo(planetHex, hex), dir === 'cw' ? 1 : -1));
}
