// Computer opponent. A pure function from (state, side) to one action, using only what the
// engine offers to any player, so a networked person can take its place. It must be given
// viewFor(state, side): in the Advanced game that leaves out mines and seekers it has not met.
import * as rules from './rules.js';
import { STATION, ZGATA, VENOMOUS, surpriseAttack } from './scenario.js';
import * as fortress from './fortress.js';
import { CUSTOM, edgeBeyond } from './custom.js';
import * as adv from './advanced.js';
import { at, apart, ahead as aim, ends as placesFrom, lost, neighbor, shareOut } from './judge.js';

const { checkAction, allShots, movableShips } = rules;
const isAdv = state => state.rules === 'advanced';
// Moves a ship may choose from. In the Advanced game, never one that ends in a planet.
const reachable = (state, id) => { if (!isAdv(state)) return rules.reachable(state, id); const all = adv.legalMoves(state, id), sound = all.filter(o => !o.crashes); return sound.length ? sound : all; };
// Looking ahead asks the same geometry questions many thousands of times, so remember the answers.
const memo = fn => { const m = new Map(); return (...a) => { const k = a.join(); let v = m.get(k); if (v === undefined) { if (m.size > 4e5) m.clear(); m.set(k, v = fn(...a)); } return v; }; };
const distance = (a, b) => apart(at(a), at(b));
let pad = 0;   // Advanced ships may fly off the printed map and back, so the computer uses a strip round it
const printed = memo(h => rules.onMap({ cols: 55, rows: 39 }, h)), strip = memo(h => { const { col, row } = rules.parseHex(h); return col > -6 && col < 62 && row > -6 && row < 46; });
const inMap = h => (pad ? strip(h) : printed(h));

// Rough worth of a weapon, for judging positions. Real shots use the engine's own chances.
const GUN = {
  laserCannon: { base: 60, dmg: 11, range: 10, drop: 5, ff: true }, laserBattery: { base: 50, dmg: 5.5, range: 9, drop: 5 },
  torpedo: { base: 55, dmg: 22, range: 4, drop: 0, own: true }, rocketBattery: { base: 34, dmg: 11, range: 3, drop: 0 },
  assaultRocket: { base: 54, dmg: 15, range: 4, drop: 0, ff: true, own: true },
  protonBattery: { base: 60, dmg: 7, range: 12, drop: 5 }, electronBattery: { base: 60, dmg: 7, range: 12, drop: 5 }, disruptorCannon: { base: 60, dmg: 11, range: 9, drop: 5, ff: true },
};
export const LEVELS = {
  // noise: how far its judgement wanders; look: plans its next move too, and spends interceptors with thought; pace: the speed it likes to keep to
  cadet: { speed: 3, noise: 0.8, look: false, pace: 6 }, captain: { speed: 5, noise: 0.2, look: true, pace: 7 }, admiral: { speed: 9, noise: 0, look: true },
};
export const TUNE = { care: 0.4, near: 0.4, ahead: 0.6, flee: 1.5, freighter: 80, guards: 2, leash: 1, post: 5, breakup: 4 };
for (const l of Object.values(LEVELS)) l.tune = { ...TUNE };
const alive = s => s && s.status === 'active';
const name = (c, r) => String(c).padStart(2, '0') + String(r).padStart(2, '0');

