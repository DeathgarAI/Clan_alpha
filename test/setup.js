"use strict";
/* test/setup.js — исполняется Vitest ДО тестов.
 *
 * Vitest уже настроен на jsdom environment (см. vitest.config.mjs), поэтому
 * document, window, localStorage уже доступны. Здесь мы только:
 *   1) мокаем AudioContext (audio.js к нему обращается при инициализации);
 *   2) подгружаем скрипты игры в ТОМ ЖЕ порядке, что и index.html:
 *        data -> util -> audio -> people -> economy -> world -> events
 *      ui.js и main.js НЕ загружаем: они сразу дёргают конкретные
 *      DOM-элементы и requestAnimationFrame. Тестируем только "чистую"
 *      игровую логику.
 *
 * Каждый загружаемый скрипт в конце делает Object.assign(globalThis, {...}),
 * поэтому после require все функции и данные доступны как глобальные —
 * ровно так же, как в браузере.
 */

// ---- 1. Мокаем AudioContext (audio.js к нему обращается) -------------------
class FakeAudioContext {
  constructor() { this.sampleRate = 44100; this.currentTime = 0; this.state = 'running'; this.destination = {}; }
  createGain() { return { gain: { value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {} }; }
  createBiquadFilter() { return { type: '', frequency: { value: 0 }, Q: { value: 0 }, connect() {} }; }
  createOscillator() { return { type: '', frequency: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {}, start() {}, stop() {} }; }
  createBufferSource() { return { buffer: null, loop: false, connect() {}, start() {}, stop() {} }; }
  createBuffer() { return { getChannelData() { return new Float32Array(8); } }; }
  resume() { return Promise.resolve(); }
}
if (typeof globalThis.window !== 'undefined') {
  globalThis.window.AudioContext = FakeAudioContext;
  globalThis.window.webkitAudioContext = FakeAudioContext;
}
globalThis.AudioContext = FakeAudioContext;
globalThis.webkitAudioContext = FakeAudioContext;

// ---- 2. performance.now / requestAnimationFrame — на всякий случай --------
if (typeof globalThis.performance === 'undefined') {
  globalThis.performance = { now: () => Date.now() };
}
if (typeof globalThis.requestAnimationFrame === 'undefined') {
  globalThis.requestAnimationFrame = (cb) => setTimeout(() => cb(Date.now()), 16);
  globalThis.cancelAnimationFrame = (id) => clearTimeout(id);
}

// ---- 3. innerWidth / matchMedia — нужны паре функций в main.js -------------
if (globalThis.window) {
  Object.defineProperty(globalThis.window, 'innerWidth', { value: 1280, configurable: true });
  Object.defineProperty(globalThis.window, 'innerHeight', { value: 720, configurable: true });
  if (!globalThis.window.matchMedia) {
    globalThis.window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
  }
}

// ---- 4. Загружаем игровые скрипты в порядке index.html ---------------------
// data.js объявляет RES, JOBS, SKILLS, TECHS и т.д. и прокидывает их в globalThis.
// subsequent requires видят их как глобальные — точно как в браузере.
require('../js/data.js');
require('../js/util.js');
require('../js/audio.js');
require('../js/people.js');
require('../js/economy.js');
require('../js/world.js');
require('../js/events.js');

// ---- 5. Хелпер для тестов: собрать "пустое" состояние S -------------------
// Используется в тестах, которым нужна игровая логика с зависимостями от S.
globalThis.__makeS = function (overrides) {
  const S = {
    v: 3, diff: 'normal', speed: 1, prevSpeed: 1, muted: false,
    tick: 0, era: 0, stage: 0, setName: 'Тестовое поселение',
    res: {}, seen: {}, knowledge: 0, research: null, resProg: {}, tech: {},
    jobs: {}, demo: { a: 0, c: 0, e: 0 }, people: [], nextId: 1, rulerId: null,
    dyn: [], nextDyn: 1, bld: {}, queue: [], auto: {}, world: { region: 0, ents: [] },
    warScore: {}, holdings: [], stability: 62, hunger: 0, unrest: 0, objIndex: 0,
    proclaimReady: false, pendingProclaim: false, pendingDecision: null,
    succession: null, gameOver: null, victoryShown: false, launched: false,
    voyage: 0, eventCd: 9, regenUsed: {},
    trend: { food: 0, kn: 0, need: 0, foodIn: 0, spoil: 0 },
    stats: { births: 0, deaths: 0, crafts: {}, warsWon: 0, generations: 1, raidsRepelled: 0, peakPop: 2 },
    reigns: [], reignStart: 0, log: [], ui: { tab: 'settle', logFilter: 'all', selEnt: null, unread: 0 },
    flags: { lastCombat: -99, heatLogged: false }
  };
  return Object.assign(S, overrides || {});
};

// __setS — помещает S в глобальную переменную, которую используют функции util.js
globalThis.__setS = function (overrides) {
  globalThis.S = globalThis.__makeS(overrides);
  return globalThis.S;
};
