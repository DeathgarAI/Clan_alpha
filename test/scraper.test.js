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
  toolDemand,
} from "../js/util.js";
import {
  setT,
} from "../js/map.js";
import {
  autoCraftTick, craftLeatherBatch, leatherScraperChance,
} from "../js/economy/index.js";
import {
  AUTO_DEFAULTS,
} from "../js/automation.js";

import { describe, it, expect, beforeEach } from "vitest";






function makeTestState(overrides = {}) {
  return {
    v: 4,
    diff: "normal",
    tick: 10,
    sub: 0,
    era: 0,
    stage: 0,
    setName: "Тест",
    res: { hides: 20, herbs: 10, sharp: 5, scraper: 0, leather: 0 },
    seen: { hides: 1, herbs: 1, sharp: 1 },
    tech: { fire: 1, knapping: 1, weaving: 1, sewing: 1 },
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
      craftRawMin: 2,
    }),
    world: { region: 0, ents: [] },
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

describe("Скребок (scraper)", () => {
  beforeEach(() => {
    setRng(mulberry32(12345));
    setS(makeTestState());
    setT({ water: false, trees: 100, animalTotal: 50, fishTotal: 0 });
  });

  it("toolDemand требует 1 скребок на ремесленника только после sewing", () => {
    S.tech.sewing = 0;
    expect(toolDemand("scraper")).toBe(0);

    S.tech.sewing = 1;
    expect(toolDemand("scraper")).toBe(1);

    S.jobs.craft = 3;
    expect(toolDemand("scraper")).toBe(3);
  });

  it("шанс удвоения кожи зависит от обеспеченности и навыка ремесленников", () => {
    expect(leatherScraperChance()).toBe(0);

    S.res.scraper = 1;
    expect(leatherScraperChance()).toBeCloseTo(0.5, 4);

    S.jobs.craft = 2; // 1 скребок на 2 ремесленников -> половина
    const halfChance = leatherScraperChance();
    S.res.scraper = 2; // полное обеспечение + 2 ремесленника
    const fullChance = leatherScraperChance();
    expect(fullChance).toBeGreaterThan(0.7);
    expect(fullChance).toBeLessThanOrEqual(0.85);
    expect(halfChance).toBeCloseTo(fullChance * 0.5, 4);
  });

  it("craftLeatherBatch даёт бонусную кожу и постепенно изнашивает скребки", () => {
    S.res.scraper = 5;
    S.jobs.craft = 1;
    let totalBonus = 0;
    for (let i = 0; i < 60; i++) {
      totalBonus += craftLeatherBatch(1);
    }
    expect(totalBonus).toBeGreaterThan(15);
    expect(S.res.scraper).toBeLessThan(5);
  });

  it("autoToolsCraft сам поддерживает скребки и выделку кожи", () => {
    S.jobs.craft = 1;
    S.res.sharp = 4;
    S.res.hides = 20;
    S.res.herbs = 10;

    autoCraftTick();
    expect(S.res.scraper).toBeGreaterThanOrEqual(1);
    expect(S.res.leather).toBeGreaterThanOrEqual(1);
  });
});
