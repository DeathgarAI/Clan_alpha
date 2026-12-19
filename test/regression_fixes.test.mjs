/* test/regression_fixes.test.mjs
 *
 * Регрессионные тесты для багов и для
 * веток, которые до этого не покрывались тестами.
 *
 * Запуск: npx vitest run test/regression_fixes.test.mjs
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
  S, alive, ruler,
} from "../js/state.js";
import {
  setRng,
} from "../js/core/rng.js";
import {
  assigned, kidsOf, militaryPower,
} from "../js/util.js";
import {
  T, genMap, plantTrees, rebuildTerritory, setT,
} from "../js/map.js";
import {
  birthRoll, newPerson,
} from "../js/people.js";
import {
  autoWorkersTick,
} from "../js/economy/index.js";
import {
  AUTO_DEFAULTS, isAutoOn,
} from "../js/automation.js";

import { describe, it, expect, beforeEach, afterEach } from "vitest";



/* ============================================================
 * 1. plantTrees (js/map.js) — регресс ротации посадки
 *
 *    Баг: irnd(cells.length) звался ВНУТРИ цикла — на каждой итерации клетка
 *    пере-выбиралась случайно (с замещением), поэтому клетки с местом под лес
 *    могли вовсе не попасть в обход, и лесничий с питомником ничего не сажал.
 *    Фикс: offset = irnd(cells.length) вынесен до цикла, (i + offset) % len
 *    обходит каждую клетку ровно один раз.
 * ============================================================ */
describe("plantTrees — регресс ротации (js/map.js)", () => {
  beforeEach(() => {
    __setS();
    genMap(0);
  });

  it("обходит ВСЕ клетки с местом и заполняет их полностью (а не пере-выбирает случайные)", () => {
    // 6 принадлежащих клеток, у каждой treesMax=100, trees=99 → ровно 1 место.
    S.map.tiles.forEach((t, i) => {
      if (i < 6) {
        t.owned = true;
        t.treesMax = 100;
        t.trees = 99;
      } else {
        t.owned = false;
        t.treesMax = 0;
        t.trees = 0;
      }
    });
    S.lands = [];
    rebuildTerritory();

    const cells = T.cells.filter((c) => c.treesMax > 0);
    expect(cells.length).toBe(6);
    const totalRoom = cells.reduce((a, c) => a + (c.treesMax - c.trees), 0);
    expect(totalRoom).toBe(6); // по 1 месту на клетку

    const planted = plantTrees(1000); // просим много больше суммарного места
    expect(planted).toBe(totalRoom); // заполнили всё место во ВСЕХ клетках
    cells.forEach((c) => expect(c.trees).toBe(c.treesMax)); // каждая клетка заполнена
  });

  it("при частичном запросе разносит посадку по нескольким клеткам, а не зацикливается на одной", () => {
    // 3 клетки, у каждой комната 5 (treesMax=100, trees=95). Просим 7.
    S.map.tiles.forEach((t, i) => {
      if (i < 3) {
        t.owned = true;
        t.treesMax = 100;
        t.trees = 95;
      } else {
        t.owned = false;
        t.treesMax = 0;
        t.trees = 0;
      }
    });
    S.lands = [];
    rebuildTerritory();

    const planted = plantTrees(7);
    expect(planted).toBe(7);
    const cells = T.cells.filter((c) => c.treesMax > 0);
    const touched = cells.filter((c) => c.trees > 95).length;
    // Ротация должна задеть минимум 2 клетки (5 + 2), а не слить все 7 в одну
    // (одна клетка вместила бы только 5).
    expect(touched).toBeGreaterThanOrEqual(2);
  });
});

/* ============================================================
 * 2. planNeedJobs (js/economy.js) — регресс обязательного craft-рабочего
 *
 *    Баг: пресет "full" включает autoFoodCraft/autoToolsCraft, но planNeedJobs
 *    не гарантировал ни одного craft-рабочего (в секции 5 у craft низкий вес,
 *    и при малом числе свободных рук он получал 0). Авто-крафт простаивал.
 *    Фикс: в секцию 4b добавлено обязательное назначение 1 craft-рабочего,
 *    если включён авто-крафт пищи или инструментов.
 * ============================================================ */
