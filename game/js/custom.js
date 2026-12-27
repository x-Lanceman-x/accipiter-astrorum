// Custom scenarios as plain data, and how that data becomes a scenario for the rules engine.
// No display code here: the set-up screen is builder.js.
import { createGame, neighbor, neighbors, distance, onMap, parseHex } from './rules.js';
import { surpriseAttack } from './scenario.js';
import { fortressKdikit } from './fortress.js';
import { CLASSES as ADVANCED_SHIPS, laidBeforehand } from './advanced.js';

export const CUSTOM = 'custom', TEAMS = ['UPF', 'Sathar'], EDGES = ['any', 'left', 'right', 'top', 'bottom'];
export const LIMIT = { ships: 20, planets: 5, speed: 30, turns: 60, name: 40, text: 400 };
export const MAP = { cols: 55, rows: 39 };
export const other = team => (team === 'UPF' ? 'Sathar' : 'UPF');

// The most each class may carry (rulebook printed pp. 7-8). `start` is what a new station gets; other ships start with the most.
export const CLASSES = {
  fighter: { name: 'Fighter', hull: 8, max: { assaultRocket: 3 } },
  assaultScout: { name: 'Assault scout', hull: 15, max: { assaultRocket: 4, laserBattery: 1 } },
  frigate: { name: 'Frigate', hull: 40, max: { laserCannon: 1, laserBattery: 1, torpedo: 2, rocketBattery: 4, maskingScreen: 1, icm: 4 } },
  destroyer: { name: 'Destroyer', hull: 50, max: { laserCannon: 1, laserBattery: 1, torpedo: 2, rocketBattery: 6, maskingScreen: 2, icm: 4 } },
  heavyCruiser: { name: 'Heavy cruiser', hull: 80, max: { laserCannon: 1, laserBattery: 3, torpedo: 4, rocketBattery: 8, maskingScreen: 1, icm: 8 } },
  battleship: { name: 'Battleship', hull: 120, max: { laserCannon: 2, laserBattery: 4, torpedo: 8, rocketBattery: 10, maskingScreen: 4, icm: 20 } },
  assaultCarrier: { name: 'Assault carrier', hull: 75, max: { laserBattery: 2, rocketBattery: 6, maskingScreen: 1, icm: 8 }, room: 10 },
  spaceStation: { name: 'Space station', hull: 100, hullRange: [20, 200], max: { laserBattery: 3, rocketBattery: 12, maskingScreen: 4, icm: 8 }, start: { laserBattery: 2, rocketBattery: 6, maskingScreen: 2, icm: 6 }, room: Infinity },
};
// The same for the Advanced game (p. 15). A powered screen is carried or not, so its most is 1.
const SHIP_ROOM = { assaultCarrier: 10 };
const ADVANCED_CLASSES = Object.fromEntries(Object.entries(ADVANCED_SHIPS).map(([cls, c]) => {
  const { reflectiveHull, ...shields } = c.defenses, max = Object.fromEntries(Object.entries({ ...c.weapons, ...shields }).map(([k, n]) => [k, +n]));
  return [cls, { name: c.name, hull: c.hull, bare: !reflectiveHull, max, ...(SHIP_ROOM[cls] ? { room: SHIP_ROOM[cls] } : {}) }];
}));
ADVANCED_CLASSES.spaceStation = { name: 'Space station', hull: 100, hullRange: [20, 300], room: Infinity,
  max: { laserBattery: 6, electronBattery: 6, protonBattery: 6, rocketBattery: 12, maskingScreen: 4, protonScreen: 1, electronScreen: 1, stasisScreen: 1, icm: 24 },
  start: { laserBattery: 1, electronBattery: 1, protonBattery: 0, rocketBattery: 6, maskingScreen: 2, protonScreen: 1, electronScreen: 1, stasisScreen: 1, icm: 8 } };
// A scenario drawn by random.js remembers its size in `drawn` until it is kept or edited; only such a one is replaced by the next draw.
export const SIZES = { small: 'Small', medium: 'Medium', large: 'Large' };
export const RULES = { basic: 'Basic', advanced: 'Advanced' };
export const classesFor = spec => (spec.rules === 'advanced' ? ADVANCED_CLASSES : CLASSES);
const FLAG = ['protonScreen', 'electronScreen', 'stasisScreen'], DEFENSE = ['maskingScreen', 'icm', ...FLAG];

