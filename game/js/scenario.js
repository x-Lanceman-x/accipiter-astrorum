// "Surprise Attack!" (rulebook p. 8-9) as a scenario for the rules engine.
// Ship lists and victory come from the book; the text is our own.
export const STATION = 'doliin-bay', ZGATA = 'zgata', STILETTO = 'stiletto', VENOMOUS = 'venomous', PERDITION = 'perdition';
export const TURNS_NEEDED = 3;
const alive = s => s && s.status === 'active';

export const surpriseAttack = {
  id: 'surprise-attack',
  name: 'Surprise Attack!',
  rules: 'basic',
  sides: { A: { name: 'Sathar' }, B: { name: 'UPF' } },

  // params: { planet:'2820', station:'2720', dir:'cw', speed:8, sathar:{ venomous:{hex,facing}, perdition:{hex,facing} } }
  setup(p = {}) {
    const planet = p.planet || '2820', station = p.station || '2720', speed = p.speed ?? 8;
    const v = p.sathar?.venomous || { hex: '0118', facing: 0 }, c = p.sathar?.perdition || { hex: '0120', facing: 0 };
    return {
      planets: [{ id: 'kenzah-kit', name: "Ken'zah Kit", hex: planet }],
      ships: [
        { id: STATION, name: 'UPFB Doliin Bay', side: 'B', cls: 'spaceStation', hex: station, facing: 0, speed: 0, hull: 25, adf: 0, mr: 0,
          weapons: { laserBattery: 1 }, defenses: { reflectiveHull: true, icm: 6 }, orbit: { planet: 'kenzah-kit', dir: p.dir || 'cw' } },
        { id: ZGATA, name: "UPFS Z'Gata", side: 'B', cls: 'frigate', hex: station, facing: 0, speed: 0, hull: 40, adf: 3, mr: 3,
          weapons: { laserCannon: 1, laserBattery: 1, torpedo: 2 }, defenses: { reflectiveHull: true, icm: 4 }, docked: STATION },
        { id: STILETTO, name: 'UPFS Stiletto', side: 'B', cls: 'assaultScout', hex: station, facing: 0, speed: 0, hull: 15, adf: 5, mr: 4,
          weapons: { assaultRocket: 4, laserBattery: 1 }, defenses: { reflectiveHull: true }, docked: STATION },
        { id: VENOMOUS, name: 'SAV Venomous', side: 'A', cls: 'destroyer', hex: v.hex, facing: v.facing, speed, hull: 50, adf: 3, mr: 2,
          weapons: { laserCannon: 1, laserBattery: 1, torpedo: 2 }, defenses: { reflectiveHull: true, maskingScreen: 2 } },
        { id: PERDITION, name: 'SAV Perdition', side: 'A', cls: 'heavyCruiser', hex: c.hex, facing: c.facing, speed, hull: 80, adf: 1, mr: 1,
          weapons: { laserBattery: 2, rocketBattery: 4, torpedo: 2 }, defenses: { reflectiveHull: true, icm: 2 } },
      ],
      data: { evacuated: false },
    };
  },

  // Three complete turns docked (not necessarily in a row) bring the crew aboard; the station's guns then fall silent.
  onEvent(ctx, event) {
    const d = ctx.state.data;
    if (event.type !== 'turnEnd' || d.evacuated) return;
    const z = ctx.state.ships[ZGATA], b = ctx.state.ships[STATION];
    if (alive(z) && alive(b) && (z.dockedTurns[STATION] || 0) >= TURNS_NEEDED) {
      d.evacuated = true; for (const m of b.mounts) m.disabled = true;
      ctx.emit({ type: 'evacuated', ship: ZGATA, station: STATION });
    }
  },

  // The book: the UPF wins if the crew is taken off and Z'Gata leaves the map. Any other result is a Sathar victory.
  victory(state) {
    const s = state.ships, z = s[ZGATA], done = state.data.evacuated;
    if (z.status === 'left') return done ? { winner: 'B', reason: "Z'Gata escaped with the crew of Doliin Bay." } : { winner: 'A', reason: "Z'Gata left before the station's crew was aboard." };
    if (z.status === 'destroyed') return { winner: 'A', reason: "Z'Gata was destroyed." };
    if (!done && !alive(s[STATION])) return { winner: 'A', reason: 'Doliin Bay was destroyed before its crew got away.' };
    // Our addition: with no Sathar ship left, nothing can stop the evacuation, so the game ends here.
    if (!alive(s[VENOMOUS]) && !alive(s[PERDITION])) return { winner: 'B', reason: 'No Sathar ship is left to stop the evacuation.' };
    return null;
  },
};
