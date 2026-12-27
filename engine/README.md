# Accipiter Astrorum rules engine (Basic game)

Plain JavaScript (ES modules). No dependencies, no build step, no display code. Runs in browsers and Node 20+.
Owned by the thread "Build the Basic movement and combat rules". Import from `index.js`; please do not edit files here, ask that thread for a change.

## Using it

```js
import { createGame, applyAction, checkAction, whoActs } from './engine/index.js';

let state = createGame(scenario, { seed: 42, options: {} });
const { state: next, events } = applyAction(state, { type: 'move', ship: 'zgata', steps: 'FFLF' });
```

- `state` is plain JSON. `applyAction` never changes the state it is given, so undo means keeping the old state.
- Dice come from a seeded generator stored in the state: same seed + same actions = same game. That is all a save file or online play needs. `options.dice: [26, 7]` forces the next dice, for tests (d100 as 1-100, d10 as 1-10).
- `checkAction(state, action)` returns `null` if legal, or a sentence saying why not. `applyAction` throws `RuleError` with that sentence.
- `whoActs(state)` returns the side that must act now (`null` when the game is over). A computer opponent is a function from state to action, called whenever this returns its side.

## Hexes and facings

A hex is a string: column then row, `'0101'` (upper left) to `'5539'`. Pointy-top; even rows sit half a hex to the right.
Facings are 0-5 clockwise: 0 E, 1 SE, 2 SW, 3 W, 4 NW, 5 NE. A right turn is +1.
`hex.js` has `neighbor, distance, hexCenter(hex, size), hexCorners, line` and so on.

## State

```js
{
  scenario, rules: 'basic', options, map: { cols: 55, rows: 39 },
  turn: 1, active: 'A',            // the moving side
  phase: 'screens' | 'movement' | 'defensiveFire' | 'offensiveFire',
  reaction: null | { shot, side, maxIcm, canEvade },  // waiting for the target's owner
  queue: [],                       // declared shots not yet resolved
  winner: null | 'A' | 'B' | 'draw', winReason,
  sides: { A: { name }, B: { name } },
  planets: [{ id, name, hex }],
  ships: { [id]: Ship },
  data: {}                         // free for scenarios
}
Ship = {
  id, name, side, cls, status: 'active' | 'destroyed' | 'left',
  hull, maxHull, adf, mr, hex, facing, speed, startSpeed,                    // startSpeed: speed before this turn's move
  mounts: [{ id: 'LB1', type: 'laserBattery', ammo: null, maxAmmo: null }],  // one entry per laser; one entry with ammo per missile type; set disabled: true to knock one out
  defenses: { reflectiveHull: true, maskingScreen: 1, icm: 4 },              // amounts left
  screen: null | { type, hex },    // screen that is up
  orbit: null | { planet, dir: 'cw' | 'ccw' },
  docked: null | { host, sinceTurnStart }, dockedTurns: { [hostId]: completeTurns },
  path: [{ hex, facing }],         // latest move; path[0] is where it began
  moved, evading, mustEvade,
  attackedTurn,                    // last game turn a shot was resolved against it, hit or miss
  data: {}                         // free for scenarios and extra rules
}
```

## Actions, in turn order

| Phase | Who | Action |
|---|---|---|
| screens | moving side | `{ type:'screens', raise:{ shipId:'maskingScreen' } }` (`{}` for none) |
| movement | moving side | `{ type:'move', ship, steps:'FFLF', facing?, dock? }` F forward, L/R turn. `facing` is the free rotation allowed to a stopped, orbiting or docked ship. `dock` is a host ship's id |
| | | `{ type:'orbit', ship, dir?:'cw', planet?, facing? }` |
| | | `{ type:'endMovement' }` ships without orders carry on: straight, in orbit or docked |
| defensiveFire | other side | `{ type:'fire', shots:[{ ship, mount:'LB1', target, at? }] }` `at` is an index into the target's `path`; best one if left out. `[]` for none |
| offensiveFire | moving side | the same `fire` action |
| (reaction) | target's owner | `{ type:'react', icm: 2, evade: false }` asked before each missile that can be countered |

All shots of a phase go in one `fire` action, because the book has them announced before any dice. They resolve in list order. The screens and fire phases are skipped when the acting side can do nothing in them.

Questions to ask (none of them change the state):

- `movableShips(state)`, `moveOrigin(state, ship)` (a docked ship leaves from where its base began the turn, even if the base has moved)
- `reachable(state, ship)`: every legal end, `[{ action, hex, facing, speed, left, dock }]`. Pass `action` straight back; add `dock: id` for a base listed in `dock`
- `stepOptions(state, ship, { steps, facing })`: for drawing a move bit by bit. Gives `next` (letters that still lead to a legal end), `canStop`, `path`, `count`, `min`, `max`, `turns`, `mr`
- `orbitOptions(state, ship)`, `screenOptions(state)`
- `allShots(state)` (best shot per weapon and target for the side firing now), `shotOptions(state, ship, mount, target)` (every hex it could be hit in). Each has `at, hex, range, headOn, chance, parts`
- `viewFor(state, side)`: what that side may know. Hides the coming dice; give this to a computer opponent

`events` is an ordered list for animation and the log: `phase, screenUp, screenDown, moved, docked, leftMap, fired, reactionNeeded, shot, damage, destroyed, rearmed, turnEnd, gameOver`. A `shot` event has every number behind the roll.

