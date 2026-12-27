// Hex map geometry. Everything that depends on the map's layout is in this file:
// pointy-top hexes, numbered column then row from 0101, even rows half a hex to the right.
// Facings run clockwise: 0 E, 1 SE, 2 SW, 3 W, 4 NW, 5 NE.

export const FACINGS = ['E', 'SE', 'SW', 'W', 'NW', 'NE'];
const AXIAL = [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]];
const EVEN_ROW_SHIFT = 1; // 1: even rows sit to the right; -1: to the left

export const turnBy = (facing, amount) => (((facing + amount) % 6) + 6) % 6;

/** Four digits on the map; hexes beyond it (if a rule set allows them) read "column:row". */
export function hexId(col, row) {
  const plain = col >= 1 && col <= 99 && row >= 1 && row <= 99;
  return plain ? String(col).padStart(2, '0') + String(row).padStart(2, '0') : `${col}:${row}`;
}

export function parseHex(id) {
  const m = /^(\d\d)(\d\d)$/.exec(id) || /^(-?\d+):(-?\d+)$/.exec(id);
  if (!m) throw new Error(`Not a hex number: ${id}`);
  return { col: Number(m[1]), row: Number(m[2]) };
}

// Columns the row's start is displaced by, in axial terms (r is zero-based).
const skew = (r) => Math.floor((r - EVEN_ROW_SHIFT * (r & 1)) / 2);

export function toAxial(id) {
  const { col, row } = parseHex(id);
  const r = row - 1;
  return { q: col - 1 - skew(r), r };
}

export function fromAxial({ q, r }) {
  return hexId(q + skew(r) + 1, r + 1);
}

export function step(id, facing, count = 1) {
  const a = toAxial(id);
  const [dq, dr] = AXIAL[facing];
  return fromAxial({ q: a.q + dq * count, r: a.r + dr * count });
}
export const neighbor = (id, facing) => step(id, facing, 1);
export const neighbors = (id) => AXIAL.map((_, f) => neighbor(id, f));

export function distance(a, b) {
  const p = toAxial(a), q = toAxial(b);
  const dq = p.q - q.q, dr = p.r - q.r;
  return (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) / 2;
}

/** Facing from one hex to an adjacent one, or -1. */
export const facingTo = (from, to) => neighbors(from).indexOf(to);

export function onMap(map, id) {
  const { col, row } = parseHex(id);
  return col >= 1 && col <= map.cols && row >= 1 && row <= map.rows;
}

/** Is there a shortest path from a to b that avoids every blocked hex? */
export function hasClearPath(a, b, blocked) {
  if (!blocked.size) return true;
  let layer = new Set([a]);
  for (let left = distance(a, b); left > 0; left--) {
    const next = new Set();
    for (const h of layer) {
      for (const n of neighbors(h)) if (distance(n, b) === left - 1 && !blocked.has(n)) next.add(n);
    }
    layer = next;
  }
  return layer.has(b);
}

/**
 * Where `to` lies in the three-hex-wide forward field of a ship at `from`:
 * 'center', 'side', or null. The side rows begin two hexes away, as in the rulebook's diagram.
 */
export function forwardField(from, facing, to) {
  const n = distance(from, to);
  if (n === 0) return null;
  if (step(from, facing, n) === to) return 'center';
  if (n < 2) return null;
  const ahead = step(from, facing, n - 1);
  return neighbor(ahead, turnBy(facing, 1)) === to || neighbor(ahead, turnBy(facing, -1)) === to ? 'side' : null;
}

/** Centre of a hex for drawing; `size` is the centre-to-corner length. 0101 is at the origin. */
export function hexCenter(id, size) {
  const { q, r } = toAxial(id);
  return { x: size * Math.sqrt(3) * (q + r / 2), y: size * 1.5 * r };
}

export function hexCorners(id, size) {
  const c = hexCenter(id, size);
  return [0, 1, 2, 3, 4, 5].map((i) => {
    const a = (Math.PI / 180) * (60 * i - 30);
    return { x: c.x + size * Math.cos(a), y: c.y + size * Math.sin(a) };
  });
}
