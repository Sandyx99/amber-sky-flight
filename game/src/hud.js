// hud.js — everything the pilot reads: analog instruments with lit dials
// (attitude indicator, airspeed, altimeter, heading gyro, vertical speed),
// glass speed/altitude tapes, a heading tape, a live terrain minimap,
// objective and score readouts, fuel/damage/throttle bars, approach
// guidance diamonds and flashing warnings. In cockpit view the same gauges
import {
  clamp, lerp, wrapAngle, angleDelta, formatHeading, formatClock,
  formatFeet, formatKnots, compassPoint, colourString, mixColour, pulse,
  TAU, DEG,
} from './util.js';
import { WORLD, terrainHeight, riverCentreX, PLACES } from './terrain.js';
import { approachGuidance } from './flight.js';
import { objectiveTarget } from './missions.js';
const GLASS = 'rgba(10,16,24,0.55)';
const GLASS_EDGE = 'rgba(150,210,240,0.35)';
const INK = '#eaf4fb';
const DIM_INK = 'rgba(210,230,245,0.72)';
const AMBER = '#ffb84d';
const GREEN = '#5ee08a';
const RED = '#ff5a4d';
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function glassPanel(ctx, x, y, w, h, r) {
  roundRect(ctx, x, y, w, h, r || 10);
  ctx.fillStyle = GLASS;
  ctx.fill();
  ctx.strokeStyle = GLASS_EDGE;
  ctx.lineWidth = 1;
  ctx.stroke();
}
function text(ctx, value, x, y, size, colour, align, weight) {
  ctx.fillStyle = colour || INK;
  ctx.font = (weight || 600) + ' ' + size + 'px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = align || 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(value, x, y);
}
// ---------------------------------------------------------------------------
function dialBezel(ctx, cx, cy, r, label) {
  const bezel = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.35, r * 0.2, cx, cy, r);
  bezel.addColorStop(0, '#3a404c');
  bezel.addColorStop(0.82, '#22262f');
  bezel.addColorStop(1, '#12151b');
  ctx.fillStyle = bezel;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(190,220,245,0.4)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  const face = ctx.createRadialGradient(cx, cy, r * 0.1, cx, cy, r * 0.88);
  face.addColorStop(0, '#1c2733');
  face.addColorStop(1, '#0d141d');
  ctx.fillStyle = face;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.88, 0, TAU);
  ctx.fill();
  if (label) {
    text(ctx, label, cx, cy + r * 0.58, Math.max(8, r * 0.2), DIM_INK, 'center', 700);
  }
}
function needle(ctx, cx, cy, r, angle, colour, width) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  ctx.fillStyle = colour || '#ffd98a';
  ctx.beginPath();
  ctx.moveTo(-r * 0.09, r * 0.16);
  ctx.lineTo(0, -r * 0.78);
  ctx.lineTo(r * 0.09, r * 0.16);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = '#e8eef4';
  ctx.beginPath();
  ctx.arc(cx, cy, Math.max(2.4, r * 0.09), 0, TAU);
  ctx.fill();
  void width;
}
function dialTicks(ctx, cx, cy, r, count, startAngle, sweep, majorEvery) {
  ctx.strokeStyle = 'rgba(230,242,250,0.85)';
  for (let i = 0; i <= count; i++) {
    const angle = startAngle + (i / count) * sweep;
    const major = i % majorEvery === 0;
    const inner = r * (major ? 0.68 : 0.76);
    ctx.lineWidth = major ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(cx + Math.sin(angle) * inner, cy - Math.cos(angle) * inner);
    ctx.lineTo(cx + Math.sin(angle) * r * 0.84, cy - Math.cos(angle) * r * 0.84);
    ctx.stroke();
  }
}
export function drawAttitudeIndicator(ctx, cx, cy, r, flight) {
  dialBezel(ctx, cx, cy, r, 'ATT');
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.86, 0, TAU);
  ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-flight.bank);
  const pitchOffset = clamp(flight.pitch, -0.7, 0.7) * r * 1.15;
  const sky = ctx.createLinearGradient(0, -r, 0, pitchOffset);
  sky.addColorStop(0, '#2e6db4');
  sky.addColorStop(1, '#7db6e4');
  ctx.fillStyle = sky;
  ctx.fillRect(-r * 1.4, -r * 1.4, r * 2.8, r * 1.4 + pitchOffset);
  const ground = ctx.createLinearGradient(0, pitchOffset, 0, r);
  ground.addColorStop(0, '#9a6a3c');
  ground.addColorStop(1, '#5e3f22');
  ctx.fillStyle = ground;
  ctx.fillRect(-r * 1.4, pitchOffset, r * 2.8, r * 1.4);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(-r * 1.4, pitchOffset - 1.2, r * 2.8, 2.4);
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 1.4;
  for (const step of [-20, -10, 10, 20]) {
    const y = pitchOffset - step * DEG * r * 1.15;
    const half = (Math.abs(step) === 20 ? 0.34 : 0.22) * r;
    ctx.beginPath();
    ctx.moveTo(-half, y);
    ctx.lineTo(half, y);
    ctx.stroke();
  }
  ctx.restore();
  ctx.strokeStyle = '#ffd23e';
  ctx.lineWidth = Math.max(2, r * 0.055);
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.52, cy);
  ctx.lineTo(cx - r * 0.16, cy);
  ctx.lineTo(cx - r * 0.16, cy + r * 0.1);
  ctx.moveTo(cx + r * 0.52, cy);
  ctx.lineTo(cx + r * 0.16, cy);
  ctx.lineTo(cx + r * 0.16, cy + r * 0.1);
  ctx.stroke();
  ctx.fillStyle = '#ffd23e';
  ctx.beginPath();
  ctx.arc(cx, cy, Math.max(2, r * 0.05), 0, TAU);
  ctx.fill();
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-flight.bank);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(0, -r * 0.86);
  ctx.lineTo(-r * 0.07, -r * 0.72);
  ctx.lineTo(r * 0.07, -r * 0.72);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  for (const bankMark of [-60, -30, 0, 30, 60]) {
    const a = bankMark * DEG;
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(cx + Math.sin(a) * r * 0.78, cy - Math.cos(a) * r * 0.78);
    ctx.lineTo(cx + Math.sin(a) * r * 0.86, cy - Math.cos(a) * r * 0.86);
    ctx.stroke();
  }
}
export function drawAirspeedDial(ctx, cx, cy, r, flight) {
  dialBezel(ctx, cx, cy, r, 'KNOTS');
  const maxKnots = Math.max(160, Math.ceil(flight.plane.maxSpeed * 1.94384 / 40) * 40);
  const start = -225 * DEG;
  const sweep = 270 * DEG;
  const arc = (fromKt, toKt, colour) => {
    ctx.strokeStyle = colour;
    ctx.lineWidth = r * 0.09;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.76,
      start + (fromKt / maxKnots) * sweep - Math.PI / 2,
      start + (toKt / maxKnots) * sweep - Math.PI / 2);
    ctx.stroke();
  };
  const stallKt = formatKnots(flight.plane.stallSpeed);
  const cruiseKt = formatKnots(flight.plane.cruiseSpeed);
  const maxKt = formatKnots(flight.plane.maxSpeed);
  arc(stallKt, cruiseKt, 'rgba(94,224,138,0.85)');
  arc(cruiseKt, maxKt, 'rgba(255,210,62,0.85)');
  arc(maxKt, maxKt + 14, 'rgba(255,90,77,0.95)');
  dialTicks(ctx, cx, cy, r, 12, start, sweep, 3);
  const knots = formatKnots(flight.speed);
  needle(ctx, cx, cy, r, start + clamp(knots / maxKnots, 0, 1.05) * sweep,
    flight.stalled ? RED : '#ffd98a');
  text(ctx, String(knots), cx, cy + r * 0.36, Math.max(11, r * 0.34), INK, 'center', 800);
}
export function drawAltimeterDial(ctx, cx, cy, r, flight) {
  dialBezel(ctx, cx, cy, r, 'ALT FT');
  const feet = flight.y * 3.28084;
  dialTicks(ctx, cx, cy, r, 10, 0, TAU, 5);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU;
    text(ctx, String(i), cx + Math.sin(a) * r * 0.58, cy - Math.cos(a) * r * 0.58,
      Math.max(8, r * 0.24), DIM_INK, 'center', 700);
  }
  needle(ctx, cx, cy, r, (feet % 1000) / 1000 * TAU, '#ffd98a');
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((feet % 10000) / 10000 * TAU);
  ctx.fillStyle = '#eaf4fb';
  ctx.beginPath();
  ctx.moveTo(-r * 0.07, r * 0.1);
  ctx.lineTo(0, -r * 0.46);
  ctx.lineTo(r * 0.07, r * 0.1);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  text(ctx, formatFeet(flight.y), cx, cy + r * 0.38, Math.max(10, r * 0.3), INK, 'center', 800);
}
export function drawHeadingDial(ctx, cx, cy, r, flight) {
  dialBezel(ctx, cx, cy, r, 'HDG');
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.86, 0, TAU);
  ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-flight.heading);
  for (let deg = 0; deg < 360; deg += 10) {
    const a = deg * DEG;
    const major = deg % 30 === 0;
    ctx.strokeStyle = 'rgba(234,244,251,0.9)';
    ctx.lineWidth = major ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(Math.sin(a) * r * (major ? 0.64 : 0.72), -Math.cos(a) * r * (major ? 0.64 : 0.72));
    ctx.lineTo(Math.sin(a) * r * 0.82, -Math.cos(a) * r * 0.82);
    ctx.stroke();
    if (major) {
      const label = deg === 0 ? 'N' : deg === 90 ? 'E' : deg === 180 ? 'S'
        : deg === 270 ? 'W' : String(deg / 10);
      ctx.save();
      ctx.translate(Math.sin(a) * r * 0.48, -Math.cos(a) * r * 0.48);
      ctx.rotate(a);
      text(ctx, label, 0, 0, Math.max(9, r * 0.26),
        deg === 0 ? AMBER : INK, 'center', 800);
      ctx.restore();
    }
  }
  ctx.restore();
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.moveTo(cx, cy - r * 0.88);
  ctx.lineTo(cx - r * 0.07, cy - r * 0.72);
  ctx.lineTo(cx + r * 0.07, cy - r * 0.72);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#ffd23e';
  ctx.lineWidth = Math.max(2, r * 0.05);
  ctx.beginPath();
  ctx.moveTo(cx, cy - r * 0.3);
  ctx.lineTo(cx, cy + r * 0.34);
  ctx.moveTo(cx - r * 0.3, cy + r * 0.02);
  ctx.lineTo(cx + r * 0.3, cy + r * 0.02);
  ctx.moveTo(cx - r * 0.16, cy + r * 0.3);
  ctx.lineTo(cx + r * 0.16, cy + r * 0.3);
  ctx.stroke();
}
export function drawVerticalSpeedDial(ctx, cx, cy, r, flight) {
  dialBezel(ctx, cx, cy, r, 'V/S');
  const start = -135 * DEG;
  const sweep = 270 * DEG;
  dialTicks(ctx, cx, cy, r, 10, start, sweep, 5);
  text(ctx, 'UP', cx, cy - r * 0.42, Math.max(8, r * 0.2), GREEN, 'center', 700);
  text(ctx, 'DN', cx, cy + r * 0.42, Math.max(8, r * 0.2), RED, 'center', 700);
  const ratio = clamp(flight.verticalSpeed / 16, -1, 1);
  needle(ctx, cx, cy, r, ratio * 135 * DEG,
    flight.verticalSpeed < -6 ? RED : '#ffd98a');
  const fpm = Math.round(flight.verticalSpeed * 196.85 / 50) * 50;
  text(ctx, (fpm > 0 ? '+' : '') + fpm, cx, cy + r * 0.66,
    Math.max(8, r * 0.22), DIM_INK, 'center', 700);
}
// ---------------------------------------------------------------------------
function drawSpeedTape(ctx, x, y, w, h, flight) {
  glassPanel(ctx, x, y, w, h, 8);
  const knots = formatKnots(flight.speed);
  const pxPerKt = h / 90;
  ctx.save();
  roundRect(ctx, x, y, w, h, 8);
  ctx.clip();
  const stallKt = formatKnots(flight.plane.stallSpeed);
  const stallY = y + h / 2 + (knots - stallKt) * pxPerKt;
  ctx.fillStyle = 'rgba(255,70,55,0.4)';
  ctx.fillRect(x, stallY, w, y + h - stallY);
  for (let kt = Math.floor((knots - 50) / 10) * 10; kt < knots + 55; kt += 10) {
    if (kt < 0) continue;
    const ty = y + h / 2 + (knots - kt) * pxPerKt;
    ctx.strokeStyle = 'rgba(234,244,251,0.85)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(x + w - 14, ty);
    ctx.lineTo(x + w - 4, ty);
    ctx.stroke();
    if (kt % 20 === 0) text(ctx, String(kt), x + w - 18, ty, 12, DIM_INK, 'right', 700);
  }
  ctx.restore();
  glassPanel(ctx, x - 4, y + h / 2 - 17, w + 8, 34, 6);
  text(ctx, String(knots), x + w / 2, y + h / 2 - 1, 21,
    flight.stalled ? RED : INK, 'center', 800);
  text(ctx, 'KT', x + w / 2, y + 13, 10, DIM_INK, 'center', 700);
}
function drawAltitudeTape(ctx, x, y, w, h, flight) {
  glassPanel(ctx, x, y, w, h, 8);
  const feet = flight.y * 3.28084;
  const pxPerFt = h / 1400;
  ctx.save();
  roundRect(ctx, x, y, w, h, 8);
  ctx.clip();
  for (let ft = Math.floor((feet - 800) / 200) * 200; ft < feet + 850; ft += 200) {
    if (ft < 0) continue;
    const ty = y + h / 2 + (feet - ft) * pxPerFt;
    ctx.strokeStyle = 'rgba(234,244,251,0.85)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(x + 4, ty);
    ctx.lineTo(x + 14, ty);
    ctx.stroke();
    text(ctx, String(ft), x + 18, ty, 12, DIM_INK, 'left', 700);
  }
  ctx.restore();
  glassPanel(ctx, x - 4, y + h / 2 - 17, w + 8, 34, 6);
  text(ctx, formatFeet(flight.y), x + w / 2, y + h / 2 - 1, 18, INK, 'center', 800);
  text(ctx, 'FT', x + w / 2, y + 13, 10, DIM_INK, 'center', 700);
  const agl = Math.max(0, flight.y - terrainHeight(flight.x, flight.z));
  glassPanel(ctx, x - 4, y + h + 6, w + 8, 26, 6);
  text(ctx, 'AGL ' + Math.round(agl) + 'm', x + w / 2, y + h + 19, 13,
    agl < 45 ? AMBER : DIM_INK, 'center', 700);
}
function drawHeadingTape(ctx, cx, y, w, flight, targetBearing) {
  glassPanel(ctx, cx - w / 2, y, w, 40, 9);
  const pxPerDeg = w / 110;
  const headingDeg = wrapAngle(flight.heading) / DEG;
  ctx.save();
  roundRect(ctx, cx - w / 2, y, w, 40, 9);
  ctx.clip();
  for (let offset = -60; offset <= 60; offset += 5) {
    const deg = Math.round((headingDeg + offset) / 5) * 5;
    const wrapped = ((deg % 360) + 360) % 360;
    const x = cx + angleDelta(headingDeg * DEG, deg * DEG) / DEG * pxPerDeg;
    const major = wrapped % 30 === 0;
    ctx.strokeStyle = 'rgba(234,244,251,0.9)';
    ctx.lineWidth = major ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(x, y + 24);
    ctx.lineTo(x, y + (major ? 34 : 30));
    ctx.stroke();
    if (major) {
      const label = wrapped === 0 ? 'N' : wrapped === 90 ? 'E'
        : wrapped === 180 ? 'S' : wrapped === 270 ? 'W' : String(wrapped / 10);
      text(ctx, label, x, y + 13, 13, wrapped === 0 ? AMBER : INK, 'center', 800);
    }
  }
  if (targetBearing !== null && targetBearing !== undefined) {
    const delta = angleDelta(flight.heading, targetBearing) / DEG;
    if (Math.abs(delta) < 58) {
      const x = cx + delta * pxPerDeg;
      ctx.fillStyle = GREEN;
      ctx.beginPath();
      ctx.moveTo(x, y + 38);
      ctx.lineTo(x - 7, y + 26);
      ctx.lineTo(x + 7, y + 26);
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.restore();
  glassPanel(ctx, cx - 42, y + 42, 84, 30, 7);
  text(ctx, formatHeading(flight.heading) + ' ' + compassPoint(flight.heading),
    cx, y + 57, 16, INK, 'center', 800);
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.moveTo(cx, y + 40);
  ctx.lineTo(cx - 7, y + 28);
  ctx.lineTo(cx + 7, y + 28);
  ctx.closePath();
  ctx.fill();
}
// ---------------------------------------------------------------------------
let minimapCache = { key: '', canvas: null };
function minimapTerrain(cx, cz, span, size) {
  const key = Math.round(cx / 240) + ':' + Math.round(cz / 240) + ':' + span;
  if (minimapCache.key === key && minimapCache.canvas) return minimapCache.canvas;
  const cells = 72;
  const canvas = document.createElement('canvas');
  canvas.width = cells;
  canvas.height = cells;
  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(cells, cells);
  for (let iy = 0; iy < cells; iy++) {
    for (let ix = 0; ix < cells; ix++) {
      const wx = cx + (ix / cells - 0.5) * span;
      const wz = cz + (iy / cells - 0.5) * span;
      const h = terrainHeight(wx, wz);
      let r;
      let g;
      let b;
      if (h < 12) { r = 42; g = 96; b = 128; }
      else if (h < 90) { r = 84; g = 132; b = 66; }
      else if (h < 220) { r = 112; g = 140; b = 72; }
      else if (h < 460) { r = 138; g = 124; b = 82; }
      else if (h < 850) { r = 140; g = 126; b = 112; }
      else { r = 232; g = 236; b = 242; }
      const shade = 0.86 + clamp((terrainHeight(wx + 90, wz) - h) / 160, -0.24, 0.24);
      const offset = (iy * cells + ix) * 4;
      image.data[offset] = clamp(r * shade, 0, 255);
      image.data[offset + 1] = clamp(g * shade, 0, 255);
      image.data[offset + 2] = clamp(b * shade, 0, 255);
      image.data[offset + 3] = 235;
    }
  }
  ctx.putImageData(image, 0, 0);
  void size;
  minimapCache = { key, canvas };
  return canvas;
}
export function drawMinimap(ctx, x, y, size, view) {
  const { flight, rings, ringStates } = view;
  const span = 5600;
  const centreX = flight.x;
  const centreZ = flight.z;
  const toMap = (wx, wz) => ({
    x: x + ((wx - centreX) / span + 0.5) * size,
    y: y + ((wz - centreZ) / span + 0.5) * size,
  });
  glassPanel(ctx, x - 6, y - 6, size + 12, size + 34, 12);
  ctx.save();
  roundRect(ctx, x, y, size, size, 9);
  ctx.clip();
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(minimapTerrain(centreX, centreZ, span, size), x, y, size, size);
  ctx.strokeStyle = 'rgba(90,170,220,0.85)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let z = -2800; z <= 2800; z += 160) {
    const p = toMap(riverCentreX(z), z);
    if (z === -2800) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  }
  ctx.stroke();
  const city = toMap(WORLD.city.x, WORLD.city.z);
  ctx.fillStyle = 'rgba(255,214,150,0.9)';
  ctx.beginPath();
  ctx.arc(city.x, city.y, size * 0.055, 0, TAU);
  ctx.fill();
  text(ctx, 'Lumen City', city.x, city.y - size * 0.075, 10, '#ffe2b0', 'center', 700);
  const lake = toMap(WORLD.lake.x, WORLD.lake.z);
  text(ctx, 'Mirror Lake', lake.x, lake.y, 10, '#cfeaff', 'center', 700);
  const rwTop = toMap(0, WORLD.runway.farEndZ);
  const rwBottom = toMap(0, WORLD.runway.thresholdZ);
  ctx.strokeStyle = '#f2f5f8';
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.moveTo(rwTop.x, rwTop.y);
  ctx.lineTo(rwBottom.x, rwBottom.y);
  ctx.stroke();
  text(ctx, '36', rwBottom.x + 11, rwBottom.y, 10, INK, 'left', 800);
  rings.forEach((ring, index) => {
    const p = toMap(ring.x, ring.z);
    const state = ringStates[index];
    ctx.fillStyle = state === 'next' ? AMBER : state === 'done' ? GREEN : 'rgba(200,225,245,0.8)';
    ctx.beginPath();
    ctx.arc(p.x, p.y, state === 'next' ? 4.6 : 3, 0, TAU);
    ctx.fill();
    if (state === 'next') {
      ctx.strokeStyle = AMBER;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 7 + pulse(view.time, 5) * 3, 0, TAU);
      ctx.stroke();
    }
  });
  const target = objectiveTarget(flight.mission, flight.progress);
  if (target && !rings.length) {
    const p = toMap(target.x, target.z);
    ctx.strokeStyle = GREEN;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 7, 0, TAU);
    ctx.stroke();
    ctx.fillStyle = GREEN;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 2.6, 0, TAU);
    ctx.fill();
  }
  text(ctx, 'N ↑', x + size - 16, y + 13, 12, INK, 'center', 800);
  ctx.restore();
  const player = toMap(flight.x, flight.z);
  ctx.save();
  ctx.translate(clamp(player.x, x + 8, x + size - 8), clamp(player.y, y + 8, y + size - 8));
  ctx.rotate(flight.heading);
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = 'rgba(10,20,30,0.8)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(0, -10);
  ctx.lineTo(6.5, 7);
  ctx.lineTo(0, 3.4);
  ctx.lineTo(-6.5, 7);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  text(ctx, 'AMBER VALLEY', x + size / 2, y + size + 15, 10, DIM_INK, 'center', 700);
}
// ---------------------------------------------------------------------------
function drawBar(ctx, x, y, w, h, ratio, colour, label, valueText) {
  text(ctx, label, x, y + h / 2, 10.5, DIM_INK, 'left', 700);
  const barX = x + 52;
  const barW = w - 52;
  roundRect(ctx, barX, y, barW, h, h / 2);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.fill();
  if (ratio > 0.01) {
    roundRect(ctx, barX, y, Math.max(h, barW * clamp(ratio, 0, 1)), h, h / 2);
    ctx.fillStyle = colour;
    ctx.fill();
  }
  if (valueText) text(ctx, valueText, barX + barW + 6, y + h / 2, 10.5, INK, 'left', 700);
}
export function drawObjectiveCard(ctx, x, y, w, view) {
  const { flight } = view;
  const mission = flight.mission;
  const progress = flight.progress;
  glassPanel(ctx, x, y, w, mission.free ? 64 : 96, 12);
  text(ctx, mission.free ? 'FREE FLIGHT' : 'MISSION ' + mission.number + ' · ' + mission.name.toUpperCase(),
    x + 14, y + 17, 12.5, AMBER, 'left', 800);
  text(ctx, formatClock(flight.time), x + w - 14, y + 17, 14, INK, 'right', 800);
  if (mission.free) {
    text(ctx, 'Explore the valley — land anywhere you dare.', x + 14, y + 42, 13, DIM_INK, 'left', 600);
    return;
  }
  const objective = mission.objectives[progress.objectiveIndex];
  const label = progress.finished ? 'Mission complete'
    : progress.failed ? 'Mission failed'
      : objective ? objective.label : '';
  ctx.font = '600 14.5px "Segoe UI", Arial, sans-serif';
  const words = label.split(' ');
  let line = '';
  let lineY = y + 42;
  for (const word of words) {
    if (ctx.measureText(line + ' ' + word).width > w - 28 && line) {
      text(ctx, line, x + 14, lineY, 14.5, INK, 'left', 600);
      line = word;
      lineY += 19;
    } else {
      line = line ? line + ' ' + word : word;
    }
  }
  if (line) text(ctx, line, x + 14, lineY, 14.5, INK, 'left', 600);
  const pipY = y + 82;
  mission.objectives.forEach((_, index) => {
    ctx.fillStyle = index < progress.objectiveIndex ? GREEN
      : index === progress.objectiveIndex ? AMBER : 'rgba(255,255,255,0.28)';
    ctx.beginPath();
    ctx.arc(x + 18 + index * 17, pipY, 5, 0, TAU);
    ctx.fill();
  });
  if (progress.ringsTotal > 0) {
    text(ctx, 'Rings ' + progress.ringsHit + '/' + progress.ringsTotal,
      x + 24 + mission.objectives.length * 17, pipY, 12, DIM_INK, 'left', 700);
  }
  text(ctx, 'Score ' + progress.score.toLocaleString('en-US'),
    x + w - 14, pipY, 13.5, INK, 'right', 800);
}
export function drawSystemsCard(ctx, x, y, w, view) {
  const { flight } = view;
  glassPanel(ctx, x, y, w, 104, 12);
  const fuelRatio = flight.fuel / flight.plane.fuelCapacity;
  drawBar(ctx, x + 12, y + 12, w - 64, 11, flight.throttle,
    flight.throttle > 0.92 ? AMBER : GREEN, 'THR',
    Math.round(flight.throttle * 100) + '%');
  drawBar(ctx, x + 12, y + 34, w - 64, 11, fuelRatio,
    fuelRatio < 0.15 ? RED : fuelRatio < 0.32 ? AMBER : '#6ec6e8', 'FUEL',
    Math.round(fuelRatio * 100) + '%');
  drawBar(ctx, x + 12, y + 56, w - 64, 11, 1 - flight.damage / 100,
    flight.damage > 60 ? RED : flight.damage > 30 ? AMBER : GREEN, 'HULL',
    Math.round(100 - flight.damage) + '%');
  const gearText = flight.gear > 0.95 ? 'GEAR DOWN'
    : flight.gear < 0.05 ? 'GEAR UP' : 'GEAR MOVING';
  const gearColour = flight.gear > 0.95 ? GREEN : flight.gear < 0.05 ? DIM_INK : AMBER;
  text(ctx, gearText, x + 14, y + 88, 12, gearColour, 'left', 800);
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = flight.gear > 0.95 ? GREEN
      : flight.gear < 0.05 ? 'rgba(255,255,255,0.16)' : AMBER;
    ctx.beginPath();
    ctx.arc(x + 104 + i * 17, y + 88, 5, 0, TAU);
    ctx.fill();
  }
  text(ctx, flight.plane.name, x + w - 14, y + 88, 12, DIM_INK, 'right', 700);
}
export function drawWarning(ctx, cx, y, flight, time) {
  if (!flight.warning) return;
  const flash = pulse(time, 7) > 0.32;
  if (!flash) return;
  ctx.font = '800 25px "Segoe UI", Arial, sans-serif';
  const w = ctx.measureText(flight.warning).width + 44;
  roundRect(ctx, cx - w / 2, y - 21, w, 42, 9);
  ctx.fillStyle = 'rgba(120,16,10,0.78)';
  ctx.fill();
  ctx.strokeStyle = RED;
  ctx.lineWidth = 1.6;
  ctx.stroke();
  text(ctx, flight.warning, cx, y + 1, 25, '#ffe9e4', 'center', 800);
}
export function drawGuidance(ctx, view) {
  const { cam, flight } = view;
  const cx = cam.cx;
  const cy = cam.cy;
  const fpmX = cx + Math.sin(flight.bank) * 26;
  const fpmY = cy - clamp(flight.pitch, -0.5, 0.5) * 90;
  ctx.strokeStyle = 'rgba(140,255,190,0.92)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(fpmX, fpmY, 11, 0, TAU);
  ctx.moveTo(fpmX - 22, fpmY);
  ctx.lineTo(fpmX - 11, fpmY);
  ctx.moveTo(fpmX + 11, fpmY);
  ctx.lineTo(fpmX + 22, fpmY);
  ctx.moveTo(fpmX, fpmY - 11);
  ctx.lineTo(fpmX, fpmY - 19);
  ctx.stroke();
  const target = objectiveTarget(flight.mission, flight.progress);
  if (target && !flight.progress.finished && !flight.progress.failed) {
    const bearing = Math.atan2(target.x - flight.x, -(target.z - flight.z));
    const delta = angleDelta(flight.heading, bearing);
    const dist = Math.hypot(target.x - flight.x, target.z - flight.z);
    const arrowAngle = delta;
    const ax = cx + Math.sin(arrowAngle) * 92;
    const ay = cy - Math.cos(arrowAngle) * 92;
    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(arrowAngle);
    ctx.fillStyle = Math.abs(delta) < 0.14 ? GREEN : AMBER;
    ctx.beginPath();
    ctx.moveTo(0, -13);
    ctx.lineTo(8, 7);
    ctx.lineTo(0, 2.5);
    ctx.lineTo(-8, 7);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    const distText = dist >= 1000
      ? (dist / 1000).toFixed(1) + ' km' : Math.round(dist) + ' m';
    text(ctx, distText, ax, ay + 24, 12.5, INK, 'center', 800);
  }
  const guidance = approachGuidance(flight);
  if (guidance && !flight.onGround) {
    const boxX = cx + 150;
    const boxY = cy + 96;
    glassPanel(ctx, boxX - 58, boxY - 34, 116, 68, 9);
    text(ctx, 'ILS 36', boxX, boxY - 22, 10.5, DIM_INK, 'center', 800);
    const lat = clamp(guidance.lateral / 160, -1, 1);
    const vert = clamp(guidance.vertical / 90, -1, 1);
    ctx.strokeStyle = 'rgba(234,244,251,0.5)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(boxX - 44, boxY + 6);
    ctx.lineTo(boxX + 44, boxY + 6);
    ctx.moveTo(boxX, boxY - 12);
    ctx.lineTo(boxX, boxY + 24);
    ctx.stroke();
    ctx.fillStyle = guidance.onCentre ? GREEN : AMBER;
    ctx.beginPath();
    ctx.moveTo(boxX + lat * 40, boxY + 6 - 6);
    ctx.lineTo(boxX + lat * 40 + 6, boxY + 6);
    ctx.lineTo(boxX + lat * 40, boxY + 6 + 6);
    ctx.lineTo(boxX + lat * 40 - 6, boxY + 6);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = guidance.onGlide ? GREEN : AMBER;
    ctx.beginPath();
    ctx.moveTo(boxX, boxY + 6 - vert * 16 - 6);
    ctx.lineTo(boxX + 6, boxY + 6 - vert * 16);
    ctx.lineTo(boxX, boxY + 6 - vert * 16 + 6);
    ctx.lineTo(boxX - 6, boxY + 6 - vert * 16);
    ctx.closePath();
    ctx.fill();
  }
}
export function drawPopups(ctx, popups, width) {
  for (const popup of popups) {
    const alpha = clamp(popup.life / 1.6, 0, 1);
    ctx.globalAlpha = alpha;
    text(ctx, popup.text, width / 2, popup.y, 21,
      popup.colour || '#ffe2a8', 'center', 800);
    ctx.globalAlpha = 1;
  }
}
export function drawBanner(ctx, banner, width, height) {
  if (!banner) return;
  const alpha = clamp(banner.life / 0.7, 0, 1) * clamp((3.4 - banner.age) / 0.7, 0, 1);
  if (alpha <= 0) return;
  ctx.globalAlpha = alpha;
  ctx.font = '800 30px "Segoe UI", Arial, sans-serif';
  const w = Math.min(width - 60, ctx.measureText(banner.title).width + 70);
  const x = width / 2 - w / 2;
  const y = height * 0.2;
  roundRect(ctx, x, y, w, banner.subtitle ? 84 : 58, 14);
  ctx.fillStyle = 'rgba(12,20,16,0.72)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(94,224,138,0.75)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  text(ctx, banner.title, width / 2, y + 29, 29, '#eafff0', 'center', 800);
  if (banner.subtitle) {
    text(ctx, banner.subtitle, width / 2, y + 60, 15.5, DIM_INK, 'center', 600);
  }
  ctx.globalAlpha = 1;
}
// ---------------------------------------------------------------------------
export function drawChaseHud(ctx, view) {
  const { cam, flight } = view;
  const w = cam.width;
  const h = cam.height;
  const target = objectiveTarget(flight.mission, flight.progress);
  const bearing = target
    ? Math.atan2(target.x - flight.x, -(target.z - flight.z)) : null;
  drawHeadingTape(ctx, w / 2, 14, Math.min(520, w * 0.46), flight, bearing);
  drawObjectiveCard(ctx, 16, 16, Math.min(330, w * 0.3), view);
  const mapSize = clamp(w * 0.14, 140, 182);
  drawMinimap(ctx, w - mapSize - 22, 16, mapSize, view);
  drawSpeedTape(ctx, 34, h * 0.37, 72, h * 0.31, flight);
  drawAltitudeTape(ctx, w - 106, h * 0.37, 78, h * 0.31, flight);
  const dialR = clamp(w * 0.042, 42, 58);
  drawAttitudeIndicator(ctx, 16 + dialR, h - 16 - dialR, dialR, flight);
  drawAirspeedDial(ctx, 26 + dialR * 3, h - 16 - dialR, dialR, flight);
  drawAltimeterDial(ctx, w - 16 - dialR, h - 16 - dialR, dialR, flight);
  drawHeadingDial(ctx, w - 26 - dialR * 3, h - 16 - dialR, dialR, flight);
  drawSystemsCard(ctx, w / 2 - 150, h - 120, 300, view);
  drawGuidance(ctx, view);
  drawWarning(ctx, w / 2, h * 0.3, flight, view.time);
}
export function drawCockpitHud(ctx, view) {
  const { cam, flight } = view;
  const w = cam.width;
  const h = cam.height;
  const target = objectiveTarget(flight.mission, flight.progress);
  const bearing = target
    ? Math.atan2(target.x - flight.x, -(target.z - flight.z)) : null;
  drawHeadingTape(ctx, w / 2, 14, Math.min(520, w * 0.46), flight, bearing);
  drawObjectiveCard(ctx, 16, 16, Math.min(330, w * 0.3), view);
  const mapSize = clamp(w * 0.14, 140, 185);
  drawMinimap(ctx, w - mapSize - 22, 16, mapSize, view);
  const panelY = h * 0.815;
  const dialR = clamp(w * 0.036, 36, 50);
  const centreX = w / 2;
  drawAirspeedDial(ctx, centreX - dialR * 2.25, panelY - dialR * 0.55, dialR, flight);
  drawAttitudeIndicator(ctx, centreX, panelY - dialR * 0.55, dialR * 1.08, flight);
  drawAltimeterDial(ctx, centreX + dialR * 2.25, panelY - dialR * 0.55, dialR, flight);
  drawHeadingDial(ctx, centreX - dialR * 2.25, panelY + dialR * 1.35, dialR * 0.92, flight);
  drawVerticalSpeedDial(ctx, centreX + dialR * 2.25, panelY + dialR * 1.35, dialR * 0.92, flight);
  const annX = centreX - dialR * 7.5;
  const lamps = [
    ['STALL', flight.stalled, RED],
    ['GEAR', flight.gear > 0.95, GREEN],
    ['FUEL', flight.fuel < flight.plane.fuelCapacity * 0.15, AMBER],
    ['ENG', !flight.engineOn, RED],
  ];
  lamps.forEach(([label, on, colour], index) => {
    const lx = annX + (index % 2) * 68;
    const ly = panelY - dialR * 0.9 + Math.floor(index / 2) * 34;
    roundRect(ctx, lx, ly, 60, 27, 5);
    ctx.fillStyle = on ? colour : 'rgba(255,255,255,0.07)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(190,220,245,0.3)';
    ctx.stroke();
    text(ctx, label, lx + 30, ly + 14, 11.5, on ? '#10141a' : DIM_INK, 'center', 800);
  });
  const quadX = centreX + dialR * 3.9;
  const quadY = panelY - dialR * 0.9;
  glassPanel(ctx, quadX, quadY, 54, 108, 9);
  ctx.strokeStyle = 'rgba(234,244,251,0.55)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(quadX + 27, quadY + 14);
  ctx.lineTo(quadX + 27, quadY + 86);
  ctx.stroke();
  const leverY = quadY + 86 - flight.throttle * 72;
  ctx.fillStyle = '#20242e';
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(quadX + 27, leverY, 12, 0, TAU);
  ctx.fill();
  ctx.stroke();
  text(ctx, 'THR', quadX + 27, quadY + 99, 10, DIM_INK, 'center', 800);
  drawSystemsCard(ctx, 16, h - 120, 268, view);
  drawGuidance(ctx, view);
  drawWarning(ctx, w / 2, h * 0.3, flight, view.time);
  void lerp;
  void colourString;
  void mixColour;
  void WORLD;
}
