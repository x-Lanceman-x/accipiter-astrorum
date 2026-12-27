// The two Advanced scenarios (rulebook printed pp. 15-16): fleets, legal starting places, set-up and victory.
// Ship lists come from the book; the words are our own. No display code here: the set-up screen is deploy.js.
import { neighbor, neighbors, onMap, parseHex, hexId } from './rules.js';
import { CLASSES, laidBeforehand, optionsOf } from './advanced.js';

export const MAP = { cols: 55, rows: 39 }, FREIGHTER = 'megasaurus', STAND_PLANET = '2820', STAND_STATION = 'kenzah-station';
const SPEED = 5;                         // every UPF ship in Close Escort starts at the freighter's speed
const TOP = 25;
const opposite = { left: 'right', right: 'left' }, inward = { left: 0, right: 3 };
const alive = s => s?.status === 'active';
const col = edge => (edge === 'left' ? 1 : MAP.cols);
const unit = (id, name, team, cls, over = {}) => ({ id, name, team, cls, weapons: { ...CLASSES[cls]?.weapons }, defenses: { ...CLASSES[cls]?.defenses }, ...over });
const squadron = (team, base, n) => Array.from({ length: n }, (_, i) => unit(`${team.toLowerCase()}-fighter-${'abcdef'[i]}`, `${team} Fighter ${'ABCDEF'[i]}`, team, 'fighter', { base }));

export const ESCORT_UNITS = [
  unit('courageous', 'UPFS Courageous', 'UPF', 'lightCruiser'), unit('scimitar', 'UPFS Scimitar', 'UPF', 'assaultScout'), unit('dagger', 'UPFS Dagger', 'UPF', 'assaultScout'),
  unit(FREIGHTER, 'UPFS Megasaurus', 'UPF', 'freighter'),
  unit('faminewind', 'SAV Faminewind', 'Sathar', 'lightCruiser'),
  unit('nemesis', 'SAV Nemesis', 'Sathar', 'destroyer', { weapons: { laserCannon: 1, rocketBattery: 4, laserBattery: 2, electronBattery: 1 } }),
];
export const STAND_UNITS = [
  unit(STAND_STATION, "UPFB Ken'zah Station", 'UPF', 'spaceStation', { hull: 140, data: { dcr: 100 }, weapons: { laserBattery: 2, rocketBattery: 8 }, defenses: { reflectiveHull: true, maskingScreen: 2, icm: 10 } }),
  unit('zrakt-zoz', "UPFS Z'Rak't Zoz", 'UPF', 'minelayer'), unit('shimmer', 'UPFS Shimmer', 'UPF', 'frigate'), unit('zz-nakkt', "UPFS Zz' Nakk'T", 'UPF', 'frigate'),
  unit('rapier', 'UPFS Rapier', 'UPF', 'assaultScout'), unit('lancet', 'UPFS Lancet', 'UPF', 'assaultScout'), ...squadron('UPF', STAND_STATION, 5),
  unit('maelstrom', 'SAV Maelstrom', 'Sathar', 'assaultCarrier'), unit('bludgeon', 'SAV Bludgeon', 'Sathar', 'destroyer'), unit('viper', 'SAV Viper', 'Sathar', 'destroyer'),
  unit('deathstroke', 'SAV Deathstroke', 'Sathar', 'lightCruiser'), unit('carrion', 'SAV Carrion', 'Sathar', 'heavyCruiser'), ...squadron('Sathar', 'maelstrom', 6),
];
/** Mines and seekers the minelayer brings; any not laid before the battle stay aboard. */
export const STOCK = { mine: CLASSES.minelayer.weapons.mine, seeker: CLASSES.minelayer.weapons.seeker };

const spots = (units, team, rows, edge, speed) => Object.fromEntries(units.filter(u => u.team === team && !u.base && u.cls !== 'spaceStation').map((u, i) => [u.id, { hex: hexId(col(edge), rows[i]), facing: inward[edge], speed }]));
const onEdge = (hex, edge) => onMap(MAP, hex) && parseHex(hex).col === col(edge);
const onEdgeHexes = edge => Array.from({ length: MAP.rows }, (_, i) => hexId(col(edge), i + 1));

/** Every mine in two close lines between the station and the edge the enemy comes from, so that few ships get through untouched. */
function minefield(edge) {
  const near = edge === 'left' ? -1 : 1, mines = [], seekers = [];
  for (const c of [6, 8]) for (let r = 15; r < 25; r++) mines.push(hexId(28 + near * c, r));
  for (const r of [15, 20, 25]) seekers.push(hexId(28 + near * 14, r));
  return { mines, seekers };
}

