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
  setT,
} from "../js/map.js";
import {
  autoCraftTick, execCraftPlan, farmerFertilizerShare, planCostCraft, planMaxCraft, produce,
  toolMult,
} from "../js/economy/index.js";
import {
  AUTO_DEFAULTS,
} from "../js/automation.js";

import { describe, it, expect, beforeEach } from "vitest";






function makeTestState(overrides = {}) {
  return {
    v: 4,
    diff: "normal",
    tick: 8, // Весна (s = 0)
    sub: 0,
    era: 1,
    stage: 0,
    setName: "Тест",
    res: {
      hides: 10,
      bone: 8,
      cord: 4,
      bonemeal: 0,
      grain: 0,
      berries: 0,
      fiber: 0,
    },
    seen: { hides: 1, bone: 1, cord: 1 },
    tech: { fire: 1, knapping: 1, weaving: 1, sewing: 1, traps: 1, farming: 1 },
    jobs: {},
    demo: { a: 4, c: 0, e: 0 },
    people: [],
    bld: { hearth: 1 },
    bldCond: { hearth: 100 },
    bldPaused: {},
    bldActive: { hearth: 1 },
    queue: [],
    auto: {},
    autoLim: {},
    autoCfg: Object.assign({}, AUTO_DEFAULTS, {
      master: true,
      autoToolsCraft: true,
      craftLimits: true,
      craftRawMin: 0,
    }),
    trend: {},
    world: { region: 0, ents: [] },
    stability: 62,
    holdings: [],
    lands: [],
    warScore: {},
    rulerId: null,
    regentId: null,
    nextId: 1,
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

describe("Кость: альтернативные рецепты и костяная мука", () => {
  beforeEach(() => {
    setRng(mulberry32(777));
    setS(makeTestState());
    setT({
      water: true,
      trees: 100,
      animalTotal: 50,
      fishTotal: 100,
      berryCap: 10,
      fiberCap: 10,
      herbCap: 10,
      cells: [],
    });
  });

  it("planCostCraft и planMaxCraft находят альтернативы clothes_bone и net_bone без loom/herbs", () => {
    const planClothes = planMaxCraft("clothes_bone");
    expect(planClothes).not.toBeNull();
    expect(planClothes.out).toBe(3); // 10 hides / 3 = 3, 8 bone / 2 = 4

    const made = execCraftPlan(planClothes.plan);
    expect(made.clothes).toBe(3);
    expect(S.res.clothes).toBe(3);
    expect(S.res.bone).toBe(2);

    const netPlan = planMaxCraft("net_bone");
    expect(netPlan).not.toBeNull();
    expect(netPlan.out).toBe(1); // 2 bone, 2 cord
  });

  it("planCostCraft умеет откатываться с основного рецепта clothes на clothes_bone", () => {
    const plan = planCostCraft({ clothes: 1 });
    expect(plan).not.toBeNull();
    const made = execCraftPlan(plan);
    expect(made.clothes).toBe(1);
    expect(S.res.hides).toBe(7);
    expect(S.res.bone).toBe(6);
  });

  it("bonemeal даёт +25% урожая земледельцам и тратится по 0.25/чел. (0.125 зимой)", () => {
    S.jobs.farmer = 4;
    expect(farmerFertilizerShare(0)).toBe(0);

    const baseMult = toolMult("farmer");
    S.res.bonemeal = 1;
    expect(farmerFertilizerShare(0)).toBe(1);
    expect(toolMult("farmer")).toBeCloseTo(baseMult * 1.25, 4);

    produce(0);
    expect(S.res.bonemeal).toBeCloseTo(0, 5);
    expect(S.res.grain).toBeGreaterThan(0);

    // Зимой расход вдвое меньше (4 * 0.125 = 0.5)
    S.tick = 11; // Зима (s = 3)
    S.res.bonemeal = 1;
    produce(3);
    expect(S.res.bonemeal).toBeCloseTo(0.5, 5);
  });

  it("авто-помол костяной муки работает при наличии земледельцев и оставляет минимум 2 кости", () => {
    S.jobs.craft = 1;
    S.jobs.farmer = 2;
    S.res.hides = 0;
    S.res.cord = 0;
    S.res.bone = 4;

    autoCraftTick();
    expect(S.res.bonemeal).toBe(4); // 2 кости перемолоты -> 4 муки
    expect(S.res.bone).toBe(2); // 2 кости остались в резерве
  });
});