// ---- looking ahead
let planets = new Set(), clear = () => true;   // set at the start of each decision; planets block shots
// Only a planet lying between two hexes can block a shot, so most need no search.
function lineOfFire(set) { const spots = [...set].map(at), search = memo((a, b) => rules.hasClearPath(a, b, set)); return (a, b) => { const p = at(a), q = at(b), d = apart(p, q); return spots.every(x => apart(p, x) + apart(x, q) > d) || search(a, b); }; }
let advNow = false;
let turnNow = 0;   // a rocket battery that has fired this turn is no use until the next one
// What an Advanced hit is worth: hull points on average, plus a share for the systems it wrecks instead.
let worthOf = new Map();
function advancedGun(type, defense) {
  const w = adv.WEAPONS[type], twice = Math.max(0, 10 - w.dtm) / 100, once = Math.max(0, 45 - w.dtm) / 100 - twice, hull = (w.dice[0] * 5.5 + w.dice[1]) * (2 * twice + once);
  return { base: adv.COMBAT_TABLE[type][defense], dmg: hull * (adv.isHalved(type, defense) ? 0.5 : 1) + 7 * (1 - twice - once) };
}
function advancedPair(ship, type, target) {
  const k = `${ship.id}|${type}|${target.id}`; let v = worthOf.get(k);
  if (!v) { v = advancedGun(type, adv.defenseUsed(type, target, ship)); if (ship.data.adv?.combatControl) v.base -= 10; worthOf.set(k, v); }
  return v;
}
// Expected damage from one mount at a target d hexes off; `line` is 2 dead ahead, 1 beside the centre row, 0 out of the arc.
function gunHurts(ship, mount, target, d, line, masked) {
  const g = GUN[mount.type]; if (!g || mount.ammo === 0 || mount.disabled || d > g.range || (g.ff && !line)) return 0;
  const now = advNow && advancedPair(ship, mount.type, target);
  let p = (now ? now.base : g.base) - g.drop * d + (g.ff && line === 2 ? 10 : 0), dmg = now ? now.dmg : g.dmg;
  if (!now && /laser/.test(mount.type) && (masked || ship.screen)) { p -= 40; dmg /= 2; }
  return Math.max(5, Math.min(95, p)) / 100 * dmg;
}
function gunValue(ship, mount, hex, facing, target, thex, nextTurn = false, masked = !!target.screen) {
  if (!GUN[mount.type] || (!nextTurn && mount.type === 'rocketBattery' && mount.lastTurn === turnNow)) return 0;
  const p = at(hex), x = at(thex), d = apart(p, x); if (d > GUN[mount.type].range) return 0;
  const v = gunHurts(ship, mount, target, d, aim(p, facing, x), masked);
  return v && planets.size && d > 1 && !clear(hex, thex) ? 0 : v;
}
// Where every ship could be after one more ordinary move. Used only for looking ahead.
const ends = (hex, facing, speed, adf, mr, blocked) => placesFrom(hex, facing, speed, adf, mr, blocked, !!pad, advNow);
function canStay(hex, facing, speed, adf, mr, blocked, depth) {
  if (depth === 0 || speed <= adf) return true;
  const list = ends(hex, facing, speed, adf, mr, blocked).sort((a, b) => a.speed - b.speed);
  for (let i = 0; i < list.length; i += Math.max(1, list.length >> 5)) if (canStay(list[i].hex, list[i].facing, list[i].speed, adf, mr, blocked, depth - 1)) return true;
  return false;
}
const nextOrbit = (state, s) => {
  if (!s.orbit) return s.hex;
  const p = state.planets.find(q => q.id === s.orbit.planet).hex;
  const ring = [0, 1, 2, 3, 4, 5].map(f => neighbor(p, f)), i = ring.indexOf(s.hex);
  return ring[(i + (s.orbit.dir === 'cw' ? 1 : 5)) % 6] || s.hex;
};
// Best guess at an enemy's place one of its moves from now.
function drift(state, s) {
  if (s.docked) return nextOrbit(state, state.ships[s.docked.host]);
  if (s.orbit) return nextOrbit(state, s);
  let h = s.hex; for (let i = 0; i < s.speed; i++) { const n = neighbor(h, s.facing); if (!inMap(n)) break; h = n; } return h;
}
const safeTarget = (state, t) => !(t.docked && /scout|fighter/i.test(t.cls));

const SURPRISE = surpriseAttack.id;
const isFortress = state => state.scenario === fortress.fortressKdikit.id;
const goalOf = state => state.scenario === CUSTOM ? state.data.goal : null;
const runner = (state, s) => { const g = goalOf(state); return g?.type === 'escape' && g.ship === s.id; };       // must leave the map
const prize = (state, s) => { const g = goalOf(state); return !!g && g.type !== 'last' && g.ship === s.id; };       // the ship the battle is about
// ---- what ships are worth, in points of damage they can do a turn, with a little for hull that has to be shot away
let worths = new Map();
function value(state, s) {
  let v = worths.get(s.id); if (v !== undefined) return v; v = 0;
  for (const m of s.mounts) { const g = GUN[m.type]; if (!g || m.disabled || m.ammo === 0) continue; const w = advNow ? advancedGun(m.type, 'reflectiveHull') : g; v += Math.max(5, w.base - g.drop * 4) / 100 * w.dmg * (g.ff ? 0.7 : 1) * (g.own ? 1.1 : 1); }
  v += 0.06 * s.maxHull + 2 * Object.values(state.ships).filter(q => alive(q) && q.docked?.host === s.id).length;
  if (s.cls === 'fighter' && s.mounts.every(m => !m.ammo)) v = 3;                                  // it may rearm and come back
  if (goalOf(state)) { if (prize(state, s)) v = Math.max(3 * v, 50); }
  else if (!isFortress(state) && !isAdv(state)) {                                                       // Surprise Attack turns on two ships
    if (s.id === STATION) v = state.data.evacuated ? 0.5 : 45;
    if (s.id === ZGATA) v = state.data.evacuated ? 90 : 60;
    if (s.id === VENOMOUS) v *= 1.4;                                                                    // the one that can run Z'Gata down
  } else if (s.cls === 'freighter') v = Object.values(state.ships).filter(q => alive(q) && q.side === s.side).length > TUNE.guards ? 5 : TUNE.freighter;   // the escorts first, but not so long that it slips away
  worths.set(s.id, v); return v;
}
/** Worth taken from the foes by everything this ship can fire, on top of `prior`: damage friends are already set to do. */
function attackValue(state, me, hex, facing, foes, nextTurn = false, prior = null) {
  const dmg = new Map();
  for (const m of me.mounts) {
    if (!GUN[m.type] || m.disabled || m.ammo === 0 || (me.docked && hex === me.hex && GUN[m.type].own)) continue;
    let best = 0, who = null, d = 0;
    for (const f of foes) { const ev = gunValue(me, m, hex, facing, f.ship, f.hex, nextTurn), v = Math.min(ev, f.ship.hull) * f.w; if (v > best) { best = v; who = f; d = ev; } }
    if (who) dmg.set(who, (dmg.get(who) || 0) + d);
  }
  let sum = 0; for (const [f, d] of dmg) { const p = prior?.get(f.ship.id) || 0; sum += f.v * (lost(p + d, f.ship.hull, f.ship.maxHull) - lost(p, f.ship.hull, f.ship.maxHull)); }
  return sum;
}
const foesOf = (state, side, move) => Object.values(state.ships).filter(s => alive(s) && s.side !== side && safeTarget(state, s)).map(s => { const v = value(state, s); return { ship: s, hex: move ? drift(state, s) : s.hex, v, w: v / s.maxHull }; });

