// Fortress Kdikit: set-up, set-up checks and victory (rulebook printed p. 9).
// Side A is the Sathar, who move first. Side B is the UPF, who set up first.

import { SATHAR, UPF } from './roster.js';
import { distance, neighbor } from '../engine/hex.js';

export const COLS = 55;
export const ROWS = 39;
export const PLANET_MARGIN = 15;
export const STATION = 'fortress-kdikit';
export const EDGES = ['left', 'right', 'top', 'bottom'];

const roster = new Map([...UPF, ...SATHAR].map((s) => [s.id, s]));
/** Ships each player places. Fighters are not listed: they start aboard their base. */
export const UPF_PLACED = UPF.filter((s) => !s.base && s.id !== STATION).map((s) => s.id);
export const SATHAR_PLACED = SATHAR.filter((s) => !s.base).map((s) => s.id);

const parse = (hex) =>
  typeof hex === 'string' && /^\d{4}$/.test(hex)
    ? { col: Number(hex.slice(0, 2)), row: Number(hex.slice(2)) } : null;
const pad = (n) => String(n).padStart(2, '0');
export const hexId = (col, row) => pad(col) + pad(row);
const onMap = (hex) => {
  const p = parse(hex);
  return !!p && p.col >= 1 && p.col <= COLS && p.row >= 1 && p.row <= ROWS;
};
const isFacing = (f) => Number.isInteger(f) && f >= 0 && f <= 5;
const isSpeed = (v) => Number.isInteger(v) && v >= 0;

/** Hexes between this hex and the nearest hex on a map edge (an edge hex is 0). */
export function hexesFromEdge(hex) {
  const { col, row } = parse(hex);
  return Math.min(col - 1, COLS - col, row - 1, ROWS - row);
}

export function onEdge(hex, edge) {
  const p = parse(hex);
  return { left: p.col === 1, right: p.col === COLS, top: p.row === 1, bottom: p.row === ROWS }[edge] === true;
}

/** Everything wrong with the UPF set-up, as sentences; empty when it is legal. */
export function checkUpfSetup(upf) {
  const out = [];
  if (!onMap(upf?.planet)) return ['Place the planet on the map.'];
  if (hexesFromEdge(upf.planet) < PLANET_MARGIN) {
    out.push(`The planet must be at least ${PLANET_MARGIN} hexes from every map edge.`);
  }
  const st = upf.station;
  if (!onMap(st?.hex) || distance(st.hex, upf.planet) !== 1) {
    out.push('Fortress Kdikit must be in a hex next to the planet.');
  }
  if (!['cw', 'ccw'].includes(st?.dir)) out.push('Choose which way Fortress Kdikit orbits.');
  for (const id of UPF_PLACED) {
    const p = upf.ships?.[id];
    const { name } = roster.get(id);
    if (!onMap(p?.hex)) { out.push(`Place ${name} on the map.`); continue; }
    if (p.hex === upf.planet) out.push(`${name} cannot start in the planet's hex.`);
    if (!isFacing(p.facing)) out.push(`Choose a facing for ${name}.`);
    if (!isSpeed(p.speed)) out.push(`${name} needs a starting speed of 0 or more.`);
  }
  return out;
}

/** Everything wrong with the Sathar set-up, as sentences; empty when it is legal. */
export function checkSatharSetup(sathar) {
  const out = [];
  if (!EDGES.includes(sathar?.edge)) out.push('Choose the map edge the Sathar fleet starts on.');
  if (!isSpeed(sathar?.speed)) out.push('The Sathar fleet needs one starting speed of 0 or more.');
  for (const id of SATHAR_PLACED) {
    const p = sathar?.ships?.[id];
    const { name } = roster.get(id);
    if (!onMap(p?.hex)) { out.push(`Place ${name} on the map.`); continue; }
    if (EDGES.includes(sathar.edge) && !onEdge(p.hex, sathar.edge)) {
      out.push(`${name} must start on the ${sathar.edge} edge with the rest of the fleet.`);
    }
    if (!isFacing(p.facing)) out.push(`Choose a facing for ${name}.`);
  }
  return out;
}

