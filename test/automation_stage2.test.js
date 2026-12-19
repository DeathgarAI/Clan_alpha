import { vi } from "vitest";
vi.mock("../js/ai_diplomacy.js", () => import("./stubs/ai_diplomacy.js"));
vi.mock("../js/events_era2.js", () => import("./stubs/events_era2.js"));
vi.mock("../js/events_era3.js", () => import("./stubs/events_era3.js"));
vi.mock("../js/events_era4.js", () => import("./stubs/events_era4.js"));
vi.mock("../js/events_era5.js", () => import("./stubs/events_era5.js"));
vi.mock("../js/events_surplus.js", () => import("./stubs/events_surplus.js"));
vi.mock("../js/app/boot.js", () => import("./stubs/boot.js"));
vi.mock("../js/app/saveflow.js", () => import("./stubs/saveflow.js"));
vi.mock("../js/mapView.js", () => import("./stubs/mapView.js"));
vi.mock("../js/modals.js", () => import("./stubs/modals.js"));
vi.mock("../js/ui.js", () => import("./stubs/ui.js"));

import {
  S, setS, stock,
} from "../js/state.js";
import {
  assigned, has,
} from "../js/util.js";
import {
  T, rebuildTerritory,
} from "../js/map.js";
import {
  autoCraftTick, autoWorkersTick, produce,
} from "../js/economy/index.js";
import {
  researchTick,
} from "../js/research.js";
import {
  AUTO_DEFAULTS, setAutoLimit,
} from "../js/automation.js";

import { describe, it, expect, beforeEach } from "vitest";





function makeGameState() {
  setS({
    v: 4,
    diff: "normal",
    speed: 1,
    tick: 0,
    era: 2,
    stage: 0,
    setName: "Тест",
    res: {
      wood: 10,
      coal: 20,
      copperOre: 20,
      milk: 6,
      grain: 10,
      flint: 10,
      fiber: 10,
      sticks: 10,
    },
    seen: {},
    knowledge: 100,
    research: "drying",
    resQueue: ["sewing"],
    resProg: { drying: 150 },
    tech: {
      fire: 1,
      knapping: 1,
      weaving: 1,
      drying: 0,
      construction: 1,
      copper_t: 1,
      domestication: 1,
      farming: 1,
      pottery: 1,
    },
    jobs: { wood: 2, knap: 1 },
    demo: { a: 5, c: 0, e: 0 }, // 2 свободных взрослых (5 - 3)
    people: [],
    nextId: 1,
    rulerId: null,
    dyn: [],
    bld: { hearth: 1, hut: 2, forge: 1, workshop: 1 },
    queue: [],
    auto: { copper: true },
    autoLim: {},
    autoCfg: Object.assign({}, AUTO_DEFAULTS, { ambassadors: [] }),
    autoMem: {},
    map: {
      size: 9,
      stage: 0,
      cx: 4,
      cy: 4,
      tiles: Array.from({ length: 81 }, (_, idx) => ({
        x: idx % 9,
        y: Math.floor(idx / 9),
        terr: "forest",
        owned: idx === 40,
        trees: 20,
        treesMax: 100,
        animals: { deer: 3 },
        animalCap: { deer: 26 },
        fish: {},
        fishCap: {},
        min: {},
        berryCap: 4,
        fiberCap: 2,
        herbCap: 1,
        water: false,
      })),
    },
    lands: [],
    world: { region: 0, ents: [] },
    warScore: {},
    holdings: [],
    stability: 60,
    trend: { food: 0, kn: 10, need: 5 },
    stats: { births: 0, deaths: 0, crafts: {}, warsWon: 0, generations: 1 },
    log: [],
    flags: {},
    __testMode: true,
  });
  rebuildTerritory();
}

