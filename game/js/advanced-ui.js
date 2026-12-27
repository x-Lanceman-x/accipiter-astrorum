// Panels, words and playback for the Advanced game. main.js calls these; no rules are decided here.
import * as adv from './advanced.js';
import { distance, viewFor } from './rules.js';
import { suggestRepairs } from './ai.js';

export const isAdv = state => state?.rules === 'advanced';
export const GUNS = { protonBattery: 'Proton beam battery', electronBattery: 'Electron beam battery', disruptorCannon: 'Disruptor cannon', mine: 'Mines', seeker: 'Seeker missile' };
export const CLASS = { minelayer: 'minelayer', lightCruiser: 'light cruiser', freighter: 'freighter' };
export const SCREENS = { maskingScreen: 'Masking screen', protonScreen: 'Proton screen', electronScreen: 'Electron screen', stasisScreen: 'Stasis screen' };
const SCREEN_HELP = {
  maskingScreen: 'Weakens lasers, in and out. Used up when raised, and lost on any turn or change of speed.', protonScreen: 'Stops most proton beams, but draws in electron beams.',
  electronScreen: 'Stops most electron beams, but draws in proton beams.', stasisScreen: 'Weakens beams and disruptors, but helps torpedoes, mines and seekers to hit.',
};
export const PART = { protonScreen: 'proton screen', electronScreen: 'electron screen', stasisScreen: 'stasis screen', none: 'no defense', combatControl: 'damaged fire control' };
const FAULT = { fire: 'on fire', power: 'screen power', combatControl: 'fire control', navigation: 'navigation', damageControl: 'damage control' };
const low = s => s[0].toLowerCase() + s.slice(1);
const alive = st => Object.values(st.ships).filter(s => s.status === 'active');

/** What the person may see of a full game state, and of a list of events. A Basic game has no secrets but the dice to come. */
export const seen = (state, side) => (isAdv(state) ? viewFor(state, side) : state);
export const seenEvents = (events, state, side) => (isAdv(state) ? adv.eventsFor(events, side) : events);

export const isLocked = (state, id) => !!state.data.locked?.includes(id) && !state.ships[id].data.adv?.navigation;
export const canExit = (state, id) => !!state.data.adv?.exits?.includes(id);
/** The turn an out-of-control ship must keep making this turn, 'L' or 'R', or null. */
export const swerve = s => { const a = s.data.adv; return a?.navigation && a.navTurn && s.mr > 0 ? a.navTurn : null; };
export const carried = (s, type) => s.mounts.reduce((n, m) => n + (m.type === type ? m.ammo || 0 : 0), 0);

/** The part of a ship that a repair or damage event names, in words. */
export function systemName(ship, k, guns) {
  const m = ship.mounts.find(q => q.id === k); if (m) { const same = ship.mounts.filter(q => q.type === m.type); return low(guns[m.type] || m.type) + (same.length > 1 ? ` ${same.indexOf(m) + 1}` : ''); }
  return { adf: 'engines, 1 ADF', mr: 'steering, 1 MR', hull: 'hull, up to 10 points', fire: 'the fire', reflectiveHull: 'reflective hull', icm: 'interceptor launcher', ...Object.fromEntries(Object.entries(SCREENS).map(([q, v]) => [q, low(v)])) }[k] || FAULT[k] || k;
}
/** One line on a fleet card: what is broken, and how the ship can still move. */
export function condition(s, guns) {
  const a = s.data?.adv; if (!a) return '';
  const broken = [...s.mounts.filter(m => m.disabled).map(m => systemName(s, m.id, guns)), ...Object.keys(a.wreckedDefenses).map(k => systemName(s, k, guns)), ...['power', 'combatControl', 'navigation', 'damageControl'].filter(k => a[k]).map(k => FAULT[k])];
  const moves = s.adf < a.baseAdf || s.mr < a.baseMr ? `ADF ${s.adf} of ${a.baseAdf}, MR ${s.mr} of ${a.baseMr}` : '';
  return [a.fire ? '<b class="fire">On fire</b>' : '', moves, broken.length ? `Damaged: ${broken.join(', ')}` : ''].filter(Boolean).join('. ');
}

