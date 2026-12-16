import { describe, it, expect, beforeEach } from "vitest";

require("../js/data.js");
require("../js/util.js");
require("../js/storage.js");
require("../js/audio.js");
require("../js/map.js");
require("../js/people.js");
require("../js/professions.js");
require("../js/economy.js");
require("../js/market.js");
require("../js/evolution.js");
require("../js/research.js");
require("../js/world.js");
require("../js/diplomacy.js");
require("../js/automation.js");
require("../js/events_data.js");
require("../js/events.js");
require("../js/events_era2.js");
require("../js/events_era3.js");
require("../js/events_era4.js");
require("../js/simulation.js");

function initTestWorld() {
  if (typeof document !== "undefined") {
    document.body.innerHTML =
      '<div id="eraFlash"></div><div id="modalRoot"><div id="modalBox"></div></div><div id="decision"></div><div id="toasts"></div><div id="logList"></div>';
  }
  globalThis.openProclaim = () => {};
  globalThis.openSuccession = () => {};
  globalThis.showVictory = () => {};
  globalThis.showGameOver = () => {};
  globalThis.gameOverFn = () => {};
  globalThis.renderDecision = () => {};
  globalThis.closeModal = () => {};
  globalThis.markAll = () => {};
  globalThis.renderAll = () => {};
  globalThis.save = () => {};
  globalThis.rebuildLog = () => {};
  globalThis.appendLogNode = () => {};
  globalThis.SFX = {
    birth: () => {},
    win: () => {},
    death: () => {},
    craft: () => {},
    click: () => {},
    event: () => {},
    tech: () => {},
    war: () => {},
    raid: () => {},
    stage: () => {},
    error: () => {},
    chop: () => {},
    splash: () => {},
    launch: () => {},
  };

  globalThis.S = {
    v: 4,
    diff: "normal",
    speed: 1,
    tick: 40,
    sub: 0,
    era: 0,
    stage: 0,
    setName: "ТестРодов",
    res: { berries: 100, meat: 100, sticks: 50, flint: 50 },
    seen: { berries: 1 },
    knowledge: 0,
    prestigeSpent: 0,
    marketUsed: 0,
    research: null,
    resQueue: [],
    resProg: {},
    pinnedRes: [],
    tech: { fire: 1, knapping: 1, weaving: 1 },
    unlockedJobs: {
      gather: true,
      hunt: true,
      wood: true,
      knap: true,
      craft: true,
      keeper: true,
      healer: true,
      warrior: true,
    },
    jobs: { gather: 2 },
    jobsBySource: { own: { gather: 2 } },
    jobLocks: {},
    demo: { a: 12, c: 4, e: 0 },
    people: [],
    nextId: 1,
    rulerId: null,
    dyn: [],
    nextDyn: 1,
    bld: { hearth: 1, hut: 4 },
    bldCond: { hearth: 100, hut: 100 },
    bldPaused: {},
    bldActive: { hearth: 1, hut: 1 },
    queue: [],
    auto: {},
    autoLim: {},
    autoCfg: Object.assign({}, AUTO_DEFAULTS),
    autoMem: {},
    map: null,
    lands: [],
    world: { region: 0, ents: [] },
    warScore: {},
    holdings: [],
    stability: 70,
    hunger: 0,
    unrest: 0,
    objIndex: 0,
    proclaimReady: false,
    pendingProclaim: false,
    pendingDecision: null,
    decisionQueue: [],
    succession: null,
    gameOver: null,
    trend: { food: 10, need: 4, foodIn: 14, kn: 1 },
    stats: {
      births: 0,
      deaths: 0,
      crafts: {},
      warsWon: 0,
      generations: 1,
      raidsRepelled: 0,
      peakPop: 15,
    },
    reigns: [],
    reignStart: 0,
    log: [],
    ui: {
      tab: "settle",
      logFilter: "all",
      logHidden: {},
      selEnt: null,
      selDyn: null,
      selTile: null,
      mv: { z: 1, ox: 0, oy: 0 },
    },
    flags: { dynDemoV1: true },
    rngSeed: 12345,
    __testMode: true,
  };
  setRng(() => 0.1); // детерминированный высокий шанс для chance()
  genMap(0);
  rebuildTerritory();
}

