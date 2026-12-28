// Advanced game numbers, from printed pp. 11-15 of the rulebook.
// Where the book disagrees with itself, the choice is in OPTIONS so it can be flipped in one place.

export const OPTIONS = {
  // Electron beam battery range: 12 on p. 11, 10 on the back cover.
  electronBatteryRange: 12,
  // When a burning ship rolls. 'opponent' (p. 13): at the start of the enemy's combat phase.
  // 'own' (one reading of p. 10): at the start of its own side's combat phase.
  fireTiming: 'opponent',
  // Laser cannon hits through a masking screen do half damage on p. 12; the back cover has no asterisk.
  laserCannonHalvedByMask: true,
  // A listed system that is already wrecked: 'hull' makes it a hull hit (p. 14), 'skip' tries the next on the list.
  wreckedSystem: 'hull',
  // GUESS. How many separate hull repairs a ship may try in one repair turn (1, or Infinity).
  hullRepairsPerTurn: 1,
  // GUESS. How far beyond the printed map a ship may fly before it has left the battle for good. The book
  // lets players add as much map as they like; a limit keeps a runaway from making a game endless.
  mapMargin: 15,
  // A repair turn follows every this many game turns.
  repairInterval: 3,
};

// ff: forward firing; rd: loses 5% per hex; mpo: only in your own combat phase; ltd: limited supply;
// placed: put on the map, never fired. half: defenses that halve hull damage.
export const WEAPONS = {
  laserCannon:     { name: 'laser cannon', code: 'LC', ff: true,  rd: true,  mpo: false, ltd: false, range: 10, dtm: 0,   dice: [2, 0] },
  laserBattery:    { name: 'laser battery', code: 'LB', ff: false, rd: true,  mpo: false, ltd: false, range: 9,  dtm: 0,   dice: [1, 0] },
  protonBattery:   { name: 'proton beam battery', code: 'PB', ff: false, rd: true,  mpo: false, ltd: false, range: 12, dtm: 10,  dice: [1, 0] },
  electronBattery: { name: 'electron beam battery', code: 'EB', ff: false, rd: true,  mpo: false, ltd: false, range: 12, dtm: 10,  dice: [1, 0] },
  disruptorCannon: { name: 'disruptor cannon', code: 'DC', ff: true,  rd: true,  mpo: false, ltd: false, range: 9,  dtm: 20,  dice: [3, 0] },
  torpedo:         { name: 'torpedo', code: 'T',  ff: false, rd: false, mpo: true,  ltd: true,  range: 4,  dtm: -20, dice: [4, 0] },
  assaultRocket:   { name: 'assault rocket', code: 'AR', ff: true,  rd: false, mpo: true,  ltd: true,  range: 4,  dtm: -10, dice: [2, 4] },
  rocketBattery:   { name: 'rocket battery', code: 'RB', ff: false, rd: false, mpo: false, ltd: true,  range: 3,  dtm: -10, dice: [2, 0] },
  mine:            { name: 'mines', code: 'M',  ff: false, rd: false, mpo: false, ltd: true,  range: 0,  dtm: -20, dice: [3, 5], placed: true },
  seeker:          { name: 'seeker missile', code: 'S',  ff: false, rd: false, mpo: false, ltd: true,  range: 0,  dtm: -20, dice: [5, 0], placed: true },
};

const row = (none, reflectiveHull, protonScreen, electronScreen, stasisScreen, maskingScreen, icm = 0) =>
  ({ none, reflectiveHull, protonScreen, electronScreen, stasisScreen, maskingScreen, icm });

// Percent to hit, by weapon and defense. icm is the change per interceptor missile.
export const COMBAT_TABLE = {
  laserCannon:     row(75, 60, 75, 75, 75, 25),
  laserBattery:    row(65, 50, 65, 65, 65, 20),
  protonBattery:   row(60, 60, 25, 70, 40, 50),
  electronBattery: row(60, 60, 70, 25, 40, 50),
  disruptorCannon: row(60, 60, 50, 50, 40, 50),
  torpedo:         row(50, 50, 50, 50, 75, 50, -10),
  assaultRocket:   row(60, 60, 60, 60, 60, 60, -5),
  rocketBattery:   row(40, 40, 40, 40, 40, 40, -3),
  mine:            row(60, 60, 60, 60, 80, 60, -5),
  seeker:          row(75, 75, 75, 75, 90, 75, -8),
};

// Weapon and defense pairs that halve hull damage, rounding up.
export const HALF_DAMAGE = {
  laserCannon: ['maskingScreen'],
  laserBattery: ['maskingScreen'],
  protonBattery: ['protonScreen'],
  electronBattery: ['electronScreen'],
};

