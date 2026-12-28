// Controls and panels. The person's choices become the same action objects the computer sends.
import { checkAction, reachable, allShots, stepOptions, orbitOptions, neighbor, onMap } from './rules.js';
import { MapView, COLOUR, planetSprite } from './view.js';
import { sprite, isStation } from './ships.js';
import { surpriseAttack, STATION, ZGATA, TURNS_NEEDED } from './scenario.js';
import { BATTLES, FIRST, FORTRESS } from './battles.js';
import * as fk from './fortress.js';
import { computerPlayer, satharSetup, upfSetup, fortressArrival, chooseFire } from './ai.js';
import { Session } from './session.js';
import { CUSTOM, TEAMS, scenarioFor, sideFor, teamFor, goalText, problems, leavingBy, SIZES, RULES, fleetText } from './custom.js';
import { randomBattle, strength } from './random.js';
import { makeBuilder } from './builder.js';
import { legalMoves, moveRisk, forcedSteps } from './advanced.js';
import { marginOf } from './advanced-battles.js';
import { makeDeploy } from './deploy.js';
import * as au from './advanced-ui.js';
import { makeLobby, ONLINE_PLAY } from './lobby.js';

const $ = id => document.getElementById(id), esc = s => String(s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[m]);
const view = new MapView($('map')); globalThis.__view = view;
const GUNS = { laserCannon: 'Laser cannon', laserBattery: 'Laser battery', torpedo: 'Torpedo', assaultRocket: 'Assault rocket', rocketBattery: 'Rocket battery', ...au.GUNS };
const CLASS = { spaceStation: 'space station', frigate: 'frigate', assaultScout: 'assault scout', destroyer: 'destroyer', heavyCruiser: 'heavy cruiser', battleship: 'battleship', assaultCarrier: 'assault carrier', fighter: 'fighter', ...au.CLASS };
const LEVEL = { cadet: ['Cadet', 'Makes some poor choices.'], captain: ['Captain', 'Plans a move ahead, with the odd slip.'], admiral: ['Admiral', 'Plans a move ahead and seldom slips.'] };
const store = { get: k => { try { return JSON.parse(localStorage.getItem('kh-sa-' + k)); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem('kh-sa-' + k, JSON.stringify(v)); } catch { /* private mode */ } } };
let G = null;   // the game being played: { session, human, level, params, seed }, and for a battle between two people also what lobby.js adds
let ask = null; // what the person is deciding now: { state, side, done, ... }

const short = s => s.name.replace(/^(UPFS|UPFB|SAV) /, '');
const sideOf = (st, s) => st.sides[s.side].name.startsWith('Sathar') ? 'Sathar' : 'UPF';
const live = st => Object.values(st.ships).filter(s => s.status === 'active');
const btn = (act, text, o = {}) => `<button data-do="${act}" ${o.arg != null ? `data-arg="${esc(o.arg)}"` : ''} class="${o.cls || ''}" ${o.off ? 'disabled' : ''} ${o.on != null ? `aria-pressed="${!!o.on}"` : ''}>${text}</button>`;
const icon = { F: '<path d="M11 19V4M5 10l6-6 6 6"/>', L: '<path d="M16 19v-6a5 5 0 0 0-5-5H4M8 4 4 8l4 4"/>', R: '<path d="M6 19v-6a5 5 0 0 1 5-5h7M14 4l4 4-4 4"/>' };
const svg = k => `<svg viewBox="0 0 22 22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icon[k]}</svg>`;

function insets() { const b = $('panel').getBoundingClientRect(), wide = innerWidth > 820; view.inset = wide ? { l: 0, t: 40, r: b.width, b: 0 } : { l: 0, t: 40, r: 0, b: b.height }; view.look({}); }
addEventListener('resize', insets);

