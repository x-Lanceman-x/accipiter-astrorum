// Battles between two people. Both open the same page, and the page's shared store holds each battle:
//   games/{id}             who plays which team, how each set up, whose move it is
//   games/{id}/moves/{n}   every order given so far, in order, CHUNK to a document
// Nothing else is shared. Each screen runs the rules itself from the same seed and the same orders, so both get
// the same dice. Orders and set-ups are stored as text, because the store may hand back an object's keys in another
// order, and the rules go through some of them in the order they are written. No display code here.
import { createGame, applyAction, neighbors, onMap, whoActs } from './rules.js';
import { BATTLES, FIRST, FORTRESS } from './battles.js';
import { CUSTOM, MAP, TEAMS, normalize, other, problems, scenarioFor, sideFor } from './custom.js';
import * as fk from './fortress.js';

export const GAMES = 'games', CHUNK = 40;
const read = text => { try { return JSON.parse(text); } catch { return null; } };

// ------------------------------------------------------------------ one battle's record
/** A new record. pick: { battle, title, spec? }, with spec the data of a custom scenario. */
export function newGame(pick, team, me, rand = Math.random) {
  return {
    v: 1, battle: pick.spec ? CUSTOM : pick.battle, title: pick.title, spec: pick.spec ? JSON.stringify(pick.spec) : null, created: Date.now(), seed: (rand() * 2 ** 31) | 0,
    first: rand() < 0.5 ? 'UPF' : 'Sathar', edge: rand() < 0.5 ? 'left' : 'right',   // used by the battles that need them
    seats: { UPF: null, Sathar: null, [team]: me }, setup: { UPF: null, Sathar: null }, conceded: null, over: null, turn: 1, next: null,
  };
}
const specs = new Map();
/** The custom scenario of a record, checked, or null. */
export function specOf(game) {
  if (game.battle !== CUSTOM || typeof game.spec !== 'string') return null;
  if (!specs.has(game.spec)) { let s = null; try { s = normalize(JSON.parse(game.spec)); if (problems(s).length) s = null; } catch { /* not a scenario */ } specs.set(game.spec, s); }
  return specs.get(game.spec);
}
/** Can this page play the record at all? It may come from a newer page, or be damaged. */
export const playable = game => game?.v === 1 && !!game.seats && !!game.setup && Number.isInteger(game.seed) && (game.battle === CUSTOM ? !!specOf(game) : Object.hasOwn(BATTLES, game.battle));

const isHex = h => typeof h === 'string' && /^\d{4}$/.test(h) && onMap(MAP, h);
const edgeOf = game => (game.edge === 'right' ? 'right' : 'left');
/** One team's set-up if it is there and legal, else null. */
export function setupBy(game, team) {
  const s = read(game.setup?.[team]), b = BATTLES[game.battle]; if (!s || !b) return null;
  try {
    if (b.adv) return b.adv.check({ ...b.adv.suggested(edgeOf(game), 5), ...s, edge: edgeOf(game) }, team).length ? null : s;
    if (game.battle === FORTRESS) return (team === 'UPF' ? fk.checkUpfSetup : fk.checkSatharSetup)(s).length ? null : s;
    if (team === 'UPF') return isHex(s.planet) && neighbors(s.planet).every(isHex) && neighbors(s.planet).includes(s.station) && ['cw', 'ccw'].includes(s.dir) ? s : null;
    const ok = q => isHex(q?.hex) && ['01', '55'].includes(q.hex.slice(0, 2)) && q.facing === (q.hex.startsWith('01') ? 0 : 3);
    return Number.isInteger(s.speed) && s.speed >= 0 && s.speed <= 25 && ok(s.sathar?.venomous) && ok(s.sathar.perdition) ? s : null;
  } catch { return null; }
}
/** May this team place its ships now? In the Basic battles the Sathar wait to see where the UPF is. */
export function mayPlace(game, team) {
  if (game.battle === CUSTOM || setupBy(game, team)) return false;
  return team === 'UPF' || !!BATTLES[game.battle].adv || !!setupBy(game, 'UPF');
}
export const ready = game => TEAMS.every(t => game.seats[t] && (game.battle === CUSTOM || setupBy(game, t)));

/** Both set-ups put together: what the scenario is started with. */
export function paramsOf(game) {
  if (game.battle === CUSTOM) return structuredClone(specOf(game));
  const u = setupBy(game, 'UPF'), s = setupBy(game, 'Sathar'), adv = BATTLES[game.battle].adv;
  if (adv) {
    const p = adv.suggested(edgeOf(game), 5); if (p.first) p.first = game.first === 'UPF' ? 'UPF' : 'Sathar';
    for (const q of adv.units) { const from = q.team === 'UPF' ? u : s; if (p.ships[q.id]) p.ships[q.id] = from.ships[q.id]; }
    for (const k of ['station', 'mines', 'seekers']) if (p[k]) p[k] = u[k];
    return p;
  }
  if (game.battle === FORTRESS) return { upf: u, sathar: s };
  return { planet: u.planet, station: u.station, dir: u.dir, speed: s.speed, sathar: s.sathar };
}
export function sideOf(game, team, params = paramsOf(game)) {
  if (game.battle === CUSTOM) return sideFor(params, team);
  return BATTLES[game.battle].adv ? BATTLES[game.battle].adv.sideFor(params, team) : team === 'UPF' ? 'B' : 'A';
}
export function scenarioOf(game, params = paramsOf(game)) {
  if (game.battle === CUSTOM) return scenarioFor(params);
  const s = (BATTLES[game.battle] || BATTLES[FIRST]).scenario; return typeof s === 'function' ? s(params) : s;
}

