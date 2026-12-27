// Computer-player habits for fighters, carriers and target choice.
// Called by the game's computer opponent; neither function changes the state.
import { checkAction, movableShips, reachable } from '../engine/index.js';
import { distance, neighbor, onMap } from '../engine/hex.js';

const LAUNCH_RANGE = 20;   // launch once an enemy is this close
const STANDOFF = 9;        // a carrier with fighters out keeps about this far from the enemy
const LOOK = 10;           // moves examined one turn ahead when flying home

const active = (s) => s?.status === 'active';
const all = (state, test) => Object.values(state.ships).filter((s) => active(s) && test(s));
const rockets = (ship) => ship.mounts.find((m) => m.type === 'assaultRocket');
const short = (ship) => { const r = rockets(ship); return !!r && r.ammo < r.maxAmmo; };
const spent = (ship) => rockets(ship)?.ammo === 0;
const aboard = (state, base) => all(state, (s) => s.docked?.host === base.id);
const foes = (state, me) => all(state, (s) => s.side !== me.side && !(s.docked && ['fighter', 'assaultScout'].includes(s.cls)));
const nearest = (hex, ships) => Math.min(99, ...ships.map((s) => distance(hex, s.hex)));
const basesFor = (state, me) => all(state, (s) => s.side === me.side
  && (s.cls === 'spaceStation' || (s.cls === 'assaultCarrier' && me.cls === 'fighter')));

/** How much this ship should want to shoot at that one. 1 is ordinary. */
export function worth(state, me, target) {
  if (target.cls === 'fighter') {
    if (me.cls === 'fighter') return 0.6;            // rockets are for bigger prey
    return spent(target) ? 0.7 : 1.3;
  }
  if (target.cls === 'assaultScout') return 1.1;
  const rearming = aboard(state, target).some(short); // any attack on the base holds up its rearming
  if (target.cls === 'assaultCarrier' || target.cls === 'spaceStation') return rearming ? 1.4 : 1.1;
  return target.cls === 'battleship' ? 1.2 : 1;
}

/** Where a base will probably be after its next move. */
function nextHex(state, base) {
  if (base.orbit) {
    const planet = state.planets.find((p) => p.id === base.orbit.planet).hex;
    const ring = [0, 1, 2, 3, 4, 5].map((f) => neighbor(planet, f));
    return ring[(ring.indexOf(base.hex) + (base.orbit.dir === 'cw' ? 1 : 5)) % 6];
  }
  let { hex } = base;
  for (let i = 0; i < base.speed; i += 1) {
    const n = neighbor(hex, base.facing);
    if (!onMap(state.map, n)) break;
    hex = n;
  }
  return hex;
}

/** Could the ship dock next turn if it ended this one at `end`? */
function canLandNext(state, ship, end, base, baseHex) {
  const later = structuredClone(state);
  Object.assign(later.ships[ship.id], {
    hex: end.hex, facing: end.facing, speed: end.speed, startSpeed: end.speed, moved: false, orbit: null,
    path: [{ hex: end.hex, facing: end.facing }],
  });
  later.ships[base.id].hex = baseHex;
  return reachable(later, ship.id).some((m) => m.dock.includes(base.id));
}

function flyHome(state, me) {
  const ends = reachable(state, me.id).filter((m) => !m.left);
  const bases = basesFor(state, me);
  if (!ends.length || !bases.length) return null;
  const landing = ends.find((m) => m.dock.some((id) => bases.some((b) => b.id === id)));
  if (landing) return { ...landing.action, dock: landing.dock.find((id) => bases.some((b) => b.id === id)) };

  const base = bases.reduce((a, b) => (distance(me.hex, b.hex) <= distance(me.hex, a.hex) ? b : a));
  const goal = nextHex(state, base);
  const enemy = foes(state, me);
  const score = (m) => {
    const d = distance(m.hex, goal);
    const pointing = distance(neighbor(m.hex, m.facing), goal) < d ? 0 : 3;
    const brisk = Math.min(8, Math.max(3, d / 2));    // slow down on the way in, to be able to stop
    return d + pointing + 1.5 * Math.abs(m.speed - brisk) + Math.max(0, 5 - nearest(m.hex, enemy)) / 2;
  };
  const ranked = ends.map((m) => ({ m, v: score(m) })).sort((a, b) => a.v - b.v).map((r) => r.m);
  const close = ranked.filter((m) => m.speed <= 2 * me.adf && distance(m.hex, goal) <= me.adf).slice(0, LOOK);
  return (close.find((m) => canLandNext(state, me, m, base, goal)) ?? ranked[0]).action;
}

/** A carrier with fighters out slows down and stands off, so that they can find it and land. */
function carrierOrder(state, me) {
  const enemy = foes(state, me);
  const out = all(state, (s) => s.side === me.side && s.cls === 'fighter' && !s.docked);
  if (!out.length || !enemy.length) return null;
  const roomy = (m) => {
    let { hex } = m;
    for (let i = 0; i < 4; i += 1) { hex = neighbor(hex, m.facing); if (!onMap(state.map, hex)) return i; }
    return 4;
  };
  const ends = reachable(state, me.id).filter((m) => !m.left);
  if (!ends.length) return null;
  const score = (m) => 2 * Math.abs(m.speed - 1) + Math.abs(nearest(m.hex, enemy) - STANDOFF)
    + (m.speed > me.adf ? 4 - roomy(m) : 0);
  return ends.reduce((a, b) => (score(b) < score(a) ? b : a)).action;
}

/**
 * Orders for one ship: a move action; 'stay' to leave it docked; or null when it has no
 * special habit to follow and the general move chooser should decide.
 */
export function shipOrder(state, shipId) {
  const me = state.ships[shipId];
  if (!active(me) || !movableShips(state).includes(shipId)) return null;
  let order = null;
  if (me.docked) {
    if (!rockets(me)) return null;
    const base = state.ships[me.docked.host];
    const doomed = base.hull <= 0.2 * base.maxHull;   // everyone aboard goes down with it
    if (doomed) return null;
    if (short(me)) return 'stay';
    return nearest(me.hex, foes(state, me)) <= LAUNCH_RANGE ? null : 'stay';
  }
  if (me.cls === 'assaultCarrier') order = carrierOrder(state, me);
  else if (spent(me) && (me.cls === 'fighter' || me.cls === 'assaultScout')) order = flyHome(state, me);
  return order && !checkAction(state, order) ? order : null;
}
