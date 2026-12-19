// main.js — Amber Sky's conductor. It owns the canvas, the save file, the
// screen state machine (title, mission board, hangar, briefing, flight,
// pause, debrief), the cameras, particles, lightning and the wiring between
// flight-model events and sound, banners and score popups. The world, the
// aeroplanes, the missions and the instruments live in their own modules;
import { makeCamera, drawWorld, drawChaseAircraft, drawCockpitFrame } from './render.js';
import { drawChaseHud, drawCockpitHud, drawBanner, drawPopups } from './hud.js';
import {
  ButtonLayer, drawTitle, drawMissionBoard, drawHangar, drawBriefing,
  drawPause, drawHelp, drawDebrief,
} from './ui.js';
import { createFlightState, updateFlight, drainEvents, dropCargo } from './flight.js';
import { MISSIONS, FREE_FLIGHT, missionById, missionRings, starsForScore } from './missions.js';
import { aircraftById } from './aircraft.js';
import { terrainHeight } from './terrain.js';
import { lightRig, WEATHERS } from './weather.js';
import { clamp, damp, lerp, wrapAngle, headingToVector, TAU } from './util.js';
import { SoundEngine } from './audio.js';
import { Input } from './input.js';
import { shotScene, seedShotParticles } from './shots.js';
const SAVE_KEY = 'amber-sky-save-v1';
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusLine = document.getElementById('status');
const input = new Input(canvas);
const sound = new SoundEngine();
const layer = new ButtonLayer();
// ---------------------------------------------------------------------------
function loadSave() {
  const fallback = {
    unlocked: 1, stars: {}, best: {},
    aircraft: 'sparrow', camera: 'chase', muted: false,
  };
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return fallback;
    return Object.assign(fallback, JSON.parse(raw));
  } catch (err) {
    return fallback;
  }
}
function storeSave() {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(G.save));
  } catch (err) {
  }
}
// ---------------------------------------------------------------------------
const G = {
  screen: 'title', // title | missions | hangar | briefing | flight | debrief
  hangarPurpose: 'browse',
  save: loadSave(),
  mission: MISSIONS[0],
  aircraftId: 'sparrow',
  hour: 0.745,
  weather: 'clear',
  flight: null,
  backdrop: null,
  cameraMode: 'chase',
  camPos: { x: 0, y: 60, z: 520 },
  time: 0,
  particles: [],
  popups: [],
  banner: null,
  paused: false,
  showHelp: false,
  helpReturn: 'title',
  flash: 0,
  bolt: null,
  nextBoltAt: 4,
  quality: 'high',
  fpsEma: 60,
  qualityTimer: 0,
  endTimer: -1,
  savedResult: false,
  frozen: false,
  rollInput: 0,
  shake: 0,
};
G.aircraftId = G.save.aircraft || 'sparrow';
G.cameraMode = G.save.camera || 'chase';
sound.setMuted(Boolean(G.save.muted));
function makeBackdrop() {
  const flight = createFlightState(FREE_FLIGHT, aircraftById('kestrel'));
  flight.onGround = false;
  flight.gear = 0;
  flight.gearTarget = 0;
  flight.throttle = 0.72;
  flight.speed = 66;
  return flight;
}
G.backdrop = makeBackdrop();
function updateBackdrop(dt) {
  const flight = G.backdrop;
  const angle = G.time * 0.045 + 2.2;
  const radius = 1650;
  flight.x = 250 + Math.cos(angle) * radius;
  flight.z = -350 + Math.sin(angle) * radius;
  flight.y = 430 + Math.sin(G.time * 0.11) * 70;
  flight.heading = wrapAngle(Math.atan2(-Math.sin(angle), -Math.cos(angle)) + Math.PI);
  flight.heading = wrapAngle(-angle + Math.PI);
  flight.bank = 0.42;
  flight.pitch = 0.02;
  flight.propAngle += dt * 38;
  flight.time += dt;
}
// ---------------------------------------------------------------------------
function resize() {
  const dpr = clamp(window.devicePixelRatio || 1, 1, 1.75);
  canvas.width = Math.round(window.innerWidth * dpr);
  canvas.height = Math.round(window.innerHeight * dpr);
}
window.addEventListener('resize', resize);
resize();
// ---------------------------------------------------------------------------
function selectMission(mission) {
  G.mission = mission;
  G.hour = mission.hour;
  G.weather = mission.weather;
  G.aircraftId = mission.recommended;
}
function startFlight() {
  const plane = aircraftById(G.aircraftId);
  const mission = Object.assign({}, G.mission, {
    hour: G.hour,
    weather: G.weather,
  });
  G.flight = createFlightState(mission, plane);
  G.flight.weather = WEATHERS[G.weather] || WEATHERS.clear;
  G.particles = [];
  G.popups = [];
  G.banner = null;
  G.paused = false;
  G.showHelp = false;
  G.endTimer = -1;
  G.savedResult = false;
  G.flash = 0;
  G.bolt = null;
  G.screen = 'flight';
  const forward = headingToVector(G.flight.heading);
  G.camPos = {
    x: G.flight.x - forward.x * 34,
    y: G.flight.y + 9,
    z: G.flight.z - forward.z * 34,
  };
  sound.stopPad();
  announce(mission.name + '. ' + (mission.objectives[0]
    ? mission.objectives[0].label : 'Free flight.'));
}
function announce(message) {
  if (statusLine) statusLine.textContent = message;
}
function recordResult() {
  const flight = G.flight;
  if (!flight || G.savedResult) return;
  G.savedResult = true;
  const mission = flight.mission;
  if (!mission.free && flight.progress.finished) {
    const previousBest = G.save.best[mission.id] || 0;
    if (flight.progress.score > previousBest) {
      G.save.best[mission.id] = flight.progress.score;
    }
    const stars = starsForScore(mission, flight.progress.score);
    if (stars > (G.save.stars[mission.id] || 0)) {
      G.save.stars[mission.id] = stars;
    }
    G.save.unlocked = Math.max(G.save.unlocked,
      Math.min(MISSIONS.length, mission.number + 1));
    storeSave();
  }
}
function endFreeFlight() {
  if (!G.flight) return;
  G.flight.progress.finished = true;
  G.screen = 'debrief';
  sound.silenceFlight();
}
// ---------------------------------------------------------------------------
function handleEvents(events) {
  for (const event of events) {
    switch (event.type) {
      case 'ring':
        sound.ringChime(event.combo);
        spawnBurst(G.flight.x, G.flight.y, G.flight.z, [255, 200, 90], 22, 9);
        break;
      case 'score':
        G.popups.push({
          text: '+' + event.points + '  ' + event.label,
          y: canvas.height * 0.36,
          life: 1.9,
          colour: '#ffe2a8',
        });
        break;
      case 'objective':
        sound.objectiveDone();
        G.banner = {
          title: 'Objective complete',
          subtitle: event.label,
          age: 0, life: 3.4,
        };
        announce('Objective complete. ' + event.label);
        break;
      case 'takeoff':
        G.banner = { title: 'Airborne', subtitle: 'Climb away and follow the arrow', age: 0, life: 2.6 };
        break;
      case 'touchdown':
        sound.touchdown(event.hardness);
        spawnTouchdownSmoke(event.hardness);
        if (event.record && event.record.notes.length) {
          G.popups.push({
            text: 'Landing ' + event.record.score + ' pts — ' + event.record.notes.join(', '),
            y: canvas.height * 0.4,
            life: 2.6,
            colour: '#c8f5d8',
          });
        }
        break;
      case 'damage':
        if (event.amount > 4) {
          G.popups.push({
            text: event.reason,
            y: canvas.height * 0.44,
            life: 2.2,
            colour: '#ffb0a0',
          });
          G.shake = Math.min(1, G.shake + event.amount / 60);
        }
        break;
      case 'crash':
        sound.crash();
        G.shake = 1;
        spawnBurst(G.flight.x, G.flight.y, G.flight.z, [255, 140, 70], 46, 16);
        spawnBurst(G.flight.x, G.flight.y, G.flight.z, [70, 66, 70], 34, 10);
        break;
      case 'splash':
        sound.splash();
        spawnBurst(G.flight.x, G.flight.y, G.flight.z, [190, 225, 245], 40, 12);
        break;
      case 'cargoDropped':
        sound.cargoRelease();
        break;
      case 'cargoLanded':
        sound.cargoLanded(event.good);
        if (event.good) {
          spawnBurst(event.x, terrainHeight(event.x, event.z) + 4, event.z,
            [120, 255, 160], 26, 8);
        }
        break;
      case 'patientLoaded':
        G.banner = {
          title: 'Patient aboard',
          subtitle: 'Fly gently — home to runway 36',
          age: 0, life: 3.2,
        };
        break;
      case 'fuelEmpty':
        G.banner = {
          title: 'Engine out',
          subtitle: 'Glide for the runway — best glide is a shallow descent',
          age: 0, life: 3.4,
        };
        break;
      case 'finished': {
        recordResult();
        const stars = starsForScore(G.flight.mission, event.score);
        sound.fanfare(stars);
        G.endTimer = 2.0;
        announce('Mission complete. Score ' + event.score);
        break;
      }
      case 'failed':
        recordResult();
        G.endTimer = 2.4;
        announce('Mission failed. ' + event.reason);
        break;
      default:
        break;
    }
  }
}
function spawnBurst(x, y, z, colour, count, speed) {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * TAU;
    const elevation = (Math.random() - 0.3) * 1.6;
    const velocity = speed * (0.35 + Math.random() * 0.85);
    G.particles.push({
      x, y, z,
      vx: Math.cos(angle) * Math.cos(elevation) * velocity,
      vy: Math.sin(elevation) * velocity + 2,
      vz: Math.sin(angle) * Math.cos(elevation) * velocity,
      life: 0.9 + Math.random() * 0.9,
      maxLife: 1.8,
      size: 0.5 + Math.random() * 0.9,
      alpha: 0.5,
      colour,
    });
  }
}
function spawnTouchdownSmoke(hardness) {
  const flight = G.flight;
  const count = Math.round(10 + hardness * 26);
  for (let i = 0; i < count; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    G.particles.push({
      x: flight.x + side * 3 + (Math.random() - 0.5) * 3,
      y: flight.y - 1.6,
      z: flight.z + (Math.random() - 0.5) * 4,
      vx: (Math.random() - 0.5) * 4,
      vy: 1 + Math.random() * 2.4,
      vz: (Math.random() - 0.5) * 4,
      life: 1.1 + Math.random(),
      maxLife: 2.1,
      size: 0.6 + Math.random() * 1.0,
      alpha: 0.4,
      colour: [232, 230, 226],
    });
  }
}
function updateParticles(dt) {
  const flight = G.flight;
  if (flight && G.screen === 'flight' && !flight.onGround && flight.engineOn) {
    const forward = headingToVector(flight.heading);
    if (Math.random() < dt * 42) {
      G.particles.push({
        x: flight.x - forward.x * flight.plane.length * 0.55,
        y: flight.y - 0.7,
        z: flight.z - forward.z * flight.plane.length * 0.55,
        vx: -forward.x * 3, vy: 0.4, vz: -forward.z * 3,
        life: 1.15, maxLife: 1.15,
        size: 0.32 + flight.throttle * 0.4,
        alpha: 0.13 + flight.throttle * 0.1,
        colour: flight.plane.kind === 'jet' ? [255, 190, 130] : [238, 240, 244],
      });
    }
    if (Math.abs(flight.bank) > 0.62 && flight.speed > flight.plane.cruiseSpeed * 0.8) {
      const right = { x: Math.cos(flight.heading), z: Math.sin(flight.heading) };
      for (const side of [-1, 1]) {
        G.particles.push({
          x: flight.x + right.x * side * flight.plane.wingspan * 0.5,
          y: flight.y + Math.sin(flight.bank) * side * 2.4,
          z: flight.z + right.z * side * flight.plane.wingspan * 0.5,
          vx: 0, vy: -0.4, vz: 0,
          life: 0.75, maxLife: 0.75,
          size: 0.45,
          alpha: 0.34,
          colour: [245, 248, 252],
        });
      }
    }
  }
  for (const particle of G.particles) {
    particle.life -= dt;
    particle.x += particle.vx * dt;
    particle.y += particle.vy * dt;
    particle.z += particle.vz * dt;
    particle.vy += dt * 0.55; // smoke and vapour drift up as they expand
    particle.size += dt * 0.85;
  }
  G.particles = G.particles.filter((particle) => particle.life > 0);
  if (G.particles.length > 420) {
    G.particles.splice(0, G.particles.length - 420);
  }
}
// ---------------------------------------------------------------------------
function updateLightning(dt) {
  G.flash = Math.max(0, G.flash - dt * 5.5);
  if (G.bolt) {
    G.bolt.life -= dt;
    if (G.bolt.life <= 0) G.bolt = null;
  }
  const stormy = G.screen === 'flight' && G.weather === 'storm' && !G.paused;
  if (!stormy) return;
  G.nextBoltAt -= dt;
  if (G.nextBoltAt <= 0) {
    G.nextBoltAt = 2.6 + Math.random() * 5.5;
    const flight = G.flight;
    const angle = Math.random() * TAU;
    const distance = 700 + Math.random() * 2600;
    G.bolt = {
      x: flight.x + Math.cos(angle) * distance,
      z: flight.z + Math.sin(angle) * distance,
      life: 0.34,
      seed: Math.floor(Math.random() * 100000),
    };
    G.flash = clamp(1.15 - distance / 3200, 0.25, 1);
    sound.thunder(distance);
  }
}
// ---------------------------------------------------------------------------
function chaseCamera(dt, flight) {
  const forward = headingToVector(flight.heading);
  const distance = clamp(flight.plane.length * 3.5, 35, 50);
  const height = flight.onGround ? 7.5 : 10.5 + Math.sin(flight.pitch) * -6;
  const desired = {
    x: flight.x - forward.x * distance,
    y: Math.max(flight.y + height, terrainHeight(flight.x, flight.z) + 4.5),
    z: flight.z - forward.z * distance,
  };
  const rate = G.frozen ? 100 : 3.4;
  G.camPos.x = damp(G.camPos.x, desired.x, rate, dt);
  G.camPos.y = damp(G.camPos.y, desired.y, rate, dt);
  G.camPos.z = damp(G.camPos.z, desired.z, rate, dt);
  const camGround = terrainHeight(G.camPos.x, G.camPos.z) + 2.6;
  if (G.camPos.y < camGround) G.camPos.y = camGround;
  const look = {
    x: flight.x + forward.x * 44,
    y: flight.y + Math.sin(flight.pitch) * 34 + 2.2,
    z: flight.z + forward.z * 44,
  };
  return lookAtCamera(G.camPos, look, flight.bank * 0.52);
}
function cockpitCamera(flight) {
  const forward = headingToVector(flight.heading);
  const shake = G.shake * 0.012
    + (flight.stalled ? 0.008 : 0)
    + flight.weather.turbulence * 0.004;
  const jitter = Math.sin(G.time * 47) * shake;
  const pos = {
    x: flight.x + forward.x * 1.2,
    y: flight.y + 2.55,
    z: flight.z + forward.z * 1.2,
  };
  return makeCamera(pos.x, pos.y, pos.z,
    flight.heading + jitter, flight.pitch + 0.015 + jitter * 0.7,
    flight.bank * 0.94, 68, canvas.width, canvas.height);
}
function lookAtCamera(pos, look, roll) {
  const dx = look.x - pos.x;
  const dy = look.y - pos.y;
  const dz = look.z - pos.z;
  const length = Math.max(0.001, Math.hypot(dx, dy, dz));
  const yaw = Math.atan2(dx, -dz);
  const pitch = Math.asin(clamp(dy / length, -1, 1));
  return makeCamera(pos.x, pos.y, pos.z, yaw, pitch, roll, 66,
    canvas.width, canvas.height);
}
// ---------------------------------------------------------------------------
function ringStatesFor(flight) {
  const rings = missionRings(flight.mission);
  const states = rings.map(() => 'waiting');
  let cursor = 0;
  flight.mission.objectives.forEach((objective, objectiveIndex) => {
    if (objective.kind !== 'rings') return;
    objective.rings.forEach((ring, ringIndex) => {
      if (objectiveIndex < flight.progress.objectiveIndex) {
        states[cursor] = 'done';
      } else if (objectiveIndex === flight.progress.objectiveIndex) {
        if (ringIndex < flight.progress.ringIndex) states[cursor] = 'done';
        else if (ringIndex === flight.progress.ringIndex) states[cursor] = 'next';
      }
      cursor += 1;
    });
  });
  return { rings, states };
}
// ---------------------------------------------------------------------------
function handleAction(id) {
  if (!id) return;
  sound.unlock();
  if (id.startsWith('mission:')) {
    const mission = missionById(id.slice('mission:'.length));
    if (!mission.free && mission.number > G.save.unlocked) return;
    sound.click();
    selectMission(mission);
    G.hangarPurpose = 'mission';
    G.screen = 'hangar';
    return;
  }
  if (id.startsWith('aircraft:')) {
    G.aircraftId = id.slice('aircraft:'.length);
    G.save.aircraft = G.aircraftId;
    storeSave();
    sound.click();
    return;
  }
  if (id.startsWith('hour:')) {
    const key = id.slice('hour:'.length);
    const hours = { dawn: 0.283, morning: 0.38, midday: 0.5, golden: 0.745, dusk: 0.798, night: 0.94 };
    G.hour = hours[key] ?? G.hour;
    sound.click();
    return;
  }
  if (id.startsWith('weather:')) {
    G.weather = id.slice('weather:'.length);
    sound.click();
    return;
  }
  switch (id) {
    case 'missions':
      sound.click();
      G.screen = 'missions';
      break;
    case 'free':
      sound.click();
      selectMission(FREE_FLIGHT);
      G.hangarPurpose = 'mission';
      G.screen = 'hangar';
      break;
    case 'hangar':
      sound.click();
      G.hangarPurpose = 'browse';
      G.screen = 'hangar';
      break;
    case 'help':
      sound.click();
      G.helpReturn = G.screen;
      G.showHelp = true;
      break;
    case 'close-help':
      sound.click();
      G.showHelp = false;
      break;
    case 'back':
      sound.click();
      if (G.screen === 'hangar' && G.hangarPurpose === 'mission') G.screen = 'missions';
      else if (G.screen === 'briefing') {
        G.hangarPurpose = 'mission';
        G.screen = 'hangar';
      } else G.screen = 'title';
      break;
    case 'briefing':
      sound.click();
      G.screen = 'briefing';
      break;
    case 'change-aircraft':
      sound.click();
      G.hangarPurpose = 'mission';
      G.screen = 'hangar';
      break;
    case 'fly':
      sound.click();
      startFlight();
      break;
    case 'resume':
      sound.click();
      G.paused = false;
      break;
    case 'restart':
      sound.click();
      startFlight();
      break;
    case 'camera':
      toggleCamera();
      break;
    case 'mute':
      toggleMute();
      break;
    case 'quit':
      sound.click();
      G.paused = false;
      if (G.flight && G.flight.mission.free && !G.flight.progress.finished) {
        endFreeFlight();
      } else {
        sound.silenceFlight();
        G.screen = 'title';
      }
      break;
    case 'retry':
      sound.click();
      startFlight();
      break;
    case 'next': {
      sound.click();
      const next = MISSIONS.find((m) => m.number === G.mission.number + 1);
      if (next) {
        selectMission(next);
        G.hangarPurpose = 'mission';
        G.screen = 'hangar';
      } else {
        G.screen = 'missions';
      }
      break;
    }
    case 'title':
      sound.click();
      sound.silenceFlight();
      G.screen = 'title';
      break;
    default:
      break;
  }
}
function toggleCamera() {
  G.cameraMode = G.cameraMode === 'chase' ? 'cockpit' : 'chase';
  G.save.camera = G.cameraMode;
  storeSave();
  sound.click();
  announce('Camera: ' + G.cameraMode);
}
function toggleMute() {
  G.save.muted = !G.save.muted;
  sound.unlock();
  sound.setMuted(G.save.muted);
  storeSave();
}
function handleKeys() {
  if (input.wasPressed('KeyM')) toggleMute();
  if (G.showHelp) {
    if (input.wasPressed('Escape', 'KeyH', 'Enter')) G.showHelp = false;
    return;
  }
  switch (G.screen) {
    case 'title':
      if (input.wasPressed('Enter', 'Space')) handleAction('missions');
      if (input.wasPressed('KeyH')) handleAction('help');
      break;
    case 'missions':
      if (input.wasPressed('Escape')) G.screen = 'title';
      break;
    case 'hangar':
      if (input.wasPressed('Escape')) handleAction('back');
      if (input.wasPressed('Enter') && G.hangarPurpose === 'mission') {
        handleAction('briefing');
      }
      break;
    case 'briefing':
      if (input.wasPressed('Escape')) handleAction('back');
      if (input.wasPressed('Enter', 'Space')) handleAction('fly');
      break;
    case 'flight':
      if (input.wasPressed('KeyC')) toggleCamera();
      if (input.wasPressed('KeyP', 'Escape')) {
        G.paused = !G.paused;
        if (G.paused) sound.silenceFlight();
      }
      if (input.wasPressed('KeyH') && !G.paused) {
        G.helpReturn = 'flight';
        G.showHelp = true;
        G.paused = true;
      }
      if (!G.paused && G.flight) {
        if (input.wasPressed('KeyG')) {
          G.flight.gearTarget = G.flight.gearTarget > 0.5 ? 0 : 1;
          sound.tone(G.flight.gearTarget ? 520 : 380, 0.16,
            { type: 'triangle', volume: 0.1 });
          announce(G.flight.gearTarget ? 'Gear down' : 'Gear up');
        }
        if (input.wasPressed('Space')) {
          if (dropCargo(G.flight)) {
            handleEvents(drainEvents(G.flight));
          }
        }
      }
      break;
    case 'debrief':
      if (input.wasPressed('Enter')) {
        const hasNext = !G.mission.free && G.mission.number < MISSIONS.length
          && G.flight && !G.flight.progress.failed;
        handleAction(hasNext ? 'next' : 'missions');
      }
      if (input.wasPressed('Escape')) handleAction('title');
      break;
    default:
      break;
  }
}
// ---------------------------------------------------------------------------
function updateFlightScreen(dt) {
  const flight = G.flight;
  if (!flight || G.paused || G.showHelp) return;
  const axes = input.axes(canvas.width, canvas.height);
  G.rollInput = axes.roll;
  const controls = {
    pitch: axes.pitch,
    roll: axes.roll,
    throttleRate: input.throttleRate(),
    brake: input.isHeld('KeyB'),
    action: input.isHeld('Space'),
  };
  const steps = Math.max(1, Math.min(4, Math.round(dt / (1 / 120))));
  const stepDt = dt / steps;
  for (let i = 0; i < steps; i++) {
    updateFlight(flight, controls, stepDt);
  }
  handleEvents(drainEvents(flight));
  updateParticles(dt);
  sound.updateFlight({
    kind: flight.plane.kind,
    throttle: flight.throttle,
    speed: flight.speed,
    engineOn: flight.engineOn && !flight.progress.failed,
    turbulence: flight.weather.turbulence,
    rain: flight.weather.rain,
  });
  if (flight.warning) sound.warningBeep(flight.warningKind);
  G.shake = Math.max(0, G.shake - dt * 1.8);
  if (G.endTimer > 0) {
    G.endTimer -= dt;
    if (G.endTimer <= 0) {
      G.screen = 'debrief';
      sound.silenceFlight();
    }
  }
}
function updateOverlays(dt) {
  for (const popup of G.popups) {
    popup.life -= dt;
    popup.y -= dt * 26;
  }
  G.popups = G.popups.filter((popup) => popup.life > 0);
  if (G.banner) {
    G.banner.age += dt;
    G.banner.life -= dt;
    if (G.banner.life <= 0) G.banner = null;
  }
}
function updateQuality(dt) {
  if (dt > 0) G.fpsEma = lerp(G.fpsEma, 1 / dt, 0.04);
  G.qualityTimer += dt;
  if (G.qualityTimer > 2.5) {
    G.qualityTimer = 0;
    if (G.fpsEma < 36 && G.quality === 'high') G.quality = 'low';
    else if (G.fpsEma > 56 && G.quality === 'low') G.quality = 'high';
  }
}
// ---------------------------------------------------------------------------
function currentRig() {
  if (G.screen === 'flight' || G.screen === 'debrief') {
    return lightRig(G.hour, G.weather, G.flash);
  }
  return lightRig(0.745, 'clear', 0);
}
function drawBackdrop(dt) {
  updateBackdrop(dt);
  const flight = G.backdrop;
  const fwd = headingToVector(flight.heading);
  G.camPos = { x: flight.x - fwd.x * 38 + Math.cos(flight.heading) * 17, y: flight.y + 11, z: flight.z - fwd.z * 38 + Math.sin(flight.heading) * 17 };
  const rig = currentRig();
  const cam = chaseCamera(dt, flight);
  const view = {
    cam, rig, time: G.time, flight,
    rings: [], ringStates: [], particles: [],
    quality: G.quality, cargoTargetActive: false, bolt: null,
    rollInput: 0.4,
  };
  drawWorld(ctx, view);
  drawChaseAircraft(ctx, view);
  return rig;
}
function drawFlightWorld(dt) {
  const flight = G.flight;
  const rig = currentRig();
  const cam = G.cameraMode === 'cockpit'
    ? cockpitCamera(flight) : chaseCamera(dt, flight);
  const { rings, states } = ringStatesFor(flight);
  const objective = flight.mission.objectives[flight.progress.objectiveIndex];
  const view = {
    cam, rig, time: G.time, flight,
    rings, ringStates: states, particles: G.particles,
    quality: G.quality,
    cargoTargetActive: Boolean(objective && objective.kind === 'cargo'),
    bolt: G.bolt,
    rollInput: G.rollInput,
  };
  drawWorld(ctx, view);
  if (G.cameraMode === 'cockpit') {
    drawCockpitFrame(ctx, view);
    drawCockpitHud(ctx, view);
  } else {
    drawChaseAircraft(ctx, view);
    drawChaseHud(ctx, view);
  }
  drawBanner(ctx, G.banner, canvas.width, canvas.height);
  drawPopups(ctx, G.popups, canvas.width);
  return rig;
}
function frame(now) {
  requestAnimationFrame(frame);
  const dt = G.frozen ? 0 : clamp((now - frame.last) / 1000 || 0.016, 0.001, 0.05);
  frame.last = now;
  if (!G.frozen) G.time += dt;
  updateQuality(dt);
  updateLightning(dt);
  updateOverlays(dt);
  if (input.anyGesture) sound.unlock();
  handleKeys();
  if (input.mouse.clicked && !G.frozen) {
    const id = layer.hit(input.mouse);
    if (id) handleAction(id);
  }
  layer.clear();
  const w = canvas.width;
  const h = canvas.height;
  const menuView = {
    width: w, height: h, mouse: input.mouse, layer,
    save: G.save, time: G.time,
  };
  if (G.screen === 'flight' || G.screen === 'debrief') {
    if (G.screen === 'flight') updateFlightScreen(dt);
    drawFlightWorld(G.frozen ? 1 : dt);
    if (G.paused && G.screen === 'flight' && !G.showHelp) {
      drawPause(ctx, Object.assign(menuView, {
        missionName: G.flight.mission.name,
        camera: G.cameraMode,
        muted: G.save.muted,
      }));
    }
    if (G.screen === 'debrief') {
      drawDebrief(ctx, Object.assign(menuView, { flight: G.flight }));
    }
    sound.stopPad();
  } else {
    const rig = drawBackdrop(dt);
    if (sound.started && !G.showHelp) {
      sound.startPad();
      sound.updatePad(dt);
    }
    sound.silenceFlight();
    if (G.screen === 'title') {
      drawTitle(ctx, menuView);
    } else if (G.screen === 'missions') {
      drawMissionBoard(ctx, menuView);
    } else if (G.screen === 'hangar') {
      drawHangar(ctx, Object.assign(menuView, {
        selectedAircraft: G.aircraftId,
        recommended: G.mission.recommended,
        purpose: G.hangarPurpose,
        rig,
      }));
    } else if (G.screen === 'briefing') {
      drawBriefing(ctx, Object.assign(menuView, {
        mission: G.mission,
        plane: aircraftById(G.aircraftId),
        hour: G.hour,
        weather: G.weather,
        rig,
      }));
    }
  }
  if (G.showHelp) {
    drawHelp(ctx, menuView);
  }
  input.endFrame();
}
frame.last = performance.now();
// ---------------------------------------------------------------------------
function applyShotMode() {
  const params = new URLSearchParams(window.location.search);
  const shotNumber = Number(params.get('shot'));
  const scene = shotScene(shotNumber);
  if (!scene) return false;
  selectMission(missionById(scene.missionId));
  G.aircraftId = scene.aircraftId;
  G.hour = scene.hour;
  G.weather = scene.weather;
  G.cameraMode = scene.camera;
  startFlight();
  scene.place(G.flight);
  G.time = scene.time;
  G.particles = seedShotParticles(G.flight);
  G.frozen = true;
  const forward = headingToVector(G.flight.heading);
  const distance = clamp(G.flight.plane.length * 3.5, 35, 50);
  G.camPos = {
    x: G.flight.x - forward.x * distance,
    y: G.flight.y + 10.5,
    z: G.flight.z - forward.z * distance,
  };
  announce('Screenshot scene ' + shotNumber + ': ' + scene.name);
  return true;
}
applyShotMode();
window.__amberBooted = true;
if (window.__amberBootTimer) clearTimeout(window.__amberBootTimer);
requestAnimationFrame(frame);
