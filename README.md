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

Each folder's README lists the choices made where the rulebook is unclear.
