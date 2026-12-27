// The set-up screen for custom scenarios: a panel beside the map. Every change is saved at once, and can be undone.
import { neighbors } from './rules.js';
import { classesFor, changeRules, RULES, TEAMS, EDGES, LIMIT, TEMPLATES, normalize, blank, makeShip, newId, findShip, planetAt, planetBeside, planetProblem, dockProblem, guests, hexOf, goalShips, goalText, problems, setupOf, other } from './custom.js';

const LOAD = { laserCannon: 'Laser cannon', laserBattery: 'Laser batteries', torpedo: 'Torpedoes', assaultRocket: 'Assault rockets', rocketBattery: 'Rocket batteries', maskingScreen: 'Masking screens', icm: 'Interceptor missiles',
  protonBattery: 'Proton beam batteries', electronBattery: 'Electron beam batteries', disruptorCannon: 'Disruptor cannon', protonScreen: 'Proton screen', electronScreen: 'Electron screen', stasisScreen: 'Stasis screen', mine: 'Mines', seeker: 'Seeker missiles' };
const TABS = { ships: 'Ships', planets: 'Planets', goal: 'Goal', share: 'Share' };
const cap = s => s[0].toUpperCase() + s.slice(1), hx = (c, r) => String(c).padStart(2, '0') + String(r).padStart(2, '0');