// Everywhere an enemy could be after its own next move, so that its guns there can be reckoned with.
const reaches = new Map();
function reachOf(state, s) {
  const key = [s.id, s.hex, s.facing, s.speed, s.adf, s.mr, s.orbit?.dir, s.docked?.host, state.turn, state.active].join(); let r = reaches.get(key); if (r) return r;
  if (reaches.size > 200) reaches.clear();
  const blocked = new Set(state.planets.map(p => p.hex)), list = [];
  if (s.cls === 'spaceStation') list.push({ hex: nextOrbit(state, s), facing: 0 });
  else if (s.speed === 0) { for (let f = 0; f < 6; f++) list.push(...ends(s.hex, f, 0, s.adf, s.mr, blocked)); }
  else list.push(...ends(s.hex, s.facing, s.speed, s.adf, s.mr, blocked));
  if (!list.length) list.push({ hex: s.hex, facing: s.facing });
  const once = new Map(); for (const e of list) once.set(e.hex + '/' + e.facing, { p: at(e.hex), facing: e.facing });
  r = { ends: [...once.values()], spots: [...new Set(list.map(e => e.hex))].map(at) }; reaches.set(key, r); return r;
}
/** The most damage this enemy could be expected to do next turn to `me` sitting in `hex`. */
function comingFrom(state, foe, me, hex) {
  const x = at(hex), r = reachOf(state, foe); let near = 99; for (const p of r.spots) { const d = apart(p, x); if (d < near) near = d; }
  if (near > 12) return 0; let free = 0, fixed = 0; const ff = [];
  for (const m of foe.mounts) { if (!GUN[m.type] || m.disabled || m.ammo === 0) continue; if (GUN[m.type].ff) ff.push(m); else free += gunHurts(foe, m, me, near, 1, false); }
  if (ff.length) for (const e of r.ends) { const d = apart(e.p, x); if (d > 10) continue; const line = aim(e.p, e.facing, x); if (!line) continue; let v = 0; for (const m of ff) v += gunHurts(foe, m, me, d, line, false); if (v > fixed) fixed = v; }
  return free + fixed;
}
/** Hexes a move passes through, the starting one left out: where defensive fire can catch it. */
function wayOf(state, me, o) {
  const steps = o.action.steps || ''; if (!steps) return [o.hex];
  let h = rules.moveOrigin(state, me.id), f = o.action.facing ?? me.facing; const out = [];
  for (const c of steps) { if (c === 'F') { h = neighbor(h, f); out.push(h); } else f = (f + (c === 'R' ? 1 : 5)) % 6; }
  if (advNow) out[out.length - 1] = o.hex;                       // gravity may have bent the way there
  return out;
}