/*
 * Each battle: units; suggested(edge, speed) a legal set-up in the form that setup() takes; zone(p, unit) the
 * hexes a unit may start in, or null for any; speedOf(unit) a fixed speed, or null; check(p, team) what is wrong.
 */
function checkPlaces(battle, p, team) {
  const out = [];
  if (!['left', 'right'].includes(p?.edge)) return ['Choose an edge.'];
  for (const u of battle.units) {
    if (u.team !== team || u.base) continue;
    if (u.cls === 'spaceStation') { if (!neighbors(STAND_PLANET).includes(p.station?.hex) || !['cw', 'ccw'].includes(p.station.dir)) out.push(`${u.name} must be next to the planet.`); continue; }
    const s = p.ships?.[u.id], zone = battle.zone(p, u);
    if (!s || !onMap(MAP, s.hex) || (zone && !zone.includes(s.hex))) out.push(`${u.name} needs a legal starting hex.`);
    else if (![0, 1, 2, 3, 4, 5].includes(s.facing) || !Number.isInteger(s.speed) || s.speed < 0 || s.speed > TOP) out.push(`${u.name} needs a facing and a speed.`);
    else if (battle.speedOf(u) != null && s.speed !== battle.speedOf(u)) out.push(`${u.name} must start at speed ${battle.speedOf(u)}.`);
    else if (battle.planet && s.hex === battle.planet) out.push(`${u.name} cannot start in the planet's hex.`);
  }
  if (battle.mines && team === 'UPF') {
    const m = p.mines || [], k = p.seekers || [];
    if (m.length > STOCK.mine || k.length > STOCK.seeker) out.push('That is more than the minelayer carries.');
    if (new Set(m).size !== m.length) out.push('Only one group of mines fits in a hex.');
    if ([...m, ...k].some(h => !onMap(MAP, h) || h === battle.planet)) out.push('Mines and seekers must be in open hexes on the map.');
  }
  return out;
}
const shipSpec = (u, side, place, data) => ({ id: u.id, name: u.name, side, cls: u.cls, weapons: { ...u.weapons }, defenses: { ...u.defenses }, ...(u.hull ? { hull: u.hull } : {}), ...(u.data ? { data: { ...u.data } } : {}), ...place, ...data });
const left = (state, side) => Object.values(state.ships).filter(s => s.side === side && alive(s));

export const ESCORT = {
  id: 'close-escort', units: ESCORT_UNITS, mines: false, planet: null,
  // `edge` is where the UPF ships start. The Sathar start on the other one.
  suggested: (edge = 'left', speed = 5) => ({ first: 'Sathar', edge, ships: { ...spots(ESCORT_UNITS, 'UPF', [18, 15, 25, 21], edge, SPEED), ...spots(ESCORT_UNITS, 'Sathar', [18, 23], opposite[edge], speed) } }),
  edgeOf: (p, team) => (team === 'UPF' ? p.edge : opposite[p.edge]),
  zone: (p, u) => onEdgeHexes(u.team === 'UPF' ? p.edge : opposite[p.edge]),
  speedOf: u => (u.team === 'UPF' ? SPEED : null),
  sideFor: (p, team) => (p.first === team ? 'A' : 'B'),
  check: (p, team) => checkPlaces(ESCORT, p, team),
  scenario: p => {
    const first = p.first === 'UPF' ? 'UPF' : 'Sathar', upf = first === 'UPF' ? 'A' : 'B', sathar = upf === 'A' ? 'B' : 'A';
    return {
      id: 'close-escort', name: 'Close Escort', rules: 'advanced', sides: { A: { name: first }, B: { name: first === 'UPF' ? 'Sathar' : 'UPF' } },
      setup(q = p) {
        return { planets: [], ships: ESCORT_UNITS.map(u => shipSpec(u, u.team === 'UPF' ? upf : sathar, q.ships[u.id])), data: { ...laidBeforehand([], [FREIGHTER]), locked: [FREIGHTER] } };
      },
      // The freighter flies straight on at its speed until it is off the map. Damaged navigation may still turn it.
      checkAction(state, a) {
        const s = state.ships[FREIGHTER];
        if (a.ship !== FREIGHTER || !['move', 'orbit'].includes(a.type) || s.data.adv?.navigation || a.steps === 'F'.repeat(s.startSpeed)) return null;
        return 'Megasaurus must hold its course and speed until it has crossed the map.';
      },
      victory(state) {
        const u = left(state, upf), s = left(state, sathar), f = state.ships[FREIGHTER];
        if (!u.length && !s.length) return { winner: 'draw', reason: 'Neither side has a ship left.' };
        if (!s.length) return { winner: upf, reason: 'The Sathar attack is broken.' };
        if (u.length) return null;
        return f.status === 'left' ? { winner: 'draw', reason: 'Megasaurus got away, but every one of its escorts is gone.' } : { winner: sathar, reason: 'Every UPF ship is gone.' };
      },
    };
  },
};

