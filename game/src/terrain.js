// terrain.js — the Amber Valley: one deterministic heightfield that holds the
// home runway, a winding river, a lake, patchwork fields, a lit city, a deep
// canyon gorge, a mountain rescue clearing and a ring of high peaks. Every
// other module asks this file two questions: "how high is the ground here?"
// and "what colour is it?", so the renderer, the flight model, the minimap
import {
  clamp, lerp, smoothstep, fbm, ridged, valueNoise, hash2,
  mixColour, ramp3, dist2d,
} from './util.js';
export const WORLD = {
  runway: {
    x: 0, z: 0, length: 940, width: 46, elevation: 24,
    thresholdZ: 450, farEndZ: -450, heading: 0, name: '36',
  },
  apron: { x: 95, z: 210, width: 130, depth: 190 },
  city: { x: 1750, z: -1550, radius: 680, elevation: 30 },
  lake: { x: -1650, z: 1450, radius: 520, waterY: 10 },
  rescue: { x: -2350, z: -1050, radius: 150, elevation: 318 },
  cargoTarget: { x: -1080, z: 1180, radius: 90 },
  dirtStrip: { x: -2350, z: -1050, length: 380, width: 30, heading: 0.62 },
  beacon: { x: 2350, z: -2450 },
  worldRadius: 6200,
};
export function riverCentreX(z) {
  return -920 + 430 * Math.sin(z * 0.00042) + 150 * Math.sin(z * 0.00113 + 1.7);
}
export const RIVER_WATER_Y = 9;
export function canyonCentreX(z) {
  return 2650 + 380 * Math.sin(z * 0.00085 + 0.6) + 120 * Math.sin(z * 0.0021);
}
export const CANYON = { zNorth: -1150, zSouth: 2750, floorY: 58, halfWidth: 138 };
// ---------------------------------------------------------------------------
const heightCache = new Map();
export function terrainHeight(x, z) {
  const key = Math.round(x / 8) + ':' + Math.round(z / 8);
  const cached = heightCache.get(key);
  if (cached !== undefined) return cached;
  const h = computeHeight(x, z);
  if (heightCache.size > 60000) heightCache.clear();
  heightCache.set(key, h);
  return h;
}
function computeHeight(x, z) {
  const distOrigin = Math.sqrt(x * x + z * z);
  let h = 26 + fbm(x * 0.00038 + 11.3, z * 0.00038 + 4.1, 4) * 150;
  h += fbm(x * 0.0016 + 3.7, z * 0.0016 + 9.2, 3) * 34;
  const ring = smoothstep(3000, 5600, distOrigin);
  h += ring * ring * (620 + ridged(x * 0.00032 + 7.9, z * 0.00032 + 2.2, 4) * 1150);
  const nw = smoothstep(2600, 900, dist2d(x, z, -2600, -1300));
  h += nw * (120 + ridged(x * 0.0006 + 1.1, z * 0.0006 + 5.5, 3) * 260);
  const se = smoothstep(3200, 1400, dist2d(x, z, 2900, 900));
  h += se * (150 + fbm(x * 0.0005 + 8.4, z * 0.0005 + 0.9, 3) * 240);
  const riverDist = Math.abs(x - riverCentreX(z));
  const riverCarve = smoothstep(210, 26, riverDist);
  h = lerp(h, RIVER_WATER_Y - 4, riverCarve * 0.96);
  const lakeDist = dist2d(x, z, WORLD.lake.x, WORLD.lake.z);
  const lakeCarve = smoothstep(WORLD.lake.radius + 260, WORLD.lake.radius - 140, lakeDist);
  h = lerp(h, WORLD.lake.waterY - 6, lakeCarve * 0.97);
  if (z > CANYON.zNorth - 500 && z < CANYON.zSouth + 500) {
    const canyonDist = Math.abs(x - canyonCentreX(z));
    const along = smoothstep(CANYON.zNorth - 420, CANYON.zNorth + 260, z)
      * smoothstep(CANYON.zSouth + 420, CANYON.zSouth - 260, z);
    const walls = smoothstep(CANYON.halfWidth + 300, CANYON.halfWidth, canyonDist);
    const floor = CANYON.floorY + 14 * Math.sin(z * 0.0016);
    h = lerp(h, Math.max(floor, h - 330), walls * along);
    const rim = smoothstep(CANYON.halfWidth + 520, CANYON.halfWidth + 190, canyonDist)
      * smoothstep(CANYON.halfWidth + 40, CANYON.halfWidth + 190, canyonDist);
    h += rim * along * 52;
  }
  const cityDist = dist2d(x, z, WORLD.city.x, WORLD.city.z);
  const cityBlend = smoothstep(WORLD.city.radius + 420, WORLD.city.radius - 60, cityDist);
  h = lerp(h, WORLD.city.elevation + 6 * fbm(x * 0.002, z * 0.002, 2), cityBlend);
  const rescueDist = dist2d(x, z, WORLD.rescue.x, WORLD.rescue.z);
  const rescueBlend = smoothstep(WORLD.rescue.radius + 330, WORLD.rescue.radius - 30, rescueDist);
  h = lerp(h, WORLD.rescue.elevation, rescueBlend);
  const rw = WORLD.runway;
  const alongRunway = Math.abs(z - rw.z);
  const acrossRunway = Math.abs(x - rw.x);
  const stripBlend = smoothstep(rw.length / 2 + 420, rw.length / 2 + 60, alongRunway)
    * smoothstep(330, 70, acrossRunway);
  h = lerp(h, rw.elevation, stripBlend);
  const apronBlend = smoothstep(210, 60, Math.abs(x - WORLD.apron.x))
    * smoothstep(260, 80, Math.abs(z - WORLD.apron.z));
  h = lerp(h, rw.elevation, apronBlend * 0.98);
  return h;
}
export function terrainNormal(x, z) {
  const e = 14;
  const hx = terrainHeight(x + e, z) - terrainHeight(x - e, z);
  const hz = terrainHeight(x, z + e) - terrainHeight(x, z - e);
  const inv = 1 / Math.sqrt(hx * hx + (2 * e) * (2 * e) + hz * hz);
  return { x: -hx * inv, y: 2 * e * inv, z: -hz * inv };
}
export function isWater(x, z) {
  const h = terrainHeight(x, z);
  if (h > RIVER_WATER_Y + 1.5) return false;
  if (Math.abs(x - riverCentreX(z)) < 95) return true;
  return dist2d(x, z, WORLD.lake.x, WORLD.lake.z) < WORLD.lake.radius;
}
export function waterLevelAt(x, z) {
  if (dist2d(x, z, WORLD.lake.x, WORLD.lake.z) < WORLD.lake.radius + 80) {
    return WORLD.lake.waterY;
  }
  return RIVER_WATER_Y;
}
export function onRunway(x, z) {
  const rw = WORLD.runway;
  return Math.abs(x - rw.x) <= rw.width / 2 && Math.abs(z - rw.z) <= rw.length / 2;
}
export function onDirtStrip(x, z) {
  const s = WORLD.dirtStrip;
  const dx = x - s.x;
  const dz = z - s.z;
  const along = dx * Math.sin(s.heading) - dz * Math.cos(s.heading);
  const across = dx * Math.cos(s.heading) + dz * Math.sin(s.heading);
  return Math.abs(along) <= s.length / 2 && Math.abs(across) <= s.width / 2;
}
export function inCity(x, z) {
  return dist2d(x, z, WORLD.city.x, WORLD.city.z) < WORLD.city.radius;
}
// ---------------------------------------------------------------------------
const BIOME = {
  deepWater: [16, 62, 88],
  shallowWater: [38, 110, 128],
  sand: [196, 172, 122],
  meadow: [92, 140, 62],
  dryGrass: [158, 148, 82],
  forest: [46, 96, 52],
  rock: [118, 104, 92],
  highRock: [138, 130, 124],
  snow: [238, 242, 248],
  cityGround: [104, 102, 108],
  canyonFloor: [176, 128, 84],
  canyonWall: [152, 96, 62],
};
const FIELD_COLOURS = [
  [104, 152, 66], [132, 164, 70], [188, 164, 84], [168, 138, 70],
  [86, 138, 74], [150, 170, 88], [196, 178, 96], [116, 146, 60],
];
export function groundColour(x, z, height, slopeY, light, time) {
  const riverDist = Math.abs(x - riverCentreX(z));
  const lakeDist = dist2d(x, z, WORLD.lake.x, WORLD.lake.z);
  const nearWater = riverDist < 120 || lakeDist < WORLD.lake.radius + 60;
  if (nearWater && height < RIVER_WATER_Y + 2.2) {
    const depth = clamp((RIVER_WATER_Y + 2.2 - height) / 9, 0, 1);
    let colour = mixColour(BIOME.shallowWater, BIOME.deepWater, depth);
    const glitter = valueNoise(x * 0.09 + time * 0.7, z * 0.09 - time * 0.45);
    if (glitter > 0.78) {
      colour = mixColour(colour, light.sun, (glitter - 0.78) * 2.4 * light.sunStrength);
    }
    return tint(colour, light);
  }
  let colour;
  const moisture = fbm(x * 0.0009 + 21.4, z * 0.0009 + 13.8, 3);
  const flatness = smoothstep(0.86, 0.985, slopeY);
  if (height < 17) {
    colour = mixColour(BIOME.sand, BIOME.meadow, smoothstep(10, 17, height));
  } else if (height < 210) {
    colour = ramp3(BIOME.meadow, BIOME.dryGrass, BIOME.forest,
      clamp(moisture * 1.15 - height / 520, 0, 1));
    if (flatness > 0.55 && height < 130 && riverDist > 240 && !inCity(x, z)) {
      const cellX = Math.floor(x / 310);
      const cellZ = Math.floor(z / 310);
      const pick = Math.floor(hash2(cellX, cellZ) * FIELD_COLOURS.length);
      const field = FIELD_COLOURS[pick];
      const fx = Math.abs(((x / 310) % 1 + 1) % 1 - 0.5);
      const fz = Math.abs(((z / 310) % 1 + 1) % 1 - 0.5);
      const edge = smoothstep(0.46, 0.5, Math.max(fx, fz));
      colour = mixColour(colour, field, 0.82 * flatness);
      colour = mixColour(colour, BIOME.forest, edge * 0.55);
    }
  } else if (height < 620) {
    colour = ramp3(BIOME.forest, BIOME.dryGrass, BIOME.rock,
      clamp((height - 210) / 410 + (moisture - 0.5) * 0.35, 0, 1));
  } else {
    colour = ramp3(BIOME.rock, BIOME.highRock, BIOME.snow,
      clamp((height - 620) / 780, 0, 1));
  }
  const steep = smoothstep(0.82, 0.55, slopeY);
  if (steep > 0) {
    const inCanyon = z > CANYON.zNorth && z < CANYON.zSouth
      && Math.abs(x - canyonCentreX(z)) < CANYON.halfWidth + 340;
    if (inCanyon) {
      const band = 0.5 + 0.5 * Math.sin(height * 0.11);
      const strata = mixColour(BIOME.canyonWall, BIOME.sand, band * 0.45);
      colour = mixColour(colour, strata, steep);
    } else {
      colour = mixColour(colour, height > 900 ? BIOME.snow : BIOME.rock, steep * 0.9);
    }
  }
  if (z > CANYON.zNorth && z < CANYON.zSouth) {
    const canyonDist = Math.abs(x - canyonCentreX(z));
    if (canyonDist < CANYON.halfWidth + 30 && height < CANYON.floorY + 46) {
      colour = mixColour(colour, BIOME.canyonFloor,
        smoothstep(CANYON.halfWidth + 30, CANYON.halfWidth - 40, canyonDist));
    }
  }
  const cityDist = dist2d(x, z, WORLD.city.x, WORLD.city.z);
  if (cityDist < WORLD.city.radius + 90) {
    const street = (Math.abs(((x / 118) % 1 + 1) % 1 - 0.5) > 0.44
      || Math.abs(((z / 118) % 1 + 1) % 1 - 0.5) > 0.44) ? 0.72 : 1;
    const cityColour = [
      BIOME.cityGround[0] * street,
      BIOME.cityGround[1] * street,
      BIOME.cityGround[2] * street,
    ];
    colour = mixColour(colour, cityColour,
      smoothstep(WORLD.city.radius + 90, WORLD.city.radius - 120, cityDist));
  }
  const fieldDist = Math.max(Math.abs(x) / 300, Math.abs(z) / 720);
  if (fieldDist < 1.25) {
    colour = mixColour(colour, [110, 158, 70], smoothstep(1.25, 0.7, fieldDist) * 0.65);
  }
  const rescueDist = dist2d(x, z, WORLD.rescue.x, WORLD.rescue.z);
  if (rescueDist < WORLD.rescue.radius + 60) {
    colour = mixColour(colour, [168, 158, 104],
      smoothstep(WORLD.rescue.radius + 60, WORLD.rescue.radius - 60, rescueDist) * 0.8);
  }
  return tint(colour, light);
}
function tint(colour, light) {
  return [
    colour[0] * light.ambient[0],
    colour[1] * light.ambient[1],
    colour[2] * light.ambient[2],
  ];
}
// ---------------------------------------------------------------------------
let buildingCache = null;
export function cityBuildings() {
  if (buildingCache) return buildingCache;
  const buildings = [];
  const block = 118;
  const c = WORLD.city;
  for (let gx = -6; gx <= 6; gx++) {
    for (let gz = -6; gz <= 6; gz++) {
      const bx = c.x + gx * block;
      const bz = c.z + gz * block;
      const centreDist = dist2d(bx, bz, c.x, c.z);
      if (centreDist > c.radius - 40) continue;
      if (gx === 0 || gz === 1) continue;
      const lots = 1 + Math.floor(hash2(gx * 3 + 40, gz * 3 - 17) * 3);
      for (let lot = 0; lot < lots; lot++) {
        const seedA = hash2(gx * 31 + lot * 7, gz * 31 - lot * 3);
        const seedB = hash2(gx * 17 - lot * 5, gz * 17 + lot * 11);
        const seedC = hash2(gx * 13 + lot, gz * 13 - lot);
        const x = bx + (seedA - 0.5) * 62;
        const z = bz + (seedB - 0.5) * 62;
        if (dist2d(x, z, c.x, c.z) > c.radius - 30) continue;
        const centrality = 1 - centreDist / c.radius;
        const tower = seedC > 0.93 && centrality > 0.45;
        const height = tower
          ? 120 + seedA * 70
          : 14 + Math.pow(seedC, 2.2) * (34 + centrality * 95);
        buildings.push({
          x, z,
          w: 22 + seedB * 30,
          d: 22 + seedA * 30,
          h: height,
          base: terrainHeight(x, z),
          tone: seedB,
          roofTone: seedC,
          tower,
          windowsSeed: Math.floor(seedA * 100000),
        });
      }
    }
  }
  buildingCache = buildings;
  return buildings;
}
export function airfieldBuildings() {
  const y = WORLD.runway.elevation;
  return [
    { x: 128, z: 300, w: 56, d: 34, h: 13, base: y, tone: 0.72, roofTone: 0.3, hangar: true },
    { x: 132, z: 228, w: 48, d: 30, h: 11, base: y, tone: 0.6, roofTone: 0.45, hangar: true },
    { x: 118, z: 150, w: 34, d: 24, h: 9, base: y, tone: 0.85, roofTone: 0.6, hangar: false },
    { x: 150, z: 96, w: 10, d: 10, h: 26, base: y, tone: 0.9, roofTone: 0.2, tower: true },
    { x: -118, z: -320, w: 40, d: 26, h: 10, base: y, tone: 0.55, roofTone: 0.5, hangar: true },
  ];
}
export function treeAt(cellX, cellZ) {
  const spacing = 86;
  const h1 = hash2(cellX, cellZ);
  if (h1 < 0.42) return null;
  const x = cellX * spacing + (hash2(cellX + 91, cellZ - 37) - 0.5) * 58;
  const z = cellZ * spacing + (hash2(cellX - 53, cellZ + 71) - 0.5) * 58;
  const y = terrainHeight(x, z);
  if (y < 15 || y > 560) return null;
  if (inCity(x, z)) return null;
  if (Math.abs(x) < 190 && Math.abs(z) < 760) return null; // airfield
  if (Math.abs(x - riverCentreX(z)) < 80) return null;
  if (dist2d(x, z, WORLD.lake.x, WORLD.lake.z) < WORLD.lake.radius + 30) return null;
  if (z > CANYON.zNorth && z < CANYON.zSouth
    && Math.abs(x - canyonCentreX(z)) < CANYON.halfWidth + 60) return null;
  if (dist2d(x, z, WORLD.rescue.x, WORLD.rescue.z) < WORLD.rescue.radius) return null;
  const moisture = fbm(x * 0.0009 + 21.4, z * 0.0009 + 13.8, 2);
  if (moisture < 0.34 && h1 < 0.78) return null;
  return {
    x, z, y,
    height: 11 + hash2(cellX + 7, cellZ + 13) * 13,
    tone: hash2(cellX - 19, cellZ + 29),
    pine: y > 190 || moisture > 0.55,
  };
}
export const PLACES = [
  { name: 'Amber Field', x: 0, z: 0 },
  { name: 'Lumen City', x: WORLD.city.x, z: WORLD.city.z },
  { name: 'Mirror Lake', x: WORLD.lake.x, z: WORLD.lake.z },
  { name: 'Ember Canyon', x: canyonCentreX(900), z: 900 },
  { name: 'Rescue Clearing', x: WORLD.rescue.x, z: WORLD.rescue.z },
  { name: 'North Beacon', x: WORLD.beacon.x, z: WORLD.beacon.z },
];
