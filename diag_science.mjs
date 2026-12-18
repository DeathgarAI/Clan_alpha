"use strict";

// Минимальные заглушки окружения браузера для запуска модулей игры в Node
globalThis.$ = () => ({
  classList: { remove() {}, add() {}, toggle() {} },
  offsetWidth: 0,
  innerHTML: "",
  value: "",
});
globalThis.document = { body: { dataset: {} }, querySelectorAll: () => [] };
globalThis.window = { innerWidth: 1400 };
globalThis.D = {};
globalThis.markAll = () => {};
globalThis.renderAll = () => {};
globalThis.renderDecision = () => {};
globalThis.save = () => true;
globalThis.openProclaim = () => {};
globalThis.openSuccession = () => {};
globalThis.showVictory = () => {};
globalThis.showGameOver = () => {};
globalThis.droneEra = () => {};
globalThis.gameOverFn = (reason) => {
  if (globalThis.S) globalThis.S.gameOver = { reason };
};
globalThis.SFX = new Proxy({}, { get: () => () => {} });
globalThis.localStorage = {
  getItem: () => null,
  setItem: () => {},
  removeItem: () => {},
};

require("./js/data.js");
require("./js/util.js");
require("./js/automation.js");
require("./js/storage.js");
require("./js/map.js");
require("./js/professions.js");
require("./js/people.js");
require("./js/economy.js");
require("./js/research.js");
require("./js/world.js");
require("./js/diplomacy.js");
require("./js/events_data.js");
require("./js/events.js");
require("./js/simulation.js");

