import { vi } from "vitest";
vi.mock("../js/ai_diplomacy.js", () => import("./stubs/ai_diplomacy.js"));
vi.mock("../js/events_era2.js", () => import("./stubs/events_era2.js"));
vi.mock("../js/events_era3.js", () => import("./stubs/events_era3.js"));
vi.mock("../js/events_era4.js", () => import("./stubs/events_era4.js"));
vi.mock("../js/events_era5.js", () => import("./stubs/events_era5.js"));
vi.mock("../js/events_surplus.js", () => import("./stubs/events_surplus.js"));
vi.mock("../js/main.js", () => import("./stubs/main.js"));
vi.mock("../js/mapView.js", () => import("./stubs/mapView.js"));
vi.mock("../js/modals.js", () => import("./stubs/modals.js"));
vi.mock("../js/ui.js", () => import("./stubs/ui.js"));

import {
  BUILDINGS, TECHS,
} from "../js/data.js";
import {
  S, assigned, canPay, foodUnits, has, housingCap,
  invalidateDynIndex, mulberry32, pay, popTotal, setRng, setS,
  stock,
} from "../js/util.js";
import {
  T, genMap, rebuildTerritory,
} from "../js/map.js";
import {
  crown, heirCandidates, newPerson,
} from "../js/people.js";
import {
  queueTech,
} from "../js/research.js";
import {
  genRegion,
} from "../js/world.js";
import {
  AUTO_DEFAULTS, applyAutoPreset, ensureAutoCfg,
} from "../js/automation.js";
import {
  EVENTS,
} from "../js/events_data.js";
import {
  resolveChoice,
} from "../js/events.js";
import {
  proclaim, tickSimulation,
} from "../js/simulation.js";

import { describe, it, expect } from "vitest";























function createMockEl() {
  return {
    innerHTML: "",
    textContent: "",
    value: "",
    style: {},
    classList: {
      add: () => {},
      remove: () => {},
      contains: () => false,
      toggle: () => {},
    },
    children: [],
    childNodes: [],
    firstElementChild: null,
    append: () => {},
    prepend: () => {},
    remove: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    offsetWidth: 0,
    offsetHeight: 0,
  };
}

function setupTestDomAndStubs() {
  globalThis.D = {};
  if (typeof document === "undefined") {
    const mockEls = {
      eraFlash: createMockEl(),
      decision: createMockEl(),
      modalRoot: createMockEl(),
      modalBox: createMockEl(),
      toasts: createMockEl(),
      logList: createMockEl(),
      saveDot: createMockEl(),
      muteBtn: createMockEl(),
    };
    globalThis.document = {
      getElementById: (id) => mockEls[id] || null,
      body: createMockEl(),
      createElement: () => createMockEl(),
    };
  } else {
    document.body.innerHTML =
      '<div id="eraFlash"></div><div id="modalRoot"><div id="modalBox"></div></div><div id="decision"></div><div id="toasts"></div><div id="logList"></div>';
  }
  globalThis.$ = (id) =>
    typeof document !== "undefined" ? document.getElementById(id) : null;

  globalThis.openProclaim = () => {
    if (S) S.pendingProclaim = true;
  };
  globalThis.openSuccession = (cause) => {
    if (S) S.succession = { cause };
  };
  globalThis.showVictory = () => {
    if (S) S.victoryShown = true;
  };
  globalThis.showGameOver = () => {};
  globalThis.gameOverFn = (reason) => {
    if (S) S.gameOver = { reason };
  };
  globalThis.renderDecision = () => {};
  globalThis.closeModal = () => {};
  globalThis.markAll = () => {};
  globalThis.renderAll = () => {};
  globalThis.save = () => {};
  globalThis.rebuildLog = () => {};
  globalThis.appendLogNode = () => {};
}

