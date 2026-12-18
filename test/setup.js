"use strict";
/* test/setup.js — исполняется Vitest ДО тестов. После перехода на ESM здесь
 * осталась ТОЛЬКО подготовка окружения jsdom; игровые модули тесты импортируют
 * напрямую (см. test/helpers.js), а вместо ui.js/main.js/modals.js и других
 * DOM-зависимых файлов используются стабы через vi.mock в каждом тесте.
 *
 * Что здесь:
 *   1) мок AudioContext (audio.js обращается к нему при инициализации);
 *   2) performance.now / requestAnimationFrame;
 *   3) innerWidth / innerHeight / matchMedia;
 *   4) Date.now фиксирован — детерминированный seed генерации карты (map.js);
 *   5) минимальные DOM-элементы для функций игровой логики (eraFlash, toasts…).
 */

// ---- 1. Мокаем AudioContext ------------------------------------------------
class FakeAudioContext {
  constructor() {
    this.sampleRate = 44100;
    this.currentTime = 0;
    this.state = "running";
    this.destination = {};
  }
  createGain() {
    return {
      gain: {
        value: 0,
        setValueAtTime() {},
        linearRampToValueAtTime() {},
        exponentialRampToValueAtTime() {},
      },
      connect() {},
    };
  }
  createBiquadFilter() {
    return { type: "", frequency: { value: 0 }, Q: { value: 0 }, connect() {} };
  }
  createOscillator() {
    return {
      type: "",
      frequency: {
        value: 0,
        setValueAtTime() {},
      },
      connect() {},
      start() {},
      stop() {},
    };
  }
  createBufferSource() {
    return { buffer: null, loop: false, connect() {}, start() {}, stop() {} };
  }
  createBuffer() {
    return {
      getChannelData() {
        return new Float32Array(8);
      },
    };
  }
  resume() {
    return Promise.resolve();
  }
}
if (typeof globalThis.window !== "undefined") {
  globalThis.window.AudioContext = FakeAudioContext;
  globalThis.window.webkitAudioContext = FakeAudioContext;
}
globalThis.AudioContext = FakeAudioContext;
globalThis.webkitAudioContext = FakeAudioContext;

// ---- 2. performance.now / requestAnimationFrame ---------------------------
if (typeof globalThis.performance === "undefined") {
  globalThis.performance = { now: () => Date.now() };
}
if (typeof globalThis.requestAnimationFrame === "undefined") {
  globalThis.requestAnimationFrame = (cb) =>
    setTimeout(() => cb(Date.now()), 16);
  globalThis.cancelAnimationFrame = (id) => clearTimeout(id);
}

// ---- 3. innerWidth / matchMedia --------------------------------------------
if (globalThis.window) {
  Object.defineProperty(globalThis.window, "innerWidth", {
    value: 1280,
    configurable: true,
  });
  Object.defineProperty(globalThis.window, "innerHeight", {
    value: 720,
    configurable: true,
  });
  if (!globalThis.window.matchMedia) {
    globalThis.window.matchMedia = () => ({
      matches: false,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
    });
  }
}

// ---- 4. Date.now — фиксированный, чтобы genMap() в map.js давал одинаковый
// seed для шума карты (иначе snapshot-тесты воспроизводимости падают).
// На игровую логику мок не влияет — в браузере Date.now остаётся настоящим.
const __realDateNow = Date.now;
Date.now = () => 1700000000000;

// ---- 5. Минимальные DOM-элементы для функций, которые их ждут --------------
// (eraFlash в updateEra, toasts в toast(), logList в log(), и т.п.)
if (typeof document !== "undefined") {
  [
    "eraFlash",
    "toasts",
    "tip",
    "logList",
    "decision",
    "panel",
    "status",
    "modalBox",
    "modalRoot",
  ].forEach((id) => {
    if (!document.getElementById(id))
      document.body.appendChild(
        Object.assign(document.createElement("div"), { id }),
      );
  });
  // canvas для отрисовки искр (на всякий случай — сам main.js в тестах не грузится)
  if (!document.getElementById("embers")) {
    const c = document.createElement("canvas");
    c.id = "embers";
    c.getContext = () => ({
      clearRect() {},
      fillRect() {},
      beginPath() {},
      arc() {},
      fill() {},
      setTransform() {},
    });
    document.body.appendChild(c);
  }
}
