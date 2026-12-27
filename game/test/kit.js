import * as rules from '../js/rules.js';
import { surpriseAttack } from '../js/scenario.js';
export const { checkAction, distance, reachable } = rules;
/** A bare game past the screens phase. ships: [[id, side, hex, facing, speed]], all destroyers, with one enemy far away. */
export function createGame({ ships }) {
  const ship = ([id, side, hex, facing, speed]) => ({ id, name: id, side, cls: 'destroyer', hex, facing, speed, weapons: { laserBattery: 1 }, defenses: { reflectiveHull: true } });
  return rules.createGame({ id: 'judge-test', name: 'Test', setup: () => ({ planets: [{ id: 'p', name: 'P', hex: '2820' }], data: {}, ships: [...ships, ['far', 'B', '5505', 3, 0]].map(ship) }) }, { seed: 1 });
}
export const surpriseSetup = params => rules.createGame(surpriseAttack, { seed: 1, params });
