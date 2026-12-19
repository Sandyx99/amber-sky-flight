// render.js — hand-written pseudo-3D pipeline on Canvas 2D: perspective
// camera, painter-sorted heightfield terrain, extruded city, billboard
// trees/clouds, striped runway with PAPI + approach lights, target rings,
// particles, rain and lightning under a gradient sky with sun/moon/stars.
// No library, no images: every pixel is plotted from terrain.js + weather.js.
import { clamp, lerp, hash2, ridged, colourString, mixColour, pulse, TAU } from './util.js';
import { WORLD, terrainHeight, groundColour, cityBuildings, airfieldBuildings, treeAt } from './terrain.js';
import { applyFog, fogAmount } from './weather.js';
import { drawAircraft } from './aircraft.js';
// Camera: heading 0 looks north (-Z), pitch up positive, roll banks horizon.
export function makeCamera(x, y, z, yaw, pitch, roll, fovDeg, width, height) {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  const fwd = { x: sy * cp, y: sp, z: -cy * cp };
  let right = { x: cy, y: 0, z: sy };
  let up = { x: right.y * fwd.z - right.z * fwd.y, y: right.z * fwd.x - right.x * fwd.z, z: right.x * fwd.y - right.y * fwd.x };
  const cr = Math.cos(roll), sr = Math.sin(roll);
  const rr = { x: right.x * cr + up.x * sr, y: right.y * cr + up.y * sr, z: right.z * cr + up.z * sr };
  up = { x: up.x * cr - right.x * sr, y: up.y * cr - right.y * sr, z: up.z * cr - right.z * sr };
  right = rr;
  return { x, y, z, yaw, pitch, roll, fwd, right, up, width, height,
    cx: width / 2, cy: height / 2, focal: (width / 2) / Math.tan(fovDeg * Math.PI / 360) };
}
export function project(cam, x, y, z) {
  const dx = x - cam.x, dy = y - cam.y, dz = z - cam.z;
  const depth = dx * cam.fwd.x + dy * cam.fwd.y + dz * cam.fwd.z;
  if (depth < 1.2) return null;
  const px = dx * cam.right.x + dy * cam.right.y + dz * cam.right.z;
  const py = dx * cam.up.x + dy * cam.up.y + dz * cam.up.z;
  return { x: cam.cx + px / depth * cam.focal, y: cam.cy - py / depth * cam.focal, depth, scale: cam.focal / depth };
}
function projectClamped(cam, x, y, z) {
  const dx = x - cam.x, dy = y - cam.y, dz = z - cam.z;
  const depth = Math.max(2.5, dx * cam.fwd.x + dy * cam.fwd.y + dz * cam.fwd.z);
  const px = dx * cam.right.x + dy * cam.right.y + dz * cam.right.z;
  const py = dx * cam.up.x + dy * cam.up.y + dz * cam.up.z;
  return { x: cam.cx + px / depth * cam.focal, y: cam.cy - py / depth * cam.focal, depth };
}
function polygon(ctx, pts) {
  ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath(); ctx.fill();
}
function onScreen(cam, p, m) {
  return p && p.x > -m && p.x < cam.width + m && p.y > -m && p.y < cam.height + m;
}
// --- Sky: gradient, stars, sun/moon with glow and lens ghosts, ridges ---
function drawSky(ctx, cam, rig, time) {
  const g = ctx.createLinearGradient(0, 0, 0, cam.height);
  g.addColorStop(0, colourString(rig.skyTop)); g.addColorStop(0.42, colourString(rig.skyMid));
  g.addColorStop(0.68, colourString(rig.horizon));
  g.addColorStop(1, colourString(mixColour(rig.horizon, rig.fog, 0.55)));
  ctx.fillStyle = g; ctx.fillRect(0, 0, cam.width, cam.height);
  if (rig.stars > 0.02) {
    ctx.fillStyle = '#fff';
    for (let i = 0; i < 340; i++) {
      const az = hash2(i, 7717) * TAU, el = 0.06 + Math.pow(hash2(i, 3313), 1.4) * 1.35;
      const p = project(cam, cam.x + Math.sin(az) * Math.cos(el) * 9000,
        cam.y + Math.sin(el) * 9000, cam.z - Math.cos(az) * Math.cos(el) * 9000);
      if (!onScreen(cam, p, 4)) continue;
      ctx.globalAlpha = rig.stars * (0.65 + 0.35 * Math.sin(time * (1.5 + hash2(i, 99) * 3) + i))
        * (0.35 + hash2(i, 55) * 0.65);
      const s = hash2(i, 1234) > 0.92 ? 2 : 1.2;
      ctx.fillRect(p.x, p.y, s, s);
    }
    ctx.globalAlpha = 1;
  }
  const sun = rig.sunDir;
  const sp = project(cam, cam.x + sun.x * 9000, cam.y + sun.y * 9000, cam.z + sun.z * 9000);
  if (sp && onScreen(cam, sp, cam.width * 0.7)) {
    const day = sun.isDay, glowR = cam.height * (day ? 0.85 : 0.34);
    const glow = ctx.createRadialGradient(sp.x, sp.y, 0, sp.x, sp.y, glowR);
    glow.addColorStop(0, colourString(rig.sun, day ? 0.75 : 0.4));
    glow.addColorStop(0.16, colourString(rig.sun, day ? 0.34 : 0.16));
    glow.addColorStop(0.5, colourString(rig.sun, 0.1)); glow.addColorStop(1, colourString(rig.sun, 0));
    ctx.fillStyle = glow; ctx.fillRect(sp.x - glowR, sp.y - glowR, glowR * 2, glowR * 2);
    const dr = cam.height * (day ? 0.045 : 0.032);
    const disc = ctx.createRadialGradient(sp.x - dr * 0.3, sp.y - dr * 0.3, 0, sp.x, sp.y, dr);
    disc.addColorStop(0, '#fffdf4'); disc.addColorStop(0.75, colourString(rig.sun));
    disc.addColorStop(1, colourString(rig.sun, 0.9));
    ctx.fillStyle = disc; ctx.beginPath(); ctx.arc(sp.x, sp.y, dr, 0, TAU); ctx.fill();
    if (!day) {
      ctx.fillStyle = colourString(rig.skyMid, 0.55);
      ctx.beginPath(); ctx.arc(sp.x + dr * 0.42, sp.y - dr * 0.18, dr * 0.82, 0, TAU); ctx.fill();
    }
    if (day && rig.sunStrength > 0.35) for (let i = 1; i <= 3; i++) {
      const gx = lerp(sp.x, cam.cx, i * 0.32), gy = lerp(sp.y, cam.cy, i * 0.32), gr = cam.height * 0.05 * i;
      const ghost = ctx.createRadialGradient(gx, gy, 0, gx, gy, gr);
      ghost.addColorStop(0, colourString(rig.sun, 0.1)); ghost.addColorStop(1, colourString(rig.sun, 0));
      ctx.fillStyle = ghost; ctx.beginPath(); ctx.arc(gx, gy, gr, 0, TAU); ctx.fill();
    }
  }
}
function drawRidgeLayer(ctx, cam, rig, radius, baseH, peakH, seed, tintMix) {
  const pts = [];
  for (let i = 0; i <= 72; i++) {
    const az = i / 72 * TAU, nx = Math.sin(az), nz = -Math.cos(az);
    const y = baseH + Math.pow(ridged(nx * 2.6 + seed, nz * 2.6 - seed, 3), 1.6) * peakH;
    pts.push(projectClamped(cam, cam.x + nx * radius, y, cam.z + nz * radius));
  }
  ctx.fillStyle = colourString(mixColour(rig.fog, rig.skyMid, tintMix));
  let run = [];
  const flush = () => {
    if (run.length > 1) {
      ctx.beginPath(); ctx.moveTo(run[0].x, run[0].y);
      for (const p of run) ctx.lineTo(p.x, p.y);
      ctx.lineTo(run[run.length - 1].x, cam.height + 40); ctx.lineTo(run[0].x, cam.height + 40);
      ctx.closePath(); ctx.fill();
    }
    run = [];
  };
  for (const p of pts) {
    if (p.x > -cam.width && p.x < cam.width * 2 && p.depth > 10) run.push(p); else flush();
  }
  flush();
}
function drawFarGround(ctx, cam, rig) {
  const pts = [];
  for (let i = 0; i < 40; i++) {
    const az = i / 40 * TAU;
    pts.push(projectClamped(cam, cam.x + Math.sin(az) * 8800, 14, cam.z - Math.cos(az) * 8800));
  }
  ctx.fillStyle = colourString(mixColour(rig.fog, rig.horizon, 0.25));
  polygon(ctx, pts);
}
// --- Terrain mesh: snapped grid, cell grows with altitude, painter-sorted ---
function drawTerrain(ctx, cam, rig, time, quality) {
  const cell = clamp(42 + Math.max(0, cam.y - 24) * 0.15, 42, 230);
  const half = quality === 'low' ? 32 : 42, n = half * 2 + 1;
  const cx = Math.round(cam.x / cell) * cell, cz = Math.round(cam.z / cell) * cell;
  const heights = new Float32Array(n * n), proj = new Array(n * n);
  for (let iz = 0; iz < n; iz++) for (let ix = 0; ix < n; ix++) {
    const wx = cx + (ix - half) * cell, wz = cz + (iz - half) * cell;
    const h = terrainHeight(wx, wz);
    heights[iz * n + ix] = h; proj[iz * n + ix] = projectClamped(cam, wx, h, wz);
  }
  const quads = [];
  for (let iz = 0; iz < n - 1; iz++) for (let ix = 0; ix < n - 1; ix++) {
    const a = iz * n + ix, b = a + 1, c = a + n, d = c + 1;
    const pa = proj[a], pb = proj[b], pc = proj[c], pd = proj[d];
    const depth = (pa.depth + pb.depth + pc.depth + pd.depth) / 4;
    if (depth < 3) continue;
    if (Math.max(pa.x, pb.x, pc.x, pd.x) < -30 || Math.min(pa.x, pb.x, pc.x, pd.x) > cam.width + 30
      || Math.max(pa.y, pb.y, pc.y, pd.y) < -30 || Math.min(pa.y, pb.y, pc.y, pd.y) > cam.height + 30) continue;
    quads.push({ ix, iz, a, b, c, d, depth });
  }
  quads.sort((p, q) => q.depth - p.depth);
  const sun = rig.sunDir;
  for (const q of quads) {
    const wx = cx + (q.ix - half + 0.5) * cell, wz = cz + (q.iz - half + 0.5) * cell;
    const hA = heights[q.a], hB = heights[q.b], hC = heights[q.c], hD = heights[q.d];
    const dhx = ((hB + hD) - (hA + hC)) / (2 * cell), dhz = ((hC + hD) - (hA + hB)) / (2 * cell);
    const inv = 1 / Math.sqrt(dhx * dhx + 1 + dhz * dhz);
    const ny = inv, diffuse = clamp(-dhx * inv * sun.x + ny * sun.y - dhz * inv * sun.z, 0, 1);
    let colour = groundColour(wx, wz, (hA + hB + hC + hD) / 4, ny, rig, time);
    const shade = 0.68 + diffuse * 0.55 * rig.sunStrength;
    colour = [colour[0] * shade, colour[1] * shade, colour[2] * shade];
    if (rig.sunStrength > 0.5 && diffuse > 0.55) colour = mixColour(colour, rig.sun, (diffuse - 0.55) * 0.16);
    ctx.fillStyle = colourString(applyFog(colour, q.depth, rig));
    ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(proj[q.a].x, proj[q.a].y); ctx.lineTo(proj[q.b].x, proj[q.b].y);
    ctx.lineTo(proj[q.d].x, proj[q.d].y); ctx.lineTo(proj[q.c].x, proj[q.c].y);
    ctx.closePath(); ctx.fill(); ctx.stroke();
  }
}
// --- Runway, lights, windsock, rescue site, cargo target, beacon ---
function groundQuad(ctx, cam, corners, colour) {
  const pts = corners.map(([x, y, z]) => projectClamped(cam, x, y, z));
  if (pts.every((p) => p.depth < 3)) return;
  ctx.fillStyle = colour; polygon(ctx, pts);
}
function lightDot(ctx, cam, x, y, z, colour, radius, strength) {
  const p = project(cam, x, y, z);
  if (!onScreen(cam, p, 60)) return;
  const r = clamp(radius * p.scale, 1.1, 15);
  const glow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 3.4);
  glow.addColorStop(0, colourString(colour, 0.95 * strength));
  glow.addColorStop(0.4, colourString(colour, 0.4 * strength));
  glow.addColorStop(1, colourString(colour, 0));
  ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(p.x, p.y, r * 3.4, 0, TAU); ctx.fill();
  ctx.fillStyle = colourString(colour, strength);
  ctx.beginPath(); ctx.arc(p.x, p.y, r * 0.55, 0, TAU); ctx.fill();
}
function drawRunway(ctx, cam, rig, time, flight) {
  const rw = WORLD.runway, y = rw.elevation + 0.35, halfW = rw.width / 2;
  const asphalt = colourString(applyFog([52, 54, 60].map((v, i) => v * (0.35 + rig.ambient[i] * 0.85)), 700, rig));
  for (let z = rw.farEndZ; z < rw.thresholdZ; z += 60)
    groundQuad(ctx, cam, [[-halfW, y, z], [halfW, y, z], [halfW, y, z + 60], [-halfW, y, z + 60]], asphalt);
  const ap = WORLD.apron;
  groundQuad(ctx, cam, [[ap.x - ap.width / 2, y, ap.z - ap.depth / 2], [ap.x + ap.width / 2, y, ap.z - ap.depth / 2],
    [ap.x + ap.width / 2, y, ap.z + ap.depth / 2], [ap.x - ap.width / 2, y, ap.z + ap.depth / 2]],
    colourString(applyFog([88, 88, 94], 600, rig)));
  groundQuad(ctx, cam, [[halfW, y, 170], [ap.x - ap.width / 2, y, 170],
    [ap.x - ap.width / 2, y, 215], [halfW, y, 215]], colourString(applyFog([70, 70, 76], 600, rig)));
  const white = colourString(applyFog([238, 240, 242].map((v, i) => v * (0.3 + rig.ambient[i] * 0.9)), 500, rig));
  for (const side of [-1, 1])
    groundQuad(ctx, cam, [[side * (halfW - 1.6), y + 0.05, rw.farEndZ + 8], [side * (halfW - 0.7), y + 0.05, rw.farEndZ + 8],
      [side * (halfW - 0.7), y + 0.05, rw.thresholdZ - 8], [side * (halfW - 1.6), y + 0.05, rw.thresholdZ - 8]], white);
  for (const endZ of [rw.thresholdZ - 26, rw.farEndZ + 26])
    for (let i = 0; i < 8; i++) {
      const x = -halfW + 4 + i * ((rw.width - 8) / 8);
      groundQuad(ctx, cam, [[x, y + 0.06, endZ - 15], [x + 2.6, y + 0.06, endZ - 15],
        [x + 2.6, y + 0.06, endZ + 15], [x, y + 0.06, endZ + 15]], white);
    }
  for (let z = rw.farEndZ + 70; z < rw.thresholdZ - 90; z += 62)
    groundQuad(ctx, cam, [[-0.8, y + 0.06, z], [0.8, y + 0.06, z], [0.8, y + 0.06, z + 34], [-0.8, y + 0.06, z + 34]], white);
  for (const side of [-1, 1]) for (let i = 0; i < 3; i++) {
    const z = rw.thresholdZ - 150 - i * 62;
    groundQuad(ctx, cam, [[side * 7 - 1.6, y + 0.06, z - 22], [side * 7 + 1.6, y + 0.06, z - 22],
      [side * 7 + 1.6, y + 0.06, z + 22], [side * 7 - 1.6, y + 0.06, z + 22]], white);
  }
  const num = project(cam, 0, y + 0.1, rw.thresholdZ - 78);
  if (num && num.depth < 1600) {
    ctx.save(); ctx.translate(num.x, num.y);
    ctx.scale(1, clamp(140 / num.depth, 0.12, 1) * 0.62);
    ctx.fillStyle = white;
    ctx.font = '800 ' + Math.round(clamp(num.scale * 17, 8, 120)) + 'px Arial, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(rw.name, 0, 0); ctx.restore();
  }
  groundQuad(ctx, cam, [[halfW, y + 0.06, 191], [ap.x, y + 0.06, 191], [ap.x, y + 0.06, 194], [halfW, y + 0.06, 194]],
    colourString(applyFog([240, 196, 70], 500, rig)));
  drawRunwayLights(ctx, cam, rig, time, flight);
  drawWindsock(ctx, cam, rig, time);
}
function drawRunwayLights(ctx, cam, rig, time, flight) {
  const rw = WORLD.runway, lamp = 0.25 + rig.lamps * 0.75, halfW = rw.width / 2;
  for (let z = rw.farEndZ; z <= rw.thresholdZ; z += 75) {
    lightDot(ctx, cam, -halfW - 3, rw.elevation + 1.2, z, [255, 226, 170], 0.55, lamp);
    lightDot(ctx, cam, halfW + 3, rw.elevation + 1.2, z, [255, 226, 170], 0.55, lamp);
  }
  for (let i = -2; i <= 2; i++) {
    lightDot(ctx, cam, i * 9, rw.elevation + 1.1, rw.thresholdZ + 2, [64, 255, 140], 0.6, lamp);
    lightDot(ctx, cam, i * 9, rw.elevation + 1.1, rw.farEndZ - 2, [255, 70, 60], 0.6, lamp);
  }
  // PAPI split from the player's true glide angle: honest guidance.
  const papiZ = rw.thresholdZ - 190;
  let reds = 2;
  if (flight) {
    const angle = Math.atan2(flight.y - rw.elevation, Math.max(60, flight.z - papiZ));
    const ideal = 3.2 * Math.PI / 180;
    reds = angle > ideal + 0.022 ? 0 : angle > ideal + 0.007 ? 1 : angle < ideal - 0.022 ? 4 : angle < ideal - 0.007 ? 3 : 2;
  }
  for (let i = 0; i < 4; i++)
    lightDot(ctx, cam, -halfW - 13 - i * 4.5, rw.elevation + 1.4, papiZ,
      i < reds ? [255, 60, 50] : [255, 250, 238], 0.85, 0.45 + rig.lamps * 0.55);
  for (let i = 0; i < 9; i++) { // approach sequencer "rabbit"
    const z = rw.thresholdZ + 70 + i * 62;
    const flash = (time * 2.1 - i * 0.16) % 1 < 0.14 ? 1 : 0.32;
    lightDot(ctx, cam, 0, rw.elevation + 1.6, z, [255, 244, 214], 0.7, lamp * flash);
    if (i % 3 === 0) {
      lightDot(ctx, cam, -7, rw.elevation + 1.4, z, [255, 244, 214], 0.5, lamp * 0.8);
      lightDot(ctx, cam, 7, rw.elevation + 1.4, z, [255, 244, 214], 0.5, lamp * 0.8);
    }
  }
}
function drawWindsock(ctx, cam, rig, time) {
  const x = -72, z = 330, baseY = WORLD.runway.elevation;
  const top = project(cam, x, baseY + 9, z), bottom = project(cam, x, baseY, z);
  if (!top || !bottom || top.depth > 2200) return;
  ctx.strokeStyle = 'rgba(230,234,240,0.9)'; ctx.lineWidth = Math.max(1, top.scale * 0.35);
  ctx.beginPath(); ctx.moveTo(bottom.x, bottom.y); ctx.lineTo(top.x, top.y); ctx.stroke();
  const wind = rig.weather;
  const tip = project(cam, x + Math.sin(wind.windFrom + Math.PI) * 6.5,
    baseY + 9 - clamp(1 - wind.windSpeed / 16, 0.08, 0.8) * 3.4 + Math.sin(time * 3.2) * 0.2,
    z - Math.cos(wind.windFrom + Math.PI) * 6.5);
  if (!tip) return;
  for (let i = 0; i < 4; i++) {
    const t0 = i / 4, t1 = (i + 1) / 4;
    const w0 = (1 - t0 * 0.55) * clamp(top.scale * 1.5, 1.5, 9);
    const w1 = (1 - t1 * 0.55) * clamp(top.scale * 1.5, 1.5, 9);
    ctx.fillStyle = i % 2 === 0 ? '#f07828' : '#f4f0e8';
    ctx.beginPath();
    ctx.moveTo(lerp(top.x, tip.x, t0), lerp(top.y, tip.y, t0) - w0 / 2);
    ctx.lineTo(lerp(top.x, tip.x, t1), lerp(top.y, tip.y, t1) - w1 / 2);
    ctx.lineTo(lerp(top.x, tip.x, t1), lerp(top.y, tip.y, t1) + w1 / 2);
    ctx.lineTo(lerp(top.x, tip.x, t0), lerp(top.y, tip.y, t0) + w0 / 2);
    ctx.closePath(); ctx.fill();
  }
}
function drawRescueSite(ctx, cam, rig, time) {
  const s = WORLD.dirtStrip, y = WORLD.rescue.elevation + 0.3;
  const along = { x: Math.sin(s.heading), z: -Math.cos(s.heading) };
  const across = { x: Math.cos(s.heading), z: Math.sin(s.heading) };
  const corner = (a, b) => [s.x + along.x * a + across.x * b, y, s.z + along.z * a + across.z * b];
  groundQuad(ctx, cam, [corner(-s.length / 2, -s.width / 2), corner(-s.length / 2, s.width / 2),
    corner(s.length / 2, s.width / 2), corner(s.length / 2, -s.width / 2)],
    colourString(applyFog([168, 138, 96], 700, rig)));
  for (let a = -s.length / 2; a <= s.length / 2; a += 47) for (const side of [-1, 1]) {
    const [mx, , mz] = corner(a, side * (s.width / 2 + 2));
    lightDot(ctx, cam, mx, y + 0.8, mz, [255, 250, 240], 0.5, 0.5 + rig.lamps * 0.5);
  }
  const tentX = s.x + 52, tentZ = s.z + 34, tentBase = terrainHeight(tentX, tentZ);
  const tent = project(cam, tentX, tentBase, tentZ);
  if (tent && tent.depth < 2600) {
    const sc = clamp(tent.scale, 0.02, 3);
    ctx.fillStyle = colourString(applyFog([238, 236, 230], tent.depth, rig));
    ctx.beginPath(); ctx.moveTo(tent.x - 7 * sc, tent.y); ctx.lineTo(tent.x, tent.y - 6 * sc);
    ctx.lineTo(tent.x + 7 * sc, tent.y); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#d23b2e';
    ctx.fillRect(tent.x - 0.7 * sc, tent.y - 4.6 * sc, 1.4 * sc, 3.4 * sc);
    ctx.fillRect(tent.x - 1.9 * sc, tent.y - 3.6 * sc, 3.8 * sc, 1.4 * sc);
  }
  lightDot(ctx, cam, tentX, tentBase + 9, tentZ, [255, 90, 70], 1.1, pulse(time, 4.4) > 0.86 ? 1 : 0.18);
}
function drawCargoTarget(ctx, cam, rig, time, active) {
  const t = WORLD.cargoTarget, y = terrainHeight(t.x, t.z) + 0.4;
  const centre = project(cam, t.x, y, t.z);
  if (!centre || centre.depth > 4200) return;
  for (const [radius, colour] of [[t.radius, [244, 240, 230]], [t.radius * 0.62, [214, 84, 44]], [t.radius * 0.3, [244, 240, 230]]]) {
    const pts = [];
    for (let i = 0; i <= 28; i++) {
      const a = i / 28 * TAU, px = t.x + Math.cos(a) * radius, pz = t.z + Math.sin(a) * radius;
      pts.push(projectClamped(cam, px, terrainHeight(px, pz) + 0.5, pz));
    }
    ctx.fillStyle = colourString(applyFog(colour, centre.depth, rig), active ? 0.92 : 0.55);
    polygon(ctx, pts);
  }
  const wind = rig.weather;
  const driftX = Math.sin(wind.windFrom + Math.PI) * wind.windSpeed * 0.55;
  const driftZ = -Math.cos(wind.windFrom + Math.PI) * wind.windSpeed * 0.55;
  for (let i = 0; i < 7; i++) {
    const rise = i * 7 + (time * 5 + i * 3) % 7;
    const p = project(cam, t.x + driftX * rise * 0.12, y + 2 + rise, t.z + driftZ * rise * 0.12);
    if (!p) continue;
    const r = clamp(p.scale * (2.2 + rise * 0.16), 2, 42);
    const smoke = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
    const alpha = (active ? 0.34 : 0.16) * (1 - i / 8);
    smoke.addColorStop(0, 'rgba(245,120,60,' + alpha.toFixed(3) + ')');
    smoke.addColorStop(1, 'rgba(245,120,60,0)');
    ctx.fillStyle = smoke; ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, TAU); ctx.fill();
  }
}
function drawBeacon(ctx, cam, rig, time) {
  const { x, z } = WORLD.beacon, baseY = terrainHeight(x, z);
  const top = project(cam, x, baseY + 46, z), bottom = project(cam, x, baseY, z);
  if (!top || !bottom || top.depth > 5200) return;
  ctx.strokeStyle = colourString(applyFog([70, 74, 84], top.depth, rig));
  ctx.lineWidth = clamp(top.scale * 1.4, 1, 5);
  ctx.beginPath();
  ctx.moveTo(bottom.x - 6 * top.scale, bottom.y); ctx.lineTo(top.x, top.y);
  ctx.lineTo(bottom.x + 6 * top.scale, bottom.y);
  ctx.moveTo(lerp(bottom.x - 6 * top.scale, top.x, 0.5), lerp(bottom.y, top.y, 0.5));
  ctx.lineTo(lerp(bottom.x + 6 * top.scale, top.x, 0.5), lerp(bottom.y, top.y, 0.5));
  ctx.stroke();
  lightDot(ctx, cam, x, baseY + 48, z, [140, 255, 190], 1.6, 0.35 + pulse(time, 1.9) * 0.65);
}
// --- Buildings (extruded boxes, lit windows) and trees (billboards) ---
function drawBuilding(ctx, cam, rig, b, time) {
  const hw = b.w / 2, hd = b.d / 2;
  const corners = [[b.x - hw, b.z - hd], [b.x + hw, b.z - hd], [b.x + hw, b.z + hd], [b.x - hw, b.z + hd]];
  const top = corners.map(([cx, cz]) => projectClamped(cam, cx, b.base + b.h, cz));
  const bottom = corners.map(([cx, cz]) => projectClamped(cam, cx, b.base - 2, cz));
  const depth = top.reduce((sum, p) => sum + p.depth, 0) / 4;
  if (depth < 4) return;
  const wall = (b.hangar ? mixColour([150, 152, 158], [104, 116, 128], b.tone)
    : mixColour([176, 168, 158], [110, 118, 136], b.tone)).map((v, i) => v * (0.32 + rig.ambient[i] * 0.88));
  const roof = (b.hangar ? [96, 74, 62] : mixColour([84, 80, 88], [60, 62, 74], b.roofTone))
    .map((v, i) => v * (0.32 + rig.ambient[i] * 0.9));
  const sun = rig.sunDir, normals = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  for (let face = 0; face < 4; face++) {
    const a = face, c = (face + 1) % 4, [nx, nz] = normals[face];
    if (nx * (cam.x - b.x) + nz * (cam.z - b.z) <= 0) continue;
    const shade = 0.55 + clamp(nx * sun.x + nz * sun.z, 0, 1) * 0.55 * rig.sunStrength;
    ctx.fillStyle = colourString(applyFog(wall.map((v) => v * shade), depth, rig));
    polygon(ctx, [bottom[a], bottom[c], top[c], top[a]]);
    drawWindows(ctx, cam, rig, b, face, bottom[a], bottom[c], top[c], top[a], depth);
  }
  ctx.fillStyle = colourString(applyFog(roof, depth, rig));
  polygon(ctx, top);
  if (b.tower) lightDot(ctx, cam, b.x, b.base + b.h + 3, b.z, [255, 64, 54], 0.9,
    (pulse(time + b.x * 0.01, 2.6) > 0.72 ? 1 : 0.15) * (0.35 + rig.lamps * 0.65));
}
function drawWindows(ctx, cam, rig, b, face, bl, br, tr, tl, depth) {
  if (b.hangar || depth > 2100) return;
  const cols = clamp(Math.floor((face % 2 === 0 ? b.w : b.d) / 7), 2, 9);
  const rows = clamp(Math.floor(b.h / 6.5), 1, 16), seed = b.windowsSeed || 7;
  const size = clamp(cam.focal / depth * 1.7, 0.7, 5.5);
  for (let row = 0; row < rows; row++) for (let col = 0; col < cols; col++) {
    const u = (col + 0.5) / cols, v = (row + 0.62) / rows;
    const px = lerp(lerp(bl.x, br.x, u), lerp(tl.x, tr.x, u), v);
    const py = lerp(lerp(bl.y, br.y, u), lerp(tl.y, tr.y, u), v);
    const h = hash2(seed + face * 131 + col * 17, row * 29 + seed);
    if (rig.lamps > 0.18 && h < 0.62) {
      ctx.fillStyle = colourString(h < 0.4 ? [255, 205, 130] : [196, 226, 255], rig.lamps * (0.55 + h * 0.6));
      ctx.fillRect(px - size / 2, py - size * 0.7, size, size * 1.4);
    } else if (rig.lamps <= 0.18) {
      ctx.fillStyle = h > 0.86 ? 'rgba(190,220,245,0.75)' : 'rgba(34,48,66,0.72)';
      ctx.fillRect(px - size / 2, py - size * 0.7, size, size * 1.4);
    }
  }
}
function drawTree(ctx, cam, rig, tree) {
  const base = project(cam, tree.x, tree.y, tree.z);
  if (!base || !onScreen(cam, base, 80)) return;
  const top = project(cam, tree.x, tree.y + tree.height, tree.z);
  if (!top) return;
  const width = clamp(base.scale * tree.height * 0.34, 1, 64);
  const fogged = (c) => colourString(applyFog(c.map((v, i) => v * (0.3 + rig.ambient[i] * 0.92)), base.depth, rig));
  ctx.strokeStyle = fogged([84, 62, 44]); ctx.lineWidth = clamp(base.scale * 0.5, 0.7, 4);
  ctx.beginPath(); ctx.moveTo(base.x, base.y);
  ctx.lineTo(lerp(base.x, top.x, 0.3), lerp(base.y, top.y, 0.3)); ctx.stroke();
  if (tree.pine) {
    const greens = [[34, 84, 46], [42, 98, 52], [28, 72, 44]];
    for (let tier = 0; tier < 3; tier++) {
      const t0 = 0.22 + tier * 0.26, tw = width * (1 - tier * 0.27);
      const yBase = lerp(base.y, top.y, t0), yTip = lerp(base.y, top.y, t0 + 0.34);
      const xMid = lerp(base.x, top.x, t0 + 0.17);
      ctx.fillStyle = fogged(greens[(tier + Math.floor(tree.tone * 3)) % 3]);
      ctx.beginPath(); ctx.moveTo(xMid - tw / 2, yBase); ctx.lineTo(xMid, yTip);
      ctx.lineTo(xMid + tw / 2, yBase); ctx.closePath(); ctx.fill();
    }
  } else {
    const canopy = mixColour([62, 122, 54], [128, 150, 62], tree.tone);
    const cy = lerp(base.y, top.y, 0.68), cx = lerp(base.x, top.x, 0.68), r = width * 0.52;
    ctx.fillStyle = fogged(canopy.map((v) => v * 0.72));
    ctx.beginPath(); ctx.ellipse(cx, cy + r * 0.16, r, r * 0.82, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = fogged(canopy);
    ctx.beginPath(); ctx.ellipse(cx - r * 0.14, cy - r * 0.1, r * 0.86, r * 0.72, 0, 0, TAU); ctx.fill();
    if (rig.sunStrength > 0.4) {
      ctx.fillStyle = colourString(mixColour(canopy, rig.sun, 0.4), 0.5);
      ctx.beginPath(); ctx.ellipse(cx - r * 0.34, cy - r * 0.3, r * 0.42, r * 0.3, -0.5, 0, TAU); ctx.fill();
    }
  }
}
function drawCityLights(ctx, cam, rig) {
  if (rig.lamps < 0.12) return;
  const city = WORLD.city;
  for (let gx = -6; gx <= 6; gx++) for (let gz = -6; gz <= 6; gz++) {
    const x = city.x + gx * 118, z = city.z + gz * 118;
    if (Math.hypot(x - city.x, z - city.z) > city.radius) continue;
    lightDot(ctx, cam, x, terrainHeight(x, z) + 7, z, [255, 196, 120], 0.8, rig.lamps * 0.85);
  }
}
// --- Clouds: pre-rendered soft sprite, tinted offscreen per hour ---
let cloudSprite = null, tintedCache = { key: '', canvas: null };
function getCloudSprite() {
  if (cloudSprite) return cloudSprite;
  const canvas = document.createElement('canvas');
  canvas.width = 256; canvas.height = 128;
  const ctx = canvas.getContext('2d');
  for (const [px, py, pr] of [[0.5, 0.58, 0.3], [0.32, 0.62, 0.22], [0.68, 0.6, 0.24],
    [0.42, 0.46, 0.2], [0.6, 0.44, 0.18], [0.2, 0.68, 0.15], [0.82, 0.68, 0.16]]) {
    const g = ctx.createRadialGradient(px * 256, py * 128, 0, px * 256, py * 128, pr * 256);
    g.addColorStop(0, 'rgba(255,255,255,0.85)'); g.addColorStop(0.55, 'rgba(255,255,255,0.42)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(px * 256, py * 128, pr * 256, pr * 256 * 0.62, 0, 0, TAU); ctx.fill();
  }
  cloudSprite = canvas;
  return canvas;
}
function tintedCloudSprite(tint) {
  const key = tint.map((v) => Math.round(v / 14)).join(':');
  if (tintedCache.key === key && tintedCache.canvas) return tintedCache.canvas;
  const sprite = getCloudSprite();
  const canvas = document.createElement('canvas');
  canvas.width = sprite.width; canvas.height = sprite.height;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(sprite, 0, 0);
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = colourString(tint); ctx.fillRect(0, 0, canvas.width, canvas.height);
  tintedCache = { key, canvas };
  return canvas;
}
function drawClouds(ctx, cam, rig, time) {
  const cover = rig.weather.cloudCover, drift = time * (2 + rig.weather.windSpeed * 0.7);
  const spacing = 1150, clouds = [];
  const bcx = Math.floor((cam.x - drift) / spacing), bcz = Math.floor(cam.z / spacing);
  for (let gx = bcx - 4; gx <= bcx + 4; gx++) for (let gz = bcz - 4; gz <= bcz + 4; gz++) {
    const h = hash2(gx * 3 + 11, gz * 3 - 7);
    if (h > cover) continue;
    const x = gx * spacing + drift + hash2(gx, gz) * 700;
    const z = gz * spacing + hash2(gx + 40, gz - 23) * 700;
    const y = rig.weather.rain > 0.5 ? 620 + h * 180 : 780 + h * 420;
    const p = project(cam, x, y, z);
    if (p && onScreen(cam, p, cam.width * 0.6)) clouds.push({ p, size: 620 + h * 760 });
  }
  clouds.sort((a, b) => b.p.depth - a.p.depth);
  for (const cloud of clouds) {
    const width = cloud.size * cloud.p.scale;
    if (width < 24) continue;
    const tint = mixColour(rig.cloud, rig.fog, fogAmount(cloud.p.depth, rig) * 0.55);
    ctx.save();
    ctx.globalAlpha = clamp(0.42 + cover * 0.4, 0, 0.9) * clamp(1.25 - cloud.p.depth / 9000, 0.25, 1);
    ctx.drawImage(tintedCloudSprite(tint), cloud.p.x - width / 2, cloud.p.y - width / 4, width, width / 2);
    ctx.restore();
  }
}
// --- Rings, cargo crate, shadow, particles, rain, lightning ---
function drawRing(ctx, cam, rig, ring, state, time) {
  const centre = project(cam, ring.x, ring.y, ring.z);
  if (!centre || centre.depth > 5200 || centre.depth < ring.radius * 1.15) return;
  const right = { x: Math.cos(ring.heading), z: Math.sin(ring.heading) };
  const pts = [];
  for (let i = 0; i <= 36; i++) {
    const a = i / 36 * TAU;
    pts.push(projectClamped(cam, ring.x + right.x * Math.cos(a) * ring.radius,
      ring.y + Math.sin(a) * ring.radius, ring.z + right.z * Math.cos(a) * ring.radius));
  }
  const base = state === 'next' ? [255, 186, 64] : state === 'done' ? [92, 220, 130] : [170, 205, 235];
  const pulseAmt = state === 'next' ? 0.75 + pulse(time, 4.6) * 0.45 : 1;
  const alpha = state === 'done' ? 0.4 : state === 'waiting' ? 0.55 : 0.98;
  const fogged = applyFog(base, centre.depth, rig);
  for (const [ws, pa] of [[3.4, 0.16], [1.7, 0.4], [1, 1]]) {
    ctx.strokeStyle = colourString(fogged, alpha * pa * pulseAmt);
    ctx.lineWidth = clamp(centre.scale * 1.5 * ws, 1, 26); ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y);
    for (const p of pts) ctx.lineTo(p.x, p.y);
    ctx.stroke();
  }
  ctx.strokeStyle = colourString([255, 252, 246], alpha * 0.85);
  ctx.lineWidth = clamp(centre.scale * 1.5, 1, 16);
  for (let i = 0; i < 36; i += 4) {
    ctx.beginPath(); ctx.moveTo(pts[i].x, pts[i].y);
    ctx.lineTo(pts[i + 1].x, pts[i + 1].y); ctx.lineTo(pts[i + 2].x, pts[i + 2].y); ctx.stroke();
  }
  if (state === 'next') {
    const foot = project(cam, ring.x, terrainHeight(ring.x, ring.z), ring.z);
    if (foot) {
      const g = ctx.createLinearGradient(foot.x, foot.y, centre.x, centre.y);
      g.addColorStop(0, colourString(base, 0)); g.addColorStop(1, colourString(base, 0.4 * pulseAmt));
      ctx.strokeStyle = g; ctx.lineWidth = clamp(centre.scale * 3.2, 1.5, 22);
      ctx.beginPath(); ctx.moveTo(foot.x, foot.y); ctx.lineTo(centre.x, centre.y); ctx.stroke();
    }
    lightDot(ctx, cam, ring.x, ring.y, ring.z, base, 1.4, pulseAmt);
  }
}
function drawCargoCrate(ctx, cam, rig, body) {
  const p = project(cam, body.x, body.y, body.z);
  if (!p || !onScreen(cam, p, 80)) return;
  const s = clamp(p.scale, 0.03, 2.4);
  ctx.fillStyle = colourString(applyFog([240, 120, 50], p.depth, rig));
  ctx.beginPath(); ctx.ellipse(p.x, p.y - 9 * s, 8.5 * s, 3.6 * s, 0, Math.PI, TAU); ctx.closePath(); ctx.fill();
  ctx.fillStyle = colourString(applyFog([246, 240, 230], p.depth, rig));
  ctx.beginPath(); ctx.ellipse(p.x, p.y - 9 * s, 3.2 * s, 3.6 * s, 0, Math.PI, TAU); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(30,30,36,0.8)'; ctx.lineWidth = Math.max(0.7, s * 0.5);
  for (const side of [-1, 1]) {
    ctx.beginPath(); ctx.moveTo(p.x + side * 8 * s, p.y - 9 * s);
    ctx.lineTo(p.x + side * 2 * s, p.y - 2.4 * s); ctx.stroke();
  }
  ctx.fillStyle = colourString(applyFog([150, 112, 70], p.depth, rig));
  ctx.fillRect(p.x - 2.6 * s, p.y - 2.6 * s, 5.2 * s, 5.2 * s);
  ctx.strokeStyle = 'rgba(70,48,26,0.9)';
  ctx.strokeRect(p.x - 2.6 * s, p.y - 2.6 * s, 5.2 * s, 5.2 * s);
  ctx.beginPath();
  ctx.moveTo(p.x - 2.6 * s, p.y - 2.6 * s); ctx.lineTo(p.x + 2.6 * s, p.y + 2.6 * s);
  ctx.moveTo(p.x + 2.6 * s, p.y - 2.6 * s); ctx.lineTo(p.x - 2.6 * s, p.y + 2.6 * s); ctx.stroke();
}
function drawAircraftShadow(ctx, cam, rig, flight) {
  const heightAbove = flight.y - terrainHeight(flight.x, flight.z);
  if (heightAbove > 420) return;
  const shift = clamp(heightAbove * 0.55, 0, 180);
  const sx = flight.x - rig.sunDir.x * shift, sz = flight.z - rig.sunDir.z * shift;
  const p = project(cam, sx, terrainHeight(sx, sz) + 0.6, sz);
  if (!p || !onScreen(cam, p, 120)) return;
  const alpha = clamp(0.42 - heightAbove / 900, 0.05, 0.42) * (0.35 + rig.sunStrength * 0.65);
  const wing = clamp(p.scale * flight.plane.wingspan * 0.62, 3, 190);
  ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(-(flight.heading - cam.yaw)); ctx.scale(1, 0.42);
  ctx.fillStyle = 'rgba(10,14,10,' + alpha.toFixed(3) + ')';
  for (const [ex, ey, rx, ry] of [[0, 0, 0.16, 0.52], [0, 0.05, 0.52, 0.13], [0, 0.44, 0.24, 0.08]]) {
    ctx.beginPath(); ctx.ellipse(ex * wing, ey * wing, rx * wing, ry * wing, 0, 0, TAU); ctx.fill();
  }
  ctx.restore();
}
function drawParticles(ctx, cam, particles) {
  for (const particle of particles) {
    const p = project(cam, particle.x, particle.y, particle.z);
    if (!p || !onScreen(cam, p, 60)) continue;
    const r = clamp(p.scale * particle.size, 1, 60);
    const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
    g.addColorStop(0, colourString(particle.colour, particle.alpha * clamp(particle.life / particle.maxLife, 0, 1)));
    g.addColorStop(1, colourString(particle.colour, 0));
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, TAU); ctx.fill();
  }
}
function drawRain(ctx, cam, rig, flight, time) {
  const rain = rig.weather.rain;
  if (rain < 0.04) return;
  const slant = clamp(flight.speed * 0.012, 0.1, 1.6);
  ctx.strokeStyle = 'rgba(205,225,245,0.42)'; ctx.lineWidth = 1.1; ctx.beginPath();
  for (let i = 0, count = Math.floor(rain * 260); i < count; i++) {
    const seedX = hash2(i, 5150), fall = (hash2(i, 6160) + time * (0.85 + seedX * 0.5)) % 1;
    const x = (seedX + fall * slant * 0.22) % 1 * cam.width, y = fall * cam.height;
    const len = 13 + seedX * 17;
    ctx.moveTo(x, y); ctx.lineTo(x - slant * len * 0.42, y + len);
  }
  ctx.stroke();
}
export function drawLightning(ctx, cam, bolt) {
  if (!bolt || bolt.life <= 0) return;
  const top = project(cam, bolt.x, 640, bolt.z);
  const bottom = project(cam, bolt.x, terrainHeight(bolt.x, bolt.z), bolt.z);
  if (!top || !bottom) return;
  const alpha = clamp(bolt.life * 2.4, 0, 1);
  for (const [width, colour] of [[5, 'rgba(170,190,255,'], [2, 'rgba(255,255,255,']]) {
    ctx.strokeStyle = colour + (alpha * (width === 5 ? 0.4 : 0.95)).toFixed(3) + ')';
    ctx.lineWidth = width; ctx.beginPath();
    for (let i = 0; i <= 9; i++) {
      const t = i / 9;
      const jitter = i === 0 || i === 9 ? 0 : (hash2(bolt.seed, i * 31) - 0.5) * 90 * (1 - t * 0.4);
      const x = lerp(top.x, bottom.x, t) + jitter, y = lerp(top.y, bottom.y, t);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
}
// --- The whole world, back to front ---
export function drawWorld(ctx, view) {
  const { cam, rig, time, flight, rings, ringStates, particles, quality } = view;
  drawSky(ctx, cam, rig, time);
  drawRidgeLayer(ctx, cam, rig, 9200, 260, 1500, 4.7, 0.42);
  drawFarGround(ctx, cam, rig);
  drawRidgeLayer(ctx, cam, rig, 6600, 120, 980, 9.3, 0.18);
  drawTerrain(ctx, cam, rig, time, quality);
  drawRunway(ctx, cam, rig, time, flight);
  drawRescueSite(ctx, cam, rig, time);
  drawCargoTarget(ctx, cam, rig, time, view.cargoTargetActive);
  drawBeacon(ctx, cam, rig, time);
  drawCityLights(ctx, cam, rig);
  const objects = [];
  if (Math.hypot(cam.x - WORLD.city.x, cam.z - WORLD.city.z) < 4200)
    for (const b of cityBuildings()) {
      const depth = Math.hypot(cam.x - b.x, cam.z - b.z);
      if (depth < 3400) objects.push({ depth, kind: 'building', item: b });
    }
  for (const b of airfieldBuildings()) {
    const depth = Math.hypot(cam.x - b.x, cam.z - b.z);
    if (depth < 3000) objects.push({ depth, kind: 'building', item: b });
  }
  const range = quality === 'low' ? 11 : 15;
  const cellX = Math.floor(cam.x / 86), cellZ = Math.floor(cam.z / 86);
  for (let gx = cellX - range; gx <= cellX + range; gx++)
    for (let gz = cellZ - range; gz <= cellZ + range; gz++) {
      const tree = treeAt(gx, gz);
      if (!tree) continue;
      const depth = Math.hypot(cam.x - tree.x, cam.z - tree.z);
      if (depth <= 1650) objects.push({ depth, kind: 'tree', item: tree });
    }
  objects.sort((a, b) => b.depth - a.depth);
  for (const o of objects) {
    if (o.kind === 'building') drawBuilding(ctx, cam, rig, o.item, time);
    else drawTree(ctx, cam, rig, o.item);
  }
  drawClouds(ctx, cam, rig, time);
  const ringOrder = rings.map((ring, index) => ({ ring, index, depth: Math.hypot(cam.x - ring.x, cam.z - ring.z) }))
    .sort((a, b) => b.depth - a.depth);
  for (const e of ringOrder) drawRing(ctx, cam, rig, e.ring, ringStates[e.index] || 'waiting', time);
  if (flight.cargoBody && (flight.cargo === 'falling' || flight.cargo === 'landed'))
    drawCargoCrate(ctx, cam, rig, flight.cargoBody);
  drawAircraftShadow(ctx, cam, rig, flight);
  drawParticles(ctx, cam, particles);
  if (view.bolt) drawLightning(ctx, cam, view.bolt);
  drawRain(ctx, cam, rig, flight, time);
  const vignette = ctx.createRadialGradient(cam.cx, cam.cy, cam.height * 0.42, cam.cx, cam.cy, cam.height * 0.95);
  vignette.addColorStop(0, 'rgba(0,0,0,0)'); vignette.addColorStop(1, 'rgba(8,6,10,0.34)');
  ctx.fillStyle = vignette; ctx.fillRect(0, 0, cam.width, cam.height);
}
export function drawChaseAircraft(ctx, view) {
  const { cam, rig, time, flight } = view;
  const p = project(cam, flight.x, flight.y, flight.z);
  if (!p) return;
  drawAircraft(ctx, flight.plane, p.x, p.y,
    clamp(p.scale * flight.plane.wingspan * 0.44, 24, cam.width * 0.3), {
      rollScreen: flight.bank * 0.48, pitchScreen: clamp(flight.pitch, -0.6, 0.6),
      rollInput: view.rollInput || 0, throttle: flight.throttle,
      speedRatio: clamp(flight.speed / flight.plane.maxSpeed, 0, 1),
      propAngle: flight.propAngle, gear: flight.gear, time, light: rig,
    });
}
export function drawCockpitFrame(ctx, view) {
  const { cam, rig, flight } = view, w = cam.width, h = cam.height, panelTop = h * 0.7;
  const paint = flight.plane.paint.body;
  const nose = ctx.createLinearGradient(0, h * 0.62, 0, panelTop + 30);
  nose.addColorStop(0, colourString(mixColour(paint, rig.sun, 0.22)));
  nose.addColorStop(1, colourString(paint.map((v) => v * 0.55)));
  ctx.fillStyle = nose;
  ctx.beginPath(); ctx.moveTo(w * 0.4, panelTop + 26);
  ctx.quadraticCurveTo(w * 0.5, h * 0.6, w * 0.6, panelTop + 26); ctx.closePath(); ctx.fill();
  if (flight.plane.kind !== 'jet' && flight.engineOn) {
    const blur = clamp(flight.throttle * 1.3 + 0.25, 0, 1);
    ctx.strokeStyle = 'rgba(232,238,246,' + (0.16 * blur).toFixed(3) + ')'; ctx.lineWidth = 7;
    ctx.beginPath(); ctx.ellipse(w * 0.5, h * 0.63, w * 0.19, h * 0.21, 0, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke();
    const a = flight.propAngle % Math.PI;
    ctx.strokeStyle = 'rgba(26,28,34,' + (0.4 - blur * 0.26).toFixed(3) + ')'; ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(w * 0.5 - Math.cos(a) * w * 0.185, h * 0.63 - Math.sin(a) * h * 0.2);
    ctx.lineTo(w * 0.5 + Math.cos(a) * w * 0.185, h * 0.63 + Math.sin(a) * h * 0.2); ctx.stroke();
  }
  const shield = ctx.createLinearGradient(0, panelTop - 26, 0, h);
  shield.addColorStop(0, '#23262e'); shield.addColorStop(0.25, '#171a20'); shield.addColorStop(1, '#101216');
  ctx.fillStyle = shield;
  ctx.beginPath(); ctx.moveTo(0, h); ctx.lineTo(0, panelTop + 34);
  ctx.quadraticCurveTo(w * 0.5, panelTop - 34, w, panelTop + 34); ctx.lineTo(w, h); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#1b1e25';
  for (const side of [0, 1]) {
    const x0 = side === 0 ? 0 : w, x1 = side === 0 ? w * 0.085 : w * 0.915, x2 = side === 0 ? w * 0.028 : w * 0.972;
    ctx.beginPath(); ctx.moveTo(x0, h); ctx.lineTo(x1, panelTop + 22);
    ctx.lineTo(x2, 0); ctx.lineTo(x0, 0); ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = colourString(rig.sun, 0.05 + rig.sunStrength * 0.04);
  ctx.beginPath(); ctx.moveTo(w * 0.18, 0); ctx.lineTo(w * 0.3, 0);
  ctx.lineTo(w * 0.16, panelTop); ctx.lineTo(w * 0.08, panelTop); ctx.closePath(); ctx.fill();
}
