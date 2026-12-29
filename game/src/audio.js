// All sound is synthesised with WebAudio — no audio files, no network.
// Granite rumble while a stone slides, a clack on contact, broom swish
// while sweeping, and a soft chime when points go on the board.

export class CurlingAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.slideGain = null;
    this.sweepGain = null;
  }

  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.9;
    this.master.connect(this.ctx.destination);

    // Looping filtered noise: the stone's rumble and the brooms' swish
    // share one buffer, shaped by two different filters.
    const len = this.ctx.sampleRate * 2;
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;      // brown-ish rumble
      data[i] = last * 3.2;
    }
    const mkLoop = (type, freq, q) => {
      const src = this.ctx.createBufferSource();
      src.buffer = buffer; src.loop = true;
      const filter = this.ctx.createBiquadFilter();
      filter.type = type; filter.frequency.value = freq; filter.Q.value = q;
      const gain = this.ctx.createGain(); gain.gain.value = 0;
      src.connect(filter).connect(gain).connect(this.master);
      src.start();
      return gain;
    };
    this.slideGain = mkLoop('lowpass', 420, 0.6);
    this.sweepGain = mkLoop('bandpass', 2400, 0.8);
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.9;
  }

  /** speed: fastest stone on the sheet; sweeping: 0..1 broom effort. */
  updateLoops(speed, sweeping) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const slide = Math.min(0.34, speed * 0.055);
    this.slideGain.gain.setTargetAtTime(speed > 0.05 ? slide : 0, t, 0.08);
    this.sweepGain.gain.setTargetAtTime(sweeping * 0.16, t, 0.05);
  }

  clack(impact) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const strength = Math.min(1, impact / 3.2);
    // Granite knock: a short pitched ping over a noise tick.
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1900 + Math.random() * 500, t);
    osc.frequency.exponentialRampToValueAtTime(720, t + 0.07);
    const og = this.ctx.createGain();
    og.gain.setValueAtTime(0.22 * strength, t);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
    osc.connect(og).connect(this.master);
    osc.start(t); osc.stop(t + 0.12);
  }

  release() { this.blip(520, 0.06, 0.05); }
  click() { this.blip(880, 0.04, 0.04); }

  blip(freq, dur, vol) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle'; osc.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(this.master);
    osc.start(t); osc.stop(t + dur + 0.02);
  }

  score(points) {
    if (!this.ctx || this.muted) return;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    for (let i = 0; i < Math.min(points + 1, notes.length); i++) {
      setTimeout(() => this.blip(notes[i], 0.32, 0.07), i * 110);
    }
  }

  whistle() { this.blip(1560, 0.18, 0.05); }
}
