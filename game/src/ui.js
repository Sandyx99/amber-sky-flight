// ui.js — every screen that is not the flight itself: title, mission board,
// hangar, briefing, pause, debrief and help. Screens are drawn on the same
// canvas over a live golden-hour backdrop, with real buttons (hover, click,
// keyboard focus) registered each frame so mouse and keys both work.
//
import {
  clamp, formatClock, colourString, mixColour, pulse, TAU,
} from './util.js';
import { MISSIONS, FREE_FLIGHT, starsForScore } from './missions.js';
import { AIRCRAFT, statBars, drawAircraftProfile } from './aircraft.js';
import { CONTROL_HELP } from './input.js';
import { HOURS, WEATHERS, hourName } from './weather.js';
const INK = '#fdf6ea';
const DIM = 'rgba(253,240,220,0.75)';
const AMBER = '#ffb84d';
const GREEN = '#5ee08a';
const PANEL = 'rgba(16,14,20,0.78)';
const PANEL_EDGE = 'rgba(255,190,110,0.4)';
export class ButtonLayer {
  constructor() {
    this.buttons = [];
  }
  clear() {
    this.buttons = [];
  }
  add(id, x, y, w, h) {
    this.buttons.push({ id, x, y, w, h });
  }
  hit(mouse) {
    for (let i = this.buttons.length - 1; i >= 0; i--) {
      const b = this.buttons[i];
      if (mouse.x >= b.x && mouse.x <= b.x + b.w
        && mouse.y >= b.y && mouse.y <= b.y + b.h) {
        return b.id;
      }
    }
    return null;
  }
  hovered(id, mouse) {
    const b = this.buttons.find((entry) => entry.id === id);
    if (!b) return false;
    return mouse.x >= b.x && mouse.x <= b.x + b.w
      && mouse.y >= b.y && mouse.y <= b.y + b.h;
  }
}
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function panel(ctx, x, y, w, h, r) {
  roundRect(ctx, x, y, w, h, r || 16);
  ctx.fillStyle = PANEL;
  ctx.fill();
  ctx.strokeStyle = PANEL_EDGE;
  ctx.lineWidth = 1.2;
  ctx.stroke();
}
function text(ctx, value, x, y, size, colour, align, weight) {
  ctx.fillStyle = colour || INK;
  ctx.font = (weight || 600) + ' ' + size + 'px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = align || 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(value, x, y);
}
function drawButton(ctx, layer, mouse, id, label, x, y, w, h, options) {
  const opts = options || {};
  layer.add(id, x, y, w, h);
  const hover = layer.hovered(id, mouse);
  const primary = opts.primary;
  const disabled = opts.disabled;
  roundRect(ctx, x, y, w, h, 11);
  const grad = ctx.createLinearGradient(x, y, x, y + h);
  if (disabled) {
    grad.addColorStop(0, 'rgba(70,68,76,0.75)');
    grad.addColorStop(1, 'rgba(48,46,54,0.75)');
  } else if (primary) {
    grad.addColorStop(0, hover ? '#ffc06a' : '#f59a3c');
    grad.addColorStop(1, hover ? '#e87f24' : '#d96f1c');
  } else {
    grad.addColorStop(0, hover ? 'rgba(96,78,64,0.92)' : 'rgba(52,46,52,0.88)');
    grad.addColorStop(1, hover ? 'rgba(70,56,48,0.92)' : 'rgba(36,32,40,0.88)');
  }
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = primary ? 'rgba(255,220,170,0.9)' : PANEL_EDGE;
  ctx.lineWidth = hover && !disabled ? 2 : 1.2;
  ctx.stroke();
  text(ctx, label, x + w / 2, y + h / 2 + 1, opts.size || 17,
    disabled ? 'rgba(240,235,225,0.45)' : primary ? '#2a1606' : INK,
    'center', 800);
  return hover;
}
export function drawStars(ctx, cx, cy, size, earned, total) {
  const count = total || 3;
  for (let i = 0; i < count; i++) {
    const x = cx + (i - (count - 1) / 2) * size * 2.3;
    const filled = i < earned;
    ctx.save();
    ctx.translate(x, cy);
    ctx.beginPath();
    for (let point = 0; point < 10; point++) {
      const angle = -Math.PI / 2 + (point / 10) * TAU;
      const radius = point % 2 === 0 ? size : size * 0.46;
      const px = Math.cos(angle) * radius;
      const py = Math.sin(angle) * radius;
      if (point === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    if (filled) {
      const grad = ctx.createLinearGradient(0, -size, 0, size);
      grad.addColorStop(0, '#ffe9a8');
      grad.addColorStop(1, '#f5a623');
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,240,200,0.95)';
    } else {
      ctx.fillStyle = 'rgba(255,255,255,0.1)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,240,220,0.4)';
    }
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.restore();
  }
}
function menuShade(ctx, w, h, strength) {
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, 'rgba(10,8,16,' + (0.34 * strength).toFixed(3) + ')');
  grad.addColorStop(0.55, 'rgba(10,8,16,' + (0.16 * strength).toFixed(3) + ')');
  grad.addColorStop(1, 'rgba(10,8,16,' + (0.55 * strength).toFixed(3) + ')');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
}
// ---------------------------------------------------------------------------
export function drawTitle(ctx, view) {
  const { width: w, height: h, mouse, layer, save, time } = view;
  menuShade(ctx, w, h, 1);
  const cx = w / 2;
  const titleY = h * 0.2;
  text(ctx, 'A M B E R   V A L L E Y   F L Y I N G   C L U B', cx, titleY - 58, 14,
    'rgba(255,220,180,0.92)', 'center', 800);
  ctx.font = '900 ' + Math.round(clamp(w * 0.072, 52, 96)) + 'px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const titleGrad = ctx.createLinearGradient(0, titleY - 48, 0, titleY + 48);
  titleGrad.addColorStop(0, '#fff7e2');
  titleGrad.addColorStop(0.55, '#ffd98a');
  titleGrad.addColorStop(1, '#f08c2e');
  ctx.shadowColor = 'rgba(60,20,0,0.65)';
  ctx.shadowBlur = 22;
  ctx.shadowOffsetY = 4;
  ctx.fillStyle = titleGrad;
  ctx.fillText('AMBER SKY', cx, titleY);
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  text(ctx, 'Golden-Hour Flight — 8 missions · 4 aircraft · one valley',
    cx, titleY + 58, 18, DIM, 'center', 600);
  ctx.strokeStyle = 'rgba(255,190,110,0.8)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx - 150, titleY + 84);
  ctx.quadraticCurveTo(cx, titleY + 96, cx + 150, titleY + 84);
  ctx.stroke();
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.arc(cx, titleY + 90, 3.6, 0, TAU);
  ctx.fill();
  const buttonW = 320;
  const buttonH = 54;
  let by = h * 0.52;
  drawButton(ctx, layer, mouse, 'missions', 'Fly the missions', cx - buttonW / 2, by,
    buttonW, buttonH, { primary: true, size: 19 });
  by += buttonH + 14;
  drawButton(ctx, layer, mouse, 'free', 'Free flight', cx - buttonW / 2, by,
    buttonW, buttonH, { size: 18 });
  by += buttonH + 14;
  drawButton(ctx, layer, mouse, 'hangar', 'Hangar — choose aircraft', cx - buttonW / 2, by,
    buttonW, buttonH, { size: 17 });
  by += buttonH + 14;
  drawButton(ctx, layer, mouse, 'help', 'Controls & help', cx - buttonW / 2, by,
    buttonW, buttonH, { size: 17 });
  const totalStars = Object.values(save.stars).reduce((sum, n) => sum + n, 0);
  const done = Object.keys(save.best).length;
  panel(ctx, 22, h - 92, 300, 70, 13);
  text(ctx, 'PILOT LOGBOOK', 40, h - 72, 11.5, AMBER, 'left', 800);
  text(ctx, done + ' of 8 missions flown · ' + totalStars + ' of 24 stars',
    40, h - 48, 14.5, INK, 'left', 600);
  text(ctx, 'Sound ' + (save.muted ? 'off (M)' : 'on (M)')
    + ' · Camera ' + (save.camera === 'cockpit' ? 'cockpit' : 'chase') + ' (C)',
  w - 22, h - 40, 13.5, DIM, 'right', 600);
  if (pulse(time, 2.2) > 0.55) {
    text(ctx, 'Enter ↵ for missions', cx, by + buttonH + 34, 13.5,
      'rgba(255,235,205,0.8)', 'center', 600);
  }
}
// ---------------------------------------------------------------------------
export function drawMissionBoard(ctx, view) {
  const { width: w, height: h, mouse, layer, save } = view;
  menuShade(ctx, w, h, 1.25);
  text(ctx, 'MISSION BOARD', w / 2, 46, 30, INK, 'center', 900);
  text(ctx, 'Eight sorties over Amber Valley. Finish one to unlock the next.',
    w / 2, 76, 15, DIM, 'center', 600);
  const cols = 3;
  const cardW = Math.min(360, (w - 90) / cols);
  const cardH = Math.min(168, (h - 210) / 3);
  const startX = w / 2 - (cols * cardW + (cols - 1) * 16) / 2;
  const startY = 102;
  const all = [...MISSIONS, FREE_FLIGHT];
  all.forEach((mission, index) => {
    const col = index % cols;
    const row = Math.floor(index / cols);
    const x = startX + col * (cardW + 16);
    const y = startY + row * (cardH + 14);
    const locked = !mission.free && mission.number > save.unlocked;
    layer.add('mission:' + mission.id, x, y, cardW, cardH);
    const hover = layer.hovered('mission:' + mission.id, mouse) && !locked;
    panel(ctx, x, y, cardW, cardH, 15);
    if (hover) {
      roundRect(ctx, x, y, cardW, cardH, 15);
      ctx.strokeStyle = AMBER;
      ctx.lineWidth = 2.2;
      ctx.stroke();
    }
    ctx.fillStyle = mission.free ? '#2e7d5b' : locked ? 'rgba(255,255,255,0.16)' : '#f59a3c';
    ctx.beginPath();
    ctx.arc(x + 30, y + 30, 17, 0, TAU);
    ctx.fill();
    text(ctx, mission.free ? '∞' : String(mission.number), x + 30, y + 31, 16,
      mission.free || !locked ? '#241304' : DIM, 'center', 900);
    text(ctx, mission.name, x + 56, y + 25, 19,
      locked ? 'rgba(253,246,234,0.5)' : INK, 'left', 800);
    text(ctx, mission.subtitle, x + 56, y + 47, 13, DIM, 'left', 600);
    const plane = AIRCRAFT.find((a) => a.id === mission.recommended);
    text(ctx, hourName(mission.hour) + ' · ' + WEATHERS[mission.weather].name
      + ' · ' + (plane ? plane.name : ''),
    x + 18, y + cardH - 52, 13, 'rgba(255,220,180,0.85)', 'left', 600);
    if (locked) {
      text(ctx, '🔒 Finish mission ' + (mission.number - 1) + ' to unlock',
        x + 18, y + cardH - 24, 13.5, DIM, 'left', 700);
    } else if (mission.free) {
      text(ctx, 'Always open — pick your hour and weather',
        x + 18, y + cardH - 24, 13.5, GREEN, 'left', 700);
    } else {
      drawStars(ctx, x + 52, y + cardH - 24, 10, save.stars[mission.id] || 0);
      const best = save.best[mission.id];
      text(ctx, best ? 'Best ' + best.toLocaleString('en-US') : 'Not flown yet',
        x + cardW - 16, y + cardH - 24, 13.5, DIM, 'right', 700);
    }
    if (!mission.free) {
      text(ctx, mission.objectives.length + ' objectives · par '
        + formatClock(mission.parTime), x + 18, y + 78, 13, DIM, 'left', 600);
    }
  });
  drawButton(ctx, layer, mouse, 'back', '← Back', 26, h - 68, 130, 46, { size: 16 });
}
// ---------------------------------------------------------------------------
export function drawHangar(ctx, view) {
  const { width: w, height: h, mouse, layer, selectedAircraft, rig, purpose } = view;
  menuShade(ctx, w, h, 1.25);
  text(ctx, purpose === 'mission' ? 'CHOOSE YOUR AEROPLANE' : 'THE HANGAR',
    w / 2, 46, 30, INK, 'center', 900);
  text(ctx, purpose === 'mission'
    ? 'The recommended aeroplane is marked. Any of them can fly any mission — some just make it interesting.'
    : 'Four aeroplanes live at Amber Field. Pick a favourite; you can change before every flight.',
  w / 2, 76, 15, DIM, 'center', 600);
  const cols = 2;
  const cardW = Math.min(520, (w - 80) / cols);
  const cardH = Math.min(252, (h - 220) / 2);
  const startX = w / 2 - (cols * cardW + 18) / 2;
  const startY = 100;
  AIRCRAFT.forEach((plane, index) => {
    const col = index % cols;
    const row = Math.floor(index / cols);
    const x = startX + col * (cardW + 18);
    const y = startY + row * (cardH + 16);
    const selected = plane.id === selectedAircraft;
    layer.add('aircraft:' + plane.id, x, y, cardW, cardH);
    const hover = layer.hovered('aircraft:' + plane.id, mouse);
    panel(ctx, x, y, cardW, cardH, 16);
    if (selected || hover) {
      roundRect(ctx, x, y, cardW, cardH, 16);
      ctx.strokeStyle = selected ? AMBER : 'rgba(255,220,170,0.65)';
      ctx.lineWidth = selected ? 2.6 : 1.8;
      ctx.stroke();
    }
    text(ctx, plane.name, x + 20, y + 26, 21, INK, 'left', 900);
    text(ctx, plane.role.toUpperCase() + ' · ' + plane.registration,
      x + 20, y + 50, 12, AMBER, 'left', 800);
    if (view.recommended === plane.id) {
      const label = 'RECOMMENDED';
      ctx.font = '800 11px "Segoe UI", Arial, sans-serif';
      const labelW = ctx.measureText(label).width + 20;
      roundRect(ctx, x + cardW - labelW - 16, y + 14, labelW, 24, 12);
      ctx.fillStyle = '#2e7d5b';
      ctx.fill();
      text(ctx, label, x + cardW - labelW / 2 - 16, y + 26, 11, '#eafff2', 'center', 800);
    }
    if (selected) {
      text(ctx, '✓ SELECTED', x + cardW - 18, y + 50, 12.5, GREEN, 'right', 800);
    }
    const artY = y + 66;
    const artH = cardH * 0.34;
    const wash = ctx.createLinearGradient(x, artY, x, artY + artH);
    wash.addColorStop(0, colourString(mixColour(rig.skyMid, [20, 18, 26], 0.35), 0.85));
    wash.addColorStop(1, colourString(mixColour(rig.horizon, [20, 18, 26], 0.3), 0.85));
    roundRect(ctx, x + 14, artY, cardW - 28, artH, 10);
    ctx.fillStyle = wash;
    ctx.fill();
    drawAircraftProfile(ctx, plane, x + cardW / 2, artY + artH * 0.52,
      Math.min(cardW * 0.62, 330), rig);
    wrapText(ctx, plane.blurb, x + 20, artY + artH + 18, cardW - 40, 13.5, DIM, 2);
    const bars = statBars(plane);
    const barY = y + cardH - 62;
    bars.forEach((bar, barIndex) => {
      const bx = x + 20 + barIndex * ((cardW - 40) / bars.length);
      const bw = (cardW - 40) / bars.length - 12;
      text(ctx, bar.label, bx, barY, 10.5, DIM, 'left', 700);
      roundRect(ctx, bx, barY + 10, bw, 7, 3.5);
      ctx.fillStyle = 'rgba(255,255,255,0.15)';
      ctx.fill();
      roundRect(ctx, bx, barY + 10, Math.max(7, bw * bar.value), 7, 3.5);
      ctx.fillStyle = colourString(plane.paint.accent);
      ctx.fill();
    });
    text(ctx, 'Stall ' + Math.round(plane.stallSpeed * 1.944) + ' kt · Max '
      + Math.round(plane.maxSpeed * 1.944) + ' kt · Fuel ' + plane.fuelCapacity,
    x + 20, y + cardH - 18, 12.5, DIM, 'left', 600);
  });
  drawButton(ctx, layer, mouse, 'back', '← Back', 26, h - 68, 130, 46, { size: 16 });
  if (purpose === 'mission') {
    drawButton(ctx, layer, mouse, 'briefing', 'To the briefing →',
      w - 286, h - 72, 260, 54, { primary: true, size: 18 });
  }
}
function wrapText(ctx, value, x, y, maxWidth, size, colour, maxLines) {
  ctx.font = '600 ' + size + 'px "Segoe UI", Arial, sans-serif';
  const words = value.split(' ');
  let line = '';
  let lines = 0;
  for (const word of words) {
    if (ctx.measureText(line + ' ' + word).width > maxWidth && line) {
      text(ctx, line, x, y + lines * (size + 5), size, colour, 'left', 600);
      lines += 1;
      if (lines >= maxLines) return;
      line = word;
    } else {
      line = line ? line + ' ' + word : word;
    }
  }
  if (line && lines < maxLines) {
    text(ctx, line, x, y + lines * (size + 5), size, colour, 'left', 600);
  }
}
// ---------------------------------------------------------------------------
export function drawBriefing(ctx, view) {
  const { width: w, height: h, mouse, layer, mission, plane, rig } = view;
  menuShade(ctx, w, h, 1.3);
  const cardW = Math.min(760, w - 60);
  const cardH = Math.min(560, h - 130);
  const x = w / 2 - cardW / 2;
  const y = Math.max(56, h / 2 - cardH / 2 - 16);
  panel(ctx, x, y, cardW, cardH, 18);
  text(ctx, mission.free ? 'FREE FLIGHT' : 'MISSION ' + mission.number,
    x + 34, y + 36, 13, AMBER, 'left', 900);
  text(ctx, mission.name, x + 34, y + 70, 36, INK, 'left', 900);
  text(ctx, mission.subtitle, x + 34, y + 102, 16.5, DIM, 'left', 600);
  drawAircraftProfile(ctx, plane, x + cardW - 150, y + 66, 230, rig);
  text(ctx, plane.name + ' · ' + plane.registration,
    x + cardW - 150, y + 112, 12.5, DIM, 'center', 700);
  let cursorY = y + 142;
  for (const line of mission.briefing) {
    text(ctx, line, x + 34, cursorY, 15.5, 'rgba(253,246,234,0.92)', 'left', 500);
    cursorY += 24;
  }
  cursorY += 12;
  if (!mission.free) {
    text(ctx, 'OBJECTIVES', x + 34, cursorY, 12.5, AMBER, 'left', 900);
    cursorY += 26;
    mission.objectives.forEach((objective, index) => {
      ctx.fillStyle = 'rgba(255,184,77,0.16)';
      ctx.beginPath();
      ctx.arc(x + 46, cursorY, 11, 0, TAU);
      ctx.fill();
      text(ctx, String(index + 1), x + 46, cursorY + 1, 12, AMBER, 'center', 900);
      text(ctx, objective.label, x + 68, cursorY + 1, 15, INK, 'left', 600);
      cursorY += 30;
    });
    cursorY += 6;
    text(ctx, 'Conditions: ' + hourName(view.hour) + ' · ' + WEATHERS[view.weather].name
      + ' · Par ' + formatClock(mission.parTime) + ' · Par score '
      + mission.parScore.toLocaleString('en-US'),
    x + 34, cursorY, 14, DIM, 'left', 600);
  } else {
    text(ctx, 'TIME OF DAY', x + 34, cursorY, 12.5, AMBER, 'left', 900);
    cursorY += 14;
    HOURS.forEach((hour, index) => {
      const bw = (cardW - 68 - (HOURS.length - 1) * 8) / HOURS.length;
      const bx = x + 34 + index * (bw + 8);
      drawButton(ctx, layer, mouse, 'hour:' + hour.key, hour.name,
        bx, cursorY, bw, 42, {
          size: 13.5,
          primary: Math.abs(view.hour - hour.time) < 0.01,
        });
    });
    cursorY += 66;
    text(ctx, 'WEATHER', x + 34, cursorY, 12.5, AMBER, 'left', 900);
    cursorY += 14;
    Object.entries(WEATHERS).forEach(([key, weather], index) => {
      const bw = (cardW - 68 - 24) / 4;
      const bx = x + 34 + index * (bw + 8);
      drawButton(ctx, layer, mouse, 'weather:' + key, weather.name,
        bx, cursorY, bw, 42, { size: 14, primary: view.weather === key });
    });
    cursorY += 70;
    text(ctx, 'Conditions: ' + hourName(view.hour) + ' · ' + WEATHERS[view.weather].name
      + ' · No clock, no objectives',
    x + 34, cursorY, 14, DIM, 'left', 600);
  }
  drawButton(ctx, layer, mouse, 'back', '← Back', x + 34, y + cardH - 74, 140, 50,
    { size: 16 });
  drawButton(ctx, layer, mouse, 'change-aircraft', 'Change aircraft',
    x + cardW - 452, y + cardH - 74, 200, 50, { size: 16 });
  drawButton(ctx, layer, mouse, 'fly', '✈  Take off', x + cardW - 236,
    y + cardH - 78, 202, 58, { primary: true, size: 20 });
}
// ---------------------------------------------------------------------------
export function drawPause(ctx, view) {
  const { width: w, height: h, mouse, layer } = view;
  ctx.fillStyle = 'rgba(8,8,14,0.55)';
  ctx.fillRect(0, 0, w, h);
  const cardW = 380;
  const cardH = 430;
  const x = w / 2 - cardW / 2;
  const y = h / 2 - cardH / 2;
  panel(ctx, x, y, cardW, cardH, 18);
  text(ctx, 'PAUSED', w / 2, y + 48, 30, INK, 'center', 900);
  text(ctx, view.missionName, w / 2, y + 82, 15, DIM, 'center', 600);
  let by = y + 118;
  const buttons = [
    ['resume', 'Resume flight', true],
    ['restart', 'Restart mission', false],
    ['camera', 'Camera: ' + (view.camera === 'cockpit' ? 'cockpit' : 'chase') + ' (C)', false],
    ['mute', 'Sound: ' + (view.muted ? 'off' : 'on') + ' (M)', false],
    ['help', 'Controls & help', false],
    ['quit', 'Abandon to title', false],
  ];
  for (const [id, label, primary] of buttons) {
    drawButton(ctx, layer, mouse, id, label, x + 40, by, cardW - 80, 46,
      { primary, size: 16.5 });
    by += 58;
  }
}
export function drawHelp(ctx, view) {
  const { width: w, height: h, mouse, layer } = view;
  ctx.fillStyle = 'rgba(8,8,14,0.62)';
  ctx.fillRect(0, 0, w, h);
  const cardW = Math.min(640, w - 50);
  const cardH = Math.min(600, h - 70);
  const x = w / 2 - cardW / 2;
  const y = h / 2 - cardH / 2;
  panel(ctx, x, y, cardW, cardH, 18);
  text(ctx, 'CONTROLS & FLYING NOTES', w / 2, y + 42, 24, INK, 'center', 900);
  let cursorY = y + 84;
  for (const [keys, action] of CONTROL_HELP) {
    roundRect(ctx, x + 36, cursorY - 14, 168, 28, 7);
    ctx.fillStyle = 'rgba(255,255,255,0.09)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,220,180,0.35)';
    ctx.stroke();
    text(ctx, keys, x + 120, cursorY + 1, 13.5, '#ffe2b0', 'center', 800);
    text(ctx, action, x + 224, cursorY + 1, 14.5, INK, 'left', 600);
    cursorY += 36;
  }
  cursorY += 8;
  const notes = [
    'Bank to turn: A and D roll the aeroplane, the nose follows.',
    'Pitch trades speed for height. Too slow and the wing stalls —',
    'lower the nose, add power, let the speed build.',
    'Landings are graded: touchdown zone, centreline, sink rate.',
    'Two red + two white PAPI lights means you are on the glidepath.',
    'Watch fuel and hull in the systems card. Gear down before landing!',
  ];
  for (const note of notes) {
    text(ctx, note, x + 36, cursorY, 14, DIM, 'left', 500);
    cursorY += 22;
  }
  drawButton(ctx, layer, mouse, 'close-help', 'Back to flying',
    w / 2 - 120, y + cardH - 66, 240, 50, { primary: true, size: 17 });
}
// ---------------------------------------------------------------------------
export function drawDebrief(ctx, view) {
  const { width: w, height: h, mouse, layer, flight, save } = view;
  ctx.fillStyle = 'rgba(8,8,14,0.5)';
  ctx.fillRect(0, 0, w, h);
  const mission = flight.mission;
  const progress = flight.progress;
  const failed = progress.failed;
  const cardW = Math.min(620, w - 50);
  const cardH = Math.min(600, h - 60);
  const x = w / 2 - cardW / 2;
  const y = h / 2 - cardH / 2;
  panel(ctx, x, y, cardW, cardH, 18);
  text(ctx, failed ? 'MISSION FAILED' : mission.free ? 'FLIGHT LOGGED' : 'MISSION COMPLETE',
    w / 2, y + 44, 29, failed ? '#ff8a7a' : INK, 'center', 900);
  text(ctx, mission.name + ' · ' + flight.plane.name, w / 2, y + 76, 15, DIM, 'center', 600);
  let cursorY = y + 116;
  if (failed) {
    wrapText(ctx, progress.failReason, x + 44, cursorY, cardW - 88, 16.5,
      'rgba(255,220,210,0.95)', 3);
    cursorY += 78;
  } else if (!mission.free) {
    const stars = starsForScore(mission, progress.score);
    drawStars(ctx, w / 2, cursorY + 8, 21, stars);
    cursorY += 58;
    text(ctx, progress.score.toLocaleString('en-US') + ' points',
      w / 2, cursorY, 27, '#ffe2a8', 'center', 900);
    cursorY += 36;
    const best = save.best[mission.id];
    text(ctx, best && best >= progress.score
      ? 'Best ' + best.toLocaleString('en-US') + ' · Par ' + mission.parScore.toLocaleString('en-US')
      : 'New personal best! · Par ' + mission.parScore.toLocaleString('en-US'),
    w / 2, cursorY, 14, DIM, 'center', 600);
    cursorY += 40;
  } else {
    text(ctx, 'Free flight over Amber Valley', w / 2, cursorY + 6, 19, INK, 'center', 700);
    cursorY += 52;
  }
  const stats = [
    ['Flight time', formatClock(flight.time)],
    ['Distance', (flight.distanceFlown / 1000).toFixed(1) + ' km'],
    ['Highest point', Math.round(flight.maxAltitude) + ' m'],
    ['Fuel remaining', Math.round(flight.fuel / flight.plane.fuelCapacity * 100) + '%'],
    ['Hull', Math.round(100 - flight.damage) + '%'],
    ['Landings', String(flight.landings)],
  ];
  if (progress.ringsTotal > 0) {
    stats.push(['Rings', progress.ringsHit + ' / ' + progress.ringsTotal]);
  }
  if (flight.bestLanding) {
    stats.push(['Best landing', flight.bestLanding.score + ' pts']);
  }
  const colW = (cardW - 88) / 2;
  stats.forEach(([label, value], index) => {
    const sx = x + 44 + (index % 2) * colW;
    const sy = cursorY + Math.floor(index / 2) * 30;
    text(ctx, label, sx, sy, 14, DIM, 'left', 600);
    text(ctx, value, sx + colW - 18, sy, 14.5, INK, 'right', 800);
  });
  cursorY += Math.ceil(stats.length / 2) * 30 + 14;
  if (!failed && flight.breakdown && !mission.free) {
    const b = flight.breakdown;
    const rows = [
      ['Objectives & rings', progress.score - b.timeBonus - b.fuelBonus
        - b.landingBonus - b.lowLevelBonus + b.damagePenalty],
      ['Time bonus', b.timeBonus],
      ['Fuel bonus', b.fuelBonus],
      ['Landing bonus', b.landingBonus],
    ];
    if (b.lowLevelBonus > 0) rows.push(['Low-level bonus', b.lowLevelBonus]);
    if (b.damagePenalty > 0) rows.push(['Damage penalty', -b.damagePenalty]);
    text(ctx, 'SCORE BREAKDOWN', x + 44, cursorY, 12, AMBER, 'left', 900);
    cursorY += 24;
    for (const [label, value] of rows) {
      text(ctx, label, x + 44, cursorY, 14, DIM, 'left', 600);
      text(ctx, (value >= 0 ? '+' : '') + value.toLocaleString('en-US'),
        x + cardW - 44, cursorY, 14, value >= 0 ? GREEN : '#ff8a7a', 'right', 800);
      cursorY += 24;
    }
  }
  if (flight.bestLanding && flight.bestLanding.notes.length) {
    text(ctx, 'Landing notes: ' + flight.bestLanding.notes.join(', '),
      w / 2, Math.min(cursorY + 8, y + cardH - 96), 13.5, DIM, 'center', 600);
  }
  const buttonY = y + cardH - 72;
  drawButton(ctx, layer, mouse, 'retry', failed ? 'Try again' : 'Fly it again',
    x + 34, buttonY, 168, 52, { size: 16.5 });
  const hasNext = !mission.free && mission.number < MISSIONS.length && !failed;
  if (hasNext) {
    drawButton(ctx, layer, mouse, 'next', 'Next mission →',
      x + cardW - 202, buttonY, 168, 52, { primary: true, size: 16.5 });
  } else {
    drawButton(ctx, layer, mouse, 'missions', 'Mission board',
      x + cardW - 202, buttonY, 168, 52, { primary: !failed, size: 16.5 });
  }
  drawButton(ctx, layer, mouse, 'title', 'Title',
    w / 2 - 64, buttonY, 128, 52, { size: 16.5 });
}
