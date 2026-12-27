// The space map: draws the game state and plays back engine events. It never decides rules.
import { R, W, COLS, ROWS, centre, label, worldSize, fromPoint, hexPath } from './hex.js';
import { sprite, scaleOf, isStation, SPRITE_SPAN } from './ships.js';

export const parse = h => { const i = h.indexOf(':'); return i < 0 ? { c: +h.slice(0, 2), r: +h.slice(2) } : { c: +h.slice(0, i), r: +h.slice(i + 1) }; };
export const at = h => { const { c, r } = parse(h); return centre(c, r); };
const ANGLE = [0, 60, 120, 180, 240, 300].map(d => d * Math.PI / 180);   // engine facings 0 E .. 5 NE
const lerp = (a, b, t) => a + (b - a) * t;
const ease = t => t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const COLOUR = { UPF: '#8ccdf2', Sathar: '#ff7a5c' };
const SCREEN = { maskingScreen: '200,232,240', protonScreen: '255,190,90', electronScreen: '140,150,255', stasisScreen: '130,240,180' };
const BEAM = { protonBattery: '#ffbe5a', electronBattery: '#a5a0ff', disruptorCannon: '#8cf0b4' };

function rng(seed) { return () => ((seed = Math.imul(seed ^ seed >>> 15, 1 | seed) + 0x6d2b79f5 | 0) >>> 0) / 4294967296; }

function noise(seed) {
  const r = rng(seed), g = Array.from({ length: 4096 }, () => r());
  const v = (x, y) => g[((x & 63) + (y & 63) * 64)];
  const s = t => t * t * (3 - 2 * t);
  const n = (x, y) => {
    const X = Math.floor(x), Y = Math.floor(y), a = s(x - X), b = s(y - Y);
    return lerp(lerp(v(X, Y), v(X + 1, Y), a), lerp(v(X, Y + 1), v(X + 1, Y + 1), a), b);
  };
  return (x, y) => n(x, y) * 0.5 + n(x * 2.1 + 9, y * 2.1) * 0.27 + n(x * 4.3, y * 4.3 + 5) * 0.15 + n(x * 9, y * 9) * 0.08;
}

export function planetSprite(px = 420) {
  const cv = document.createElement('canvas'); cv.width = cv.height = px;
  const c = cv.getContext('2d'), im = c.createImageData(px, px), f = noise(77), rad = px * 0.36, m = px / 2;
  const pal = [[24, 58, 84], [38, 92, 112], [148, 118, 78], [196, 158, 104], [226, 206, 170]];
  for (let y = 0; y < px; y++) for (let x = 0; x < px; x++) {
    const dx = (x - m) / rad, dy = (y - m) / rad, d = dx * dx + dy * dy, i = (y * px + x) * 4;
    if (d > 1.03) continue;
    const z = Math.sqrt(Math.max(0, 1 - d)), k = 1 / (0.55 + z);
    const h = f(dx * k * 3 + 20, dy * k * 3.6 + 20), t = Math.max(0, Math.min(3.999, (h - 0.3) * 9));
    const a = pal[Math.floor(t)], b = pal[Math.floor(t) + 1], u = t % 1;
    const cloud = Math.max(0, f(dx * k * 2.4 + 40 + h, dy * k * 6 + 3) - 0.53) * 4.5;
    const lit = Math.max(0.035, (-dx * 0.62 - dy * 0.52 + z * 0.6)), rim = (1 - z) ** 3 * Math.max(0, lit) * 150;
    for (let q = 0; q < 3; q++) im.data[i + q] = Math.min(255, lerp(lerp(a[q], b[q], u), 240, Math.min(0.85, cloud)) * lit * 1.15 + rim * [0.5, 0.8, 1][q]);
    im.data[i + 3] = Math.max(0, Math.min(1, (1.02 - Math.sqrt(d)) * 40)) * 255;
  }
  const body = document.createElement('canvas'); body.width = body.height = px; body.getContext('2d').putImageData(im, 0, 0);
  const g = c.createRadialGradient(m - 6, m - 6, rad * 0.9, m - 6, m - 6, rad * 1.36);
  g.addColorStop(0, 'rgba(120,200,235,.55)'); g.addColorStop(0.35, 'rgba(90,170,215,.16)'); g.addColorStop(1, 'rgba(80,160,210,0)');
  c.fillStyle = g; c.fillRect(0, 0, px, px); c.drawImage(body, 0, 0);
  return cv;
}

