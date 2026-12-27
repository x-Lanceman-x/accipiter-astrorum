import test from 'node:test';
import assert from 'node:assert/strict';
import { distance } from '../../engine/hex.js';
import { ship, table } from './helpers.js';
import {
  ordnance, place, checkPlace, checkDrop, drop, triggerMines, moveSeekers, meetSeekers, resolveAttack, maxAttackIcm,
} from '../ordnance.js';
import { hideSecrets, eventsFor } from '../view.js';

const viewFor = (state, side) => hideSecrets(structuredClone(state), side);
const path = (...hexes) => hexes.map((hex) => ({ hex, facing: 0 }));

test('a minelayer drops mines and seekers in hexes it passes through; one mine group a hex', () => {
  const m = ship('m', 'minelayer', 'A', { hex: '1210', path: path('1010', '1110', '1210') });
  const ctx = table([m]);
  const plan = [{ kind: 'mine', hex: '1110' }, { kind: 'seeker', hex: '1110' }, { kind: 'seeker', hex: '1110' }];
  assert.equal(checkDrop(ctx.state, m, plan), null);
  assert.match(checkDrop(ctx.state, m, [{ kind: 'mine', hex: '1510' }]), /pass through/);
  assert.match(checkDrop(ctx.state, m, [plan[0], plan[0]]), /one group/);
  assert.match(checkDrop(ctx.state, m, Array(5).fill(plan[1])), /none of those left/);
  assert.match(checkDrop(ctx.state, ship('f', 'frigate', 'A', { path: path('1110') }), [plan[0]]), /none of those left/);
  drop(ctx, m, plan);
  assert.deepEqual(m.mounts.filter((x) => x.ammo).map((x) => x.ammo), [19, 2]);
  assert.match(checkPlace(ctx.state, 'A', 'mine', '1110'), /already mined/);
});

test('mines attack every enemy that entered or passed through, once, then are gone', () => {
  const a = ship('a', 'destroyer', 'A', { hex: '1210', path: path('1010', '1110', '1210') });
  const b = ship('b', 'frigate', 'A', { hex: '1110', path: path('1010', '1110') });
  const c = ship('c', 'fighter', 'A', { hex: '1010', path: path('1110', '1010') }); // began there: not entering
  const ctx = table([a, b, c]);
  place(ctx.state, 'B', 'mine', '1110');
  place(ctx.state, 'B', 'mine', '3030');
  assert.deepEqual(triggerMines(ctx, 'A').map((x) => x.target), ['a', 'b']);
  assert.deepEqual(ordnance(ctx.state).mines.map((m) => m.hex), ['3030']);
  assert.deepEqual(triggerMines(ctx, 'A'), []);
});

test('your own ships do not set off your mines', () => {
  const a = ship('a', 'destroyer', 'A', { hex: '1110', path: path('1010', '1110') });
  const ctx = table([a]);
  place(ctx.state, 'A', 'mine', '1110');
  assert.deepEqual(triggerMines(ctx, 'A'), []);
  assert.equal(ordnance(ctx.state).mines.length, 1);
});

test('mine attack: 60%, -5 per interceptor, 3d10+5 on the hull at -20', () => {
  const d = ship('d', 'destroyer', 'A', { hex: '1110', path: path('1010', '1110') });
  const attack = { weapon: 'mine', side: 'B', target: 'd', hex: '1110' };
  const ctx = table([d], [51, 50, 40, 1, 2, 3]);
  assert.equal(maxAttackIcm(ctx.state, attack), 5);
  assert.equal(resolveAttack(ctx, attack, 2), false); // 60 - 10 = 50, rolled 51
  assert.equal(resolveAttack(ctx, attack, 2), true); // 40 - 20 = 20: normal hull hit
  assert.deepEqual([d.hull, d.defenses.icm, ctx.left.length], [39, 1, 0]);
});

test('a seeker does nothing until activated, then goes 2, 4, 6, 8, 10 and 12 hexes', () => {
  const far = ship('far', 'frigate', 'B', { hex: '5005' });
  const ctx = table([far]);
  const { id } = place(ctx.state, 'A', 'seeker', '0505');
  moveSeekers(ctx, 'A');
  assert.equal(ordnance(ctx.state).seekers[0].hex, '0505');
  const gone = [];
  for (let t = 0; t < 6; t++) {
    const attacks = moveSeekers(ctx, 'A', [id]);
    assert.deepEqual(attacks, []);
    gone.push(ctx.events.findLast((e) => e.type === 'seekerMoved').path.length - 1);
  }
  assert.deepEqual(gone, [2, 4, 6, 8, 10, 12]);
  assert.equal(ordnance(ctx.state).seekers.length, 0); // went off, hitting nothing
  assert.equal(ctx.events.at(-1).type, 'seekerExplodes');
});

