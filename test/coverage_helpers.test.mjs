/* test/coverage_helpers.test.mjs
 *
 * Покрытие ранее НЕ тестируемых экспортируемых функций-хелперов
 *
 * Запуск: npx vitest run test/coverage_helpers.test.mjs
 */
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
  __setS, newGameForTests,
} from "./helpers.js";
import {
  ANIMALS,
} from "../js/data.js";
import {
  S,
} from "../js/state.js";
import {
  effBcount, findRecipe, giftCostOf, isLogCatVisible, maxTradeRoutes, ownDemo, stabilityState, tradeCostOf,
} from "../js/util.js";
import {
  T, cellAnimalCap, mapWarnings, setT,
} from "../js/map.js";
import {
  baseSkillFor, isEvolvedSkill, isJobObsolete, isJobUnlockedForSettlement, jobAssignable, jobUnlockHint,
} from "../js/professions.js";
import {
  eraFoodCost, eraMatches, eraMetalOffer, eraScale, eraXpGain,
} from "../js/events.js";
import {
  calcStabilityTarget,
} from "../js/simulation.js";

import { describe, it, expect, beforeEach } from "vitest";




/* ============================================================
 * events.js — era-хелперы (ранее 0% покрытия)
 * ============================================================ */
describe("events.js — era-хелперы", () => {
  beforeEach(() =>
    __setS({
      era: 0,
      stage: 0,
      demo: { a: 2, c: 0, e: 0 },
      people: [],
      res: {},
    }),
  );

  it("eraMatches: null / число / массив / {min,max}", () => {
    expect(eraMatches(null, 5)).toBe(true);
    expect(eraMatches(2, 2)).toBe(true);
    expect(eraMatches(2, 3)).toBe(false);
    expect(eraMatches([0, 2, 3], 2)).toBe(true);
    expect(eraMatches([0, 2, 3], 1)).toBe(false);
    expect(eraMatches({ min: 2, max: 4 }, 3)).toBe(true);
    expect(eraMatches({ min: 2, max: 4 }, 5)).toBe(false);
    expect(eraMatches({ min: 2 }, 5)).toBe(true); // max = Infinity
    expect(eraMatches({ max: 1 }, 0)).toBe(true); // min = -Infinity
  });

  it("eraScale: растёт с era/stage, минимум 1", () => {
    S.era = 0;
    S.stage = 0;
    expect(eraScale(10)).toBe(10);
    S.era = 2;
    S.stage = 0;
    expect(eraScale(10)).toBe(15); // 10*(1+0.5)
    S.era = 0;
    S.stage = 2;
    expect(eraScale(10)).toBe(17); // 10*(1+0.7)
    expect(eraScale(0)).toBe(1); // max(1, round(0))
    expect(eraScale(0.3)).toBe(1); // round(0.3)=0 -> max(1,0)
  });

  it("eraFoodCost: max(eraScale(base), round(popTotal*(0.45+era*0.08)))", () => {
    S.era = 0;
    S.stage = 0;
    S.demo = { a: 2, c: 0, e: 0 };
    // popTotal≈2 -> round(2*0.45)=1; eraScale(5)=5 -> max=5
    expect(eraFoodCost(5)).toBe(5);
    // при большом населении побеждает поп-член
    S.demo.a = 1000; // popTotal ≈ 1002 -> round(1002*0.45)=451
    expect(eraFoodCost(1)).toBeGreaterThanOrEqual(450);
  });

  it("eraXpGain: round(base*(1+era*0.15))", () => {
    S.era = 0;
    expect(eraXpGain(100)).toBe(100);
    S.era = 2;
    expect(eraXpGain(100)).toBe(130); // 100*1.3
    S.era = 1;
    expect(eraXpGain(7)).toBe(8); // round(7*1.15)=round(8.05)=8
  });

  it("eraMetalOffer: первый металл с запасом>=amt, иначе null", () => {
    S.res = { copper: 5, bronze: 0, iron: 0, steel: 0 };
    expect(eraMetalOffer(3)).toEqual(["copper", 3]);
    expect(eraMetalOffer(5)).toEqual(["copper", 5]);
    expect(eraMetalOffer(6)).toBeNull();
    // сталь приоритетнее, если есть
    S.res.steel = 10;
    expect(eraMetalOffer(4)).toEqual(["steel", 4]);
  });
});

/* ============================================================
 * professions.js — навыки и доступность профессий (ранее ~61%)
 * ============================================================ */
