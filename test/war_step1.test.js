import { describe, it, expect, beforeEach } from "vitest";

require("../js/data.js");
require("../js/util.js");
require("../js/automation.js");
require("../js/economy.js");
require("../js/warfare.js");
require("../js/world.js");
require("../js/diplomacy.js");

function makeTestState(overrides = {}) {
  return {
    v: 4,
    diff: "normal",
    tick: 20,
    sub: 0,
    era: 6,
    stage: 2,
    setName: "Тест",
    res: {
      musket: 2,
      steelsword: 4,
      bronzesword: 2,
      spear: 5,
      powder: 2,
      coins: 50,
      berries: 50,
    },
    seen: { musket: 1, steelsword: 1, powder: 1, coins: 1 },
    tech: {
      fire: 1,
      knapping: 1,
      weaving: 1,
      coin: 1,
      iron_t: 1,
      steel_t: 1,
      gunpowder: 1,
      musket_t: 1,
    },
    jobs: { warrior: 10 },
    demo: { a: 10, c: 0, e: 0 },
    people: [],
    bld: { hearth: 1 },
    bldCond: { hearth: 100 },
    bldPaused: {},
    bldActive: { hearth: 1 },
    queue: [],
    auto: {},
    autoLim: {},
    autoCfg: Object.assign({}, AUTO_DEFAULTS),
    trend: {},
    world: {
      region: 2,
      ents: [
        {
          id: 101,
          name: "Враг",
          status: "war",
          stage: 2,
          era: 5,
          pop: 30,
          mil: 5,
          rel: -50,
          spec: "flint",
        },
      ],
    },
    holdings: [],
    warScore: {},
    flags: {},
    stats: {
      crafts: {},
      births: 0,
      deaths: 0,
      warsWon: 0,
      generations: 1,
      raidsRepelled: 0,
      peakPop: 10,
    },
    log: [],
    __testMode: true,
    ...overrides,
  };
}

describe("Военка Этап 1: смешанное вооружение и расход пороха", () => {
  beforeEach(() => {
    setRng(mulberry32(111));
    globalThis.S = makeTestState();
    globalThis.T = { water: false, trees: 100, animalTotal: 50, fishTotal: 0 };
  });

  it("armyEquipmentBreakdown честно распределяет оружие сверху вниз", () => {
    // 10 воинов: 2 мушкета, 4 стали, 2 бронзы, 2 копья (3 копья в резерве)
    const eq = armyEquipmentBreakdown(10);
    expect(eq.count).toBe(10);
    expect(eq.musket).toBe(2);
    expect(eq.steelsword).toBe(4);
    expect(eq.bronzesword).toBe(2);
    expect(eq.spear).toBe(2);
    expect(eq.unarmed).toBe(0);
    expect(eq.powderReq).toBeCloseTo(0.5, 4); // 2 * 0.25

    // Средний бонус: (2*2.2 + 4*1.4 + 2*0.7 + 2*0.25)/10 = (4.4 + 5.6 + 1.4 + 0.5)/10 = 1.19
    expect(eq.weaponMult).toBeCloseTo(2.19, 2);
  });

  it("без пороха мушкеты переходят в штыковой бой (+70%)", () => {
    S.res.powder = 0;
    const eq = armyEquipmentBreakdown(10);
    expect(eq.powderRatio).toBe(0);
    expect(eq.musketBonus).toBeCloseTo(0.7, 4);
    // (2*0.7 + 4*1.4 + 2*0.7 + 2*0.25)/10 = (1.4 + 5.6 + 1.4 + 0.5)/10 = 0.89
    expect(eq.weaponMult).toBeCloseTo(1.89, 2);
  });

  it("warsTick списывает порох за мушкетеров во время активной войны", () => {
    expect(S.res.powder).toBe(2);
    warsTick();
    // 2 мушкетера * 0.25 = 0.5 пороха списано
    expect(S.res.powder).toBeCloseTo(1.5, 4);
    expect(S.trend.upkeep.powder).toBeCloseTo(0.5, 4);
  });

  it("upkeepTick берет жалование честно со всех вооруженных сталью и мушкетами", () => {
    // В мирное время: 2 мушкета * 0.4 + 4 стали * 0.25 = 0.8 + 1.0 = 1.8 монет
    S.world.ents[0].status = "scouted";
    upkeepTick(0, false);
    expect(S.res.coins).toBeCloseTo(50 - 1.8, 2);
  });

  it("toolDemand правильно снижает потребность в более простом оружии при наличии лучшего", () => {
    expect(toolDemand("musket")).toBe(10);
    expect(toolDemand("steelsword")).toBe(8); // 10 - 2 musket
    expect(toolDemand("bronzesword")).toBe(4); // 10 - 2 musket - 4 steel
  });
});
