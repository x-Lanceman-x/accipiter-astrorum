// Random fleet battles: two different fleets of nearly equal strength, as an ordinary custom scenario.
// No display code. Everything but the ships is the same for both sides: the second fleet and the planets are
// the first ones turned half way round the map. So the fleets are all there is to balance.
import { MAP, NAMES, TEAMS, blank, makeShip, newId, normalize, other, planetProblem } from './custom.js';

// STRENGTH is what each class with its full load is worth, fitted to computer against computer games (../tools/fit.js).
export const STRENGTH = {
  basic: { fighter: 5, assaultScout: 10, frigate: 30, destroyer: 32, heavyCruiser: 50, assaultCarrier: 27, battleship: 97 },
  advanced: { fighter: 7, assaultScout: 16, frigate: 30, destroyer: 41, lightCruiser: 52, heavyCruiser: 64, assaultCarrier: 41, battleship: 96 },
};
// Moving first shows your hand, and the other fleet shoots at you on the way in. The fleet that does is this much stronger.
export const FIRST_BONUS = { basic: 1.04, advanced: 1.03 };
const BUDGET = { basic: { small: [60, 105], medium: [140, 215], large: [240, 340] }, advanced: { small: [75, 130], medium: [165, 250], large: [290, 400] } }, SHIPS = { small: [2, 5], medium: [4, 9], large: [6, 14] };
// How often each class is picked, and the most of it in one fleet of each size.
export const PICK = { assaultScout: 4, frigate: 5, destroyer: 5, lightCruiser: 3, heavyCruiser: 3, assaultCarrier: 1.5, battleship: 1.5 };
const MOST = { small: { assaultScout: 3, frigate: 3, destroyer: 2, lightCruiser: 1, heavyCruiser: 1 }, medium: { assaultScout: 4, frigate: 3, destroyer: 3, lightCruiser: 2, heavyCruiser: 2, assaultCarrier: 1, battleship: 1 },
  large: { assaultScout: 5, frigate: 4, destroyer: 4, lightCruiser: 3, heavyCruiser: 3, assaultCarrier: 1, battleship: 2 } };
const CLOSE = 0.03;   // how far a fleet's strength may be from the one asked for

const WORLDS = ['Corvane', 'Ashmere', 'Teyla', 'Brannoch', 'Ostrava', 'Ninefold', 'Quill', 'Marrow', 'Solenne', 'Drift', 'Haldane', 'Vesper', 'Ironwood', 'Lantern', 'Pyre', 'Calloway', 'Tamsin', 'Orrery', 'Greyfall', 'Mereth', 'Sable', 'Kestrel', 'Windrow', 'Halfmoon', 'Ember', 'Juniper', 'Coldwater', 'Aurelie'];
const hx = (c, r) => String(c).padStart(2, '0') + String(r).padStart(2, '0');
/** The hex half a turn round the middle of the map. Even rows sit half a hex to the right, so they turn about another column. */
export const turned = hex => { const c = +hex.slice(0, 2), r = +hex.slice(2); return hx(MAP.cols + (r % 2) - c, MAP.rows + 1 - r); };
/** ships: class names. */
export const strength = (rules, ships) => ships.reduce((n, cls) => n + STRENGTH[rules][cls], 0);

/** Two different lists of classes: the fleet that moves first, and one that makes an even fight of it. rand returns 0 to 1. */
export function fleets(rules, size, rand) {
  const values = STRENGTH[rules], most = MOST[size], [low, high] = BUDGET[rules][size], [few, many] = SHIPS[size], between = (a, b) => a + Math.floor(rand() * (b - a + 1));
  const classes = Object.keys(values).filter(k => most[k]), total = classes.reduce((n, k) => n + PICK[k], 0);
  const draw = target => {
    const list = [];
    while (strength(rules, list) < target * (1 - CLOSE) && list.length < many) {
      let x = rand() * total; const cls = classes.find(k => (x -= PICK[k]) < 0) || classes[0];
      if (list.filter(k => k === cls).length >= most[cls]) { if (rand() < 0.1) break; continue; }
      list.push(cls); if (cls === 'assaultCarrier') for (let n = between(3, 6); n; n--) list.push('fighter');
    }
    return list;
  };
  const fair = l => l.length >= few && l.length <= many, key = l => [...l].sort().join();
  for (;;) {
    const target = low + rand() * (high - low), one = draw(target), s = strength(rules, one); if (!fair(one) || s < low || s > high) continue;
    for (let n = 0; n < 300; n++) { const goal = s / FIRST_BONUS[rules], two = draw(goal), t = strength(rules, two); if (fair(two) && key(two) !== key(one) && Math.abs(t / goal - 1) <= CLOSE) return [one, two]; }
  }
}

/** A battle ready to play. `given` replaces the drawn fleets, for measuring strengths. */
export function randomBattle({ rules = 'basic', size = 'medium' } = {}, rand = Math.random, given = null) {
  const any = l => l[Math.floor(rand() * l.length)], between = (a, b) => a + Math.floor(rand() * (b - a + 1));
  const spec = { ...blank(), rules, drawn: size, first: any(TEAMS) }, worlds = [...WORLDS].sort(), world = () => worlds.splice(Math.floor(rand() * worlds.length), 1)[0];
  spec.name = `Battle of ${world()}`;
  const planet = hex => { if (!planetProblem(spec, hex)) spec.planets.push({ id: newId(spec.planets, 'p'), name: world(), hex }); };
  const layout = any(['none', 'middle', 'middle', 'pair', 'pair', 'three']);
  if (layout === 'middle' || layout === 'three') planet('2820');
  if (layout === 'pair' || layout === 'three') { const hex = hx(between(22, 34), between(6, 14)); planet(hex); planet(turned(hex)); }

  const col = between(11, 15), mid = between(15, 25), speed = between(3, 5), left = any(TEAMS), [lead, second] = given || fleets(rules, size, rand);
  const shuffled = l => l.map(x => [rand(), x]).sort((a, b) => a[0] - b[0]).map(x => x[1]), names = { UPF: shuffled(NAMES.UPF), Sathar: shuffled(NAMES.Sathar) };
  [left, other(left)].forEach((team, i) => {
    // Strongest in the middle of the line, then turn by turn to either side.
    const list = team === spec.first ? lead : second, line = list.filter(k => k !== 'fighter').sort((a, b) => STRENGTH[rules][b] - STRENGTH[rules][a]), gap = line.length > 8 ? 2 : 3; let base = null;
    line.forEach((cls, n) => {
      const row = mid + (n % 2 ? 1 : -1) * Math.ceil(n / 2) * gap, hex = hx(col + (n % 3 === 2 ? 1 : 0), row);
      const s = makeShip(spec, team, cls), prefix = s.name.split(' ')[0]; s.name = `${prefix} ${names[team].pop()}`; Object.assign(s, { hex: i ? turned(hex) : hex, facing: i ? 3 : 0, speed }); spec.ships.push(s); if (cls === 'assaultCarrier') base = s;
    });
    for (const cls of list) if (cls === 'fighter') { const s = makeShip(spec, team, cls); Object.assign(s, { hex: base.hex, facing: base.facing, docked: base.id }); spec.ships.push(s); }
  });
  spec.brief = `Two fleets of about equal strength meet ${spec.planets.length ? `near ${spec.planets[0].name}` : 'in open space'}.`;
  return normalize(spec);
}
