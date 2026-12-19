// missions.js — the eight sorties of Amber Sky, plus free flight. A mission
// is data: where you start, what hour and weather it is, a list of objectives
// the flight model checks off one by one, and the par values the debrief
// scores against. Keeping missions as data means the briefing screen, the
// HUD objective line, the minimap markers and the scorer all read the same
import { WORLD, riverCentreX, canyonCentreX } from './terrain.js';
import { DEG } from './util.js';
function ring(x, y, z, headingDeg, radius) {
  return { x, y, z, heading: headingDeg * DEG, radius: radius || 34 };
}
function riverRings() {
  const rings = [];
  const zs = [2150, 1650, 1180, 720, 280, -180, -640, -1080, -1520, -1980];
  for (let i = 0; i < zs.length; i++) {
    const z = zs[i];
    rings.push(ring(
      riverCentreX(z) + (i % 2 === 0 ? 60 : -70),
      150 + (i % 3) * 55,
      z,
      i % 2 === 0 ? 352 : 8,
      36,
    ));
  }
  return rings;
}
function canyonGates() {
  const gates = [];
  const zs = [2380, 1980, 1580, 1180, 780, 380, -20, -420];
  for (let i = 0; i < zs.length; i++) {
    const z = zs[i];
    gates.push(ring(
      canyonCentreX(z) + (i % 2 === 0 ? -34 : 34),
      150 + (i % 2) * 26,
      z,
      0,
      30,
    ));
  }
  return gates;
}
export const MISSIONS = [
  {
    id: 'first-flight',
    number: 1,
    name: 'First Flight',
    subtitle: 'Take off, taste the sky, come home',
    briefing: [
      'Golden hour over Amber Field, and the Sparrow is fuelled and waiting.',
      'Roll down runway 36, climb to 300 metres, thread the three training',
      'rings over the fields, then bring her back and land on the same strip.',
      'Throttle with Shift, pitch with W and S, bank with A and D.',
    ],
    hour: 0.745, weather: 'clear',
    recommended: 'sparrow',
    start: { mode: 'runway', x: 0, z: 400, heading: 0, speed: 0, throttle: 0 },
    parTime: 300, parScore: 2400,
    objectives: [
      { kind: 'takeoff', label: 'Take off from runway 36' },
      { kind: 'altitude', metres: 300, label: 'Climb to 300 m' },
      {
        kind: 'rings', label: 'Fly through the 3 training rings',
        rings: [
          ring(-420, 320, -950, 350, 40),
          ring(-880, 360, -1650, 322, 40),
          ring(-1450, 330, -1050, 255, 40),
        ],
      },
      { kind: 'landHome', label: 'Land on runway 36 and stop' },
    ],
  },
  {
    id: 'ring-slalom',
    number: 2,
    name: 'Ring Slalom',
    subtitle: 'Ten rings down the river, against the clock',
    briefing: [
      'The river is strung with ten rings from the south bend to the north',
      'falls. You start airborne at the first gate — every second counts,',
      'and a missed ring costs more than a slow one. Finish by landing home.',
    ],
    hour: 0.42, weather: 'breezy',
    recommended: 'kestrel',
    start: { mode: 'air', x: riverCentreX(2550), y: 240, z: 2550, heading: 0, speed: 58, throttle: 0.72 },
    parTime: 210, parScore: 4200,
    objectives: [
      { kind: 'rings', label: 'Thread all 10 river rings', rings: riverRings() },
      { kind: 'landHome', label: 'Land on runway 36 and stop' },
    ],
  },
  {
    id: 'canyon-run',
    number: 3,
    name: 'Canyon Run',
    subtitle: 'Low and fast through Ember Canyon',
    briefing: [
      'Eight gates hang inside Ember Canyon, a hundred metres over the',
      'gravel. Stay in the gorge: climbing out over the rim forfeits the',
      'low-level bonus. The walls do not forgive a wide turn.',
    ],
    hour: 0.71, weather: 'clear',
    recommended: 'kestrel',
    start: { mode: 'air', x: canyonCentreX(2850), y: 230, z: 2850, heading: 0, speed: 64, throttle: 0.78 },
    parTime: 190, parScore: 4600,
    altitudeCap: 330,
    objectives: [
      { kind: 'rings', label: 'Thread the 8 canyon gates', rings: canyonGates() },
      { kind: 'landHome', label: 'Climb out and land on runway 36' },
    ],
  },
  {
    id: 'precision-landing',
    number: 4,
    name: 'Precision Landing',
    subtitle: 'One approach, judged to the metre',
    briefing: [
      'Dusk, a light crosswind, and you are already on final for runway 36.',
      'Touch down inside the marked zone, on the centreline, gently. The',
      'debrief measures all three — a greaser earns its own bonus.',
    ],
    hour: 0.795, weather: 'breezy',
    recommended: 'sparrow',
    start: { mode: 'air', x: 60, y: 235, z: 2350, heading: 0, speed: 42, throttle: 0.34 },
    parTime: 110, parScore: 2600,
    precision: true,
    objectives: [
      { kind: 'landHome', label: 'Land in the touchdown zone and stop' },
    ],
  },
  {
    id: 'cargo-drop',
    number: 5,
    name: 'Cargo Drop',
    subtitle: 'Supplies for the lake shore camp',
    briefing: [
      'A crate of supplies is strapped in the back. Fly it to the marked',
      'circle on the Mirror Lake shore and drop it with Space — judge the',
      'fall, the crate keeps your speed. Then land back at Amber Field.',
    ],
    hour: 0.38, weather: 'clear',
    recommended: 'albatross',
    start: { mode: 'runway', x: 0, z: 400, heading: 0, speed: 0, throttle: 0 },
    parTime: 330, parScore: 3800,
    cargo: true,
    objectives: [
      { kind: 'takeoff', label: 'Take off with the cargo aboard' },
      {
        kind: 'cargo', label: 'Drop the crate in the shore circle (Space)',
        x: WORLD.cargoTarget.x, z: WORLD.cargoTarget.z, radius: WORLD.cargoTarget.radius,
      },
      { kind: 'landHome', label: 'Return and land on runway 36' },
    ],
  },
  {
    id: 'night-approach',
    number: 6,
    name: 'Night Approach',
    subtitle: 'City lights, runway lights, nothing else',
    briefing: [
      'Full dark. Lumen City is lit like a circuit board and the runway',
      'edge lights are your only honest reference. Fly the approach, watch',
      'the PAPI lights beside the threshold — two red, two white is home.',
    ],
    hour: 0.94, weather: 'clear',
    recommended: 'sparrow',
    start: { mode: 'air', x: 1500, y: 520, z: 900, heading: 258 * DEG, speed: 52, throttle: 0.55 },
    parTime: 240, parScore: 3400,
    objectives: [
      { kind: 'waypoint', label: 'Reach the approach fix south of the field', x: 0, z: 2100, radius: 420, maxY: 420 },
      { kind: 'landHome', label: 'Land on the lit runway and stop' },
    ],
  },
  {
    id: 'storm-crossing',
    number: 7,
    name: 'Storm Crossing',
    subtitle: 'Through the weather to the north beacon',
    briefing: [
      'A storm cell sits over the valley: rain, gusts and lightning. Cross',
      'it to the north beacon, turn for home and land in the wet. Watch',
      'your fuel and your airframe — the storm charges for both.',
    ],
    hour: 0.64, weather: 'storm',
    recommended: 'albatross',
    start: { mode: 'runway', x: 0, z: 400, heading: 0, speed: 0, throttle: 0 },
    parTime: 420, parScore: 5200,
    objectives: [
      { kind: 'takeoff', label: 'Take off into the storm' },
      { kind: 'waypoint', label: 'Reach the north beacon', x: WORLD.beacon.x, z: WORLD.beacon.z, radius: 380 },
      { kind: 'landHome', label: 'Fight home and land on runway 36' },
    ],
  },
  {
    id: 'mountain-rescue',
    number: 8,
    name: 'Mountain Rescue',
    subtitle: 'A patient waits on the high clearing',
    briefing: [
      'A hiker with a broken leg waits at the rescue clearing, 320 metres',
      'up in the north-west hills. Land on the dirt strip, stop to load',
      'the patient, then fly them home before the light goes.',
    ],
    hour: 0.755, weather: 'breezy',
    recommended: 'albatross',
    start: { mode: 'runway', x: 0, z: 400, heading: 0, speed: 0, throttle: 0 },
    parTime: 480, parScore: 5600,
    objectives: [
      { kind: 'takeoff', label: 'Take off from runway 36' },
      { kind: 'pickup', label: 'Land on the dirt strip and stop to load the patient' },
      { kind: 'landHome', label: 'Fly the patient home to runway 36' },
    ],
  },
];
export const FREE_FLIGHT = {
  id: 'free-flight',
  number: 0,
  name: 'Free Flight',
  subtitle: 'The whole valley, your rules',
  briefing: [
    'No objectives, no clock. Pick an aeroplane, an hour and the weather,',
    'then explore the valley — the canyon, the city, the lake, the peaks.',
    'Land anywhere you dare; the debrief still keeps score of the landing.',
  ],
  hour: 0.745, weather: 'clear',
  recommended: 'kestrel',
  start: { mode: 'runway', x: 0, z: 400, heading: 0, speed: 0, throttle: 0 },
  parTime: 0, parScore: 0,
  objectives: [],
  free: true,
};
export function missionById(id) {
  if (id === FREE_FLIGHT.id) return FREE_FLIGHT;
  return MISSIONS.find((m) => m.id === id) || MISSIONS[0];
}
export function missionRings(mission) {
  const rings = [];
  for (const objective of mission.objectives) {
    if (objective.kind === 'rings') rings.push(...objective.rings);
  }
  return rings;
}
export function objectiveTarget(mission, progress) {
  const objective = mission.objectives[progress.objectiveIndex];
  if (!objective) return null;
  switch (objective.kind) {
    case 'rings': {
      const ring = objective.rings[progress.ringIndex];
      return ring ? { x: ring.x, y: ring.y, z: ring.z, ring } : null;
    }
    case 'waypoint':
    case 'cargo':
      return { x: objective.x, y: 60, z: objective.z };
    case 'pickup':
      return { x: WORLD.rescue.x, y: WORLD.rescue.elevation, z: WORLD.rescue.z };
    case 'landHome':
      return { x: WORLD.runway.x, y: WORLD.runway.elevation, z: WORLD.runway.thresholdZ - 160 };
    case 'altitude':
    case 'takeoff':
      return { x: 0, y: 320, z: -1400 };
    default:
      return null;
  }
}
export function starsForScore(mission, score) {
  if (!mission.parScore) return 0;
  if (score >= mission.parScore * 1.18) return 3;
  if (score >= mission.parScore * 0.82) return 2;
  if (score >= mission.parScore * 0.45) return 1;
  return 0;
}