describe("Появление и отделение новых родов", () => {
  beforeEach(() => {
    initTestWorld();
  });

  it("1. foundDynasty корректно основывает первый род и привязывает семью", () => {
    const r = newPerson({
      name: "Вождь",
      sex: "m",
      age: 30,
      sk: { gather: 120 },
    });
    const sp = newPerson({
      name: "Жена",
      sex: "f",
      age: 28,
      sk: { gather: 60 },
    });
    r.spouse = sp.id;
    sp.spouse = r.id;
    S.rulerId = r.id;

    foundDynasty(r, "gather");

    expect(S.dyn.length).toBe(1);
    expect(r.dyn).toBe(1);
    expect(sp.dyn).toBe(1);
    expect(S.dyn[0].spec).toBe("gather");
    expect(S.dyn[0].alive).toBe(true);
  });

  it("2. foundCadet отделяет младшего взрослого в новый род при размере семьи >= 4", () => {
    const r = newPerson({
      name: "Вождь",
      sex: "m",
      age: 45,
      sk: { gather: 120 },
    });
    const sp = newPerson({ name: "Жена", sex: "f", age: 43 });
    r.spouse = sp.id;
    sp.spouse = r.id;
    S.rulerId = r.id;
    foundDynasty(r, "gather");

    // Старший сын (наследник)
    const elder = newPerson({
      name: "Старший",
      sex: "m",
      age: 24,
      parents: [r.id, sp.id],
      dyn: 1,
    });
    // Младший сын
    const younger = newPerson({
      name: "Младший",
      sex: "m",
      age: 21,
      parents: [r.id, sp.id],
      dyn: 1,
    });
    younger.sk = { craft: 60 };

    expect(namedByDyn(1).length).toBe(4);

    // Принудительно вызываем отделение младшего
    foundCadet(younger, "craft");

    expect(S.dyn.length).toBe(2);
    expect(younger.dyn).toBe(2);
    expect(younger.leftRod).toBe(true);
    expect(S.dyn[1].cadet).toBe(true);
    expect(S.dyn[1].parent).toBe(1);
    expect(S.dyn[1].spec).toBe("craft");
  });

  it("3. Мастер 10 ур. в ДРУГОМ навыке автоматически отделяется в симуляции", () => {
    const r = newPerson({
      name: "Вождь",
      sex: "m",
      age: 50,
      sk: { gather: 120 },
    });
    const sp = newPerson({ name: "Жена", sex: "f", age: 48 });
    r.spouse = sp.id;
    sp.spouse = r.id;
    S.rulerId = r.id;
    foundDynasty(r, "gather");

    // В роду 4 человека (достаточный размер)
    const heir = newPerson({
      name: "Наследник",
      sex: "m",
      age: 26,
      parents: [r.id, sp.id],
      dyn: 1,
    });
    const smith = newPerson({
      name: "Кузнец",
      sex: "m",
      age: 23,
      parents: [r.id, sp.id],
      dyn: 1,
      job: "knap",
    });
    smith.sk = { knap: 120 }; // 10 уровень обработки камня

    // 100% шанс срабатывания
    setRng(() => 0.01);

    // Запускаем шаг симуляции, где проверяются мастера 10 уровня
    tickSimulation();

    // Род собирателей породил новый род камнетёсов
    expect(S.dyn.length).toBeGreaterThanOrEqual(2);
    const newDyn = S.dyn.find((d) => d.id === smith.dyn);
    expect(newDyn).toBeDefined();
    expect(newDyn.id).not.toBe(1);
    expect(smith.dyn).not.toBe(1);
  });

  it("4. Безымянные рождают новый род через tryRiseUnnamedMaster при росте поселения", () => {
    const r = newPerson({
      name: "Вождь",
      sex: "m",
      age: 30,
      sk: { gather: 120 },
    });
    S.rulerId = r.id;
    foundDynasty(r, "gather");

    S.demo.a = 20; // много безымянных
    S.jobs = { craft: 5, wood: 5 };

    setRng(() => 0.01); // форсируем прохождение шанса 8%

    tryRiseUnnamedMaster();

    expect(S.dyn.length).toBe(2);
    const risenDyn = S.dyn[1];
    expect(risenDyn.alive).toBe(true);
    expect(alive().some((p) => p.dyn === risenDyn.id)).toBe(true);
  });

  it("5. Инвариант долгой игры: за 50 лет (200 тиков) гарантированно возникает >= 2 родов", () => {
    // Чистый сид с mulberry32 без фиксации rnd=0.01
    setRng(mulberry32(777));
    const r = newPerson({
      name: "Вождь",
      sex: "m",
      age: 20,
      sk: { gather: 60 },
    });
    const sp = newPerson({
      name: "Жена",
      sex: "f",
      age: 18,
      sk: { craft: 40 },
    });
    r.spouse = sp.id;
    sp.spouse = r.id;
    S.rulerId = r.id;
    S.bld.hut = 6; // чтобы было место для роста детей

    // Симулируем 50 лет (200 сезонов)
    for (let t = 0; t < 200 && !S.gameOver; t++) {
      tickSimulation();
    }

    const livingDyns = S.dyn.filter((d) => d && d.alive !== false);
    // Должен быть основан как минимум 1-й род, а затем от него отделиться хотя бы 2-й
    expect(livingDyns.length).toBeGreaterThanOrEqual(2);
  });
});
