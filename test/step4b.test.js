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
  militaryPower,
} from "../js/util.js";
import {
  setT,
} from "../js/map.js";
import {
  produce, upkeepTick,
} from "../js/economy/index.js";
import {
  marketAnnualCap, marketBuy, marketPrice, marketSell,
} from "../js/market.js";
import {
  dipCdLeft, entGiftCoin,
} from "../js/diplomacy.js";
import {
  AUTO_DEFAULTS,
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
      coins: 100,
      tinOre: 0,
      grain: 20,
      paper: 10,
      steelsword: 0,
      musket: 0,
    },
    seen: { coins: 1, grain: 1 },
    tech: {
      fire: 1,
      knapping: 1,
      weaving: 1,
      coin: 1,
      copper_t: 1,
      bronze_t: 1,
      law: 1,
      university: 1,
    },
    jobs: {},
    demo: { a: 8, c: 0, e: 0 },
    people: [],
    bld: { hearth: 1, palace: 1, uni: 1 },
    bldCond: { hearth: 100, palace: 100, uni: 100 },
    bldPaused: {},
    bldActive: { hearth: 1, palace: 1, uni: 1 },
    queue: [],
    marketUsed: 0,
    auto: {},
    autoLim: {},
    autoCfg: Object.assign({}, AUTO_DEFAULTS),
    trend: {},
    world: {
      region: 2,
      ents: [
        {
          id: 101,
          name: "Сосед",
          status: "trade",
          stage: 2,
          era: 3,
          pop: 40,
          mil: 4,
          rel: 20,
          spec: "flint",
        },
      ],
    },
    holdings: [],
    flags: {},
    stability: 100, // militaryPower() читает S.stability; без поля — NaN
    stats: {
      crafts: {},
      births: 0,
      deaths: 0,
      warsWon: 0,
      generations: 1,
      raidsRepelled: 0,
      peakPop: 8,
    },
    log: [],
    __testMode: true,
    ...overrides,
  };
}

describe("Шаг 4Б: рынок, жалование элиты и содержание монетами", () => {
  beforeEach(() => {
    setRng(mulberry32(314));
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

  it("покупка и продажа на рынке соблюдают спред и годовую квоту", () => {
    const buyP = marketPrice("tinOre", "buy");
    const sellP = marketPrice("tinOre", "sell");
    expect(buyP).toBeGreaterThan(sellP);

    const cap = marketAnnualCap();
    expect(cap).toBeGreaterThan(150);

    const resBuy = marketBuy("tinOre", 5);
    expect(resBuy.ok).toBe(true);
    expect(S.res.tinOre).toBe(5);
    expect(S.marketUsed).toBeCloseTo(resBuy.cost, 2);

    const resSell = marketSell("tinOre", 5);
    expect(resSell.ok).toBe(true);
    expect(S.res.tinOre).toBe(0);
    expect(S.res.coins).toBeLessThan(100); // туда-сюда в плюс невозможно

    S.marketUsed = cap;
    expect(marketBuy("grain", 1).ok).toBe(false);
  });

  it("Дворец и Университет работают вполсилы без Монет/казны и на полную при оплате", () => {
    delete S.tech.coin;
    S.res.coins = 0;
    upkeepTick(0, false);
    expect(S.bldActive.palace).toBeCloseTo(0.5, 4);
    expect(S.bldActive.uni).toBeCloseTo(0.5, 4);

    S.tech.coin = 1;
    S.res.coins = 20;
    upkeepTick(0, false);
    expect(S.bldActive.palace).toBeCloseTo(1, 4);
    expect(S.bldActive.uni).toBeCloseTo(1, 4);
    expect(S.res.coins).toBeCloseTo(17, 2); // 1.5 + 1.5
  });

  it("невыплата жалования режет науку учёных и мощь воинов со сталью", () => {
    S.jobs.scientist = 2;
    S.jobs.warrior = 4;
    S.res.steelsword = 4;
    S.res.coins = 50;

    upkeepTick(0, false);
    expect(S.flags.sciUnpaid).toBe(false);
    expect(S.flags.armyUnpaid).toBe(false);
    const fullMil = militaryPower();
    produce(0);
    const fullKn = S.trend.kn;

    // Обнуляем казну
    S.res.coins = 0;
    upkeepTick(0, false);
    expect(S.flags.sciUnpaid).toBe(true);
    expect(S.flags.armyUnpaid).toBe(true);
    expect(militaryPower()).toBeCloseTo(fullMil * 0.75, 2);
    produce(0);
    expect(S.trend.kn).toBeLessThan(fullKn);
  });

  it("дипломатический дар золотом поднимает отношения и использует общий кулдаун дара", () => {
    const res = entGiftCoin(S.world.ents[0], null, (m) => ({ err: m }));
    expect(res).toBeUndefined();
    expect(S.world.ents[0].rel).toBe(28);
    expect(S.res.coins).toBeLessThan(100);
    expect(dipCdLeft(S.world.ents[0], "gift")).toBeGreaterThan(0);
  });
});