## Scenarios

```js
registerScenario({
  id: 'surprise-attack', name, rules: 'basic',
  sides: { A: { name: 'Sathar' }, B: { name: 'UPF' } },   // A moves first
  setup(params) { return { planets: [{ id, name, hex }], ships: [ShipSpec], data: {} } },
  onEvent(ctx, event) {},           // optional; may change ctx.state, call ctx.emit
  checkAction(state, action) {},    // optional; return a sentence to forbid
  victory(state) {}                 // optional; null, or { winner:'A'|'B'|'draw', reason }
});
ShipSpec = { id, name, side, cls:'frigate', hex, facing, speed, hull?, adf?, mr?,
  weapons: { laserCannon:1, laserBattery:1, torpedo:2 }, defenses: { reflectiveHull:true, icm:4 },
  orbit?: { planet, dir }, docked?: 'hostId' }
```
`createGame` takes a registered id or the definition itself, plus `{ seed, options, params }`. Weapon and defence amounts are per ship, since the scenarios differ from the class maximum. Missing hull, ADF and MR come from the class. Without `victory`, the last side with a ship on the map wins.

## Extra rules (Advanced game)

`registerRules(extendRules(basicRules, { id:'advanced', ... }))`, then set `rules:'advanced'` in the scenario. `extendRules` merges `weapons`, `classes`, `combatTable`, `actions`, `phases` key by key and replaces everything else. You can replace:

- data: `weapons`, `classes`, `combatTable` (weapon x defence), `sequence` (phase order)
- `phases[name] = { side:'active'|'other', enter(ctx) }` return `'skip'` to pass over it, plus `exit(ctx)`. Changing `phases.movement` replaces it whole, so spread the old one and call its `enter`; `actions[type] = { phase, check(state, action), apply(ctx, action) }`
- `stat(state, ship, 'adf'|'mr')` the value as it stands now, so originals stay untouched; `view(state, side)` what a side may know (secret mines)
- `applyHit(ctx, shot)` what a hit does (Damage Table); `chanceParts(state, shot)` list of to-hit modifiers; `defenseFor(state, shot)`; `maxIcm(state, shot)`
- `facingOnEntry(state, ship, from, toHex)` facing after entering a hex (gravity); it must not change anything, because move planning calls it too
- `onMap(state, hex)` return true to let ships fly beyond the edge; hexes there read `'col:row'`, such as `'-3:12'`
- `enterHex(ctx, ship, step)` after each hex, `step = { from, fromFacing, to, facing, index }`; `leaveMap(ctx, ship)`; `crash(ctx, ship)`; `endTurn(ctx)` (repairs)

`ctx` is `{ state, rules, scenario, emit(event), d100(), d10(n), damage(ship, amount, source), destroy(ship, reason), nextPhase() }`, where `state` may be changed. `d10(n)` returns a list. `destroy` also spreads the blast between a base and its docked ships.

## Options

| Option | Default | Meaning |
|---|---|---|
| `laserHalfRounding` | `'up'` | half laser damage through a masking screen; or `'down'` |
| `countStartHex` | `false` | whether defensive fire may hit a moving ship in the hex it started from |
| `rocketBatteryPer` | `'gameTurn'` | a ship fires one rocket battery a game turn, in either side's combat phase; `'phase'` allows one in each |
| `launchSpeed` | `'inherit'` | a ship leaving a moving carrier starts at its speed and facing; `'zero'` starts it stopped, free to face any way |

## Rulings

Where the rulebook is silent or disagrees with itself, the engine does this. All are guesses except where marked as confirmed by Jacob.

1. Half laser damage rounds up (confirmed by Jacob, 2026-12-26). Printed p. 6 says up in the text and down in the table; the Advanced table on p. 12 says up.
2. Docking (confirmed by Jacob, 2026-12-26): a ship docks by ending its move in the base's hex after moving no more hexes than its ADF; its speed becomes 0. Read strictly, a ship could hardly ever dock at a station that moves each turn. The carrier's own speed does not matter.
3. A ship may announce an orbit at any speed if it starts its move next to the planet, and it goes one hex round that same turn.
4. A moving ship cannot be shot at in the hex it started from (confirmed by Jacob, 2026-12-26).
5. A ship that left the map is gone at once, so nothing can shoot at it that turn.
6. A forward weapon fires in its own hex only at a ship the mover ends its move with, and gets the head-on bonus. A defender may do so only if the mover came in through the hex dead ahead, and also gets the bonus.
7. Evading once covers every later torpedo in that phase. If no evasive move is possible next turn, the duty lapses.
8. Changing speed or course drops a masking screen at once, including for defensive fire that turn. An orbit screen drops on returning to the hex where it was raised.
9. A ship with no legal move because a planet is dead ahead crashes. The Basic game only says it may not enter.
10. A docked ship counts a complete turn only if it was docked for the whole game turn. Blast damage of half the hull rounds up. Ships that survive the loss of a station stay in its orbit.
11. A ship fires one rocket battery per game turn (confirmed by Jacob, 2026-12-26): in its own combat phase or in defensive fire, not both. Lasers may fire in both.
12. Interceptors and evasion are chosen attack by attack, after seeing earlier results.

## Tests

`node --test` in this folder. The first eleven are the book's worked examples and diagrams, printed pp. 3-6.
