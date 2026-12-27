# Accipiter Astrorum: the playable game

Browser game on top of `../engine/`. Plain JavaScript modules, no build step.

- Run: serve the folder above this one (`npx http-server`) and open `/game/`. Opening `index.html` directly does not work, because browsers refuse modules from `file://`; the one-file release does.
- Test: `node --test` in this folder.
- Publish: put `index.html`, `style.css`, `js/`, `../engine/*.js` (as `engine/`) `../advanced/*.js` (as `advanced/`) and `../fortress-kdikit/*.js` (as `fortress-kdikit/`) side by side, and change `../../` to `../` in `js/rules.js`, `js/advanced.js` and `js/fortress.js`.

| File | Job |
|---|---|
| `js/session.js` | Runs a game. A player is any object with `decide(state, side)` returning an action or a promise of one, so a person, the computer or a networked person (`js/lobby.js`) fits the same slot |
| `js/ai.js` | Computer player. Gets `viewFor(state, side)` and returns one engine action |
| `js/judge.js` | The arithmetic behind the computer's choices: what damage is worth, where a ship could be next, how to share out a volley |
| `js/online.js` | Battles between two people: what is stored, set-ups checked and joined, orders kept in step. No display code |
| `js/lobby.js` | The same battles on screen: the list, joining, waiting, and the two players a `Session` needs |
| `js/battles.js` | The scenarios on the start screen: words, art, and which engine scenario to run. Add a scenario here |
| `js/fortress.js` | Brings in `../fortress-kdikit/`: scenario, set-up checks, and the computer's fighter and carrier habits |
| `js/advanced.js` | Brings in `../advanced/`, the Advanced rule set |
| `js/advanced-battles.js` | Close Escort and The Stand: fleets, legal starting places, victory, and where the computer sets up |
| `js/advanced-ui.js` | Advanced panels (screens, seekers, incoming mines and seekers, repairs), damage in words, and playback of the Advanced events |
| `js/deploy.js` | Placing ships, mines and seekers before an Advanced battle |
| `js/scenario.js` | The Surprise Attack scenario in the engine's format |
| `js/custom.js` | Custom scenarios as plain data: class limits, starting points, checks, goals, and turning the data into an engine scenario |
| `js/random.js` | Draws random fleet battles as custom scenarios: what each class is worth, fleets, planets and starting lines |
| `tools/release.js` | Packs the game into one HTML file for a GitHub release (`npm run release` in the folder above) |
| `tools/` | `play.js` plays random battles computer against computer, `fit.js` works out ship strengths from them, `check.js` reports how even they were |
| `js/builder.js` | The screen that edits that data. Scenarios are kept in the browser's `localStorage` (`kh-sa-custom`) and can be copied out as a code |
| `js/main.js` | Panels and controls; turns taps into the same actions |
| `js/view.js`, `js/hex.js`, `js/ships.js` | Map, animation and ship art, all drawn in code |

Levels are in `LEVELS` in `ai.js`, and the weights the computer plays by in `TUNE`. Judge a change to either over 50 or more computer against computer games; ten tell you almost nothing.

## Choices the book leaves open

- With both Sathar ships gone, the UPF wins at once, since nothing can stop the evacuation.
- The Sathar computer arrives in Surprise Attack at speed 2, 3 or 4 by level, and at Kdikit at 8, 8 or 5 (`ARRIVAL` in `ai.js`). The book allows any speed.
- The UPF computer puts Ken'zah Kit in the middle as a Cadet, and beside the top or bottom edge otherwise (`upfSetup`). The book allows any place and advises the middle.
- Fortress Kdikit's own guesses are in `../fortress-kdikit/README.md`.
- Fighters aboard a base are not drawn. The base's name shows how many, as in "Infamous +5".
- The rules guesses under "Rulings" in the engine's README apply too.

## Advanced battles: choices made here

- The screen shows an Advanced game only through `viewFor` and `eventsFor` for the person's side, so enemy mines stay secret. Saved games in the browser hold the full state.
- Ships may fly up to 15 hexes beyond the printed map and come back (`mapMargin` in `../advanced/tables.js`).
- Close Escort: Megasaurus holds its course at speed 5 and leaves for good at the map edge. The person or the computer cannot steer it; only damaged navigation can. A die roll decides who moves first.
- Close Escort: every UPF ship starts at speed 5. Sathar speeds are free, and can differ by ship.
- The Stand: the UPF knows which edge the Sathar will use. Up to 20 mines and 4 seekers can be laid first; the suggested field uses 20 and 3.
- The Stand: a side left with only fighters can do no better than a draw.

## Custom scenarios: choices made here

- Each scenario is Basic or Advanced (`rules`); older ones are Basic. In the Advanced game class limits come from p. 15, and stations have 20 to 300 hull points. In the Basic game each class can carry up to the book's maximum (pp. 7-8), and hull, ADF and MR are the class's own. Stations have 20 to 200 hull points and must orbit a planet.
- Goals: last fleet standing, destroy one ship, or get one ship off the map (by any edge or a named one), each with an optional turn limit. At the limit, last fleet standing is a draw; otherwise the side that had to act loses.
- A ship that must be destroyed also counts as beaten if it leaves the map.
- Up to 20 ships a side and 5 planets, which must be at least 3 hexes apart.
- The engine always gives side A the first move, so "who moves first" decides which fleet is side A. Use `sideFor` and `teamFor`.

## Random battles: choices made here

- A press of Random battle draws a new one and replaces the last, unless that was kept or edited (`drawn` in the data marks one that can be replaced).
- Last fleet standing. Every ship has its class's full load. No stations, minelayers, freighters or mines; fighters come only aboard a carrier.
- The planets and starting lines look the same from both ends, both fleets start at one speed, and the ends and first move are drawn. Only the fleets differ.
- Strengths (`STRENGTH`) were fitted on 2026-12-27 to captain against captain: 342 Basic and 638 Advanced games. They measure ships as this computer player uses them, so refit after a big change to `ai.js`. Moving first turned out a slight handicap, so that fleet is 3 or 4% stronger (`FIRST_BONUS`).
- Checked on fresh games, 6 to a battle. Basic: 251 games, 42 battles, too close to even to tell from luck. Advanced medium and large: 243 games, 41 battles, typically within 13 points of even (such as 37 to 63).

## Battles between two people

**Hidden for now**, while hosting is decided. `ONLINE_PLAY` in `js/lobby.js` turns it back on; nothing below was removed. Turning it on also needs "or for two people online" back in the description in `index.html`.

- Both open the published page. Its shared store (`claude.use('db')`) holds each battle, so there is no server of our own. The page must declare `db` and `user` (scope `profile`). Without the store the game still runs against the computer.
- Only the page's owner and people who may write its data can play. For someone outside the owner's organization, that means an email invitation as Editor.
- Each screen runs the rules itself from the same seed and orders. Every order carries a mark of the state it was given in, so a difference is noticed at once. A change to the rules or to a scenario therefore ends battles that are under way: `replay` refuses them.
- Hidden mines, seekers and the dice seed are in the shared store. The screen never shows them, but someone who digs through the browser's tools could find them.
- In Surprise Attack and Fortress Kdikit the Sathar place their ships after the UPF. In the Advanced battles both place at once, and the edge and who moves first are drawn when the battle is opened.
- `test/fakestore.js` stands in for the store in tests.