const LC = 'laserCannon', LB = 'laserBattery', PB = 'protonBattery', EB = 'electronBattery', DC = 'disruptorCannon';
const T = 'torpedo', AR = 'assaultRocket', RB = 'rocketBattery';
const PS = 'protonScreen', ES = 'electronScreen', SS = 'stasisScreen', MS = 'maskingScreen', ICM = 'icm';

// Highest modified d100 for each result; the first row the roll fits is the result.
export const DAMAGE_TABLE = [
  { upTo: 10, kind: 'hull', times: 2 },
  { upTo: 45, kind: 'hull', times: 1 },
  { upTo: 49, kind: 'drive', lose: 'one' },
  { upTo: 52, kind: 'drive', lose: 'half' },
  { upTo: 53, kind: 'drive', lose: 'all' },
  { upTo: 58, kind: 'steering', lose: 'one' },
  { upTo: 60, kind: 'steering', lose: 'all' },
  { upTo: 62, kind: 'weapon', list: [LC, LB, PB, EB, AR, RB] },
  { upTo: 64, kind: 'weapon', list: [PB, EB, LB, RB, T, AR] },
  { upTo: 66, kind: 'weapon', list: [DC, LC, AR, T, LB] },
  { upTo: 68, kind: 'weapon', list: [T, AR, EB, PB, LB, RB] },
  { upTo: 70, kind: 'weapon', list: [LB, RB, T, AR, PB, EB, LC] },
  { upTo: 74, kind: 'power' },
  { upTo: 77, kind: 'defense', list: [PS, ES, SS, MS, ICM] },
  { upTo: 80, kind: 'defense', list: [MS, ICM, SS, PS, ES] },
  { upTo: 84, kind: 'defense', list: [ICM, SS, PS, ES, MS] },
  { upTo: 91, kind: 'combatControl' },
  { upTo: 97, kind: 'navigation' },
  { upTo: 105, kind: 'fire' },
  { upTo: 116, kind: 'damageControl' },
  { upTo: 120, kind: 'disaster' },
];

export const damageResult = (modified) => DAMAGE_TABLE.find((r) => modified <= r.upTo) ?? DAMAGE_TABLE.at(-1);

const cls = (name, hull, adf, mr, dcr, weapons, defenses) => ({ name, hull, adf, mr, dcr, weapons, defenses });
const RH = { reflectiveHull: true };

// Printed p. 15; the freighter is the one in the Close Escort scenario. Stations vary, so give theirs per ship.
export const CLASSES = {
  fighter: cls('Fighter', 8, 5, 5, 30, { [AR]: 3 }, { ...RH }),
  assaultScout: cls('Assault scout', 15, 5, 4, 50, { [AR]: 4, [LB]: 1 }, { ...RH }),
  frigate: cls('Frigate', 40, 4, 3, 70, { [LC]: 1, [RB]: 4, [LB]: 1, [T]: 2 }, { ...RH, [MS]: 2, [ICM]: 4 }),
  destroyer: cls('Destroyer', 50, 3, 3, 75, { [LC]: 1, [RB]: 4, [LB]: 1, [T]: 2, [EB]: 1 }, { ...RH, [MS]: 2, [ICM]: 5 }),
  minelayer: cls('Minelayer', 50, 1, 2, 75, { mine: 20, seeker: 4, [LB]: 2 }, { ...RH, [ICM]: 4 }),
  lightCruiser: cls('Light cruiser', 70, 3, 2, 100, { [DC]: 1, [LB]: 1, [EB]: 1, [PB]: 1, [RB]: 6, [T]: 4 },
    { ...RH, [ES]: true, [SS]: true, [ICM]: 8 }),
  heavyCruiser: cls('Heavy cruiser', 80, 2, 1, 120, { [LB]: 2, [PB]: 1, [EB]: 1, [DC]: 1, seeker: 2, [T]: 4, [RB]: 8 },
    { ...RH, [ES]: true, [PS]: true, [SS]: true, [ICM]: 8 }),
  assaultCarrier: cls('Assault carrier', 75, 2, 1, 150, { [LB]: 1, [PB]: 1, [RB]: 8 }, { ...RH, [MS]: 4, [ICM]: 10 }),
  battleship: cls('Battleship', 120, 2, 2, 200, { [DC]: 1, [LB]: 3, [PB]: 1, [EB]: 2, seeker: 4, [T]: 8, [RB]: 10 },
    { ...RH, [ES]: true, [PS]: true, [SS]: true, [ICM]: 12 }),
  freighter: cls('Freighter', 75, 1, 1, 40, {}, { [MS]: 1 }),
};
