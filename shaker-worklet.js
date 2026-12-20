// Shaker sound model after Perry Cook's PhISM (physically informed stochastic event modeling),
// the approach behind the STK "Shakers" instruments. Many small random collisions (beads or jingles)
// each inject a grain of noise into a few resonators that stand in for the shell or the metal discs.
// The "energy" parameter is how hard the instrument is being shaken right now (0 to 1).
const MODELS = {
  // n: colliding objects, sysMs: how long the rattling carries on after a shake, sndMs: length of one grain,
  // res: [frequency Hz, pole radius at 22.05 kHz, gain], jitter: random retuning per collision, scale: output level
  mar:  { n: 25, sysMs: 20, sndMs: 0.9, res: [[3200, 0.96, 1]], jitter: 0, scale: 0.016 },
  tamb: { n: 32, sysMs: 95, sndMs: 0.9, res: [[2300, 0.96, 0.25], [5600, 0.995, 0.8], [8100, 0.995, 1]], jitter: 0.05, scale: 0.004 }
};

class Shaker extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [{ name: 'energy', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' }];
  }
  constructor(options) {
    super();
    this.e = 0; this.snd = 0; this.z1 = 0; this.z2 = 0;
    this.use(options && options.processorOptions && options.processorOptions.kind);
    this.port.onmessage = ev => this.use(ev.data);
  }
  use(kind) {
    const m = MODELS[kind] || MODELS.tamb, sr = sampleRate;
    this.m = m;
    this.sys = Math.exp(-1 / (m.sysMs / 1000 * sr));
    this.sndDecay = Math.exp(-1 / (m.sndMs / 1000 * sr));
    this.p = m.n / 1024 * (22050 / sr);                       // chance of a collision on any one sample
    this.gain = Math.log(m.n) / Math.log(4) * 40 / m.n;
    this.r = m.res.map(([f, rad, g]) => {
      const R = Math.pow(rad, 22050 / sr);
      return { f, R, g, a1: -2 * R * Math.cos(2 * Math.PI * f / sr), a2: R * R, y1: 0, y2: 0 };
    });
  }
  process(inputs, outputs, parameters) {
    const out = outputs[0][0], ein = parameters.energy[0], m = this.m, r = this.r, sr = sampleRate;
    for (let i = 0; i < out.length; i++) {
      this.e *= this.sys;
      if (ein > this.e) this.e = ein;
      if (Math.random() < this.p) {
        this.snd += this.gain * this.e;
        if (m.jitter) for (let k = 1; k < r.length; k++) {     // each jingle rings at a slightly different pitch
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
      out[i] = (sum - this.z2) * m.scale;
      this.z2 = this.z1; this.z1 = sum;
    }
    for (let c = 1; c < outputs[0].length; c++) outputs[0][c].set(out);
    return true;
  }
}
registerProcessor('shaker', Shaker);