describe("planNeedJobs — craft-рабочий при авто-крафте (js/economy.js)", () => {
  beforeEach(() => {
    __setS({
      v: 4,
      diff: "normal",
      tick: 8,
      era: 2,
      stage: 2,
      setName: "Тестград",
      res: {
        berries: 150,
        meat: 50,
        wood: 30,
        milk: 6,
        copperOre: 20,
        coal: 20,
        copper: 0,
      },
      seen: { berries: 1, meat: 1, wood: 1 },
      knowledge: 40,
      research: "drying",
      resQueue: [],
      resProg: { drying: 170 },
      tech: { fire: 1, knapping: 1, weaving: 1, domestication: 1, copper_t: 1 },
      jobs: {},
      demo: { a: 4, c: 0, e: 0 },
      bld: { hearth: 1, hut: 2, forge: 1, workshop: 1 },
      queue: [],
      auto: { copper: true },
      autoLim: {},
      autoCfg: Object.assign({}, AUTO_DEFAULTS, { ambassadors: [] }),
      autoMem: {},
      map: { size: 15, stage: 2, cx: 7, cy: 7, tiles: [] },
      lands: [],
      world: { region: 2, ents: [] },
      warScore: {},
      holdings: [],
      stability: 65,
      trend: { food: 2, kn: 5, need: 4 },
      stats: { births: 0, deaths: 0, crafts: {}, warsWon: 0, generations: 1 },
      log: [],
      ui: { tab: "map", overlay: "diplomacy" },
      flags: {},
      __testMode: true,
    });
    setT({
      trees: 200,
      animalTotal: 50,
      fishTotal: 0,
      water: false,
      berryCap: 10,
      fiberCap: 6,
      herbCap: 4,
      min: {},
      idx: {},
      cells: [],
      owned: 9,
      area: 225,
    });
  });
  afterEach(() => {
    setT(null);
  });

  it("при autoFoodCraft=ON planNeedJobs резервирует craft-рабочего (фикс секции 4b)", () => {
    S.autoCfg.master = true;
    S.autoCfg.idleAssign = "balanced";
    S.autoCfg.autoFoodCraft = true;

    autoWorkersTick(0);

    // До фикса craft получал 0 (секция 5 не доходила до него при 4 взрослых),
    // и авто-крафт пищи простаивал. После — craft гарантирован.
    expect(S.jobs.craft || 0).toBeGreaterThanOrEqual(1);
    expect(assigned().abstractFree).toBe(0); // все 4 взрослых заняты
  });

  it("без авто-краftа guard не активен — фикс корректно не вмешивается", () => {
    S.autoCfg.master = true;
    S.autoCfg.idleAssign = "balanced";
    // autoFoodCraft/autoToolsCraft остаются false (из AUTO_DEFAULTS)

    autoWorkersTick(0);

    // Секция 4b срабатывает только когда включён авто-крафт; проверяем, что
    // условие guard'а ложно — назначение craft тут остаётся на усмотрение весов.
    expect(isAutoOn("autoFoodCraft")).toBe(false);
    expect(isAutoOn("autoToolsCraft")).toBe(false);
    expect(assigned().abstractFree).toBe(0);
  });
});

/* ============================================================
 * 3. militaryPower (js/util.js) — регресс устойчивости к отсутствию S.stability
 *
 *    Баг-предпосылка: p *= 0.7 + (S.stability / 100) * 0.5 — если S.stability
 *    оказывался undefined (например, в тестовом стенде или при частичном
 *    состоянии), militaryPower() возвращал NaN, и сравнения воина/наёмника
 *    ломались. Фикс: (S.stability || 0) — защита от undefined/нуля.
 *    В реальной игре stability всегда определён, но NaN из военной мощи —
 *    латентный баг, поэтому ветку стоит покрыть.
 * ============================================================ */
describe("militaryPower — устойчивость к отсутствию stability (js/util.js)", () => {
  beforeEach(() => __setS());

  it("при S.stability === undefined возвращает конечное число, не NaN", () => {
    S.jobs.warrior = 4;
    S.people = [];
    S.rulerId = 99; // нет такого персонажа — ruler() нейтрален
    S.stage = 0;
    delete S.stability; // моделируем частичное/повреждённое состояние

    const p = militaryPower();
    expect(Number.isNaN(p)).toBe(false);
    expect(Number.isFinite(p)).toBe(true);
    expect(p).toBeGreaterThan(0); // 4 воина что-то да стоят
  });

  it("масштабируется по stability: 50 → множитель 0.95", () => {
    S.jobs.warrior = 10;
    S.people = [];
    S.rulerId = 99;
    S.stage = 0;
    S.stability = 50;
    // w.count=10, w.avg=eraAvg(0)=2 → skillMult(2)=1.1 → база 11
    // stability 50 → 0.7 + 50/100*0.5 = 0.95 → 11 * 0.95 = 10.45
    expect(militaryPower()).toBeCloseTo(10.45, 5);
  });

  it("масштабируется по stability: 100 → множитель 1.2 (как в существующем тесту)", () => {
    S.jobs.warrior = 10;
    S.people = [];
    S.rulerId = 99;
    S.stage = 0;
    S.stability = 100;
    expect(militaryPower()).toBeCloseTo(13.2, 5);
  });
});

/* ============================================================
 * 4. birthRoll (js/people.js) — регресс гарантии именного наследника
 *
 *    Баг: canNamed = canAddNamedToDyn(rDynId, kidsOf<3?2:0). Когда династия
 *    ещё не основана (dyn=null), все жители попадают в общий пул, и при 26+
 *    именных canAddNamedToDyn возвращал false — правитель не получал именного
 *    наследника, хотя детей у него ещё не было. Фикс: OR kidsOf(r.id)<3 —
 *    правитель всегда может завести до 3 именных наследников.
 * ============================================================ */
describe("birthRoll — гарантия наследника при насыщенном пуле (js/people.js)", () => {
  it("при 26+ именных правитель получает до 3 именных наследников, далее — абстрактный прирост", () => {
    newGameForTests({ seed: 0 });
    const r = ruler();
    // 26 безымянных взрослых (dyn=null) — насыщаем общий пул до cap.
    for (let i = 0; i < 26; i++)
      newPerson({ name: "Ж" + i, sex: "m", age: 25 });
    S.bld.hut = 20; // housingCap >> населения
    S.res.berries = 200;
    expect(alive().length).toBeGreaterThanOrEqual(28); // правитель + супруг + 26

    const before = kidsOf(r.id).length; // 0
    setRng(() => 0.0); // chance(p) срабатывает при любом p > 0

    // 1-й, 2-й, 3-й — именные (фикс: kidsOf<3 перекрывает насыщение пула)
    birthRoll();
    expect(kidsOf(r.id).length).toBe(before + 1);
    birthRoll();
    expect(kidsOf(r.id).length).toBe(before + 2);
    birthRoll();
    expect(kidsOf(r.id).length).toBe(before + 3);

    // 4-й — кап 3 именных: дальше идёт абстрактный прирост S.demo.c
    const c0 = S.demo.c;
    birthRoll();
    expect(kidsOf(r.id).length).toBe(before + 3); // именных больше не добавляем
    expect(S.demo.c).toBeGreaterThan(c0); // абстрактный ребёнок родился
  });
});
