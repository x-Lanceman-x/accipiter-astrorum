import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, applyAction, whoActs, checkAction } from '../js/rules.js';
import { surpriseAttack, ZGATA, STATION, VENOMOUS, PERDITION } from '../js/scenario.js';
import { computerPlayer, satharSetup } from '../js/ai.js';
import { Session } from '../js/session.js';

const far = { planet: '2820', station: '2920', speed: 0, sathar: { venomous: { hex: '0102', facing: 0 }, perdition: { hex: '0138', facing: 0 } } };
// Everyone passes until the given turn's UPF movement.
function passTo(state, turn) {
  for (let i = 0; i < 200 && !state.winner; i++) {
    if (state.turn === turn && state.active === 'B' && state.phase === 'movement') return state;
    const a = { screens: { type: 'screens', raise: {} }, movement: { type: 'endMovement' } }[state.phase] || { type: 'fire', shots: [] };
    state = applyAction(state, a).state;
  }
  return state;
}
const kill = (state, ...ids) => { const s = structuredClone(state); for (const id of ids) s.ships[id].status = 'destroyed'; return s; };

test('Sathar move first and the ship list matches the book', () => {
  const s = createGame(surpriseAttack, { params: far, seed: 1 });
  assert.equal(whoActs(s), 'A');
  assert.deepEqual(Object.values(s.ships).map(x => x.hull), [25, 40, 15, 50, 80]);
});
test('the crew is aboard after three complete turns docked, and the station falls silent', () => {
  const s = createGame(surpriseAttack, { params: far, seed: 1 });
  assert.equal(passTo(s, 3).data.evacuated, false);
  const t = passTo(s, 4);
  assert.equal(t.data.evacuated, true);
  assert.ok(t.ships[STATION].mounts.every(m => m.disabled));
});
test("Z'Gata leaving the map wins for the UPF only with the crew aboard", () => {
  const leave = (from) => {
    let s = structuredClone(passTo(createGame(surpriseAttack, { params: far, seed: 1 }), from));
    s.ships[ZGATA].docked = null; delete s.ships[ZGATA].departHex; Object.assign(s.ships[ZGATA], { hex: '5520', facing: 0, speed: 3, startSpeed: 3 });
    return applyAction(s, { type: 'move', ship: ZGATA, steps: 'F' }).state;
  };
  assert.equal(leave(4).winner, 'B');
  assert.equal(leave(2).winner, 'A');
});
test('other endings', () => {
  const s = createGame(surpriseAttack, { params: far, seed: 1 }), v = x => surpriseAttack.victory(x)?.winner ?? null;
  assert.equal(v(s), null);
  assert.equal(v(kill(s, STATION)), 'A');
  assert.equal(v(kill(s, ZGATA)), 'A');
  assert.equal(v(kill(s, VENOMOUS)), null);
  assert.equal(v(kill(s, VENOMOUS, PERDITION)), 'B');
  const e = kill(s, STATION); e.data.evacuated = true;
  assert.equal(v(e), null);
});
for (const level of ['cadet', 'captain', 'admiral']) test(`computer against computer reaches a winner with only legal actions (${level})`, async () => {
  for (let seed = 1; seed <= 3; seed++) {
    const params = { planet: '2820', station: '2819', dir: 'ccw', ...satharSetup('2820', level) };
    const strict = p => ({ decide: (s, side) => { const a = p.decide(s, side); assert.equal(checkAction(s, a), null); return a; } });
    const g = new Session({ scenario: surpriseAttack, seed, params, players: { A: strict(computerPlayer(level)), B: strict(computerPlayer(level)) }, onEvents: (e, b, a) => assert.ok(a.turn < 80) });
    assert.ok((await g.run()).winner);
  }
});
