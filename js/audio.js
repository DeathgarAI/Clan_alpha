"use strict";
/* ============================ ЗВУК ============================ */
const AU = { ctx: null, master: null, drone: [], ready: false, roots: [73.4, 82.4, 87.3, 98, 110, 98, 104, 110, 123.5, 130.8, 146.8, 164.8] };
function audioInit() {
  if (AU.ready) return;
  try {
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
    AU.ctx = new C(); AU.master = AU.ctx.createGain(); AU.master.gain.value = (S && S.muted) ? 0 : .5; AU.master.connect(AU.ctx.destination);
    const len = AU.ctx.sampleRate * 2;
    const crack = AU.ctx.createBuffer(1, len, AU.ctx.sampleRate); const cd = crack.getChannelData(0);
    for (let i = 0; i < len; i++)cd[i] = (rnd() * 2 - 1) * Math.pow(rnd(), 9) * .9;
    const cs = AU.ctx.createBufferSource(); cs.buffer = crack; cs.loop = true;
    const bp = AU.ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 1400; bp.Q.value = .8;
    const cg = AU.ctx.createGain(); cg.gain.value = .22; cs.connect(bp); bp.connect(cg); cg.connect(AU.master); cs.start();
    const wind = AU.ctx.createBuffer(1, len, AU.ctx.sampleRate); const wd = wind.getChannelData(0); let lp = 0;
    for (let i = 0; i < len; i++) { lp = (lp + (rnd() * 2 - 1) * .02) * .98; wd[i] = lp * 8 }
    const ws = AU.ctx.createBufferSource(); ws.buffer = wind; ws.loop = true;
    const lf = AU.ctx.createBiquadFilter(); lf.type = "lowpass"; lf.frequency.value = 320;
    const wg = AU.ctx.createGain(); wg.gain.value = .05; ws.connect(lf); lf.connect(wg); wg.connect(AU.master); ws.start();
    const lfo = AU.ctx.createOscillator(); lfo.frequency.value = .07; const lg = AU.ctx.createGain(); lg.gain.value = .025; lfo.connect(lg); lg.connect(wg.gain); lfo.start();
    [1, 1.5].forEach(m => { const o = AU.ctx.createOscillator(); o.type = "triangle"; o.frequency.value = AU.roots[0] * m; const g = AU.ctx.createGain(); g.gain.value = .028; const f = AU.ctx.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 520; o.connect(f); f.connect(g); g.connect(AU.master); o.start(); AU.drone.push(o) });
    AU.ready = true;
  } catch (e) { }
}
function droneEra(e) { if (!AU.ready) return; try { const r = AU.roots[e] || 110; AU.drone.forEach((o, i) => o.frequency.exponentialRampToValueAtTime(r * [1, 1.5][i], AU.ctx.currentTime + 2)) } catch (x) { } }
function tone(f, dur, type = "sine", vol = .15, delay = 0, glide) {
  if (!AU.ready || (S && S.muted)) return;
  try {
    const t = AU.ctx.currentTime + delay; const o = AU.ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); if (glide) o.frequency.exponentialRampToValueAtTime(glide, t + dur);
    const g = AU.ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .012); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    o.connect(g); g.connect(AU.master); o.start(t); o.stop(t + dur + .05)
  } catch (e) { }
}
function noiseHit(dur = .08, freq = 900, vol = .2, delay = 0) {
  if (!AU.ready || (S && S.muted)) return;
  try {
    const t = AU.ctx.currentTime + delay; const len = Math.floor(AU.ctx.sampleRate * dur); const b = AU.ctx.createBuffer(1, len, AU.ctx.sampleRate); const d = b.getChannelData(0);
    for (let i = 0; i < len; i++)d[i] = (rnd() * 2 - 1) * (1 - i / len);
    const s = AU.ctx.createBufferSource(); s.buffer = b; const f = AU.ctx.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = freq;
    const g = AU.ctx.createGain(); g.gain.value = vol; s.connect(f); f.connect(g); g.connect(AU.master); s.start(t)
  } catch (e) { }
}
const SFX = {
  click: () => tone(760, .05, "sine", .06),
  craft: () => { noiseHit(.06, 1100, .22); tone(190, .09, "square", .08, .02) },
  birth: () => { tone(523, .4, "sine", .12); tone(659, .5, "sine", .1, .12) },
  death: () => { tone(110, 1.1, "sine", .16); tone(138, 1.2, "sine", .1, .1) },
  event: () => { tone(392, .18, "triangle", .12); tone(523, .24, "triangle", .1, .1) },
  tech: () => { tone(440, .15, "sine", .1); tone(554, .15, "sine", .1, .09); tone(659, .3, "sine", .12, .18) },
  war: () => { tone(85, .3, "sine", .3, 0, 42); noiseHit(.15, 300, .25) },
  raid: () => { tone(70, .35, "sine", .3, 0, 40); noiseHit(.2, 500, .3, .05) },
  win: () => { [523, 659, 784].forEach((f, i) => tone(f, .35, "sine", .12, i * .11)) },
  stage: () => { [392, 523, 659, 784, 1046].forEach((f, i) => tone(f, .5, "triangle", .13, i * .13)) },
  error: () => tone(140, .14, "square", .08),
  launch: () => { noiseHit(.9, 250, .3); tone(60, 1.2, "sawtooth", .12, 0, 220) }
};
/* === БЕЗОПАСНЫЙ ЭКСПОРТ ДЛЯ VITEST (в браузере module не определён, блок пропускается) === */
/* === НЕ УДАЛЯТЬ, НУЖНО ДЛЯ ТЕСТИРОВАНИЯ === */
if (typeof module !== 'undefined' && module.exports) {
  Object.assign(globalThis, { AU, audioInit, droneEra, tone, noiseHit, SFX });
  module.exports = { AU, audioInit, droneEra, tone, noiseHit, SFX };
}
