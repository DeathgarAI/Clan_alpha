import { describe, it, expect, beforeEach } from "vitest";

require("../js/data.js");
require("../js/util.js");
require("../js/automation.js");
require("../js/economy.js");

function makeTestState(overrides = {}) {
  return {
    v: 4,
    diff: "normal",
    tick: 16,
    sub: 0,
    era: 3,
    stage: 1,
    setName: "Тест",
    res: { stone: 20, wood: 20, flint: 20, clay: 10 },
    seen: { stone: 1, wood: 1, flint: 1 },
    tech: { fire: 1, knapping: 1, weaving: 1, construction: 1, mining: 1 },
    jobs: {},
    demo: { a: 4, c: 0, e: 0 },
    people: [],
    bld: { walls: 1, house: 1 },
    bldCond: { walls: 100, house: 100 },
    bldPaused: {},
    bldActive: { walls: 1, house: 1 },
    queue: [],
    auto: {},
    autoLim: {},
    autoCfg: Object.assign({}, AUTO_DEFAULTS),
    trend: {},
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

describe("Кремень (flint): щебень, дороги, мушкеты и шахтёры", () => {
  beforeEach(() => {
    setRng(mulberry32(42));
    globalThis.S = makeTestState();
    globalThis.T = { water: false, trees: 100, animalTotal: 50, fishTotal: 0 };
  });

  it("getUpkeepYearRecipe переключает ремонт стен/домов/храмов на щебень после Дорог или Бетона", () => {
    expect(getUpkeepYearRecipe("walls")).toEqual({ stone: 4, wood: 2 });

    S.tech.roads = 1;
    expect(getUpkeepYearRecipe("walls")).toEqual({
      stone: 3,
      wood: 2,
      flint: 3,
    });
    expect(getUpkeepYearRecipe("house")).toEqual({
      wood: 2,
      stone: 1,
      flint: 2,
    });
    expect(getUpkeepYearRecipe("temple")).toEqual({
      stone: 2,
      clay: 1,
      flint: 2,
    });

    delete S.tech.roads;
    S.tech.concrete = 1;
    expect(getUpkeepYearRecipe("walls").flint).toBe(3);
  });

  it("upkeepTick тратит кремень на годовой ремонт стен при открытых Дорогах", () => {
    S.tech.roads = 1;
    const beforeFlint = S.res.flint;
    upkeepTick(0, true); // Новый год
    // walls (3 flint) + house (2 flint) = 5 flint
    expect(S.res.flint).toBe(beforeFlint - 5);
  });

  it("мушкет требует 2 кремня, шахтёры добывают кремень, а Дороги ускоряют стройку на 20%", () => {
    const musket = RECIPES.find((r) => r.o === "musket");
    expect(musket.in.flint).toBe(2);

    expect(minerYields().flint).toBeCloseTo(0.4, 4);

    const baseC = constructCoeff();
    S.tech.roads = 1;
    expect(constructCoeff()).toBeCloseTo(baseC * 1.2, 4);
  });
});