// tools: { $, esc, btn, short, view, guns, getAsk } from main.js
export function makePanels({ $, esc, btn, short, view, guns, getAsk }) {
  const go = html => { $('orders').innerHTML = html; };

  function screens() {
    const ask = getAsk(), st = ask.state, options = adv.screenOptions(st);
    go(`<h2>Screens</h2><p>Each ship can have one screen up. Powered screens stay up until you lower them.</p>
      ${Object.entries(options).map(([id, o]) => {
        const s = st.ships[id], now = id in ask.raise ? ask.raise[id] : o.up || '', list = Object.keys(SCREENS).filter(t => t === o.up || o.canRaise.includes(t));
        return `<div class="gun"><b>${esc(short(s))}</b><div class="row">${btn('ascreen', 'None', { arg: `${id}|`, cls: now ? '' : 'on', on: !now })}${list.map(t => btn('ascreen', SCREENS[t].replace(' screen', '') + (t === 'maskingScreen' && t !== o.up ? ` (${s.defenses[t]} left)` : ''), { arg: `${id}|${t}`, cls: now === t ? 'on' : '', on: now === t })).join('')}</div>${now ? `<small>${SCREEN_HELP[now]}</small>` : ''}</div>`;
      }).join('')}
      <p class="note"></p><div class="row">${btn('ascreens', 'Continue', { cls: 'go wide' })}</div>`);
  }
  function screenAction() {
    const ask = getAsk(), options = adv.screenOptions(ask.state), raise = {}, lower = [];
    for (const [id, t] of Object.entries(ask.raise)) if ((options[id].up || '') !== t) { if (t) raise[id] = t; else lower.push(id); }
    return { type: 'screens', raise, lower };
  }

  const nearest = (st, hex) => alive(st).filter(s => s.cls !== 'spaceStation' && !(s.docked && /scout|fighter/i.test(s.cls))).map(s => ({ s, d: distance(hex, s.hex) })).sort((a, b) => a.d - b.d)[0];
  function seekers() {
    const ask = getAsk(), st = ask.state, list = ask.seekers;
    go(`<h2>Seeker missiles</h2><p>A released seeker chases the closest ship of <b>either</b> side: 2 hexes this turn, then 2 more each turn. The enemy can see it from then on.</p>
      ${list.map(q => { const n = nearest(st, q.hex), on = ask.fly.has(q.id); return `<div class="gun"><b>Hex ${q.hex}</b> <small>${n ? `closest: ${esc(short(n.s))}${n.s.side === ask.side ? ' (yours)' : ''}, ${n.d} ${n.d === 1 ? 'hex' : 'hexes'}` : ''}</small><div class="row">${btn('aseek', 'Release', { arg: q.id, cls: on ? 'on' : '', on })}</div></div>`; }).join('')}
      <p class="note"></p><div class="row">${btn('aseekers', ask.fly.size ? `Release ${ask.fly.size}` : 'Keep them hidden', { cls: 'go wide' })}</div>`);
    view.marks = { choose: list.filter(q => ask.fly.has(q.id)).map(q => q.hex) }; view.redraw();
  }

  // A mine or a seeker is about to go off beside one of the person's ships.
  function incoming() {
    const ask = getAsk(), r = ask.state.reaction, q = r.shot, t = ask.state.ships[q.target], per = -adv.COMBAT_TABLE[q.weapon].icm; ask.icm ??= 0;
    go(`<h2>${q.weapon === 'mine' ? 'Mines!' : 'Seeker missile!'}</h2><p><b>${esc(short(t))}</b> ${q.weapon === 'mine' ? `flew through a minefield at hex ${q.hex}` : 'has been reached by a seeker missile'}, with a ${q.chance}% chance to be hit. It has ${t.hull} hull points.</p>
      ${interceptors(r.maxIcm, per, ask.icm)}<p class="note"></p><div class="row">${btn('react', 'Confirm', { cls: 'go wide' })}</div>`);
    view.marks = { targets: [t.id], target: t.id }; view.frame([q.hex, t.hex]);
  }
  const interceptors = (max, per, now) => `<p>Launch interceptors? Each one takes ${per}% off its chance. ${max} ready in this hex.</p>${max <= 8
    ? `<div class="row icm">${Array.from({ length: max + 1 }, (_, i) => btn('icm', i, { arg: i, cls: now === i ? 'on' : '', on: now === i })).join('')}</div>`
    : `<label for="icm">Launch <b>${now}</b></label><input id="icm" data-icm="1" type="range" min="0" max="${max}" value="${now}">`}`;

  // ---- repairs
  // ask.fix: { shipId: [{ system, points }] }, one entry for every separate attempt that the damage allows.
  function startRepairs(state, side) {
    const fix = {};
    for (const s of alive(state).filter(q => q.side === side)) {
      const can = adv.repairable(s, adv.optionsOf(state)), rows = Object.entries(can).flatMap(([system, n]) => Array.from({ length: n }, () => ({ system, points: 0 }))); if (!rows.length) continue;
      fix[s.id] = rows; suggest(s, rows);
    }
    return fix;
  }
  function suggest(ship, rows) { for (const r of rows) r.points = 0; for (const p of suggestRepairs(ship)) { const r = rows.find(q => q.system === p.system && !q.points); if (r) r.points = p.points; } }
  function repairs() {
    const ask = getAsk(), st = ask.state, ids = Object.keys(ask.fix); if (!ids.includes(ask.ship)) ask.ship = ids[0];
    const s = st.ships[ask.ship], rows = ask.fix[ask.ship] || [], pool = adv.currentDcr(s), spent = rows.reduce((n, r) => n + r.points, 0);
    go(`<h2>Repairs</h2><p>Share out each ship's damage control points. A job's points are its percent chance to work.</p>
      <div class="tabs">${ids.map(id => btn('aship', esc(short(st.ships[id])), { arg: id, cls: id === ask.ship ? 'on' : '', on: id === ask.ship })).join('')}</div>
      <p><b>${pool - spent}</b> of ${pool} points left. Hull ${s.hull}/${s.maxHull}.</p>
      ${rows.map((r, i) => { const name = r.system === 'fire' ? 'put out the fire' : systemName(s, r.system, guns); return `<div class="step"><span>${name[0].toUpperCase() + name.slice(1)}</span>${btn('afix', '−', { arg: `${i}|-10`, off: !r.points })}<b>${r.points}</b>${btn('afix', '+', { arg: `${i}|10`, off: spent >= pool || r.points >= 89 })}</div>`; }).join('')}
      <p class="note"></p><div class="row">${btn('asuggest', 'Suggest')}${btn('aclear', 'Clear', { off: !spent })}</div><div class="row">${btn('arepair', 'Make repairs', { cls: 'go wide' })}</div>`);
    view.selected = ask.ship; view.redraw();
  }
  const actions = answer => ({
    ascreen: a => { const [id, t] = a.split('|'); getAsk().raise[id] = t; screens(); }, ascreens: () => answer(screenAction()),
    aseek: id => { const f = getAsk().fly; if (!f.delete(id)) f.add(id); seekers(); }, aseekers: () => answer({ type: 'seekers', activate: [...getAsk().fly] }),
    aship: id => { getAsk().ship = id; repairs(); view.frame([getAsk().state.ships[id].hex]); },
    afix: a => { const ask = getAsk(), [i, n] = a.split('|').map(Number), rows = ask.fix[ask.ship], r = rows[i], left = adv.currentDcr(ask.state.ships[ask.ship]) - rows.reduce((t, q) => t + q.points, 0); r.points = Math.max(0, Math.min(89, r.points + Math.min(n, left))); repairs(); },
    asuggest: () => { const ask = getAsk(); suggest(ask.state.ships[ask.ship], ask.fix[ask.ship]); repairs(); }, aclear: () => { const ask = getAsk(); for (const r of ask.fix[ask.ship]) r.points = 0; repairs(); },
    arepair: () => answer({ type: 'repair', plans: Object.fromEntries(Object.entries(getAsk().fix).map(([id, rows]) => [id, rows.filter(r => r.points)]).filter(([, l]) => l.length)) }),
  });
  return { screens, seekers, incoming, interceptors, startRepairs, repairs, actions };
}

