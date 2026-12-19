// util.js — small maths, deterministic randomness and colour helpers shared by
// every other module of Amber Sky. Nothing in here touches the DOM, so the
// same functions drive the live game, the minimap and the screenshot scenes.
export const TAU = Math.PI * 2;
export const DEG = Math.PI / 180;
export function clamp(value, lo, hi) {
  return value < lo ? lo : value > hi ? hi : value;
}
export function lerp(a, b, t) {
  return a + (b - a) * t;
}
export function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}
export function inverseLerp(a, b, x) {
  if (a === b) return 0;
  return clamp((x - a) / (b - a), 0, 1);
}
export function damp(current, target, rate, dt) {
  return lerp(current, target, 1 - Math.exp(-rate * dt));
}
export function angleDelta(a, b) {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
}
export function wrapAngle(a) {
  a %= TAU;
  return a < 0 ? a + TAU : a;
}
export function dist2d(ax, az, bx, bz) {
  const dx = ax - bx;
  const dz = az - bz;
  return Math.sqrt(dx * dx + dz * dz);
}
export function headingToVector(heading) {
  return { x: Math.sin(heading), z: -Math.cos(heading) };
}
export function bearingTo(fromX, fromZ, toX, toZ) {
  return Math.atan2(toX - fromX, -(toZ - fromZ));
}
export function compassPoint(heading) {
  const points = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const index = Math.round(wrapAngle(heading) / (Math.PI / 4)) % 8;
  return points[index];
}
export function formatHeading(heading) {
  const degrees = Math.round(wrapAngle(heading) / DEG) % 360;
  return String(degrees === 0 ? 360 : degrees).padStart(3, '0') + '°';
}
export function formatClock(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return minutes + ':' + String(rest).padStart(2, '0');
}
export function formatFeet(metres) {
  return Math.round(metres * 3.28084).toLocaleString('en-US');
}
export function formatKnots(metresPerSecond) {
  return Math.round(metresPerSecond * 1.94384);
}
// ---------------------------------------------------------------------------
export function hash2(ix, iz) {
  let h = (ix * 374761393 + iz * 668265263) | 0;
  h = (h ^ (h >> 13)) | 0;
  h = Math.imul(h, 1274126177);
  h = (h ^ (h >> 16)) | 0;
  return (h >>> 0) / 4294967296;
}
export function hash1(n) {
  let h = Math.imul(n | 0, 2654435761);
  h = (h ^ (h >> 15)) | 0;
  h = Math.imul(h, 2246822519);
  h = (h ^ (h >> 13)) | 0;
  return (h >>> 0) / 4294967296;
}
export function makeRng(seed) {
  let state = (seed | 0) || 1;
  return function rng() {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    state |= 0;
    return (state >>> 0) / 4294967296;
  };
}
export function valueNoise(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const uz = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return lerp(lerp(a, b, ux), lerp(c, d, ux), uz);
}
export function fbm(x, z, octaves) {
  let sum = 0;
  let amplitude = 0.5;
  let frequency = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amplitude * valueNoise(x * frequency, z * frequency);
    norm += amplitude;
    amplitude *= 0.5;
    frequency *= 2.03;
  }
  return sum / norm;
}
export function ridged(x, z, octaves) {
  let sum = 0;
  let amplitude = 0.55;
  let frequency = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    const n = 1 - Math.abs(valueNoise(x * frequency, z * frequency) * 2 - 1);
    sum += amplitude * n * n;
    norm += amplitude;
    amplitude *= 0.5;
    frequency *= 2.11;
  }
  return sum / norm;
}
// ---------------------------------------------------------------------------
export function rgb(r, g, b) {
  return [r, g, b];
}
export function mixColour(a, b, t) {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}
export function scaleColour(c, factor) {
  return [c[0] * factor, c[1] * factor, c[2] * factor];
}
export function colourString(c, alpha) {
  const r = clamp(Math.round(c[0]), 0, 255);
  const g = clamp(Math.round(c[1]), 0, 255);
  const b = clamp(Math.round(c[2]), 0, 255);
  if (alpha === undefined || alpha >= 1) return 'rgb(' + r + ',' + g + ',' + b + ')';
  return 'rgba(' + r + ',' + g + ',' + b + ',' + clamp(alpha, 0, 1).toFixed(3) + ')';
}
export function hexColour(hex) {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
export function ramp3(low, mid, high, t) {
  return t < 0.5 ? mixColour(low, mid, t * 2) : mixColour(mid, high, (t - 0.5) * 2);
}
// ---------------------------------------------------------------------------
export function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}
export function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}
export function easeOutBack(t) {
  const c = 1.70158;
  const u = t - 1;
  return 1 + (c + 1) * u * u * u + c * u * u;
}
export function pulse(time, rate) {
  return 0.5 + 0.5 * Math.sin(time * rate);
}