function chooseMove(state, me, level) {
  const blocked = new Set(state.planets.map(p => p.hex)), all = reachable(state, me.id).filter(o => !o.left);
  const now = foesOf(state, me.side); if (!now.length) return null;
  const later = foesOf(state, me.side, true), mine = value(state, me), scale = mine / 20;
  const gunners = Object.values(state.ships).filter(s => alive(s) && s.side !== me.side), friends = Object.values(state.ships).filter(s => alive(s) && s.side === me.side && s.id !== me.id);
  // Damage that friends already in place should do this turn. Joining in on their target is worth more than starting another.
  const prior = new Map();
  for (const s of friends) if (s.moved || s.docked || s.orbit) for (const m of s.mounts) {
    if (!GUN[m.type] || (s.docked && !/Battery/.test(m.type))) continue;
    let best = 0, who = null; for (const f of now) { const v = gunValue(s, m, s.hex, s.facing, f.ship, f.hex); if (v * f.w > best) { best = v * f.w; who = [f.ship.id, v]; } }
    if (who) prior.set(who[0], (prior.get(who[0]) || 0) + who[1]);
  }
  const steady = o => o.action?.steps === 'F'.repeat(me.startSpeed) && me.startSpeed > 0 && o.action.facing == null;
  const caught = (o, hexes) => { const masked = !!me.screen && (advNow || steady(o)); let sum = 0; for (const s of gunners) for (const m of s.mounts) { if (GUN[m.type]?.own || (s.docked && !/Battery/.test(m.type))) continue; let best = 0; for (const h of hexes) { const v = gunValue(s, m, s.hex, s.facing, me, h, false, masked); if (v > best) best = v; } sum += best; } return sum; };
  const T = level.tune, care = T.care * (goalOf(state) ? (prize(state, me) ? 1.5 : 0.8) : !advNow && !isFortress(state) && me.side === 'A' ? 0.6 : 1);
  const nearest = (hex, set) => Math.min(...set.filter(f => f.v > 1).map(f => distance(hex, f.hex) / Math.min(1.5, Math.max(0.7, f.v / 15))));
  const loose = advNow ? state.data.adv.seekers.filter(s => s.active) : [];    // seekers are not choosy about whom they chase
  const fort = state.scenario !== SURPRISE && friends.find(s => s.cls === 'spaceStation');      // defenders fight under the guns of their station
  const stray = o => (fort ? T.leash * scale * Math.max(0, distance(o.hex, fort.hex) - T.post) : 0);
  const risk = o => stray(o) + (advNow ? T.breakup * mine * o.breakChance / 100 + scale * loose.reduce((n, s) => n + (distance(s.hex, o.hex) <= s.speed + 2 ? 5 : 0), 0) + (printed(o.hex) ? 0 : 8 * scale) : 0);
  const pace = level.pace ? 1 : 0.06, brisk = level.pace || 6;
  const first = o => attackValue(state, me, o.hex, o.facing, now, false, prior) - risk(o) - scale * (T.near * Math.max(0, nearest(o.hex, later) - 3) + pace * Math.max(0, o.speed - brisk));
  const scored = all.map(o => { const f = first(o); return { o, f, v: f - care * mine * lost(caught(o, [o.hex]), me.hull, me.maxHull) }; }).sort((a, b) => b.v - a.v);
  // Look one move further with the most promising places, and keep out of moves that end in flying off the map.
  const pick = [], places = new Set(), half = level.look ? 36 : 18;
  for (const s of scored) { if (pick.length >= half) break; const k = s.o.hex + s.o.facing; if (!places.has(k)) { places.add(k); pick.push(s); } }
  // Some slow and turning moves always get a look, however poor they seem right now.
  pick.push(...scored.slice(pick.length).filter((_, i, l) => i % Math.max(1, Math.floor(l.length / 24)) === 0));
  // Alternate between the promising and the cautious moves, so that running out of time still leaves a sound choice.
  const order = pick.slice(0, half).flatMap((x, i) => pick[half + i] ? [x, pick[half + i]] : [x]);
  // A docked ship may also stay where it is, and a scout or fighter is safe there.
  if (me.docked) order.unshift({ stay: true, o: { hex: me.hex, facing: me.facing, speed: 0, action: {} }, f: attackValue(state, me, me.hex, me.facing, now, false, prior) - scale * T.near * Math.max(0, nearest(me.hex, later) - 3) });
  // What it could do a turn later from each place. Most moves lead to many of the same places, so each is worked out once.
  const known = new Map(), nextFrom = e => { let v = known.get(e.id); if (v === undefined || e.id < 0) known.set(e.id, v = attackValue(state, me, e.hex, e.facing, later, true) - T.near * scale * Math.max(0, nearest(e.hex, later) - 3)); return v; };
  let best = null, looked = 0; const stop = performance.now() + 450;
  for (const s of order) {
    if (++looked > 4 && performance.now() > stop) break;
    const { hex, facing, speed } = s.o, safe = s.stay && !safeTarget(state, me); let v = s.f; const hurt = safe ? 0 : caught(s.o, s.stay ? [hex] : wayOf(state, me, s.o));
    if (!s.stay && !canStay(hex, facing, speed, me.adf, me.mr, blocked, 3)) v -= 200;
    v -= care * mine * lost(hurt, me.hull, me.maxHull);
    if (level.look) {
      let next = 0; const from = s.stay || speed === 0 ? [0, 1, 2, 3, 4, 5] : [facing];
      for (const f of from) for (const e of ends(hex, f, speed, me.adf, me.mr, blocked)) next = Math.max(next, nextFrom(e));
      v += T.ahead * next * Math.max(0, 1 - hurt / me.hull);
    }
    v += (Math.random() - 0.5) * level.noise * 12 * scale;
    if (!best || v > best.v) best = { v, o: s.o, stay: s.stay };
  }
  return best && (best.stay ? { stay: true } : best.o);
}

