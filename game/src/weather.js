// weather.js — the sky's clock and its moods. A "light rig" is computed from
// the time of day (0 = midnight, 0.5 = noon) by interpolating between
// hand-tuned keyframes: dawn, morning, noon, golden hour, dusk and night.
// The renderer, the terrain tinting, the city lamps and the HUD all read the
// same rig, so the whole frame agrees about what hour it is.
import { clamp, lerp, mixColour, smoothstep, DEG } from './util.js';
const KEYFRAMES = [
  {
    at: 0.0, name: 'Night',
    skyTop: [6, 10, 28], skyMid: [14, 22, 48], horizon: [34, 42, 72],
    fog: [18, 24, 44], fogDensity: 0.00034,
    sun: [180, 198, 235], sunStrength: 0.12,
    ambient: [0.34, 0.37, 0.5], cloud: [26, 32, 54],
    stars: 1, lamps: 1, exposure: 0.92,
  },
  {
    at: 0.21, name: 'Night',
    skyTop: [8, 12, 32], skyMid: [18, 26, 56], horizon: [52, 52, 84],
    fog: [24, 28, 52], fogDensity: 0.00032,
    sun: [190, 200, 235], sunStrength: 0.14,
    ambient: [0.27, 0.3, 0.42], cloud: [34, 38, 62],
    stars: 0.9, lamps: 1, exposure: 0.94,
  },
  {
    at: 0.275, name: 'Dawn',
    skyTop: [38, 52, 104], skyMid: [148, 96, 110], horizon: [250, 156, 92],
    fog: [196, 138, 112], fogDensity: 0.0003,
    sun: [255, 166, 96], sunStrength: 0.85,
    ambient: [0.62, 0.52, 0.5], cloud: [238, 178, 158],
    stars: 0.12, lamps: 0.85, exposure: 1.0,
  },
  {
    at: 0.36, name: 'Morning',
    skyTop: [62, 118, 196], skyMid: [128, 178, 228], horizon: [214, 230, 238],
    fog: [188, 208, 224], fogDensity: 0.00022,
    sun: [255, 238, 205], sunStrength: 1.0,
    ambient: [0.94, 0.96, 0.98], cloud: [250, 252, 255],
    stars: 0, lamps: 0.08, exposure: 1.02,
  },
  {
    at: 0.5, name: 'Midday',
    skyTop: [44, 104, 198], skyMid: [104, 166, 232], horizon: [198, 226, 242],
    fog: [178, 204, 226], fogDensity: 0.0002,
    sun: [255, 250, 230], sunStrength: 1.05,
    ambient: [1.02, 1.02, 1.0], cloud: [255, 255, 255],
    stars: 0, lamps: 0.04, exposure: 1.03,
  },
  {
    at: 0.66, name: 'Afternoon',
    skyTop: [58, 108, 190], skyMid: [132, 172, 222], horizon: [238, 222, 186],
    fog: [202, 202, 200], fogDensity: 0.00023,
    sun: [255, 232, 188], sunStrength: 1.0,
    ambient: [0.99, 0.95, 0.9], cloud: [252, 246, 236],
    stars: 0, lamps: 0.1, exposure: 1.02,
  },
  {
    at: 0.745, name: 'Golden hour',
    skyTop: [52, 64, 138], skyMid: [196, 106, 92], horizon: [255, 172, 84],
    fog: [228, 156, 104], fogDensity: 0.0003,
    sun: [255, 172, 88], sunStrength: 1.12,
    ambient: [0.94, 0.79, 0.67], cloud: [255, 196, 156],
    stars: 0.02, lamps: 0.55, exposure: 1.04,
  },
  {
    at: 0.8, name: 'Dusk',
    skyTop: [24, 30, 78], skyMid: [104, 62, 104], horizon: [244, 118, 78],
    fog: [140, 96, 104], fogDensity: 0.00032,
    sun: [255, 138, 84], sunStrength: 0.7,
    ambient: [0.63, 0.55, 0.62], cloud: [196, 138, 150],
    stars: 0.35, lamps: 0.95, exposure: 1.0,
  },
  {
    at: 0.86, name: 'Night',
    skyTop: [7, 11, 30], skyMid: [16, 24, 52], horizon: [40, 48, 80],
    fog: [20, 26, 48], fogDensity: 0.00034,
    sun: [185, 200, 238], sunStrength: 0.13,
    ambient: [0.35, 0.38, 0.52], cloud: [30, 36, 58],
    stars: 1, lamps: 1, exposure: 0.93,
  },
  {
    at: 1.0, name: 'Night',
    skyTop: [6, 10, 28], skyMid: [14, 22, 48], horizon: [34, 42, 72],
    fog: [18, 24, 44], fogDensity: 0.00034,
    sun: [180, 198, 235], sunStrength: 0.12,
    ambient: [0.34, 0.37, 0.5], cloud: [26, 32, 54],
    stars: 1, lamps: 1, exposure: 0.92,
  },
];
function blendKeyframes(a, b, t) {
  const colour = (key) => mixColour(a[key], b[key], t);
  const scalar = (key) => lerp(a[key], b[key], t);
  return {
    name: t < 0.5 ? a.name : b.name,
    skyTop: colour('skyTop'),
    skyMid: colour('skyMid'),
    horizon: colour('horizon'),
    fog: colour('fog'),
    fogDensity: scalar('fogDensity'),
    sun: colour('sun'),
    sunStrength: scalar('sunStrength'),
    ambient: colour('ambient'),
    cloud: colour('cloud'),
    stars: scalar('stars'),
    lamps: scalar('lamps'),
    exposure: scalar('exposure'),
  };
}
export function sunDirection(timeOfDay) {
  const dayAngle = (timeOfDay - 0.25) * Math.PI * 2; // 0 at 06:00
  const elevation = Math.sin(dayAngle) * 62 * DEG;
  const azimuth = Math.PI / 2 + dayAngle * 0.92; // east -> south -> west
  const isDay = elevation > -4 * DEG;
  const el = isDay ? elevation : 34 * DEG;
  const az = isDay ? azimuth : azimuth + Math.PI * 0.82;
  return {
    x: Math.sin(az) * Math.cos(el),
    y: Math.sin(el),
    z: -Math.cos(az) * Math.cos(el),
    elevation,
    azimuth,
    isDay,
  };
}
export const WEATHERS = {
  clear: {
    name: 'Clear', windSpeed: 3, windFrom: 0.6, gust: 0.6,
    turbulence: 0.12, rain: 0, cloudCover: 0.35, sunDim: 0,
    fogBoost: 0, lightning: false,
  },
  breezy: {
    name: 'Breezy', windSpeed: 8, windFrom: 1.1, gust: 2.6,
    turbulence: 0.4, rain: 0, cloudCover: 0.5, sunDim: 0.08,
    fogBoost: 0.00002, lightning: false,
  },
  overcast: {
    name: 'Overcast', windSpeed: 6, windFrom: 2.2, gust: 1.8,
    turbulence: 0.35, rain: 0.12, cloudCover: 0.9, sunDim: 0.42,
    fogBoost: 0.00009, lightning: false,
  },
  storm: {
    name: 'Storm', windSpeed: 15, windFrom: 2.6, gust: 7,
    turbulence: 1, rain: 1, cloudCover: 1, sunDim: 0.62,
    fogBoost: 0.00016, lightning: true,
  },
};
export function lightRig(timeOfDay, weatherKey, flash) {
  const t = ((timeOfDay % 1) + 1) % 1;
  let rig = KEYFRAMES[KEYFRAMES.length - 1];
  for (let i = 0; i < KEYFRAMES.length - 1; i++) {
    const a = KEYFRAMES[i];
    const b = KEYFRAMES[i + 1];
    if (t >= a.at && t <= b.at) {
      rig = blendKeyframes(a, b, (t - a.at) / Math.max(0.0001, b.at - a.at));
      break;
    }
  }
  const weather = WEATHERS[weatherKey] || WEATHERS.clear;
  const dim = 1 - weather.sunDim;
  const grey = (c) => {
    const lum = c[0] * 0.35 + c[1] * 0.45 + c[2] * 0.2;
    return mixColour(c, [lum, lum, lum * 1.04], weather.sunDim * 0.75);
  };
  const flashLift = clamp(flash || 0, 0, 1);
  const lift = (c, amount) => [
    clamp(c[0] + flashLift * amount, 0, 255),
    clamp(c[1] + flashLift * amount, 0, 255),
    clamp(c[2] + flashLift * amount * 1.12, 0, 255),
  ];
  return {
    name: rig.name,
    timeOfDay: t,
    skyTop: lift(grey(rig.skyTop), 90),
    skyMid: lift(grey(rig.skyMid), 110),
    horizon: lift(grey(rig.horizon), 90),
    fog: lift(grey(rig.fog), 80),
    fogDensity: rig.fogDensity + weather.fogBoost,
    sun: rig.sun,
    sunStrength: rig.sunStrength * dim + flashLift * 0.5,
    ambient: [
      rig.ambient[0] * (0.55 + 0.45 * dim) + flashLift * 0.35,
      rig.ambient[1] * (0.55 + 0.45 * dim) + flashLift * 0.35,
      rig.ambient[2] * (0.55 + 0.45 * dim) + flashLift * 0.42,
    ],
    cloud: lift(grey(rig.cloud), 70),
    stars: rig.stars * (1 - weather.cloudCover * 0.92),
    lamps: rig.lamps,
    exposure: rig.exposure,
    sunDir: sunDirection(t),
    weather,
  };
}
export function fogAmount(distance, rig) {
  const d = distance * rig.fogDensity;
  return clamp(1 - Math.exp(-d * d * 2.6), 0, 1);
}
export function applyFog(colour, distance, rig) {
  const amount = fogAmount(distance, rig);
  if (amount <= 0.003) return colour;
  return mixColour(colour, rig.fog, amount);
}
export const HOURS = [
  { key: 'dawn', name: 'Dawn', time: 0.283 },
  { key: 'morning', name: 'Morning', time: 0.38 },
  { key: 'midday', name: 'Midday', time: 0.5 },
  { key: 'golden', name: 'Golden hour', time: 0.745 },
  { key: 'dusk', name: 'Dusk', time: 0.798 },
  { key: 'night', name: 'Night', time: 0.94 },
];
export function hourName(timeOfDay) {
  const totalMinutes = Math.floor((((timeOfDay % 1) + 1) % 1) * 24 * 60);
  const hh = String(Math.floor(totalMinutes / 60)).padStart(2, '0');
  const mm = String(totalMinutes % 60).padStart(2, '0');
  return hh + ':' + mm;
}
export function goldenGlow(timeOfDay) {
  return smoothstep(0.62, 0.745, timeOfDay) * smoothstep(0.85, 0.76, timeOfDay);
}
