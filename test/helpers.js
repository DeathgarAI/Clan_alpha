"use strict";
/* test/helpers.js — хелперы тестов после перехода на ESM (бывшие глобальные
 * __makeS / __setS / newGameForTests / tickLogicOnly из test/setup.js).
 *
 * Теперь это обычный ES-модуль: тесты импортируют хелперы напрямую, а запись
 * состояния идёт через setS из util.js (моста globalThis.S больше нет —
 * правило 11.3 плана). Порядок импортов повторяет старый порядок require()
 * из test/setup.js.
 */
import { AUTO_DEFAULTS } from "../js/automation.js";
import {
  setS,
} from "../js/state.js";
import {
  mulberry32, setRng,
} from "../js/core/rng.js";
import { newPerson } from "../js/people.js";
import { genMap, rebuildTerritory } from "../js/map.js";
import { genRegion } from "../js/world.js";
import { tickSimulation } from "../js/simulation.js";

/* __makeS — собрать «пустое» состояние S. По умолчанию __testMode=true
 * (отключает DOM-вызовы в log/toast/floaty) и rngSeed=0 (детерминизм).
 * Тест может переопределить поля через overrides. */
export function __makeS(overrides) {
  const st = {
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
    autoCfg: Object.assign({}, AUTO_DEFAULTS || {}, {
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
  return Object.assign(st, overrides || {});
}

/* __setS — поместить состояние в S и инициализировать RNG из S.rngSeed,
 * чтобы тесты были детерминированными. */
export function __setS(overrides) {
  const st = __makeS(overrides);
  setS(st);
  setRng(mulberry32(st.rngSeed || 0));
  return st;
}

/* newGameForTests — инициализирует S как newGame(), но без DOM/audio:
 * без input-полей, без audioInit, без droneEra, без markAll/renderAll.
 * Фиксированный сид (по умолчанию 0). */
export function newGameForTests(opts) {
  opts = opts || {};
  const seed = opts.seed != null ? opts.seed : 0;
  const diff = opts.diff || "normal";
  const titleSex = opts.sex || "m";
  setRng(mulberry32(seed));
  const st = __makeS({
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
    autoCfg: Object.assign({}, AUTO_DEFAULTS || {}, {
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
  setS(st);
  const r = newPerson({
    name: "Тестправитель",
    sex: titleSex,
    age: 20,
    sk: { gather: 60, rule: 24 },
    job: null,
    traits: ["tough"],
  });
  const sp = newPerson({
    name: "Тестсупруга",
    sex: titleSex === "m" ? "f" : "m",
    age: 18,
    sk: { craft: 48, gather: 20 },
    job: "gather",
  });
  r.spouse = sp.id;
  sp.spouse = r.id;
  st.rulerId = r.id;
  genMap(0);
  genRegion(0);
  rebuildTerritory();
  return st;
}

/* tickLogicOnly — чистая симуляция без save/renderAll/SFX/D.*,
 * см. js/simulation.js (экспорт tickSimulation). */
export function tickLogicOnly() {
  return tickSimulation();
}