describe("Этап 2: базовая автоматизация", () => {
  beforeEach(() => {
    makeGameState();
  });

  it("craftLimits останавливает авто-крафт при достижении лимита и бережёт минимум сырья", () => {
    S.autoCfg.craftLimits = true;
    S.autoCfg.craftRawMin = 6;
    setAutoLimit("copper", 2);
    S.res.copper = 1;

    autoCraftTick();
    expect(stock("copper")).toBe(2); // дошло до лимита 2 и остановилось

    // Проверка защиты сырья: wood=10, coal стоит wood:2 -> при keep=6 можно сделать 2 раза (останется 6)
    S.auto = { coal: true };
    S.res.coal = 0;
    setAutoLimit("coal", 50);
    autoCraftTick();
    expect(stock("wood")).toBeGreaterThanOrEqual(6);
  });

  it("autoFoodCraft перерабатывает скоропортящееся молоко в сыр даже при низком сырье", () => {
    S.autoCfg.autoFoodCraft = true;
    S.jobs.craft = 1; // авто-крафт пищи требует craft-рабочего (gate cs.count>0)
    S.res.grain = 0; // иначе мука/хлеб расходуют лимит операций раньше сыра
    S.res.cheese = 0;
    autoCraftTick();
    expect(stock("cheese")).toBeGreaterThanOrEqual(2);
    expect(stock("milk")).toBe(0);
  });

  it("autoToolsCraft создаёт корзины и горшки до капа, а мастер=false всё выключает", () => {
    S.autoCfg.autoToolsCraft = true;
    S.jobs.craft = 1; // авто-крафт инструментов требует craft-рабочего
    // sharp/cord идут раньше basket/pot в списке авто-крафта и съели бы лимит
    // операций — заполняем их до капа (4), чтобы runAutoRecipe их пропустил.
    S.res.sharp = 4;
    S.res.cord = 4;
    S.res.clay = 20;
    S.res.fiber = 30;
    S.autoCfg.craftRawMin = 2;

    autoCraftTick();
    expect(stock("basket")).toBeGreaterThan(0);
    expect(stock("pot")).toBeGreaterThan(0);

    const before = stock("basket");
    S.autoCfg.master = false;
    autoCraftTick();
    expect(stock("basket")).toBe(before);
  });

  it("ecoGuard не даёт выбить лес ниже 15 и зверей в клетке ниже 2", () => {
    S.autoCfg.ecoGuard = true;
    // Оставим на 1 принадлежащей клетке 16 деревьев и 3 оленя
    const c = S.map.tiles[40];
    c.trees = 16;
    c.animals = { deer: 3 };
    rebuildTerritory();

    S.jobs.wood = 4;
    S.jobs.hunt = 4;
    S.demo.a = 10;
    produce(0);

    expect(T.trees).toBeGreaterThanOrEqual(15);
    expect(c.animals.deer).toBeGreaterThanOrEqual(2);
  });

  it("builderReserve временно ставит строителей на стройку и возвращает после завершения", () => {
    S.autoCfg.builderReserve = true;
    S.queue = [{ id: "hut", left: 6 }];
    autoWorkersTick(0);
    expect(S.jobs.builder).toBe(2);

    S.queue = [];
    autoWorkersTick(1);
    expect(S.jobs.builder).toBe(0);
    expect(S.jobs.wood).toBe(2);
    expect(S.jobs.knap).toBe(1);
  });

  it("winterFood усиливает еду зимой и возвращает рабочих весной", () => {
    S.autoCfg.winterFood = true;
    S.trend.food = -2;
    autoWorkersTick(3); // зима: при открытом скотоводстве переведёт в herder (или gather)
    expect((S.jobs.herder || 0) + (S.jobs.gather || 0)).toBeGreaterThan(0);
    expect(S.jobs.wood).toBeLessThan(2);

    autoWorkersTick(0); // весна
    expect(S.jobs.herder || 0).toBe(0);
    expect(S.jobs.wood).toBe(2);
    expect(S.jobs.knap).toBe(1);
  });

  it("idleAssign пристраивает свободные руки (💤)", () => {
    S.autoCfg.idleAssign = "food";
    expect(assigned().abstractFree).toBe(2);
    autoWorkersTick(0);
    expect(assigned().abstractFree).toBe(0);
  });

  it("autoPourKn вливает свободные знания в исследование и переносит остаток в очередь", () => {
    S.autoCfg.autoPourKn = true;
    // drying: 150/200, knowledge=100, trend.kn=10 -> закроет drying (нужно 50) и вольёт в sewing из очереди
    researchTick();
    expect(has("drying")).toBe(true);
    expect(S.research).toBe("sewing");
    expect(S.knowledge).toBe(0);
    expect(S.resProg.sewing).toBe(60); // 50 остатка знаний + 10 прироста
  });
});
