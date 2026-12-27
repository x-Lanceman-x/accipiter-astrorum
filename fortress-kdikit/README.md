# Fortress Kdikit scenario

A scenario module for the rules engine in `../engine/`. Source: rulebook printed pp. 7-9.

- `roster.js` both fleets
- `scenario.js` set-up, set-up checks, suggested set-ups, victory. Default export is ready for `registerScenario`.
- `ai.js` `shipOrder` and `worth`: when the computer launches, recalls and rearms fighters, and what it prefers to shoot at
- `test/` run with `node --test` in this folder

Launching, landing, rearming and blast damage live in the engine (see its README, "Rulings"); `test/carriers.test.js` checks them against the book.

A set-up screen should call `checkUpfSetup(upf)` first, then `checkSatharSetup(sathar)` (the UPF sets up first). Both return a list of sentences, empty when legal. Then `createGame(fortressKdikit, { seed, params: { upf, sathar } })`, or by id after `registerScenario(fortressKdikit)`. `suggestedUpf()` and `suggestedSathar(edge, speed)` serve as quick start and as the computer's set-up.

The playable screen is in `../game/`.

## Where the book is silent (guesses)

1. A fighter launched from a moving carrier starts with the carrier's speed and facing, with no free turn. `options.launchSpeed: 'zero'` starts it from a standstill instead.
2. A fighter lands by ending a move of 5 hexes or fewer in the base's hex, and stops there. The book says it must stop in that hex, but also that a stopping ship does not move that turn, which would make landing on an orbiting station nearly impossible. The carrier itself may be moving.
3. "One complete game turn on board" is the first full numbered turn after the landing turn.
4. A missed shot at the base still counts as an attack and holds up rearming.
5. Fighters may rearm before firing their last rocket.
6. Fighters aboard are lost with a destroyed carrier (the station rule applied to carriers).
7. "At least 15 hexes from any map edge" is counted to the edge hex, so the planet goes in columns 16-40, rows 16-24.
8. Sathar may start on any of the four edges, facing any way.
9. If both fleets are gone, the game is a draw. A fighter keeps its fleet in the fight.
