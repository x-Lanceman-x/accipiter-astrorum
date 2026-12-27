// Screen geometry for the space map: pointy-top hexes, 1-based column and row,
// even rows shifted half a hex to the right (0101 upper left, 5539 lower right).
// This file is only about where things are drawn. Rules distances come from the engine.
export const COLS = 55, ROWS = 39;
export const R = 40;                       // hex radius in world units
export const W = Math.sqrt(3) * R;         // hex width
export const centre = (c, r) => ({ x: W * (c - 1 + (r % 2 === 0 ? 0.5 : 0)) + W / 2, y: 1.5 * R * (r - 1) + R });
// Hexes beyond the printed map, which only the Advanced game uses, are written as the engine writes them: '-3:10'.
export const label = (c, r) => c >= 1 && r >= 1 ? String(c).padStart(2, '0') + String(r).padStart(2, '0') : `${c}:${r}`;
export const worldSize = { w: W * (COLS + 0.5), h: 1.5 * R * (ROWS - 1) + 2 * R };
export const onMap = (c, r) => c >= 1 && c <= COLS && r >= 1 && r <= ROWS;

// `margin` is how many hexes beyond the printed map still count.
export function fromPoint(x, y, margin = 0) {
  const r0 = Math.round((y - R) / (1.5 * R)) + 1;
  let best = null, bd = Infinity;
  for (let r = r0 - 1; r <= r0 + 1; r++) {
    const c0 = Math.round((x - W / 2) / W - (r % 2 === 0 ? 0.5 : 0)) + 1;
    for (let c = c0 - 1; c <= c0 + 1; c++) {
      const p = centre(c, r), d = (p.x - x) ** 2 + (p.y - y) ** 2;
      if (d < bd) { bd = d; best = { c, r }; }
    }
  }
  return best && best.c >= 1 - margin && best.c <= COLS + margin && best.r >= 1 - margin && best.r <= ROWS + margin ? best : null;
}

export function hexPath(ctx, x, y, s = R) {
  ctx.moveTo(x, y - s);
  for (let i = 1; i < 6; i++) {
    const a = -Math.PI / 2 + i * Math.PI / 3;
    ctx.lineTo(x + s * Math.cos(a), y + s * Math.sin(a));
  }
  ctx.closePath();
}
