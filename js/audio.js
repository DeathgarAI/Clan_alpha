"use strict";
const MUSIC_VOL = 0.8;
const AU = {
  ctx: null,
  master: null,
  musicBus: null,
  drone: [],
  ready: false,
  musicTimer: null,
  sfxBus: null,
  lastStep: 2,
  roots: [73.4, 82.4, 87.3, 98, 110, 98, 104, 110, 123.5, 130.8, 146.8, 164.8],
};
function audioInit() {
  if (AU.ready) return;
  try {
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return;
    if (AU.ctx && AU.ctx.close) {
      try {
        AU.ctx.close();
      } catch (_) {}
    }
    AU.ctx = new C();
    AU.master = AU.ctx.createGain();
    AU.master.gain.value = S && S.muted ? 0 : 0.5;
    AU.master.connect(AU.ctx.destination);
    const sfxOn = typeof getPref !== "function" || getPref("sfx") !== false;
    AU.sfxBus = AU.ctx.createGain();
    AU.sfxBus.gain.value = sfxOn ? 1 : 0;
    AU.sfxBus.connect(AU.master);
    const len = AU.ctx.sampleRate * 2;
    const crack = AU.ctx.createBuffer(1, len, AU.ctx.sampleRate);
    const cd = crack.getChannelData(0);
    for (let i = 0; i < len; i++)
      cd[i] = (uiRnd() * 2 - 1) * Math.pow(uiRnd(), 9) * 0.9;
    const cs = AU.ctx.createBufferSource();
    cs.buffer = crack;
    cs.loop = true;
    const bp = AU.ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 1000;
    bp.Q.value = 0.8;
    const cg = AU.ctx.createGain();
    cg.gain.value = 0.07;
    cs.connect(bp);
    bp.connect(cg);
    cg.connect(AU.sfxBus);
    cs.start();
    const wind = AU.ctx.createBuffer(1, len, AU.ctx.sampleRate);
    const wd = wind.getChannelData(0);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      lp = (lp + (uiRnd() * 2 - 1) * 0.02) * 0.98;
      wd[i] = lp * 8;
    }
    const ws = AU.ctx.createBufferSource();
    ws.buffer = wind;
    ws.loop = true;
    const lf = AU.ctx.createBiquadFilter();
    lf.type = "lowpass";
    lf.frequency.value = 320;
    const wg = AU.ctx.createGain();
    wg.gain.value = 0.05;
    ws.connect(lf);
    lf.connect(wg);
    wg.connect(AU.sfxBus);
    ws.start();
    const lfo = AU.ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lg = AU.ctx.createGain();
    lg.gain.value = 0.025;
    lfo.connect(lg);
    lg.connect(wg.gain);
    lfo.start();
    [1, 1.5].forEach((m) => {
      const o = AU.ctx.createOscillator();
      o.type = "triangle";
      o.frequency.value = AU.roots[0] * m;
      const g = AU.ctx.createGain();
      g.gain.value = 0.04;
      const f = AU.ctx.createBiquadFilter();
      f.type = "lowpass";
      f.frequency.value = 520;
      o.connect(f);
      f.connect(g);
      g.connect(AU.sfxBus);
      o.start();
      AU.drone.push(o);
    });

    // Шина генеративной музыки + мягкое эхо (delay -> lowpass -> feedback)
    AU.musicBus = AU.ctx.createGain();
    const musicOn = typeof getPref !== "function" || getPref("music") !== false;
    AU.musicBus.gain.value = musicOn ? MUSIC_VOL : 0;
    const dry = AU.ctx.createGain();
    dry.gain.value = 0.85;
    const del = AU.ctx.createDelay(1.0);
    del.delayTime.value = 0.38;
    const df = AU.ctx.createBiquadFilter();
    df.type = "lowpass";
    df.frequency.value = 1150;
    const fb = AU.ctx.createGain();
    fb.gain.value = 0.34;
    const wet = AU.ctx.createGain();
    wet.gain.value = 0.42;
    AU.musicBus.connect(dry);
    dry.connect(AU.master);
    AU.musicBus.connect(del);
    del.connect(df);
    df.connect(fb);
    fb.connect(del);
    df.connect(wet);
    wet.connect(AU.master);

    AU.ready = true;
    scheduleMusic(1600);
  } catch (e) {
    console.warn("audioInit failed:", e);
    if (AU.ctx && AU.ctx.close) {
      try {
        AU.ctx.close();
      } catch (_) {}
    }
    AU.ctx = null;
    AU.master = null;
    AU.sfxBus = null;
    AU.musicBus = null;
    AU.drone = [];
    AU.ready = false;
  }
}
function setMusicEnabled(on) {
  if (!AU.ready || !AU.musicBus || !AU.ctx) return;
  try {
    AU.musicBus.gain.setTargetAtTime(
      on ? MUSIC_VOL : 0,
      AU.ctx.currentTime,
      0.15,
    );
  } catch (e) {}
}

