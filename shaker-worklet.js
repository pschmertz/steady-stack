// Shaker sound model after Perry Cook's PhISM (physically informed stochastic event modeling),
// the approach behind the STK "Shakers" instruments. Many small random collisions (beads or jingles)
// each inject a grain of noise into a few resonators that stand in for the shell or the metal discs.
// The "energy" parameter is how hard the instrument is being shaken right now (0 to 1).
const MODELS = {
  // n: colliding objects, sysMs: how long the rattling carries on after a shake, sndMs: length of one grain,
  // res: [frequency Hz, pole radius at 22.05 kHz, gain], jitter: random retuning per collision (from resonator jf up).
  // Output level is measured and set automatically when a model is selected.
  mar:     { n: 25,   sysMs: 20,  sndMs: 0.9, res: [[3200, 0.96, 1]] },
  tamb:    { n: 32,   sysMs: 95,  sndMs: 0.9, res: [[2300, 0.96, 0.25], [5600, 0.995, 0.8], [8100, 0.995, 1]], jitter: 0.05, jf: 1 },
  sleigh:  { n: 32,   sysMs: 190, sndMs: 1.4, res: [[2500, 0.997, 1], [5300, 0.997, 1], [6500, 0.997, 1], [8300, 0.997, 0.8], [9800, 0.997, 0.6]], jitter: 0.03, jf: 0 },
  cabasa:  { n: 512,  sysMs: 14,  sndMs: 1.1, res: [[3000, 0.7, 1]] },
  shekere: { n: 64,   sysMs: 40,  sndMs: 1.1, res: [[5500, 0.6, 1]] },
  egg:     { n: 40,   sysMs: 12,  sndMs: 0.8, res: [[6800, 0.85, 1]] },
  bamboo:  { n: 1.25, sysMs: 500, sndMs: 1.0, res: [[2800, 0.995, 1], [2240, 0.995, 0.8], [3360, 0.995, 0.8]], jitter: 0.02, jf: 0 },
  rattle:  { n: 8,    sysMs: 28,  sndMs: 1.0, res: [[1800, 0.97, 1], [4200, 0.95, 0.5]] },
  spray:   { n: 2,    sysMs: 60,  sndMs: 1.0, res: [[1400, 0.99, 0.6], [2900, 0.992, 1], [5200, 0.99, 0.5]] },
  dice:    { n: 5,    sysMs: 60,  sndMs: 1.2, res: [[700, 0.96, 1], [1500, 0.95, 0.6]] },
  coins:   { n: 12,   sysMs: 80,  sndMs: 1.0, res: [[2100, 0.997, 0.6], [4500, 0.997, 1], [8800, 0.997, 0.8], [10700, 0.997, 0.5]], jitter: 0.04, jf: 0 },
  match:   { n: 30,   sysMs: 22,  sndMs: 0.8, res: [[1900, 0.9, 1], [4800, 0.8, 0.5]] },
  pills:   { n: 20,   sysMs: 25,  sndMs: 0.9, res: [[2600, 0.93, 1], [6000, 0.9, 0.4]] },
  ice:     { n: 8,    sysMs: 55,  sndMs: 1.5, res: [[1100, 0.985, 0.8], [2700, 0.99, 1], [6200, 0.985, 0.5]], jitter: 0.03, jf: 0 },
  rain:    { n: 30,   sysMs: 60,  sndMs: 1.2, res: [[1800, 0.9, 0.5], [3400, 0.93, 1], [5200, 0.9, 0.7]], jitter: 0.15, jf: 0 },
  ocean:   { n: 400,  sysMs: 120, sndMs: 1.5, res: [[700, 0.6, 1], [2400, 0.5, 0.6]] }
};

class Shaker extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [{ name: 'energy', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' }];
  }
  constructor(options) {
    super();
    this.r = [];
    this.use(options && options.processorOptions && options.processorOptions.kind);
    this.port.onmessage = ev => this.use(ev.data);
  }
  use(kind) {
    const m = MODELS[kind] || MODELS.tamb, sr = sampleRate;
    this.m = m;
    this.sys = Math.exp(-1 / (m.sysMs / 1000 * sr));
    this.sndDecay = Math.exp(-1 / (m.sndMs / 1000 * sr));
    this.p = m.n / 1024 * (22050 / sr);                       // chance of a collision on any one sample
    this.gain = Math.log(Math.max(2, m.n)) / Math.log(4) * 40 / m.n;
    this.r = m.res.map(([f, rad, g]) => {
      const R = Math.pow(rad, 22050 / sr);
      return { f, R, g, a1: -2 * R * Math.cos(2 * Math.PI * f / sr), a2: R * R, y1: 0, y2: 0 };
    });
    // Measure this model at full shake and set its level, so every instrument is about as loud.
    this.scale = 1; this.reset();
    const buf = new Float32Array(Math.floor(sr * 0.6));
    this.render(buf, 1);
    let sq = 0, pk = 1e-6;
    for (let i = 0; i < buf.length; i++) { sq += buf[i] * buf[i]; const a = Math.abs(buf[i]); if (a > pk) pk = a; }
    this.scale = Math.min(0.16 / (Math.sqrt(sq / buf.length) || 1e-6), 0.8 / pk);
    this.reset();
  }
  reset() {
    this.e = 0; this.snd = 0; this.z1 = 0; this.z2 = 0;
    for (const q of this.r) q.y1 = q.y2 = 0;
  }
  render(out, ein) {
    const m = this.m, r = this.r, sr = sampleRate, jf = m.jf || 0;
    for (let i = 0; i < out.length; i++) {
      this.e *= this.sys;
      if (ein > this.e) this.e = ein;
      if (Math.random() < this.p) {
        this.snd += this.gain * this.e;
        if (m.jitter) for (let k = jf; k < r.length; k++) {    // each bead or jingle lands at a slightly different pitch
          const f = r[k].f * (1 + m.jitter * (Math.random() * 2 - 1));
          r[k].a1 = -2 * r[k].R * Math.cos(2 * Math.PI * f / sr);
        }
      }
      const x = this.snd * (Math.random() * 2 - 1);
      this.snd *= this.sndDecay;
      let sum = 0;
      for (let k = 0; k < r.length; k++) {
        const q = r[k], y = x * q.g - q.a1 * q.y1 - q.a2 * q.y2;
        q.y2 = q.y1; q.y1 = y; sum += y;
      }
      out[i] = (sum - this.z2) * this.scale;
      this.z2 = this.z1; this.z1 = sum;
    }
  }
  process(inputs, outputs, parameters) {
    const out = outputs[0][0];
    this.render(out, parameters.energy[0]);
    for (let c = 1; c < outputs[0].length; c++) outputs[0][c].set(out);
    return true;
  }
}
registerProcessor('shaker', Shaker);
