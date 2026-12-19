// aircraft.js — the four aeroplanes of Amber Sky and how they are drawn.
// Each airframe is a set of flight numbers (speeds in m/s, turn authority,
// stall behaviour, fuel appetite, toughness) plus a paint scheme. The chase
// camera draws the aircraft as a detailed hand-plotted silhouette — fuselage,
// wing, tailplane, canopy, spinning propeller disc or jet exhaust, blinking
import { clamp, lerp, pulse, colourString, mixColour } from './util.js';
export const AIRCRAFT = [
  {
    id: 'sparrow',
    name: 'Sparrow 172',
    role: 'Trainer',
    blurb: 'Forgiving high-wing trainer. Slow, honest, nearly impossible to stall hard — the right first aeroplane.',
    kind: 'prop',
    maxSpeed: 62, cruiseSpeed: 44, stallSpeed: 24, rotateSpeed: 27,
    accel: 7.5, turnRate: 0.62, pitchRate: 0.55, climbRate: 9,
    fuelCapacity: 100, fuelBurn: 0.55, durability: 100,
    drag: 0.16, gearDrag: 0.05, wingspan: 11, length: 8.4,
    paint: { body: [244, 240, 232], accent: [214, 84, 44], trim: [44, 62, 92], canopy: [38, 64, 92] },
    registration: 'AM-SPR',
  },
  {
    id: 'kestrel',
    name: 'Kestrel R',
    role: 'Sport prop',
    blurb: 'Low-wing aerobat with a big engine and quick roll. Threads rings and canyon gates like it was built for them.',
    kind: 'prop',
    maxSpeed: 92, cruiseSpeed: 68, stallSpeed: 30, rotateSpeed: 34,
    accel: 11, turnRate: 0.95, pitchRate: 0.8, climbRate: 15,
    fuelCapacity: 85, fuelBurn: 0.85, durability: 82,
    drag: 0.13, gearDrag: 0.07, wingspan: 9.6, length: 7.6,
    paint: { body: [196, 38, 44], accent: [250, 196, 64], trim: [30, 30, 38], canopy: [30, 48, 78] },
    registration: 'AM-KST',
  },
  {
    id: 'albatross',
    name: 'Albatross Twin',
    role: 'Cargo twin',
    blurb: 'Twin-engine hauler with a cargo door and a steady hand in bad weather. Heavy, thirsty, dependable.',
    kind: 'twin',
    maxSpeed: 84, cruiseSpeed: 62, stallSpeed: 32, rotateSpeed: 36,
    accel: 8.5, turnRate: 0.55, pitchRate: 0.48, climbRate: 11,
    fuelCapacity: 160, fuelBurn: 1.15, durability: 130,
    drag: 0.15, gearDrag: 0.04, wingspan: 15.5, length: 12.6,
    paint: { body: [226, 232, 236], accent: [32, 116, 140], trim: [238, 150, 44], canopy: [34, 58, 84] },
    registration: 'AM-ALB',
  },
  {
    id: 'viper',
    name: 'Viper Jet',
    role: 'Light jet',
    blurb: 'A small jet with a big appetite. Blisteringly fast, slippery on approach — landings are earned, not given.',
    kind: 'jet',
    maxSpeed: 168, cruiseSpeed: 118, stallSpeed: 46, rotateSpeed: 52,
    accel: 17, turnRate: 0.78, pitchRate: 0.7, climbRate: 30,
    fuelCapacity: 140, fuelBurn: 2.1, durability: 76,
    drag: 0.1, gearDrag: 0.09, wingspan: 10.4, length: 11.8,
    paint: { body: [52, 58, 72], accent: [255, 122, 26], trim: [220, 228, 238], canopy: [24, 40, 66] },
    registration: 'AM-VPR',
  },
];
export function aircraftById(id) {
  return AIRCRAFT.find((a) => a.id === id) || AIRCRAFT[0];
}
export function statBars(plane) {
  const norm = (value, lo, hi) => clamp((value - lo) / (hi - lo), 0.06, 1);
  return [
    { label: 'Speed', value: norm(plane.maxSpeed, 50, 175) },
    { label: 'Agility', value: norm(plane.turnRate, 0.45, 1.0) },
    { label: 'Climb', value: norm(plane.climbRate, 7, 32) },
    { label: 'Range', value: norm(plane.fuelCapacity / plane.fuelBurn, 60, 200) },
    { label: 'Toughness', value: norm(plane.durability, 70, 135) },
  ];
}
// ---------------------------------------------------------------------------
export function drawAircraft(ctx, plane, cx, cy, scale, view) {
  const paint = plane.paint;
  const shade = clamp(0.55 + view.light.sunStrength * 0.5, 0.35, 1.12);
  const body = paint.body.map((v) => v * shade);
  const bodyDark = paint.body.map((v) => v * shade * 0.68);
  const bodyLight = paint.body.map((v) => Math.min(255, v * shade * 1.14));
  const accent = paint.accent.map((v) => v * shade);
  const trim = paint.trim.map((v) => v * shade);
  const warm = mixColour(body, view.light.sun, 0.16 * view.light.sunStrength);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(view.rollScreen);
  ctx.scale(scale, scale * (1 - Math.abs(view.pitchScreen) * 0.22));
  ctx.translate(0, view.pitchScreen * 0.35);
  const jet = plane.kind === 'jet';
  const twin = plane.kind === 'twin';
  const wingY = jet ? 0.34 : 0.08;
  const wingSweep = jet ? 0.34 : 0.1;
  const tailY = 1.02;
  // --- main wing -----------------------------------------------------------
  const wingGrad = ctx.createLinearGradient(-1, 0, 1, 0);
  wingGrad.addColorStop(0, colourString(bodyDark));
  wingGrad.addColorStop(0.42, colourString(warm));
  wingGrad.addColorStop(0.58, colourString(bodyLight));
  wingGrad.addColorStop(1, colourString(bodyDark));
  ctx.fillStyle = wingGrad;
  ctx.beginPath();
  ctx.moveTo(-0.13, wingY - 0.1);
  ctx.lineTo(-1.0, wingY + wingSweep - 0.05);
  ctx.quadraticCurveTo(-1.04, wingY + wingSweep + 0.03, -0.99, wingY + wingSweep + 0.1);
  ctx.lineTo(-0.16, wingY + 0.24);
  ctx.lineTo(0.16, wingY + 0.24);
  ctx.lineTo(0.99, wingY + wingSweep + 0.1);
  ctx.quadraticCurveTo(1.04, wingY + wingSweep + 0.03, 1.0, wingY + wingSweep - 0.05);
  ctx.lineTo(0.13, wingY - 0.1);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(12,14,20,0.35)';
  ctx.lineWidth = 0.012;
  ctx.stroke();
  ctx.fillStyle = colourString(accent);
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 0.82, wingY + wingSweep * 0.82 - 0.035);
    ctx.lineTo(side * 1.0, wingY + wingSweep - 0.05);
    ctx.lineTo(side * 0.99, wingY + wingSweep + 0.1);
    ctx.lineTo(side * 0.82, wingY + wingSweep * 0.82 + 0.085);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(12,14,20,0.28)';
    ctx.beginPath();
    ctx.moveTo(side * 0.3, wingY + 0.17);
    ctx.lineTo(side * 0.8, wingY + wingSweep * 0.8 + 0.075);
    ctx.stroke();
    const deflect = view.rollInput * side * 0.05;
    ctx.fillStyle = colourString(bodyDark, 0.85);
    ctx.beginPath();
    ctx.moveTo(side * 0.34, wingY + 0.2);
    ctx.lineTo(side * 0.78, wingY + wingSweep * 0.78 + 0.1);
    ctx.lineTo(side * 0.78, wingY + wingSweep * 0.78 + 0.1 + deflect);
    ctx.lineTo(side * 0.34, wingY + 0.2 + deflect);
    ctx.closePath();
    ctx.fill();
  }
  if (twin) {
    for (const side of [-1, 1]) drawNacelle(ctx, side * 0.42, wingY + 0.02, body, bodyDark, accent);
  }
  if (jet) {
    for (const side of [-1, 1]) drawJetPod(ctx, side * 0.2, 0.62, bodyDark, accent, view);
  }
  // --- tailplane and fin ----------------------------------------------------
  ctx.fillStyle = colourString(bodyDark);
  ctx.beginPath();
  ctx.moveTo(-0.07, tailY - 0.06);
  ctx.lineTo(-0.42, tailY + 0.1);
  ctx.lineTo(-0.4, tailY + 0.19);
  ctx.lineTo(-0.06, tailY + 0.13);
  ctx.lineTo(0.06, tailY + 0.13);
  ctx.lineTo(0.4, tailY + 0.19);
  ctx.lineTo(0.42, tailY + 0.1);
  ctx.lineTo(0.07, tailY - 0.06);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = colourString(accent);
  ctx.beginPath();
  ctx.moveTo(-0.045, tailY + 0.16);
  ctx.lineTo(0, tailY - 0.34);
  ctx.lineTo(0.045, tailY + 0.16);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = colourString(trim);
  ctx.beginPath();
  ctx.moveTo(-0.02, tailY - 0.05);
  ctx.lineTo(0, tailY - 0.3);
  ctx.lineTo(0.02, tailY - 0.05);
  ctx.closePath();
  ctx.fill();
  // --- fuselage -------------------------------------------------------------
  const fuseGrad = ctx.createLinearGradient(-0.16, 0, 0.16, 0);
  fuseGrad.addColorStop(0, colourString(bodyDark));
  fuseGrad.addColorStop(0.38, colourString(warm));
  fuseGrad.addColorStop(0.55, colourString(bodyLight));
  fuseGrad.addColorStop(1, colourString(bodyDark));
  ctx.fillStyle = fuseGrad;
  ctx.beginPath();
  ctx.moveTo(0, -1.08);
  ctx.bezierCurveTo(0.13, -0.98, 0.165, -0.62, 0.16, -0.18);
  ctx.bezierCurveTo(0.155, 0.3, 0.11, 0.78, 0.055, tailY + 0.14);
  ctx.lineTo(-0.055, tailY + 0.14);
  ctx.bezierCurveTo(-0.11, 0.78, -0.155, 0.3, -0.16, -0.18);
  ctx.bezierCurveTo(-0.165, -0.62, -0.13, -0.98, 0, -1.08);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(12,14,20,0.32)';
  ctx.stroke();
  ctx.strokeStyle = colourString(accent);
  ctx.lineWidth = 0.045;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 0.145, -0.55);
    ctx.bezierCurveTo(side * 0.155, 0.05, side * 0.12, 0.55, side * 0.06, tailY + 0.05);
    ctx.stroke();
  }
  ctx.lineWidth = 0.012;
  // --- canopy ---------------------------------------------------------------
  const canopyGrad = ctx.createLinearGradient(-0.11, -0.72, 0.11, -0.1);
  const glass = paint.canopy;
  canopyGrad.addColorStop(0, colourString(mixColour(glass, view.light.sun, 0.55 * view.light.sunStrength)));
  canopyGrad.addColorStop(0.45, colourString(glass.map((v) => v * (0.7 + shade * 0.5))));
  canopyGrad.addColorStop(1, colourString(glass.map((v) => v * 0.55)));
  ctx.fillStyle = canopyGrad;
  ctx.beginPath();
  ctx.moveTo(0, jet ? -0.86 : -0.7);
  ctx.bezierCurveTo(0.105, jet ? -0.72 : -0.6, 0.115, -0.3, 0.085, -0.05);
  ctx.bezierCurveTo(0.05, 0.06, -0.05, 0.06, -0.085, -0.05);
  ctx.bezierCurveTo(-0.115, -0.3, -0.105, jet ? -0.72 : -0.6, 0, jet ? -0.86 : -0.7);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(10,14,22,0.55)';
  ctx.stroke();
  ctx.strokeStyle = 'rgba(10,14,22,0.5)';
  ctx.beginPath();
  ctx.moveTo(-0.1, -0.34);
  ctx.quadraticCurveTo(0, -0.28, 0.1, -0.34);
  ctx.stroke();
  ctx.fillStyle = colourString(view.light.sun, 0.5 * view.light.sunStrength);
  ctx.beginPath();
  ctx.ellipse(-0.045, -0.52, 0.028, 0.11, 0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = colourString(trim, 0.9);
  ctx.font = '700 0.085px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(plane.registration, 0, 0.72);
  // --- propeller / exhaust --------------------------------------------------
  if (plane.kind === 'prop') {
    drawPropeller(ctx, 0, -1.1, 0.45, view);
  } else if (twin) {
    drawPropeller(ctx, -0.42, wingY - 0.16, 0.34, view);
    drawPropeller(ctx, 0.42, wingY - 0.16, 0.34, view);
  } else if (jet) {
    const glow = 0.35 + view.throttle * 0.65;
    for (const side of [-1, 1]) {
      const flame = ctx.createRadialGradient(side * 0.2, 0.86, 0.01, side * 0.2, 0.86, 0.16 + view.throttle * 0.22);
      flame.addColorStop(0, 'rgba(255,240,210,' + (0.85 * glow).toFixed(3) + ')');
      flame.addColorStop(0.35, 'rgba(255,150,60,' + (0.55 * glow).toFixed(3) + ')');
      flame.addColorStop(1, 'rgba(255,90,30,0)');
      ctx.fillStyle = flame;
      ctx.beginPath();
      ctx.ellipse(side * 0.2, 0.92 + view.throttle * 0.1, 0.07, 0.16 + view.throttle * 0.2, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // --- landing gear ---------------------------------------------------------
  if (view.gear > 0.04) {
    const drop = view.gear;
    ctx.strokeStyle = 'rgba(24,26,32,0.9)';
    ctx.lineWidth = 0.028;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * 0.34, wingY + 0.16);
      ctx.lineTo(side * 0.38, wingY + 0.16 + 0.24 * drop);
      ctx.stroke();
      ctx.fillStyle = '#171a20';
      ctx.beginPath();
      ctx.ellipse(side * 0.38, wingY + 0.2 + 0.24 * drop, 0.045, 0.085, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#c8ccd4';
      ctx.beginPath();
      ctx.ellipse(side * 0.38, wingY + 0.2 + 0.24 * drop, 0.02, 0.04, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(24,26,32,0.9)';
    ctx.beginPath();
    ctx.moveTo(0, -0.72);
    ctx.lineTo(0, -0.72 + 0.2 * drop);
    ctx.stroke();
    ctx.fillStyle = '#171a20';
    ctx.beginPath();
    ctx.ellipse(0, -0.68 + 0.2 * drop, 0.035, 0.065, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // --- navigation lights: red port, green starboard, white tail strobe -----
  const blink = pulse(view.time, 5.2) > 0.82 ? 1 : 0.25;
  drawNavLight(ctx, -1.0, wingY + wingSweep + 0.03, [255, 52, 52], 0.9);
  drawNavLight(ctx, 1.0, wingY + wingSweep + 0.03, [64, 255, 120], 0.9);
  drawNavLight(ctx, 0, tailY + 0.16, [255, 255, 255], blink);
  drawNavLight(ctx, 0, tailY - 0.2, [255, 60, 50], 0.35 + pulse(view.time, 3.4) * 0.65);
  ctx.restore();
}
function drawNacelle(ctx, x, y, body, bodyDark, accent) {
  const grad = ctx.createLinearGradient(x - 0.09, y, x + 0.09, y);
  grad.addColorStop(0, colourString(bodyDark));
  grad.addColorStop(0.5, colourString(body));
  grad.addColorStop(1, colourString(bodyDark));
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(x, y - 0.3);
  ctx.bezierCurveTo(x + 0.09, y - 0.22, x + 0.095, y + 0.16, x + 0.05, y + 0.34);
  ctx.lineTo(x - 0.05, y + 0.34);
  ctx.bezierCurveTo(x - 0.095, y + 0.16, x - 0.09, y - 0.22, x, y - 0.3);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = colourString(accent);
  ctx.fillRect(x - 0.085, y + 0.08, 0.17, 0.05);
}
function drawJetPod(ctx, x, y, bodyDark, accent, view) {
  ctx.fillStyle = colourString(bodyDark);
  ctx.beginPath();
  ctx.ellipse(x, y, 0.085, 0.26, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = colourString(accent);
  ctx.fillRect(x - 0.08, y - 0.06, 0.16, 0.045);
  ctx.fillStyle = 'rgba(10,10,14,0.9)';
  ctx.beginPath();
  ctx.ellipse(x, y + 0.24, 0.055, 0.05, 0, 0, Math.PI * 2);
  ctx.fill();
  void view;
}
function drawPropeller(ctx, x, y, radius, view) {
  const spin = view.propAngle;
  const blur = clamp(view.throttle * 1.4 + view.speedRatio * 0.4, 0, 1);
  if (blur > 0.12) {
    const disc = ctx.createRadialGradient(x, y, radius * 0.1, x, y, radius);
    disc.addColorStop(0, 'rgba(220,226,235,0)');
    disc.addColorStop(0.78, 'rgba(220,226,235,' + (0.05 * blur).toFixed(3) + ')');
    disc.addColorStop(0.97, 'rgba(235,240,248,' + (0.2 * blur).toFixed(3) + ')');
    disc.addColorStop(1, 'rgba(235,240,248,0)');
    ctx.fillStyle = disc;
    ctx.beginPath();
    ctx.ellipse(x, y, radius, radius * 0.96, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(spin);
  ctx.fillStyle = 'rgba(26,28,34,' + (0.92 - blur * 0.55).toFixed(3) + ')';
  for (let i = 0; i < 3; i++) {
    ctx.rotate((Math.PI * 2) / 3);
    ctx.beginPath();
    ctx.moveTo(-0.028, -0.05);
    ctx.quadraticCurveTo(-0.05, -radius * 0.62, -0.018, -radius);
    ctx.quadraticCurveTo(0.03, -radius * 0.6, 0.028, -0.05);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(250,205,80,' + (0.9 - blur * 0.5).toFixed(3) + ')';
    ctx.fillRect(-0.02, -radius, 0.042, radius * 0.14);
    ctx.fillStyle = 'rgba(26,28,34,' + (0.92 - blur * 0.55).toFixed(3) + ')';
  }
  ctx.restore();
  ctx.fillStyle = '#2b2f38';
  ctx.beginPath();
  ctx.ellipse(x, y, 0.055, 0.075, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  ctx.beginPath();
  ctx.ellipse(x - 0.018, y - 0.028, 0.016, 0.026, -0.4, 0, Math.PI * 2);
  ctx.fill();
}
function drawNavLight(ctx, x, y, colour, strength) {
  const glow = ctx.createRadialGradient(x, y, 0, x, y, 0.11);
  glow.addColorStop(0, colourString(colour, 0.95 * strength));
  glow.addColorStop(0.35, colourString(colour, 0.45 * strength));
  glow.addColorStop(1, colourString(colour, 0));
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, y, 0.11, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = colourString(colour, strength);
  ctx.beginPath();
  ctx.arc(x, y, 0.022, 0, Math.PI * 2);
  ctx.fill();
}
export function drawAircraftProfile(ctx, plane, cx, cy, width, light) {
  const paint = plane.paint;
  const shade = clamp(0.6 + (light ? light.sunStrength : 0.8) * 0.45, 0.4, 1.1);
  const body = paint.body.map((v) => v * shade);
  const dark = paint.body.map((v) => v * shade * 0.62);
  const accent = paint.accent.map((v) => v * shade);
  const s = width / 2;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(s, s);
  const grad = ctx.createLinearGradient(0, -0.34, 0, 0.3);
  grad.addColorStop(0, colourString(body));
  grad.addColorStop(1, colourString(dark));
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(1.0, 0.02);
  ctx.bezierCurveTo(0.92, -0.16, 0.62, -0.22, 0.3, -0.2);
  ctx.bezierCurveTo(-0.3, -0.17, -0.78, -0.1, -0.98, -0.02);
  ctx.lineTo(-0.98, 0.08);
  ctx.bezierCurveTo(-0.6, 0.2, 0.1, 0.26, 0.55, 0.22);
  ctx.bezierCurveTo(0.85, 0.18, 0.98, 0.12, 1.0, 0.02);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = colourString(accent);
  ctx.beginPath();
  ctx.moveTo(-0.98, -0.02);
  ctx.lineTo(-0.82, -0.52);
  ctx.quadraticCurveTo(-0.7, -0.56, -0.64, -0.48);
  ctx.lineTo(-0.52, -0.12);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = colourString(dark);
  ctx.beginPath();
  ctx.moveTo(-0.98, 0.1);
  ctx.lineTo(-0.72, 0.02);
  ctx.lineTo(-0.6, 0.1);
  ctx.lineTo(-0.86, 0.18);
  ctx.closePath();
  ctx.fill();
  const wingX = plane.kind === 'jet' ? -0.12 : 0.08;
  ctx.fillStyle = colourString(dark);
  ctx.beginPath();
  ctx.moveTo(wingX + 0.24, 0.14);
  ctx.lineTo(wingX - 0.34, 0.52);
  ctx.quadraticCurveTo(wingX - 0.42, 0.56, wingX - 0.3, 0.56);
  ctx.lineTo(wingX + 0.02, 0.2);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = colourString(accent);
  ctx.beginPath();
  ctx.moveTo(wingX - 0.24, 0.44);
  ctx.lineTo(wingX - 0.34, 0.52);
  ctx.lineTo(wingX - 0.3, 0.56);
  ctx.lineTo(wingX - 0.18, 0.48);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = colourString(paint.canopy.map((v) => v * (0.75 + shade * 0.45)));
  ctx.beginPath();
  ctx.moveTo(0.62, -0.16);
  ctx.bezierCurveTo(0.5, -0.34, 0.22, -0.38, 0.02, -0.3);
  ctx.bezierCurveTo(-0.08, -0.24, -0.04, -0.16, 0.08, -0.14);
  ctx.lineTo(0.5, -0.12);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = colourString(accent);
  ctx.lineWidth = 0.045;
  ctx.beginPath();
  ctx.moveTo(-0.9, 0.06);
  ctx.bezierCurveTo(-0.3, 0.13, 0.4, 0.13, 0.92, 0.05);
  ctx.stroke();
  ctx.fillStyle = colourString(paint.trim.map((v) => v * shade), 0.95);
  ctx.font = '700 0.11px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(plane.registration, -0.42, 0.02);
  if (plane.kind !== 'jet') {
    ctx.strokeStyle = 'rgba(24,26,32,0.85)';
    ctx.lineWidth = 0.035;
    ctx.beginPath();
    ctx.moveTo(1.02, -0.42);
    ctx.lineTo(1.02, 0.46);
    ctx.stroke();
    ctx.fillStyle = '#2b2f38';
    ctx.beginPath();
    ctx.ellipse(1.0, 0.02, 0.05, 0.07, 0, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillStyle = colourString(accent);
    ctx.beginPath();
    ctx.ellipse(-0.86, 0.04, 0.12, 0.07, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#16181e';
  for (const wx of [wingX - 0.05, 0.68]) {
    ctx.beginPath();
    ctx.arc(wx, 0.44, 0.075, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#c8ccd4';
    ctx.beginPath();
    ctx.arc(wx, 0.44, 0.032, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#16181e';
  }
  ctx.restore();
  void lerp;
}
