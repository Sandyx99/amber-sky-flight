// audio.js — every sound in Amber Sky is synthesised with WebAudio: the
// engine is a pair of detuned oscillators through a low-pass filter, wind
// and rain are shaped noise, warnings are square-wave horns, and the menu
// sits on a slow ambient pad. No audio files, no network — the whole
// soundscape is arithmetic, started on the first user gesture as browsers
import { clamp, lerp } from './util.js';
export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.started = false;
    this.engineNodes = null;
    this.windNodes = null;
    this.rainNodes = null;
    this.padNodes = null;
    this.lastBeepAt = 0;
  }
  unlock() {
    if (this.started) {
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return;
    try {
      this.ctx = new AudioCtor();
    } catch (err) {
      return;
    }
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.8;
    const compressor = this.ctx.createDynamicsCompressor();
    compressor.threshold.value = -18;
    compressor.ratio.value = 6;
    this.master.connect(compressor);
    compressor.connect(this.ctx.destination);
    this.started = true;
    this.buildEngine();
    this.buildWind();
    this.buildRain();
  }
  setMuted(muted) {
    this.muted = muted;
    if (this.master) {
      this.master.gain.setTargetAtTime(muted ? 0 : 0.8, this.ctx.currentTime, 0.05);
    }
  }
  noiseBuffer(seconds) {
    const ctx = this.ctx;
    const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < data.length; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.04 * white) / 1.04;
      data[i] = last * 3.2;
    }
    return buffer;
  }
  buildEngine() {
    const ctx = this.ctx;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    filter.Q.value = 2.2;
    const saw = ctx.createOscillator();
    saw.type = 'sawtooth';
    saw.frequency.value = 58;
    const sub = ctx.createOscillator();
    sub.type = 'triangle';
    sub.frequency.value = 29;
    const subGain = ctx.createGain();
    subGain.gain.value = 0.7;
    const chop = ctx.createOscillator();
    chop.type = 'sine';
    chop.frequency.value = 24;
    const chopDepth = ctx.createGain();
    chopDepth.gain.value = 0.16;
    const chopBase = ctx.createConstantSource();
    chopBase.offset.value = 0.84;
    const chopGain = ctx.createGain();
    chop.connect(chopDepth);
    chopDepth.connect(chopGain.gain);
    chopBase.connect(chopGain.gain);
    saw.connect(filter);
    sub.connect(subGain);
    subGain.connect(filter);
    filter.connect(chopGain);
    chopGain.connect(gain);
    gain.connect(this.master);
    saw.start();
    sub.start();
    chop.start();
    chopBase.start();
    this.engineNodes = { gain, filter, saw, sub, chop };
  }
  buildWind() {
    const ctx = this.ctx;
    const source = ctx.createBufferSource();
    source.buffer = this.noiseBuffer(3);
    source.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 620;
    filter.Q.value = 0.55;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    source.start();
    this.windNodes = { gain, filter };
  }
  buildRain() {
    const ctx = this.ctx;
    const source = ctx.createBufferSource();
    source.buffer = this.noiseBuffer(2.4);
    source.loop = true;
    source.playbackRate.value = 1.7;
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 1900;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    source.start();
    this.rainNodes = { gain };
  }
  updateFlight(state) {
    if (!this.started) return;
    const now = this.ctx.currentTime;
    const engine = this.engineNodes;
    const rpm = state.engineOn ? 0.32 + state.throttle * 0.68 : 0;
    const baseFreq = state.kind === 'jet'
      ? 90 + rpm * 340
      : 46 + rpm * 96 + state.speed * 0.14;
    engine.saw.frequency.setTargetAtTime(baseFreq, now, 0.09);
    engine.sub.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.09);
    engine.chop.frequency.setTargetAtTime(
      state.kind === 'jet' ? 90 + rpm * 160 : 16 + rpm * 42, now, 0.09);
    engine.filter.frequency.setTargetAtTime(
      state.kind === 'jet' ? 700 + rpm * 2600 : 320 + rpm * 1050, now, 0.12);
    engine.gain.gain.setTargetAtTime(
      state.engineOn ? 0.05 + state.throttle * 0.13 : 0, now, 0.14);
    const windLevel = clamp(Math.pow(state.speed / 95, 1.7), 0, 1) * 0.34
      + state.turbulence * 0.05;
    this.windNodes.gain.gain.setTargetAtTime(windLevel, now, 0.18);
    this.windNodes.filter.frequency.setTargetAtTime(420 + state.speed * 11, now, 0.2);
    this.rainNodes.gain.gain.setTargetAtTime(state.rain * 0.13, now, 0.3);
  }
  silenceFlight() {
    if (!this.started) return;
    const now = this.ctx.currentTime;
    this.engineNodes.gain.gain.setTargetAtTime(0, now, 0.2);
    this.windNodes.gain.gain.setTargetAtTime(0, now, 0.2);
    this.rainNodes.gain.gain.setTargetAtTime(0, now, 0.2);
  }
  // --- one-shot sounds ------------------------------------------------------
  tone(freq, duration, options) {
    if (!this.started) return;
    const opts = options || {};
    const ctx = this.ctx;
    const start = ctx.currentTime + (opts.delay || 0);
    const osc = ctx.createOscillator();
    osc.type = opts.type || 'sine';
    osc.frequency.setValueAtTime(freq, start);
    if (opts.slideTo) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.slideTo), start + duration);
    }
    const gain = ctx.createGain();
    const peak = opts.volume || 0.16;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(peak, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0008, start + duration);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(start);
    osc.stop(start + duration + 0.05);
  }
  noiseBurst(duration, options) {
    if (!this.started) return;
    const opts = options || {};
    const ctx = this.ctx;
    const start = ctx.currentTime + (opts.delay || 0);
    const source = ctx.createBufferSource();
    source.buffer = this.noiseBuffer(Math.max(0.2, duration));
    const filter = ctx.createBiquadFilter();
    filter.type = opts.type || 'lowpass';
    filter.frequency.setValueAtTime(opts.freq || 900, start);
    if (opts.slideTo) {
      filter.frequency.exponentialRampToValueAtTime(opts.slideTo, start + duration);
    }
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(opts.volume || 0.25, start);
    gain.gain.exponentialRampToValueAtTime(0.0008, start + duration);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    source.start(start);
    source.stop(start + duration + 0.05);
  }
  click() {
    this.tone(1180, 0.06, { type: 'triangle', volume: 0.08 });
  }
  hover() {
    this.tone(760, 0.04, { type: 'sine', volume: 0.03 });
  }
  ringChime(combo) {
    const base = 660 * Math.pow(1.059, Math.min(combo || 0, 10));
    this.tone(base, 0.34, { type: 'sine', volume: 0.18 });
    this.tone(base * 1.5, 0.42, { type: 'sine', volume: 0.13, delay: 0.05 });
    this.tone(base * 2, 0.3, { type: 'triangle', volume: 0.07, delay: 0.1 });
  }
  objectiveDone() {
    this.tone(523, 0.22, { type: 'triangle', volume: 0.15 });
    this.tone(659, 0.22, { type: 'triangle', volume: 0.15, delay: 0.11 });
    this.tone(784, 0.38, { type: 'triangle', volume: 0.17, delay: 0.22 });
  }
  warningBeep(kind) {
    if (!this.started) return;
    const now = performance.now();
    if (now - this.lastBeepAt < 420) return;
    this.lastBeepAt = now;
    if (kind === 'stall') {
      this.tone(1560, 0.16, { type: 'square', volume: 0.05 });
    } else if (kind === 'gear') {
      this.tone(880, 0.14, { type: 'square', volume: 0.045 });
      this.tone(880, 0.14, { type: 'square', volume: 0.045, delay: 0.18 });
    } else {
      this.tone(1175, 0.12, { type: 'square', volume: 0.04 });
    }
  }
  touchdown(hardness) {
    this.noiseBurst(0.28, { freq: 420, slideTo: 90, volume: 0.14 + hardness * 0.3 });
    this.tone(64, 0.3, { type: 'sine', volume: 0.16 + hardness * 0.2, slideTo: 38 });
    if (hardness > 0.55) this.noiseBurst(0.5, { freq: 1400, slideTo: 200, volume: 0.2 });
  }
  crash() {
    this.noiseBurst(1.1, { freq: 2600, slideTo: 70, volume: 0.5 });
    this.tone(52, 1.0, { type: 'sine', volume: 0.4, slideTo: 26 });
  }
  splash() {
    this.noiseBurst(0.7, { type: 'bandpass', freq: 900, slideTo: 300, volume: 0.3 });
  }
  cargoRelease() {
    this.tone(340, 0.18, { type: 'triangle', volume: 0.12, slideTo: 170 });
    this.noiseBurst(0.2, { type: 'bandpass', freq: 1200, volume: 0.1 });
  }
  cargoLanded(good) {
    if (good) {
      this.objectiveDone();
    } else {
      this.tone(220, 0.4, { type: 'triangle', volume: 0.14, slideTo: 147 });
    }
  }
  thunder(distance) {
    const closeness = clamp(1 - distance / 6000, 0.15, 1);
    this.noiseBurst(lerp(2.6, 0.9, closeness), {
      freq: lerp(160, 900, closeness), slideTo: 45,
      volume: 0.12 + closeness * 0.34, delay: distance / 343,
    });
  }
  fanfare(stars) {
    const notes = [523, 659, 784, 1047];
    notes.forEach((freq, i) => {
      this.tone(freq, 0.5, { type: 'triangle', volume: 0.15, delay: i * 0.13 });
    });
    if (stars >= 3) {
      this.tone(1319, 0.8, { type: 'sine', volume: 0.16, delay: 0.55 });
      this.tone(1568, 0.9, { type: 'sine', volume: 0.12, delay: 0.68 });
    }
  }
  // --- menu ambience: a slow two-chord pad, quiet enough to talk over -------
  startPad() {
    if (!this.started || this.padNodes) return;
    const ctx = this.ctx;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.gain.setTargetAtTime(0.045, ctx.currentTime, 1.6);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 720;
    filter.connect(gain);
    gain.connect(this.master);
    const oscs = [];
    const chords = [[146.8, 220, 293.7, 370], [123.5, 185, 246.9, 293.7]];
    chords[0].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      osc.type = i < 2 ? 'sine' : 'triangle';
      osc.frequency.value = freq;
      osc.detune.value = (i - 1.5) * 4;
      const oscGain = ctx.createGain();
      oscGain.gain.value = 0.25;
      osc.connect(oscGain);
      oscGain.connect(filter);
      osc.start();
      oscs.push({ osc, oscGain });
    });
    this.padNodes = { gain, oscs, chordIndex: 0, timer: 0 };
  }
  updatePad(dt) {
    if (!this.padNodes) return;
    const pad = this.padNodes;
    pad.timer += dt;
    if (pad.timer > 7) {
      pad.timer = 0;
      pad.chordIndex = 1 - pad.chordIndex;
      const chords = [[146.8, 220, 293.7, 370], [123.5, 185, 246.9, 293.7]];
      const now = this.ctx.currentTime;
      pad.oscs.forEach((entry, i) => {
        entry.osc.frequency.setTargetAtTime(chords[pad.chordIndex][i], now, 2.2);
      });
    }
  }
  stopPad() {
    if (!this.padNodes) return;
    const pad = this.padNodes;
    pad.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.5);
    const oscs = pad.oscs;
    setTimeout(() => oscs.forEach((entry) => {
      try { entry.osc.stop(); } catch (err) { /* already stopped */ }
    }), 1800);
    this.padNodes = null;
  }
}
