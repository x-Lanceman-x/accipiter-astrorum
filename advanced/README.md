# Accipiter Astrorum Advanced rules

An extra rule set for the engine in `../engine/` (printed pp. 10-15). No dependencies. Basic games are unaffected.
Owned by the thread "Add Advanced damage, repairs and weapons".

```js
import '../advanced/index.js';                  // registers the rule set 'advanced'
registerScenario({ ..., rules: 'advanced' });   // then play through the engine as usual
```

`CLASSES` has the p. 15 ship list with full weapons and defenses, for use in ship specs. `spaceStation` figures vary, so give them per ship. Damage control comes from the class; override it with `data: { dcr: 100 }` in the ship spec (a station's default is half its hull).

## Turn

`screens, seekers, movement, mines, fires, defensiveFire, offensiveFire`, then `repairA, repairB` after side B's half of every third turn. Phases with nothing to decide are passed over.

| Phase | Who | Action |
|---|---|---|
| screens | moving side | `{ type:'screens', raise:{ shipId:'protonScreen' }, lower:[shipId] }` one screen a ship; raising replaces |
| seekers | moving side | `{ type:'seekers', activate:[seekerId] }` active ones then move by themselves |
| movement | moving side | the engine's actions, and `{ type:'place', ship, items:[{ kind:'mine'\|'seeker', hex }] }` for hexes in `dropHexes(ship)`; send it after the ship's move and before `endMovement` |
| any attack | target's side | `{ type:'react', icm: 3 \| { shipId: 2 }, evade }` ships in the same hex may help |
| repairA, repairB | A, then B | `{ type:'repair', plans:{ shipId:[{ system:'adf', points:50 }] } }` both are rolled once both are in |

## For the screen and the computer opponent

- Give the opponent `viewFor(state, side)` from the engine, never the state, and pass events through `eventsFor(events, side)`. Together they hide enemy mines, seekers not yet activated, how many the enemy has left, its repair plan and the coming dice.
- Use `legalMoves(state, shipId)`, not the engine's `reachable`. It knows about damaged navigation, and adds `crashes` and `breakChance` to each move. Use `screenOptions(state)` from here too.
- `repairable(ship)` lists what can be repaired and in how many blocks; `currentDcr(ship)` is the points to share out.
- Extra events: `damageRoll, breakRoll, navigationRoll, gravity, placed, minesExplode, seekerActivated, seekerMoved, seekerExplodes, ordnanceAttack, interceptors, repair`.
- Where things are: `mount.disabled`; `ship.adf`, `ship.mr` and `ship.defenses` as they stand now; everything else (fire, combatControl, navigation, original ADF and MR) in `ship.data.adv`; `state.data.adv.mines` and `.seekers`.
- Mines laid before play: put `...laidBeforehand([{ side, kind, hex }])` in the scenario's `data`, and take them off the minelayer's supply.

## Where the book disagrees with itself

Set in `OPTIONS` in `tables.js`, or with `registerRules(createAdvancedRules({ id:'my-set', electronBatteryRange: 10 }))`.

| Option | Now | Other reading |
|---|---|---|
| `electronBatteryRange` | 12 (p. 11) | 10 (back cover) |
| `fireTiming` | `'opponent'`: start of the enemy's combat phase (p. 13) | `'own'`: start of your own (p. 10) |
| `mapMargin` | 15 hexes beyond the edge, then the ship is out of the battle | any number; the book sets none |
| `laserCannonHalvedByMask` | true (p. 12, and the Basic rules) | false (the back cover has no asterisk) |

## Guesses, until Jacob confirms them

1. Gravity turns a ship once per pass, in the hex where the planet falls behind its beam. That is what the p. 10 diagram shows; the text gives no hex.
2. A ship caught heading straight at a planet is destroyed on entering the well, not on its next move.
3. A hit on a weapon or defense that is already wrecked is a hull hit (p. 14; Jacob, 2026-12-28). With several of the same weapon, the next working one is wrecked first. `wreckedSystem: 'skip'` moves on down the list instead.
4. One hull repair attempt per ship per repair turn (`hullRepairsPerTurn`). Drive and steering may have several, as the book says.
5. A second navigation hit, or a disastrous fire on a ship already burning, is a hull hit.
6. A masking cloud counts towards the limit of one screen. It stays up if its launcher is destroyed.
7. Navigation damage is rolled again each turn. The ship still chooses its speed.
8. Seekers become visible once activated, ignore stations, and pick the "largest" ship by original hull points.
9. A seeker that a moving ship runs into picks its target at once, but damage lands after all movement, like other damage to moving ships.
10. Mines roll to hit each ship separately. Ships that crossed the same mined hex that turn may share interceptors.
11. Only friendly ships may launch interceptors for each other.
12. A minelayer may also use the hex it started its move in. It may mine a hex that secretly holds enemy mines; it is not told.
13. Going into orbit counts as using ADF for breaking apart. A gravity turn does not count.
14. Ships may fly up to `mapMargin` hexes beyond the map and come back. Ships listed in `laidBeforehand(items, exits)` leave for good at the printed edge.

## Tests

`npm test`. Expected numbers are typed in from the book, separately from `tables.js`. `game.test.js` plays through the engine, including 12 random games.