function makeSnap({
  era = 0,
  stage = 0,
  pop = 20,
  holdingsPop = 0,
  libs = 0,
  unis = 0,
  books = 0,
  spyglass = 0,
  stability = 75,
  scientists = null,
  keepers = null,
  usePlanner = true,
  rulerTraits = [],
}) {
  setRng(mulberry32(42));
  const tech = { fire: 1, knapping: 1, weaving: 1 };
  for (const t of TECHS) {
    if (t[2] < era || (t[2] === era && ERA_GATES[era] === t[0])) {
      tech[t[0]] = 1;
    }
  }
  // Для 3+ эпох в типовом раскладе математика/письменность уже изучены
  if (era >= 2) tech.writing = 1;
  if (era >= 3) tech.math = 1;
  if (era >= 6) tech.printing = 1;
  if (era >= 10) tech.internet = 1;

  const unlockedJobs = {};
  for (const j in JOBS) {
    if (!JOBS[j].t || tech[JOBS[j].t]) unlockedJobs[j] = true;
  }

  const adults = Math.max(2, Math.round(pop * 0.65));
  const kids = Math.max(0, pop - adults);

  S = {
    v: 4,
    diff: "normal",
    speed: 1,
    prevSpeed: 1,
    muted: true,
    tick: era * 40,
    sub: 0,
    era,
    stage,
    setName: "Тест",
    res: {
      grain: 5000,
      meat: 2000,
      berries: 1000,
      wood: 2000,
      sticks: 1000,
      stone: 2000,
      flint: 500,
      clay: 500,
      hides: 500,
      herbs: 500,
      paper: 500,
      coal: 500,
      fuel: 500,
      parts: 500,
      wire: 200,
      coins: 5000,
      book: books,
      spyglass,
      clothes: Math.ceil(pop * 0.5),
    },
    seen: {},
    knowledge: 0,
    prestigeSpent: 0,
    marketUsed: 0,
    research: null,
    resQueue: [],
    resProg: {},
    pinnedRes: [],
    tech,
    unlockedJobs,
    jobs: {},
    jobsBySource: { own: {} },
    jobLocks: {},
    demo: { a: Math.max(0, adults - 1), c: kids, e: 0 },
    people: [],
    nextId: 1,
    rulerId: null,
    dyn: [],
    nextDyn: 1,
    bld: {
      hearth: 1,
      hut: Math.max(1, Math.ceil(pop / 4)),
      store: 3,
      library: libs,
      uni: unis,
      field: tech.farming ? 3 : 0,
      pen: tech.domestication ? 2 : 0,
      mine: tech.mining ? 3 : 0,
      forge: tech.copper_t ? 2 : 0,
      factory: tech.factories ? 2 : 0,
      power: tech.electricity ? 2 : 0,
    },
    bldCond: {},
    bldPaused: {},
    bldActive: {},
    queue: [],
    auto: {},
    autoLim: {},
    autoCfg: Object.assign({}, AUTO_DEFAULTS, { master: true }),
    autoMem: {},
    map: null,
    lands: [],
    world: { region: stage, ents: [] },
    warScore: {},
    holdings:
      holdingsPop > 0
        ? [
            {
              name: "Вассалы",
              pop: holdingsPop,
              stage: Math.max(0, stage - 1),
              spec: "flint",
            },
          ]
        : [],
    stability,
    hunger: 0,
    unrest: 0,
    objIndex: 0,
    proclaimReady: false,
    pendingProclaim: false,
    pendingDecision: null,
    decisionQueue: [],
    decisionBatchTotal: 0,
    decisionBatchDone: 0,
    succession: null,
    gameOver: null,
    victoryShown: false,
    launched: false,
    voyage: 0,
    eventCd: 99,
    regenUsed: {},
    trend: {
      food: 0,
      kn: 0,
      need: pop,
      upkeep: {},
      upkeepYear: {},
      upkeepLack: [],
    },
    stats: {
      births: 0,
      deaths: 0,
      crafts: {},
      warsWon: 0,
      generations: 1,
      raidsRepelled: 0,
      peakPop: pop,
    },
    reigns: [],
    reignStart: 0,
    log: [],
    ui: {
      tab: "settle",
      logFilter: "all",
      logHidden: {},
      mv: { z: 1, ox: 0, oy: 0 },
    },
    flags: { lastCombat: -99, dynDemoV1: true },
    rngSeed: 42,
    __testMode: true,
  };

  const r = newPerson({
    name: "Вождь",
    sex: "m",
    age: 30,
    sk: { rule: 200 },
    traits: rulerTraits.length ? rulerTraits : ["wise"],
  });
  S.rulerId = r.id;

  genMap(stage);
  rebuildTerritory();

  if (usePlanner) {
    S.jobs = planNeedJobs(S.demo.a, { season: 1, eco: true });
  }
  if (scientists != null) S.jobs.scientist = scientists;
  if (keepers != null) S.jobs.keeper = keepers;
  capJobsToAdults();

  upkeepTick(1, false);
  produce(1);

  const eraTechs = TECHS.filter((t) => t[2] === era);
  const eraCostSum = eraTechs.reduce((s, t) => s + t[3], 0);
  const gateId = ERA_GATES[Math.min(11, era + 1)];
  const gateTech = gateId ? TECHS.find((t) => t[0] === gateId) : null;
  const knPerSez = S.trend.kn;

  return {
    era,
    eraName: ERAS[era][0],
    stage,
    pop: popTotal(),
    realm: realmPop(),
    adults: S.demo.a,
    sciCnt: workersOf("scientist").count,
    keepCnt: workersOf("keeper").count,
    engCnt: workersOf("engineer").count,
    libs,
    unis,
    books,
    knMult: knMult(),
    knPerSez,
    eraCostSum,
    seasonsEra: knPerSez > 0 ? eraCostSum / knPerSez : Infinity,
    gateName: gateTech ? gateTech[1] : "—",
    gateCost: gateTech ? gateTech[3] : 0,
    seasonsGate: gateTech && knPerSez > 0 ? gateTech[3] / knPerSez : 0,
  };
}

function pad(s, n, right = false) {
  s = String(s);
  return right ? s.padStart(n) : s.padEnd(n);
}

console.log(
  "=== 1. РАЗБОР СИТУАЦИИ: НАСЕЛЕНИЕ 161, ЖЕЛЕЗНЫЙ ВЕК (ЭПОХА 3) ===",
);
const cases161 = [
  {
    label: "Умное авто (0 библ, 0 книг)",
    era: 3,
    stage: 2,
    pop: 161,
    libs: 0,
    books: 0,
    usePlanner: true,
  },
  {
    label: "Умное авто (3 библ, 10 книг)",
    era: 3,
    stage: 2,
    pop: 161,
    libs: 3,
    books: 10,
    usePlanner: true,
  },
  {
    label: "Умное авто + вассалы 300 (3 библ, 10 книг)",
    era: 3,
    stage: 3,
    pop: 161,
    holdingsPop: 300,
    libs: 3,
    books: 10,
    usePlanner: true,
  },
  {
    label: "Вручную: 5 учёных, 2 библ, 5 книг",
    era: 3,
    stage: 2,
    pop: 161,
    libs: 2,
    books: 5,
    scientists: 5,
    keepers: 1,
    usePlanner: false,
  },
  {
    label: "Вручную: 15 учёных, 3 библ, 10 книг",
    era: 3,
    stage: 2,
    pop: 161,
    libs: 3,
    books: 10,
    scientists: 15,
    keepers: 2,
    usePlanner: false,
  },
  {
    label: "Вручную: 30 учёных, 3 библ, 10 книг",
    era: 3,
    stage: 2,
    pop: 161,
    libs: 3,
    books: 10,
    scientists: 30,
    keepers: 2,
    usePlanner: false,
  },
];

