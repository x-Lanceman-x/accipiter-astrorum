// What a position is worth to the computer: what each ship is worth, what its guns can be expected to do,
// where it could be a move from now, and how best to share out a volley. Plain arithmetic, no game rules
// of its own and nothing secret: everything comes from the state the computer was given.
import * as rules from './rules.js';

const seen = new Map();
/** Axial coordinates of a hex, remembered, because this is asked many thousands of times. */
export function at(hex) { let p = seen.get(hex); if (!p) { if (seen.size > 2e4) seen.clear(); seen.set(hex, p = rules.toAxial(hex)); } return p; }
export const apart = (p, x) => { const dq = p.q - x.q, dr = p.r - x.r; return (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) / 2; };
const STEP = [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]];
/** 0: not in the forward arc, 1: beside the centre row, 2: dead ahead, or in the same hex. */
export function ahead(p, facing, x) {
  const n = apart(p, x); if (n === 0) return 2;
  const f = STEP[facing], dq = x.q - p.q, dr = x.r - p.r; if (dq === f[0] * n && dr === f[1] * n) return 2;
  if (n < 2) return 0;
  const q = dq - f[0] * (n - 1), r = dr - f[1] * (n - 1), a = STEP[(facing + 1) % 6], b = STEP[(facing + 5) % 6];
  return (q === a[0] && r === a[1]) || (q === b[0] && r === b[1]) ? 1 : 0;
}

// The map and a strip of 9 hexes round it as numbered cells, because searching moves with hex names is slow.
const COLS = 73, ROWS = 57, OFF = 9, NAME = [], CELL = new Map(), NEXT = new Int16Array(COLS * ROWS * 6).fill(-1), PRINTED = new Uint8Array(COLS * ROWS), STRIP = new Uint8Array(COLS * ROWS);
for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) { const i = r * COLS + c, col = c + 1 - OFF, row = r + 1 - OFF; NAME[i] = rules.hexId(col, row); CELL.set(NAME[i], i); PRINTED[i] = +(col >= 1 && col <= 55 && row >= 1 && row <= 39); STRIP[i] = +(col > -6 && col < 62 && row > -6 && row < 46); }
NAME.forEach((h, i) => { for (let f = 0; f < 6; f++) NEXT[i * 6 + f] = CELL.get(rules.neighbor(h, f)) ?? -1; });
export const neighbor = (hex, f) => { const i = CELL.get(hex), n = i === undefined ? -1 : NEXT[i * 6 + f]; return n < 0 ? rules.neighbor(hex, f) : NAME[n]; };
const walls = new WeakMap(), best = new Int8Array(COLS * ROWS * 6).fill(-1);
/** Every place a ship could be after one more ordinary move: [{ hex, facing, speed, id }], where id names the hex and facing. `wide` allows the strip; `near` also shuns hexes facing a planet. */
export function ends(hex, facing, speed, adf, mr, blocked, wide, near) {
  const out = [], hi = speed + adf, lo = Math.max(0, speed - adf), start = CELL.get(hex); if (lo === 0) out.push({ hex, facing, speed: 0, id: (start ?? -1) * 6 + facing });
  let wall = walls.get(blocked); if (!wall) { wall = new Uint8Array(COLS * ROWS); for (const h of blocked) if (CELL.has(h)) wall[CELL.get(h)] = 1; walls.set(blocked, wall); }
  const open = wide ? STRIP : PRINTED; if (start === undefined) return out;
  let wave = [start * 6 + facing], left = [mr];
  for (let n = 1; n <= hi && wave.length; n++) {
    const next = [];
    for (let i = 0; i < wave.length; i++) {
      const f = wave[i] % 6, t = left[i], c = NEXT[wave[i]]; if (c < 0 || !open[c] || wall[c]) continue;
      if (near) { const on = NEXT[c * 6 + f]; if (on >= 0 && wall[on]) continue; }      // caught by gravity
      for (let k = 0; k < (t > 0 ? 3 : 1); k++) { const id = c * 6 + (f + (k === 2 ? 5 : k)) % 6, u = k ? t - 1 : t; if (best[id] < 0) next.push(id); if (best[id] < u) best[id] = u; }
    }
    left = next.map(id => { const u = best[id]; best[id] = -1; return u; }); wave = next;
    if (n >= lo) for (const id of wave) out.push({ hex: NAME[(id - id % 6) / 6], facing: id % 6, speed: n, id });
  }
  return out;
}

const clamp01 = x => Math.max(0, Math.min(1, x));
/** The share of its worth a ship loses to `dmg` expected damage: most of it bit by bit, the rest when it dies. */
export function lost(dmg, hull, maxHull) {
  if (dmg <= 0) return 0; const x = dmg / hull;
  return 0.6 * Math.min(dmg, hull) / maxHull + 0.4 * clamp01(x * x * 0.7);
}

// The chance of each number of hull points left, for a target under several shots. Every weapon rolls some d10s.
const DICE = [[1]];
function dice(n) { while (DICE.length <= n) { const last = DICE.at(-1), next = Array(last.length + 10).fill(0); last.forEach((p, i) => { for (let k = 1; k <= 10; k++) next[i + k] += p / 10; }); DICE.push(next); } return DICE[n]; }
export function afterShot(dist, chance, n, plus, half) {
  const out = dist.map(p => p * (1 - chance)), d = dice(n);
  for (let h = 1; h < dist.length; h++) if (dist[h] > 0) for (let k = n; k < d.length; k++) { const hit = half ? Math.ceil((k + plus) / 2) : k + plus; out[Math.max(0, h - hit)] += dist[h] * chance * d[k]; }
  out[0] += dist[0] * chance; return out;
}
/** Worth left in a target, given the chances of its hull points: a dead ship is worth nothing at all. */
export const worthLeft = (dist, worth, maxHull) => { let v = 0; for (let h = 1; h < dist.length; h++) v += dist[h] * (0.4 + 0.6 * h / maxHull); return v * worth; };

/**
 * Shares out a volley. guns: [{ key, options: [{ target, chance (0-1), dice, plus, half, extra, order }], cost }], where `extra` is
 * worth gained by a hit besides hull damage and `cost` what the round itself is worth. targets: { id: { hull, maxHull, worth } }.
 * Returns the chosen options. Each gun in turn takes what helps most; then every gun is asked once more, knowing the rest.
 */
export function shareOut(guns, targets, jitter = () => 0) {
  const pick = new Map(), base = {}; for (const [id, t] of Object.entries(targets)) { base[id] = Array(t.hull + 1).fill(0); base[id][t.hull] = 1; }
  const apply = (dist, o) => afterShot(dist, o.chance, o.dice, o.plus, o.half);
  const cloud = (id, skip) => { let d = base[id]; for (const [k, o] of pick) if (o.target === id && k !== skip) d = apply(d, o); return d; };
  const choose = g => {
    let best = null; const state = {};
    for (const o of g.options) {
      const t = targets[o.target], d = state[o.target] ||= cloud(o.target, g.key), v = worthLeft(d, t.worth, t.maxHull) - worthLeft(apply(d, o), t.worth, t.maxHull) + o.chance * (o.extra || 0) * (1 - d[0]) - (g.cost || 0);
      const w = v * (1 + jitter()); if (!best || w > best.w) best = { w, v, o };
    }
    if (best && best.v > 1e-4) pick.set(g.key, best.o); else pick.delete(g.key);
  };
  for (let round = 0; round < 2; round++) for (const g of guns) choose(g);
  return [...pick.values()];
}