function skySprite() {
  const w = 1024, h = 640, cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const c = cv.getContext('2d'), s = document.createElement('canvas'); s.width = w / 4; s.height = h / 4;
  const k = s.getContext('2d'), im = k.createImageData(s.width, s.height), f = noise(12), r = rng(5);
  for (let y = 0; y < s.height; y++) for (let x = 0; x < s.width; x++) {
    const a = f(x / 46, y / 46), b = f(x / 30 + 30, y / 30 + 8), n = Math.max(0, a - 0.46) * 2.2, i = (y * s.width + x) * 4;
    im.data[i] = 7 + n * 66 * b; im.data[i + 1] = 8 + n * 34 * a; im.data[i + 2] = 13 + n * 62 * (1.15 - b); im.data[i + 3] = 255;
  }
  k.putImageData(im, 0, 0); c.imageSmoothingQuality = 'high'; c.drawImage(s, 0, 0, w, h);
  return cv;
}
const STARS = (() => { const r = rng(99); return Array.from({ length: 900 }, () => ({ x: r(), y: r(), z: 0.15 + r() * 0.5, s: 0.4 + r() ** 5 * 1.7, a: 0.25 + r() * 0.7, h: r() })); })();

export class MapView {
  constructor(canvas) {
    this.cv = canvas; this.c = canvas.getContext('2d');
    this.cam = { x: worldSize.w / 2, y: worldSize.h / 2, k: 0.4 };
    this.state = null; this.fx = []; this.pose = {}; this.marks = {}; this.selected = null; this.speed = 1;
    this.inset = { l: 0, t: 0, r: 0, b: 0 };
    this.planet = planetSprite(); this.sky = skySprite();
    this.margin = 0;   // hexes beyond the printed map that ships may use: only in the Advanced game
    const g = this.grid = new Path2D();
    for (let r = 1; r <= ROWS; r++) for (let c = 1; c <= COLS; c++) { const p = centre(c, r); hexPath(g, p.x, p.y); }
    this.resize = new ResizeObserver(() => this.size()); this.resize.observe(canvas); this.size(); this.input();
    const loop = t => { this.now = t; if (this.dirty || this.fx.length) { this.dirty = false; this.draw(t); } requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }
  size() {
    const d = this.dpr = Math.min(2, devicePixelRatio || 1), b = this.cv.getBoundingClientRect();
    this.w = b.width; this.h = b.height; this.cv.width = b.width * d; this.cv.height = b.height * d; this.redraw();
    if (!this.placed && this.w) this.fit();
  }
  redraw() { this.dirty = true; }
  set(state, margin = this.margin) {
    this.state = state; this.pose = {}; this.margin = state ? margin : 0; this.redraw();
    if (this.margin && this.outer?.margin !== this.margin) {
      const g = new Path2D(), m = this.margin; this.outer = { margin: m, grid: g };
      for (let r = 1 - m; r <= ROWS + m; r++) for (let c = 1 - m; c <= COLS + m; c++) if (r < 1 || r > ROWS || c < 1 || c > COLS) { const p = centre(c, r); hexPath(g, p.x, p.y); }
    }
  }

  // ---- camera
  wholeMap() { const i = this.inset; return Math.min((this.w - i.l - i.r) / worldSize.w, (this.h - i.t - i.b) / worldSize.h) * 0.94; }
  minZoom() { return this.wholeMap() * (this.margin ? 0.7 : 1); }
  fit() { this.look({ x: worldSize.w / 2, y: worldSize.h / 2, k: this.wholeMap() }); }
  mid() { const i = this.inset; return { x: (this.w + i.l - i.r) / 2, y: (this.h + i.t - i.b) / 2 }; }
  look({ x = this.cam.x, y = this.cam.y, k = this.cam.k }) {
    k = Math.max(this.minZoom(), Math.min(2.4, k));
    const mx = this.margin * W, my = this.margin * 1.5 * R;
    this.cam = { x: Math.max(-mx, Math.min(worldSize.w + mx, x)), y: Math.max(-my, Math.min(worldSize.h + my, y)), k }; this.redraw();
  }
  // Moves the camera so that all the hexes show, without zooming in past a readable size.
  frame(hexes, animate = true) {
    const ps = hexes.filter(Boolean).map(at); if (!ps.length) return Promise.resolve();
    const i = this.inset, xs = ps.map(p => p.x), ys = ps.map(p => p.y), a = Math.min(...xs), b = Math.max(...xs), t = Math.min(...ys), u = Math.max(...ys);
    const k = Math.max(this.minZoom(), Math.min(1.15, (this.w - i.l - i.r) / (b - a + 7 * R), (this.h - i.t - i.b) / (u - t + 7 * R)));
    const to = { x: (a + b) / 2, y: (t + u) / 2, k }, from = { ...this.cam };
    if (!animate || still()) { this.look(to); return Promise.resolve(); }
    return this.play(420, q => { const e = ease(q); this.look({ x: lerp(from.x, to.x, e), y: lerp(from.y, to.y, e), k: from.k * (to.k / from.k) ** e }); });
  }
  toWorld(px, py) { const m = this.mid(); return { x: (px - m.x) / this.cam.k + this.cam.x, y: (py - m.y) / this.cam.k + this.cam.y }; }
  toScreen(p) { const m = this.mid(); return { x: (p.x - this.cam.x) * this.cam.k + m.x, y: (p.y - this.cam.y) * this.cam.k + m.y }; }
  zoomAt(px, py, f) {
    const a = this.toWorld(px, py); this.look({ k: this.cam.k * f });
    const b = this.toWorld(px, py); this.look({ x: this.cam.x + a.x - b.x, y: this.cam.y + a.y - b.y });
  }
  input() {
    const pts = new Map(); let moved = 0, span = 0;
    const pos = e => { const b = this.cv.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top }; };
    this.cv.addEventListener('pointerdown', e => { this.cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, pos(e)); if (pts.size === 1) moved = 0; span = 0; });
    this.cv.addEventListener('pointermove', e => {
      const p = pos(e), old = pts.get(e.pointerId);
      if (!old) { const w = this.toWorld(p.x, p.y), h = fromPoint(w.x, w.y, this.margin); this.onHover?.(h ? label(h.c, h.r) : null, p); return; }
      pts.set(e.pointerId, p);
      if (pts.size === 2) {
        const [a, b] = [...pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
        if (span) this.zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, d / span); span = d; moved = 99; return;
      }
      moved += Math.hypot(p.x - old.x, p.y - old.y);
      if (moved > 6) this.look({ x: this.cam.x - (p.x - old.x) / this.cam.k, y: this.cam.y - (p.y - old.y) / this.cam.k });
    });
    const up = e => {
      const p = pts.get(e.pointerId); pts.delete(e.pointerId); if (!p || pts.size || moved > 6 || e.type === 'pointercancel') return;
      const w = this.toWorld(p.x, p.y), h = fromPoint(w.x, w.y, this.margin); if (h) this.onTap?.(label(h.c, h.r), this.pick(p));
    };
    this.cv.addEventListener('pointerup', up); this.cv.addEventListener('pointercancel', up);
    this.cv.addEventListener('wheel', e => { e.preventDefault(); const p = pos(e); this.zoomAt(p.x, p.y, Math.exp(-e.deltaY * 0.0016)); }, { passive: false });
  }
  // The ship under a screen point, or null.
  pick(p) {
    let best = null, bd = Infinity;
    for (const s of this.live().filter(q => !inside(q))) {
      const q = this.toScreen(this.where(s)), d = Math.hypot(q.x - p.x, q.y - p.y), r = Math.max(22, this.shipSize(s) * this.cam.k * 0.45);
      if (d < r && d < bd) { bd = d; best = s.id; }
    }
    return best;
  }

  // ---- where things are
  live() { return this.state ? Object.values(this.state.ships).filter(s => s.status === 'active' || this.pose[s.id]?.ghost) : []; }
  shipSize(s) { return Math.max(scaleOf(s.cls) * R * SPRITE_SPAN, 34 / this.cam.k); }
  // Ships sharing a hex are fanned out so that each can be seen and tapped.
  where(s) {
    const o = this.pose[s.id]; if (o?.x != null) return o;
    const p = at(o?.hex || s.hex), face = ANGLE[o?.facing ?? s.facing ?? 0];
    if (inside(s)) return { ...p, a: face };
    const same = this.live().filter(q => !inside(q) && (this.pose[q.id]?.hex || q.hex) === (o?.hex || s.hex) && this.pose[q.id]?.x == null);
    if (same.length > 1 && !isStation(s.cls)) {
      const base = same.some(q => isStation(q.cls)), others = same.filter(q => !isStation(q.cls)), i = others.indexOf(s), n = others.length;
      const d = Math.max(R * (base ? 0.72 : 0.42), 17 / this.cam.k), a = Math.PI / 2 + (i - (n - 1) / 2) * (base ? 1.9 : Math.PI * 2 / n);
      if (base || n > 1) return { x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d, a: face, tight: true };
    }
    return { ...p, a: face };
  }

  // ---- drawing
  draw(t) {
    const { c, cam, dpr } = this, m = this.mid();
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    const sk = Math.max(this.w / 1024, this.h / 640) * 1.15;
    c.drawImage(this.sky, (this.w - 1024 * sk) / 2 - (cam.x / worldSize.w - 0.5) * 50, (this.h - 640 * sk) / 2 - (cam.y / worldSize.h - 0.5) * 50, 1024 * sk, 640 * sk);
    for (const s of STARS) {
      const x = ((s.x * 1600 - cam.x * s.z * 0.25) % 1600 + 1600) % 1600 / 1600 * (this.w + 8), y = ((s.y * 1000 - cam.y * s.z * 0.25) % 1000 + 1000) % 1000 / 1000 * (this.h + 8);
      c.globalAlpha = s.a; c.fillStyle = s.h > 0.86 ? '#ffd9b8' : s.h < 0.14 ? '#b9dcff' : '#fff'; c.beginPath(); c.arc(x, y, s.s, 0, 7); c.fill();
    }
    c.globalAlpha = 1;
    c.translate(m.x, m.y); c.scale(cam.k, cam.k); c.translate(-cam.x, -cam.y);
    const px = 1 / cam.k;
    c.strokeStyle = `rgba(222,226,214,${Math.min(0.36, 0.2 + cam.k * 0.13)})`; c.lineWidth = Math.max(px * 0.7, 1); c.stroke(this.grid);
    if (this.margin) this.beyond(c, px);
    if (cam.k > 0.62) this.numbers(c);
    const st = this.state;
    if (st) {
      this.marksUnder(c, px);
      for (const p of st.planets) { const q = at(p.hex); c.drawImage(this.planet, q.x - R * 1.32, q.y - R * 1.32, R * 2.64, R * 2.64); }
      this.trails(c, px);
      this.ordnance(c, px);
      this.plot(c, px);
      const list = this.live().filter(s => !inside(s) || this.pose[s.id]?.ghost).sort((a, b) => isStation(b.cls) - isStation(a.cls));
      for (const s of list) this.ship(c, s, px, t);
      for (const p of st.planets) this.text(c, p.name, at(p.hex).x, at(p.hex).y - R - 5 * px, px, '#c9cfc6', 12);
    }
    this.fx = this.fx.filter(f => { const q = Math.max(0, Math.min(1, (t - f.t0) / f.ms)); c.save(); f.fn(q, c, px); c.restore(); if (q >= 1) f.done?.(); return q < 1; });
    if (this.fx.length === 0) this.dirty = false;
  }
  // The space beyond the printed map, fainter, with a line where the map ends.
  beyond(c, px) {
    const a = this.toWorld(0, 0), b = this.toWorld(this.w, this.h); if (a.x > 0 && a.y > 0 && b.x < worldSize.w && b.y < worldSize.h) return;
    c.strokeStyle = 'rgba(222,226,214,.09)'; c.lineWidth = Math.max(px * 0.7, 1); c.stroke(this.outer.grid);
    c.strokeStyle = 'rgba(255,226,120,.4)'; c.lineWidth = 1.5 * px; c.setLineDash([8 * px, 6 * px]); c.strokeRect(0, 0, worldSize.w, worldSize.h); c.setLineDash([]);
  }
  // Mines and seekers. The state holds only those this player may know about.
  ordnance(c, px) {
    const o = this.state.data?.adv, col = side => COLOUR[this.sideName({ side })];
    for (const m of o?.mines || []) this.mine(c, at(m.hex), col(m.side), px);
    for (const s of o?.seekers || []) if (!this.pose[s.id]) this.dart(c, at(s.hex), 0, col(s.side), px, s.active);
    for (const d of this.marks.drops || []) { const p = at(d.hex); if (d.kind === 'mine') this.mine(c, p, '#ffe278', px); else this.dart(c, p, 0, '#ffe278', px, false); }
  }
  mine(c, p, col, px) {
    const r = Math.max(4.2, 2.4 * px), d = R * 0.34; c.fillStyle = 'rgba(8,9,13,.8)'; c.strokeStyle = col; c.lineWidth = Math.max(1.6, 1.1 * px); c.beginPath();
    for (const a of [-Math.PI / 2, Math.PI / 6, Math.PI * 5 / 6]) { const x = p.x + Math.cos(a) * d, y = p.y + Math.sin(a) * d; c.moveTo(x + r, y); c.arc(x, y, r, 0, 7); for (let i = 0; i < 4; i++) { const b = i * Math.PI / 2 + Math.PI / 4; c.moveTo(x + Math.cos(b) * r, y + Math.sin(b) * r); c.lineTo(x + Math.cos(b) * r * 1.7, y + Math.sin(b) * r * 1.7); } }
    c.fill(); c.stroke();
  }
  // A seeker missile: an outline while it waits, solid once it flies.
  dart(c, p, a, col, px, solid) {
    const z = Math.max(R * 0.42, 9 * px); c.save(); c.translate(p.x, p.y); c.rotate(a); c.beginPath(); c.moveTo(z, 0); c.lineTo(-z * 0.4, z * 0.32); c.lineTo(-z * 0.9, z * 0.66); c.lineTo(-z * 0.62, 0); c.lineTo(-z * 0.9, -z * 0.66); c.lineTo(-z * 0.4, -z * 0.32); c.closePath();
    c.fillStyle = solid ? col : 'rgba(8,9,13,.8)'; c.fill(); c.strokeStyle = solid ? '#fff' : col; c.lineWidth = 1.6 * px; c.stroke(); c.restore();
  }
  async moveSeeker(id, hexes, side) {
    const pts = hexes.map(at), n = pts.length - 1; if (n < 1) return; this.pose[id] = {};
    await this.play(Math.min(1400, 300 + n * 100), (q, c, px) => {
      const u = n * ease(q), i = Math.min(n - 1, Math.floor(u)), a = pts[i], b = pts[i + 1], p = { x: lerp(a.x, b.x, u - i), y: lerp(a.y, b.y, u - i) };
      c.globalAlpha = 0.5; this.line(c, [...pts.slice(0, i + 1), p], COLOUR[side], 2.5 * px); c.globalAlpha = 1; this.dart(c, p, Math.atan2(b.y - a.y, b.x - a.x), COLOUR[side], px, true);
    });
    delete this.pose[id];
  }
  numbers(c) {
    const a = this.toWorld(0, 0), b = this.toWorld(this.w, this.h);
    c.font = '500 9.5px Saira, sans-serif'; c.textAlign = 'center'; c.fillStyle = 'rgba(222,226,214,.42)';
    for (let r = Math.max(1, Math.floor(a.y / (1.5 * R))); r <= Math.min(ROWS, Math.ceil(b.y / (1.5 * R)) + 1); r++)
      for (let k = Math.max(1, Math.floor(a.x / W)); k <= Math.min(COLS, Math.ceil(b.x / W) + 1); k++) { const p = centre(k, r); c.fillText(label(k, r), p.x, p.y - R * 0.62); }
  }
  fillHexes(c, hexes, fill, stroke, px, w = 1.5) {
    if (!hexes?.length) return; c.beginPath();
    for (const h of hexes) { const p = at(h); hexPath(c, p.x, p.y, R * 0.93); }
    if (fill) { c.fillStyle = fill; c.fill(); } if (stroke) { c.strokeStyle = stroke; c.lineWidth = w * px; c.stroke(); }
  }
  marksUnder(c, px) {
    const k = this.marks;
    this.fillHexes(c, k.arc, 'rgba(255,226,120,.10)', null, px);
    this.fillHexes(c, k.reach, 'rgba(140,205,242,.17)', 'rgba(140,205,242,.4)', px, 1);
    this.fillHexes(c, k.choose, 'rgba(255,226,120,.16)', 'rgba(255,226,120,.85)', px, 1.5);
    this.fillHexes(c, k.hover ? [k.hover] : null, null, 'rgba(255,255,255,.75)', px, 1.5);
  }
  line(c, pts, col, w, dash) {
    if (pts.length < 2) return; c.beginPath(); pts.forEach((p, i) => i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y));
    c.strokeStyle = col; c.lineWidth = w; c.lineJoin = c.lineCap = 'round'; c.setLineDash(dash || []); c.stroke(); c.setLineDash([]);
  }
  trails(c, px) {
    for (const s of this.live()) {
      if (this.pose[s.id] || !(s.path?.length > 1)) continue;
      const col = COLOUR[this.sideName(s)];
      c.globalAlpha = s.id === this.selected ? 0.75 : 0.36; this.line(c, s.path.map(p => at(p.hex)), col, 2 * px, [5 * px, 5 * px]); c.globalAlpha = 1;
    }
  }
  // Orders drawn but not yet carried out: { shipId: { path:[{hex,facing}] } }
  plot(c, px) {
    for (const [id, p] of Object.entries(this.marks.plots || {})) {
      const s = this.state.ships[id], end = p.path[p.path.length - 1]; if (!end) continue;
      const on = id === this.selected, col = on ? '#ffe278' : '#d9d2a8';
      c.globalAlpha = on ? 1 : 0.55; this.line(c, p.path.map(q => at(q.hex)), col, 3 * px);
      for (const q of p.path.slice(1)) { const a = at(q.hex); c.beginPath(); c.arc(a.x, a.y, 3.2 * px, 0, 7); c.fillStyle = col; c.fill(); }
      c.globalAlpha = on ? 0.8 : 0.45; const e = at(end.hex), z = this.shipSize(s);
      c.save(); c.translate(e.x, e.y); c.rotate(ANGLE[end.facing]); c.drawImage(sprite(this.sideName(s), s.cls), -z / 2, -z / 2, z, z);
      c.beginPath(); c.moveTo(z * 0.62, 0); c.lineTo(z * 0.48, -z * 0.1); c.lineTo(z * 0.48, z * 0.1); c.fillStyle = col; c.fill();
      c.restore(); c.globalAlpha = 1;
    }
  }
  sideName(s) { return this.state.sides[s.side].name.startsWith('Sathar') ? 'Sathar' : 'UPF'; }
  ship(c, s, px, t) {
    const p = this.where(s), side = this.sideName(s), col = COLOUR[side], station = isStation(s.cls), z = this.shipSize(s) * (p.tight ? 0.8 : 1);
    c.save(); c.globalAlpha = p.alpha ?? 1; c.translate(p.x, p.y);
    if (s.screen && !p.ghost) {
      const g = c.createRadialGradient(0, 0, z * 0.1, 0, 0, z * 0.6);
      const tint = SCREEN[s.screen.type] || SCREEN.maskingScreen;
      g.addColorStop(0, `rgba(${tint},.12)`); g.addColorStop(0.7, `rgba(${tint},.34)`); g.addColorStop(1, `rgba(${tint},0)`);
      c.fillStyle = g; c.beginPath(); c.arc(0, 0, z * 0.6, 0, 7); c.fill();
    }
    if (s.id === this.selected || this.marks.targets?.includes(s.id)) {
      const tg = s.id !== this.selected; c.beginPath(); c.arc(0, 0, z * 0.5 + 3 * px, 0, 7);
      c.strokeStyle = tg ? '#ff7a5c' : '#ffe278'; c.lineWidth = (s.id === this.marks.target ? 4 : 2) * px; if (tg) c.setLineDash([6 * px, 4 * px]); c.stroke(); c.setLineDash([]);
    }
    c.save(); c.rotate(station ? 0 : p.a); c.imageSmoothingQuality = 'high'; c.drawImage(sprite(side, s.cls), -z / 2, -z / 2, z, z); c.restore();
    if (!p.ghost) {
      const w = 34 * px, y = z * 0.44 + 3 * px, f = Math.max(0, s.hull / s.maxHull);
      c.fillStyle = 'rgba(8,9,13,.85)'; c.fillRect(-w / 2 - px, y - px, w + 2 * px, 6 * px);
      c.fillStyle = f > 0.5 ? col : f > 0.25 ? '#ffe278' : '#fff'; c.fillRect(-w / 2, y, w * f, 4 * px);
      const deck = this.live().filter(q => inside(q) && q.docked.host === s.id).length;
      if (named(this, s, p)) this.text(c, s.name.replace(/^(UPFS|UPFB|SAV) /, '') + (deck ? ` +${deck}` : ''), 0, station && guests(this, s) ? -z * 0.44 : y + 17 * px, px, col, 12);
    }
    c.restore();
  }
  text(c, str, x, y, px, col, size) {
    c.font = `600 ${size * px}px Saira, sans-serif`; c.textAlign = 'center'; c.lineWidth = 3.5 * px; c.lineJoin = 'round';
    c.strokeStyle = 'rgba(8,9,13,.8)'; c.strokeText(str, x, y); c.fillStyle = col; c.fillText(str, x, y);
  }

  // ---- animation
  play(ms, fn) {
    return new Promise(done => {
      ms = still() ? Math.min(ms, 1) : ms / this.speed;
      this.fx.push({ t0: performance.now(), ms: Math.max(1, ms), fn, done });
      if (document.hidden) { this.draw(performance.now() + ms + 1); }
    });
  }
  async moveShip(id, path) {
    if (path.length < 1) return; const pts = path.map(p => at(p.hex)), n = pts.length - 1;
    await this.play(n ? Math.min(1500, 260 + n * 110) : 220, q => {
      const u = n * ease(q), i = Math.min(n - 1, Math.floor(u)), f = u - i, a = pts[Math.max(0, i)], b = pts[Math.max(0, i) + 1] || a;
      let fa = ANGLE[path[Math.max(0, i)].facing], fb = ANGLE[(path[Math.max(0, i) + 1] || path[path.length - 1]).facing];
      if (fb - fa > Math.PI) fa += 2 * Math.PI; if (fa - fb > Math.PI) fb += 2 * Math.PI;
      this.pose[id] = { x: lerp(a.x, b.x, f), y: lerp(a.y, b.y, f), a: lerp(fa, fb, Math.max(0, f * 2 - 1)) };
    });
    this.pose[id] = { hex: path[path.length - 1].hex, facing: path[path.length - 1].facing };
  }
  async shot({ from, to, weapon, hit, side }) {
    const a = this.point(from), b = this.point(to), laser = /laser/i.test(weapon) || weapon in BEAM, col = BEAM[weapon] || (side === 'Sathar' ? '#ff8f5e' : '#a8e6ff');
    const miss = hit ? { x: 0, y: 0 } : { x: (Math.random() < 0.5 ? -1 : 1) * R * 0.55, y: R * 0.5 }, e = { x: b.x + miss.x, y: b.y + miss.y };
    if (laser) {
      const L = hit ? 1 : 1.25, q2 = { x: a.x + (e.x - a.x) * L, y: a.y + (e.y - a.y) * L }, w = /cannon/i.test(weapon) ? 6 : 3.4;
      await this.play(520, (q, c, px) => {
        const f = Math.min(1, q * 4), k = 1 - Math.max(0, q - 0.4) / 0.6, p = [a, { x: lerp(a.x, q2.x, f), y: lerp(a.y, q2.y, f) }];
        c.globalAlpha = k * 0.35; this.line(c, p, col, w * 2.6 * px); c.globalAlpha = k; this.line(c, p, col, w * px); this.line(c, p, '#fff', w * 0.35 * px);
      });
    } else {
      const many = /battery/i.test(weapon) ? 5 : 1, ms = 420 + Math.hypot(a.x - e.x, a.y - e.y) * 1.6, d = Math.atan2(e.y - a.y, e.x - a.x);
      await this.play(ms, (q, c, px) => {
        for (let i = 0; i < many; i++) {
          const off = (i - (many - 1) / 2) * 7 * Math.sin(Math.PI * q), u = Math.max(0, Math.min(1, q * 1.12 - i * 0.02)) ** 1.5;
          const at2 = v => ({ x: lerp(a.x, e.x, v) - Math.sin(d) * off, y: lerp(a.y, e.y, v) + Math.cos(d) * off }), h = at2(u);
          c.globalAlpha = 0.55; this.line(c, [at2(Math.max(0, u - 0.22)), h], col, 3 * px); c.globalAlpha = 1;
          c.beginPath(); c.arc(h.x, h.y, (many > 1 ? 2.6 : 4.5) * px, 0, 7); c.fillStyle = '#fff'; c.fill();
        }
      });
    }
    if (hit) this.burst(b, 0.6);
  }
  at(hex) { return at(hex); }
  point(ref) { if (typeof ref === 'string') return at(ref); const s = this.state.ships[ref.ship]; return ref.hex && ref.hex !== s.hex ? at(ref.hex) : this.where(s); }
  burst(p, size, ms = 650) {
    const bits = Array.from({ length: 16 * size + 6 | 0 }, () => ({ a: Math.random() * 7, v: 0.4 + Math.random() * 0.9 }));
    return this.play(ms, (q, c, px) => {
      const r = Math.max(R, 26 * px) * size * (0.4 + q), g = c.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
      g.addColorStop(0, `rgba(255,250,225,${1 - q})`); g.addColorStop(0.4, `rgba(255,170,80,${0.8 * (1 - q)})`); g.addColorStop(1, 'rgba(255,90,40,0)');
      c.fillStyle = g; c.beginPath(); c.arc(p.x, p.y, r, 0, 7); c.fill(); c.globalAlpha = 1 - q; c.fillStyle = '#ffd9a0';
      for (const b of bits) { const d = r * 1.5 * b.v * Math.sqrt(q); c.beginPath(); c.arc(p.x + Math.cos(b.a) * d, p.y + Math.sin(b.a) * d, 1.7 * px, 0, 7); c.fill(); }
    });
  }
  floatText(ref, str, col) {
    const p = this.point(ref);
    this.play(1300, (q, c, px) => { c.globalAlpha = 1 - q ** 3; this.text(c, str, p.x, p.y - (26 + 26 * q) * px, px, col, 17); });
  }
  async explode(id) {
    const p = this.point({ ship: id }), z = 2.2;
    this.pose[id] = { ...p, ghost: true, alpha: 1 };
    this.burst(p, z, 1300);
    await this.play(700, q => { if (this.pose[id]) this.pose[id].alpha = 1 - q; });
    delete this.pose[id];
  }
}
// Fighters aboard a base are not drawn; the base's name carries their number, as in "Infamous +5".
const inside = s => !!s.docked && s.cls === 'fighter';
const guests = (v, s) => v.live().filter(q => q.docked?.host === s.id && !inside(q)).length;
// Ships crowded into one hex are named only when there is room, or when selected.
const named = (v, s, p) => !p.tight || v.cam.k > 1.05 || s.id === v.selected || v.live().filter(q => q.hex === s.hex && !isStation(q.cls) && !inside(q)).length === 1;