export const STAND = {
  id: 'the-stand', units: STAND_UNITS, mines: true, planet: STAND_PLANET,
  // `edge` is where the Sathar arrive. The UPF know it before they place anything.
  suggested(edge = 'left', speed = 5) {
    const n = edge === 'left' ? -1 : 1, f = inward[opposite[edge]], at = (c, r, s) => ({ hex: hexId(28 + n * c, r), facing: f, speed: s });
    return { edge, station: { hex: neighbor(STAND_PLANET, edge === 'left' ? 3 : 0), dir: 'cw' }, ...minefield(edge),
      ships: { 'zrakt-zoz': at(5, 20, 1), shimmer: at(4, 16, 2), 'zz-nakkt': at(4, 24, 2), rapier: at(3, 13, 3), lancet: at(3, 27, 3), ...spots(STAND_UNITS, 'Sathar', [20, 16, 24, 18, 22], edge, speed) } };
  },
  edgeOf: (p, team) => (team === 'UPF' ? opposite[p.edge] : p.edge),
  zone: (p, u) => (u.team === 'Sathar' ? onEdgeHexes(p.edge) : null),
  speedOf: () => null,
  sideFor: (_, team) => (team === 'Sathar' ? 'A' : 'B'),
  check: (p, team) => checkPlaces(STAND, p, team),
  scenario: () => standScenario,
};
const standScenario = {
  id: 'the-stand', name: 'The Stand', rules: 'advanced', sides: { A: { name: 'Sathar' }, B: { name: 'UPF' } },
  setup(p = STAND.suggested()) {
    const mines = p.mines || [], seekers = p.seekers || [];
    const ships = STAND_UNITS.map(u => shipSpec(u, u.team === 'UPF' ? 'B' : 'A',
      u.base ? { docked: u.base, facing: 0, speed: 0 } : u.cls === 'spaceStation' ? { hex: p.station.hex, facing: 0, speed: 0, orbit: { planet: 'kenzah-kit', dir: p.station.dir } } : p.ships[u.id]));
    const layer = ships.find(s => s.cls === 'minelayer').weapons;
    for (const [k, n] of [['mine', mines.length], ['seeker', seekers.length]]) layer[k] -= n;
    const items = [...mines.map(hex => ({ side: 'B', kind: 'mine', hex })), ...seekers.map(hex => ({ side: 'B', kind: 'seeker', hex }))];
    return { planets: [{ id: 'kenzah-kit', name: "Ken'zah Kit", hex: STAND_PLANET }], ships, data: laidBeforehand(items) };
  },
  victory(state) {
    const b = left(state, 'B'), a = left(state, 'A'), only = l => l.every(s => s.cls === 'fighter');
    if (!a.length && !b.length) return { winner: 'draw', reason: 'Neither side has a ship left.' };
    if (a.length && b.length) return null;
    const side = a.length ? 'A' : 'B', rest = a.length ? a : b, name = state.sides[side].name;
    return only(rest) ? { winner: 'draw', reason: `The ${name} side has only fighters left.` } : { winner: side, reason: `Every ${name === 'UPF' ? 'Sathar' : 'UPF'} ship is gone.` };
  },
};
export const ADVANCED = { [ESCORT.id]: ESCORT, [STAND.id]: STAND };

/** How the computer sets up its own side, given what the person has settled (the edge). */
export function computerPlaces(battle, team, edge, speed, rand = Math.random) {
  const p = battle.suggested(edge, speed), shift = Math.floor(rand() * 7) - 3;
  for (const u of battle.units) { const s = p.ships[u.id]; if (u.team === team && s && battle.zone(p, u)) { const h = parseHex(s.hex); s.hex = hexId(h.col, h.row + shift); } }
  if (battle.mines && team === 'UPF') for (const k of ['mines', 'seekers']) p[k] = [...new Set(p[k].map(h => { const { col: c, row } = parseHex(h); return hexId(c + Math.floor(rand() * 3) - 1, row + Math.sign(shift)); }))];
  return p;
}

/** Has this hex been left behind for good by the ships of an Advanced game? */
export const marginOf = state => (state.rules === 'advanced' ? optionsOf(state).mapMargin : 0);
