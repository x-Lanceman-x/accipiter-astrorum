// Original top-down ship art, drawn in code. Every ship points right (bow at +x)
// inside a box from -1 to 1. sprite() caches a finished picture for each kind.
const LIVERY = {
  UPF: { hi: '#f4f7f8', mid: '#b3c2cb', lo: '#4f6170', dark: '#26333d', trim: '#3f8fc4', glass: '#c9f0ff', burn: '#8fd8ff' },
  Sathar: { hi: '#e6b9a2', mid: '#a24a42', lo: '#571f2b', dark: '#290d18', trim: '#e2583e', glass: '#ffe08a', burn: '#ff9a5c' },
};

// Closed shape from its upper outline (bow to stern), mirrored across the keel.
function sym(c, pts, round = false) {
  const all = [...pts, ...pts.slice().reverse().map(([x, y]) => [x, -y])];
  c.beginPath();
  if (!round) { all.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); return; }
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const n = all.length, s = mid(all[n - 1], all[0]);
  c.moveTo(...s);
  all.forEach((p, i) => c.quadraticCurveTo(...p, ...mid(p, all[(i + 1) % n])));
  c.closePath();
}
const grad = (c, L, h) => {
  const g = c.createLinearGradient(0, -h, 0, h);
  g.addColorStop(0, L.hi); g.addColorStop(0.38, L.mid); g.addColorStop(1, L.lo);
  return g;
};
function plate(c, L, pts, h, round) {
  sym(c, pts, round);
  c.fillStyle = grad(c, L, h); c.fill();
  c.lineWidth = 0.018; c.strokeStyle = L.dark; c.stroke();
}
function box(c, L, x, y, w, h, fill) {
  for (const s of [1, -1]) {
    c.beginPath(); c.roundRect(x, s * y - h / 2, w, h, Math.min(w, h) * 0.35);
    c.fillStyle = fill || (s > 0 ? L.lo : L.mid); c.fill();
    c.lineWidth = 0.014; c.strokeStyle = L.dark; c.stroke();
  }
}
const dot = (c, x, y, r, f) => { c.beginPath(); c.arc(x, y, r, 0, 7); c.fillStyle = f; c.fill(); };
function engines(c, L, list) {
  for (const [x, y, r] of list) {
    c.beginPath(); c.roundRect(x - r * 1.6, y - r, r * 1.9, r * 2, r * 0.4); c.fillStyle = L.dark; c.fill();
    const g = c.createRadialGradient(x - r * 1.7, y, 0, x - r * 1.7, y, r * 1.5);
    g.addColorStop(0, '#fff'); g.addColorStop(0.35, L.burn); g.addColorStop(1, L.burn + '00');
    c.fillStyle = g; c.beginPath(); c.ellipse(x - r * 1.7, y, r * 1.5, r * 1.1, 0, 0, 7); c.fill();
  }
}
function lines(c, L, segs, w = 0.012, col = L.dark) {
  c.strokeStyle = col; c.lineWidth = w; c.beginPath();
  for (const [a, b, d, e] of segs) for (const s of [1, -1]) { c.moveTo(a, b * s); c.lineTo(d, e * s); }
  c.stroke();
}