function setSfxEnabled(on) {
  if (!AU.ready || !AU.sfxBus || !AU.ctx) return;
  try {
    AU.sfxBus.gain.setTargetAtTime(on ? 1 : 0, AU.ctx.currentTime, 0.08);
  } catch (e) {}
}

function playMusicNote(freq, dur = 3.2, vol = 0.08, delay = 0, pad = false) {
  if (!AU.ready || !AU.musicBus || !AU.ctx) return;
  try {
    const t = AU.ctx.currentTime + delay;
    const atk = pad ? 0.24 : 0.035;
    const o1 = AU.ctx.createOscillator(),
      o2 = AU.ctx.createOscillator();
    o1.type = "sine";
    o1.frequency.setValueAtTime(freq, t);
    o2.type = pad ? "sine" : "triangle";
    o2.frequency.setValueAtTime(pad ? freq * 1.003 : freq * 2, t);
    const f = AU.ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = pad ? 1400 : 1800;
    const g1 = AU.ctx.createGain(),
      g2 = AU.ctx.createGain();
    g1.gain.setValueAtTime(0, t);
    g1.gain.linearRampToValueAtTime(vol, t + atk);
    g1.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    g2.gain.setValueAtTime(0, t);
    g2.gain.linearRampToValueAtTime(vol * (pad ? 0.45 : 0.16), t + atk);
    g2.gain.exponentialRampToValueAtTime(0.0001, t + dur * (pad ? 1 : 0.7));
    o1.connect(f);
    o2.connect(g2);
    g2.connect(f);
    f.connect(g1);
    g1.connect(AU.musicBus);
    o1.start(t);
    o2.start(t);
    o1.stop(t + dur + 0.08);
    o2.stop(t + dur + 0.08);
  } catch (e) {}
}
function scheduleMusic(waitMs) {
  if (AU.musicTimer) clearTimeout(AU.musicTimer);
  AU.musicTimer = setTimeout(
    () => {
      if (!AU.ready || !AU.ctx) return;
      const muted =
        typeof S === "undefined" ||
        !S ||
        S.muted ||
        (typeof getPref === "function" && getPref("music") === false);
      if (
        muted ||
        (typeof document !== "undefined" && document.hidden) ||
        AU.ctx.state !== "running"
      ) {
        scheduleMusic(2500);
        return;
      }
      const era = S.era || 0,
        root = AU.roots[era] || 110;
      const base = root < 105 ? root * 4 : root * 2;
      const scale =
        era <= 2
          ? [-5, 0, 3, 5, 7, 10, 12, 15]
          : era <= 6
            ? [-5, 0, 2, 3, 5, 7, 9, 12, 14]
            : era <= 9
              ? [0, 2, 4, 7, 9, 11, 12, 14, 16]
              : [0, 4, 7, 11, 12, 14, 19];
      const pad = era >= 10;
      const mr = Math.random;
      const roll = mr();
      const count = roll < 0.35 ? 1 : roll < 0.85 ? (mr() < 0.5 ? 2 : 3) : 1;
      let tOff = 0;
      for (let i = 0; i < count; i++) {
        const stepDelta =
          mr() < 0.7 ? (mr() < 0.5 ? -1 : 1) : mr() < 0.5 ? -2 : 2;
        AU.lastStep = Math.max(
          0,
          Math.min(scale.length - 1, (AU.lastStep ?? 2) + stepDelta),
        );
        const freq = base * Math.pow(2, scale[AU.lastStep] / 12);
        const dur = (pad ? 4.2 : 2.6) + mr() * 1.8;
        playMusicNote(freq, dur, 0.075 + mr() * 0.025, tOff, pad);
        if (i === 0 && roll >= 0.85) {
          const harm = scale[Math.min(scale.length - 1, AU.lastStep + 2)];
          playMusicNote(
            base * Math.pow(2, harm / 12),
            dur * 1.1,
            0.05,
            tOff + 0.04,
            pad,
          );
        }
        tOff += (pad ? 0.95 : 0.42) + mr() * 0.45;
      }
      scheduleMusic(3800 + mr() * 4400);
    },
    waitMs != null ? waitMs : 4000,
  );
}
function droneEra(e) {
  if (!AU.ready) return;
  try {
    const r = AU.roots[e] || 110;
    AU.drone.forEach((o, i) =>
      o.frequency.exponentialRampToValueAtTime(
        r * [1, 1.5][i],
        AU.ctx.currentTime + 2,
      ),
    );
  } catch (x) {}
}
function tone(f, dur, type = "sine", vol = 0.15, delay = 0, glide) {
  if (!AU.ready || (S && S.muted)) return;
  if (typeof getPref === "function" && getPref("sfx") === false) return;
  try {
    const t = AU.ctx.currentTime + delay;
    const o = AU.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (glide) o.frequency.exponentialRampToValueAtTime(glide, t + dur);
    const g = AU.ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(AU.master);
    o.start(t);
    o.stop(t + dur + 0.05);
  } catch (e) {}
}
function noiseHit(dur = 0.08, freq = 900, vol = 0.2, delay = 0) {
  if (!AU.ready || (S && S.muted)) return;
  if (typeof getPref === "function" && getPref("sfx") === false) return;
  try {
    const t = AU.ctx.currentTime + delay;
    const len = Math.floor(AU.ctx.sampleRate * dur);
    const b = AU.ctx.createBuffer(1, len, AU.ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (uiRnd() * 2 - 1) * (1 - i / len);
    const s = AU.ctx.createBufferSource();
    s.buffer = b;
    const f = AU.ctx.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.value = freq;
    const g = AU.ctx.createGain();
    g.gain.value = vol;
    s.connect(f);
    f.connect(g);
    g.connect(AU.master);
    s.start(t);
  } catch (e) {}
}
const SFX = {
  click: () => tone(760, 0.05, "sine", 0.06),
  craft: () => {
    noiseHit(0.06, 1100, 0.22);
    tone(190, 0.09, "square", 0.08, 0.02);
  },
  birth: () => {
    tone(523, 0.4, "sine", 0.12);
    tone(659, 0.5, "sine", 0.1, 0.12);
  },
  death: () => {
    tone(110, 1.1, "sine", 0.16);
    tone(138, 1.2, "sine", 0.1, 0.1);
  },
  event: () => {
    tone(392, 0.18, "triangle", 0.12);
    tone(523, 0.24, "triangle", 0.1, 0.1);
  },
  tech: () => {
    tone(440, 0.15, "sine", 0.1);
    tone(554, 0.15, "sine", 0.1, 0.09);
    tone(659, 0.3, "sine", 0.12, 0.18);
  },
  war: () => {
    tone(85, 0.3, "sine", 0.3, 0, 42);
    noiseHit(0.15, 300, 0.25);
  },
  raid: () => {
    tone(70, 0.35, "sine", 0.3, 0, 40);
    noiseHit(0.2, 500, 0.3, 0.05);
  },
  win: () => {
    [523, 659, 784].forEach((f, i) => tone(f, 0.35, "sine", 0.12, i * 0.11));
  },
  stage: () => {
    [392, 523, 659, 784, 1046].forEach((f, i) =>
      tone(f, 0.5, "triangle", 0.13, i * 0.13),
    );
  },
  error: () => tone(140, 0.14, "square", 0.08),
  chop: () => {
    noiseHit(0.09, 600, 0.24);
    tone(150, 0.12, "triangle", 0.07, 0.02);
  },
  splash: () => {
    noiseHit(0.14, 1800, 0.16);
    tone(420, 0.14, "sine", 0.06, 0, 700);
  },
  launch: () => {
    noiseHit(0.9, 250, 0.3);
    tone(60, 1.2, "sawtooth", 0.12, 0, 220);
  },
};
/* === БЕЗОПАСНЫЙ ЭКСПОРТ ДЛЯ VITEST (в браузере module не определён, блок пропускается) === */
/* === НЕ УДАЛЯТЬ, НУЖНО ДЛЯ ТЕСТИРОВАНИЯ === */
if (typeof module !== "undefined" && module.exports) {
  Object.assign(globalThis, {
    AU,
    audioInit,
    droneEra,
    tone,
    noiseHit,
    SFX,
    setMusicEnabled,
    setSfxEnabled,
  });
  module.exports = {
    AU,
    audioInit,
    droneEra,
    tone,
    noiseHit,
    SFX,
    setMusicEnabled,
    setSfxEnabled,
  };
}
