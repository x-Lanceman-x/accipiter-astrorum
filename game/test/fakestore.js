// A stand-in for the page's shared store, for tests. Like the real one it hands back copies, and it may change the
// order of an object's keys, so nothing may depend on that order.
const shuffle = v => (Array.isArray(v) ? v.map(shuffle) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().reverse().map(k => [k, shuffle(v[k])])) : v);
const merge = (a, b) => { for (const [k, v] of Object.entries(b)) if (v && typeof v === 'object' && !Array.isArray(v) && a[k] && typeof a[k] === 'object') merge(a[k], v); else a[k] = v; return a; };
export function fakeStore() {
  const docs = new Map(), listeners = new Set(), leases = new Map(); let fail = 0, writes = 0;
  const copy = v => shuffle(JSON.parse(JSON.stringify(v))), under = (c, p) => p.startsWith(c + '/') && !p.slice(c.length + 1).includes('/');
  const write = f => { if (fail > 0) { fail--; throw { code: 'unavailable', message: 'offline' }; } writes++; f(); for (const l of [...listeners]) queueMicrotask(l); };
  const store = {
    docs, get writes() { return writes; }, failNext: n => { fail = n; },
    read: p => (docs.has(p) ? copy(docs.get(p)) : null), list: c => [...docs.keys()].filter(p => under(c, p)).sort().map(p => ({ id: p.slice(c.length + 1), data: copy(docs.get(p)) })),
    set: (p, d) => write(() => docs.set(p, copy(d))), update: (p, d) => write(() => { if (!docs.has(p)) throw { code: 'invalid_argument', message: 'no such document' }; docs.set(p, merge(docs.get(p), copy(d))); }), delete: p => write(() => docs.delete(p)),
    acquire: (p, holder) => { const l = leases.get(p); if (l && l.holder !== holder && l.until > Date.now()) return { acquired: false }; leases.set(p, { holder, until: Date.now() + 5000 }); return { acquired: true, holder }; },
    watch: f => { listeners.add(f); return () => listeners.delete(f); },
  };
  return store;
}
/** The `db` interface over a store. `s` may answer at once or with promises, so a browser page can use it across a bridge. */
export function dbOver(s) {
  const metadata = { fromCache: false, hasPendingWrites: false }, snap = (id, d) => ({ id, exists: d != null, data: () => (d == null ? undefined : d), metadata });
  const watch = (get, next) => { let on = true, last; const go = async () => { const v = await get(), t = JSON.stringify(v.docs ? v.docs.map(d => [d.id, d.data()]) : [v.exists, v.data()]); if (on && t !== last) { last = t; next(v); } }; const stop = s.watch(go); go(); return () => { on = false; stop(); }; };
  const doc = p => { const id = p.split('/').at(-1), get = async () => snap(id, await s.read(p)); return { id, path: p, get, set: async d => s.set(p, d), update: async d => s.update(p, d), delete: async () => s.delete(p), acquire: async o => s.acquire(p, o.holder), onSnapshot: next => watch(get, next) }; };
  const collection = c => { const get = async () => { const docs = (await s.list(c)).map(d => snap(d.id, d.data)); return { docs, size: docs.length, empty: !docs.length, metadata }; }; return { path: c, get, doc: (id = Math.random().toString(36).slice(2)) => doc(`${c}/${id}`), add: async d => { const r = doc(`${c}/${Math.random().toString(36).slice(2)}`); await r.set(d); return r; }, onSnapshot: next => watch(get, next) }; };
  return { doc, collection };
}
