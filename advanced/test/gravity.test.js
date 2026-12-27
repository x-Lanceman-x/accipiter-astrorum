import test from 'node:test';
import assert from 'node:assert/strict';
import { neighbor } from '../../engine/hex.js';
import { gravityAt, gravityAlong } from '../gravity.js';

const P = '2020';
const [E, SE, SW, W, NW] = [0, 1, 2, 3, 4];

test('p. 10 diagram, ship A: entering the well aimed at the planet is a crash', () => {
  for (let f = 0; f < 6; f++) assert.equal(gravityAt([P], neighbor(P, (f + 3) % 6), f).effect, 'crash');
});

test('p. 10 diagram, ship B: no turn on the way in, one turn towards the planet going past', () => {
  const first = neighbor(P, SW), second = neighbor(P, SE);
  assert.equal(gravityAt([P], first, E).effect, 0);
  assert.equal(gravityAt([P], second, E).effect, -1); // planet on the left
  assert.equal(gravityAt([P], neighbor(P, 5), E).effect, 1); // planet on the right
});

test('the third hex of the same pass does not turn it again', () => {
  const second = neighbor(P, SE), third = neighbor(second, 5);
  const path = [{ hex: neighbor(P, SW), facing: E }, { hex: second, facing: 5 }, { hex: third }];
  assert.deepEqual(gravityAlong([P], path), { effect: 0, planet: P, pulled: P });
});

test('open space does nothing and ends the pass', () => {
  assert.deepEqual(gravityAlong([P], [{ hex: '2424', facing: E }, { hex: '2524' }], P), { effect: 0, planet: null, pulled: null });
  assert.equal(gravityAt([P], neighbor(neighbor(P, W), NW), E).effect, 0);
});