describe("professions.js — навыки и доступность профессий", () => {
  beforeEach(() => __setS({ era: 0, stage: 0, tech: {}, unlockedJobs: {} }));

  it("baseSkillFor / isEvolvedSkill: эволюционировавший навык ссылается на базовый", () => {
    // SKILLS.gather = [..., "farm", "farming"] -> farm эволюционировал из gather
    expect(baseSkillFor("farm")).toBe("gather");
    expect(baseSkillFor("gather")).toBe("gather"); // базовый -> сам себя
    expect(isEvolvedSkill("farm")).toBe(true);
    expect(isEvolvedSkill("gather")).toBe(false);
    expect(isEvolvedSkill("hunt")).toBe(false); // herd эволюционирует ИЗ hunt, сам hunt базовый
  });

  it("isJobObsolete: gather устаревает в era>=2 только когда открыт миграционный приёмник", () => {
    S.era = 1;
    expect(isJobObsolete("gather")).toBe(false); // era < sunsetEra(2)
    S.era = 2;
    expect(isJobObsolete("gather")).toBe(false); // sunsetEra=2, но farming не изучена -> мигрировать некуда
    S.tech.farming = 1;
    expect(isJobObsolete("gather")).toBe(true); // farming открыта -> gather устарел
  });

  it("isJobUnlockedForSettlement: стартеры всегда; smelter по copper_t; прочие по unlockedJobs", () => {
    expect(isJobUnlockedForSettlement("gather")).toBe(true); // STARTER_JOBS
    expect(isJobUnlockedForSettlement("smelter")).toBe(false); // нет copper_t
    S.tech.copper_t = 1;
    expect(isJobUnlockedForSettlement("smelter")).toBe(true);
    expect(isJobUnlockedForSettlement("farmer")).toBe(false); // не стартер, не открыт поселением
    S.unlockedJobs.farmer = true;
    expect(isJobUnlockedForSettlement("farmer")).toBe(true);
  });

  it("jobAssignable: собран из jobReady + obsolete + unlocked", () => {
    expect(jobAssignable("gather")).toBe(true); // t=null, стартер
    expect(jobAssignable("smelter")).toBe(false); // нет copper_t
    S.tech.copper_t = 1;
    expect(jobAssignable("smelter")).toBe(true);
    // устаревшая профессия не назначается
    S.era = 2;
    S.tech.farming = 1;
    expect(jobAssignable("gather")).toBe(false);
  });

  it("jobUnlockHint: фиксированные подсказки для smelter/fish и «не открыто» для неизвестной", () => {
    expect(jobUnlockHint("smelter")).toBe("Изучите технологию «Плавка меди»");
    expect(jobUnlockHint("fish")).toBe("Изучите технологию «Ловушки и сети»");
    expect(jobUnlockHint("planetColonist")).toBe("Не открыто поселением");
  });
});

/* ============================================================
 * util.js — чистые хелперы (ранее ~67% branch)
 * ============================================================ */