// ------------------------------------------------------------------ start screen and setup
const setup = { battle: FIRST, side: 'B', vs: 'computer', level: 'cadet', planet: '2820', station: 5, dir: 'cw', edge: 'left', rows: [18, 22], speed: 4, ...(store.get('setup') || {}) };
// A custom scenario is chosen as 'custom:<its id>'. Its data becomes the same kind of entry as the built-in battles.
const builder = makeBuilder({ $, esc, btn, view, store, home: id => { setup.battle = `${CUSTOM}:${id}`; store.set('setup', setup); cover(); } });
const online = () => !!G?.team, startText = () => (online() ? 'Ready' : 'Start the battle');
const deploy = makeDeploy({ $, esc, btn, short, view, setup, online, startText }), panels = makePanelsLater();
const lobby = makeLobby({ $, esc, btn, view, setup, builder, customBattle, cover, insets, deploy, launch, decide, header, previewSetup, ownPlaces, getG: () => G, setG: g => { G = g; }, dropAsk: () => { ask = null; view.marks = {}; view.redraw(); } });
const customId = () => String(setup.battle).startsWith(CUSTOM + ':') ? setup.battle.slice(CUSTOM.length + 1) : null;
function customBattle(spec) {
  const g = spec.goal, size = s => s.hull + (s.cls === 'spaceStation' ? 100 : 0), role = t => g.type === 'last' ? 'win the battle' : g.type === 'destroy' ? (t === g.team ? 'attack' : 'defend') : t === g.team ? 'escape' : 'stop them';
  return { custom: spec, scenario: scenarioFor(spec), title: spec.name, text: [spec.brief, goalText(spec)].filter(Boolean).join(' '), sides: { B: `UPF: ${role('UPF')}`, A: `Sathar: ${role('Sathar')}` }, arrival: () => goalText(spec),
    art: Object.fromEntries(TEAMS.map(t => [t, [...new Set(spec.ships.filter(s => s.team === t).sort((a, b) => size(b) - size(a)).map(s => s.cls))].slice(0, 2)])) };
}
const battle = () => { if (online()) return G.kind; const spec = customId() && builder.get(customId()); return spec ? customBattle(spec) : BATTLES[setup.battle] || BATTLES[FIRST]; };
// The random battle on the start screen. Changing its size or rules draws a new one.
function drawnPanel(spec) {
  const pick = (act, now, names) => Object.entries(names).map(([k, t]) => btn(act, t, { arg: k, cls: k === now ? 'on' : '', on: k === now })).join(''), sum = t => strength(spec.rules, spec.ships.filter(s => s.team === t).map(s => s.cls));
  return `<div class="fleets">${TEAMS.map(t => `<p class="${t}"><b>${t}</b> ${fleetText(spec, t)} <small>Strength ${sum(t)}</small></p>`).join('')}<small>The ${spec.first} fleet moves first. That is a slight handicap, so it gets a little more strength.</small></div>
  <div class="row">${btn('draw', 'Draw another')}${btn('bedit', 'Edit', { arg: spec.id })}${btn('dkeep', 'Keep this one', { arg: spec.id })}</div>
  <fieldset><legend>Fleet size and rules</legend><div class="duo"><div>${pick('dsize', spec.drawn, SIZES)}</div><div>${pick('drules', spec.rules, RULES)}</div></div></fieldset>`;
}
function draw(change = {}) {
  setup.random = { size: 'medium', rules: 'basic', ...setup.random, ...change }; setup.battle = `${CUSTOM}:${builder.draw(randomBattle(setup.random))}`; store.set('setup', setup); cover();
}
function cover() {
  G?.session?.stop(); lobby.leave(); G = null; builder.close(); ask = null; view.set(null); view.marks = {}; view.selected = null; $('dice').hidden = true;
  const saved = store.get('save'), now = battle(), own = now.custom, bad = own ? problems(own) : [], mine = builder.list().filter(c => !c.drawn), person = ONLINE_PLAY && setup.vs === 'person';
  $('cover').innerHTML = `<div class="art" id="art"></div><div class="in"><p class="name">Accipiter Astrorum</p><div id="olist"></div><h1>${esc(now.title)}</h1>
  <div class="row">${Object.entries(BATTLES).map(([k, b]) => btn('battle', b.title, { arg: k, cls: b === now ? 'on' : '', on: b === now })).join('')}${mine.map(c => btn('battle', esc(c.name), { arg: `${CUSTOM}:${c.id}`, cls: c === own ? 'on' : '', on: c === own })).join('')}${btn('draw', 'Random battle', { cls: own?.drawn ? 'on' : '', on: !!own?.drawn })}${btn('bopen', '+ New scenario')}</div>
  <p>${esc(now.text)}</p>
  ${own?.drawn ? drawnPanel(own) : own ? `<div class="row">${btn('bedit', 'Edit', { arg: own.id })}${btn('cdup', 'Duplicate', { arg: own.id })}${btn('cdel', cover.sure === own.id ? 'Tap again to delete' : 'Delete', { arg: own.id })}</div>` : ''}
  <fieldset><legend>You command</legend><div class="row">${btn('side', battle().sides.B, { arg: 'B', cls: setup.side === 'B' ? 'on' : '', on: setup.side === 'B' })}${btn('side', battle().sides.A, { arg: 'A', cls: setup.side === 'A' ? 'on' : '', on: setup.side === 'A' })}</div></fieldset>
  <fieldset><legend>Opponent</legend><div class="row">${Object.entries(LEVEL).map(([k, v]) => btn('level', v[0], { arg: k, cls: !person && setup.level === k ? 'on' : '', on: !person && setup.level === k })).join('')}${ONLINE_PLAY ? btn('person', 'Another person', { cls: person ? 'on' : '', on: person }) : ''}</div><small>${person ? 'Online, each on your own screen.' : `The computer. ${LEVEL[setup.level][1]}`}</small></fieldset>
  ${person ? lobby.opener(now, bad.length) : `<div class="row">${own ? btn('begin', 'Start the battle', { cls: 'go', off: bad.length }) : `${now.quick ? btn('quick', 'Quick start', { cls: 'go' }) : ''}${btn('place', now.place[setup.side], { cls: now.quick ? '' : 'go' })}`}</div>`}${bad.length ? `<p class="bad">${esc(bad[0])}</p>` : ''}
  ${saved ? `<div class="row">${btn('resume', `Resume ${esc(saved.battle === CUSTOM ? saved.params.name : (BATTLES[saved.battle] || BATTLES[FIRST]).title)}, turn ${saved.state.turn}`)}</div>` : ''}<div id="odone"></div><small>A fan-made game with original art.</small></div>`; lobby.list();
  const art = $('art'), W = innerWidth, H = innerHeight, narrow = W < 820;
  const put = (side, k, x, y, size, rot) => { if (!k) return; const c = document.createElement('canvas'), z = Math.round(size); c.width = c.height = z; c.getContext('2d').drawImage(sprite(side, k, 900), 0, 0, z, z); c.style.cssText = `left:${x * W - z / 2}px;top:${y * H - z / 2}px;transform:rotate(${rot}deg)`; art.append(c); };
  const u = narrow ? W * 0.8 : Math.min(W * 0.5, H * 0.85);
  const pl = document.createElement('canvas'); pl.width = pl.height = 760; pl.getContext('2d').drawImage(cover.planet ||= planetSprite(760), 0, 0); const ps = u * 1.75;
  pl.style.cssText = `width:${ps}px;height:${ps}px;left:${(narrow ? 0.85 : 0.93) * W - ps / 2}px;top:${(narrow ? 0.12 : 0.95) * H - ps / 2}px`; art.append(pl);
  cover.sure = null; const { UPF: [base, guard], Sathar: [lead, wing] } = now.art;
  if (narrow) { put('UPF', base, 0.72, 0.13, u * 0.5, 0); put('Sathar', lead, 0.25, 0.1, u * 0.45, 25); }
  else { put('Sathar', lead, 0.6, 0.22, u * 0.72, 24); put('Sathar', wing, 0.82, 0.13, u * 0.4, 24); put('UPF', base, 0.83, 0.62, u * 0.6, 0); put('UPF', guard, 0.6, 0.72, u * 0.36, -40); }
}
const MAP = { cols: 55, rows: 39 }, ring = p => [0, 1, 2, 3, 4, 5].map(f => neighbor(p, f));
const hx = (c, r) => String(c).padStart(2, '0') + String(r).padStart(2, '0');
function params() {
  if (battle().custom) return structuredClone(battle().custom);
  if (setup.battle === FORTRESS) return fortressParams();
  if (battle().adv) return deploy.params(battle().adv);
  const human = { planet: setup.planet, station: ring(setup.planet)[setup.station], dir: setup.dir };
  if (setup.side === 'B') return { ...human, ...(G.sathar ||= satharSetup(setup.planet, setup.level)) };
  if (!G.upf) { G.upf = upfSetup(setup.level); const r = Math.max(3, Math.min(37, +G.upf.planet.slice(2))); setup.rows = [r - 2, r + 2]; }   // start level with the planet
  const c = setup.edge === 'left' ? 1 : 55, facing = setup.edge === 'left' ? 0 : 3;
  return { ...G.upf, speed: setup.speed, sathar: { venomous: { hex: hx(c, setup.rows[0]), facing }, perdition: { hex: hx(c, setup.rows[1]), facing } } };
}
/** In a battle between two people: what this person has placed. */
function ownPlaces() {
  if (battle().adv) return deploy.own(battle().adv);
  const p = params(), b = setup.side === 'B'; clearTimeout(previewSetup.t);
  if (setup.battle === FORTRESS) return b ? p.upf : p.sathar;
  return b ? { planet: p.planet, station: p.station, dir: p.dir } : { speed: p.speed, sathar: p.sathar };
}
function previewSetup() {
  if (setup.battle === FORTRESS) return fortressPanel();
  if (battle().adv) return deploy.open(battle().adv);
  const p = params(), spec = surpriseAttack.setup(p), ships = {};
  for (const s of spec.ships) if (setup.side === 'A' || s.side === 'B') ships[s.id] = { ...s, status: 'active', maxHull: s.hull, path: [], docked: s.docked ? { host: s.docked } : null };
  view.set({ planets: spec.planets, ships, sides: surpriseAttack.sides });
  const b = setup.side === 'B'; view.marks = { choose: b ? ring(setup.planet) : null };
  $('turn').textContent = 'Setting up'; $('phase').textContent = b ? 'Tap the map to move the planet' : 'Choose where your ships arrive';
  $('orders').innerHTML = b ? `<h2>Place Ken'zah Kit</h2><p>The planet is at hex ${setup.planet}. Tap any open hex to put it there. The middle is farthest from the Sathar. Beside the top or bottom edge, Z'Gata has a shorter run to safety. Tap a yellow hex to put the station there.</p>
    <p>The station orbits one hex each turn:</p><div class="row">${btn('dir', 'Clockwise', { arg: 'cw', cls: setup.dir === 'cw' ? 'on' : '' })}${btn('dir', 'Counterclockwise', { arg: 'ccw', cls: setup.dir === 'ccw' ? 'on' : '' })}</div>
    <p class="dim">Both UPF ships start docked. The Sathar then arrive at the left or right edge, and move first.</p><div class="row">${btn('begin', startText(), { cls: 'go wide' })}${btn('menu', 'Back')}</div>`
    : `<h2>Choose your approach</h2><div class="row">${btn('edge', 'Left edge', { arg: 'left', cls: setup.edge === 'left' ? 'on' : '' })}${btn('edge', 'Right edge', { arg: 'right', cls: setup.edge === 'right' ? 'on' : '' })}</div>
    <label for="v-row">Venomous arrives at row <b>${setup.rows[0]}</b></label><input id="v-row" data-row="0" type="range" min="1" max="39" value="${setup.rows[0]}">
    <label for="p-row">Perdition arrives at row <b>${setup.rows[1]}</b></label><input id="p-row" data-row="1" type="range" min="1" max="39" value="${setup.rows[1]}">
    <label for="s-spd">Starting speed <b>${setup.speed}</b></label><input id="s-spd" data-spd="1" type="range" min="0" max="25" value="${setup.speed}">
    <p class="dim">Both ships share one speed. About 4 makes an even fight, and faster favors you. The cruiser can only change speed by 1 each turn and turn once.</p><div class="row">${btn('begin', startText(), { cls: 'go wide' })}${btn('menu', 'Back')}</div>`;
  $('fleet').innerHTML = ''; $('logbox').hidden = true;
}

