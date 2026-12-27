import test from 'node:test';
import assert from 'node:assert/strict';
import * as net from '../js/online.js';
import { applyAction, viewFor, whoActs } from '../js/rules.js';
import { computerPlayer } from '../js/ai.js';
import { BATTLES } from '../js/battles.js';
import { TEMPLATES, normalize } from '../js/custom.js';
import * as fk from '../js/fortress.js';
import { dbOver, fakeStore } from './fakestore.js';

const text = JSON.stringify, tick = () => new Promise(r => setTimeout(r, 5));
const places = {
  'surprise-attack': { UPF: { planet: '2820', station: '2720', dir: 'cw' }, Sathar: { speed: 4, sathar: { venomous: { hex: '0118', facing: 0 }, perdition: { hex: '0122', facing: 0 } } } },
  'fortress-kdikit': { UPF: fk.suggestedUpf(), Sathar: fk.suggestedSathar('left', 5) },
};
for (const id of ['close-escort', 'the-stand']) places[id] = { UPF: BATTLES[id].adv.suggested('left', 5), Sathar: BATTLES[id].adv.suggested('left', 5) };
const gameOf = (battle, over = {}) => ({ ...net.newGame({ battle, title: battle }, 'UPF', 'ann', () => 0.4), seats: { UPF: 'ann', Sathar: 'bob' }, setup: { UPF: text(places[battle].UPF), Sathar: text(places[battle].Sathar) }, edge: 'left', ...over });
const link = (db, id, on = {}) => new net.Link(db, id, { change() {}, clash() {}, trouble() {}, ...on });

// Two screens, each with its own copy of the game, that meet only in the store.
async function playOut(game, orders) {
  const db = dbOver(fakeStore()), ref = await db.collection(net.GAMES).add(game), levels = { UPF: computerPlayer('cadet'), Sathar: computerPlayer('cadet') };
  const screens = await Promise.all(net.TEAMS.map(async team => { const l = link(db, ref.id); await l.ready; return { team, l, side: net.sideOf(l.game, team), state: net.replay(l.game, []) }; }));
  let n = 0;
  for (; n < orders && whoActs(screens[0].state); n++) {
    const s = screens.find(q => q.side === whoActs(q.state)), action = await levels[s.team].decide(viewFor(s.state, s.side), s.side);
    s.l.append(n, net.pack(s.state, action));
    for (const q of screens) q.state = applyAction(q.state, net.unpack(q.state, await q.l.at(n))).state;
  }
  assert.equal(net.mark(screens[0].state), net.mark(screens[1].state));
  while (screens.some(s => s.l.unsaved)) await tick();
  const late = link(db, ref.id); await late.ready; assert.equal(late.entries.length, n);
  assert.equal(net.mark(net.replay(late.game, late.entries)), net.mark(screens[0].state), 'a reload gives the same game');
  return { n, state: screens[0].state };
}
for (const [id, orders] of [['surprise-attack', 400], ['fortress-kdikit', 60], ['close-escort', 90], ['the-stand', 60]]) test(`two screens stay in step: ${id}`, async () => {
  const { n, state } = await playOut(gameOf(id), orders); assert.ok(n > 20); if (orders === 400) assert.ok(state.winner, 'the battle ends');
});
test('two screens stay in step: a custom scenario', async () => {
  const spec = normalize(TEMPLATES[Object.keys(TEMPLATES)[0]].make()); await playOut(gameOf('surprise-attack', { battle: 'custom', spec: text(spec), setup: { UPF: null, Sathar: null } }), 40);
});

test('a team places ships only when it can, and only legally', () => {
  const g = gameOf('surprise-attack', { setup: { UPF: null, Sathar: null } });
  assert.ok(net.mayPlace(g, 'UPF')); assert.ok(!net.mayPlace(g, 'Sathar')); assert.ok(!net.ready(g));
  g.setup.UPF = text(places['surprise-attack'].UPF); assert.ok(!net.mayPlace(g, 'UPF')); assert.ok(net.mayPlace(g, 'Sathar'));
  for (const bad of ['x', text({ planet: '<b>', station: '2720', dir: 'cw' }), text({ planet: '2820', station: '1010', dir: 'cw' }), text({ planet: '0101', station: '0201', dir: 'cw' })]) assert.equal(net.setupBy({ ...g, setup: { UPF: bad } }, 'UPF'), null);
  assert.equal(net.setupBy({ ...g, setup: { Sathar: text({ speed: 90, sathar: places['surprise-attack'].Sathar.sathar }) } }, 'Sathar'), null);
  assert.ok(net.mayPlace(gameOf('the-stand', { setup: { UPF: null, Sathar: null } }), 'Sathar'), 'neither side waits in the Advanced battles');
  assert.ok(!net.playable({ ...g, battle: 'constructor' })); assert.ok(!net.playable({ ...g, battle: 'custom', spec: '{"ships":1}' }));
});
test('a seat goes to one person', async () => {
  const db = dbOver(fakeStore()), ref = await db.collection(net.GAMES).add(net.newGame({ battle: 'surprise-attack', title: 't' }, 'UPF', 'ann'));
  const got = await Promise.all(['bob', 'cat'].map(p => net.takeSeat(db, ref.id, 'Sathar', p)));
  assert.equal(got.filter(r => r === 'ok').length, 1); assert.equal(await net.takeSeat(db, ref.id, 'UPF', 'cat') === 'ok', false);
});
test('orders survive a lost connection, and a different order is noticed', async () => {
  const s = fakeStore(), db = dbOver(s), said = []; let clashes = 0; await db.doc('games/g').set(gameOf('surprise-attack'));
  const a = link(db, 'g', { trouble: e => said.push(!!e) }), b = link(db, 'g', { clash: () => clashes++ }); await Promise.all([a.ready, b.ready]);
  s.failNext(1); a.append(0, 'one'); assert.equal(await b.at(0), 'one'); await tick(); assert.deepEqual(said, [true, false]);
  for (let i = 1; i < net.CHUNK + 5; i++) a.append(i, 'n' + i);
  assert.equal(await b.at(net.CHUNK + 4), 'n' + (net.CHUNK + 4)); assert.equal(s.list('games/g/moves').length, 2);
  await db.doc('games/g/moves/0000').set({ list: ['other'] }); await tick(); assert.equal(clashes, 1);
  await net.removeGame(db, 'g'); assert.equal(s.docs.size, 0);
});
test('an order for another state is refused', () => { const g = gameOf('surprise-attack'), st = net.replay(g, []); assert.throws(() => net.unpack(st, text({ h: 'x', a: { type: 'endMovement' } })), net.OutOfStep); });