/** Turns a ship needs to cover n hexes, speeding up all the way. */
const turnsFor = (n, speed, adf) => { let t = 0; while (n > 0 && t < 60) { speed += adf; n -= Math.max(1, speed); t++; } return t; };
/** What running to this place may cost: fire on the way in, and whatever the enemy can bring to bear on its own next move. */
function perilOf(state, me, o) {
  const way = wayOf(state, me, o); let hurt = 0;
  for (const s of Object.values(state.ships)) if (alive(s) && s.side !== me.side) {
    for (const m of s.mounts) if (!GUN[m.type]?.own) hurt += Math.max(...way.map(h => gunValue(s, m, s.hex, s.facing, me, h, false, false)));
    hurt += 0.8 * comingFrom(state, s, me, o.hex);
  }
  return hurt;
}

function fleeMove(state, me, level) {
  const blocked = new Set(state.planets.map(p => p.hex)), foes = foesOf(state, me.side), opts = reachable(state, me.id);
  const off = opts.find(o => o.left); if (off && state.data.evacuated) return off;
  let best = null;
  for (const o of opts.filter(q => !q.left)) {
    // Turns still needed to get off the map, straight on or after one bend.
    let turns = 60; for (const f of [0, 1, 5]) { let h = o.hex, n = 0; const d = (o.facing + f) % 6; if (f) { h = neighbor(h, o.facing); if (!inMap(h) || blocked.has(h)) continue; n++; } while (inMap(h) && n < 60) { h = neighbor(h, d); n++; if (blocked.has(h)) n += 20; } turns = Math.min(turns, turnsFor(n, o.speed, me.adf)); }
    const v = -turns * 12 - 60 * level.tune.flee * lost(perilOf(state, me, o), me.hull, me.maxHull) + 0.2 * attackValue(state, me, o.hex, o.facing, foes) + o.speed * 0.4 - (canStay(o.hex, o.facing, o.speed, me.adf, me.mr, blocked, 2) || turns < 3 ? 0 : 30);
    if (!best || v > best.v) best = { v, o };
  }
  return best && best.o;
}

// A custom scenario's runner heads for its edge: any, or one in particular.
function escapeMove(state, me) {
  const want = state.data.goal.edge, blocked = new Set(state.planets.map(p => p.hex)), foes = foesOf(state, me.side), opts = reachable(state, me.id);
  const right = e => want === 'any' || e === want, span = h => { const { col: c, row: r } = rules.parseHex(h); return { left: c, right: 56 - c, top: r, bottom: 40 - r }[want] ?? 0; };
  // The engine lists only one way off the map, so follow each course and see whether it passes the right edge.
  for (const { action } of [...opts, { action: { steps: 'F'.repeat(me.speed + me.adf) } }]) {
    let h = rules.moveOrigin(state, me.id), f = action.facing ?? me.facing;
    for (let i = 0; i < action.steps.length + 1; i++) {
      const k = action.steps[i] || 'F'; if (k !== 'F') { f = (f + (k === 'R' ? 1 : 5)) % 6; continue; }
      const next = neighbor(h, f); if (inMap(next)) { h = next; continue; }
      if (right(edgeBeyond(next))) { const a = { type: 'move', ship: me.id, steps: action.steps.slice(0, i) + 'F', ...(action.facing != null ? { facing: action.facing } : {}) }; if (!checkAction(state, a)) return { action: a }; if (advNow && !checkAction(state, action)) return { action }; }
      break;
    }
  }
  let best = null;
  for (const o of opts.filter(q => !q.left)) {
    let h = o.hex, n = 0; while (inMap(h)) { h = neighbor(h, o.facing); n++; if (blocked.has(h)) n += 20; }
    const good = right(edgeBeyond(h)); if (!good) n = 12 + 1.5 * span(o.hex);
    const danger = foes.reduce((k, f) => k + f.ship.mounts.reduce((q, m) => q + gunValue(f.ship, m, f.hex, f.ship.facing, me, o.hex), 0), 0);
    const v = -n / (o.speed + 3) * 9 - danger * 0.6 + o.speed * 0.4 - (good || canStay(o.hex, o.facing, o.speed, me.adf, me.mr, blocked, 3) ? 0 : 200);
    if (!best || v > best.v) best = { v, o };
  }
  return best && best.o;
}