// ---- Fortress Kdikit: placing whole fleets. Every tap leaves a legal set-up, so there is nothing to undo.
function fleets() {
  const f = setup.fortress ||= {};
  const bad = (check, v) => { try { return check(v).length > 0; } catch { return true; } };
  if (!f.upf || bad(fk.checkUpfSetup, f.upf)) f.upf = fk.suggestedUpf();
  if (!f.sathar || bad(fk.checkSatharSetup, f.sathar)) f.sathar = fk.suggestedSathar('left', 5);
  const ids = setup.side === 'B' ? ['planet', fk.STATION, ...fk.UPF_PLACED] : fk.SATHAR_PLACED;
  if (!ids.includes(f.pick)) f.pick = ids[0];
  return { ...f, ids };
}
function fortressParams() {
  const f = fleets();
  return setup.side === 'B' ? { upf: f.upf, sathar: G.sathar ||= fortressArrival(f.upf.planet, setup.level) } : { upf: G.upf || fk.suggestedUpf(), sathar: f.sathar };
}
const edgeHexes = edge => Array.from({ length: edge === 'left' || edge === 'right' ? 39 : 55 }, (_, i) => edge === 'left' ? hx(1, i + 1) : edge === 'right' ? hx(55, i + 1) : hx(i + 1, edge === 'top' ? 1 : 39));
const planetHexes = () => { const out = []; for (let c = 1; c <= 55; c++) for (let r = 1; r <= 39; r++) if (fk.hexesFromEdge(hx(c, r)) >= fk.PLANET_MARGIN) out.push(hx(c, r)); return out; };
function fortressPanel(said = '') {
  const b = setup.side === 'B', f = fleets(), id = f.pick, spec = fk.fortressKdikit.setup(fortressParams()), ships = {};
  for (const s of spec.ships) if (!b || s.side === 'B') ships[s.id] = { ...s, status: 'active', maxHull: s.hull, path: [], docked: s.docked ? { host: s.docked } : null };
  view.set({ planets: spec.planets, ships, sides: fk.fortressKdikit.sides }); view.selected = ships[id] ? id : null;
  const label = k => k === 'planet' ? 'Planet' : short(ships[k]), place = b ? f.upf.ships[id] : f.sathar.ships[id];
  view.marks = { choose: id === 'planet' ? planetHexes() : id === fk.STATION ? ring(f.upf.planet) : b ? null : edgeHexes(f.sathar.edge) };
  $('turn').textContent = 'Setting up'; $('phase').textContent = b ? 'Choose a ship, then tap the map' : 'Choose where your fleet arrives';
  const speed = b ? place?.speed : f.sathar.speed;
  $('orders').innerHTML = `<h2>${b ? 'Place your fleet' : 'Place the attack'}</h2>
    ${b ? '' : `<p>Every ship starts on one map edge, at one shared speed.</p><div class="row">${fk.EDGES.map(e => btn('fedge', e[0].toUpperCase() + e.slice(1), { arg: e, cls: f.sathar.edge === e ? 'on' : '', on: f.sathar.edge === e })).join('')}</div>`}
    <div class="tabs">${f.ids.map(k => btn('fpick', esc(label(k)), { arg: k, cls: k === id ? 'on' : '', on: k === id })).join('')}</div>
    <p>${id === 'planet' ? `Kdikit is at hex ${f.upf.planet}. Tap a yellow hex to move it. It must be at least 15 hexes from every edge.` : id === fk.STATION ? 'Tap a yellow hex next to the planet. The station orbits one hex each turn, with two fighters aboard.' : `${esc(label(id))} starts at hex ${place.hex}. Tap ${b ? 'any hex' : 'a yellow hex'} to move it.${id === 'infamous' ? ' Its five fighters start aboard.' : ''}`}</p>
    ${id === fk.STATION ? `<div class="row">${btn('fdir', 'Clockwise', { arg: 'cw', cls: f.upf.station.dir === 'cw' ? 'on' : '' })}${btn('fdir', 'Counterclockwise', { arg: 'ccw', cls: f.upf.station.dir === 'ccw' ? 'on' : '' })}</div>` : ''}
    ${place ? `<div class="row">${btn('fturn', 'Turn left', { arg: 5 })}${btn('fturn', 'Turn right', { arg: 1 })}</div><label for="f-spd">${b ? 'Starting speed' : 'Fleet starting speed'} <b>${speed}</b></label><input id="f-spd" data-fspd="1" type="range" min="0" max="${b ? 15 : 25}" value="${speed}">` : ''}
    <p class="note">${said ? `<span class="bad">${esc(said)}</span>` : ''}</p>
    <p class="dim">${b ? 'The Sathar then arrive along one edge, and move first.' : 'The UPF fleet is already in place. You move first.'}</p>
    <div class="row">${btn('begin', startText(), { cls: 'go wide' })}${btn('freset', 'Suggested positions')}${btn('menu', 'Back')}</div>`;
  $('fleet').innerHTML = ''; $('logbox').hidden = true;
}
function fortressTap(hex, ship) {
  const f = fleets(), id = f.pick, b = setup.side === 'B', put = b ? f.upf.ships : f.sathar.ships;
  if (ship && ship !== id && f.ids.includes(ship)) { setup.fortress.pick = ship; fortressPanel(); return; }
  if (id === 'planet') {
    if (fk.hexesFromEdge(hex) < fk.PLANET_MARGIN) return fortressPanel('The planet must be at least 15 hexes from every edge.');
    if (Object.values(put).some(s => s.hex === hex)) return fortressPanel('A ship is in that hex.');
    const i = ring(f.upf.planet).indexOf(f.upf.station.hex); f.upf.planet = hex; f.upf.station.hex = ring(hex)[i]; G.sathar = null;
  } else if (id === fk.STATION) {
    if (!ring(f.upf.planet).includes(hex)) return fortressPanel('The station must be next to the planet.');
    f.upf.station.hex = hex;
  } else {
    if (b && hex === f.upf.planet) return fortressPanel('No ship can start in the planet\'s hex.');
    if (!b && !fk.onEdge(hex, f.sathar.edge)) return fortressPanel(`Your ships must start on the ${f.sathar.edge} edge.`);
    put[id].hex = hex;
  }
  fortressPanel();
}
$('panel').addEventListener('input', e => {
  const d = e.target.dataset, id = e.target.id; if (d.icm && ask) { ask.icm = +e.target.value; e.target.previousElementSibling.querySelector('b').textContent = ask.icm; return; }
  if (d.dspd) { deploy.speed(+e.target.value); e.target.previousElementSibling.querySelector('b').textContent = e.target.value; return; }
  if (d.row != null) setup.rows[+d.row] = +e.target.value; else if (d.spd) setup.speed = +e.target.value; else if (d.fspd) { const f = fleets(); (setup.side === 'B' ? f.upf.ships[f.pick] : f.sathar).speed = +e.target.value; } else return;
  const v = e.target.previousElementSibling.querySelector('b'); v.textContent = e.target.value; clearTimeout(previewSetup.t); previewSetup.t = setTimeout(() => { if (!G || G.session || (online() && !G.placing)) return; previewSetup(); $(id)?.focus(); }, 160);
});

function begin(again, saved) {
  if (saved?.battle === CUSTOM) Object.assign(setup, { battle: `${CUSTOM}:${saved.params.id}`, side: teamFor(saved.params, saved.human) === 'UPF' ? 'B' : 'A', level: saved.level });
  else if (saved) { const b = BATTLES[saved.battle] || BATTLES[FIRST]; Object.assign(setup, { battle: BATTLES[saved.battle] ? saved.battle : FIRST, side: b.adv ? (b.adv.sideFor(saved.params, 'UPF') === saved.human ? 'B' : 'A') : saved.human, level: saved.level }); }
  const p = saved ? saved.params : again ? G.params : params(); store.set('setup', setup); G?.session?.stop();
  const kind = p.goal ? customBattle(p) : battle();   // a custom game goes by the data it began with, even if that has been edited or deleted since
  const team = setup.side === 'B' ? 'UPF' : 'Sathar', human = p.goal ? sideFor(p, team) : kind.adv ? kind.adv.sideFor(p, team) : setup.side, computer = computerPlayer(setup.level), seed = (Math.random() * 2 ** 31) | 0;
  G = { human, params: p, seed, level: setup.level, battle: p.goal ? CUSTOM : setup.battle };
  launch(kind, { state: saved?.state, said: saved ? `Turn ${saved.state.turn}, resumed` : '', me: { kind: 'person', decide }, foe: { kind: 'computer', decide: async (s, side) => { header(s, true); await wait(60); return computer.decide(s, side); } } });
}
// Starts or carries on the battle described by G. `me` and `foe` are the two players.
function launch(kind, { state, said, me, foe }) {
  const { human, params: p, seed } = G; $('cover').innerHTML = ''; insets(); $('log').innerHTML = ''; $('logbox').hidden = false; $('dice').hidden = true;
  G.session = new Session({ scenario: typeof kind.scenario === 'function' ? kind.scenario(p) : kind.scenario, seed, params: p, state, players: { [human]: me, [human === 'A' ? 'B' : 'A']: foe }, onEvents: (events, before, after) => playEvents(au.seenEvents(events, after, human), before, after) });
  const first = au.seen(G.session.state, human); view.set(first, marginOf(first)); view.marks = {}; view.selected = null; fleet(first); say(said || kind.arrival(p), 't');
  view.frame(live(G.session.state).map(s => s.hex)); const mine = G; $('orders').innerHTML = '';
  if (first.winner) return finish(first);
  G.session.run().catch(e => { console.error(e); if (G === mine) { ask = null; $('orders').innerHTML = `<h2>The game stopped</h2><p class="bad">${esc(e.message)}</p>${online() ? btn('olagain', 'Load the battle again', { cls: 'go' }) : ''}${btn('menu', 'Back to the start', { cls: online() ? '' : 'go' })}`; } });
}
const wait = ms => new Promise(r => setTimeout(r, ms / view.speed));

