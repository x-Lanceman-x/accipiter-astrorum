import test from 'node:test';
import assert from 'node:assert/strict';
import { WEAPONS, COMBAT_TABLE, DAMAGE_TABLE, CLASSES, damageResult } from '../tables.js';

test('p. 12 combat table, every unshaded number', () => {
  const book = {
    laserCannon: [75, 60, 75, 75, 75, 25, 0], laserBattery: [65, 50, 65, 65, 65, 20, 0],
    protonBattery: [60, 60, 25, 70, 40, 50, 0], electronBattery: [60, 60, 70, 25, 40, 50, 0],
    disruptorCannon: [60, 60, 50, 50, 40, 50, 0], torpedo: [50, 50, 50, 50, 75, 50, -10],
    assaultRocket: [60, 60, 60, 60, 60, 60, -5], rocketBattery: [40, 40, 40, 40, 40, 40, -3],
    mine: [60, 60, 60, 60, 80, 60, -5], seeker: [75, 75, 75, 75, 90, 75, -8],
  };
  for (const [w, row] of Object.entries(book)) assert.deepEqual(Object.values(COMBAT_TABLE[w]), row, w);
});

test('p. 11 weapon list: range, damage modifier, damage dice, restrictions', () => {
  const book = {
    laserCannon: [10, 0, [2, 0], 'ff rd'], laserBattery: [9, 0, [1, 0], 'rd'], torpedo: [4, -20, [4, 0], 'mpo ltd'],
    assaultRocket: [4, -10, [2, 4], 'ff mpo ltd'], rocketBattery: [3, -10, [2, 0], 'ltd'],
    protonBattery: [12, 10, [1, 0], 'rd'], electronBattery: [12, 10, [1, 0], 'rd'], disruptorCannon: [9, 20, [3, 0], 'ff rd'],
    mine: [0, -20, [3, 5], 'ltd'], seeker: [0, -20, [5, 0], 'ltd'],
  };
  for (const [w, [range, dtm, dice, flags]] of Object.entries(book)) {
    const x = WEAPONS[w];
    assert.deepEqual([x.range, x.dtm, x.dice], [range, dtm, dice], w);
    assert.equal(['ff', 'rd', 'mpo', 'ltd'].filter((f) => x[f]).join(' '), flags, w);
  }
});

test('p. 12 damage table, both ends of every row', () => {
  const ends = [[-20, 10], [11, 45], [46, 49], [50, 52], [53, 53], [54, 58], [59, 60], [61, 62], [63, 64], [65, 66],
    [67, 68], [69, 70], [71, 74], [75, 77], [78, 80], [81, 84], [85, 91], [92, 97], [98, 105], [106, 116], [117, 120]];
  assert.equal(ends.length, DAMAGE_TABLE.length);
  ends.forEach(([lo, hi], i) => {
    assert.equal(damageResult(lo), DAMAGE_TABLE[i]);
    assert.equal(damageResult(hi), DAMAGE_TABLE[i]);
  });
  const codes = (n) => damageResult(n).list.map((t) => WEAPONS[t]?.code ?? { protonScreen: 'PS', electronScreen: 'ES', stasisScreen: 'SS', maskingScreen: 'MS', icm: 'ICM' }[t]).join(' ');
  assert.equal(codes(61), 'LC LB PB EB AR RB');
  assert.equal(codes(63), 'PB EB LB RB T AR');
  assert.equal(codes(65), 'DC LC AR T LB');
  assert.equal(codes(67), 'T AR EB PB LB RB');
  assert.equal(codes(69), 'LB RB T AR PB EB LC');
  assert.equal(codes(75), 'PS ES SS MS ICM');
  assert.equal(codes(78), 'MS ICM SS PS ES');
  assert.equal(codes(81), 'ICM SS PS ES MS');
});

test('p. 15 ship list', () => {
  const book = {
    fighter: [8, 5, 5, 30, 'AR3', 'RH'], assaultScout: [15, 5, 4, 50, 'AR4 LB1', 'RH'],
    frigate: [40, 4, 3, 70, 'LB1 LC1 RB4 T2', 'ICM4 MS2 RH'], destroyer: [50, 3, 3, 75, 'EB1 LB1 LC1 RB4 T2', 'ICM5 MS2 RH'],
    minelayer: [50, 1, 2, 75, 'LB2 M20 S4', 'ICM4 RH'], lightCruiser: [70, 3, 2, 100, 'DC1 EB1 LB1 PB1 RB6 T4', 'ES ICM8 RH SS'],
    heavyCruiser: [80, 2, 1, 120, 'DC1 EB1 LB2 PB1 RB8 S2 T4', 'ES ICM8 PS RH SS'],
    assaultCarrier: [75, 2, 1, 150, 'LB1 PB1 RB8', 'ICM10 MS4 RH'],
    battleship: [120, 2, 2, 200, 'DC1 EB2 LB3 PB1 RB10 S4 T8', 'ES ICM12 PS RH SS'], freighter: [75, 1, 1, 40, '', 'MS1'],
  };
  const D = { reflectiveHull: 'RH', protonScreen: 'PS', electronScreen: 'ES', stasisScreen: 'SS', maskingScreen: 'MS', icm: 'ICM' };
  for (const [k, row] of Object.entries(book)) {
    const c = CLASSES[k];
    assert.deepEqual([c.hull, c.adf, c.mr, c.dcr,
      Object.entries(c.weapons).map(([w, n]) => WEAPONS[w].code + n).sort().join(' '),
      Object.entries(c.defenses).map(([d, n]) => D[d] + (n === true ? '' : n)).sort().join(' ')], row, k);
  }
});
