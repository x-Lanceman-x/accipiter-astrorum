import test from 'node:test';
import assert from 'node:assert/strict';
import { applyAction, createGame, viewFor, whoActs } from '../js/rules.js';
import { computerPlayer } from '../js/ai.js';
import { fortressKdikit } from '../js/fortress.js';
import { Session } from '../js/session.js';

test('no ship fires two rocket batteries in one game turn, and both combat phases get used', () => {
  const phases = new Set();
  for (const seed of [2, 3]) {
    let s = createGame(fortressKdikit, { seed }); const p = { A: computerPlayer('cadet'), B: computerPlayer('cadet') }, seen = new Set();
    for (let side, i = 0; (side = whoActs(s)) && i < 5000; i++) {
      const a = p[side].decide(viewFor(s, side), side);
      for (const o of a.type === 'fire' ? a.shots : []) if (o.mount === 'RB') { const k = `${s.turn}/${o.ship}`; assert.ok(!seen.has(k), k); seen.add(k); phases.add(s.phase); }
      s = applyAction(s, a).state;
    }
    assert.ok(s.winner);
  }
  assert.deepEqual([...phases].sort(), ['defensiveFire', 'offensiveFire']);
});

test('a game saved under the old rule carries on under the new one', () => {
  const old = createGame(fortressKdikit, { seed: 1, options: { rocketBatteryPer: 'phase' } });
  assert.equal(new Session({ scenario: fortressKdikit, seed: 1, players: {}, state: old }).state.options.rocketBatteryPer, 'gameTurn');
});
