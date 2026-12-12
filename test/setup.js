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
        exponentialRampToValueAtTime() {},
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

// ---- 2. performance.now / requestAnimationFrame — на всякий случай --------
if (typeof globalThis.performance === "undefined") {
  globalThis.performance = { now: () => Date.now() };
}
if (typeof globalThis.requestAnimationFrame === "undefined") {
  globalThis.requestAnimationFrame = (cb) =>
    setTimeout(() => cb(Date.now()), 16);
  globalThis.cancelAnimationFrame = (id) => clearTimeout(id);
}

// ---- 3. innerWidth / matchMedia — нужны паре функций в main.js -------------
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

// ---- 3b. Date.now — фиксируем, чтобы genMap() в map.js давал детерминированный
// seed для шума карты (иначе (Date.now() ^ irnd(1e9)) различается между двумя
// прогонами newGameForTests с одним и тем же rngSeed, и snapshot-тесты
// воспроизводимости падают). На игровую логику mock не влияет — в браузере
// Date.now остаётся настоящим.
const __realDateNow = Date.now;
Date.now = () => 1700000000000;

// ---- 4. Загружаем игровые скрипты в порядке index.html ---------------------
// data.js объявляет RES, JOBS, SKILLS, TECHS и т.д. и прокидывает их в globalThis.
// subsequent requires видят их как глобальные — точно как в браузере.
require("../js/data.js");
require("../js/util.js");
require("../js/storage.js");
require("../js/audio.js");
require("../js/map.js");
require("../js/people.js");
require("../js/professions.js");
require("../js/economy.js");
require("../js/evolution.js");
require("../js/research.js");
require("../js/world.js");
require("../js/diplomacy.js");
require("../js/neighbors.js");
require("../js/automation.js");
require("../js/events_data.js");
require("../js/events.js");
require("../js/simulation.js");

// ---- 5. Заглушки для DOM-зависимых функций (определены в ui.js/main.js) ----
// Эти функции вызывает игровая логика (tick, produce, killPerson, foundDynasty,
// worldTick, ...), но без ui.js/main.js они undefined. В тестах они не нужны —
// подменяем на no-op. Без них tickLogicOnly() падал бы на первом же log().
globalThis.markAll = () => {};
globalThis.renderAll = () => {};
globalThis.renderTabs = () => {};
globalThis.renderPanel = () => {};
globalThis.renderFilters = () => {};
globalThis.rebuildLog = () => {};
globalThis.layout = () => {};
globalThis.rescueNodes = () => {};
globalThis.appendLogNode = () => {};
globalThis.chronVisible = () => false;
globalThis.openSuccession = () => {};
globalThis.openProclaim = () => {};
globalThis.showVictory = () => {};
globalThis.showGameOver = () => {};
globalThis.showHelp = () => {};
globalThis.closeModal = () => {};
globalThis.openModal = () => {};
globalThis.modalDismissable = true;
globalThis.renderDecision = () => {};
globalThis.droneEra = () => {};
globalThis.audioInit = () => {};
globalThis.sizeCanvas = () => {};
globalThis.drawEmbers = () => {};
globalThis.spawnPart = () => ({
  x: 0,
  y: 0,
  vy: 0,
  vx: 0,
  r: 0,
  a: 0,
  tw: 0,
  c: 0,
});
globalThis.save = () => {};
globalThis.gameOverFn = function (reason) {
  // минимальная заглушка: помечает S.gameOver, не трогает DOM
  if (globalThis.S) {
    globalThis.S.gameOver = { reason };
    globalThis.S.succession = null;
    globalThis.S.pendingDecision = null;
  }
};
// D — глобальный объект "dirty flags" из ui.js. В тестах не нужен, но код пишет в него.
globalThis.D = new Proxy({}, { get: () => 0, set: () => true });
// SFX — звук. Подменяем все методы на no-op.
globalThis.SFX = new Proxy({}, { get: () => () => {} });

// Минимальные DOM-элементы для функций, которые их ждут (eraFlash в updateEra, и т.п.)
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
  // canvas для main.js (хотя мы его не грузим — на всякий случай)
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