/** Changes the rules a scenario is played by, and refits every ship with its class's usual load. Returns a sentence to refuse. */
export function changeRules(spec, rules) {
  if (spec.rules === rules) return null;
  const next = classesFor({ rules }), odd = spec.ships.find(s => !next[s.cls]);
  if (odd) return `The Basic game has no ship like ${odd.name}. Remove it first.`;
  spec.rules = rules;
  for (const s of spec.ships) { const c = next[s.cls]; s.load = { ...(c.start || c.max) }; s.hull = c.hullRange ? Math.min(s.hull, c.hullRange[1]) : c.hull; }
  return null;
}
export const NAMES = {
  UPF: ['Resolute', 'Vanguard', 'Meridian', 'Halcyon', 'Defiant Star', 'Long Watch', 'Corona', 'Steadfast', 'Pathfinder', 'Bright Lance', 'Harbinger', 'Sentinel', 'Tenacity', 'First Light', 'Cavalier', 'Northstar'],
  Sathar: ['Malice', 'Ravager', 'Black Tide', 'Coil', 'Venin', 'Dread Hour', 'Carrion', 'Scourge', 'Gnaw', 'Ruin', 'Blight', 'Torment', 'Maw', 'Hollow', 'Contagion', 'Lament'],
};

const clamp = (n, a, b) => Math.max(a, Math.min(b, Number.isFinite(+n) ? Math.round(+n) : a));
const text = (s, n) => String(s ?? '').replace(/[\u0000-\u0009\u000b-\u001f]/g, ' ').slice(0, n);
const okHex = h => typeof h === 'string' && /^\d{4}$/.test(h) && onMap(MAP, h);
export const findShip = (spec, id) => spec.ships.find(s => s.id === id);
export const planetAt = (spec, hex) => spec.planets.find(p => p.hex === hex);
export const planetBeside = (spec, hex) => spec.planets.find(p => neighbors(p.hex).includes(hex));
export const guests = (spec, id) => spec.ships.filter(s => s.docked === id);
export const hexOf = (spec, s) => (s.docked && findShip(spec, s.docked)?.hex) || s.hex;
export const newId = (list, letter) => { let n = 1; while (list.some(x => x.id === letter + n)) n++; return letter + n; };

export function dockProblem(spec, ship, host) {
  if (!host || host.id === ship.id || host.team !== ship.team) return 'There is no friendly base there.';
  if (ship.cls === 'spaceStation') return 'A station cannot dock.';
  if (host.cls !== 'spaceStation' && !(host.cls === 'assaultCarrier' && ship.cls === 'fighter')) return `${host.name} cannot carry that ship.`;
  if (host.docked) return `${host.name} is docked itself.`;
  if (guests(spec, ship.id).length) return `${ship.name} is carrying fighters, so it cannot dock.`;
  if (guests(spec, host.id).filter(s => s.id !== ship.id).length >= classesFor(spec)[host.cls].room) return `${host.name} is full.`;
  return null;
}
export function planetProblem(spec, hex, id) {
  if (!okHex(hex) || !neighbors(hex).every(h => onMap(MAP, h))) return 'A planet needs open hexes all round it, so it cannot touch the map edge.';
  if (spec.planets.some(p => p.id !== id && distance(p.hex, hex) < 3)) return 'Planets must be at least 3 hexes apart.';
  if (spec.ships.some(s => !s.docked && !(s.orbit && s.orbit.planet === id) && s.hex === hex)) return 'A ship is in that hex.';
  return null;
}