// ------------------------------------------------------------------ orders
/** A short mark of a whole game state. Two screens that differ in anything get different marks. */
export function mark(state) { let h = 0x811c9dc5; const t = JSON.stringify(state); for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 0x01000193); return (h >>> 0).toString(36); }
/** An order as it is stored, with the mark of the state it was given in. */
export const pack = (state, action) => JSON.stringify({ h: mark(state), a: action });
export class OutOfStep extends Error { constructor() { super('The two screens no longer agree about this battle.'); } }
export function unpack(state, text) { const e = read(text); if (!e?.a || e.h !== mark(state)) throw new OutOfStep(); return e.a; }
/** The state after a list of stored orders. */
export function replay(game, entries) {
  const params = paramsOf(game); let state = createGame(scenarioOf(game, params), { seed: game.seed, params });
  for (const e of entries) { if (!whoActs(state)) break; state = applyAction(state, unpack(state, e)).state; }
  return state;
}

// ------------------------------------------------------------------ the store
const FATAL = new Set(['invalid_argument', 'quota_exceeded', 'revoked', 'not_granted', 'capability_disabled', 'capability_removed', 'transform_error']);
const pause = ms => new Promise(r => setTimeout(r, ms));

/** Takes an empty seat for `me`. Two people may try at once, so it holds the record while it looks. */
export async function takeSeat(db, id, team, me) {
  const doc = db.doc(`${GAMES}/${id}`), got = await doc.acquire({ holder: `${me}-${Math.random().toString(36).slice(2)}`, ttlMs: 5000 });
  if (!got.acquired) return 'busy';
  const snap = await doc.get(); if (!snap.exists) return 'gone';
  const now = snap.data().seats?.[team]; if (now) return now === me ? 'ok' : 'taken';
  await doc.update({ seats: { [team]: me } }); return 'ok';
}
export async function removeGame(db, id) {
  const moves = await db.collection(`${GAMES}/${id}/moves`).get();
  for (const d of moves.docs) await db.doc(`${GAMES}/${id}/moves/${d.id}`).delete();
  await db.doc(`${GAMES}/${id}`).delete();
}

/**
 * The live link to one battle. `game` is its record and `entries` its orders.
 * on.change() after the record changes; on.clash() if the stored orders are not the ones played here;
 * on.trouble(error, fatal) when something cannot be saved or read, and on.trouble(null) when all is well again.
 */
export class Link {
  constructor(db, id, on) {
    Object.assign(this, { db, id, on, game: undefined, entries: [], saved: 0, waiting: new Map(), closed: false });
    this.ready = new Promise(done => { this.loaded = done; }); const seen = new Set(), first = k => { seen.add(k); if (seen.size === 2) this.loaded(); };
    const lost = e => { if (!this.closed) on.trouble(e, true); };
    this.stops = [
      db.doc(`${GAMES}/${id}`).onSnapshot(s => {
        if (this.closed || (s.metadata.fromCache && !s.exists)) return;
        this.game = s.exists ? s.data() : null; if (!s.metadata.fromCache) first('game'); on.change();
      }, lost),
      db.collection(`${GAMES}/${id}/moves`).onSnapshot(q => { if (!this.closed) { this.take(q); if (!q.metadata.fromCache) first('moves'); } }, lost),
    ];
  }
  take(q) {
    const all = []; for (const d of [...q.docs].sort((a, b) => (a.id < b.id ? -1 : 1))) { if (all.length !== +d.id * CHUNK) break; all.push(...(d.data().list || [])); }
    for (let i = 0; i < Math.min(all.length, this.entries.length); i++) if (all[i] !== this.entries[i]) { if (!q.metadata.fromCache) this.on.clash(); return; }
    for (let i = this.entries.length; i < all.length; i++) this.put(i, all[i]);
    if (!q.metadata.fromCache && !q.metadata.hasPendingWrites) this.saved = Math.max(this.saved, all.length);
  }
  put(n, text) { this.entries[n] = text; this.waiting.get(n)?.forEach(f => f(text)); this.waiting.delete(n); }
  /** Order number n, as soon as either screen has given it. */
  at(n) { return this.entries[n] != null ? Promise.resolve(this.entries[n]) : new Promise(done => { this.waiting.set(n, [...(this.waiting.get(n) || []), done]); }); }
  append(n, text) { this.put(n, text); this.flush(); }
  async flush() {
    if (this.writing) return; this.writing = true;
    while (this.saved < this.entries.length && !this.dropped) {
      const c = Math.floor(this.saved / CHUNK), list = this.entries.slice(c * CHUNK, (c + 1) * CHUNK);
      if (!await this.keepTrying(() => this.db.doc(`${GAMES}/${this.id}/moves/${String(c).padStart(4, '0')}`).set({ list }))) break;
      this.saved = Math.max(this.saved, c * CHUNK + list.length);
    }
    this.writing = false;
  }
  async keepTrying(write) {
    for (let n = 0; !this.dropped && !(this.closed && n > 5); n++) {
      try { await write(); if (n && !this.closed) this.on.trouble(null); return true; } catch (e) { const fatal = FATAL.has(e?.code); if (!this.closed) this.on.trouble(e, fatal); if (fatal) return false; await pause(Math.min(15000, 1000 * 2 ** n)); }
    }
    return false;
  }
  /** Changes some fields of the record, one write at a time. */
  note(patch) { return (this.noting = (this.noting || Promise.resolve()).then(() => this.keepTrying(() => this.db.doc(`${GAMES}/${this.id}`).update(patch)))); }
  get unsaved() { return this.saved < this.entries.length; }
  /** Stops listening. Orders and notes on their way are still sent. */
  close() { this.closed = true; for (const stop of this.stops) stop(); this.waiting.clear(); }
  /** Stops everything: what the store holds is right, and what is unsent here is not. */
  abandon() { this.dropped = true; this.close(); }
}
export { other, TEAMS };
