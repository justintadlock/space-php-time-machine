// ---------- Sound: all synthesized with Web Audio, no files ----------
export const Sound = (() => {
  let ctx = null, master = null, muted = false;
  try { muted = localStorage.getItem("ptm-muted") === "1"; } catch (e) {}
  function ac() {
    if (!ctx) {
      try { ctx = new (window.AudioContext || window.webkitAudioContext)(); master = ctx.createGain(); master.gain.value = 0.7; master.connect(ctx.destination); } catch (e) { return null; }
    }
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    return ctx;
  }
  function tone(f, o) {
    o = o || {}; if (muted) return; const c = ac(); if (!c) return;
    const t = c.currentTime + (o.delay || 0), dur = o.dur || 0.12;
    const osc = c.createOscillator(), g = c.createGain();
    osc.type = o.type || "sine"; osc.frequency.setValueAtTime(f, t);
    if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(o.vol || 0.12, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g); g.connect(master); osc.start(t); osc.stop(t + dur + 0.05);
  }
  function rumble(o) {
    o = o || {}; if (muted) return; const c = ac(); if (!c) return;
    const t = c.currentTime + (o.delay || 0), dur = o.dur || 1.4;
    const buf = c.createBuffer(1, Math.floor(c.sampleRate * dur), c.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const src = c.createBufferSource(); src.buffer = buf;
    const filt = c.createBiquadFilter(); filt.type = "lowpass"; filt.frequency.setValueAtTime(o.from || 300, t); filt.frequency.exponentialRampToValueAtTime(o.to || 1600, t + dur * 0.6);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(o.vol || 0.35, t + 0.15); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filt); filt.connect(g); g.connect(master); src.start(t); src.stop(t + dur);
  }
  return {
    get muted() { return muted; },
    setMuted(m) { muted = m; try { localStorage.setItem("ptm-muted", m ? "1" : "0"); } catch (e) {} },
    unlock() { ac(); },
    click() { tone(1200, { type: "triangle", dur: 0.04, vol: 0.06 }); },
    load() { tone(520, { type: "square", to: 880, dur: 0.07, vol: 0.05 }); tone(1760, { type: "sine", dur: 0.05, vol: 0.04, delay: 0.06 }); },
    unload() { tone(700, { type: "square", to: 330, dur: 0.09, vol: 0.05 }); },
    armed() { tone(880, { type: "sine", dur: 0.08, vol: 0.08 }); tone(1175, { type: "sine", dur: 0.12, vol: 0.08, delay: 0.09 }); },
    hint() { rumble({ dur: 0.18, vol: 0.06, from: 2000, to: 3000 }); tone(988, { dur: 0.1, vol: 0.07, delay: 0.2 }); tone(1319, { dur: 0.14, vol: 0.07, delay: 0.32 }); },
    abort() { tone(196, { type: "sawtooth", dur: 0.22, vol: 0.1 }); tone(147, { type: "sawtooth", dur: 0.32, vol: 0.1, delay: 0.24 }); },
    tick() { tone(1000, { dur: 0.09, vol: 0.12 }); },
    ignition() { tone(1500, { dur: 0.4, vol: 0.12 }); rumble({ dur: 1.0, vol: 0.25, from: 200, to: 900 }); },
    liftoff() { rumble({ dur: 1.8, vol: 0.4, from: 150, to: 2200 }); [523, 659, 784, 1047].forEach((f, i) => tone(f, { type: "triangle", dur: 0.22, vol: 0.09, delay: 0.25 + i * 0.09 })); },
    complete() { [392, 523, 659, 784, 659, 1047].forEach((f, i) => tone(f, { type: "triangle", dur: i === 5 ? 0.7 : 0.18, vol: 0.1, delay: i * 0.13 })); rumble({ dur: 2.4, vol: 0.18, from: 120, to: 600 }); }
  };
})();