// tools: { $, esc, btn, view, store, home(id) } from main.js
export function makeBuilder({ $, esc, btn, view, store, home }) {
  let list = (store.get('custom') || []).flatMap(s => { try { return [{ ...normalize(s), id: s.id }]; } catch { return []; } });
  let B = null;   // what is being edited: { spec, tab, team, ship, planet, past, said, field }
  const keep = () => store.set('custom', list);
  const get = id => list.find(s => s.id === id);

  function edit(id) { B = { spec: get(id), tab: 'ships', team: 'UPF', ship: null, planet: null, past: [], said: '' }; B.ship = (B.spec.ships.find(s => s.team === 'UPF') || B.spec.ships[0])?.id ?? null; B.team = me()?.team || 'UPF'; render(); view.fit(); }
  /** Puts in a random battle, in the place of the last one unless that was kept or edited. */
  function draw(spec) { list = list.filter(s => !s.drawn); return add(spec); }
  function add(spec) { const s = { ...normalize(spec), id: 'c' + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36) }; list.push(s); keep(); return s.id; }
  function choose(said = '') {
    B = { choosing: true }; view.set(null); view.marks = {}; view.selected = null; head('New scenario', 'Choose where to start');
    $('orders').innerHTML = `<h2>Start from</h2>${Object.entries(TEMPLATES).map(([k, t]) => `<div class="pick">${btn('bnew', t.title, { arg: k, cls: 'wide' })}<small>${t.text}</small></div>`).join('')}
      <label for="b-code">Or paste a scenario code</label><textarea id="b-code" rows="4" spellcheck="false"></textarea><p class="note"><span class="bad">${esc(said)}</span></p>
      <div class="row">${btn('bload', 'Use this code')}${btn('menu', 'Back')}</div>`;
    clearRest();
  }
  const head = (a, b) => { $('turn').textContent = a; $('phase').textContent = b; };
  const clearRest = () => { $('fleet').innerHTML = ''; $('logbox').hidden = true; };

  // Runs a change, keeping the old version for Undo. The change may return a sentence to refuse.
  function change(fn, field = null) {
    const old = JSON.stringify(B.spec), said = fn(B.spec);
    if (typeof said === 'string') { Object.assign(B.spec, JSON.parse(old)); B.said = said; render(); return; }
    B.said = ''; if (JSON.stringify(B.spec) !== old && !(field && field === B.field)) { delete B.spec.drawn; B.past.push(old); if (B.past.length > 60) B.past.shift(); }
    B.field = field; keep(); if (field) drawMap(); else render();
  }
  const me = () => findShip(B.spec, B.ship), here = () => B.spec.planets.find(p => p.id === B.planet);

  // ---- map
  function drawMap() {
    const set = setupOf(B.spec), ships = {}, s = B.tab === 'ships' ? me() : null;
    for (const q of set.ships) ships[q.id] = { ...q, status: 'active', maxHull: q.hull, path: [], docked: q.docked ? { host: q.docked } : null };
    view.set({ planets: set.planets, ships, sides: { A: { name: B.spec.first }, B: { name: other(B.spec.first) } } });
    view.selected = s ? s.docked && s.cls === 'fighter' ? s.docked : s.id : null;
    view.marks = { choose: s?.cls === 'spaceStation' ? B.spec.planets.flatMap(p => neighbors(p.hex)) : B.tab === 'planets' && here() ? [here().hex] : null };
  }
  function tap(hex, ship) {
    if (B.choosing) return;
    B.field = null;
    if (B.tab === 'planets') {
      const p = planetAt(B.spec, hex); if (p) { B.planet = p.id; B.said = ''; render(); return; }
      if (!here()) { B.said = 'Add a planet first.'; render(); return; }
      change(spec => {
        const q = here(), bad = planetProblem(spec, hex, q.id); if (bad) return bad;
        const from = neighbors(q.hex), to = neighbors(hex), riders = spec.ships.filter(s => s.orbit?.planet === q.id); q.hex = hex;
        for (const s of riders) s.hex = to[from.indexOf(s.hex)];
        // Orbiting ships move with their planet, so they must not be carried onto another one.
      });
      return;
    }
    // From far out the map offers a ship for taps near it. Here the exact hex matters, so only a ship in that hex counts.
    if (ship && hexOf(B.spec, findShip(B.spec, ship)) !== hex) ship = null;
    if (ship && ship !== B.ship) { B.tab = 'ships'; B.ship = ship; B.team = me().team; B.said = ''; render(); return; }
    if (B.tab !== 'ships') return;
    if (!me()) { B.said = 'Add a ship first, then tap the map to place it.'; render(); return; }
    change(spec => {
      const s = me(), beside = planetBeside(spec, hex); if (planetAt(spec, hex)) return 'A ship cannot start in a planet\'s hex.';
      if (s.cls === 'spaceStation' && !beside) return spec.planets.length ? 'A station must be next to a planet.' : 'A station needs a planet to orbit. Add one under Planets.';
      s.hex = hex; s.docked = null; s.orbit = s.cls === 'spaceStation' || (s.orbit && beside) ? { planet: beside.id, dir: s.orbit?.dir || 'cw' } : null;
    });
  }
  // A clear hex for a new ship: beside a planet for a station, otherwise on its own half of the map.
  function freeHex(spec, s) {
    const used = new Set(spec.ships.filter(q => q.id !== s.id).map(q => q.hex)), ok = h => !used.has(h) && !planetAt(spec, h);
    if (s.cls === 'spaceStation') return spec.planets.flatMap(p => neighbors(p.hex)).find(ok);
    const near = spec.ships.filter(q => q.id !== s.id && q.team === s.team && q.cls !== 'spaceStation' && !q.docked).at(-1), col = near ? +near.hex.slice(0, 2) : s.team === 'UPF' ? 42 : 14, row = near ? +near.hex.slice(2) : 20;
    for (const gap of [4, 1]) for (let n = 0; n < 39; n++) for (const r of [row + gap * n, row - gap * n]) if (r >= 1 && r <= 39 && ok(hx(col, r))) return hx(col, r);
    return hx(col, row);
  }

  // ---- panel
  const step = (key, label, n, lo, hi, by = 1) => `<div class="step"><span>${label}</span>${btn('bstep', '−', { arg: `${key}|${-by}`, off: n <= lo })}<b>${n}</b>${btn('bstep', '+', { arg: `${key}|${by}`, off: n >= hi })}</div>`;
  const two = (act, now, opts) => `<div class="row">${opts.map(([k, t]) => btn(act, t, { arg: k, cls: k === now ? 'on' : '', on: k === now })).join('')}</div>`;
  const pickList = (id, label, now, opts) => `<label for="${id}">${label}</label><select id="${id}">${opts.map(([k, t]) => `<option value="${esc(k)}" ${k === now ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
  const field = (id, label, value, n) => `<label for="${id}">${label}</label><input id="${id}" type="text" maxlength="${n}" value="${esc(value)}" autocomplete="off">`;
  const cut = n => n.replace(/^(UPFS|UPFB|SAV) /, '');

  function shipsTab() {
    const { spec } = B, s = me(), mine = spec.ships.filter(q => q.team === B.team);
    return `<p class="deck">Rules</p>${two('brules', spec.rules, Object.entries(RULES))}<small>${spec.rules === 'advanced' ? 'Damage to ship systems, repairs, more weapons and screens, mines and seekers.' : 'All damage comes off the hull.'} Changing the rules refits every ship.</small>
      ${two('bteam', B.team, TEAMS.map(t => [t, `${t} fleet`]))}
      <p class="deck">Add a ship</p><div class="tabs">${Object.entries(classesFor(spec)).map(([k, c]) => btn('badd', c.name, { arg: k, off: mine.length >= LIMIT.ships })).join('')}</div>
      <p class="deck">${mine.length ? `In the ${B.team} fleet, ${mine.length} of ${LIMIT.ships}` : `The ${B.team} fleet is empty.`}</p><div class="tabs">${mine.map(q => btn('bship', esc(cut(q.name)), { arg: q.id, cls: q.id === B.ship ? 'on' : '', on: q.id === B.ship })).join('')}</div>
      ${s && s.team === B.team ? shipEditor(s) : ''}`;
  }
  function shipEditor(s) {
    const { spec } = B, c = classesFor(spec)[s.cls], host = s.docked && findShip(spec, s.docked), station = s.cls === 'spaceStation', beside = !host && planetBeside(spec, s.hex);
    const bases = spec.ships.filter(h => !dockProblem(spec, s, h)), aboard = guests(spec, s.id).length;
    return `<div class="gun"><h3>${c.name}</h3>${field('b-ship', 'Name', s.name, LIMIT.name)}
      <p>${host ? `${s.cls === 'fighter' ? 'Aboard' : 'Docked at'} ${esc(cut(host.name))}. Tap the map to place it in space instead.` : station ? (s.orbit ? `In orbit at hex ${s.hex}. Tap a yellow hex to move it.` : 'Tap a yellow hex next to a planet to place it.') : `Starts at hex ${s.hex}. Tap the map to move it.`}${aboard ? ` Carries ${aboard} docked ${aboard === 1 ? 'ship' : 'ships'}.` : ''}</p>
      ${bases.length ? pickList('b-dock', 'Starts', s.docked || '', [['', 'In space'], ...bases.map(h => [h.id, `${s.cls === 'fighter' ? 'Aboard' : 'Docked at'} ${cut(h.name)}`])]) : ''}
      ${station || host ? '' : `<div class="row">${btn('bturn', 'Turn left', { arg: 5 })}${btn('bturn', 'Turn right', { arg: 1 })}</div>`}
      ${beside ? two('borbit', s.orbit?.dir || '', [...(station ? [] : [['', 'Not in orbit']]), ['cw', 'Orbit clockwise'], ['ccw', 'Counterclockwise']]) : ''}
      ${station || host || s.orbit ? '' : `<label for="b-speed">Starting speed <b>${s.speed}</b></label><input id="b-speed" type="range" min="0" max="${LIMIT.speed}" value="${s.speed}">`}
      ${c.hullRange ? step('hull', 'Hull points', s.hull, ...c.hullRange, 5) : ''}${Object.entries(c.max).map(([k, n]) => step(k, LOAD[k], s.load[k], 0, n)).join('')}
      <div class="row">${btn('bcopy', 'Duplicate', { off: spec.ships.filter(q => q.team === s.team).length >= LIMIT.ships })}${btn('bcut', 'Remove')}</div></div>`;
  }
  function planetsTab() {
    const { spec } = B, p = here();
    return `<div class="row">${btn('bplanet', 'Add a planet', { off: spec.planets.length >= LIMIT.planets })}</div>
      <div class="tabs">${spec.planets.map(q => btn('bpick', esc(q.name), { arg: q.id, cls: q === p ? 'on' : '', on: q === p })).join('')}</div>
      ${p ? `${field('b-planet', 'Name', p.name, LIMIT.name)}<p>At hex ${p.hex}. Tap the map to move it. Anything in orbit moves with it.</p><div class="row">${btn('bcutp', 'Remove')}</div>` : '<p class="dim">Planets block shots and movement, and stations need one to orbit. A scenario can also have none.</p>'}`;
  }
  function goalTab() {
    const { spec } = B, g = spec.goal, ships = goalShips(spec);
    return `<p class="deck">How the battle is won</p>${two('bgoal', g.type, [['last', 'Last fleet standing'], ['destroy', 'Destroy one ship'], ['escape', 'Get a ship away']])}
      ${g.type === 'last' ? '' : `<p class="deck">${g.type === 'destroy' ? 'Who attacks' : 'Who must escape'}</p>${two('bside', g.team, TEAMS.map(t => [t, t]))}
        ${ships.length ? pickList('b-target', g.type === 'destroy' ? 'Ship to destroy' : 'Ship that must escape', g.ship || '', [...(ships.some(s => s.id === g.ship) ? [] : [['', 'Choose a ship']]), ...ships.map(s => [s.id, cut(s.name)])]) : `<p class="bad">There is no ship to choose yet. Add one under Ships.</p>`}`}
      ${g.type === 'escape' ? pickList('b-edge', 'Map edge to leave by', g.edge, EDGES.map(e => [e, e === 'any' ? 'Any edge' : `${cap(e)} edge`])) : ''}
      <label for="b-turns">Turn limit <b>${g.turns || 'none'}</b></label><input id="b-turns" type="range" min="0" max="${LIMIT.turns}" value="${g.turns}">
      <p>${esc(goalText(spec))}</p>
      <p class="deck">Who moves first</p>${two('bfirst', spec.first, TEAMS.map(t => [t, t]))}
      <label for="b-brief">Story (optional)</label><textarea id="b-brief" rows="4" maxlength="${LIMIT.text}">${esc(spec.brief)}</textarea>`;
  }
  const code = () => { const { id, drawn, ...rest } = B.spec; return JSON.stringify(rest); };
  const shareTab = () => `<p>Copy this code to keep a backup or to send the scenario to someone. They paste it under New scenario.</p><label for="b-out">Scenario code</label><textarea id="b-out" rows="8" readonly spellcheck="false">${esc(code())}</textarea><div class="row">${btn('bclip', 'Copy the code')}</div>`;

  function render() {
    const { spec } = B, bad = problems(spec); B.field = null;
    head(spec.name, B.tab === 'planets' ? 'Tap the map to move the planet' : B.tab === 'ships' ? 'Choose a ship, then tap the map' : 'Setting up');
    $('orders').innerHTML = `${field('b-name', 'Scenario name', spec.name, LIMIT.name)}
      <div class="tabs">${Object.entries(TABS).map(([k, t]) => btn('btab', t, { arg: k, cls: k === B.tab ? 'on' : '', on: k === B.tab })).join('')}</div>
      <p class="note" role="status"><span class="bad">${esc(B.said)}</span></p>
      ${{ ships: shipsTab, planets: planetsTab, goal: goalTab, share: shareTab }[B.tab]()}
      <div class="foot">${bad.length ? `<p><b>Before you can play:</b> ${esc(bad[0])}</p>` : ''}<div class="row">${btn('bdone', bad.length ? 'Save and close' : 'Done', { cls: 'go wide' })}${btn('bundo', 'Undo', { off: !B.past.length })}</div></div>`;
    clearRest(); drawMap();
  }

  // ---- fields
  const TYPED = {
    'b-name': (spec, v) => { spec.name = v; $('turn').textContent = v; }, 'b-ship': (spec, v) => { me().name = v; }, 'b-planet': (spec, v) => { here().name = v; }, 'b-brief': (spec, v) => { spec.brief = v; },
    'b-speed': (spec, v) => { me().speed = +v; }, 'b-turns': (spec, v) => { spec.goal.turns = +v; },
  };
  const CHOSEN = { 'b-dock': (spec, v) => { const s = me(); Object.assign(s, v ? { docked: v, orbit: null, speed: 0 } : { docked: null, hex: freeHex(spec, s) }); }, 'b-target': (spec, v) => { spec.goal.ship = v || null; }, 'b-edge': (spec, v) => { spec.goal.edge = v; } };
  const editing = () => B && !B.choosing;
  $('panel').addEventListener('input', e => {
    const { id, value } = e.target; if (!editing() || !TYPED[id]) return;
    change(spec => { TYPED[id](spec, value); }, id); const b = e.target.previousElementSibling?.querySelector('b'); if (b) b.textContent = id === 'b-turns' && value === '0' ? 'none' : value;
  });
  $('panel').addEventListener('change', e => {
    const { id, value, type } = e.target; if (!editing()) return;
    if (CHOSEN[id]) change(spec => CHOSEN[id](spec, value));
    else if (TYPED[id]) {
      // An emptied name gets a plain one, then the lists that show it catch up.
      const s = B.spec; s.name = s.name.trim() || 'Untitled scenario'; for (const q of s.ships) q.name = q.name.trim() || classesFor(s)[q.cls].name; for (const q of s.planets) q.name = q.name.trim() || 'Planet'; keep();
      if (type === 'range') { render(); $(id)?.focus(); }
      else setTimeout(() => { if (editing() && !/^b-/.test(document.activeElement?.id || '')) { const at = document.activeElement?.dataset; render(); if (at?.do) document.querySelector(`[data-do="${at.do}"]${at.arg != null ? `[data-arg="${CSS.escape(at.arg)}"]` : ''}`)?.focus({ preventScroll: true }); } }, 250);
      return;
    } else return;
    $(id)?.focus();
  });

  const actions = {
    bopen: () => choose(), bedit: edit,
    bnew: k => edit(add(TEMPLATES[k].make())),
    bload: () => { try { edit(add(JSON.parse($('b-code').value.trim()))); } catch { const v = $('b-code').value; choose('That code could not be read. Copy the whole code and try again.'); $('b-code').value = v; } },
    btab: k => { B.tab = k; B.said = ''; if (k === 'planets' && !here()) B.planet = B.spec.planets[0]?.id ?? null; render(); },
    brules: r => change(spec => changeRules(spec, r) ?? undefined),
    bteam: t => { B.team = t; if (me()?.team !== t) B.ship = B.spec.ships.find(s => s.team === t)?.id ?? null; B.said = ''; render(); },
    bship: id => { B.ship = id; B.said = ''; render(); const s = me(); view.frame([hexOf(B.spec, s), ...neighbors(hexOf(B.spec, s))]); },
    badd: cls => change(spec => {
      const s = makeShip(spec, B.team, cls), hex = freeHex(spec, s); if (!hex) return spec.planets.length ? 'There is no free hex next to a planet.' : 'A station needs a planet to orbit. Add one under Planets.';
      s.hex = hex; if (cls === 'spaceStation') s.orbit = { planet: planetBeside(spec, hex).id, dir: 'cw' };
      else { const near = spec.ships.filter(q => q.team === s.team && q.cls !== 'spaceStation' && !q.docked).at(-1); if (near) { s.facing = near.facing; s.speed = near.speed; } }
      if (cls === 'fighter') { const base = [me(), ...spec.ships].find(h => h && !dockProblem(spec, s, h)); if (base) Object.assign(s, { docked: base.id, speed: 0 }); }
      spec.ships.push(s); B.ship = s.id;
    }),
    bcopy: () => change(spec => { const s = structuredClone(me()), fresh = makeShip(spec, s.team, s.cls); s.id = fresh.id; s.name = fresh.name; if (s.docked && dockProblem(spec, s, findShip(spec, s.docked))) s.docked = null; if (!s.docked) { const hex = freeHex(spec, s); if (!hex) return 'There is no free hex next to a planet.'; s.hex = hex; s.orbit = s.cls === 'spaceStation' ? { planet: planetBeside(spec, hex).id, dir: s.orbit?.dir || 'cw' } : null; } spec.ships.push(s); B.ship = s.id; }),
    bcut: () => change(spec => {
      const s = me(), hex = hexOf(spec, s); for (const q of guests(spec, s.id)) { q.docked = null; q.hex = hex; }
      spec.ships.splice(spec.ships.indexOf(s), 1); if (spec.goal.ship === s.id) spec.goal.ship = null; B.ship = spec.ships.find(q => q.team === s.team)?.id ?? null;
    }),
    bturn: n => change(() => { const s = me(); s.facing = (s.facing + +n) % 6; }),
    borbit: dir => change(spec => { const s = me(); if (dir) { s.orbit = { planet: planetBeside(spec, s.hex).id, dir }; s.speed = 0; } else s.orbit = null; }),
    bstep: a => change(() => { const [k, n] = a.split('|'), s = me(), c = classesFor(B.spec)[s.cls], [lo, hi] = k === 'hull' ? c.hullRange : [0, c.max[k]], put = v => Math.max(lo, Math.min(hi, v + +n)); if (k === 'hull') s.hull = put(s.hull); else s.load[k] = put(s.load[k]); }),
    bplanet: () => change(spec => {
      for (const c of [28, 20, 36, 12, 44]) for (const r of [20, 12, 28]) { const hex = hx(c, r); if (!planetProblem(spec, hex)) { const id = newId(spec.planets, 'p'); spec.planets.push({ id, name: `Planet ${spec.planets.length + 1}`, hex }); B.planet = id; return; } }
      return 'There is no clear space for another planet.';
    }),
    bpick: id => { B.planet = id; B.said = ''; render(); },
    bcutp: () => change(spec => {
      const p = here(), st = spec.ships.find(s => s.cls === 'spaceStation' && s.orbit?.planet === p.id); if (st) return `${st.name} orbits this planet. Move or remove the station first.`;
      for (const s of spec.ships) if (s.orbit?.planet === p.id) s.orbit = null; spec.planets.splice(spec.planets.indexOf(p), 1); B.planet = spec.planets[0]?.id ?? null;
    }),
    bgoal: t => change(spec => { spec.goal.type = t; fixTarget(spec); }), bside: t => change(spec => { spec.goal.team = t; fixTarget(spec); }), bfirst: t => change(spec => { spec.first = t; }),
    bundo: () => { const old = B.past.pop(); if (!old) return; Object.assign(B.spec, JSON.parse(old)); if (!me()) B.ship = B.spec.ships[0]?.id ?? null; if (me()) B.team = me().team; if (!here()) B.planet = B.spec.planets[0]?.id ?? null; B.said = ''; keep(); render(); },
    bclip: async () => { const b = document.querySelector('[data-do=bclip]'); try { await navigator.clipboard.writeText(code()); b.textContent = 'Copied'; } catch { $('b-out').select(); b.textContent = 'Press Ctrl+C to copy'; } },
    bdone: () => { const { id } = B.spec; home(id); },
  };
  const fixTarget = spec => { const l = goalShips(spec); if (!l.some(s => s.id === spec.goal.ship)) spec.goal.ship = l[0]?.id ?? null; };

  return { actions, tap, get, draw, own: id => { delete get(id).drawn; keep(); }, list: () => list, open: () => !!B, close: () => { B = null; }, remove: id => { list = list.filter(s => s.id !== id); keep(); }, copy: id => { const s = structuredClone(get(id)); delete s.drawn; s.name = `${s.name} copy`.slice(0, LIMIT.name); return add(s); } };
}
