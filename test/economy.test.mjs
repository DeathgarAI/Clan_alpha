/* Тесты js/economy.js — production logic.
 * Покрываем: toolMult (множитель инструментов), minerYields (доход шахтёров).
 *
 * Запуск: npx vitest run test/economy.test.mjs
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
  ITEM_CAPS,
} from "../js/data.js";
import {
  S, ruler, stock,
} from "../js/state.js";
import {
  mulberry32, setRng,
} from "../js/core/rng.js";
import {
  bcount, has,
} from "../js/util.js";
import {
  T, rebuildTerritory, tileAt,
} from "../js/map.js";
import {
  newPerson,
} from "../js/people.js";
import {
  applySpoilage, autoCraftTick, autoWorkersTick, buildTick, constructCoeff, consume,
  minerYields, planCraft, produce, toolMult, toolWearTick,
} from "../js/economy/index.js";
import {
  clearTechQueue, moveQueueTech, queueTech, researchTick, techPrereqChain, unqueueTech,
  updateEra,
} from "../js/research.js";
import {
  setAutoLimit,
} from "../js/automation.js";

import { describe, it, expect, beforeEach, afterEach } from "vitest";



describe("toolMult — множитель инструментов для работы", () => {
  beforeEach(() =>
    __setS({ rulerId: 99, people: [], demo: { a: 0, c: 0, e: 0 } }),
  );

  it("база для gather = 1 (без бонусов)", () => {
    S.diff = "normal"; // DIFF.normal.food = 1
    // workersOf('gather').count = 0 → Math.max(1, 0) = 1
    // axes = 0, m = 1
    // все бонусы по нулям → 1 * 1 (food diff)
    expect(toolMult("gather")).toBeCloseTo(1, 5);
  });

  it("hard сложность: множитель DIFF.hard.food = 0.9", () => {
    S.diff = "hard";
    expect(toolMult("gather")).toBeCloseTo(0.9, 5);
  });

  it("soft сложность: множитель DIFF.soft.food = 1.15", () => {
    S.diff = "soft";
    expect(toolMult("gather")).toBeCloseTo(1.15, 5);
  });

  it("топоры ускоряют лесорубов: +20% * min(2, axes/workers)", () => {
    S.diff = "normal";
    S.jobs.wood = 2; // 2 абстрактных лесоруба
    S.bld = {};
    S.res = { axe: 2 }; // 2 топора на 2 лесорубов → axes/w = 1 → 1 + 0.2*1 = 1.2
    expect(toolMult("wood")).toBeCloseTo(1.2, 5);
  });

  it("кап топоров: 2 (axes/w > 2 всё равно даёт 1 + 0.2*2 = 1.4)", () => {
    S.diff = "normal";
    S.jobs.wood = 1;
    S.res = { axe: 10 }; // 10 топоров на 1 лесоруба → axes/w=10 → min(2,10)=2 → 1+0.2*2=1.4
    expect(toolMult("wood")).toBeCloseTo(1.4, 5);
  });

  it("бронзовые орудия считаются как 2 каменных топора", () => {
    S.diff = "normal";
    S.jobs.knap = 1;
    S.res = { bronzetool: 1 }; // axes = 0 + 1*2 = 2 → 1 + 0.2*min(2,2/1=2) = 1.4
    expect(toolMult("knap")).toBeCloseTo(1.4, 5);
  });

  it("копьё +25% к охоте (полное оснащение)", () => {
    S.diff = "normal";
    S.jobs.hunt = 2;
    S.res = { spear: 2 }; // spear/w = 1 → 1 + 0.25*1 = 1.25
    expect(toolMult("hunt")).toBeCloseTo(1.25, 5);
  });

  it("собака +15% к охоте", () => {
    S.diff = "normal";
    S.jobs.hunt = 1;
    S.tech.dog = 1; // no spear, but dog → 1 * 1.15
    expect(toolMult("hunt")).toBeCloseTo(1.15, 5);
  });

  it("шахта x1.5 для miner", () => {
    S.diff = "normal";
    S.jobs.miner = 1;
    S.bld = { mine: 1 };
    expect(toolMult("miner")).toBeCloseTo(1.5, 5);
  });

  it("порт x1.5 для sailor", () => {
    S.diff = "normal";
    S.jobs.sailor = 1;
    S.bld = { port: 1 };
    expect(toolMult("sailor")).toBeCloseTo(1.5, 5);
  });

  it("электростанция +15% * min(2, count)", () => {
    S.diff = "normal";
    S.jobs.gather = 1;
    S.bld = { power: 2 }; // 1 + 0.15*2 = 1.3
    expect(toolMult("gather")).toBeCloseTo(1.3, 5);
  });

  it("robotics +20%", () => {
    S.diff = "normal";
    S.jobs.gather = 1;
    S.tech.robotics = 1;
    expect(toolMult("gather")).toBeCloseTo(1.2, 5);
  });

  it("regent штраф -15% (S.flags.regent = true)", () => {
    S.diff = "normal";
    S.flags.regent = true; // m *= 0.85
    expect(toolMult("gather")).toBeCloseTo(0.85, 5);
  });

  it('edge: work === "wood" с 0 топоров и 0 рабочих — не падает', () => {
    S.diff = "normal";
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
    S.tech.mining = 1;
    const y = minerYields();
    expect(y.copperOre).toBe(1.2);
    expect(y.tinOre).toBe(0.7);
    expect(y.coal).toBe(0.4);
  });

  it("iron_t открывает ironOre", () => {
    S.tech.iron_t = 1;
    expect(minerYields().ironOre).toBe(1.2);
  });

  it("gunpowder открывает saltpeter и sulfur", () => {
    S.tech.gunpowder = 1;
    const y = minerYields();
    expect(y.saltpeter).toBe(0.7);
    expect(y.sulfur).toBe(0.4);
  });

  it("petrochem открывает oil", () => {
    S.tech.petrochem = 1;
    expect(minerYields().oil).toBe(1.4);
  });

  it("electricity открывает bauxite", () => {
    S.tech.electricity = 1;
    expect(minerYields().bauxite).toBe(1);
  });

  it("atom_t открывает uranium", () => {
    S.tech.atom_t = 1;
    expect(minerYields().uranium).toBe(0.6);
  });

  it("все техи сразу — все ресурсы есть", () => {
    Object.assign(S.tech, {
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

describe("constructCoeff / buildTick", () => {
  beforeEach(() => newGameForTests({ seed: 33 }));

  it("constructCoeff учитывает только строителей и камнетёсов (праздные игнорируются)", () => {
    newPerson({
      name: "Праздный",
      sex: "m",
      age: 25,
      job: null,
      sk: { arch: 240 }, // 20 ур. arch, но без работы
    });
    expect(constructCoeff()).toBeCloseTo(1, 5);

    newPerson({
      name: "Строитель",
      sex: "m",
      age: 25,
      job: "builder",
      sk: { mason: 120 }, // 10 ур. mason -> +0.5
    });
    expect(constructCoeff()).toBeCloseTo(1.5, 5);
  });

  it("buildTick завершает постройку, а при открытом construction без строителей — ждёт", () => {
    S.tech.construction = 1;
    S.queue = [{ id: "hut", left: 1 }];
    S.jobs.builder = 0;

    buildTick();
    expect(S.queue.length).toBe(1); // без строителей стройка стоит

    S.demo.a = 2;
    S.jobs.builder = 2;
    const hutsBefore = bcount("hut");
    buildTick();
    expect(S.queue.length).toBe(0);
    expect(bcount("hut")).toBe(hutsBefore + 1);
  });
});

describe("produce / consume / applySpoilage / toolWearTick", () => {
  beforeEach(() => newGameForTests({ seed: 35 }));
  afterEach(() => setRng(mulberry32(0)));

  it("produce: лесоруб валит деревья, лесничий с питомником сажает лес, лидер качает dip", () => {
    const r = ruler();
    r.sk = { rule: 300, dip: 60 }; // уже эволюционировало в dip
    const c = tileAt(S.map.cx, S.map.cy);
    c.owned = true;
    c.water = false;
    c.treesMax = 200;
    c.trees = 100;
    rebuildTerritory();

    S.demo.a = 3;
    S.jobs = { wood: 1 };
    const woodBefore = stock("wood");
    produce(0);

    expect(stock("wood")).toBeGreaterThan(woodBefore);
    expect(r.sk.dip).toBeCloseTo(64.5, 5);
    expect(r.sk.rule).toBe(300);

    // Лесничий + питомник
    S.tech.forestry_t = 1;
    S.bld.nursery = 1;
    S.jobs = { forester: 1 };
    const treesBefore = T.trees;
    produce(0);
    expect(T.trees).toBeGreaterThan(treesBefore);
  });

  it("produce: ученик перенимает опыт наставника, масштабируясь от его уровня", () => {
    const teacher = newPerson({
      name: "Мастер",
      sex: "m",
      age: 30,
      job: "knap",
      sk: { knap: 0 },
    });
    const kid = newPerson({
      name: "Ученик",
      sex: "m",
      age: 10,
      sk: {},
    });
    teacher.childApprentice = kid.id;
    kid.apprenticeOf = teacher.id;

    // g = 5.2 + 0.5 * 1.2 = 5.8; mentor lvl 0 -> mult 0.2 -> kid +1.16, teacher +4.35 (g*0.75)
    setRng(() => 0.5);
    produce(0);

    expect(kid.sk.knap).toBeCloseTo(1.16, 5);
    expect(teacher.sk.knap).toBeCloseTo(4.35, 5);
  });

  it("consume: зимой без одежды тратит ×1.3, с одеждой ×1.1, при голоде снижает здоровье", () => {
    S.people = [ruler()]; // 1 взрослый
    S.demo = { a: 0, c: 0, e: 0 };
    S.res = { berries: 10, clothes: 0 };

    consume(3); // зима без одежды -> -1.3
    expect(S.trend.need).toBeCloseTo(1.3, 5);

    S.res = { berries: 10, clothes: 5 };
    consume(3); // зима в одежде -> -1.1
    expect(S.trend.need).toBeCloseTo(1.1, 5);

    // Голод -> S.hunger++, -stability, -health
    S.res = {};
    const hpBefore = ruler().health;
    consume(0);
    expect(S.hunger).toBe(1);
    expect(ruler().health).toBe(hpBefore - 5);
  });

  it("applySpoilage замедляется хранилищами и сушкой", () => {
    S.res = { milk: 100 };
    S.bld = {};
    S.tech = {};
    const spoilRaw = applySpoilage();

    S.res = { milk: 100 };
    S.bld = { store: 5 };
    S.tech = { drying: 1 };
    const spoilStored = applySpoilage();

    expect(spoilStored).toBeLessThan(spoilRaw);
  });

  it("toolWearTick изнашивает инструменты и оружие во время войны", () => {
    S.demo.a = 5;
    S.jobs = { wood: 2, hunt: 1, warrior: 2 };
    S.res = { axe: 3, spear: 2, armor: 2, steelsword: 2 };

    setRng(() => 0.0); // все chance(>0) срабатывают
    toolWearTick(0, 2.5);

    expect(stock("axe")).toBe(2);
    expect(stock("steelsword")).toBe(1);
    expect(stock("armor")).toBe(1);
  });
});

describe("queueTech / researchTick / updateEra / autoCraftTick (потолок и уголь)", () => {
  beforeEach(() => newGameForTests({ seed: 40 }));

  it("queueTech(id, true) выстраивает всю цепочку, а moveQueueTech не даёт обогнать зависимость", () => {
    [
      "farming",
      "construction",
      "forestry_t",
      "domestication",
      "fishfarm_t",
      "loom",
      "wheel_t",
      "sail_t",
    ].forEach((id) => (S.tech[id] = 1));

    const ok = queueTech("bronze_t", true);
    expect(ok).toBe(true);
    expect(S.research).toBe("mining");
    expect(S.resQueue).toEqual(["copper_t", "bronze_t"]);

    // Нельзя поднять bronze_t выше copper_t
    expect(moveQueueTech("bronze_t", -1)).toBe(false);

    // Удаление copper_t автоматически убирает зависимый bronze_t
    const dropped = unqueueTech("copper_t");
    expect(dropped).toBe(1);
    expect(S.resQueue).toEqual([]);
  });

  it("queueTech отклоняет гейт-технологию эпохи при <70% изученных техник предыдущей эпохи", () => {
    const ok = queueTech("bronze_t", true);
    expect(ok).toBe(false);
    expect(S.research).toBe("mining");
    expect(S.resQueue).toEqual(["copper_t"]);
  });

  it("researchTick без autoPourKn не трогает S.knowledge и переносит остаток в очередь", () => {
    S.autoCfg.autoPourKn = false;
    S.knowledge = 50;
    S.research = "drying";
    S.resQueue = ["sewing"];
    S.resProg = { drying: 195 };
    S.trend.kn = 15; // +15 -> закроет drying (нужно 5) и перенесёт 10 в sewing

    researchTick();

    expect(has("drying")).toBe(true);
    expect(S.research).toBe("sewing");
    expect(S.knowledge).toBe(50); // не тронуто
    expect(S.resProg.sewing).toBe(10);
  });

  it("updateEra при изучении satellite_t раскрывает всех wild-соседей", () => {
    expect(S.world.ents.some((e) => e.status === "wild")).toBe(true);
    S.tech.satellite_t = 1;
    updateEra();

    expect(S.era).toBe(11);
    expect(S.world.ents.every((e) => e.status !== "wild")).toBe(true);
  });

  it("autoCraftTick масштабируется от числа кузниц/мастерских и не стопорится на 6 угля при избытке дерева", () => {
    S.tech.copper_t = 1;
    S.bld = { forge: 2, workshop: 2 }; // cap = 5 -> runs = 5 (без конвейера)
    S.res = { copperOre: 20, coal: 6, wood: 20, copper: 0 };
    S.auto = { copper: true };
    S.autoCfg.craftLimits = true;
    S.autoCfg.craftRawMin = 6;
    setAutoLimit("copper", 20);

    autoCraftTick();

    expect(stock("copper")).toBe(5);
    expect(stock("coal")).toBe(1);
  });

  it("ITEM_CAPS ограничивает полезный крафт корзин (макс 4) и колёс (макс 3)", () => {
    expect(ITEM_CAPS.basket).toBe(4);
    expect(ITEM_CAPS.pot).toBe(4);
    expect(ITEM_CAPS.wheel).toBe(3);
    expect(ITEM_CAPS.ark).toBe(1);

    // При достижении капа planCraft не предлагает крафтить лишнее
    S.res.basket = 4;
    expect(planCraft("basket", 1)).toBeNull();

    S.res.basket = 3;
    S.res.fiber = 50;
    const plan = planCraft("basket", 5);
    expect(plan).not.toBeNull();
    // Из 5 запрошенных должен запланировать только 1 недостающую до 4
    const totalOut = plan.steps.reduce((s, st) => s + st.r.q * st.batches, 0);
    expect(totalOut).toBe(1);
  });

  it("techPrereqChain строит цепочку, clearTechQueue очищает очередь, а researchTick без цели копит S.knowledge", () => {
    expect(techPrereqChain("bronze_t")).toEqual([
      "mining",
      "copper_t",
      "bronze_t",
    ]);

    S.resQueue = ["drying", "pottery"];
    clearTechQueue();
    expect(S.resQueue).toEqual([]);

    S.research = null;
    S.trend.kn = 5;
    S.knowledge = 0;
    researchTick();
    expect(S.knowledge).toBe(5);
  });
});

it("planNeedJobs / autoWorkersTick (balanced) адаптивно реагируют на зиму, голод, сытость и пустую стройку", () => {
  S.demo.a = 20;
  S.tech = {
    fire: 1,
    knapping: 1,
    weaving: 1,
    traps: 1,
    construction: 1,
    writing: 1,
  };
  S.unlockedJobs = {
    gather: true,
    hunt: true,
    wood: true,
    knap: true,
    craft: true,
    keeper: true,
    healer: true,
    warrior: true,
    fish: true,
    builder: true,
    scientist: true,
  };
  S.autoCfg.master = true;
  S.autoCfg.idleAssign = "balanced";
  S.map.tiles.forEach((t) => {
    t.owned = true;
    t.water = true;
    t.fish = { carp: 300 };
    t.fishCap = { carp: 300 };
    t.trees = 200;
    t.treesMax = 200;
    t.berryCap = 10;
  });
  rebuildTerritory();

  // 1. Зима + голод + пустая очередь стройки -> упор в зимнюю рыбалку, 0 строителей
  S.res = { berries: 2 };
  S.queue = [];
  autoWorkersTick(3);
  expect(S.jobs.fish).toBeGreaterThan(0);
  expect(S.jobs.builder || 0).toBe(0);

  // 2. Сытость + заложенная стройка -> появляются строители и учёные
  S.res = { berries: 5000 };
  S.queue = [{ id: "hut", left: 6 }];
  autoWorkersTick(1);
  expect(S.jobs.builder).toBeGreaterThan(0);
  expect(S.jobs.scientist).toBeGreaterThan(0);
});
