/* Тесты js/economy.js — production logic.
 * Покрываем: toolMult (множитель инструментов), minerYields (доход шахтёров).
 *
 * Запуск: npx vitest run test/economy.test.mjs
 */
import { describe, it, expect, beforeEach } from "vitest";

const __setS = globalThis.__setS;

describe("toolMult — множитель инструментов для работы", () => {
  beforeEach(() =>
    __setS({ rulerId: 99, people: [], demo: { a: 0, c: 0, e: 0 } }),
  );

  it("база для gather = 1 (без бонусов)", () => {
    globalThis.S.diff = "normal"; // DIFF.normal.food = 1
    // workersOf('gather').count = 0 → Math.max(1, 0) = 1
    // axes = 0, m = 1
    // все бонусы по нулям → 1 * 1 (food diff)
    expect(toolMult("gather")).toBeCloseTo(1, 5);
  });

  it("hard сложность: множитель DIFF.hard.food = 0.9", () => {
    globalThis.S.diff = "hard";
    expect(toolMult("gather")).toBeCloseTo(0.9, 5);
  });

  it("soft сложность: множитель DIFF.soft.food = 1.15", () => {
    globalThis.S.diff = "soft";
    expect(toolMult("gather")).toBeCloseTo(1.15, 5);
  });

  it("топоры ускоряют лесорубов: +20% * min(2, axes/workers)", () => {
    globalThis.S.diff = "normal";
    globalThis.S.jobs.wood = 2; // 2 абстрактных лесоруба
    globalThis.S.bld = {};
    globalThis.S.res = { axe: 2 }; // 2 топора на 2 лесорубов → axes/w = 1 → 1 + 0.2*1 = 1.2
    expect(toolMult("wood")).toBeCloseTo(1.2, 5);
  });

  it("кап топоров: 2 (axes/w > 2 всё равно даёт 1 + 0.2*2 = 1.4)", () => {
    globalThis.S.diff = "normal";
    globalThis.S.jobs.wood = 1;
    globalThis.S.res = { axe: 10 }; // 10 топоров на 1 лесоруба → axes/w=10 → min(2,10)=2 → 1+0.2*2=1.4
    expect(toolMult("wood")).toBeCloseTo(1.4, 5);
  });

  it("бронзовые орудия считаются как 2 каменных топора", () => {
    globalThis.S.diff = "normal";
    globalThis.S.jobs.knap = 1;
    globalThis.S.res = { bronzetool: 1 }; // axes = 0 + 1*2 = 2 → 1 + 0.2*min(2,2/1=2) = 1.4
    expect(toolMult("knap")).toBeCloseTo(1.4, 5);
  });

  it("копьё +25% к охоте (полное оснащение)", () => {
    globalThis.S.diff = "normal";
    globalThis.S.jobs.hunt = 2;
    globalThis.S.res = { spear: 2 }; // spear/w = 1 → 1 + 0.25*1 = 1.25
    expect(toolMult("hunt")).toBeCloseTo(1.25, 5);
  });

  it("собака +15% к охоте", () => {
    globalThis.S.diff = "normal";
    globalThis.S.jobs.hunt = 1;
    globalThis.S.tech.dog = 1; // no spear, but dog → 1 * 1.15
    expect(toolMult("hunt")).toBeCloseTo(1.15, 5);
  });

  it("шахта x1.5 для miner", () => {
    globalThis.S.diff = "normal";
    globalThis.S.jobs.miner = 1;
    globalThis.S.bld = { mine: 1 };
    expect(toolMult("miner")).toBeCloseTo(1.5, 5);
  });

  it("порт x1.5 для sailor", () => {
    globalThis.S.diff = "normal";
    globalThis.S.jobs.sailor = 1;
    globalThis.S.bld = { port: 1 };
    expect(toolMult("sailor")).toBeCloseTo(1.5, 5);
  });

  it("электростанция +15% * min(2, count)", () => {
    globalThis.S.diff = "normal";
    globalThis.S.jobs.gather = 1;
    globalThis.S.bld = { power: 2 }; // 1 + 0.15*2 = 1.3
    expect(toolMult("gather")).toBeCloseTo(1.3, 5);
  });

  it("robotics +20%", () => {
    globalThis.S.diff = "normal";
    globalThis.S.jobs.gather = 1;
    globalThis.S.tech.robotics = 1;
    expect(toolMult("gather")).toBeCloseTo(1.2, 5);
  });

  it("regent штраф -15% (S.flags.regent = true)", () => {
    globalThis.S.diff = "normal";
    globalThis.S.flags.regent = true; // m *= 0.85
    expect(toolMult("gather")).toBeCloseTo(0.85, 5);
  });

  it('edge: work === "wood" с 0 топоров и 0 рабочих — не падает', () => {
    globalThis.S.diff = "normal";
    expect(toolMult("wood")).toBeCloseTo(1, 5); // axes=0, w=max(1,0)=1, 1+0.2*0=1
  });
});

describe("minerYields — доход шахтёров по техам", () => {
  beforeEach(() => __setS({ rulerId: 99, tech: {} }));

  it("база: только stone и sand", () => {
    const y = minerYields();
    expect(y.stone).toBe(0.5);
    expect(y.sand).toBe(1);
    expect(y.copperOre).toBeUndefined();
    expect(y.ironOre).toBeUndefined();
  });

  it("mining открывает copperOre, tinOre, coal", () => {
    globalThis.S.tech.mining = 1;
    const y = minerYields();
    expect(y.copperOre).toBe(1.2);
    expect(y.tinOre).toBe(0.7);
    expect(y.coal).toBe(0.4);
  });

  it("iron_t открывает ironOre", () => {
    globalThis.S.tech.iron_t = 1;
    expect(minerYields().ironOre).toBe(1.2);
  });

  it("gunpowder открывает saltpeter и sulfur", () => {
    globalThis.S.tech.gunpowder = 1;
    const y = minerYields();
    expect(y.saltpeter).toBe(0.7);
    expect(y.sulfur).toBe(0.4);
  });

  it("petrochem открывает oil", () => {
    globalThis.S.tech.petrochem = 1;
    expect(minerYields().oil).toBe(1.4);
  });

  it("electricity открывает bauxite", () => {
    globalThis.S.tech.electricity = 1;
    expect(minerYields().bauxite).toBe(1);
  });

  it("atom_t открывает uranium", () => {
    globalThis.S.tech.atom_t = 1;
    expect(minerYields().uranium).toBe(0.6);
  });

  it("все техи сразу — все ресурсы есть", () => {
    Object.assign(globalThis.S.tech, {
      mining: 1,
      iron_t: 1,
      gunpowder: 1,
      petrochem: 1,
      electricity: 1,
      atom_t: 1,
    });
    const y = minerYields();
    [
      "stone",
      "sand",
      "copperOre",
      "tinOre",
      "coal",
      "ironOre",
      "saltpeter",
      "sulfur",
      "oil",
      "bauxite",
      "uranium",
    ].forEach((k) => {
      expect(y[k]).toBeGreaterThan(0);
    });
  });
});