export function makeShip(spec, team, cls) {
  const c = classesFor(spec)[cls], fighters = spec.ships.filter(s => s.team === team && s.cls === 'fighter').length;
  const free = NAMES[team].find(n => !spec.ships.some(s => s.name.endsWith(n))) || `Ship ${spec.ships.length + 1}`;
  const name = cls === 'fighter' ? `${team} Fighter ${fighters + 1}` : `${team === 'Sathar' ? 'SAV' : cls === 'spaceStation' ? 'UPFB' : 'UPFS'} ${free}`;
  return { id: newId(spec.ships, 's'), team, cls, name, hull: c.hull, load: { ...(c.start || c.max) }, hex: '0101', facing: team === 'UPF' ? 3 : 0, speed: 0, orbit: null, docked: null };
}

export const blank = () => ({ v: 1, id: '', rules: 'basic', name: 'New scenario', brief: '', first: 'Sathar', planets: [], ships: [], goal: { type: 'last', team: 'Sathar', ship: null, edge: 'any', turns: 0 } });

// Turns any scenario's engine set-up into editable data.
function fromSetup(name, setup, change = {}) {
  const ids = new Map(setup.ships.map((s, i) => [s.id, 's' + (i + 1)])), planets = new Map(setup.planets.map((p, i) => [p.id, 'p' + (i + 1)]));
  return normalize({ ...blank(), name, planets: setup.planets.map(p => ({ ...p, id: planets.get(p.id) })), ships: setup.ships.map(s => ({
    id: ids.get(s.id), team: s.side === 'A' ? 'Sathar' : 'UPF', cls: s.cls, name: s.name, hull: s.hull, load: { ...s.weapons, ...s.defenses }, hex: s.hex, facing: s.facing, speed: s.speed,
    orbit: s.orbit && { planet: planets.get(s.orbit.planet), dir: s.orbit.dir }, docked: s.docked ? ids.get(s.docked) : null })), ...change });
}
export const TEMPLATES = {
  skirmish: { title: 'Small skirmish', text: 'One planet and one frigate a side, ready to add to.', make() {
    const s = { ...blank(), name: 'Skirmish', planets: [{ id: 'p1', name: 'New Haven', hex: '2820' }] };
    for (const [team, hex, speed] of [['UPF', '4220', 3], ['Sathar', '1420', 3]]) s.ships.push({ ...makeShip(s, team, 'frigate'), hex, speed });
    return s;
  } },
  surprise: { title: 'Surprise Attack fleets', text: "The five units of Surprise Attack. Z'Gata must escape; the evacuation rule is left out.", make: () => fromSetup('Surprise Attack, my way', surpriseAttack.setup(), { goal: { type: 'escape', team: 'UPF', ship: 's2', edge: 'any', turns: 0 } }) },
  fortress: { title: 'Fortress Kdikit fleets', text: 'Both full fleets, fighters included.', make: () => fromSetup('Fortress Kdikit, my way', fortressKdikit.setup()) },
  empty: { title: 'Empty map', text: 'Nothing but stars.', make: blank },
};

