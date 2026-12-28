# Accipiter Astrorum

A fan-made computer version of the *Star Frontiers: Knight Hawks* board game, played in the browser. Play against the computer in the four rulebook scenarios, a random fleet battle, or a scenario you build yourself, with the Basic or Advanced rules.

Source code is public domain. Star Frontiers is property of Wizards of the Coast, with whom this project has no association.

## Play

Download `Accipiter-Astrorum.html` from the [latest release](https://github.com/x-Lanceman-x/accipiter-astrorum/releases/latest) and double-click it. That one file is the whole game: there is nothing to install, and it works without an internet connection. Battles and scenarios are saved in the browser you play in.

## Play from the source

You need [Node.js](https://nodejs.org) 22 or later. Then double-click the launcher for your computer. It starts the game and opens it in your browser:

- **Windows:** `play.bat`
- **Mac:** `play.command`. If macOS blocks it the first time, allow it under System Settings > Privacy & Security.
- **Linux:** `play.sh` (choose "Run in Terminal" if asked)

Keep the window it opens while you play, and close it to stop the game. The first start needs an internet connection.

To start it by hand instead, run `npm start` in this folder and open http://localhost:8080/game/. There is nothing to build. Opening `index.html` directly does not work, because browsers refuse modules from `file://`.

Battles between two people are switched off for now (`ONLINE_PLAY` in `game/js/lobby.js`).

## Test

    npm test

## Release

`npm run release` packs the game into `dist/Accipiter-Astrorum.html`. Attach that file to a new GitHub release.

## What is where

| Folder | Holds |
|---|---|
| [`game/`](game/README.md) | The screen, the computer player, custom and random battles, online play (switched off for now) |
| [`engine/`](engine/README.md) | Basic rules: movement and combat |
| [`advanced/`](advanced/README.md) | Advanced rules: damage, repairs, weapons |
| [`fortress-kdikit/`](fortress-kdikit/README.md) | The Fortress Kdikit scenario and carrier rules |

The rules calls behind all of this are listed below. Each folder's README has the technical detail.

## Rulings and assumptions

The rulebook leaves some things out and contradicts itself in a few places. This is how the game plays those cases. Page numbers are the printed ones in the Knight Hawks tactical manual.

- **Ruled**: Jacob decided this one.
- **Accepted**: our reading, which Jacob looked at and agreed with.
- Everything unmarked is our own assumption and could still change.

### Map

- **Ruled.** The map is 55 by 39 hexes, numbered column then row from 0101 (upper left) to 5539. The book does not give a size.
- The "short ends" of the map are the left and right edges.
- A planet needs open hexes all round it, so it cannot touch the map edge.

### Movement, orbit and docking

- **Ruled.** A ship docks by ending its move in the base's hex after moving no more hexes than its ADF. Its speed becomes 0. Page 3 says a ship does not move on the turn it stops, which would make docking at an orbiting station nearly impossible.
- The base's own speed does not matter, so a fighter can land on a moving carrier.
- A ship that starts its move next to a planet may go into orbit at any speed, even with no ADF left. It moves one hex round the planet that same turn.
- In the Basic game, a ship with no legal move because a planet is in the way crashes. The book says only that it may not enter the hex.
- In the Basic game, a ship that leaves the map is gone at once, so nothing can shoot at it that turn.

### Shooting

- **Ruled.** A moving ship can be shot at in any hex it entered, but not in the hex it started from.
- **Ruled.** A ship fires one rocket battery per game turn, in its own combat phase or in defensive fire, not both. Lasers may fire in both. Page 5 can be read either way.
- **Ruled.** Half damage rounds up. Page 6 says up in the text and down in the table.
- A planet blocks a shot only if every shortest path to the target runs through it.
- In the moving side's own fire, a forward weapon can hit a ship in the same hex only where the mover ends its move.
- A defender's forward weapon can hit a ship that entered its hex only if that ship came in from dead ahead. The defender then gets the head-on bonus too.
- Interceptors and evasion are chosen attack by attack, after seeing earlier results.
- Evading once covers every later torpedo in that phase. If the ship has no legal evasive move next turn, it may move normally.
- Changing speed or course drops a masking screen at once, so it gives no cover from defensive fire that turn. A screen raised in orbit drops when the ship is back in the hex where it was raised.

### Bases, fighters and rearming

- **Accepted.** A fighter launched from a moving carrier starts with the carrier's speed and facing, and gets no free turn. Like a ship leaving a station, it starts from the hex where its base began the turn.
- **Accepted.** A fighter lands by ending a move of 5 hexes or fewer in the base's hex. This is the docking ruling with a fighter's ADF.
- A "complete game turn" docked is a whole numbered turn. The turn a ship arrives does not count, but a ship that begins the battle docked counts turn 1.
- Any attack on the base holds up rearming that turn, even a miss.
- Fighters and assault scouts may rearm before they have fired everything.
- When a base or a docked ship is destroyed, the blast (half its original hull points) rounds up. The station rule on page 8 also applies to carriers, so fighters aboard are lost with their carrier.
- Ships that survive the loss of a station stay in its orbit.
- A station can hold any number of docked ships.

### Advanced game

Where the book disagrees with itself:

- **Accepted.** Electron beam batteries reach 12 hexes (page 11), not 10 (back cover).
- **Accepted.** A burning ship rolls for damage at the start of the enemy's combat phase (page 13). The turn sequence on page 10 can be read as its own.
- **Accepted.** A masking screen halves laser cannon damage (page 12). The back cover leaves out the mark that says so.

Map and gravity:

- **Accepted.** Ships may fly up to 15 hexes beyond the map edge and come back. Farther out, they have left the battle. The book lets players add as much map as they like. Its options to wrap round to the far side or to shift all the counters are not in the game.
- Gravity turns a ship once per pass, in the hex where the planet falls behind its beam. This follows the page 10 diagram, because the text names no hex.
- A ship heading straight at a planet is destroyed on entering the gravity well, not on its next move.

Damage and repair:

- A hit on a weapon or defense that is already wrecked moves on to the next one listed, and becomes a hull hit only if none is left. Page 14 can be read more strictly, as a hull hit straight away.
- A second navigation hit, or a disastrous fire on a ship already burning, is a hull hit.
- Navigation damage is rolled again each turn. The ship still chooses its speed, and it no longer owes an evasive move.
- Going into orbit counts as using ADF when a badly damaged ship might break apart. A turn caused by gravity does not count.
- A ship may try one hull repair per repair turn. Drive and steering may have several, as the book says.

Screens and interceptors:

- A masking screen counts towards the limit of one screen at a time. A cloud already out stays if its launcher is wrecked.
- Only friendly ships in the same hex may launch interceptors for each other.

Mines and seekers:

- Mines roll to hit each ship separately. Ships that crossed the same mined hex that turn may share interceptors.
- Mines also hit a station whose orbit carries it into them, along with any docked ship that can be attacked.
- A ship may drop mines or seekers in the hex it started its move in, as well as those it passed through. If the hex secretly holds enemy mines, the player is not told.
- Seekers can be seen once activated, and they fly round planets.
- The "largest" ship in a hex, for a seeker, is the one with the most original hull points.
- A seeker that a moving ship runs into picks its target at once, but the damage lands after all movement.

### Surprise Attack

- The battle ends as soon as the result is certain: the Sathar win if Z'Gata is destroyed or leaves without the crew, or if Doliin Bay is destroyed before the crew is off.
- The UPF win at once if both Sathar ships are gone, since nothing can stop the evacuation.
- After the evacuation the station's guns fall silent, but it can still use its interceptors.

### Fortress Kdikit

- "At least 15 hexes from any map edge" is counted to the edge hex, so the planet goes in columns 16 to 40 and rows 16 to 24.
- The Sathar may start on any of the four edges, facing any way.
- If both fleets are gone, the game is a draw.

### Close Escort

- **Accepted.** Megasaurus flies straight on at speed 5 and leaves for good at the map edge. Nobody can steer it. Only damaged navigation can turn it.
- If both sides lose their last ship, the game is a draw.

### The Stand

- Mines and seekers laid before the battle come out of the minelayer's own 20 and 4.
- "The middle of the map" is hex 2820.
- If both sides lose their last ship, the game is a draw.

### Custom scenarios and random battles

The book invites players to invent battles but gives no rules for it, so these limits are ours:

- Ships carry at most what their class lists in the book, and may carry less. Each side can have up to 20 ships. There can be up to 5 planets, at least 3 hexes apart.
- Basic stations stay within the book's 20 to 200 hull points and Advanced ones within 20 to 300. An Advanced station's weapons are not tied to its size, although page 15 allows one per 50 hull points.
- A ship that must be destroyed also counts as beaten if it leaves the map.
- When a turn limit runs out, last fleet standing is a draw. Otherwise the side that had to act loses.
- Random battles match the fleets by strengths measured in computer against computer games, not by anything in the book. See [`game/README.md`](game/README.md).

### Known difference from the book

- In the Advanced game, page 13 says a ship with an MR of 0 cannot change its facing even when stopped. The game still lets a stopped or orbiting ship turn on the spot.