test('a seeker chases the closest ship, friend or foe, but never a station', () => {
  const friend = ship('friend', 'frigate', 'A', { hex: '1310' });
  const foe = ship('foe', 'frigate', 'B', { hex: '1610' });
  const base = ship('base', 'spaceStation', 'B', { hex: '1110' });
  const ctx = table([friend, foe, base]);
  const { id } = place(ctx.state, 'A', 'seeker', '1010');
  assert.deepEqual(moveSeekers(ctx, 'A', [id]), []);
  const s = ordnance(ctx.state).seekers[0];
  assert.equal(distance(s.hex, friend.hex), 1);
  friend.hex = '3030'; // now the foe is closest
  assert.deepEqual(moveSeekers(ctx, 'A').map((a) => a.target), ['foe']);
});

test('equal distances are settled by a die', () => {
  const l = ship('l', 'frigate', 'B', { hex: '0810' });
  const r = ship('r', 'frigate', 'B', { hex: '1210' });
  for (const [roll, id] of [[1, 'l'], [2, 'r']]) {
    const ctx = table([l, r], [roll]);
    const s = place(ctx.state, 'A', 'seeker', '1010');
    assert.deepEqual(moveSeekers(ctx, 'A', [s.id]).map((a) => a.target), [id]);
  }
});

test('in a crowded hex the seeker attacks the largest ship, with a die for ties', () => {
  const small = ship('small', 'fighter', 'B', { hex: '1210' });
  const big = ship('big', 'battleship', 'B', { hex: '1210' });
  const ctx = table([small, big], [1]); // one die for which equally near ship to aim at
  const s = place(ctx.state, 'A', 'seeker', '1010');
  assert.deepEqual(moveSeekers(ctx, 'A', [s.id]).map((a) => a.target), ['big']);
});

test('a ship that flies into an active seeker sets it off; a dormant one stays hidden', () => {
  const f = ship('f', 'frigate', 'B', { hex: '1010' });
  const ctx = table([f]);
  place(ctx.state, 'A', 'seeker', '1010');
  assert.deepEqual(meetSeekers(ctx, f), []);
  ordnance(ctx.state).seekers[0].active = true;
  assert.deepEqual(meetSeekers(ctx, f).map((a) => a.target), ['f']);
  assert.equal(ordnance(ctx.state).seekers.length, 0);
});

test('seekers go round planets', () => {
  const f = ship('f', 'frigate', 'B', { hex: '1210' });
  const ctx = table([f], [], { planets: [{ id: 'p', hex: '1110' }] });
  const s = place(ctx.state, 'A', 'seeker', '1010');
  assert.deepEqual(moveSeekers(ctx, 'A', [s.id]), []); // three hexes the long way, so not there yet
  const { path: flown } = ctx.events.find((e) => e.type === 'seekerMoved');
  assert.ok(!flown.includes('1110'));
  assert.equal(moveSeekers(ctx, 'A').length, 1);
});

test('seeker attack: 75%, -8 per interceptor, 5d10', () => {
  const d = ship('d', 'destroyer', 'B', { hex: '1010' });
  const ctx = table([d], [67, 60, 1, 1, 1, 1, 1]);
  assert.equal(resolveAttack(ctx, { weapon: 'seeker', side: 'A', target: 'd', hex: '1010' }, 1), true);
  assert.equal(d.hull, 45);
});

test('the other side learns nothing about hidden mines and seekers', () => {
  const m = ship('m', 'minelayer', 'A', { hex: '1110', path: path('1010', '1110') });
  const ctx = table([m]);
  const before = JSON.stringify(viewFor(ctx.state, 'B'));
  drop(ctx, m, [{ kind: 'mine', hex: '1110' }, { kind: 'seeker', hex: '1010' }]);
  assert.equal(JSON.stringify(viewFor(ctx.state, 'B')), before);
  assert.deepEqual(eventsFor(ctx.events, 'B'), []);
  assert.equal(checkPlace(ctx.state, 'B', 'mine', '1110'), null); // a refusal would give it away
  assert.equal(ordnance(viewFor(ctx.state, 'A')).mines.length, 1);
  m.hex = '3030'; // clear of its own seeker, which would chase it
  moveSeekers(ctx, 'A', [ordnance(ctx.state).seekers[0].id]);
  const seen = ordnance(viewFor(ctx.state, 'B'));
  assert.deepEqual([seen.mines.length, seen.seekers.map((s) => s.id)], [0, ['active-1']]);
});
