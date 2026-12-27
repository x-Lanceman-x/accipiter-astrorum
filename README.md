# Accipiter Astrorum

A fan-made computer version of the *Star Frontiers: Knight Hawks* board game, played in the browser. Play against the computer in the four rulebook scenarios, a random fleet battle, or a scenario you build yourself, with the Basic or Advanced rules.

This is a private project for a few friends. The rulebook is not included, so bring your own copy.

## Play

You need [Node.js](https://nodejs.org) 22 or later. From this folder:

    npm start

Then open http://localhost:8080/game/. There is nothing to build. Opening `index.html` directly does not work, because browsers refuse modules from `file://`.

Battles between two people need the published page's shared store, so they do not work from a local copy.

## Test

    npm test

## What is where

| Folder | Holds |
|---|---|
| [`game/`](game/README.md) | The screen, the computer player, custom and random battles, online play |
| [`engine/`](engine/README.md) | Basic rules: movement and combat |
| [`advanced/`](advanced/README.md) | Advanced rules: damage, repairs, weapons |
| [`fortress-kdikit/`](fortress-kdikit/README.md) | The Fortress Kdikit scenario and carrier rules |

Each folder's README lists the choices made where the rulebook is unclear.
