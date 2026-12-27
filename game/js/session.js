// Runs one game: asks whichever player must act for an action, applies it with the rules
// engine, and hands the events to the display. A player is any object with
// decide(state, side) returning an action or a promise of one, so a person at this screen,
// the computer, or later a person across a network all fit the same slot.
import { createGame, applyAction, whoActs, viewFor } from './rules.js';

export class Session {
  // Pass `state` to carry on a saved game. Games saved before the rocket battery ruling move to it.
  constructor({ scenario, seed, params, players, onEvents, state }) {
    this.state = createGame(scenario, { seed, params }); if (state) this.state = { ...state, options: { ...state.options, rocketBatteryPer: 'gameTurn' } }; this.players = players; this.onEvents = onEvents; this.over = false;
  }
  async run() {
    let side;
    while (!this.over && (side = whoActs(this.state))) {
      const action = await this.players[side].decide(viewFor(this.state, side), side);
      if (this.over) return;
      const { state, events } = applyAction(this.state, action), before = this.state;
      this.state = state;
      await this.onEvents(events, before, state);
    }
    return this.state;
  }
  stop() { this.over = true; }
}