describe("util.js — stabilityState / effBcount / findRecipe / costOf / maxTradeRoutes / ownDemo / isLogCatVisible", () => {
  beforeEach(() =>
    __setS({
      era: 0,
      stage: 0,
      bld: {},
      tech: {},
      res: {},
      demo: { a: 2, c: 0, e: 0 },
      people: [],
      holdings: [],
      world: { region: 0, ents: [] },
    }),
  );

  it("stabilityState: 5 тиров по порогам 85/70/45/30 + clamp", () => {
    expect(stabilityState(100).tier).toBe(4);
    expect(stabilityState(100).prod).toBeCloseTo(1.1);
    expect(stabilityState(70).tier).toBe(3);
    expect(stabilityState(50).tier).toBe(2);
    expect(stabilityState(50).prod).toBe(1);
    expect(stabilityState(30).tier).toBe(1);
    expect(stabilityState(30).birth).toBeCloseTo(0.75);
    expect(stabilityState(0).tier).toBe(0);
    expect(stabilityState(0).prod).toBeCloseTo(0.8);
    // clamp за границы -> крайние тиры
    expect(stabilityState(150).tier).toBe(4);
    expect(stabilityState(-10).tier).toBe(0);
    // по умолчанию берёт S.stability (62 -> тиер 2)
    S.stability = 62;
    expect(stabilityState().tier).toBe(2);
  });

  it("effBcount: bcount*active; 0 если построек нет или здание на паузе", () => {
    S.bld = { forge: 2 };
    expect(effBcount("forge")).toBe(2);
    S.bldPaused = { forge: true };
    expect(effBcount("forge")).toBe(0); // пауза
    S.bldPaused = {};
    S.bldActive = { forge: 0.5 };
    expect(effBcount("forge")).toBe(1); // 2*0.5
    expect(effBcount("absent")).toBe(0); // нет построек
  });

  it("findRecipe: ищет по id||o; отсутствующий -> undefined", () => {
    const r = findRecipe("sharp");
    expect(r).toBeDefined();
    expect(r.o).toBe("sharp");
    expect(findRecipe("___nope___")).toBeUndefined();
  });

  it("giftCostOf / tradeCostOf: формулы со stage и pop", () => {
    S.stage = 2;
    const e = { pop: 100 };
    expect(giftCostOf(e)).toBe(10 + 2 * 5 + Math.round(100 * 0.15)); // 35
    expect(tradeCostOf(e)).toBe(12 + 2 * 8 + Math.round(100 * 0.1)); // 38
    // e без pop -> pop=0
    expect(giftCostOf({})).toBe(10 + 10); // 20
  });

  it("maxTradeRoutes: 2+stage+port*2+coin+roads+banking*2", () => {
    S.stage = 2;
    S.bld = {};
    S.tech = {};
    expect(maxTradeRoutes()).toBe(4); // 2+2
    S.tech.coin = 1;
    expect(maxTradeRoutes()).toBe(5);
    S.bld.port = 1;
    expect(maxTradeRoutes()).toBe(7); // +2 за порт
    S.tech.banking = 1;
    expect(maxTradeRoutes()).toBe(9); // +2 за banking
  });

  it("ownDemo: без династии возвращает S.demo", () => {
    S.demo = { a: 5, c: 1, e: 0 };
    expect(ownDemo()).toEqual({ a: 5, c: 1, e: 0 });
  });

  it("isLogCatVisible: all/null -> true; скрытая категория -> false", () => {
    expect(isLogCatVisible(null)).toBe(true);
    expect(isLogCatVisible("all")).toBe(true);
    expect(isLogCatVisible("people")).toBe(true); // logHidden не задан
    S.ui.logHidden = { war: true };
    expect(isLogCatVisible("war")).toBe(false);
    expect(isLogCatVisible("people")).toBe(true);
  });
});

/* ============================================================
 * map.js — cellAnimalCap / mapWarnings (ранее не покрыты)
 * ============================================================ */
describe("map.js — cellAnimalCap / mapWarnings", () => {
  it("cellAnimalCap: лес сажает вместимость по forestRatio; без леса — базовая", () => {
    // treesMax>0, forestRatio=0.5 -> cap*(0.25+0.75*0.5)=cap*0.625
    const c1 = { treesMax: 100, trees: 50, animalCap: { deer: 20 } };
    expect(cellAnimalCap(c1, "deer")).toBeCloseTo(20 * 0.625);
    // вырубленный лес -> 0.25 от капа
    const c2 = { treesMax: 100, trees: 0, animalCap: { deer: 20 } };
    expect(cellAnimalCap(c2, "deer")).toBeCloseTo(20 * 0.25);
    // без леса вообще -> базовая вместимость
    const c3 = { treesMax: 0, animalCap: { deer: 20 } };
    expect(cellAnimalCap(c3, "deer")).toBe(20);
    const c4 = { treesMax: 0, animalCap: {} };
    expect(cellAnimalCap(c4, "deer")).toBe(ANIMALS.deer.cap);
  });

  it("mapWarnings: при T.trees<40 ставит флаг warnWood, при >200 — снимает", () => {
    __setS({ flags: {} });
    setT({ trees: 10, animalTotal: 50, fishTotal: 0, water: false });
    mapWarnings();
    expect(S.flags.warnWood).toBe(1);
    T.trees = 300;
    mapWarnings();
    expect(S.flags.warnWood).toBe(0);
    // дичь ниже порога -> warnBeast
    setT({ trees: 300, animalTotal: 5, fishTotal: 0, water: false });
    mapWarnings();
    expect(S.flags.warnBeast).toBe(1);
  });
});

/* ============================================================
 * simulation.js — calcStabilityTarget (ранее не вызывался из тестов)
 * ============================================================ */
describe("simulation.js — calcStabilityTarget", () => {
  it("возвращает конечное число; переполнение населения снижает целевую стабильность", () => {
    newGameForTests({ seed: 0 });
    const base = calcStabilityTarget().target;
    expect(Number.isFinite(base)).toBe(true);
    // Провоцируем сильное перенаселение относительно жилья — housePenalty растёт.
    S.demo.a = 100000;
    const over = calcStabilityTarget().target;
    expect(over).toBeLessThanOrEqual(base);
    expect(over).toBeGreaterThanOrEqual(0);
  });
});
