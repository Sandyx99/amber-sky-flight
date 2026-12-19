// shots.js — deterministic screenshot scenes. Opening the game with
// ?shot=1..4 places the aeroplane, camera, hour and mission progress in a
// fixed cinematic moment and freezes the simulation, so the four gallery
// screenshots in screenshots/ are honest renders of this exact code — the
// same renderer, HUD and world a player sees, caught at a chosen instant.
import { canyonCentreX, riverCentreX } from './terrain.js';
import { DEG } from './util.js';
export const SHOT_SCENES = {
  1: {
    name: '1-canyon-golden.jpg',
    missionId: 'canyon-run',
    aircraftId: 'kestrel',
    hour: 0.745,
    weather: 'clear',
    camera: 'chase',
    time: 42.5,
    place(flight) {
      flight.x = canyonCentreX(1620) + 6;
      flight.y = 205;
      flight.z = 1620;
      flight.heading = 19 * DEG;
      flight.pitch = 0.015;
      flight.bank = 0.32;
      flight.speed = 67;
      flight.throttle = 0.82;
      flight.gear = 0;
      flight.gearTarget = 0;
      flight.fuel = flight.plane.fuelCapacity * 0.78;
      flight.time = 74;
      flight.progress.objectiveIndex = 0;
      flight.progress.ringIndex = 3;
      flight.progress.ringsHit = 3;
      flight.progress.score = 1410;
      flight.propAngle = 2.1;
      flight.onGround = false;
    },
  },
  2: {
    name: '2-cockpit-dusk.jpg',
    missionId: 'precision-landing',
    aircraftId: 'sparrow',
    hour: 0.798,
    weather: 'breezy',
    camera: 'cockpit',
    time: 18.25,
    place(flight) {
      flight.x = 14;
      flight.y = 138;
      flight.z = 1280;
      flight.heading = -1.5 * DEG;
      flight.pitch = -0.055;
      flight.bank = -0.06;
      flight.speed = 41;
      flight.verticalSpeed = -2.3;
      flight.throttle = 0.34;
      flight.gear = 1;
      flight.gearTarget = 1;
      flight.fuel = flight.plane.fuelCapacity * 0.64;
      flight.time = 52;
      flight.progress.objectiveIndex = 0;
      flight.propAngle = 4.4;
      flight.onGround = false;
    },
  },
  3: {
    name: '3-city-night.jpg',
    missionId: 'night-approach',
    aircraftId: 'kestrel',
    hour: 0.94,
    weather: 'clear',
    camera: 'chase',
    time: 96.75,
    place(flight) {
      flight.x = 1240;
      flight.y = 330;
      flight.z = -980;
      flight.heading = 48 * DEG;
      flight.pitch = 0.01;
      flight.bank = -0.3;
      flight.speed = 71;
      flight.throttle = 0.66;
      flight.gear = 0;
      flight.gearTarget = 0;
      flight.fuel = flight.plane.fuelCapacity * 0.57;
      flight.time = 121;
      flight.progress.objectiveIndex = 0;
      flight.progress.score = 0;
      flight.propAngle = 1.2;
      flight.onGround = false;
    },
  },
  4: {
    name: '4-slalom-midday.jpg',
    missionId: 'ring-slalom',
    aircraftId: 'kestrel',
    hour: 0.46,
    weather: 'breezy',
    camera: 'chase',
    time: 30.5,
    place(flight) {
      flight.x = riverCentreX(1150) - 6;
      flight.y = 215;
      flight.z = 1150;
      flight.heading = -13 * DEG;
      flight.pitch = -0.02;
      flight.bank = -0.38;
      flight.speed = 74;
      flight.throttle = 0.88;
      flight.gear = 0;
      flight.gearTarget = 0;
      flight.fuel = flight.plane.fuelCapacity * 0.71;
      flight.time = 63;
      flight.progress.objectiveIndex = 0;
      flight.progress.ringIndex = 3;
      flight.progress.ringsHit = 3;
      flight.progress.score = 1380;
      flight.propAngle = 5.3;
      flight.onGround = false;
    },
  },
};
export function shotScene(number) {
  return SHOT_SCENES[number] || null;
}
export function seedShotParticles(flight) {
  const particles = [];
  const forwardX = Math.sin(flight.heading);
  const forwardZ = -Math.cos(flight.heading);
  for (let i = 0; i < 26; i++) {
    const back = 6 + i * 3.4;
    const spread = (i % 5 - 2) * 0.55;
    particles.push({
      x: flight.x - forwardX * back + spread,
      y: flight.y - 0.6 - i * 0.14 + (i % 3) * 0.3,
      z: flight.z - forwardZ * back + spread * 0.6,
      vx: 0, vy: 0.6, vz: 0,
      life: 1.4 - i * 0.045,
      maxLife: 1.4,
      size: 0.32 + i * 0.045,
      alpha: 0.09,
      colour: [238, 240, 244],
    });
  }
  return particles;
}
