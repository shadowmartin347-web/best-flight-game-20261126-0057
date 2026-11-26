// Ember Coast Flight — world constants, mission data, towers, standings.
// All names, places and numbers are original to this game.
export const WORLD = {
  seaLevel: 0,
  islandRadius: 950,
  volcano: { x: 380, z: -330, height: 190, radius: 260 },
  city: { x: 260, z: 140, radius: 170, padHeight: 14 },
  emberField: { x: 0, z: 330, heading: 0, length: 420, width: 34 },
  coralStrip: { x: -640, z: -420, heading: 90, length: 300, width: 26 },
  lighthouse: { x: -120, z: 780 },
};

export const AIRCRAFT = {
  maxSpeed: 96, // m/s at full throttle, level
  cruiseSpeed: 62,
  stallSpeed: 26,
  climbRate: 14, // m/s at full throttle + full pitch up
  turnRate: 0.85, // rad/s at full bank
  pitchRate: 0.75,
  rollRate: 1.9,
  fuelBurn: 0.55, // % per second at full throttle
  fuelCapacity: 100,
  gearHeight: 2.2, // wheels below origin
};

export const TOWERS = {
  ember: { name: 'Ember Tower', freq: '118.10' },
  coral: { name: 'Coral Tower', freq: '121.40' },
  harbor: { name: 'Harborlight Tower', freq: '119.75' },
};

// Missions: rings are [x, z, altitudeAboveGround]. Landing strip names the
// airfield the mission ends on. timeOfDay is 0..24 hours.
export const MISSIONS = [
  {
    id: 'first-flight',
    num: 1,
    name: 'First Flight',
    tower: 'ember',
    timeOfDay: 17.85,
    briefing: 'Take off from Ember Field, thread three rings over the bay, land back home.',
    start: { x: 0, z: 480, heading: 0 },
    rings: [[-40, 180, 55], [-260, -60, 70], [-140, -330, 60]],
    landing: 'ember',
  },
  {
    id: 'island-hop',
    num: 2,
    name: 'Island Hop',
    tower: 'harbor',
    timeOfDay: 11.5,
    briefing: 'Coast, volcano and city: five rings from the bay to Harborlight, land at Coral Strip.',
    start: { x: 0, z: 480, heading: 0 },
    rings: [[-180, 60, 65], [-420, -180, 80], [120, -260, 130], [300, -40, 90], [-260, -380, 70]],
    landing: 'coral',
  },
  {
    id: 'night-mail',
    num: 3,
    name: 'Night Mail Run',
    tower: 'ember',
    timeOfDay: 21.25,
    briefing: 'Night cargo over the coast. Fly the instruments through four rings and bring her home in the dark.',
    start: { x: 0, z: 480, heading: 0 },
    rings: [[-120, 120, 60], [-380, -120, 75], [60, -300, 95], [-420, -420, 70]],
    landing: 'ember',
  },
  {
    id: 'golden-tour',
    num: 4,
    name: 'Golden Hour Tour',
    tower: 'coral',
    timeOfDay: 18.4,
    briefing: 'Six rings at sunset, down the beach and home to Coral Strip. The tour the island remembers.',
    start: { x: 0, z: 480, heading: 0 },
    rings: [[-160, 240, 55], [-420, 40, 65], [-560, -260, 70], [-300, -520, 80], [40, -420, 110], [-480, -420, 60]],
    landing: 'coral',
  },
];

export const STANDINGS = [
  { score: 0, title: 'ROOKIE' },
  { score: 600, title: 'STUDENT PILOT' },
  { score: 1500, title: 'PILOT' },
  { score: 3000, title: 'SENIOR PILOT' },
  { score: 5000, title: 'ACE' },
  { score: 8000, title: 'SKY LEGEND' },
];

export function standingFor(score) {
  let cur = STANDINGS[0];
  for (const s of STANDINGS) if (score >= s.score) cur = s;
  return cur.title;
}

// Sky palettes keyed by time of day (hours). Returns { sky, fog, sun, hemi }.
export function skyPalette(hour) {
  const day = { sky: 0x7fb2e5, fog: 0xa8c8e8, sun: 0xfff2d8, hemi: 0xbfd9ff };
  const golden = { sky: 0xf2a35e, fog: 0xe8b07e, sun: 0xffb347, hemi: 0xffd9a0 };
  const night = { sky: 0x0b1026, fog: 0x141c33, sun: 0x8fa8d8, hemi: 0x2a3a5f };
  const noon = { sky: 0x6fb0ee, fog: 0x9cc4ea, sun: 0xffffff, hemi: 0xcfe4ff };
  if (hour >= 20.5 || hour < 5.5) return night;
  if (hour >= 17.2 && hour < 19.3) return golden;
  if (hour >= 10 && hour < 16) return noon;
  return day;
}