function movement(state, side, level) {
  for (const id of movableShips(state)) {
    const s = state.ships[id];
    if (state.data.locked?.includes(id)) continue;   // it has only one course to fly
    let a = null;
    const special = runner(state, s) ? escapeMove(state, s)?.action : isFortress(state) || goalOf(state) || advNow ? fortress.shipOrder(state, id) : null;   // fighters and their carriers
    if (special === 'stay') continue;
    if (special && !(advNow && special.type === 'move' && (checkAction(state, special) || adv.moveRisk(state, special).crashes))) a = special;
    else if (s.id === ZGATA) a = state.data.evacuated ? fleeMove(state, s, level)?.action : null;   // stay docked until the crew is aboard
    else { const o = chooseMove(state, s, level); if (o?.stay) continue; a = o?.action; }
    if (a && !checkAction(state, a)) return a;
  }
  const lay = advNow && layMines(state, side); if (lay && !checkAction(state, lay)) return lay;
  const end = { type: 'endMovement' };
  if (!checkAction(state, end)) return end;
  // A ship that cannot simply fly on needs some order: stay on the map if at all possible.
  for (const id of movableShips(state)) { const all = state.ships[id].docked ? [] : reachable(state, id), o = all.find(q => !q.left) || all[0]; if (o) return o.action; const [orbit] = state.ships[id].docked ? [] : rules.orbitOptions(state, id); if (orbit) return orbit; }
  return end;
}

// Aim every weapon in one go: each shot goes where the whole volley takes most fighting power away from the enemy.
export function chooseFire(state, side, level = LEVELS.captain) {
  advNow = isAdv(state); worthOf = new Map(); worths = new Map();   // the screen calls this too, for "Aim for me"
  const guns = new Map(), targets = {};
  for (const o of allShots(state)) {
    const me = state.ships[o.ship], m = me.mounts.find(q => q.id === o.mount), t = state.ships[o.target], key = o.ship + '/' + o.mount, g = GUN[m.type]; if (!g) continue;
    targets[t.id] ||= { hull: t.hull, maxHull: t.maxHull, worth: value(state, t) };
    if (!guns.has(key)) guns.set(key, { key, options: [], big: g.dmg, cost: m.ammo == null ? 0 : m.type === 'rocketBattery' ? 0.05 : 0.25 });
    let chance = Math.max(5, Math.min(95, o.chance)) / 100, dice, plus, half, extra = 0;
    if (advNow) {
      const w = adv.WEAPONS[m.type], twice = Math.max(0, 10 - w.dtm) / 100, hull = Math.max(0, Math.min(100, 45 - w.dtm)) / 100; [dice, plus] = w.dice;
      half = adv.isHalved(m.type, adv.defenseUsed(m.type, t, me)); extra = 0.12 * value(state, t) * (1 - hull) / Math.max(0.1, hull + twice); chance *= Math.min(1, hull + twice);
    } else { dice = { laserCannon: 2, laserBattery: 1, torpedo: 4 }[m.type] || 2; plus = m.type === 'assaultRocket' ? 4 : 0; half = /laser/.test(m.type) && !!(t.screen || me.screen); }
    // The enemy will throw interceptors at a missile, so count on some of them.
    const step = advNow ? { torpedo: 10, assaultRocket: 5, rocketBattery: 3 }[m.type] : { torpedo: 10, assaultRocket: 5, rocketBattery: 3 }[m.type];
    if (step && !t.docked) chance = Math.max(0.05, chance - step / 100 * Math.min(m.type === 'torpedo' ? 3 : 1, t.defenses?.icm || 0));
    guns.get(key).options.push({ target: t.id, chance, dice, plus, half, extra, shot: { ship: o.ship, mount: o.mount, target: o.target, ...(o.at != null ? { at: o.at } : {}) } });
  }
  const list = [...guns.values()].sort((a, b) => b.big - a.big), chosen = shareOut(list, targets, level.noise ? () => (Math.random() - 0.5) * level.noise * 1.5 : undefined);
  return { type: 'fire', shots: chosen.map(o => o.shot) };
}