// ------------------------------------------------------------------ the person's turn to decide
function decide(state, side) {
  // A ship that broke apart on the way cannot lay its mines, but the other orders still stand.
  while (state.phase === 'movement' && G.queue?.length) { const a = G.queue.shift(), bad = checkAction(state, a); if (!bad) return a; if (a.type !== 'place') break; }
  G.queue = null;
  return new Promise(done => {
    ask = { state, side, done, drafts: G.keep || {}, aim: {} }; G.keep = null; header(state); $('panel').scrollTop = 0;
    if (state.reaction) reactPanel(); else if (state.phase === 'screens') { ask.raise = {}; if (au.isAdv(state)) panels.screens(); else screenPanel(); }
    else if (state.phase === 'seekers') { ask.seekers = state.data.adv.seekers.filter(q => q.side === side && !q.active); ask.fly = new Set(); panels.seekers(); view.frame([...ask.seekers, ...live(state)].map(q => q.hex)); }
    else if (/^repair/.test(state.phase)) { ask.fix = panels.startRepairs(state, side); panels.repairs(); }
    else if (state.phase === 'movement') {
      const list = movers(); ask.ship = (list.find(s => s.id === view.selected) || list.find(s => !s.docked) || list[0])?.id;
      ask.legal = {}; movePanel(); view.frame([...live(state).map(s => s.hex), ...(ask.legal[ask.ship] || []).map(o => o.hex)]);
    } else { const all = allShots(state); ask.shots = all; ask.gun = null; firePanel(); view.frame(live(state).map(s => s.hex)); }
  });
}
function answer(action) { const a = ask, bad = checkAction(a.state, action); if (bad) { note(bad); return; } ask = null; view.marks = {}; view.redraw(); $('orders').innerHTML = '<p class="dim">Carrying out orders…</p>'; a.done(action); }
const note = t => { const n = $('orders').querySelector('.note'); if (n) n.innerHTML = `<span class="bad">${esc(t)}</span>`; };
function header(st, thinking) {
  const adv = au.isAdv(st), repair = /^repair/.test(st.phase), act = repair ? st.phase.slice(-1) : st.active, mine = act === G.human, who = st.sides[act].name;
  $('turn').textContent = `Turn ${st.turn}${st.data.goal?.turns ? ` of ${st.data.goal.turns}` : ''}`;
  const ph = { screens: adv ? 'screens' : 'masking screens', seekers: 'seeker missiles', mines: 'movement', fires: 'fire', repairA: 'repairs', repairB: 'repairs', movement: 'movement', defensiveFire: 'defensive fire', offensiveFire: 'fire' }[st.phase] || st.phase;
  // Naming the computer's seeker phase would tell the player that it has seekers.
  $('phase').textContent = thinking ? `${online() ? 'Your opponent' : 'The computer'} is choosing: ${adv && (st.phase === 'seekers' || st.phase === 'screens') && !st.reaction ? 'movement' : ph}` : st.reaction ? 'Incoming!' : st.phase === 'defensiveFire' ? `${who} moved. Your defensive fire` : mine ? `Your ${ph}` : `${who} ${ph}`;
}
const movers = () => live(ask.state).filter(s => s.side === ask.side && !isStation(s.cls) && !s.moved && !au.isLocked(ask.state, s.id));
const rockets = s => s.mounts.find(m => m.type === 'assaultRocket');
// Fighters still aboard get their own row of tabs under the base they are on.
const inBay = s => s.docked && s.cls === 'fighter';

