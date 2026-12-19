// flight.js — the flight model and the mission referee. The model is an
// honest arcade simulation: throttle makes thrust, thrust fights drag,
// pitch trades speed for height, bank turns the nose, and below stall speed
// the wing stops holding you up. Fuel burns, airframes bend, gear matters,
// and the ground is exactly where terrain.js says it is.
import {
  clamp, lerp, damp, angleDelta, wrapAngle, dist2d, headingToVector, DEG,
} from './util.js';
import {
  WORLD, terrainHeight, onRunway, onDirtStrip, isWater, waterLevelAt,
  cityBuildings,
} from './terrain.js';
import { WEATHERS } from './weather.js';
export function createFlightState(mission, plane) {
  const start = mission.start;
  const groundY = terrainHeight(start.x, start.z);
  const airborne = start.mode === 'air';
  return {
    mission,
    plane,
    x: start.x,
    y: airborne ? start.y : groundY + 2.2,
    z: start.z,
    heading: start.heading || 0,
    pitch: airborne ? -0.02 : 0,
    bank: 0,
    speed: start.speed || 0,
    verticalSpeed: 0,
    throttle: start.throttle || 0,
    gear: airborne ? 0 : 1, // 0 up, 1 down; animates between
    gearTarget: airborne ? 0 : 1,
    fuel: plane.fuelCapacity,
    damage: 0, // 0 pristine .. 100 wrecked
    onGround: !airborne,
    engineOn: true,
    stalled: false,
    propAngle: 0,
    time: 0,
    distanceFlown: 0,
    maxAltitude: airborne ? start.y : groundY,
    cargo: mission.cargo ? 'aboard' : 'none', // aboard | falling | landed | lost
    cargoBody: null,
    patientAboard: false,
    pickupTimer: 0,
    touchdown: null, // grading record of the most recent landing
    landings: 0,
    bestLanding: null,
    lowLevelBonus: 0,
    events: [],
    progress: {
      objectiveIndex: 0,
      ringIndex: 0,
      ringsHit: 0,
      ringsTotal: mission.objectives.reduce(
        (sum, o) => sum + (o.kind === 'rings' ? o.rings.length : 0), 0),
      score: 0,
      finished: false,
      failed: false,
      failReason: '',
    },
    weather: WEATHERS[mission.weather] || WEATHERS.clear,
    gustPhase: Math.random() * 100,
    warning: '',
    warningKind: '',
  };
}
function emit(state, type, data) {
  state.events.push(Object.assign({ type }, data || {}));
}
export function drainEvents(state) {
  const events = state.events;
  state.events = [];
  return events;
}
export function updateFlight(state, controls, dt) {
  if (state.progress.finished || state.progress.failed) {
    state.speed = damp(state.speed, 0, 1.2, dt);
    moveForward(state, dt);
    settleOnGround(state, dt);
    return;
  }
  state.time += dt;
  const plane = state.plane;
  const weather = state.weather;
  // --- throttle, fuel, engine ----------------------------------------------
  state.throttle = clamp(state.throttle + controls.throttleRate * dt, 0, 1);
  if (state.fuel > 0 && state.engineOn) {
    const burn = plane.fuelBurn * (0.22 + Math.pow(state.throttle, 1.6) * 1.15) * dt;
    state.fuel = Math.max(0, state.fuel - burn);
    if (state.fuel <= 0) {
      state.engineOn = false;
      emit(state, 'fuelEmpty');
    }
  }
  const thrust = state.engineOn ? state.throttle : 0;
  state.propAngle += dt * (4 + thrust * 46 + state.speed * 0.12);
  if (!(state.onGround && state.speed > 4)) {
    state.gear = clamp(state.gear + Math.sign(state.gearTarget - state.gear) * dt * 0.55, 0, 1);
  }
  // --- wind and turbulence ---------------------------------------------------
  state.gustPhase += dt;
  const gust = Math.sin(state.gustPhase * 0.9) * 0.6
    + Math.sin(state.gustPhase * 2.37 + 1.3) * 0.4;
  const windSpeed = weather.windSpeed + gust * weather.gust;
  const windVec = headingToVector(weather.windFrom + Math.PI);
  const turbulence = weather.turbulence
    * clamp(state.speed / Math.max(20, plane.cruiseSpeed), 0.3, 1.3);
  const turbPitch = Math.sin(state.gustPhase * 3.1) * 0.05 * turbulence;
  const turbRoll = Math.sin(state.gustPhase * 2.3 + 2.0) * 0.09 * turbulence;
  if (state.onGround) {
    updateGroundRoll(state, controls, thrust, dt);
  } else {
    updateAirborne(state, controls, thrust, turbulence, turbPitch, turbRoll, dt);
  }
  if (!state.onGround) {
    state.x += windVec.x * windSpeed * dt * 0.55;
    state.z += windVec.z * windSpeed * dt * 0.55;
  }
  state.distanceFlown += state.speed * dt;
  state.maxAltitude = Math.max(state.maxAltitude, state.y);
  updateCargo(state, dt);
  updateWarnings(state);
  referee(state, dt);
  checkWorldBounds(state);
}
function moveForward(state, dt) {
  const forward = headingToVector(state.heading);
  const horizontal = Math.cos(state.pitch) * state.speed;
  state.x += forward.x * horizontal * dt;
  state.z += forward.z * horizontal * dt;
  state.y += Math.sin(state.pitch) * state.speed * dt;
}
function settleOnGround(state, dt) {
  const groundY = terrainHeight(state.x, state.z) + 2.2;
  if (state.y > groundY) {
    state.y = Math.max(groundY, state.y - 6 * dt);
  } else {
    state.y = groundY;
  }
  state.bank = damp(state.bank, 0, 3, dt);
  state.pitch = damp(state.pitch, 0, 3, dt);
}
function updateGroundRoll(state, controls, thrust, dt) {
  const plane = state.plane;
  const groundY = terrainHeight(state.x, state.z);
  state.y = groundY + 2.2;
  state.bank = damp(state.bank, 0, 6, dt);
  state.verticalSpeed = 0;
  state.stalled = false;
  const paved = onRunway(state.x, state.z);
  const strip = onDirtStrip(state.x, state.z);
  const rollingDrag = paved ? 0.012 : strip ? 0.03 : 0.075;
  const brakeForce = controls.brake ? 9.5 : 0;
  const accel = thrust * plane.accel
    - rollingDrag * state.speed * 2.2
    - plane.drag * state.speed * state.speed * 0.004
    - brakeForce * Math.sign(state.speed);
  state.speed = Math.max(0, state.speed + accel * dt);
  if (controls.brake && state.speed < 0.4) state.speed = 0;
  const steerAuthority = clamp(state.speed / 16, 0, 1) * (1 - clamp(state.speed / 90, 0, 0.55));
  state.heading = wrapAngle(state.heading + controls.roll * 0.5 * steerAuthority * dt
    * clamp(state.speed / 12, 0, 1));
  const rotateAt = plane.rotateSpeed * (state.cargo === 'aboard' || state.patientAboard ? 1.08 : 1);
  state.pitch = damp(state.pitch, controls.pitch > 0.25 && state.speed > rotateAt * 0.82
    ? 0.16 : 0, 4, dt);
  if (controls.pitch > 0.25 && state.speed >= rotateAt) {
    state.onGround = false;
    state.pitch = 0.14;
    state.verticalSpeed = 2.2;
    emit(state, 'takeoff', { speed: state.speed });
  }
  moveForward(state, dt);
  if (state.speed > 6 && hitsBuilding(state)) {
    damage(state, 26, 'You rolled into a building.');
  }
  if (isWater(state.x, state.z) && state.y < waterLevelAt(state.x, state.z) + 2.4) {
    fail(state, 'You taxied into the water.');
  }
}
function updateAirborne(state, controls, thrust, turbulence, turbPitch, turbRoll, dt) {
  const plane = state.plane;
  const maxBank = 1.15;
  const targetBank = controls.roll * maxBank + turbRoll;
  state.bank = damp(state.bank, targetBank, 2.6, dt);
  const pitchAuthority = clamp(state.speed / plane.stallSpeed, 0.25, 1.15);
  state.pitch += controls.pitch * plane.pitchRate * pitchAuthority * dt;
  state.pitch = damp(state.pitch, controls.pitch === 0 ? state.pitch * 0.92 : state.pitch, 0.35, dt);
  state.pitch = clamp(state.pitch + turbPitch * dt * 3, -0.72, 0.62);
  const turn = Math.tan(clamp(state.bank, -1.2, 1.2)) * plane.turnRate
    * clamp(46 / Math.max(24, state.speed), 0.55, 1.5);
  state.heading = wrapAngle(state.heading + turn * dt);
  const gearDrag = plane.gearDrag * state.gear;
  const dragAccel = (plane.drag + gearDrag) * state.speed * state.speed * 0.011
    + Math.abs(state.bank) * state.speed * 0.012;
  const gravityAlongPath = -Math.sin(state.pitch) * 9.81 * 0.86;
  const thrustAccel = thrust * plane.accel
    * clamp(1.25 - state.speed / (plane.maxSpeed * 1.35), 0.08, 1.2);
  state.speed += (thrustAccel - dragAccel + gravityAlongPath) * dt;
  state.speed = clamp(state.speed, 0, plane.maxSpeed * 1.22);
  const stallAt = plane.stallSpeed * (1 + Math.abs(state.bank) * 0.35);
  state.stalled = state.speed < stallAt;
  let sink = 0;
  if (state.stalled) {
    const depth = clamp((stallAt - state.speed) / stallAt, 0, 1);
    sink = depth * 13;
    state.pitch = damp(state.pitch, -0.34, 1.6 * depth + 0.4, dt);
    if (depth > 0.35 && Math.random() < dt * 2) emit(state, 'stallBuffet');
  }
  const climb = Math.sin(state.pitch) * state.speed;
  state.verticalSpeed = climb - sink;
  moveForward(state, dt);
  state.y -= sink * dt;
  if (state.speed > plane.maxSpeed * 1.08) {
    damage(state, dt * 2.4, 'Overspeed is tearing at the airframe.');
  }
  void turbulence;
  checkGroundContact(state);
}
function checkGroundContact(state) {
  const groundY = terrainHeight(state.x, state.z);
  const wheelY = groundY + 2.2;
  const water = isWater(state.x, state.z);
  const surfaceY = water ? waterLevelAt(state.x, state.z) + 1.2 : wheelY;
  if (hitsBuilding(state)) {
    damage(state, 55, 'You flew into a building.');
    state.speed *= 0.4;
    state.y = Math.max(state.y, groundY + 26);
    return;
  }
  if (state.y > surfaceY) return;
  const sinkRate = -state.verticalSpeed;
  const paved = onRunway(state.x, state.z);
  const strip = onDirtStrip(state.x, state.z);
  const headingError = Math.abs(angleDelta(state.heading, 0));
  const headingErrorReverse = Math.abs(angleDelta(state.heading, Math.PI));
  const aligned = Math.min(headingError, headingErrorReverse) < 0.32;
  const bankAbs = Math.abs(state.bank);
  if (water) {
    if (sinkRate > 4 || state.speed > 34) {
      fail(state, 'You ditched hard and the aeroplane broke up.');
    } else {
      fail(state, 'You ditched in the water. The valley keeps the aeroplane.');
    }
    emit(state, 'splash');
    return;
  }
  const catastrophic = sinkRate > 11 || bankAbs > 0.85
    || (state.speed > 58 && !paved && !strip)
    || state.pitch < -0.42;
  if (catastrophic) {
    emit(state, 'crash', { sinkRate });
    fail(state, sinkRate > 11
      ? 'You flew into the ground at ' + sinkRate.toFixed(0) + ' m/s of sink.'
      : 'The arrival was more crash than landing.');
    return;
  }
  let hurt = 0;
  if (state.gear < 0.6) hurt += 16;
  if (!paved && !strip) hurt += 9 + state.speed * 0.22;
  if (sinkRate > 3.2) hurt += (sinkRate - 3.2) * 5.5;
  if (bankAbs > 0.3) hurt += (bankAbs - 0.3) * 26;
  if (hurt > 0.5) damage(state, hurt, 'That landing bent something.');
  state.y = wheelY;
  state.onGround = true;
  state.verticalSpeed = 0;
  state.pitch = Math.max(0, state.pitch * 0.3);
  state.bank = damp(state.bank, 0, 8, dtSafe());
  state.landings += 1;
  const record = gradeLanding(state, { sinkRate, paved, strip, aligned });
  state.touchdown = record;
  if (!state.bestLanding || record.score > state.bestLanding.score) {
    state.bestLanding = record;
  }
  emit(state, 'touchdown', { record, hardness: clamp(sinkRate / 9, 0, 1) });
}
function dtSafe() {
  return 1 / 60;
}
export function gradeLanding(state, facts) {
  const rw = WORLD.runway;
  const centreline = Math.abs(state.x - rw.x);
  const touchdownZ = state.z;
  const zoneCentre = rw.thresholdZ - 190;
  const zoneError = Math.abs(touchdownZ - zoneCentre);
  let score = 0;
  const notes = [];
  if (facts.paved) {
    score += 420;
    score += clamp(300 - zoneError * 1.15, 0, 300);
    score += clamp(160 - centreline * 7, 0, 160);
    if (zoneError < 70) notes.push('in the touchdown zone');
    else if (touchdownZ > rw.thresholdZ) notes.push('short of the threshold');
    else if (touchdownZ < rw.thresholdZ - 430) notes.push('long, floating past the zone');
    if (centreline < 4) notes.push('on the centreline');
    else if (centreline > 14) notes.push('near the edge lights');
  } else if (facts.strip) {
    score += 430;
    score += clamp(220 - dist2d(state.x, state.z, WORLD.rescue.x, WORLD.rescue.z), 0, 220);
    notes.push('on the dirt strip');
  } else {
    score += 90;
    notes.push('off-airport, in a field');
  }
  score += clamp(220 - facts.sinkRate * 52, 0, 220);
  if (facts.sinkRate < 1.1) notes.push('a greaser');
  else if (facts.sinkRate > 3.4) notes.push('firm arrival');
  if (!facts.aligned && facts.paved) {
    score -= 180;
    notes.push('crossed up with the runway');
  }
  if (state.gear < 0.6) {
    score -= 240;
    notes.push('gear up!');
  }
  return {
    score: Math.max(0, Math.round(score)),
    sinkRate: facts.sinkRate,
    centreline,
    zoneError,
    paved: facts.paved,
    strip: facts.strip,
    notes,
    x: state.x, z: state.z,
    speed: state.speed,
  };
}
function hitsBuilding(state) {
  const city = WORLD.city;
  if (dist2d(state.x, state.z, city.x, city.z) > city.radius + 80) return false;
  for (const building of cityBuildings()) {
    if (state.y > building.base + building.h + 2) continue;
    if (Math.abs(state.x - building.x) < building.w / 2 + 3
      && Math.abs(state.z - building.z) < building.d / 2 + 3) {
      return true;
    }
  }
  return false;
}
function damage(state, amount, reason) {
  if (state.progress.failed) return;
  state.damage = clamp(state.damage + amount, 0, 100);
  emit(state, 'damage', { amount, reason, total: state.damage });
  if (state.damage >= 100) {
    fail(state, 'The airframe gave up. ' + reason);
  }
}
function fail(state, reason) {
  if (state.progress.failed || state.progress.finished) return;
  state.progress.failed = true;
  state.progress.failReason = reason;
  state.throttle = 0;
  emit(state, 'failed', { reason });
}
function checkWorldBounds(state) {
  const dist = Math.sqrt(state.x * state.x + state.z * state.z);
  if (dist > WORLD.worldRadius) {
    const home = Math.atan2(-state.x, state.z);
    state.heading = wrapAngle(state.heading + angleDelta(state.heading, home) * 0.02);
    if (dist > WORLD.worldRadius + 1600) {
      fail(state, 'You flew out of the valley and out of radio range.');
    }
  }
  if (state.y > 2400) {
    state.y = 2400;
    state.pitch = Math.min(state.pitch, 0);
  }
}
// ---------------------------------------------------------------------------
export function dropCargo(state) {
  if (state.cargo !== 'aboard' || state.onGround) return false;
  state.cargo = 'falling';
  const forward = headingToVector(state.heading);
  state.cargoBody = {
    x: state.x, y: state.y - 3, z: state.z,
    vx: forward.x * state.speed * 0.92,
    vz: forward.z * state.speed * 0.92,
    vy: state.verticalSpeed - 1,
    sway: 0,
  };
  emit(state, 'cargoDropped');
  return true;
}
function updateCargo(state, dt) {
  if (state.cargo !== 'falling' || !state.cargoBody) return;
  const body = state.cargoBody;
  body.sway += dt;
  const windVec = headingToVector(state.weather.windFrom + Math.PI);
  body.vx = damp(body.vx, windVec.x * state.weather.windSpeed * 0.8, 0.5, dt);
  body.vz = damp(body.vz, windVec.z * state.weather.windSpeed * 0.8, 0.5, dt);
  body.vy = damp(body.vy, -6.5, 1.4, dt); // parachute descent
  body.x += (body.vx + Math.sin(body.sway * 1.7) * 1.6) * dt;
  body.z += body.vz * dt;
  body.y += body.vy * dt;
  const groundY = terrainHeight(body.x, body.z);
  if (body.y <= groundY + 1) {
    body.y = groundY + 1;
    state.cargo = 'landed';
    const objective = state.mission.objectives[state.progress.objectiveIndex];
    let good = false;
    let error = 0;
    if (objective && objective.kind === 'cargo') {
      error = dist2d(body.x, body.z, objective.x, objective.z);
      good = error <= objective.radius;
    }
    emit(state, 'cargoLanded', { good, error, x: body.x, z: body.z });
    if (objective && objective.kind === 'cargo') {
      if (good) {
        const accuracy = clamp(1 - error / objective.radius, 0, 1);
        addScore(state, 700 + Math.round(accuracy * 700), 'Cargo on target');
        completeObjective(state);
      } else {
        state.cargo = 'lost';
        fail(state, 'The crate landed ' + Math.round(error)
          + ' m from the circle. The camp goes hungry tonight.');
      }
    }
  }
}
function addScore(state, points, label) {
  state.progress.score += points;
  emit(state, 'score', { points, label });
}
function completeObjective(state) {
  const objective = state.mission.objectives[state.progress.objectiveIndex];
  emit(state, 'objective', { label: objective ? objective.label : '' });
  state.progress.objectiveIndex += 1;
  state.progress.ringIndex = 0;
  if (state.progress.objectiveIndex >= state.mission.objectives.length
    && state.mission.objectives.length > 0) {
    finishMission(state);
  }
}
function finishMission(state) {
  const mission = state.mission;
  const timeBonus = Math.max(0, Math.round((mission.parTime - state.time) * 4));
  const fuelBonus = Math.round((state.fuel / state.plane.fuelCapacity) * 420);
  const damagePenalty = Math.round(state.damage * 9);
  const landingBonus = state.bestLanding ? state.bestLanding.score : 0;
  state.progress.score += timeBonus + fuelBonus + landingBonus
    + Math.round(state.lowLevelBonus) - damagePenalty;
  state.progress.score = Math.max(0, state.progress.score);
  state.progress.finished = true;
  state.breakdown = {
    timeBonus, fuelBonus, damagePenalty, landingBonus,
    lowLevelBonus: Math.round(state.lowLevelBonus),
    rings: state.progress.ringsHit,
    time: state.time,
  };
  emit(state, 'finished', { score: state.progress.score });
}
// ---------------------------------------------------------------------------
function referee(state, dt) {
  const mission = state.mission;
  if (mission.free) {
    return;
  }
  const objective = mission.objectives[state.progress.objectiveIndex];
  if (!objective) return;
  switch (objective.kind) {
    case 'takeoff':
      if (!state.onGround && state.y > terrainHeight(state.x, state.z) + 26) {
        addScore(state, 300, 'Airborne');
        completeObjective(state);
      }
      break;
    case 'altitude':
      if (state.y >= objective.metres + WORLD.runway.elevation) {
        addScore(state, 300, objective.metres + ' m reached');
        completeObjective(state);
      }
      break;
    case 'rings': {
      const ring = objective.rings[state.progress.ringIndex];
      if (ring) {
        const dist = Math.sqrt(
          (state.x - ring.x) ** 2 + (state.y - ring.y) ** 2 + (state.z - ring.z) ** 2);
        if (dist < ring.radius) {
          state.progress.ringsHit += 1;
          state.progress.ringIndex += 1;
          const centred = clamp(1 - dist / ring.radius, 0, 1);
          addScore(state, 260 + Math.round(centred * 190),
            'Ring ' + state.progress.ringsHit + ' of ' + state.progress.ringsTotal);
          emit(state, 'ring', { combo: state.progress.ringsHit, centred });
          if (state.progress.ringIndex >= objective.rings.length) {
            completeObjective(state);
          }
        } else if (mission.altitudeCap && state.y < mission.altitudeCap
          && !state.onGround) {
          state.lowLevelBonus += dt * 7;
        }
      }
      break;
    }
    case 'waypoint': {
      const dist = dist2d(state.x, state.z, objective.x, objective.z);
      const heightOk = !objective.maxY || state.y < objective.maxY;
      if (dist < objective.radius && heightOk) {
        addScore(state, 650, 'Waypoint reached');
        completeObjective(state);
      }
      break;
    }
    case 'cargo':
      break;
    case 'pickup': {
      const onStrip = onDirtStrip(state.x, state.z)
        || dist2d(state.x, state.z, WORLD.rescue.x, WORLD.rescue.z) < 130;
      if (state.onGround && onStrip && state.speed < 1.2) {
        state.pickupTimer += dt;
        if (state.pickupTimer > 2.2 && !state.patientAboard) {
          state.patientAboard = true;
          addScore(state, 800, 'Patient aboard');
          emit(state, 'patientLoaded');
          completeObjective(state);
        }
      } else {
        state.pickupTimer = Math.max(0, state.pickupTimer - dt);
      }
      break;
    }
    case 'landHome': {
      const stoppedHome = state.onGround && state.speed < 1.2
        && onRunway(state.x, state.z);
      const stoppedNear = state.onGround && state.speed < 1.2
        && dist2d(state.x, state.z, 0, 0) < 620 && state.landings > 0;
      if (stoppedHome || stoppedNear) {
        addScore(state, stoppedHome ? 500 : 220, 'Home and stopped');
        completeObjective(state);
      }
      break;
    }
    case 'landStrip':
      if (state.onGround && state.speed < 1.2 && onDirtStrip(state.x, state.z)) {
        addScore(state, 500, 'Down on the strip');
        completeObjective(state);
      }
      break;
    default:
      break;
  }
}
function updateWarnings(state) {
  let warning = '';
  let kind = '';
  const groundY = terrainHeight(state.x, state.z);
  const heightAboveGround = state.y - groundY;
  if (!state.onGround && state.stalled) {
    warning = 'STALL';
    kind = 'stall';
  } else if (!state.onGround && state.gear < 0.6 && heightAboveGround < 90
    && state.verticalSpeed < -1 && state.speed < state.plane.cruiseSpeed) {
    warning = 'GEAR';
    kind = 'gear';
  } else if (!state.onGround && heightAboveGround < 46 && state.verticalSpeed < -6) {
    warning = 'PULL UP';
    kind = 'terrain';
  } else if (!state.engineOn && !state.onGround) {
    warning = 'ENGINE OUT — GLIDE';
    kind = 'engine';
  } else if (state.fuel < state.plane.fuelCapacity * 0.14 && state.engineOn) {
    warning = 'LOW FUEL';
    kind = 'fuel';
  } else if (state.damage > 62) {
    warning = 'AIRFRAME CRITICAL';
    kind = 'damage';
  } else if (state.speed > state.plane.maxSpeed * 1.05 && !state.onGround) {
    warning = 'OVERSPEED';
    kind = 'speed';
  }
  state.warning = warning;
  state.warningKind = kind;
  void DEG;
  void lerp;
}
export function approachGuidance(state) {
  const rw = WORLD.runway;
  if (state.z < rw.thresholdZ - 80 || state.z > 4200) return null;
  if (Math.abs(state.x - rw.x) > 650) return null;
  if (Math.abs(angleDelta(state.heading, 0)) > 0.9) return null;
  const distanceToThreshold = state.z - rw.thresholdZ;
  const idealY = rw.elevation + Math.tan(3.2 * DEG) * distanceToThreshold;
  return {
    distance: distanceToThreshold,
    lateral: state.x - rw.x,
    vertical: state.y - idealY,
    onGlide: Math.abs(state.y - idealY) < 14,
    onCentre: Math.abs(state.x - rw.x) < 16,
  };
}