// Interceptors count for most against torpedoes, and those left on a wreck are wasted: spend freely on a torpedo,
// and on lesser missiles only what the enemy's remaining torpedoes will not call for.
function react(state, level = LEVELS.captain) {
  const r = state.reaction, t = state.ships[r.shot.target], w = r.shot.weapon, last = t.hull <= (GUN[w]?.dmg || 11) * 1.2;
  if (!level.look) { const per = { torpedo: 3, assaultRocket: 2, rocketBattery: 1, seeker: 3, mine: 2 }[w] ?? 1; return { type: 'react', icm: Math.min(r.maxIcm, last ? per + 2 : per), evade: !!r.canEvade }; }
  const step = { torpedo: 10, assaultRocket: 5, rocketBattery: 3, seeker: 8, mine: 5 }[w] ?? 5, chance = (r.shot.chance ?? 60) - (r.canEvade ? 5 * t.mr : 0), most = Math.max(0, Math.ceil((chance - 5) / step));
  const due = Object.values(state.ships).filter(s => alive(s) && s.side !== t.side).reduce((n, s) => n + (s.mounts.find(m => m.type === 'torpedo' && !m.disabled)?.ammo || 0), 0);
  let n = most; if (w === 'torpedo') n = Math.min(most, Math.max(4, Math.ceil(r.maxIcm / 2))); else if (w === 'seeker') n = Math.min(most, 5); else n = Math.min(most, last ? 4 : 2, Math.max(last ? 2 : 0, r.maxIcm - Math.min(8, due * 3)));
  return { type: 'react', icm: Math.max(0, Math.min(r.maxIcm, n)), evade: !!r.canEvade };
}

function screens(state, side) {
  // A screen holds only while the ship flies straight at a steady speed, so raise it on the run in, not in the fight.
  const raise = {};
  for (const s of Object.values(state.ships)) if (alive(s) && s.side === side && !s.screen && s.defenses?.maskingScreen > 0 && s.speed > 0) {
    let h = s.hex, close = 99; const foes = foesOf(state, side);
    for (let i = 0; i < s.speed; i++) h = neighbor(h, s.facing);
    if (inMap(h)) close = Math.min(...foes.map(f => distance(h, f.hex)));
    if (close >= 4 && close <= 8) raise[s.id] = 'maskingScreen';
  }
  return { type: 'screens', raise };
}

// ---- the Advanced game's extra decisions
const mine = (state, side) => Object.values(state.ships).filter(s => alive(s) && s.side === side);

// Raise whichever screen makes the guns now in reach hurt least. A masking cloud is judged as in the Basic game.
function advancedScreens(state, side) {
  const raise = {}, lower = [], options = adv.screenOptions(state), cloud = screens(state, side).raise;
  for (const [id, o] of Object.entries(options)) {
    const s = state.ships[id], foes = foesOf(state, side).filter(f => distance(f.hex, s.hex) <= 13 + s.speed);
    const hurt = type => {
      const as = { ...s, screen: type && { type } };
      return foes.reduce((n, f) => n + f.ship.mounts.reduce((k, m) => { if (!GUN[m.type] || m.disabled || m.ammo === 0) return k; const g = advancedGun(m.type, adv.defenseUsed(m.type, as, f.ship)); return k + Math.max(5, g.base - 15) / 100 * g.dmg; }, 0), 0);
    };
    const best = [null, o.up, ...o.canRaise].filter(t => t !== 'maskingScreen').reduce((a, b) => (hurt(b) < hurt(a) - 0.01 ? b : a), null);
    if (best && best !== o.up) raise[id] = best;
    else if (!best && o.up && o.up !== 'maskingScreen') lower.push(id);
    else if (!best && !o.up && cloud[id] && o.canRaise.includes('maskingScreen')) raise[id] = 'maskingScreen';
  }
  return { type: 'screens', raise, lower };
}

// A seeker flies at the closest ship of either side, so let one go only when that is an enemy it can soon reach.
function releaseSeekers(state, side, level) {
  const near = (hex, list) => Math.min(99, ...list.filter(s => s.cls !== 'spaceStation' && safeTarget(state, s)).map(s => distance(hex, s.hex)));
  const foe = side === 'A' ? 'B' : 'A';
  return { type: 'seekers', activate: state.data.adv.seekers.filter(s => s.side === side && !s.active && near(s.hex, mine(state, foe)) <= (level.look ? 5 : 7) && near(s.hex, mine(state, foe)) < near(s.hex, mine(state, side))).map(s => s.id) };
}

function layMines(state, side) {
  const foes = foesOf(state, side), laid = state.data.adv;
  for (const s of mine(state, side)) {
    const carried = t => s.mounts.find(m => m.type === t)?.ammo || 0; if (s.docked || !(carried('mine') || carried('seeker'))) continue;
    const hexes = adv.dropHexes(s), close = Math.min(99, ...foes.map(f => distance(s.hex, f.hex))), items = [];
    if (close <= 24) for (const hex of hexes) if (items.length < Math.min(5, carried('mine')) && !laid.mines.some(m => m.hex === hex)) items.push({ kind: 'mine', hex });
    if (close <= 12 && carried('seeker') && !laid.seekers.some(q => q.side === side && !q.active && hexes.includes(q.hex))) items.push({ kind: 'seeker', hex: hexes[0] });
    if (items.length) return { type: 'place', ship: s.id, items };
  }
  return null;
}

