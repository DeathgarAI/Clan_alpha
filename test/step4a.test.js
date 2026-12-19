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
  S, setS,
} from "../js/state.js";
import {
  mulberry32, setRng,
} from "../js/core/rng.js";
import {
  scoutCost,
} from "../js/util.js";
import {
  setT,
} from "../js/map.js";
import {
  autoCraftTick, execCraftPlan, getUpkeepYearRecipe, planMaxCraft, produce,
} from "../js/economy/index.js";
import {
  AUTO_DEFAULTS, getAutoLimit,
} from "../js/automation.js";

import { describe, it, expect, beforeEach } from "vitest";






function makeTestState(overrides = {}) {
  return {
    v: 4,
    diff: "normal",
    tick: 16,
    sub: 0,
    era: 4,
    stage: 2,
    setName: "Тест",
    res: {
      copper: 10,
      tin: 10,
      bronze: 5,
      coal: 10,
      glass: 4,
      paper: 10,
      leather: 4,
      spyglass: 0,
      coins: 0,
      berries: 50,
    },
    seen: { copper: 1, tin: 1, bronze: 1, coal: 1, glass: 1, berries: 1 },
    tech: {
      fire: 1,
      knapping: 1,
      weaving: 1,
      coin: 1,
      glass_t: 1,
      paper_t: 1,
      writing: 1,
      law: 1,
    },
    jobs: {},
    demo: { a: 4, c: 0, e: 0 },
    people: [],
    bld: { hearth: 1, forge: 1, library: 1, uni: 1 },
    bldCond: { hearth: 100, forge: 100, library: 100, uni: 100 },
    bldPaused: {},
    bldActive: { hearth: 1, forge: 1, library: 1, uni: 1 },
    queue: [],
    auto: {},
    autoLim: {},
    autoCfg: Object.assign({}, AUTO_DEFAULTS, {
      master: true,
      craftLimits: true,
      craftRawMin: 0,
    }),
    trend: {},
    world: {
      region: 2,
      ents: [
        {
          id: 101,
          name: "Сосед",
          status: "trade",
          stage: 1,
          era: 2,
          pop: 20,
          mil: 2,
          rel: 30,
          spec: "flint",
        },
        {
          id: 102,
          name: "Вассал",
          status: "vassal",
          stage: 1,
          era: 2,
          pop: 20,
          mil: 2,
          rel: 50,
          spec: "clay",
        },
      ],
    },
    holdings: [],
    flags: {},
    stats: {
      crafts: {},
      births: 0,
      deaths: 0,
      warsWon: 0,
      generations: 1,
      raidsRepelled: 0,
      peakPop: 4,
    },
    log: [],
    __testMode: true,
    ...overrides,
  };
}

describe("Шаг 4А: подзорная труба, типографский сплав и чеканка монет", () => {
  beforeEach(() => {
    setRng(mulberry32(99));
    setS(makeTestState());
    setT({
      water: false,
      trees: 100,
      animalTotal: 50,
      fishTotal: 0,
      berryCap: 10,
      fiberCap: 10,
      herbCap: 10,
      cells: [],
    });
  });

  it("подзорная труба снижает scoutCost, усиливает науку и крафтится из бронзы и стекла", () => {
    // Исключаем соседей: бонус труб (+2%/шт) применяется к knIn ДО прибавления
    // tributeKn, поэтому при торговых/вассальных соседях эффективный прирост < 4%.
    S.world.ents = [];
    const baseScout = scoutCost();
    produce(0);
    const baseKn = S.trend.kn;

    const spyPlan = planMaxCraft("spyglass");
    expect(spyPlan).not.toBeNull();
    expect(spyPlan.out).toBe(2); // 4 glass / 2 = 2 spyglasses
    execCraftPlan(spyPlan.plan);
    expect(S.res.spyglass).toBe(2);

    expect(scoutCost()).toBeLessThan(baseScout);
    produce(0);
    expect(S.trend.kn).toBeCloseTo(baseKn * 1.04, 2); // +4% за 2 трубы
  });

  it("printing открывает массовую печать книг (copper+tin) и переключает ремонт Библиотеки/Университета", () => {
    expect(getUpkeepYearRecipe("library")).toEqual({ wood: 2, stone: 1 });
    expect(planMaxCraft("book_print")).toBeNull();

    S.tech.printing = 1;
    expect(getUpkeepYearRecipe("library")).toEqual({
      wood: 2,
      paper: 2,
      copper: 1,
      tin: 1,
    });
    expect(getUpkeepYearRecipe("uni")).toEqual({
      stone: 2,
      flint: 3,
      paper: 3,
      copper: 1,
      tin: 1,
    });

    const bp = planMaxCraft("book_print", 1);
    expect(bp).not.toBeNull();
    const made = execCraftPlan(bp.plan);
    expect(made.book).toBe(3);
  });

  it("торговля и вассалы приносят монеты, а Кузница умеет чеканить медные и бронзовые монеты независимо", () => {
    produce(0);
    expect(S.trend.coins).toBeGreaterThan(3);
    expect(S.res.coins).toBeGreaterThan(3);

    S.res.coins = 0;
    S.auto.coins_bronze = true;
    expect(getAutoLimit("coins")).toBeGreaterThanOrEqual(100);

    autoCraftTick();
    expect(S.res.coins).toBeGreaterThanOrEqual(8);
    expect(S.res.copper).toBe(10); // медная чеканка не включена, медь не тронута
    expect(S.res.bronze).toBeLessThan(5);
  });
});
