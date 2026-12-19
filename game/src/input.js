// input.js — keyboard and mouse, translated into flight controls. Keys are
// tracked as a held-set plus a pressed-this-frame set so menus can react to
// taps while the flight model reads continuous pressure. The mouse steers
// while dragged (and clicks menu buttons), which keeps one hand free for
// the throttle keys.
export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.held = new Set();
    this.pressed = new Set();
    this.mouse = {
      x: 0, y: 0, down: false, clicked: false,
      dragX: 0, dragY: 0, dragging: false, wheel: 0,
    };
    this.anyGesture = false;
    window.addEventListener('keydown', (event) => {
      const key = normaliseKey(event);
      if (key) {
        if (!this.held.has(key)) this.pressed.add(key);
        this.held.add(key);
        this.anyGesture = true;
        if (GAME_KEYS.has(key)) event.preventDefault();
      }
    });
    window.addEventListener('keyup', (event) => {
      const key = normaliseKey(event);
      if (key) this.held.delete(key);
    });
    window.addEventListener('blur', () => {
      this.held.clear();
      this.mouse.down = false;
      this.mouse.dragging = false;
    });
    const setMouse = (event) => {
      const rect = canvas.getBoundingClientRect();
      this.mouse.x = (event.clientX - rect.left) * (canvas.width / rect.width);
      this.mouse.y = (event.clientY - rect.top) * (canvas.height / rect.height);
    };
    canvas.addEventListener('pointermove', (event) => {
      const beforeX = this.mouse.x;
      const beforeY = this.mouse.y;
      setMouse(event);
      if (this.mouse.down) {
        this.mouse.dragX += this.mouse.x - beforeX;
        this.mouse.dragY += this.mouse.y - beforeY;
        if (Math.abs(this.mouse.dragX) + Math.abs(this.mouse.dragY) > 6) {
          this.mouse.dragging = true;
        }
      }
    });
    canvas.addEventListener('pointerdown', (event) => {
      setMouse(event);
      this.mouse.down = true;
      this.mouse.dragging = false;
      this.mouse.dragX = 0;
      this.mouse.dragY = 0;
      this.anyGesture = true;
      canvas.setPointerCapture(event.pointerId);
    });
    canvas.addEventListener('pointerup', (event) => {
      setMouse(event);
      if (!this.mouse.dragging) this.mouse.clicked = true;
      this.mouse.down = false;
      this.mouse.dragging = false;
    });
    canvas.addEventListener('wheel', (event) => {
      this.mouse.wheel += Math.sign(event.deltaY);
      event.preventDefault();
    }, { passive: false });
    canvas.addEventListener('contextmenu', (event) => event.preventDefault());
  }
  isHeld(...keys) {
    return keys.some((key) => this.held.has(key));
  }
  wasPressed(...keys) {
    return keys.some((key) => this.pressed.has(key));
  }
  axes(width, height) {
    let pitch = 0;
    let roll = 0;
    if (this.isHeld('KeyW', 'ArrowUp')) pitch += 1;
    if (this.isHeld('KeyS', 'ArrowDown')) pitch -= 1;
    if (this.isHeld('KeyA', 'ArrowLeft')) roll -= 1;
    if (this.isHeld('KeyD', 'ArrowRight')) roll += 1;
    if (this.mouse.dragging) {
      roll += clampAxis(this.mouse.dragX / (width * 0.16));
      pitch += clampAxis(-this.mouse.dragY / (height * 0.16));
    }
    return { pitch: clampAxis(pitch), roll: clampAxis(roll) };
  }
  throttleRate() {
    let rate = 0;
    if (this.isHeld('ShiftLeft', 'ShiftRight', 'KeyR')) rate += 0.55;
    if (this.isHeld('ControlLeft', 'ControlRight', 'KeyF')) rate -= 0.55;
    if (this.mouse.wheel !== 0) rate -= this.mouse.wheel * 0.9;
    return rate;
  }
  endFrame() {
    this.pressed.clear();
    this.mouse.clicked = false;
    this.mouse.wheel = 0;
    if (!this.mouse.down) {
      this.mouse.dragX = 0;
      this.mouse.dragY = 0;
    }
  }
}
function clampAxis(value) {
  return value < -1 ? -1 : value > 1 ? 1 : value;
}
function normaliseKey(event) {
  if (event.code) return event.code;
  return event.key || null;
}
const GAME_KEYS = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyR', 'KeyF', 'KeyG', 'KeyB', 'KeyC',
  'KeyP', 'KeyM', 'KeyH', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  'Space', 'ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight',
  'Enter', 'Escape', 'Tab',
]);
export const CONTROL_HELP = [
  ['W / ↑', 'Pitch up'],
  ['S / ↓', 'Pitch down'],
  ['A D / ← →', 'Bank & turn · steer on ground'],
  ['Shift / Ctrl', 'Throttle up / down (or R / F, mouse wheel)'],
  ['Mouse drag', 'Steer pitch and bank'],
  ['Space', 'Mission action — drop cargo'],
  ['G', 'Landing gear up / down'],
  ['B', 'Wheel brakes'],
  ['C', 'Chase / cockpit camera'],
  ['P / Esc', 'Pause'],
  ['M', 'Mute sound'],
  ['H', 'This help'],
];
