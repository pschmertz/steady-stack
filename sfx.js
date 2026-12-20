// Shared sound effects for Shake Kit and Swing Derby: bat crack, crowd, breaking glass, breaking plate.
// Everything is synthesized. Each effect plays into a small "room" (a generated echo and reverb) so it
// sounds like it happened somewhere instead of inside the phone.
function makeSfx(ctx, master, noiseBuf) {
  const sr = ctx.sampleRate, rnd = Math.random;
  const F = (type, f, q) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; };
  const A = v => { const g = ctx.createGain(); g.gain.value = v; return g; };
  const link = (...n) => { for (let i = 0; i < n.length - 1; i++) n[i].connect(n[i + 1]); return n[n.length - 1]; };
  const nz = (t, stop) => { const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true; s.start(t, rnd() * 0.9); s.stop(stop); return s; };

  // The room: a few distinct echoes (stands, back wall) followed by a decaying wash.
  const room = ctx.createConvolver(); room.normalize = false;
  (() => {
    const n = Math.floor(sr * 1.7), buf = ctx.createBuffer(2, n, sr);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      for (let i = Math.floor(sr * 0.03); i < n; i++) d[i] = (rnd() * 2 - 1) * Math.pow(1 - i / n, 3.4) * 0.035;
      [[0.085, 0.75], [0.15, -0.5], [0.24, 0.4], [0.37, -0.25]].forEach(([s, g]) => { d[Math.floor(sr * (s + c * 0.007))] += g; });
    }
    room.buffer = buf;
  })();
  link(room, F('lowpass', 5200, 0.5), master);
  // A bus for one sound: straight to the output, plus a share sent through the room.
  const bus = send => { const b = A(1); b.connect(master); link(b, A(send), room); return b; };

  function burst(b, t, type, freq, q, dur, gain, attack) {
    const g = A(0);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + (attack || 0.002)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    link(nz(t, t + dur + 0.02), F(type, freq, q), g, b);
  }
  function ping(b, t, f0, f1, dur, gain, attack) {
    if (f0 > 17000) return;
    const o = ctx.createOscillator(), g = A(0);
    o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + (attack || 0.001)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    link(o, g, b); o.start(t); o.stop(t + dur + 0.02);
  }

  // Bat on ball. Contact lasts about a millisecond, so the sound is a broadband click, then the bat's own
  // bending modes ringing for a few hundredths of a second. The echoes off the stands come from the room.
  function crack(t, v) {
    const b = bus(0.45);
    burst(b, t, 'bandpass', 2600, 0.5, 0.004, v * 1.5, 0.0005);
    burst(b, t, 'highpass', 900, 0.7, 0.02, v * 0.9, 0.0005);
    ping(b, t, 640, 600, 0.03, v * 1.3); ping(b, t, 1380, 1320, 0.022, v * 1.1); ping(b, t, 2350, 2280, 0.013, v * 0.6);
    ping(b, t, 195, 150, 0.045, v * 0.8);
  }

  // A crowd is two things at once: a roar (broadband, strongest between 500 and 1500 Hz, constantly shifting)
  // and individual voices yelling on a rising pitch. Claps and a few whistles sit on top.
  function crowd(t, level, dur) {
    const b = bus(0.3);
    b.gain.setValueAtTime(0.0001, t); b.gain.exponentialRampToValueAtTime(level * 0.55, t + 0.5);
    b.gain.setValueAtTime(level * 0.55, t + dur * 0.55); b.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const end = t + dur + 0.1;
    [[450, 0.7, 1], [700, 0.9, 1], [1000, 1, 0.9], [1500, 1.1, 0.7], [2300, 1.2, 0.45], [3300, 1.4, 0.25]].forEach(([f, q, g]) => {
      const band = A(g * 0.34), bp = F('bandpass', f, q);
      [0.4 + rnd() * 1.2, 2 + rnd() * 3].forEach(rate => { const l = ctx.createOscillator(), d = A(g * 0.11); l.frequency.value = rate; link(l, d); d.connect(band.gain); l.start(t); l.stop(end); });
      const wob = ctx.createOscillator(), wd = A(f * 0.12); wob.frequency.value = 0.3 + rnd(); link(wob, wd); wd.connect(bp.frequency); wob.start(t); wob.stop(end);
      link(nz(t, end), bp, band, b);
    });
    for (let k = Math.round(8 + level * 10); k > 0; k--) {     // voices
      const f0 = 130 + rnd() * 300, ts = t + rnd() * 0.5, te = Math.min(t + dur, ts + 0.8 + rnd() * Math.max(0.2, dur - 1.2));
      const o = ctx.createOscillator(), g = A(0), vib = ctx.createOscillator(), vd = A(f0 * 0.025);
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(f0 * 0.82, ts); o.frequency.linearRampToValueAtTime(f0 * 1.15, ts + 0.3 + rnd() * 0.2); o.frequency.linearRampToValueAtTime(f0 * 0.92, te);
      vib.frequency.value = 4 + rnd() * 3; link(vib, vd); vd.connect(o.frequency);
      g.gain.setValueAtTime(0.0001, ts); g.gain.exponentialRampToValueAtTime(0.15, ts + 0.15); g.gain.setValueAtTime(0.15, te - 0.4); g.gain.exponentialRampToValueAtTime(0.0001, te);
      link(o, F('bandpass', 720 + rnd() * 260, 4), g, b); link(o, F('bandpass', 1150 + rnd() * 400, 5), g);
      o.start(ts); o.stop(te + 0.05); vib.start(ts); vib.stop(te + 0.05);
    }
    for (let k = Math.round(level * dur * 34); k > 0; k--)       // claps
      burst(b, t + 0.2 + rnd() * Math.max(0.1, dur - 0.5), 'bandpass', 1500 + rnd() * 1900, 1.3, 0.016, 0.14 + rnd() * 0.22);
    for (let k = Math.round(level * 3); k > 0; k--) { const f = 2100 + rnd() * 900; ping(b, t + 0.3 + rnd() * dur * 0.5, f, f * 1.25, 0.3, 0.05, 0.05); }
  }

  // One fragment landing: a tiny click and two or three partials that are not harmonics of each other,
  // which is what makes glass and ceramic sound like glass and ceramic instead of a beep.
  function shard(b, t, f, dur, gain, glass) {
    ping(b, t, f, f, dur, gain);
    ping(b, t, f * (2.3 + rnd() * 0.5), f * 2.5, dur * 0.6, gain * 0.5);
    if (glass && rnd() < 0.6) ping(b, t, f * (4.1 + rnd() * 1.2), f * 4.6, dur * 0.35, gain * 0.25);
    burst(b, t, 'bandpass', Math.min(15000, f * 1.5), 2, 0.004, gain * 1.5, 0.0005);
  }
  // Breaking: the crash, a dense spray of fragments that thins out over about a second, and a few pieces
  // that bounce to rest. Glass is high and rings; a plate is lower, shorter and clatters.
  function shatter(t, v, glass) {
    let b = bus(glass ? 0.3 : 0.2);
    if (!glass) { const lp = F('lowpass', 5500, 0.5); lp.connect(b); b = lp; }
    burst(b, t, 'highpass', glass ? 1800 : 500, 0.7, glass ? 0.09 : 0.06, v * 0.85, 0.0005);
    burst(b, t, 'bandpass', glass ? 6000 : 1800, 0.8, 0.03, v * 0.9, 0.0005);
    ping(b, t, glass ? 260 : 180, glass ? 140 : 90, 0.05, v * 0.7);
    for (let k = glass ? 36 : 20; k > 0; k--) {
      const d = -Math.log(1 - rnd() * 0.97) * (glass ? 0.3 : 0.14);
      const f = glass ? 1800 * Math.pow(6.5, rnd()) : 500 * Math.pow(7, rnd());
      shard(b, t + d, f, glass ? 0.04 + rnd() * 0.3 : 0.015 + rnd() * 0.07, v * (glass ? 0.16 : 0.26) * Math.exp(-d * 2.2) * (0.4 + rnd() * 0.6), glass);
    }
    for (let p = glass ? 4 : 5; p > 0; p--) {
      const f = glass ? 3000 * Math.pow(3, rnd()) : 900 * Math.pow(2.9, rnd());
      let at = t + 0.18 + rnd() * 0.3, gap = 0.11 + rnd() * 0.08, g = v * (glass ? 0.14 : 0.24);
      for (let j = 0; j < 5; j++) { shard(b, at, f * (1 + (rnd() - 0.5) * 0.01), glass ? 0.07 : 0.03, g, glass); at += gap; gap *= 0.68; g *= 0.62; }
    }
  }
  return { crack, crowd, shatter };
}