// ---- movement
const moveOf = (id, d) => d.orbit || { type: 'move', ship: id, steps: d.steps || '', ...(d.facing != null ? { facing: d.facing } : {}), ...(d.dock ? { dock: d.dock } : {}) };
// Every course a ship may fly, leaving out those that end in a planet if there is any other.
function courses(st, id) { if (!au.isAdv(st)) return reachable(st, id); const all = legalMoves(st, id); return all.filter(o => !o.crashes); }
const routes = id => (ask.legal[id] ||= courses(ask.state, id));
// The steps a ship flies with no orders: straight on, unless damaged navigation makes it swerve.
const coast = s => (au.swerve(s) ? forcedSteps(s, s.speed) : 'F'.repeat(s.speed));
const offMap = h => !onMap(MAP, h);
const edgeName = h => { const [c, r] = [/^(-?\d+):/, /:(-?\d+)$/].map((x, i) => +(x.exec(h)?.[1] ?? (i ? h.slice(2) : h.slice(0, 2)))); return c < 1 ? 'left' : c > MAP.cols ? 'right' : r < 1 ? 'top' : 'bottom'; };
const empty = d => !d || (!d.steps && d.facing == null && !d.orbit && !d.dock);
const planOf = id => { const d = ask.drafts[id] || {}; return stepOptions(ask.state, id, { steps: d.steps || '', ...(d.facing != null ? { facing: d.facing } : {}) }); };
// No course and no orbit is left: the ship will hit the planet whatever the player does.
const doomed = s => !routes(s.id).length && !orbitOptions(ask.state, s.id).length;
// Why a ship with no orders cannot simply carry on, or null.
function idleProblem(s) {
  if (s.docked || s.orbit) return null;
  const o = stepOptions(ask.state, s.id, { steps: coast(s) });
  if (o.problem && doomed(s)) return null;
  if (au.isAdv(ask.state)) {
    if (moveRisk(ask.state, { type: 'move', ship: s.id, steps: coast(s) }).crashes) return doomed(s) ? null : `${short(s)} would hit the planet. Give it a new course.`;
    if (au.swerve(s)) return null;
  }
  return o.problem && orbitOptions(ask.state, s.id).length && !routes(s.id).length ? `${short(s)} is too close to the planet to turn away. It must go into orbit.` : o.left || /already left/.test(o.problem || '') ? `${short(s)} would ${au.isAdv(ask.state) ? 'fly too far to come back' : 'fly off the map'}. Give it a course.` : o.problem || (s.mustEvade && !o.canStop ? `${short(s)} evaded a torpedo, so it must turn in every hex until its turns are used.` : null);
}
function movePanel() {
  const st = ask.state, id = ask.ship, s = st.ships[id]; if (!s) { $('orders').innerHTML = `<h2>Movement</h2><p>You have no ship to move.</p>${btn('commit', 'Continue', { cls: 'go' })}`; return; }
  const d = ask.drafts[id] || {}, o = planOf(id), idle = empty(d), legal = routes(id), adv = au.isAdv(st), swerve = adv && au.swerve(s);
  const crash = q => { const m = moveOf(q.id, ask.drafts[q.id]); return adv && moveRisk(st, m).crashes && !doomed(q) ? `${short(q)} would hit the planet on that course.` : null; };
  const bad = idle ? idleProblem(s) : checkAction(st, moveOf(id, d)) || crash(s), waiting = movers().filter(q => empty(ask.drafts[q.id]) ? idleProblem(q) : checkAction(st, moveOf(q.id, ask.drafts[q.id])) || crash(q));
  const free = o.count === 0 && legal.some(q => q.speed === 0 && !q.left && q.facing !== s.facing), end = legal.find(q => q.hex === o.hex && q.speed === o.count && q.dock.length), host = end && st.ships[end.dock[0]];
  const orb = idle && !s.orbit ? orbitOptions(st, id) : [];
  const what = idle && !s.docked && !s.orbit && doomed(s) ? 'Cannot avoid the planet' : idle ? (s.docked ? (inBay(s) ? 'Staying aboard' : 'Staying docked') : s.orbit ? 'Staying in orbit' : s.speed ? (swerve ? `Swerving ${swerve === 'L' ? 'left' : 'right'}, ${s.speed} hexes` : `Going straight on, ${s.speed} hexes`) : 'Holding still') : d.orbit ? 'Entering orbit' : d.dock ? `Docking with ${esc(short(st.ships[d.dock]))}` : o.left ? (adv ? 'Leaving the battle' : `Leaving by the ${leavingBy(o.path.at(-1))} edge`) : `${o.count === 1 ? 'hex' : 'hexes'} plotted, ${o.turns} of ${o.mr} turns used`;
  const risk = adv && !bad && !(idle && (s.docked || s.orbit)) ? moveRisk(st, idle ? { type: 'move', ship: id, steps: coast(s) } : moveOf(id, d)).breakChance : 0, way = adv ? (idle ? (s.docked || s.orbit ? [] : stepOptions(st, id, { steps: coast(s) }).path) : d.orbit ? [] : o.path) || [] : [], out = way.find(q => offMap(q.hex));
  const advice = !adv ? '' : `${swerve ? `<p class="bad">Navigation is damaged. It turns ${swerve === 'L' ? 'left' : 'right'} in every hex until its turns are used; you choose the speed.</p>` : ''}${risk > 0 ? `<p class="bad">${risk}% chance to break apart on this course.</p>` : ''}${out ? `<p class="dim">${au.canExit(st, id) ? `This course leaves the map by the ${edgeName(out.hex)} edge, for good.` : `This course goes beyond the map. Ships can come back from up to ${marginOf(st)} hexes out.`}</p>` : ''}`;
  const crew = st.data.goal ? `<p class="dim">${esc(st.data.goal.text)}</p>` : id !== ZGATA ? '' : st.data.evacuated ? '<p class="good">The crew is aboard. Leave the map by any edge to win.</p>' : `<p class="dim">Evacuation: ${s.dockedTurns[STATION] || 0} of ${TURNS_NEEDED} full turns docked.</p>`;
  const tab = q => btn('ship', esc(inBay(q) ? short(q).replace(/^(UPF|Sathar) /, '') : short(q)) + (inBay(q) && rockets(q).ammo < rockets(q).maxAmmo ? ' (rearming)' : '') + (empty(ask.drafts[q.id]) ? '' : ' ✓'), { arg: q.id, cls: q.id === id ? 'on' : '', on: q.id === id });
  const outside = movers().filter(q => !inBay(q)), bays = Object.values(st.ships).map(h => [h, movers().filter(q => inBay(q) && q.docked.host === h.id)]).filter(([, l]) => l.length);
  const home = s.cls === 'fighter' && !s.docked && !d.dock ? legal.find(q => q.dock.length) : null, wing = inBay(s) ? rockets(s) : null;
  const bay = wing ? `<p class="dim">${wing.ammo} of ${wing.maxAmmo} rockets. ${wing.ammo < wing.maxAmmo ? 'It rearms after one full turn aboard, unless its base is attacked.' : 'Plot a move to launch it.'}</p>` : '';
  const early = st.ships[id].cls === 'assaultCarrier' && live(st).some(q => q.side === s.side && q.cls === 'fighter' && !q.docked);
  $('orders').innerHTML = `<h2>Movement</h2><div class="tabs">${outside.map(tab).join('')}</div>${bays.map(([h, l]) => `<p class="deck">Aboard ${esc(short(h))}</p><div class="tabs">${l.map(tab).join('')}</div>`).join('')}${bay}${crew}${advice}
    <div class="speed"><b>${idle ? s.speed : o.count ?? 0}</b><span>${what}<br><small>Can move ${o.min === o.max ? o.min : `${o.min} to ${o.max}`} this turn</small></span></div>
    <div class="pad">${btn('step', svg('L') + 'Left', { arg: 'L', off: swerve || !(free || o.next?.includes('L')) || d.orbit })}${btn('step', svg('F') + 'Ahead', { arg: 'F', off: !o.next?.includes('F') || d.orbit })}${btn('step', svg('R') + 'Right', { arg: 'R', off: swerve || !(free || o.next?.includes('R')) || d.orbit })}</div>
    <div class="row">${btn('undo', 'Undo', { off: idle })}${btn('clear', 'Clear', { off: idle })}${host && !d.dock ? btn('dock', `${s.cls === 'fighter' ? 'Land on' : 'Dock with'} ${esc(short(host))}`, { arg: host.id }) : home ? btn('land', `Land on ${esc(short(st.ships[home.dock[0]]))}`) : ''}${early ? btn('first', `Move ${esc(short(s))} first`, { off: !!bad }) : ''}${orb.map((q, i) => btn('orbit', q.dir === 'cw' ? 'Orbit clockwise' : 'Orbit counterclockwise', { arg: i })).join('')}</div>
    ${adv ? dropPanel(s, d, way) : ''}<p class="note">${bad ? `<span class="bad">${esc(bad)}</span>` : waiting.length ? `<span class="bad">${esc(short(waiting[0]))} still needs a course.</span>` : ask.lay ? '' : '<small>Tap a blue hex to go there. Tap it again to change facing.</small>'}</p>
    <div class="row">${btn('commit', 'Move ships', { cls: 'go wide', off: waiting.length })}</div>`;
  view.selected = id; const plots = {};
  for (const [k, v] of Object.entries(ask.drafts)) if (!empty(v) && !v.orbit) { const q = planOf(k); if (q.path) plots[k] = { path: q.path }; }
  if (idle && !s.docked && !s.orbit && s.speed && !bad) plots[id] = { path: stepOptions(st, id, { steps: coast(s) }).path, idle: true };
  ask.orbits = orb; view.marks = { reach: ask.lay ? [] : [...new Set(legal.map(q => q.hex).filter(Boolean))], plots, ...(ask.lay ? { choose: dropsOf(s, d, way).hexes } : {}), drops: Object.values(ask.drafts).flatMap(q => q.drops || []) }; view.redraw();
}
// Mines and seekers go in hexes along the plotted course. Changing the course takes up any that are no longer on it.
function dropsOf(s, d, way) {
  const hexes = s.docked ? [] : [...new Set(d.orbit || !way.length ? [s.hex] : way.map(q => q.hex))].filter(h => !ask.state.planets.some(p => p.hex === h));
  if (d.drops) { d.drops = d.drops.filter(q => hexes.includes(q.hex)); if (!d.drops.length) delete d.drops; }
  return { hexes, list: d.drops || [] };
}
function dropPanel(s, d, way) {
  const have = k => au.carried(s, k); if (s.docked || !(have('mine') || have('seeker'))) { ask.lay = null; return ''; }
  const { list } = dropsOf(s, d, way), used = k => list.filter(q => q.kind === k).length, b = (k, t) => have(k) ? btn('lay', `${t} (${have(k) - used(k)} left)`, { arg: k, cls: ask.lay === k ? 'on' : '', on: ask.lay === k }) : '';
  return `<p class="deck">Lay in secret</p><div class="row">${b('mine', 'Mines')}${b('seeker', 'Seekers')}</div>${ask.lay ? `<small>Tap the yellow hexes on the course to lay ${ask.lay === 'mine' ? 'mines' : 'a seeker'} or take it back. Tap the button again to go back to steering.</small>` : ''}`;
}
function tapDrop(hex) {
  const s = ask.state.ships[ask.ship], d = ask.drafts[s.id] ||= {}, k = ask.lay; if (!(view.marks.choose || []).includes(hex)) return;
  const list = d.drops ||= [], i = list.findIndex(q => q.kind === k && q.hex === hex);
  if (i >= 0) list.splice(i, 1); else if (k === 'mine' && ask.state.data.adv.mines.some(m => m.side === ask.side && m.hex === hex)) { note('You have already mined that hex.'); return; } else if (list.filter(q => q.kind === k).length < au.carried(s, k)) list.push({ kind: k, hex });
  movePanel();
}
function tapMove(hex, ship) {
  if (ask.lay) return tapDrop(hex);
  const own = ship && ask.state.ships[ship], id = ask.ship;
  if (own && own.side === ask.side && !isStation(own.cls) && ship !== id) { ask.ship = ship; movePanel(); return; }
  const by = new Map(), turns = o => o.action.steps.replace(/F/g, '').length;
  for (const o of ask.legal[id]?.filter(q => q.hex === hex && q.action.type !== 'orbit').sort((a, b) => turns(a) - turns(b)) || []) if (!by.has(o.facing)) by.set(o.facing, o);
  if (!by.size) return;
  const list = [...by.values()], i = ask.last?.hex === hex && ask.last.id === id ? (ask.last.i + 1) % list.length : 0, { steps, facing } = list[i].action; ask.last = { hex, id, i };
  const drops = ask.drafts[id]?.drops; ask.drafts[id] = { ...(steps ? { steps } : {}), ...(facing != null ? { facing } : {}), ...(drops ? { drops } : {}) }; movePanel();
}
// Orders for several ships go to the engine one by one; decide() sends the rest as they are asked for.
function commitMoves() {
  // Landings go first, while the base is still where the player saw it.
  const list = Object.entries(ask.drafts).filter(([k, d]) => !empty(d) && !ask.state.ships[k].moved).sort((a, b) => !!b[1].dock - !!a[1].dock).map(([k, d]) => moveOf(k, d));
  for (const [k, d] of Object.entries(ask.drafts)) if (d.drops?.length && !ask.state.ships[k].moved) {
    const s = ask.state.ships[k]; if (empty(d) && !s.orbit && s.speed) list.push({ type: 'move', ship: k, steps: coast(s) });   // it must pass the hexes first
    list.push({ type: 'place', ship: k, items: d.drops });
  }
  G.queue = [...list, { type: 'endMovement' }]; answer(G.queue.shift());
}