for (const c of cases161) {
  const res = makeSnap(c);
  const steelCost = TECHS.find((t) => t[0] === "steel_t")[3];
  console.log(
    `${pad(c.label, 44)} | Учёных:${pad(res.sciCnt, 2, true)} Хран:${pad(res.keepCnt, 2, true)} | knMult:×${res.knMult.toFixed(2)} | +${pad(res.knPerSez.toFixed(1), 6, true)}/сез | Сталь(${steelCost}): ${(steelCost / res.knPerSez).toFixed(1)} сез | Вся эра(${res.eraCostSum}): ${res.seasonsEra.toFixed(1)} сез (${(res.seasonsEra / 4).toFixed(1)} л.)`,
  );
}

console.log(
  "\n=== 2. ТАБЛИЦА ПО ВСЕМ ЭПОХАМ (УМНОЕ АВТО + МАКС. БИБЛИОТЕКИ/УНИВЕРЫ СВОЕЙ ЭПОХИ) ===",
);
console.log(
  `${pad("Эпоха", 22)} | ${pad("Поп", 6, true)} | ${pad("Держ", 7, true)} | ${pad("Уч/Хр", 7)} | ${pad("Б/У/Кн", 8)} | ${pad("knMult", 6)} | ${pad("Наука/с", 8, true)} | ${pad("ЦенаЭры", 7, true)} | ${pad("Сез(Лет)", 11, true)} | ${pad("Сл.гейт", 18)}`,
);
console.log("-".repeat(120));

const typical = [
  { era: 0, stage: 0, pop: 10, holdingsPop: 0, libs: 0, unis: 0, books: 0 },
  { era: 1, stage: 1, pop: 35, holdingsPop: 15, libs: 0, unis: 0, books: 0 },
  { era: 2, stage: 2, pop: 90, holdingsPop: 60, libs: 2, unis: 0, books: 0 },
  { era: 3, stage: 2, pop: 161, holdingsPop: 120, libs: 3, unis: 0, books: 5 },
  { era: 4, stage: 3, pop: 280, holdingsPop: 350, libs: 3, unis: 0, books: 10 },
  { era: 5, stage: 4, pop: 450, holdingsPop: 900, libs: 3, unis: 3, books: 10 },
  {
    era: 6,
    stage: 4,
    pop: 700,
    holdingsPop: 1600,
    libs: 3,
    unis: 3,
    books: 10,
  },
  {
    era: 7,
    stage: 5,
    pop: 1100,
    holdingsPop: 3500,
    libs: 3,
    unis: 3,
    books: 10,
  },
  {
    era: 8,
    stage: 5,
    pop: 1600,
    holdingsPop: 5500,
    libs: 3,
    unis: 3,
    books: 10,
  },
  {
    era: 9,
    stage: 6,
    pop: 2400,
    holdingsPop: 10000,
    libs: 3,
    unis: 3,
    books: 10,
  },
  {
    era: 10,
    stage: 7,
    pop: 3500,
    holdingsPop: 25000,
    libs: 3,
    unis: 3,
    books: 10,
  },
  {
    era: 11,
    stage: 8,
    pop: 5000,
    holdingsPop: 60000,
    libs: 3,
    unis: 3,
    books: 10,
  },
];

for (const cfg of typical) {
  const r = makeSnap(Object.assign({ usePlanner: true }, cfg));
  const yrs = (r.seasonsEra / 4).toFixed(1);
  console.log(
    `${pad(`${r.era}.${r.eraName}`, 22)} | ${pad(fmt(r.pop), 6, true)} | ${pad(fmt(r.realm), 7, true)} | ${pad(`${r.sciCnt}/${r.keepCnt}`, 7)} | ${pad(`${r.libs}/${r.unis}/${r.books}`, 8)} | ×${r.knMult.toFixed(2)} | ${pad("+" + r.knPerSez.toFixed(1), 8, true)} | ${pad(fmt(r.eraCostSum), 7, true)} | ${pad(`${r.seasonsEra.toFixed(1)} (${yrs}л)`, 11, true)} | ${r.gateName} (${r.seasonsGate.toFixed(1)} с.)`,
  );
}
