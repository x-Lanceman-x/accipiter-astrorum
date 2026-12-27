// Fleet lists for the Fortress Kdikit scenario (rulebook printed p. 9).
// Counts only: this file knows nothing about the engine's state format.

const FIGHTER = {
  type: 'fighter', hull: 8, adf: 5, mr: 5,
  weapons: { assaultRocket: 3 },
  defenses: { reflectiveHull: true },
};

const fighters = (side, base, ids, label) =>
  ids.map((id, i) => ({
    id, side, base, name: `${label} ${String.fromCharCode(65 + i)}`, ...structuredClone(FIGHTER),
  }));

export const UPF = [
  { id: 'admiral-clinton', side: 'UPF', name: 'UPFS Admiral Clinton', type: 'battleship', hull: 120, adf: 2, mr: 2,
    weapons: { laserBattery: 4, rocketBattery: 10, torpedo: 8 },
    defenses: { reflectiveHull: true, maskingScreen: 4, icm: 9 } },
  { id: 'fortress-kdikit', side: 'UPF', name: 'UPFB Fortress Kdikit', type: 'spaceStation', hull: 100, adf: 0, mr: 0,
    weapons: { laserBattery: 3, rocketBattery: 12 },
    defenses: { reflectiveHull: true, maskingScreen: 2, icm: 8 } },
  ...fighters('UPF', 'fortress-kdikit', ['upf-fighter-a', 'upf-fighter-b'], 'UPF Fighter'),
  { id: 'allison-may', side: 'UPF', name: 'UPFS Allison May', type: 'destroyer', hull: 50, adf: 3, mr: 2,
    weapons: { laserCannon: 1, laserBattery: 1, rocketBattery: 4 },
    defenses: { reflectiveHull: true, maskingScreen: 1, icm: 2 } },
  { id: 'driadia', side: 'UPF', name: 'UPFS Driadia', type: 'frigate', hull: 40, adf: 3, mr: 3,
    weapons: { laserCannon: 1, laserBattery: 1, torpedo: 2 },
    defenses: { reflectiveHull: true, icm: 2 } },
  { id: 'dauntless', side: 'UPF', name: 'UPFS Dauntless', type: 'assaultScout', hull: 15, adf: 5, mr: 4,
    weapons: { assaultRocket: 4, laserBattery: 1 },
    defenses: { reflectiveHull: true } },
  { id: 'razor', side: 'UPF', name: 'UPFS Razor', type: 'assaultScout', hull: 15, adf: 5, mr: 4,
    weapons: { assaultRocket: 4, laserBattery: 1 },
    defenses: { reflectiveHull: true } },
];

export const SATHAR = [
  { id: 'infamous', side: 'Sathar', name: 'SAV Infamous', type: 'assaultCarrier', hull: 75, adf: 2, mr: 1,
    weapons: { laserBattery: 2, rocketBattery: 6 },
    defenses: { reflectiveHull: true, icm: 4 } },
  ...fighters('Sathar', 'infamous',
    ['a', 'b', 'c', 'd', 'e'].map((x) => `sathar-fighter-${x}`), 'Sathar Fighter'),
  { id: 'star-scourge', side: 'Sathar', name: 'SAV Star Scourge', type: 'heavyCruiser', hull: 80, adf: 1, mr: 1,
    weapons: { laserCannon: 1, laserBattery: 2, torpedo: 4, rocketBattery: 4 },
    defenses: { reflectiveHull: true, icm: 6 } },
  { id: 'vicious', side: 'Sathar', name: 'SAV Vicious', type: 'destroyer', hull: 50, adf: 3, mr: 2,
    weapons: { laserCannon: 1, laserBattery: 1, torpedo: 2 },
    defenses: { reflectiveHull: true, maskingScreen: 2 } },
  { id: 'pestilence', side: 'Sathar', name: 'SAV Pestilence', type: 'destroyer', hull: 50, adf: 3, mr: 2,
    weapons: { laserCannon: 1, rocketBattery: 4, torpedo: 2 },
    defenses: { reflectiveHull: true, maskingScreen: 2 } },
  { id: 'doomfist', side: 'Sathar', name: 'SAV Doomfist', type: 'destroyer', hull: 50, adf: 3, mr: 2,
    weapons: { laserCannon: 1, laserBattery: 1, torpedo: 2 },
    defenses: { reflectiveHull: true, maskingScreen: 2 } },
  { id: 'stinger', side: 'Sathar', name: 'SAV Stinger', type: 'frigate', hull: 40, adf: 3, mr: 3,
    weapons: { laserCannon: 1, rocketBattery: 4, torpedo: 1 },
    defenses: { reflectiveHull: true, maskingScreen: 1, icm: 2 } },
];