// ---- masking screens
function screenPanel() {
  const list = live(ask.state).filter(s => s.side === ask.side && !s.screen && s.defenses.maskingScreen > 0);
  $('orders').innerHTML = `<h2>Masking screens</h2><p>A screen makes lasers much weaker, both coming in and going out. It holds only while the ship keeps a straight course and steady speed.</p>
    ${list.map(s => `<div class="gun"><b>${esc(short(s))}</b> <small>${s.defenses.maskingScreen} left</small><div class="row">${btn('raise', 'Raise a screen', { arg: s.id, cls: ask.raise[s.id] ? 'on' : '', on: !!ask.raise[s.id] })}</div></div>`).join('')}
    <p class="note"></p><div class="row">${btn('screens', 'Continue to movement', { cls: 'go wide' })}</div>`;
}

// ---- fire
const gunName = m => GUNS[m.type] || m.type, key = o => o.ship + '/' + o.mount;
function firePanel() {
  const st = ask.state, def = st.phase === 'defensiveFire', guns = new Map();
  for (const o of ask.shots) { if (!guns.has(key(o))) guns.set(key(o), []); const g = guns.get(key(o)), old = g.findIndex(q => q.target === o.target); if (old < 0) g.push(o); else if (o.chance > g[old].chance) g[old] = o; }
  ask.guns = guns; const n = Object.keys(ask.aim).length;
  // One rocket battery shot a turn, so say when it can be saved and when it is spent.
  const first = (ask.side === 'A') !== def, isRocket = m => m.type === 'rocketBattery';
  const fired = live(st).filter(s => s.side === ask.side && s.mounts.some(m => isRocket(m) && m.ammo > 0 && m.lastTurn === st.turn)).map(s => esc(short(s)));
  const rocketNote = fired.length ? `Rocket battery already fired this turn: ${fired.join(', ')}.` : first && ask.shots.some(o => o.weapon === 'rocketBattery') ? `Each ship fires one rocket battery a turn: now, or in ${def ? 'your own fire' : 'defensive fire'} later this turn.` : '';
  $('orders').innerHTML = `<h2>${def ? 'Defensive fire' : 'Your fire'}</h2><p class="dim">${def ? 'You may shoot at ships anywhere along the path they just flew.' : 'Aim every weapon first, then fire them all together.'}</p>
    ${[...guns].map(([k, list]) => { const s = st.ships[list[0].ship], m = s.mounts.find(q => q.id === list[0].mount); return `<div class="gun"><b>${esc(short(s))}</b>: ${gunName(m)}${m.ammo != null ? ` <small>${m.ammo} left</small>` : ''}<div class="row">${list.map(o => { const on = ask.aim[k] === o; return btn('aim', `${esc(short(st.ships[o.target]))}<i>${o.chance}%</i>`, { arg: k + '|' + o.target, cls: on ? 'on' : '', on }); }).join('')}</div></div>`; }).join('')}
    <p class="note"><small>${guns.size ? 'Chances include range and head-on bonus. The defender may still launch interceptors.' : 'Nothing is in range.'}</small></p>${rocketNote ? `<p><small>${rocketNote}</small></p>` : ''}
    <div class="row">${btn('suggest', 'Aim for me')}${btn('fire', n ? `Fire ${n} ${n === 1 ? 'weapon' : 'weapons'}` : 'Hold fire', { cls: 'go wide' })}</div>`;
  view.marks = { targets: [...new Set(ask.shots.map(o => o.target))], lines: Object.values(ask.aim) }; view.redraw();
}
// ---- interceptors and evasion
function reactPanel() {
  if (!ask.state.reaction.shot.ship) return panels.incoming();
  const st = ask.state, r = st.reaction, q = r.shot, t = st.ships[q.target], s = st.ships[q.ship], type = q.weapon;
  const per = { torpedo: 10, assaultRocket: 5, rocketBattery: 3 }[type]; ask.icm ??= 0;
  $('orders').innerHTML = `<h2>${gunName({ type })} incoming!</h2><p><b>${esc(short(s))}</b> has launched at <b>${esc(short(t))}</b>${q.chance != null ? `, with a ${q.chance}% chance to hit` : ''}. ${esc(short(t))} has ${t.hull} hull points.</p>
    ${au.isAdv(st) && r.maxIcm ? panels.interceptors(r.maxIcm, per, ask.icm) : r.maxIcm ? `<p>Launch interceptors? Each one takes ${per}% off its chance. ${t.defenses.icm} left.</p><div class="row icm">${Array.from({ length: r.maxIcm + 1 }, (_, i) => btn('icm', i, { arg: i, cls: ask.icm === i ? 'on' : '', on: ask.icm === i })).join('')}</div>` : ''}
    ${r.canEvade ? `<div class="row">${btn('evade', 'Evade', { cls: ask.evade ? 'on' : '', on: !!ask.evade })}</div><small>Evading takes ${5 * t.mr}% off, but the ship must use all its turns on its next move.</small>` : ''}
    <p class="note"></p><div class="row">${btn('react', 'Confirm', { cls: 'go wide' })}</div>`;
  view.marks = { targets: [t.id], target: t.id }; view.frame([s.hex, t.hex]);
}