/** A sound way to spend a ship's damage control points: [{ system, points }]. */
export function suggestRepairs(ship) {
  const can = adv.repairable(ship), pool = adv.currentDcr(ship), order = [], add = (k, n = can[k]) => { for (let i = 0; i < n && can[k] > 0; i++) { order.push(k); can[k]--; } };
  const gun = t => ship.mounts.filter(m => m.disabled && m.type === t && m.ammo !== 0).forEach(m => add(m.id));
  add('fire'); add('navigation'); if (ship.adf === 0) add('adf', 1); if (ship.mr === 0) add('mr', 1); if (ship.hull < ship.maxHull * 0.4) add('hull', 1);
  for (const t of ['torpedo', 'disruptorCannon', 'laserCannon', 'assaultRocket']) gun(t);
  add('power'); add('combatControl'); add('damageControl'); add('adf'); add('mr'); for (const t of Object.keys(GUN)) gun(t); add('hull', 1);
  for (const k of Object.keys(can)) if (!ship.mounts.some(m => m.id === k)) add(k);
  if (!order.length) return [];
  const n = Math.min(order.length, Math.max(1, Math.floor(pool / 45))), share = Math.min(89, Math.floor(pool / n));
  return order.slice(0, n).map((system, i) => ({ system, points: Math.min(89, share + (i === 0 ? pool - share * n : 0)) }));
}
const repairs = (state, side) => ({ type: 'repair', plans: Object.fromEntries(mine(state, side).map(s => [s.id, suggestRepairs(s)]).filter(([, l]) => l.length)) });

export function computerPlayer(levelName = 'captain') {
  const level = LEVELS[levelName] || LEVELS.captain;
  return {
    kind: 'computer',
    decide(state, side) {
      turnNow = state.turn; worths = new Map(); advNow = isAdv(state); pad = advNow ? 6 : 0; worthOf = new Map(); planets = new Set(state.planets.map(p => p.hex)); clear = lineOfFire(planets);
      const a = state.reaction ? react(state, level) : state.phase === 'screens' ? (advNow ? advancedScreens : screens)(state, side) : state.phase === 'movement' ? movement(state, side, level) : state.phase === 'seekers' ? releaseSeekers(state, side, level) : /^repair/.test(state.phase) ? repairs(state, side) : chooseFire(state, side, level);
      if (!checkAction(state, a)) return a;
      return state.reaction ? { type: 'react', icm: 0, evade: false } : state.phase === 'screens' ? { type: 'screens', raise: {} } : state.phase === 'movement' ? { type: 'endMovement' } : state.phase === 'seekers' ? { type: 'seekers', activate: [] } : /^repair/.test(state.phase) ? { type: 'repair', plans: {} } : { type: 'fire', shots: [] };
    },
  };
}

// The speed at which the computer's Sathar arrive. The book leaves it to the Sathar player, and it decides much of the balance:
// in Surprise Attack every hex of speed is time taken from the evacuation; at Kdikit a slow fleet strikes together, a fast one overshoots.
export const ARRIVAL = { surprise: { cadet: 2, captain: 3, admiral: 4 }, fortress: { cadet: 8, captain: 8, admiral: 5 } };
const arrival = (battle, level) => ARRIVAL[battle][level] ?? ARRIVAL[battle].captain;

/** Where the computer puts the planet and station in Surprise Attack. By the edge, Z'Gata has only a short run to safety; the cadet has not thought of it. */
export function upfSetup(levelName, rand = Math.random) {
  if (!LEVELS[levelName]?.look) return { planet: '2820', station: '2720', dir: 'cw' };
  return rand() < 0.5 ? { planet: '2802', station: '2801', dir: 'cw' } : { planet: '2838', station: '2839', dir: 'ccw' };
}

// Where the computer starts its Sathar ships, once the planet and the station are down.
export function satharSetup(planet, levelName, rand = Math.random) {
  const pc = +planet.slice(0, 2), pr = +planet.slice(2), left = pc - 1 === 55 - pc ? rand() < 0.5 : pc - 1 < 55 - pc, col = left ? 1 : 55, f = left ? 0 : 3;
  const clamp = r => Math.max(2, Math.min(38, r)), gap = rand() < 0.5 ? 1 : -1;
  return { speed: arrival('surprise', levelName), sathar: { venomous: { hex: name(col, clamp(pr + 3 * gap)), facing: f }, perdition: { hex: name(col, clamp(pr - gap)), facing: f } } };
}

// Where the computer brings in the Fortress Kdikit attackers: the nearer of the two short edges.
export function fortressArrival(planet, levelName, rand = Math.random) {
  const pc = +planet.slice(0, 2), left = pc === 28 ? rand() < 0.5 : pc < 28;
  return fortress.suggestedSathar(left ? 'left' : 'right', arrival('fortress', levelName));
}
