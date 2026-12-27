// What the screen needs to know about each scenario: the words, the art and how play begins.
import { surpriseAttack, TURNS_NEEDED } from './scenario.js';
import { fortressKdikit } from './fortress.js';
import { ESCORT, STAND } from './advanced-battles.js';

export const FIRST = 'surprise-attack', FORTRESS = 'fortress-kdikit';
export const BATTLES = {
  [FIRST]: {
    scenario: surpriseAttack, title: 'Surprise Attack',
    text: `Two Sathar warships drop out of the Void toward the small station Doliin Bay. The frigate Z'Gata must stay docked for ${TURNS_NEEDED} full turns to take off the station's crew, then run for any edge of the map.`,
    sides: { B: 'UPF: save the crew', A: 'Sathar: stop them' }, place: { B: 'Place the station', A: 'Choose your approach' },
    arrival: p => `The Sathar arrive at speed ${p.speed}.`,
    art: { UPF: ['space-station', 'frigate'], Sathar: ['heavy-cruiser', 'destroyer'] },
  },
  [FORTRESS]: {
    scenario: fortressKdikit, title: 'Fortress Kdikit',
    text: 'A Sathar carrier group with five fighters comes for the great station above Kdikit. A battleship, a thin escort and the station\'s own two fighters stand in the way. The last fleet standing wins, but a side left with only fighters can do no better than a draw.',
    sides: { B: 'UPF: hold the fortress', A: 'Sathar: break it' }, place: { B: 'Place your ships', A: 'Place your ships' }, quick: true,
    arrival: p => `The Sathar arrive at the ${p.sathar.edge} edge at speed ${p.sathar.speed}.`,
    art: { UPF: ['space-station', 'battleship'], Sathar: ['assault-carrier', 'fighter'] },
  },
  // Advanced battles: `adv` holds the fleets and starting places; `scenario` is made from the chosen set-up.
  [ESCORT.id]: {
    adv: ESCORT, scenario: ESCORT.scenario, title: 'Close Escort',
    text: 'The freighter Megasaurus is crossing the map at a steady speed with a light cruiser and two assault scouts around it. A Sathar light cruiser and a destroyer come from the far side to kill the whole convoy. Advanced rules: hits can break engines, weapons and screens, and crews make repairs every third turn.',
    sides: { B: 'UPF: guard the convoy', A: 'Sathar: destroy it' }, place: { B: 'Place your ships', A: 'Place your ships' }, quick: true,
    arrival: p => `The UPF starts at the ${p.edge} edge. ${p.first === 'UPF' ? 'The UPF' : 'The Sathar'} won the roll and move first.`,
    art: { UPF: ['light-cruiser', 'freighter'], Sathar: ['light-cruiser', 'destroyer'] },
  },
  [STAND.id]: {
    adv: STAND, scenario: STAND.scenario(), title: 'The Stand',
    text: "A Sathar carrier fleet closes on Ken'zah Station. The UPF has been warned in time to lay hidden mines and seeker missiles in its path. Advanced rules: hits can break engines, weapons and screens, and crews make repairs every third turn.",
    sides: { B: 'UPF: hold the station', A: 'Sathar: break through' }, place: { B: 'Place ships and mines', A: 'Place your ships' }, quick: true,
    arrival: p => `The Sathar arrive at the ${p.edge} edge.`,
    art: { UPF: ['space-station', 'minelayer'], Sathar: ['assault-carrier', 'heavy-cruiser'] },
  },
};