function createSimGame(seed, mode = "standard") {
  setupTestDomAndStubs();
  setS({
    v: 4,
    diff: "normal",
    speed: 1,
    prevSpeed: 1,
    muted: true,
    tick: 0,
    sub: 0,
    era: 0,
    stage: 0,
    setName: "Эко-калибровка",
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
    jobs: {},
    jobsBySource: { own: {} },
    jobLocks: {},
    demo: { a: 0, c: 0, e: 0 },
    people: [],
    nextId: 1,
    rulerId: null,
    dyn: [],
    nextDyn: 1,
    bld: { hearth: 1, hut: 1 },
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
    stability: 62,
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
    eventCd: 9,
    regenUsed: {},
    trend: {
      food: 0,
      kn: 0,
      need: 0,
      foodIn: 0,
      spoil: 0,
      huntMeat: 0,
      fishMeat: 0,
      felled: 0,
      planted: 0,
      caught: 0,
      killed: 0,
      buildSpeed: 0,
      upkeep: {},
      upkeepYear: {},
      upkeepLack: [],
      prestige: 0,
    },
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
    ui: {
      tab: "settle",
      logFilter: "all",
      logHidden: {},
      selEnt: null,
      selDyn: null,
      selTile: null,
      unread: 0,
      overlay: "own",
      mv: { z: 1, ox: 0, oy: 0 },
    },
    flags: { lastCombat: -99, heatLogged: false, dynDemoV1: true },
    rngSeed: seed >>> 0,
    __testMode: true,
  });
  setRng(mulberry32(seed));
  const r = newPerson({
    name: "Вождь",
    sex: "m",
    age: 20,
    sk: { gather: 60, rule: 24, wood: 12 },
    job: null,
    traits: ["diligent"],
  });
  const sp = newPerson({
    name: "Хранительница",
    sex: "f",
    age: 18,
    sk: { craft: 48, gather: 20 },
    job: "gather",
    traits: ["fertile"],
  });
  r.spouse = sp.id;
  sp.spouse = r.id;
  S.rulerId = r.id;
  if (typeof invalidateDynIndex === "function") invalidateDynIndex();
  genMap(0);
  genRegion(0);
  rebuildTerritory();

  ensureAutoCfg(S);
  if (mode === "deplete_stress") {
    // Жёсткий стресс-тест на истощение: автоматика отключена, бережный промысел выключен
    S.autoCfg.master = false;
    S.autoCfg.ecoGuard = false;
  } else {
    // Стандартный балансный режим
    applyAutoPreset("balanced");
    S.autoCfg.autoChildJob = true;
    S.autoCfg.autoHousing = true;
  }
}

function resolvePendingEvents() {
  let guard = 0;
  while ((S.pendingDecision || S.decisionQueue.length) && guard++ < 10) {
    const pd = S.pendingDecision || S.decisionQueue[0];
    const ev = EVENTS.find((e) => e.id === pd.eid);
    const vars = pd.vars || {};
    const valid = ev.ch
      .map((c, i) => ({ c, i }))
      .filter(
        ({ c }) =>
          (!c.cond || c.cond(vars)) && (!c.disabled || !c.disabled(vars)),
      );
    if (!valid.length) break;
    resolveChoice(valid[0].i);
  }
  if (S.succession) {
    const h = heirCandidates()[0];
    if (h) crown(h, false);
  }
  if (S.pendingProclaim) {
    proclaim();
  }
}