// Made here because the panels need `ask`, which changes with every decision.
function makePanelsLater() { return au.makePanels({ $, esc, btn, short, view, guns: GUNS, getAsk: () => ask }); }
const open = () => { $('cover').innerHTML = ''; insets(); };
const ACT = {
  battle: a => { setup.battle = a; cover(); }, quick: () => { G = {}; if (battle().adv) deploy.reset(battle().adv); if (setup.fortress) setup.fortress = { ...setup.fortress, upf: null, sathar: null }; begin(false); },
  fpick: a => { fleets(); setup.fortress.pick = a; fortressPanel(); }, fdir: a => { fleets().upf.station.dir = a; fortressPanel(); },
  fedge: a => { const f = fleets(); setup.fortress.sathar = fk.suggestedSathar(a, f.sathar.speed); fortressPanel(); },
  fturn: a => { const f = fleets(), s = (setup.side === 'B' ? f.upf : f.sathar).ships[f.pick]; s.facing = (s.facing + +a) % 6; fortressPanel(); },
  freset: () => { setup.fortress = null; G.sathar = null; fortressPanel(); },
  // Fly straight home by the first course that lets the fighter stop at its base.
  land: () => { const o = ask.legal[ask.ship].find(q => q.dock.length), { steps, facing } = o.action; ask.drafts[ask.ship] = { ...(steps ? { steps } : {}), ...(facing != null ? { facing } : {}), dock: o.dock[0] }; movePanel(); },
  // Send one ship ahead of the rest, so that fighters can be given courses to where the carrier has gone.
  first: () => {
    const id = ask.ship, s = ask.state.ships[id], d = ask.drafts[id]; const a = empty(d) ? (s.orbit ? { type: 'orbit', ship: id } : { type: 'move', ship: id, steps: 'F'.repeat(s.speed) }) : moveOf(id, d);
    const bad = checkAction(ask.state, a); if (bad) { note(bad); return; }
    G.keep = Object.fromEntries(Object.entries(ask.drafts).filter(([k, v]) => k !== id && !v.dock)); answer(a);
  },
  side: a => { setup.side = a; cover(); }, level: a => { setup.level = a; setup.vs = 'computer'; cover(); }, person: () => { setup.vs = 'person'; cover(); }, ...lobby.actions, menu: cover,
  ...deploy.actions, ...panels.actions(answer), lay: k => { ask.lay = ask.lay === k ? null : k; movePanel(); },
  place: () => { $('cover').innerHTML = ''; G = {}; insets(); previewSetup(); view.fit(); }, dir: a => { setup.dir = a; previewSetup(); }, edge: a => { setup.edge = a; previewSetup(); }, begin: () => { if (online()) return lobby.placed(); G ||= {}; begin(false); },
  ...builder.actions, bopen: () => { open(); builder.actions.bopen(); }, bedit: a => { open(); builder.actions.bedit(a); }, cdup: a => { setup.battle = `${CUSTOM}:${builder.copy(a)}`; cover(); },
  cdel: a => { if (cover.sure !== a) { cover.sure = a; cover(); cover.sure = a; return; } builder.remove(a); setup.battle = FIRST; store.set('setup', setup); cover(); },
  draw: () => draw(), dsize: size => draw({ size }), drules: rules => draw({ rules }), dkeep: id => { builder.own(id); cover(); },
  again: () => begin(true), resume: () => begin(false, store.get('save')),
  ship: a => { ask.ship = a; ask.lay = null; movePanel(); view.frame([ask.state.ships[a].hex, ...ask.legal[a].filter(o => o.hex).map(o => o.hex)]); },
  step: k => {
    const id = ask.ship, o = planOf(id), d = ask.drafts[id] ||= {}; if (d.orbit) return; delete d.dock;
    if (k !== 'F' && o.count === 0) { const f = ((d.facing ?? ask.state.ships[id].facing) + (k === 'R' ? 1 : 5)) % 6; d.facing = f; if (f === ask.state.ships[id].facing) delete d.facing; }
    else if (o.next?.includes(k)) d.steps = (d.steps || '') + k;
    const s = ask.state.ships[id], way = au.swerve(s); if (way && k === 'F' && (d.steps.match(/F/g) || []).length <= s.mr) d.steps += way;
    movePanel();
  },
  undo: () => { const d = ask.drafts[ask.ship]; if (d.dock) delete d.dock; else if (d.orbit) delete d.orbit; else if (d.steps) d.steps = d.steps.slice(0, au.swerve(ask.state.ships[ask.ship]) && !d.steps.endsWith('F') ? -2 : -1); else delete d.facing; if (d.steps === '') delete d.steps; movePanel(); },
  clear: () => { delete ask.drafts[ask.ship]; movePanel(); }, dock: a => { (ask.drafts[ask.ship] ||= {}).dock = a; movePanel(); }, orbit: a => { ask.drafts[ask.ship] = { orbit: ask.orbits[a] }; movePanel(); },
  commit: commitMoves,
  raise: a => { if (ask.raise[a]) delete ask.raise[a]; else ask.raise[a] = 'maskingScreen'; screenPanel(); }, screens: () => answer({ type: 'screens', raise: ask.raise }),
  aim: a => { const [k, t] = a.split('|'), o = ask.guns.get(k).find(q => q.target === t); if (ask.aim[k] === o) delete ask.aim[k]; else ask.aim[k] = o; firePanel(); },
  suggest: () => { ask.aim = {}; for (const q of chooseFire(ask.state, ask.side).shots) { const o = ask.guns.get(key(q))?.find(p => p.target === q.target); if (o) ask.aim[key(q)] = o; } firePanel(); },
  fire: () => answer({ type: 'fire', shots: Object.values(ask.aim).map(o => ({ ship: o.ship, mount: o.mount, target: o.target, ...(o.at != null ? { at: o.at } : {}) })) }),
  icm: a => { ask.icm = +a; reactPanel(); }, evade: () => { ask.evade = !ask.evade; reactPanel(); }, react: () => answer({ type: 'react', icm: ask.icm, evade: !!ask.evade }),
  focus: a => { const s = G?.session?.state.ships[a]; if (!s || s.status !== 'active') return; if (ask?.legal && movers().some(q => q.id === a)) { ACT.ship(a); return; } view.selected = a; view.frame([s.hex]); },
};
document.addEventListener('click', e => { const b = e.target.closest('[data-do]'); if (b && !b.disabled) { const k = b.dataset.do, arg = b.dataset.arg; ACT[k](arg); const q = document.querySelector(`[data-do="${k}"]${arg != null ? `[data-arg="${CSS.escape(arg)}"]` : ''}`); q?.focus({ preventScroll: true }); } });
document.addEventListener('keydown', e => {
  if (!ask?.legal || /INPUT|BUTTON/.test(document.activeElement?.tagName) && (e.key === 'Enter' || e.key === ' ')) return;
  const k = { ArrowUp: ['step', 'F'], ArrowLeft: ['step', 'L'], ArrowRight: ['step', 'R'], Backspace: ['undo'], Escape: ['clear'] }[e.key];
  if (k && !(k[0] === 'undo' && empty(ask.drafts[ask.ship]))) { e.preventDefault(); ACT[k[0]](k[1]); }
});
$('zin').onclick = () => view.zoomAt(view.mid().x, view.mid().y, 1.35); $('zout').onclick = () => view.zoomAt(view.mid().x, view.mid().y, 1 / 1.35); $('zfit').onclick = () => view.fit();
$('fast').onclick = () => { view.speed = view.speed > 1 ? 1 : 3; $('fast').classList.toggle('on', view.speed > 1); $('fast').setAttribute('aria-pressed', view.speed > 1); };
view.onHover = h => { if (view.marks.hover !== h) { view.marks.hover = h; view.redraw(); } };
view.onTap = (hex, ship) => {
  if (builder.open()) return builder.tap(hex, ship);
  if (online() && !G.session && !G.placing) return;
  if (G && !G.session && battle().adv) return deploy.tap(hex, ship);
  if (G && !G.session && setup.battle === FORTRESS) return fortressTap(hex, ship);
  if (G && !G.session && setup.side === 'B') { const i = ring(setup.planet).indexOf(hex); if (i >= 0) setup.station = i; else if (ring(hex).every(h => onMap(MAP, h)) && hex !== setup.planet) { setup.planet = hex; G.sathar = null; } previewSetup(); return; }
  if (ask?.legal) return tapMove(hex, ship);
  if (ask?.fly) { const q = ask.seekers.find(x => x.hex === hex); if (q) ACT.aseek(q.id); return; }
  if (ask?.fix && ship && ask.fix[ship]) return ACT.aship(ship);
  if (ask?.guns && ship) { for (const [k, l] of ask.guns) { const o = l.find(q => q.target === ship); if (o && !ask.aim[k]) { ask.aim[k] = o; break; } } firePanel(); return; }
  if (ship) { view.selected = ship; view.redraw(); }
};

// ------------------------------------------------------------------ fleet cards and log
function fleet(st) {
  $('fleet').innerHTML = Object.values(st.ships).map(s => {
    const adv = au.isAdv(st), side = sideOf(st, s), gone = s.status !== 'active', arms = s.mounts.filter(m => !adv || !m.disabled).map(m => (GUNS[m.type] || m.type) + (m.ammo != null ? ` ${m.ammo}` : '')), D = s.defenses;
    const n = {}; for (const a of arms) n[a] = (n[a] || 0) + 1; const armed = Object.entries(n).map(([k, v]) => v > 1 ? `${v} ${k.toLowerCase().replace('battery', 'batteries')}` : k.toLowerCase());
    if (D.icm) armed.push(`interceptors ${D.icm}`); if (D.maskingScreen) armed.push(`masking screens ${D.maskingScreen}`);
    if (adv) for (const k of ['protonScreen', 'electronScreen', 'stasisScreen']) if (D[k]) armed.push(au.SCREENS[k].toLowerCase());
    const state = adv && !gone ? au.condition(s, GUNS) : '', now = gone ? (s.status === 'left' ? 'Left the map' : 'Destroyed') : s.docked ? (s.cls === 'fighter' ? 'Aboard' : 'Docked') : s.orbit ? 'In orbit' : `Speed ${s.speed}`;
    return `<button class="unit ${side} ${gone ? 'gone' : ''}" data-do="focus" data-arg="${s.id}"><canvas width="104" height="104" data-s="${side}" data-k="${s.cls}"></canvas><span><b>${esc(short(s))}</b> <small>${CLASS[s.cls] || s.cls}</small></span><span class="sp">${now}</span><span class="bar"><span style="width:${Math.max(0, s.hull) / s.maxHull * 100}%"></span></span><span class="arm">Hull ${Math.max(0, s.hull)}/${s.maxHull}${armed.length ? '. ' + armed.join(', ') : ''}${s.screen ? `. ${adv ? au.SCREENS[s.screen.type] : 'Screen'} up` : ''}${state ? `<br><span class="hurt">${state}</span>` : ''}</span></button>`;
  }).join('');
  for (const c of $('fleet').querySelectorAll('canvas')) c.getContext('2d').drawImage(sprite(c.dataset.s, c.dataset.k), 0, 0, 104, 104);
}
function say(t, cls = '') { const li = document.createElement('li'); li.className = cls; li.textContent = t; $('log').prepend(li); }