/** A sensible legal UPF set-up: quick start, and the computer's set-up. */
export function suggestedUpf() {
  const planet = hexId(28, 20);
  const at = (col, row, facing, speed) => ({ hex: hexId(col, row), facing, speed });
  return {
    planet,
    station: { hex: neighbor(planet, 3), dir: 'cw' },
    ships: {
      'admiral-clinton': at(25, 20, 3, 1),
      'allison-may': at(25, 17, 3, 2),
      driadia: at(25, 23, 3, 2),
      dauntless: at(27, 15, 3, 3),
      razor: at(27, 25, 3, 3),
    },
  };
}

const INWARD = { left: 0, right: 3, top: 1, bottom: 5 };

/** A sensible legal Sathar set-up on the given edge, spread around the middle of it. */
export function suggestedSathar(edge = 'left', speed = 5) {
  const spread = { infamous: 0, 'star-scourge': 1, vicious: -2, pestilence: 3, doomfist: -4, stinger: 5 };
  const place = {
    left: (n) => hexId(1, 20 + n), right: (n) => hexId(COLS, 20 + n),
    top: (n) => hexId(28 + n, 1), bottom: (n) => hexId(28 + n, ROWS),
  }[edge];
  return {
    edge, speed,
    ships: Object.fromEntries(SATHAR_PLACED.map((id) => [id, { hex: place(spread[id]), facing: INWARD[edge] }])),
  };
}

const spec = (ship, place) => ({
  id: ship.id, name: ship.name, side: ship.side === 'Sathar' ? 'A' : 'B', cls: ship.type,
  hull: ship.hull, adf: ship.adf, mr: ship.mr,
  weapons: { ...ship.weapons }, defenses: { ...ship.defenses },
  ...place,
});

/** Engine set-up. `params` is { upf, sathar }; either may be left out for the suggested one. */
export function setup(params = {}) {
  const upf = params?.upf ?? suggestedUpf();
  const sathar = params?.sathar ?? suggestedSathar();
  const problems = [...checkUpfSetup(upf), ...checkSatharSetup(sathar)];
  if (problems.length) throw new Error(problems.join(' '));

  const planetId = 'kdikit';
  const places = new Map([
    [STATION, { hex: upf.station.hex, facing: 0, speed: 0, orbit: { planet: planetId, dir: upf.station.dir } }],
    ...UPF_PLACED.map((id) => [id, { ...upf.ships[id] }]),
    ...SATHAR_PLACED.map((id) => [id, { ...sathar.ships[id], speed: sathar.speed }]),
  ]);
  const ships = [...SATHAR, ...UPF].map((s) => {
    if (!s.base) return spec(s, places.get(s.id));
    const { hex, facing } = places.get(s.base);
    return spec(s, { hex, facing, speed: 0, docked: s.base });
  });
  return { planets: [{ id: planetId, name: 'Kdikit', hex: upf.planet }], ships, data: {} };
}

/**
 * Last fleet standing. The station counts as a UPF ship, and fighters keep a
 * fleet alive but cannot win: a side left with nothing but fighters draws.
 */
export function victory(state) {
  const left = (side) => Object.values(state.ships).filter((s) => s.side === side && s.status === 'active');
  const a = left('A');
  const b = left('B');
  if (a.length && b.length) return null;
  if (!a.length && !b.length) return { winner: 'draw', reason: 'Neither fleet survived.' };
  const [winner, fleet, name] = a.length ? ['A', a, 'Sathar'] : ['B', b, 'UPF'];
  if (fleet.every((s) => s.cls === 'fighter')) {
    return { winner: 'draw', reason: `The ${name} fleet has only fighters left.` };
  }
  return { winner, reason: `The ${name} fleet is the last one standing.` };
}

export const fortressKdikit = {
  id: 'fortress-kdikit',
  name: 'Fortress Kdikit',
  rules: 'basic',
  sides: { A: { name: 'Sathar' }, B: { name: 'UPF' } },
  summary: 'A Sathar carrier group comes for the station above Kdikit. The UPF has one battleship, '
    + 'a thin escort and nowhere left to fall back to. The last fleet standing wins.',
  setup,
  victory,
};

export default fortressKdikit;