// ------------------------------------------------------------------ playback
const RESULT = { power: 'A short circuit cuts power to the screens and interceptors', combatControl: 'Fire control is damaged', navigation: 'Navigation is damaged, so it will swerve out of control', damageControl: 'Damage control is hit', fire: 'Fire breaks out', disaster: 'A disastrous fire: engines and steering are gone' };

/** Marks on the shown ship what one roll on the damage table did, and says it in words. */
function takeDamage(s, e, guns) {
  const a = s.data.adv, k = e.system;
  if (e.effect === 'hull') return e.insteadOf ? 'Nothing left there to break, so the hull is hit' : e.times === 2 ? 'Double damage to the hull' : 'Hull hit';
  if (e.effect === 'adf' || e.effect === 'mr') { s[e.effect] -= e.points; return `${e.effect === 'adf' ? 'Engines' : 'Steering'} hit: ${e.effect.toUpperCase()} falls by ${e.points} to ${s[e.effect]}`; }
  if (e.effect === 'weapon') { const n = systemName(s, k, guns); s.mounts.find(m => m.id === k).disabled = true; return `Its ${n} is knocked out`; }
  if (e.effect === 'defense') { a.wreckedDefenses[k] = s.defenses[k]; s.defenses[k] = typeof s.defenses[k] === 'number' ? 0 : false; if (s.screen?.type === k && k !== 'maskingScreen') s.screen = null; return `Its ${systemName(s, k, guns)} is knocked out`; }
  if (e.effect === 'disaster') { Object.assign(a, { fire: true, damageControl: true, combatControl: true }); s.adf = s.mr = 0; }
  else { a[e.effect] = true; if (e.effect === 'power' && s.screen && s.screen.type !== 'maskingScreen') s.screen = null; }
  return RESULT[e.effect];
}
// After a repair the ship shown catches up with the real one.
const sync = (s, now) => { for (const k of ['adf', 'mr', 'hull', 'mounts', 'defenses', 'data']) s[k] = structuredClone(now[k]); };