// ------------------------------------------------------------------ playing back what happened
const PART = { reflectiveHull: 'reflective hull', maskingScreen: 'masking screen', headOn: 'head-on', range: 'range', evasion: 'evasion', icm: 'interceptors', ...au.PART };
function dice(e, st) {
  const shooter = st.ships[e.ship], target = st.ships[e.target];
  const sum = e.parts.map(p => `${p.value < 0 ? '−' : p === e.parts[0] ? '' : '+'}${Math.abs(p.value)} ${PART[p.label] || p.label}`).join(', ');
  return roll({ roll: e.roll, hit: e.hit, side: sideOf(st, shooter), line: `${esc(short(shooter))}, ${gunName({ type: e.weapon }).toLowerCase()} at ${esc(short(target))}`, why: `Needs ${Math.max(5, Math.min(95, e.chance))} or less (${sum})` });
}
// Rolls the two dice on screen. line, why and the results are ready-made HTML.
async function roll({ roll, hit, side, line: about, why, yes = 'Hit', no = 'Miss' }) {
  const box = $('dice'); box.hidden = false; box.style.setProperty('--c', COLOUR[side]);
  const show = (r, line, why) => { const v = r === 100 ? ['0', '0'] : [Math.floor(r / 10), r % 10]; box.innerHTML = `<div class="d10"><span>${v[0]}</span><span>${v[1]}</span></div><div><strong>${line}</strong><br><small>${about}</small></div><div class="why">${why}</div>`; };
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) for (let i = 0; i < 7 / view.speed; i++) { show(1 + Math.random() * 99 | 0, 'Rolling…', why); await wait(65); }
  show(roll, hit ? yes : no, why);
}

async function playEvents(events, before, after) {
  if (online()) lobby.played(before, after); else store.set('save', after.winner ? null : { battle: G.battle, state: after, human: G.human, level: G.level, params: G.params });
  before = au.seen(before, G.human); after = au.seen(after, G.human);
  const st = structuredClone(before), name = id => short(st.ships[id]), mine = G; view.state = st; view.pose = {}; view.redraw();
  const refresh = () => { fleet(st); view.redraw(); }, tools = { view, st, after, say, name, refresh, wait, dice: roll, guns: GUNS, sideOf: s => sideOf(st, s), esc, short, why: t => { const w = $('dice').querySelector('.why'); if (w) w.textContent = t; } };
  if (events.some(e => e.type === 'moved')) await view.frame(events.filter(e => e.type === 'moved').flatMap(e => [e.from.hex, e.path.at(-1).hex]).concat(live(st).filter(s => s.docked).map(s => s.hex)));
  for (let i = 0; i < events.length; i++) {
    const e = events[i]; if (G !== mine) return; const s = st.ships[e.ship];
    if (au.isAdv(st) && await au.playAdvanced(e, tools)) continue;
    if (e.type === 'moved') {
      // A ship that dies on the way stops where it died.
      if (au.isAdv(st) && after.ships[e.ship].status === 'destroyed') { const n = e.path.findIndex((p, k) => k && p.hex === after.ships[e.ship].hex); if (n > 0) e.path = e.path.slice(0, n + 1); }
      const riders = live(st).filter(q => q.docked?.host === e.ship); s.docked = null; s.path = e.path; s.speed = e.speed; s.orbit = e.orbit || null;
      if (e.path.length > 1 || e.path[0].facing !== s.facing) await view.moveShip(e.ship, e.path);
      const end = e.path.at(-1); s.hex = end.hex; s.facing = end.facing; for (const q of riders) q.hex = end.hex; view.pose = {}; refresh();
      if (!isStation(s.cls) && !e.leaves) say(`${name(e.ship)} moves to ${end.hex}, ${e.orbit ? 'in orbit' : `speed ${e.speed}`}`);
    } else if (e.type === 'docked') { s.docked = { host: e.host }; s.speed = 0; say(`${name(e.ship)} docks with ${name(e.host)}`, 'hit'); refresh(); }
    else if (e.type === 'leftMap') { s.status = 'left'; say(`${name(e.ship)} leaves the map`, 'hit'); refresh(); }
    else if (e.type === 'screenUp') { s.screen = { type: e.screen }; say(`${name(e.ship)} raises ${e.screen === 'electronScreen' ? 'an' : 'a'} ${(au.SCREENS[e.screen] || 'Masking screen').toLowerCase()}`); refresh(); await wait(500); }
    else if (e.type === 'screenDown') { s.screen = null; say(`${name(e.ship)}'s screen disperses`); refresh(); }
    else if (e.type === 'fired') { const ids = e.shots.flatMap(q => [q.hex, st.ships[q.ship].hex]); await view.frame(ids); }
    else if (e.type === 'shot') {
      if (e.wasted) { say(`${name(e.ship)}'s ${gunName({ type: e.weapon }).toLowerCase()} is wasted: ${name(e.target)} is already gone`); continue; }
      view.selected = null; await Promise.all([dice(e, st), wait(250)]);
      const m = st.ships[e.ship].mounts.find(q => q.id === e.mount); if (m.ammo) m.ammo--;
      await view.shot({ from: { ship: e.ship }, to: { ship: e.target, hex: e.hex }, weapon: e.weapon, hit: e.hit, side: sideOf(st, st.ships[e.ship]) });
      say(`${name(e.ship)}: ${gunName({ type: e.weapon }).toLowerCase()} at ${name(e.target)}, rolled ${e.roll} against ${Math.max(5, Math.min(95, e.chance))}. ${e.hit ? 'Hit' : 'Miss'}`, e.hit ? 'hit' : '');
      if (!e.hit) { view.floatText({ ship: e.target, hex: e.hex }, 'Miss', '#c9cfc6'); await wait(450); }
    } else if (e.type === 'damage') {
      s.hull = e.hull; view.floatText({ ship: e.ship }, `−${e.amount}`, '#ffe278'); refresh();
      const from = e.dice ? ` (dice ${e.dice.join(' + ')}${e.weapon === 'assaultRocket' ? ', plus 4' : ''}${e.halved ? ', halved by the screen' : ''})` : e.reason ? `, ${e.reason}` : e.weapon === 'fire' ? ' from the fire' : '';
      say(`${name(e.ship)} takes ${e.amount} damage${from}. Hull ${e.hull}`, 'hit'); const w = $('dice').querySelector('.why'); if (w && e.dice) w.textContent = `Damage ${e.amount}${from}`; await wait(1000);
    } else if (e.type === 'destroyed') { say(`${name(e.ship)} ${au.isAdv(st) && /broke apart|crashed/.test(e.reason || '') ? e.reason : 'is destroyed'}`, 'hit'); s.status = 'destroyed'; await view.explode(e.ship); refresh(); await wait(500); }
    else if (e.type === 'evacuated') { say("Doliin Bay's crew is aboard Z'Gata. The station's guns fall silent.", 'hit'); $('phase').textContent = 'The crew is aboard'; await wait(900); }
    else if (e.type === 'rearmed') say(`${name(e.ship)} is rearmed at ${name(e.host)}`, 'hit');
    else if (e.type === 'turnEnd') say(`Turn ${e.turn + 1}`, 't');
    else if (e.type === 'phase') { if (i === events.length - 1) header(after); }
    else if (e.type === 'gameOver') { view.set(after); fleet(after); await wait(700); finish(after); }
  }
  view.set(after); fleet(after); if (!after.queue.length) { clearTimeout(playEvents.t); playEvents.t = setTimeout(() => { $('dice').hidden = true; }, 1800); }
}
function finish(st) {
  const draw = st.winner === 'draw', won = st.winner === G.human, head = draw ? 'A draw' : `${st.sides[st.winner].name} victory`; view.marks = {}; ask = null; $('turn').textContent = draw ? 'Draw' : won ? 'Victory' : 'Defeat'; $('phase').textContent = `Turn ${st.turn}`;
  $('orders').innerHTML = `<h2>${head}</h2><p>${esc(st.winReason)}</p><p>${draw ? 'Neither side carried the day.' : won ? 'You did it.' : 'The other side carried the day.'} The battle lasted ${st.turn} ${st.turn === 1 ? 'turn' : 'turns'}.</p><div class="row">${online() ? '' : btn('again', 'Same setup again', { cls: 'go wide' })}${btn('menu', 'New battle')}</div>`;
  $('panel').scrollTop = 0; say(`${head}. ${st.winReason}`, 't');
}
globalThis.__game = () => ({ G, ask, ACT });
insets(); cover(); if (ONLINE_PLAY) lobby.start();