// ---- 6. Хелпер для тестов: собрать "пустое" состояние S -------------------
// Используется в тестах, которым нужна игровая логика с зависимостями от S.
// По умолчанию: __testMode=true (отключает DOM-вызовы в log/toast/floaty) и
// rngSeed=0 (детерминизм). Тест может переопределить через overrides.
globalThis.__makeS = function (overrides) {
  const S = {
    v: 3,
    diff: "normal",
    speed: 1,
    prevSpeed: 1,
    muted: false,
    tick: 0,
    era: 0,
    stage: 0,
    setName: "Тестовое поселение",
    res: {},
    seen: {},
    knowledge: 0,
    prestigeSpent: 0,
    research: null,
    resProg: {},
    tech: {},
    jobs: {},
    demo: { a: 0, c: 0, e: 0 },
    people: [],
    nextId: 1,
    rulerId: null,
    dyn: [],
    nextDyn: 1,
    bld: {},
    queue: [],
    resQueue: [],
    pinnedRes: [],
    auto: {},
    autoLim: {},
    autoCfg: Object.assign({}, globalThis.AUTO_DEFAULTS || {}, {
      ambassadors: [],
    }),
    autoMem: {},
    world: { region: 0, ents: [] },
    warScore: {},
    holdings: [],
    stability: 62,
    hunger: 0,
    unrest: 0,
    objIndex: 0,
    proclaimReady: false,
    pendingProclaim: false,
    pendingDecision: null,
    succession: null,
    gameOver: null,
    victoryShown: false,
    launched: false,
    voyage: 0,
    eventCd: 9,
    prestigeSpent: 0,
    regenUsed: {},
    trend: { food: 0, kn: 0, need: 0, foodIn: 0, spoil: 0 },
    stats: {
      births: 0,
      deaths: 0,
      crafts: {},
      warsWon: 0,
      generations: 1,
      raidsRepelled: 0,
      peakPop: 2,
    },
    reigns: [],
    reignStart: 0,
    log: [],
    ui: { tab: "settle", logFilter: "all", selEnt: null, unread: 0 },
    flags: { lastCombat: -99, heatLogged: false },
    map: null,
    lands: [],
    rngSeed: 0,
    __testMode: true,
  };
  return Object.assign(S, overrides || {});
};

// __setS — помещает S в глобальную переменную, которую используют функции util.js.
// Заодно инициализирует RNG из S.rngSeed, чтобы тесты были детерминированы.
globalThis.__setS = function (overrides) {
  globalThis.S = globalThis.__makeS(overrides);
  if (
    typeof globalThis.setRng === "function" &&
    typeof globalThis.mulberry32 === "function"
  ) {
    globalThis.setRng(globalThis.mulberry32(globalThis.S.rngSeed || 0));
  }
  return globalThis.S;
};

// ---- 7. newGameForTests — инициализирует S как newGame(), но без DOM/audio ----
// Делает то же, что newGame() в main.js, но: без доступа к input-полям, без
// audioInit, без droneEra, без markAll/renderAll. Использует фиксированный сид
// (по умолчанию 0, можно переопределить).
globalThis.newGameForTests = function (opts) {
  opts = opts || {};
  const seed = opts.seed != null ? opts.seed : 0;
  const diff = opts.diff || "normal";
  const titleSex = opts.sex || "m";
  globalThis.setRng(globalThis.mulberry32(seed));
  globalThis.S = globalThis.__makeS({
    diff,
    speed: 1,
    res: {
      berries: 10,
      meat: 4,
      sticks: 6,
      flint: 5,
      stone: 2,
      fiber: 8,
      hides: 1,
    },
    seen: {
      berries: 1,
      meat: 1,
      sticks: 1,
      flint: 1,
      stone: 1,
      fiber: 1,
      hides: 1,
    },
    v: 4,
    tech: { fire: 1, knapping: 1, weaving: 1 },
    bld: { hearth: 1, hut: 1 },
    autoLim: {},
    autoCfg: Object.assign({}, globalThis.AUTO_DEFAULTS || {}, {
      ambassadors: [],
    }),
    autoMem: {},
    ui: {
      tab: "settle",
      logFilter: "all",
      selEnt: null,
      selTile: null,
      unread: 0,
      overlay: "own",
      mv: { z: 1, ox: 0, oy: 0 },
    },
    rngSeed: seed,
    __testMode: true,
  });
  const S = globalThis.S;
  const r = globalThis.newPerson({
    name: "Тестправитель",
    sex: titleSex,
    age: 20,
    sk: { gather: 60, rule: 24 },
    job: null,
    traits: ["tough"],
  });
  const sp = globalThis.newPerson({
    name: "Тестсупруга",
    sex: titleSex === "m" ? "f" : "m",
    age: 18,
    sk: { craft: 48, gather: 20 },
    job: "gather",
  });
  r.spouse = sp.id;
  sp.spouse = r.id;
  S.rulerId = r.id;
  globalThis.genMap(0);
  globalThis.genRegion(0);
  if (typeof globalThis.rebuildTerritory === "function")
    globalThis.rebuildTerritory();
  return S;
};

// ---- 8. tickLogicOnly — alias на реальный tickSimulation (дрейф устранён, Заход 2.3) ----
// Раньше здесь была ручная копия тела tick() из main.js, которая расходилась с main.js
// (пропускала checkObjectives, S.trend.prestige, usurpUntil-штраф, lowStabWarned, логи).
// Теперь чистая симуляция выделена в js/simulation.js (require выше) и экспортируется.
// tickLogicOnly просто вызывает её — поведение тестов совпадает с браузерным tick(),
// минус save/renderAll/SFX/D.* (которые и раньше пропускались — это и есть смысл tickLogicOnly).
globalThis.tickLogicOnly = function () {
  return globalThis.tickSimulation();
};