/** Makes safe, complete data out of anything that claims to be a scenario (a pasted code, an old save). */
export function normalize(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.ships) || !Array.isArray(raw.planets)) throw new Error('That is not a scenario code.');
  const out = { ...blank(), id: /^[a-z0-9]{1,24}$/.test(raw.id) ? raw.id : '', rules: raw.rules === 'advanced' ? 'advanced' : 'basic', name: text(raw.name, LIMIT.name).trim() || 'Untitled scenario', brief: text(raw.brief, LIMIT.text), first: TEAMS.includes(raw.first) ? raw.first : 'Sathar', ...(Object.hasOwn(SIZES, raw.drawn) ? { drawn: raw.drawn } : {}) };
  const planetId = new Map(), shipId = new Map();
  for (const p of raw.planets) {
    if (!p || out.planets.length >= LIMIT.planets || planetProblem(out, p.hex)) continue;
    const id = newId(out.planets, 'p'); planetId.set(p.id, id); out.planets.push({ id, name: text(p.name, LIMIT.name).trim() || 'Planet', hex: p.hex });
  }
  for (const s of raw.ships) {
    if (!s || !TEAMS.includes(s.team) || !Object.hasOwn(classesFor(out), s.cls) || out.ships.filter(q => q.team === s.team).length >= LIMIT.ships) continue;
    const c = classesFor(out)[s.cls], id = newId(out.ships, 's'), hex = okHex(s.hex) ? s.hex : '0101'; shipId.set(s.id, id);
    const planet = out.planets.find(p => p.id === planetId.get(s.orbit?.planet)), orbit = planet && neighbors(planet.hex).includes(hex) ? { planet: planet.id, dir: s.orbit.dir === 'ccw' ? 'ccw' : 'cw' } : null;
    out.ships.push({ id, team: s.team, cls: s.cls, name: text(s.name, LIMIT.name).trim() || c.name, hull: c.hullRange ? clamp(s.hull, ...c.hullRange) : c.hull,
      load: Object.fromEntries(Object.entries(c.max).map(([k, n]) => [k, clamp(s.load?.[k] ?? 0, 0, n)])), hex, facing: clamp(s.facing, 0, 5), speed: orbit || s.cls === 'spaceStation' ? 0 : clamp(s.speed, 0, LIMIT.speed), orbit, docked: null });
  }
  for (const s of raw.ships) {
    const me = findShip(out, shipId.get(s?.id)), host = findShip(out, shipId.get(s?.docked));
    if (me && host && !dockProblem(out, me, host)) Object.assign(me, { docked: host.id, orbit: null, speed: 0 });
  }
  const g = raw.goal || {}; out.goal = { type: ['last', 'destroy', 'escape'].includes(g.type) ? g.type : 'last', team: TEAMS.includes(g.team) ? g.team : 'Sathar', ship: shipId.get(g.ship) || null, edge: EDGES.includes(g.edge) ? g.edge : 'any', turns: clamp(g.turns ?? 0, 0, LIMIT.turns) };
  return out;
}

/** Ships that can be the object of this kind of goal. */
export const goalShips = (spec, g = spec.goal) => spec.ships.filter(s => g.type === 'destroy' ? s.team !== g.team : s.team === g.team && s.cls !== 'spaceStation');

/** What still stops this scenario from being played, as sentences. */
export function problems(spec) {
  const out = TEAMS.filter(t => !spec.ships.some(s => s.team === t)).map(t => `Add at least one ${t} ship.`), g = spec.goal;
  if (g.type !== 'last' && !goalShips(spec).some(s => s.id === g.ship)) out.push(g.type === 'destroy' ? `Under Goal, choose the ${other(g.team)} ship to destroy.` : `Under Goal, choose the ${g.team} ship that must escape.`);
  for (const s of spec.ships) {
    if (s.docked) continue;
    if (s.cls === 'spaceStation' && !s.orbit) out.push(`Put ${s.name} next to a planet.`);
    if (planetAt(spec, s.hex)) out.push(`Move ${s.name} out of the planet's hex.`);
  }
  if (!out.length) try { createGame(scenarioFor(spec), { seed: 1, params: spec }); } catch (e) { out.push(e.message); }
  return out;
}

/** What a team brings, strongest first, as in "battleship, 2 frigates". */
export function fleetText(spec, team) {
  const classes = classesFor(spec), n = {}; for (const s of spec.ships) if (s.team === team) n[s.cls] = (n[s.cls] || 0) + 1;
  return Object.keys(n).sort((a, b) => classes[b].hull - classes[a].hull).map(k => { const name = classes[k].name.toLowerCase(); return n[k] > 1 ? `${n[k]} ${name}s` : name; }).join(', ');
}

const cut = n => n.replace(/^(UPFS|UPFB|SAV) /, '');
/** The goal in one or two sentences. */
export function goalText(spec) {
  const g = spec.goal, foe = other(g.team), ship = cut(findShip(spec, g.ship)?.name || 'its target'), by = g.turns ? ` by the end of turn ${g.turns}` : '';
  if (g.type === 'destroy') return `The ${g.team} side must destroy ${ship} or drive it off the map${by}. The ${foe} side must keep it in the fight.`;
  if (g.type === 'escape') return `${ship} must leave the map by ${g.edge === 'any' ? 'any' : `the ${g.edge}`} edge${by}. The ${foe} side must stop it.`;
  return `The last fleet on the map wins.${g.turns ? ` If both still have ships after turn ${g.turns}, it is a draw.` : ''}`;
}