const DRAW = {
  UPF: {
    fighter(c, L) {
      engines(c, L, [[-0.5, 0.13, 0.09], [-0.5, -0.13, 0.09]]);
      plate(c, L, [[0.1, 0.12], [-0.35, 0.62], [-0.62, 0.62], [-0.5, 0.1]], 0.6);
      plate(c, L, [[0.8, 0.02], [0.2, 0.15], [-0.55, 0.13]], 0.16);
      dot(c, 0.22, 0, 0.075, L.glass);
    },
    'assault-scout'(c, L) {
      engines(c, L, [[-0.68, 0.24, 0.1], [-0.68, -0.24, 0.1], [-0.72, 0, 0.09]]);
      plate(c, L, [[0.2, 0.1], [-0.2, 0.5], [-0.72, 0.66], [-0.6, 0.2]], 0.6);
      box(c, L, -0.7, 0.24, 0.62, 0.15);
      box(c, L, -0.5, 0.58, 0.5, 0.045, L.trim);
      plate(c, L, [[0.92, 0.015], [0.45, 0.12], [-0.1, 0.17], [-0.7, 0.13]], 0.18);
      lines(c, L, [[0.1, 0.06, -0.6, 0.06]]);
      sym(c, [[0.52, 0.02], [0.36, 0.065], [0.18, 0.05]], true); c.fillStyle = L.glass; c.fill();
    },
    frigate(c, L) {
      engines(c, L, [[-0.78, 0.33, 0.1], [-0.78, -0.33, 0.1], [-0.84, 0, 0.12]]);
      plate(c, L, [[-0.1, 0.1], [-0.35, 0.36], [-0.7, 0.36], [-0.6, 0.1]], 0.4);
      box(c, L, -0.84, 0.34, 0.62, 0.17);
      box(c, L, -0.7, 0.34, 0.3, 0.05, L.trim);
      plate(c, L, [[0.98, 0.03], [0.72, 0.13], [0.42, 0.14], [0.3, 0.08], [0.05, 0.1], [-0.1, 0.19], [-0.8, 0.19], [-0.86, 0.12]], 0.2);
      lines(c, L, [[-0.05, 0.1, -0.78, 0.1], [0.42, 0.09, 0.72, 0.08], [-0.3, 0.19, -0.3, 0], [-0.55, 0.19, -0.55, 0]]);
      box(c, L, 0.05, 0.13, 0.12, 0.07, L.dark);
      dot(c, -0.18, 0, 0.085, L.mid); dot(c, -0.18, 0, 0.05, L.dark);
      sym(c, [[0.88, 0.02], [0.72, 0.06], [0.58, 0.05]], true); c.fillStyle = L.glass; c.fill();
      c.fillStyle = L.dark; c.fillRect(0.9, -0.014, 0.1, 0.028);
    },
    destroyer(c, L) { this.frigate(c, L); box(c, L, -0.2, 0.3, 0.4, 0.1); },
    'light-cruiser'(c, L) {
      engines(c, L, [[-0.84, 0.3, 0.11], [-0.84, -0.3, 0.11], [-0.9, 0, 0.12]]);
      plate(c, L, [[0.2, 0.14], [-0.05, 0.42], [-0.55, 0.46], [-0.62, 0.18]], 0.46);
      box(c, L, -0.88, 0.31, 0.5, 0.18);
      plate(c, L, [[1, 0.04], [0.8, 0.17], [0.52, 0.18], [0.38, 0.1], [0.12, 0.13], [0, 0.22], [-0.9, 0.2]], 0.22);
      lines(c, L, [[0.4, 0.07, -0.86, 0.1], [-0.35, 0.2, -0.35, 0]]);
      dot(c, -0.1, 0, 0.08, L.mid); dot(c, -0.1, 0, 0.045, L.dark);
      sym(c, [[0.88, 0.02], [0.74, 0.07], [0.6, 0.06]], true); c.fillStyle = L.glass; c.fill(); box(c, L, -0.4, 0.36, 0.3, 0.05, L.trim);
    },
    minelayer(c, L) {
      engines(c, L, [[-0.82, 0.22, 0.11], [-0.82, -0.22, 0.11]]);
      box(c, L, -0.72, 0.4, 0.95, 0.2);
      for (const x of [-0.6, -0.36, -0.12, 0.08]) for (const s of [1, -1]) { dot(c, x, 0.4 * s, 0.068, L.dark); dot(c, x, 0.4 * s, 0.04, L.trim); }
      plate(c, L, [[0.9, 0.08], [0.72, 0.22], [0.35, 0.24], [0.2, 0.3], [-0.85, 0.3], [-0.88, 0.1]], 0.3);
      lines(c, L, [[0.2, 0.16, -0.8, 0.16], [0.2, 0.3, 0.2, 0], [-0.3, 0.3, -0.3, 0]]);
      sym(c, [[0.8, 0.03], [0.66, 0.09], [0.52, 0.08]], true); c.fillStyle = L.glass; c.fill();
    },
    freighter(c, L) {
      engines(c, L, [[-0.9, 0.2, 0.13], [-0.9, -0.2, 0.13]]);
      c.fillStyle = L.dark; c.fillRect(-0.85, -0.06, 1.6, 0.12);
      for (const x of [-0.72, -0.3, 0.12]) { box(c, L, x, 0.21, 0.38, 0.34); lines(c, L, [[x + 0.13, 0.05, x + 0.13, 0.37], [x + 0.25, 0.05, x + 0.25, 0.37]]); }
      plate(c, L, [[0.96, 0.08], [0.86, 0.2], [0.56, 0.22], [0.54, 0.06]], 0.22);
      box(c, L, -0.72, 0.36, 1.2, 0.035, L.trim); sym(c, [[0.9, 0.03], [0.8, 0.12], [0.72, 0.1]], true); c.fillStyle = L.glass; c.fill();
    },
    battleship(c, L) {
      engines(c, L, [[-0.86, 0.42, 0.1], [-0.86, -0.42, 0.1], [-0.9, 0.14, 0.11], [-0.9, -0.14, 0.11]]);
      plate(c, L, [[0.15, 0.2], [-0.2, 0.48], [-0.9, 0.52], [-0.88, 0.2]], 0.5);
      box(c, L, -0.88, 0.42, 0.8, 0.16);
      plate(c, L, [[0.98, 0.05], [0.7, 0.18], [0.1, 0.2], [-0.05, 0.28], [-0.9, 0.28]], 0.28);
      lines(c, L, [[0.7, 0.1, -0.85, 0.1], [0.3, 0.19, 0.3, 0], [-0.4, 0.28, -0.4, 0]]);
      for (const x of [0.45, 0.05, -0.55]) { dot(c, x, 0, 0.075, L.mid); dot(c, x, 0, 0.04, L.dark); }
      box(c, L, -0.7, 0.42, 0.4, 0.05, L.trim);
    },
    'heavy-cruiser'(c, L) {
      engines(c, L, [[-0.84, 0.38, 0.12], [-0.84, -0.38, 0.12], [-0.9, 0, 0.13]]);
      plate(c, L, [[0.3, 0.16], [0.1, 0.5], [-0.35, 0.56], [-0.5, 0.2]], 0.56);
      box(c, L, -0.9, 0.38, 0.6, 0.2);
      plate(c, L, [[0.96, 0.08], [0.78, 0.22], [0.5, 0.22], [0.36, 0.13], [0.1, 0.17], [-0.05, 0.26], [-0.9, 0.24]], 0.26);
      lines(c, L, [[0.7, 0.12, -0.85, 0.13], [-0.4, 0.25, -0.4, 0]]);
      for (const x of [0.2, -0.2]) { dot(c, x, 0, 0.08, L.mid); dot(c, x, 0, 0.045, L.dark); }
      dot(c, 0.7, 0, 0.07, L.glass); box(c, L, -0.2, 0.44, 0.3, 0.05, L.trim);
    },
    'assault-carrier'(c, L) {
      engines(c, L, [[-0.88, 0.36, 0.12], [-0.88, -0.36, 0.12]]);
      plate(c, L, [[0.7, 0.3], [0.55, 0.46], [-0.9, 0.46], [-0.94, 0.2]], 0.46);
      plate(c, L, [[1, 0.06], [0.85, 0.16], [0.5, 0.2]], 0.2);
      c.beginPath(); c.roundRect(-0.8, -0.2, 1.3, 0.4, 0.04); c.fillStyle = L.dark; c.fill();
      lines(c, L, [[-0.72, 0.07, 0.42, 0.07]], 0.02, L.trim);
      box(c, L, -0.6, 0.4, 0.9, 0.05, L.trim); dot(c, 0.76, 0, 0.055, L.glass);
    },
    'space-station'(c, L) {
      for (let i = 0; i < 6; i++) {
        c.save(); c.rotate(i * Math.PI / 3 + 0.26);
        c.fillStyle = i % 2 ? L.lo : L.mid; c.fillRect(0.15, -0.045, 0.55, 0.09);
        c.beginPath(); c.roundRect(0.66, -0.13, 0.27, 0.26, 0.05); c.fillStyle = i < 3 ? L.lo : L.mid; c.fill();
        c.lineWidth = 0.016; c.strokeStyle = L.dark; c.stroke();
        c.fillStyle = L.trim; c.fillRect(0.87, -0.08, 0.03, 0.16);
        c.restore();
      }
      const g = c.createLinearGradient(-0.6, -0.6, 0.6, 0.6);
      g.addColorStop(0, L.hi); g.addColorStop(0.5, L.mid); g.addColorStop(1, L.lo);
      c.beginPath(); c.arc(0, 0, 0.62, 0, 7); c.lineWidth = 0.15; c.strokeStyle = L.dark; c.stroke();
      c.lineWidth = 0.115; c.strokeStyle = g; c.stroke();
      c.setLineDash([0.035, 0.06]); c.lineWidth = 0.03; c.strokeStyle = L.glass; c.stroke(); c.setLineDash([]);
      dot(c, 0, 0, 0.27, L.dark); dot(c, 0, 0, 0.245, g); dot(c, -0.03, -0.03, 0.13, L.mid); dot(c, 0, 0, 0.055, L.glass);
    },
  },
  // Sathar hulls: segmented, curved and barbed, so the sides read apart by shape as well as colour.
  Sathar: {
    fighter(c, L) {
      engines(c, L, [[-0.45, 0, 0.12]]);
      plate(c, L, [[0.75, 0.3], [0.1, 0.2], [-0.5, 0.65], [-0.35, 0.1]], 0.5, true);
      dot(c, 0.1, 0, 0.07, L.glass);
    },
    destroyer(c, L) {
      engines(c, L, [[-0.76, 0.17, 0.11], [-0.76, -0.17, 0.11]]);
      plate(c, L, [[0.3, 0.52], [0.05, 0.62], [-0.6, 0.62], [-0.95, 0.44], [-0.5, 0.36], [-0.3, 0.05]], 0.6, true);
      plate(c, L, [[1.02, 0.03], [0.8, 0.17], [0.5, 0.08], [0.2, 0.13], [0, 0.27], [-0.5, 0.28], [-0.85, 0.17]], 0.27, true);
      for (const [x, h] of [[-0.05, 0.2], [-0.25, 0.22], [-0.45, 0.21], [-0.63, 0.17]]) {
        c.beginPath(); c.ellipse(x, 0, 0.05, h, 0, -1.4, 1.4); c.lineWidth = 0.022; c.strokeStyle = L.dark; c.stroke();
      }
      dot(c, 0.76, 0, 0.055, L.glass); dot(c, 0.1, 0, 0.05, L.trim);
      lines(c, L, [[0.1, 0.5, -0.5, 0.52]], 0.03, L.trim);
    },
    frigate(c, L) {
      engines(c, L, [[-0.74, 0, 0.13]]);
      plate(c, L, [[0.62, 0.62], [0.2, 0.5], [-0.35, 0.4], [-0.75, 0.62], [-0.5, 0.16]], 0.6, true);
      plate(c, L, [[1.02, 0.02], [0.7, 0.12], [0.25, 0.2], [-0.35, 0.22], [-0.85, 0.12]], 0.22, true);
      for (const [x, h] of [[0.12, 0.16], [-0.12, 0.18], [-0.36, 0.17]]) {
        c.beginPath(); c.ellipse(x, 0, 0.05, h, 0, -1.4, 1.4); c.lineWidth = 0.022; c.strokeStyle = L.dark; c.stroke();
      }
      dot(c, 0.62, 0, 0.055, L.glass);
      lines(c, L, [[0.4, 0.5, -0.2, 0.38]], 0.03, L.trim);
    },
    'heavy-cruiser'(c, L) {
      engines(c, L, [[-0.84, 0, 0.14], [-0.78, 0.3, 0.11], [-0.78, -0.3, 0.11]]);
      plate(c, L, [[0.75, 0.5], [0.35, 0.72], [-0.45, 0.8], [-0.98, 0.6], [-0.55, 0.5], [-0.35, 0.1]], 0.8, true);
      plate(c, L, [[0.5, 0.25], [0.1, 0.46], [-0.6, 0.48], [-0.95, 0.3]], 0.5, true);
      plate(c, L, [[1.02, 0.05], [0.82, 0.24], [0.5, 0.14], [0.2, 0.24], [-0.3, 0.3], [-0.9, 0.2]], 0.3, true);
      for (const [x, h] of [[0.15, 0.2], [-0.08, 0.24], [-0.3, 0.25], [-0.52, 0.23], [-0.7, 0.18]]) {
        c.beginPath(); c.ellipse(x, 0, 0.06, h, 0, -1.4, 1.4); c.lineWidth = 0.026; c.strokeStyle = L.dark; c.stroke();
      }
      dot(c, 0.76, 0.07, 0.04, L.glass); dot(c, 0.76, -0.07, 0.04, L.glass);
      for (const s of [1, -1]) { dot(c, 0, 0.38 * s, 0.075, L.dark); dot(c, 0, 0.38 * s, 0.045, L.trim); }
      lines(c, L, [[0.35, 0.62, -0.55, 0.67]], 0.035, L.trim);
    },
    'light-cruiser'(c, L) {
      engines(c, L, [[-0.82, 0.14, 0.12], [-0.82, -0.14, 0.12]]);
      plate(c, L, [[0.85, 0.42], [0.35, 0.58], [-0.4, 0.66], [-0.95, 0.72], [-0.6, 0.42], [-0.3, 0.08]], 0.66, true);
      plate(c, L, [[1.02, 0.03], [0.84, 0.2], [0.5, 0.12], [0.2, 0.2], [-0.2, 0.28], [-0.88, 0.18]], 0.28, true);
      for (const [x, h] of [[0.12, 0.17], [-0.1, 0.22], [-0.32, 0.23], [-0.54, 0.2]]) { c.beginPath(); c.ellipse(x, 0, 0.055, h, 0, -1.4, 1.4); c.lineWidth = 0.024; c.strokeStyle = L.dark; c.stroke(); }
      dot(c, 0.78, 0, 0.055, L.glass); for (const s of [1, -1]) { dot(c, -0.1, 0.42 * s, 0.06, L.dark); dot(c, -0.1, 0.42 * s, 0.035, L.trim); }
      lines(c, L, [[0.4, 0.48, -0.5, 0.58]], 0.03, L.trim);
    },
    minelayer(c, L) {
      engines(c, L, [[-0.78, 0, 0.14]]);
      plate(c, L, [[0.4, 0.4], [0.1, 0.62], [-0.7, 0.62], [-0.9, 0.3], [-0.4, 0.1]], 0.6, true);
      for (const x of [-0.6, -0.36, -0.12]) for (const s of [1, -1]) { dot(c, x, 0.42 * s, 0.08, L.dark); dot(c, x, 0.42 * s, 0.045, L.trim); }
      plate(c, L, [[0.95, 0.06], [0.7, 0.22], [0.1, 0.24], [-0.85, 0.2]], 0.24, true);
      dot(c, 0.66, 0, 0.06, L.glass);
    },
    freighter(c, L) {
      engines(c, L, [[-0.86, 0.16, 0.13], [-0.86, -0.16, 0.13]]);
      for (const x of [-0.5, -0.05, 0.4]) { plate(c, L, [[x + 0.3, 0.1], [x + 0.16, 0.44], [x - 0.2, 0.46], [x - 0.34, 0.12]], 0.46, true); lines(c, L, [[x, 0.1, x, 0.4]], 0.022, L.trim); }
      plate(c, L, [[0.98, 0.05], [0.84, 0.18], [0.5, 0.14], [-0.85, 0.14]], 0.18, true); dot(c, 0.78, 0, 0.055, L.glass);
    },
    'assault-carrier'(c, L) {
      this['heavy-cruiser'](c, L);
      c.beginPath(); c.roundRect(-0.6, -0.13, 0.9, 0.26, 0.05); c.fillStyle = L.dark; c.fill();
    },
  },
};
// How large each kind is drawn, as a share of the hex radius.
const SCALE = { fighter: 0.4, 'assault-scout': 0.55, frigate: 0.74, destroyer: 0.76, 'light-cruiser': 0.84, minelayer: 0.72, freighter: 0.9, 'heavy-cruiser': 0.9, battleship: 0.95, 'assault-carrier': 0.92, 'space-station': 0.8 };
// The engine may spell a class 'assaultScout', 'assault-scout' or 'Assault Scout'.
const kindOf = cls => String(cls).replace(/([a-z])([A-Z])/g, '$1-$2').replace(/[\s_]+/g, '-').toLowerCase();
export const scaleOf = cls => SCALE[kindOf(cls)] || 0.7;
export const isStation = cls => kindOf(cls).includes('station');

const cache = new Map();
export function sprite(side, cls, px = 192) {
  const kind = kindOf(cls);
  const key = side + kind + px;
  if (!cache.has(key)) {
    const cv = document.createElement('canvas'); cv.width = cv.height = px;
    const c = cv.getContext('2d');
    c.translate(px / 2, px / 2); c.scale(px / 2.7, px / 2.7); c.lineJoin = 'round';
    const set = DRAW[side] || DRAW.UPF;
    (set[kind] || DRAW.UPF[kind] || DRAW.UPF.frigate).call(set, c, LIVERY[side] || LIVERY.UPF);
    cache.set(key, cv);
  }
  return cache.get(key);
}
export const SPRITE_SPAN = 2.7;            // sprite width in ship units (a ship is about 2 long)
