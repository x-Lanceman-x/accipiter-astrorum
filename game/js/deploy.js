// The set-up screen for the Advanced battles: place each ship, and lay mines and seekers before The Stand.
// Every tap leaves a legal set-up. Works on plain data; the battle itself says what is legal.
import { neighbors, parseHex } from './rules.js';
import { STOCK, computerPlaces } from './advanced-battles.js';
import { LEVELS } from './ai.js';

// tools: { $, esc, btn, short, view, setup } from main.js. `setup.deploy` keeps the person's places for each battle.
export function makeDeploy({ $, esc, btn, short, view, setup, online = () => false, startText = () => 'Start the battle' }) {
  let B = null, pick = null;    // the battle being set up, and the tab that taps apply to
  const team = () => (setup.side === 'B' ? 'UPF' : 'Sathar');
  const all = () => (setup.deploy ||= {});
  function places(battle) {
    const p = all()[battle.id]; let ok = false; try { ok = p && !battle.check(p, 'UPF').length && !battle.check(p, 'Sathar').length; } catch { /* an old save */ }
    return ok ? p : (all()[battle.id] = battle.suggested('left', 5));
  }
  /** The whole set-up, with the computer's side placed by the computer. */
  function params(battle) {
    const me = team(), mine = places(battle), p = computerPlaces(battle, me === 'UPF' ? 'Sathar' : 'UPF', mine.edge, LEVELS[setup.level].speed);
    for (const u of battle.units) if (u.team === me && p.ships[u.id]) p.ships[u.id] = mine.ships[u.id];
    if (me === 'UPF') for (const k of ['station', 'mines', 'seekers']) if (mine[k]) p[k] = mine[k];
    if (p.first) p.first = Math.random() < 0.5 ? 'UPF' : 'Sathar';
    return structuredClone(p);
  }
  /** For a battle between two people: the edge is settled already, and each places only its own side. */
  const useEdge = (battle, edge) => { if (places(battle).edge !== edge) all()[battle.id] = battle.suggested(edge, 5); };
  function own(battle) {
    const me = team(), p = places(battle), out = { ships: {} };
    for (const u of battle.units) if (u.team === me && p.ships[u.id]) out.ships[u.id] = p.ships[u.id];
    if (me === 'UPF') for (const k of ['station', 'mines', 'seekers']) if (p[k]) out[k] = p[k];
    return structuredClone(out);
  }
  const reset = (battle, edge) => { all()[battle.id] = battle.suggested(edge ?? (Math.random() < 0.5 ? 'left' : 'right'), LEVELS[setup.level].speed); };

  const tabs = () => B.units.filter(u => u.team === team() && !u.base).map(u => u.id).concat(B.mines && team() === 'UPF' ? ['mines', 'seekers'] : []);
  function open(battle) { B = battle; pick = null; render(); view.fit(); }
  function render(said = '') {
    const p = places(B), me = team(), ids = tabs(); if (!ids.includes(pick)) pick = ids[0];
    const u = B.units.find(q => q.id === pick), spec = (B.mines ? B.scenario() : B.scenario(p)).setup(p), side = B.sideFor(p, me), ships = {};
    for (const s of spec.ships) if (s.side === side) ships[s.id] = { data: {}, screen: null, ...s, status: 'active', hull: 1, maxHull: 1, path: [], docked: s.docked ? { host: s.docked } : null };
    const other = side === 'A' ? 'B' : 'A', name = B.sideFor(p, 'UPF') === 'A' ? ['UPF', 'Sathar'] : ['Sathar', 'UPF'];
    view.set({ rules: 'advanced', planets: spec.planets, ships, sides: { A: { name: name[0] }, B: { name: name[1] } }, data: { adv: { mines: spec.data.adv.mines.filter(m => m.side !== other), seekers: spec.data.adv.seekers.filter(m => m.side !== other) } } }, 0);
    view.selected = u ? pick : null; const zone = u?.cls === 'spaceStation' ? neighbors(B.planet) : u ? B.zone(p, u) : null; view.marks = { choose: zone };
    const s = u && p.ships[u.id], station = u?.cls === 'spaceStation', fixed = u && !station ? B.speedOf(u) : null, laid = !u && p[pick], n = laid && (pick === 'mines' ? STOCK.mine : STOCK.seeker), aboard = B.units.filter(q => q.base === pick).length;
    const label = k => (k === 'mines' ? `Mines ${p.mines.length}` : k === 'seekers' ? `Seekers ${p.seekers.length}` : esc(short(B.units.find(q => q.id === k))));
    $('turn').textContent = 'Setting up'; $('phase').textContent = laid ? 'Tap the map to lay or pick up' : 'Choose a ship, then tap the map';
    $('orders').innerHTML = `<h2>${me === 'UPF' ? 'Place your fleet' : 'Place the attack'}</h2>
      ${online() ? `<p>${B.mines ? (me === 'UPF' ? 'The Sathar come from' : 'You come from') : 'You start at'} the ${B.mines ? p.edge : B.edgeOf(p, me)} edge.</p>` : `<p>${B.mines ? (me === 'UPF' ? 'The Sathar come from:' : 'You come from:') : 'You start at:'}</p><div class="row">${['left', 'right'].map(e => btn('dedge', `${e === 'left' ? 'Left' : 'Right'} edge`, { arg: e, cls: (B.mines ? p.edge : B.edgeOf(p, me)) === e ? 'on' : '', on: (B.mines ? p.edge : B.edgeOf(p, me)) === e })).join('')}</div>`}
      <div class="tabs">${ids.map(k => btn('dpick', label(k), { arg: k, cls: k === pick ? 'on' : '', on: k === pick })).join('')}</div>
      <p>${laid ? `${laid.length} of ${n} laid. Tap a hex to lay ${pick === 'mines' ? 'mines' : 'a seeker'}, or tap ${pick === 'mines' ? 'mines' : 'one'} to pick up. The rest stay aboard the minelayer. The enemy cannot see them.` : station ? 'Tap a yellow hex next to the planet. The station orbits one hex each turn.' : `${esc(short(u))} starts at hex ${s.hex}. Tap ${zone ? 'a yellow hex' : 'any hex'} to move it.`}${aboard ? ` ${aboard} fighters start aboard.` : ''}</p>
      ${station ? `<div class="row">${btn('ddir', 'Clockwise', { arg: 'cw', cls: p.station.dir === 'cw' ? 'on' : '' })}${btn('ddir', 'Counterclockwise', { arg: 'ccw', cls: p.station.dir === 'ccw' ? 'on' : '' })}</div>` : ''}
      ${s ? `<div class="row">${btn('dturn', 'Turn left', { arg: 5 })}${btn('dturn', 'Turn right', { arg: 1 })}</div>${fixed != null ? `<p class="dim">The whole convoy starts at speed ${fixed}.</p>` : `<label for="d-spd">Starting speed <b>${s.speed}</b></label><input id="d-spd" data-dspd="1" type="range" min="0" max="25" value="${s.speed}">`}` : ''}
      ${laid ? `<div class="row">${btn('dclear', 'Pick up all', { off: !laid.length })}</div>` : ''}
      <p class="note">${said ? `<span class="bad">${esc(said)}</span>` : ''}</p>
      <p class="dim">${B.mines ? 'The Sathar move first.' : 'A die roll decides who moves first.'}</p>
      <div class="row">${btn('begin', startText(), { cls: 'go wide' })}${btn('dreset', 'Suggested positions')}${btn('menu', 'Back')}</div>`;
    $('fleet').innerHTML = ''; $('logbox').hidden = true;
  }
  function tap(hex, ship) {
    const p = places(B), u = B.units.find(q => q.id === pick); parseHex(hex);
    if (u && ship && ship !== pick && tabs().includes(ship)) { pick = ship; return render(); }
    if (hex === B.planet) return render('The planet is in that hex.');
    if (!u) {
      const list = p[pick], i = list.indexOf(hex);
      if (i >= 0) list.splice(i, 1); else if (list.length >= (pick === 'mines' ? STOCK.mine : STOCK.seeker)) return render('All of them are laid. Pick one up first.'); else list.push(hex);
    } else if (u.cls === 'spaceStation') { if (!neighbors(B.planet).includes(hex)) return render('The station must be next to the planet.'); p.station.hex = hex; }
    else { const zone = B.zone(p, u); if (zone && !zone.includes(hex)) return render('Your ships must start on the marked edge.'); p.ships[pick].hex = hex; }
    render();
  }
  const actions = {
    // In Close Escort the edge is stored as the UPF's; in The Stand it is where the Sathar arrive.
    dedge: e => { const mine = B.mines || team() === 'UPF' ? e : e === 'left' ? 'right' : 'left', old = places(B), speeds = Object.fromEntries(Object.entries(old.ships).map(([k, s]) => [k, s.speed])); all()[B.id] = B.suggested(mine, 5); for (const [k, s] of Object.entries(all()[B.id].ships)) s.speed = speeds[k]; render(); },
    dpick: k => { pick = k; render(); }, ddir: d => { places(B).station.dir = d; render(); }, dturn: n => { const s = places(B).ships[pick]; s.facing = (s.facing + +n) % 6; render(); },
    dclear: () => { places(B)[pick] = []; render(); }, dreset: () => { reset(B, places(B).edge); render(); },
  };
  return { open, tap, params, useEdge, own, reset, render, actions, speed: v => { places(B).ships[pick].speed = v; } };
}