// The side that moves first is side A in the engine.
export const sideFor = (spec, team) => (spec.first === team ? 'A' : 'B');
export const teamFor = (spec, side) => (side === 'A' ? spec.first : other(spec.first));

export function setupOf(spec) {
  return {
    planets: spec.planets.map(p => ({ ...p })),
    ships: spec.ships.map(s => {
      const host = s.docked && findShip(spec, s.docked), weapons = {}, defenses = classesFor(spec)[s.cls].bare ? {} : { reflectiveHull: true };
      for (const [k, n] of Object.entries(s.load)) if (n > 0) (DEFENSE.includes(k) ? defenses : weapons)[k] = FLAG.includes(k) ? true : n;
      return { id: s.id, name: s.name, side: sideFor(spec, s.team), cls: s.cls, hull: s.hull, hex: host ? host.hex : s.hex, facing: s.facing, speed: s.speed, weapons, defenses, ...(s.orbit && !host ? { orbit: { ...s.orbit } } : {}), ...(host ? { docked: host.id } : {}) };
    }),
    // In the Advanced game ships may fly off the map and back, except the one the goal is about.
    data: { ...(spec.rules === 'advanced' ? laidBeforehand([], spec.goal.type === 'last' ? [] : [spec.goal.ship]) : {}), goal: { type: spec.goal.type, side: sideFor(spec, spec.goal.team), ship: spec.goal.ship, edge: spec.goal.edge, turns: spec.goal.turns, text: goalText(spec) }, timeUp: false },
  };
}

/** The map edge a hex lies beyond, or null while it is on the map. */
export function edgeBeyond(hex) {
  const { col, row } = parseHex(hex);
  return col < 1 ? 'left' : col > MAP.cols ? 'right' : row < 1 ? 'top' : row > MAP.rows ? 'bottom' : null;
}

/** The edge a ship at this hex and facing crosses if it flies one hex on. A ship that has left keeps its last hex on the map. */
export const leavingBy = s => edgeBeyond(neighbor(s.hex, s.facing));

export function victory(state) {
  const g = state.data.goal, name = side => state.sides[side].name, foe = g.side === 'A' ? 'B' : 'A', win = (winner, reason) => ({ winner, reason });
  const left = side => Object.values(state.ships).some(s => s.side === side && s.status === 'active'), t = state.ships[g.ship], ship = t && cut(t.name);
  if (g.type === 'destroy') {
    if (t.status !== 'active') return win(g.side, t.status === 'left' ? `${ship} left the battle.` : `${ship} was destroyed.`);
    if (!left(g.side)) return win(foe, `No ${name(g.side)} ship is left to attack ${ship}.`);
    return state.data.timeUp ? win(foe, `${ship} held out to the end of turn ${g.turns}.`) : null;
  }
  if (g.type === 'escape') {
    if (t.status === 'left') return g.edge === 'any' || leavingBy(t) === g.edge ? win(g.side, `${ship} got away.`) : win(foe, `${ship} left by the wrong edge.`);
    if (t.status === 'destroyed') return win(foe, `${ship} was destroyed.`);
    if (!left(foe)) return win(g.side, `No ${name(foe)} ship is left to stop ${ship}.`);
    return state.data.timeUp ? win(foe, `${ship} did not get away in time.`) : null;
  }
  const a = left('A'), b = left('B');
  if (!a && !b) return win('draw', 'Neither fleet is left on the map.');
  if (a !== b) return win(a ? 'A' : 'B', `The ${name(a ? 'A' : 'B')} fleet is the last one on the map.`);
  return state.data.timeUp ? win('draw', `Both fleets are still fighting after turn ${g.turns}.`) : null;
}

export const scenarioFor = spec => ({
  id: CUSTOM, name: spec.name, rules: spec.rules === 'advanced' ? 'advanced' : 'basic', sides: { A: { name: spec.first }, B: { name: other(spec.first) } }, setup: setupOf, victory,
  onEvent(ctx, e) { const { goal } = ctx.state.data; if (e.type === 'turnEnd' && goal.turns && e.turn >= goal.turns) ctx.state.data.timeUp = true; },
});