describe("Калибровка ресурсов и экологии (Food, Trees, Animals, Fish)", () => {
  const SEEDS = [101, 202, 303, 404, 505, 606, 707, 808];
  const CHECKPOINTS = [10, 25, 50, 100]; // года проверки

  it(
    "Сценарий 1: 'Дикий промысел' (Проверка реального истощения без восполнения)",
    { timeout: 60000 },
    () => {
      console.log("\n=======================================================");
      console.log(
        "ТЕСТ 1: ДИКИЙ ПРОМЫСЕЛ (EcoGuard: ВЫКЛ, лесничих/рыбоводов нет)",
      );
      console.log(
        "Цель: проверить, истощаются ли рыба, зверь и лес под нагрузкой",
      );
      console.log("=======================================================");

      const stats = [];

      for (const seed of SEEDS) {
        createSimGame(seed, "deplete_stress");

        // Открываем охоту, рыбалку и деревообработку сразу для честного стресс-теста
        S.tech.traps = 1;
        S.unlockedJobs.fish = true;

        const initial = {
          seed,
          hasWater: T.water,
          startTrees: T.trees,
          startFish: T.water ? T.fishTotal : 0,
          startAnimals: T.animalTotal,
        };

        const history = {};

        for (let year = 1; year <= 100 && !S.gameOver; year++) {
          for (let s = 0; s < 4 && !S.gameOver; s++) {
            resolvePendingEvents();

            // Принудительно направляем людей в первичную добычу (без лесничих/рыбоводов)
            const free = assigned().abstractFree;
            if (free > 0) {
              const jobsToFill = ["wood", "hunt"];
              if (T.water && T.fishTotal > 0) jobsToFill.push("fish");
              jobsToFill.push("gather");

              let idx = 0;
              let left = free;
              while (left > 0) {
                const j = jobsToFill[idx % jobsToFill.length];
                S.jobs[j] = (S.jobs[j] || 0) + 1;
                left--;
                idx++;
              }
            }

            // Автоматически строим хижины при тесноте
            if (
              popTotal() >= housingCap() &&
              canPay(BUILDINGS.hut.cost) &&
              S.queue.length === 0
            ) {
              pay(BUILDINGS.hut.cost);
              S.queue.push({ id: "hut", left: BUILDINGS.hut.time });
            }

            tickSimulation();
          }

          if (CHECKPOINTS.includes(year)) {
            const need = Math.max(1, S.trend.need || popTotal());
            history[year] = {
              pop: popTotal(),
              foodYears: +(foodUnits() / (need * 4)).toFixed(1),
              treesLeftPct: +(
                (T.trees / Math.max(1, initial.startTrees)) *
                100
              ).toFixed(0),
              fishLeftPct: initial.hasWater
                ? +(
                    (T.fishTotal / Math.max(1, initial.startFish)) *
                    100
                  ).toFixed(0)
                : null,
              animalsLeftPct: +(
                (T.animalTotal / Math.max(1, initial.startAnimals)) *
                100
              ).toFixed(0),
              trees: Math.round(T.trees),
              fish: initial.hasWater ? Math.round(T.fishTotal) : 0,
              animals: Math.round(T.animalTotal),
            };
          }
        }

        stats.push({ initial, history, warned: Object.assign({}, S.flags) });
      }

      // Вывод сводки по стресс-тесту
      for (const cp of CHECKPOINTS) {
        let avgTreesPct = 0,
          avgFishPct = 0,
          avgAnimPct = 0,
          avgFoodY = 0,
          waterCount = 0;
        let fishDepletedCount = 0,
          treesDepletedCount = 0,
          animDepletedCount = 0;

        stats.forEach((st) => {
          const h = st.history[cp];
          if (!h) return;
          avgTreesPct += h.treesLeftPct;
          avgAnimPct += h.animalsLeftPct;
          avgFoodY += h.foodYears;
          if (h.trees <= 40) treesDepletedCount++;
          if (h.animals <= 12) animDepletedCount++;

          if (st.initial.hasWater && h.fishLeftPct !== null) {
            avgFishPct += h.fishLeftPct;
            waterCount++;
            if (h.fish <= 25) fishDepletedCount++;
          }
        });

        const n = stats.length;
        console.log(`\n--- Год ${cp} (Стресс без восполнения) ---`);
        console.log(
          `Запас еды на складе: в среднем ${(avgFoodY / n).toFixed(1)} лет потребностей`,
        );
        console.log(
          `Лес: осталось ${(avgTreesPct / n).toFixed(0)}% от старта (критично истощен на ${treesDepletedCount}/${n} сидах)`,
        );
        console.log(
          `Зверь: осталось ${(avgAnimPct / n).toFixed(0)}% от старта (критично истощен на ${animDepletedCount}/${n} сидах)`,
        );
        if (waterCount > 0) {
          console.log(
            `Рыба (на ${waterCount} сидах с водой): осталось ${(avgFishPct / waterCount).toFixed(0)}% от старта (выловлена на ${fishDepletedCount}/${waterCount} сидах)`,
          );
        }
      }

      expect(true).toBe(true);
    },
  );

  it(
    "Сценарий 2: 'Стандартная игра' (Замеры переполнения складов и баланса пищи)",
    { timeout: 60000 },
    () => {
      console.log("\n=======================================================");
      console.log("ТЕСТ 2: СТАНДАРТНАЯ ИГРА (Balanced Auto-Preset)");
      console.log(
        "Цель: замерить, через сколько лет скапливаются излишки еды/рыбы",
      );
      console.log("=======================================================");

      const stats = [];

      for (const seed of SEEDS) {
        createSimGame(seed, "standard");
        const initialWater = T.water;

        // Стандартный путь исследования еды и развития
        queueTech("drying", true);
        queueTech("traps", true);
        queueTech("farming", true);

        const history = {};

        for (let year = 1; year <= 100 && !S.gameOver; year++) {
          for (let s = 0; s < 4 && !S.gameOver; s++) {
            resolvePendingEvents();

            // Строим жилье, когда племя приближается к лимиту
            if (popTotal() >= housingCap() - 1 && S.queue.length === 0) {
              const bId =
                has("construction") && canPay(BUILDINGS.house.cost)
                  ? "house"
                  : "hut";
              const bDef = BUILDINGS[bId];
              if (canPay(bDef.cost)) {
                pay(bDef.cost);
                S.queue.push({ id: bId, left: bDef.time });
              }
            }

            // Исследуем науку дальше по древу
            if (!S.research) {
              const nextT = [
                "drying",
                "traps",
                "pottery",
                "farming",
                "construction",
                "domestication",
                "forestry_t",
              ].find(
                (id) =>
                  !has(id) &&
                  (!TECHS.find((x) => x[0] === id)[4] ||
                    has(TECHS.find((x) => x[0] === id)[4])),
              );
              if (nextT) queueTech(nextT, false);
            }

            tickSimulation();
          }

          if (CHECKPOINTS.includes(year)) {
            const need = Math.max(1, S.trend.need || popTotal());
            history[year] = {
              pop: popTotal(),
              foodTotal: Math.round(foodUnits()),
              foodYears: +(foodUnits() / (need * 4)).toFixed(1),
              stockFish: Math.round(stock("fish")),
              stockMeat: Math.round(stock("meat")),
              stockBerries: Math.round(stock("berries")),
              stockGrain: Math.round(stock("grain")),
              stockWood: Math.round(stock("wood")),
              tTrees: Math.round(T.trees),
              tFish: initialWater ? Math.round(T.fishTotal) : 0,
            };
          }
        }

        stats.push({ seed, hasWater: initialWater, history });
      }

      // Вывод телеметрии по годам
      for (const cp of CHECKPOINTS) {
        let avgFoodUnits = 0,
          avgFoodYears = 0,
          avgFishStock = 0,
          avgPop = 0;
        let maxFoodYears = 0;

        stats.forEach((st) => {
          const h = st.history[cp];
          if (!h) return;
          avgPop += h.pop;
          avgFoodUnits += h.foodTotal;
          avgFoodYears += h.foodYears;
          avgFishStock += h.stockFish;
          if (h.foodYears > maxFoodYears) maxFoodYears = h.foodYears;
        });

        const n = stats.length;
        console.log(
          `\n--- Год ${cp} (Обычная игра, среднее по ${n} сидам) ---`,
        );
        console.log(`Население: ${(avgPop / n).toFixed(0)} чел.`);
        console.log(
          `Еда на складе: ${(avgFoodUnits / n).toFixed(0)} ед. (в среднем на ${(avgFoodYears / n).toFixed(1)} лет вперед, макс: ${maxFoodYears} лет!)`,
        );
        console.log(`Рыба на складе: ${(avgFishStock / n).toFixed(0)} шт.`);
      }

      expect(true).toBe(true);
    },
  );
});