/** Shows one Advanced event. Returns false if the event is not one of them. t: { view, st, after, say, name, refresh, wait, dice, guns, sideOf, esc, short } */
export async function playAdvanced(e, t) {
  const { view, st, say, name } = t, s = st.ships[e.ship], o = st.data.adv;
  switch (e.type) {
    case 'damageRoll': { const what = takeDamage(s, e, t.guns), text = `${name(e.ship)}: damage roll ${e.modified}${e.cause === 'fire' ? ' from the fire' : ''}. ${what}`; say(text, 'hit'); t.why(text); t.refresh(); if (e.effect !== 'hull') { view.floatText({ ship: e.ship }, { adf: 'Engines', mr: 'Steering', weapon: 'Weapon', defense: 'Defense', power: 'Power', combatControl: 'Fire control', navigation: 'Navigation', damageControl: 'Damage control', fire: 'Fire!', disaster: 'Disaster!' }[e.effect], '#ffb39f'); await t.wait(1000); } return true; }
    case 'breakRoll': await t.dice({ ...e, hit: e.broke, side: t.sideOf(s), line: `${short(s)}: does it break apart?`, why: `Breaks apart on ${e.chance} or less`, yes: 'It breaks apart', no: 'It holds' }); say(`${name(e.ship)} strains its hull: rolled ${e.roll} against ${e.chance}. ${e.broke ? 'It breaks apart' : 'It holds'}`, e.broke ? 'hit' : ''); await t.wait(500); return true;
    case 'navigationRoll': say(`${name(e.ship)}'s damaged navigation pulls it to the ${e.turn === 'L' ? 'left' : 'right'} this turn`); if (s.data.adv) s.data.adv.navTurn = e.turn; return true;
    case 'gravity': say(`Gravity swings ${name(e.ship)} at ${e.hex}`); return true;
    case 'placed': o[e.kind === 'mine' ? 'mines' : 'seekers'].push({ id: `shown-${e.hex}-${e.kind}`, side: s.side, hex: e.hex, active: false }); { const m = s.mounts.find(q => q.type === e.kind && q.ammo > 0); if (m) m.ammo--; } say(`${name(e.ship)} lays ${e.kind === 'mine' ? 'mines' : 'a seeker'} at ${e.hex}`); t.refresh(); return true;
    case 'minesExplode': o.mines = o.mines.filter(m => m.hex !== e.hex || m.side !== e.side); say(`Mines go off at ${e.hex}`, 'hit'); await view.frame([e.hex, ...e.ships.map(id => st.ships[id].hex)]); t.refresh(); await view.burst(view.at(e.hex), 1.3, 900); return true;
    case 'seekerActivated': { const q = o.seekers.find(x => x.hex === e.hex && x.side === e.side && !x.active); if (q) o.seekers.splice(o.seekers.indexOf(q), 1); o.seekers.push({ id: e.id, side: e.side, hex: e.hex, active: true, speed: 0 }); say(`A ${st.sides[e.side].name} seeker missile wakes at ${e.hex}`, 'hit'); await view.frame([e.hex]); t.refresh(); await t.wait(400); return true; }
    case 'seekerMoved': { const q = o.seekers.find(x => x.id === e.id); await view.frame([...e.path, st.ships[e.target]?.hex]); if (q) await view.moveSeeker(e.id, e.path, t.sideOf(q)); if (q) q.hex = e.path.at(-1); if (e.target) say(`A seeker flies at ${name(e.target)}`); t.refresh(); return true; }
    case 'seekerExplodes': o.seekers = o.seekers.filter(x => x.id !== e.id); if (!e.target) say(`A seeker burns out at ${e.hex}`); t.refresh(); await view.burst(view.at(e.hex), 0.8); return true;
    case 'ordnanceAttack': {
      const q = st.ships[e.target], gun = e.weapon === 'mine' ? 'Mines' : 'Seeker'; spend(st, e.launched);
      await view.frame([e.hex, q.hex]); await t.dice({ ...e, side: st.sides[e.side].name.startsWith('Sathar') ? 'Sathar' : 'UPF', line: `${gun} at ${short(q)}`, why: `Needs ${clamp(e.chance)} or less (${e.base} ${PART[e.defense] || 'reflective hull'}${e.icm ? `, −${e.base - e.chance} interceptors` : ''})` });
      say(`${gun} at ${name(e.target)}, rolled ${e.roll} against ${clamp(e.chance)}. ${e.hit ? 'Hit' : 'Miss'}`, e.hit ? 'hit' : ''); if (e.hit) await view.burst(view.at(q.hex), 0.8); else { view.floatText({ ship: e.target }, 'Miss', '#c9cfc6'); await t.wait(450); } t.refresh(); return true;
    }
    case 'interceptors': { const n = Object.values(e.launched).reduce((a, b) => a + b, 0); spend(st, e.launched); if (n) say(`${n} ${n === 1 ? 'interceptor' : 'interceptors'} launched for ${name(e.target)}`); t.refresh(); return true; }
    case 'repair': {
      const what = systemName(s, e.system, t.guns), done = e.system === 'fire' ? 'the fire is out' : e.system === 'hull' ? `${e.points} hull points restored` : `${what} fixed`;
      say(`${name(e.ship)}, repairs: ${e.fixed ? done : `${what}, no luck${e.hopeless ? '. It cannot be fixed in this battle' : ''}`} (rolled ${e.roll} against ${e.chance})`, e.fixed ? 'hit' : '');
      if (e.fixed) { view.floatText({ ship: e.ship }, 'Repaired', '#9fe0b0'); } sync(s, t.after.ships[e.ship]); t.refresh(); await t.wait(350); return true;
    }
  }
  return false;
  function short(q) { return t.esc(t.short(q)); }
}
const clamp = n => Math.max(5, Math.min(95, n));
const spend = (st, launched) => { for (const [id, n] of Object.entries(launched || {})) if (st.ships[id]) st.ships[id].defenses.icm = Math.max(0, st.ships[id].defenses.icm - n); };
