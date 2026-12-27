// Battles between two people, on screen: the list on the start screen, joining, waiting for each other, and the two
// players that a Session needs. What is stored, and how, is in online.js.
import * as net from './online.js';
import { BATTLES, FIRST, FORTRESS } from './battles.js';
import { CUSTOM } from './custom.js';
import { whoActs } from './rules.js';

/** Is play between two people offered? Off for now (Jacob, 2026-12-27), while hosting is decided. Set it to true to bring it all back. */
export const ONLINE_PLAY = false;

const HERE = 'kh-sa-online', ME = 'kh-sa-me';
const keep = { get: (s, k) => { try { return s().getItem(k); } catch { return null; } }, set: (s, k, v) => { try { if (v == null) s().removeItem(k); else s().setItem(k, v); } catch { /* private mode */ } } };
const tab = () => sessionStorage, browser = () => localStorage;
const CANNOT = 'Your orders cannot be saved here. The owner of this page has to invite you by email as an Editor.';

export function makeLobby({ $, esc, btn, view, setup, builder, deploy, customBattle, cover, insets, launch, decide, header, previewSetup, ownPlaces, getG, setG, dropAsk }) {
  let db = null, state = 'connecting', me = null, people = null, names = {}, games = [], sure = null, said = '', late = false, shown = {};
  const team2 = net.other, nameOf = id => (id === me ? 'you' : names[id] || ''), onCover = () => !!$('olist');
  const foe = () => { const G = getG(); return names[G.net?.game?.seats[team2(G.team)]] || 'your opponent'; }, cap = t => t[0].toUpperCase() + t.slice(1);

  // ---- connecting, once
  async function start() {
    const back = keep.get(tab, HERE), use = k => globalThis.claude?.use?.(k)?.catch?.(() => null) ?? null; let user;
    [db, user] = await Promise.all([use('db'), use('user')]); people = user;
    if (!db) { state = 'none'; return refresh(); }
    me = await user?.id?.() || keep.get(browser, ME); if (!me) { me = 'b_' + crypto.randomUUID(); keep.set(browser, ME, me); }
    state = await user?.can?.('data.write') === false ? 'watch' : 'on'; refresh();
    const slow = setTimeout(() => { late = true; list(); }, 10000);
    db.collection(net.GAMES).onSnapshot(q => {
      if (!q.metadata.fromCache) { clearTimeout(slow); late = false; }
      games = q.docs.map(d => ({ id: d.id, ...d.data() })).filter(g => g.seats && g.setup).sort((a, b) => b.created - a.created); list(); learnNames(games.flatMap(g => Object.values(g.seats)));
    }, () => { clearTimeout(slow); late = true; list(); });
    // A reload, or a new version of the page, goes straight back to the battle that was open.
    try { const b = JSON.parse(back); if (b && !getG() && onCover()) open(b.id, b.team); } catch { /* nothing to go back to */ }
  }
  const refresh = () => { if (onCover() && setup.vs === 'person') cover(); else list(); };
  async function learnNames(ids) {
    const want = [...new Set(ids.filter(i => typeof i === 'string' && i !== me))]; if (!want.length || !people?.profiles) return;
    const got = await people.profiles(want); names = { ...names, ...Object.fromEntries(want.map(i => [i, got[i]?.name || ''])) }; list(); bar();
  }

  // ---- start screen
  function opener(now, bad) {
    if (state === 'none') return '<p class="dim">Online battles need the published page, opened while signed in to Claude.</p>';
    if (state === 'watch') return `<p class="bad">${CANNOT}</p>`;
    return `<div class="row">${btn('olnew', 'Open this battle', { cls: 'go', off: bad || state !== 'on' })}</div><small>${state === 'connecting' ? 'Connecting…' : 'It then appears under Online battles for anyone who can open this page. You can place your ships while you wait.'}</small>`;
  }
  function status(g) {
    if (g.over) return g.over;
    const mine = net.TEAMS.filter(t => g.seats[t] === me), free = net.TEAMS.find(t => !g.seats[t]);
    if (free) return `Nobody plays the ${free} yet`;
    if (!net.ready(g)) return mine.some(t => net.mayPlace(g, t)) ? 'Your ships need placing' : 'Setting up';
    return `Turn ${Number(g.turn) || 1}${g.next ? `, ${mine.includes(g.next) ? 'your move' : `the ${g.next === 'UPF' ? 'UPF' : 'Sathar'} to move`}` : ''}`;
  }
  // Battles still going stand above everything else, so that someone who was invited sees them first. Finished ones are at the end.
  function list() { part('olist', 'Online battles', games.filter(g => !g.over), true); part('odone', 'Finished online battles', games.filter(g => g.over), false); }
  function part(id, title, games, top) {
    const box = $(id); if (!box) return; const said = top && saidNow(), late = top && isLate();
    const html = !games.length && !late && !said ? '' : `<fieldset><legend>${title}</legend>${said ? `<p class="bad">${esc(said)}</p>` : ''}${late ? '<p class="bad">The list cannot be reached right now, so it may be out of date.</p>' : ''}${games.map(g => {
      const mine = net.TEAMS.filter(t => g.seats[t] === me), free = net.TEAMS.filter(t => !g.seats[t]), ok = net.playable(g), who = t => (g.seats[t] ? nameOf(g.seats[t]) || 'someone' : 'open');
      return `<div class="gun"><b>${esc(String(g.title).slice(0, 60))}</b> <small>UPF: ${esc(who('UPF'))}. Sathar: ${esc(who('Sathar'))}.</small><br><small>${esc(ok ? status(g) : 'This battle cannot be opened here')}</small><div class="row">
        ${ok ? mine.map(t => btn('olopen', g.over ? 'See the end' : mine.length > 1 ? `Continue as ${t}` : 'Continue', { arg: `${g.id}|${t}`, cls: g.over ? '' : 'go' })).join('') : ''}${ok && state === 'on' ? free.map(t => btn('oljoin', mine.length ? `Play the ${t} too` : `Join as ${t}`, { arg: `${g.id}|${t}`, cls: mine.length ? '' : 'go' })).join('') : ''}${mine.length || !ok ? btn('oldel', sure === g.id ? 'Tap again to delete for both' : 'Delete', { arg: g.id }) : ''}</div></div>`;
    }).join('')}</fieldset>`;
    if (html !== shown[id] || !box.innerHTML) box.innerHTML = html; shown[id] = html;
  }
  const saidNow = () => said, isLate = () => late && (games.length > 0 || setup.vs === 'person');
  const problem = e => (e?.code === 'invalid_argument' ? CANNOT : e?.code === 'quota_exceeded' ? 'The page\'s storage is full. Delete some finished battles.' : 'That could not be saved. Check your connection and try again.');
  async function attempt(f) { said = ''; try { await f(); } catch (e) { console.error(e); said = problem(e); list(); } }

  // ---- one battle
  function leave() { const G = getG(); G?.net?.close(); if (G?.team) keep.set(tab, HERE, null); $('net').hidden = true; }
  function kindOf(game) { return game.battle === CUSTOM ? customBattle(net.specOf(game)) : BATTLES[game.battle]; }
  const panel = (html, title = 'Online battle', sub = '') => { $('turn').textContent = title; $('phase').textContent = sub; $('orders').innerHTML = html; };
  async function open(id, team) {
    const old = getG(); old?.session?.stop(); old?.net?.close(); dropAsk(); said = ''; sure = null;
    const G = { team, id, trouble: '' }; setG(G); keep.set(tab, HERE, JSON.stringify({ id, team }));
    $('cover').innerHTML = ''; $('fleet').innerHTML = ''; $('logbox').hidden = true; $('dice').hidden = true; view.set(null); view.selected = null; insets();
    const on = () => getG() === G;
    panel(`<h2>Opening the battle…</h2><div class="row">${btn('menu', 'Back')}</div>`);
    const slow = setTimeout(() => { if (on() && !G.loaded) panel(`<h2>Still trying</h2><p class="bad">The battle cannot be reached yet. Check your connection.</p><div class="row">${btn('menu', 'Back')}</div>`); }, 10000);
    G.net = new net.Link(db, id, {
      change: () => { if (on() && G.loaded) step(); },
      clash: () => { if (on()) { G.net.abandon(); open(id, team); } },      // the same person played on in another window
      trouble: (e, fatal) => { if (!on()) return; G.trouble = !e ? '' : fatal ? problem(e) : 'Not saved yet. Trying again…'; bar(); },
    });
    await G.net.ready; clearTimeout(slow); if (!on()) return; G.loaded = true; step();
  }
  /** Looks at the record and does whatever comes next: place ships, wait, start, or stop. */
  function step() {
    const G = getG(), g = G.net.game;
    if (!g) { G.session?.stop(); dropAsk(); $('net').hidden = true; return panel(`<h2>This battle is gone</h2><p>It has been deleted.</p>${btn('menu', 'Back to the start', { cls: 'go' })}`); }
    learnOnce(G, g); bar();
    if (G.session) { if (g.conceded && !G.ended) { G.ended = true; G.session.stop(); dropAsk(); conceded(g); } return; }
    if (!net.playable(g) || g.seats[G.team] !== me) return panel(`<h2>This battle cannot be opened</h2><p>${net.playable(g) ? 'Someone else has that side.' : 'It may have been made by a different version of the game.'}</p>${btn('menu', 'Back to the start', { cls: 'go' })}`);
    if (!G.kind) { G.kind = kindOf(g); setup.side = G.team === 'UPF' ? 'B' : 'A'; if (g.battle !== CUSTOM) setup.battle = g.battle; }
    if (g.conceded) { G.ended = true; return conceded(g); }
    if (net.ready(g)) { G.placing = false; return play(g); }
    if (net.mayPlace(g, G.team)) { if (G.placing) return; G.placing = true; return place(g); }
    G.placing = false; const t = team2(G.team), empty = !g.seats[t]; view.set(null);
    panel(`<h2>${empty ? 'Waiting for a second player' : `Waiting for ${esc(foe())}`}</h2><p>${empty ? `They open this same page and choose <b>Join as ${t}</b> under Online battles.` : `${cap(esc(foe()))} is placing the ${t} ships.`} The battle ${g.battle === CUSTOM || net.setupBy(g, G.team) ? 'starts by itself' : 'moves on by itself'}, and you can leave and come back.</p>
      ${empty ? '<p class="dim">If this page is not shared with them yet, use Share at the top of the page to invite them by email as an Editor. Other people can look but cannot give orders.</p>' : ''}<div class="row">${btn('menu', 'Back')}</div>`, 'Setting up', G.kind.title);
  }
  const learnOnce = (G, g) => { const id = g.seats[team2(G.team)]; if (id && G.asked !== id) { G.asked = id; learnNames([id]); } };
  function place(g) {
    const G = getG(), kind = G.kind, upf = net.setupBy(g, 'UPF');
    G.upf = G.team === 'Sathar' ? upf : null;
    if (g.battle !== FORTRESS && !kind.adv && upf) { const r = Math.max(3, Math.min(37, +upf.planet.slice(2))); setup.rows = [r - 2, r + 2]; }
    if (kind.adv) deploy.useEdge(kind.adv, g.edge); previewSetup(); view.fit();
  }
  function placed() {
    const G = getG(), g = G.net.game, text = JSON.stringify(ownPlaces());
    if (!net.setupBy({ ...g, setup: { ...g.setup, [G.team]: text } }, G.team)) { const n = $('orders').querySelector('.note') || $('orders'); n.insertAdjacentHTML('beforeend', '<span class="bad">That set-up is not allowed. Check every ship.</span>'); return; }
    G.placing = false; panel('<p class="dim">Sending your set-up…</p>', 'Setting up'); view.set(null);
    G.net.note({ setup: { [G.team]: text } });
  }

  // ---- playing
  function play(g) {
    const G = getG(), p = net.paramsOf(g), link = G.net, human = net.sideOf(g, G.team, p); let state, n = link.entries.length;
    try { state = net.replay(g, link.entries.slice(0, n)); } catch (e) {
      console.error(e); return panel(`<h2>This battle cannot go on</h2><p>${e instanceof net.OutOfStep ? 'The rules of the game have changed since these orders were given.' : esc(e.message)}</p>${btn('menu', 'Back to the start', { cls: 'go' })}`);
    }
    Object.assign(G, { human, params: p, seed: g.seed, battle: g.battle });
    // Order number n, checked against this screen's own game before it is used.
    const take = text => { const a = net.unpack(G.session.state, text); n++; return a; };
    const mine = { kind: 'person', decide: async (s, side) => {
      let given = false;
      const own = async () => { const action = await decide(s, side); given = true; const text = net.pack(G.session.state, action); link.append(n, text); return text; };
      const text = link.entries[n] ?? await Promise.race([own(), link.at(n)]);
      if (!given) { G.queue = null; dropAsk(); }     // the same person answered in another window
      bar(); return take(text);
    } };
    const theirs = { kind: 'networked person', decide: async s => {
      if (link.entries[n] == null) { header(s, true); $('orders').innerHTML = `<h2>Waiting for ${esc(foe())}</h2><p class="dim">Their orders play here as soon as they are given. You can leave and come back.</p>`; }
      return take(await link.at(n));
    } };
    launch(G.kind, { state, said: n ? `Turn ${state.turn}, resumed` : '', me: mine, foe: theirs }); bar();
  }
  /** After every order: the record says whose move it is, for the list on the start screen. */
  function played(before, after) {
    const G = getG(), g = G.net.game, next = whoActs(after), name = s => (s ? after.sides[s].name : null); if (!g) return;
    if (after.winner) { G.ended = true; if (!g.over) G.net.note({ over: after.winner === 'draw' ? 'A draw' : `${name(after.winner)} victory`, turn: after.turn, next: null }); }
    else if (whoActs(before) === G.human && name(next) !== g.next) G.net.note({ turn: after.turn, next: name(next) });
  }
  function conceded(g) {
    const G = getG(), won = g.conceded !== G.team;
    panel(`<h2>${team2(g.conceded)} victory</h2><p>${won ? `${cap(esc(foe()))} conceded the battle.` : 'You conceded the battle.'}</p><div class="row">${btn('menu', 'New battle', { cls: 'go' })}</div>`, won ? 'Victory' : 'Defeat'); bar();
  }
  /** The strip at the foot of the panel: who the opponent is, whether orders are saved, and the way out. */
  function bar() {
    const G = getG(), box = $('net'); if (!G?.net?.game || !G.loaded) { box.hidden = true; return; } const g = G.net.game;
    box.hidden = false; const seat = g.seats[team2(G.team)];
    box.innerHTML = `<p>${G.trouble ? `<span class="bad">${esc(G.trouble)}</span>` : `<span class="dim">You play the ${G.team}${seat ? ` against ${esc(foe())}` : ''}. Every order is saved, so you can leave and come back.</span>`}</p>${G.session && !G.ended ? `<div class="row">${btn('menu', 'Leave for now')}${btn('olconcede', G.sure ? 'Tap again to concede' : 'Concede')}</div>` : ''}`;
  }
  const actions = {
    olnew: () => attempt(async () => {
      const id = String(setup.battle).startsWith(CUSTOM + ':') && setup.battle.slice(CUSTOM.length + 1), spec = id ? builder.get(id) : null, battle = BATTLES[setup.battle] ? setup.battle : FIRST, team = setup.side === 'B' ? 'UPF' : 'Sathar';
      const ref = await db.collection(net.GAMES).add(net.newGame({ battle, spec, title: spec ? spec.name : BATTLES[battle].title }, team, me)); if (onCover()) open(ref.id, team);
    }),
    oljoin: a => attempt(async () => {
      const [id, team] = a.split('|'), r = await net.takeSeat(db, id, team, me); if (r === 'ok') { if (onCover()) open(id, team); return; }
      said = { busy: 'Someone else is joining that battle. Try again in a moment.', taken: 'Someone else has just taken that side.', gone: 'That battle has been deleted.' }[r]; list();
    }),
    olopen: a => open(...a.split('|')), olagain: () => { const G = getG(); open(G.id, G.team); },
    oldel: id => { if (sure !== id) { sure = id; list(); return; } sure = null; attempt(() => net.removeGame(db, id)); },
    olconcede: () => { const G = getG(); if (!G.sure) { G.sure = true; bar(); return; } G.net.note({ conceded: G.team, over: `${team2(G.team)} victory`, next: null }); },
  };
  return { start, opener, list, leave, placed, played, actions };
}
