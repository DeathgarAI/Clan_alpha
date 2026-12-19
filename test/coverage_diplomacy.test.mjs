/* test/coverage_diplomacy.test.mjs
 *
 * Покрытие ранее НЕ тестируемых экспортов js/diplomacy.js:
 *   setDipCd, assimilationCost, entUnion/entUnunion, entSubvert, entRaid.
 *   (entAction dispatch проверен в diplomacy.test.mjs; здесь — сами хендлеры
 *   и их ветки отказов/успеха, которые ранее не вызывались.)
 *
 * Хендлеры имеют сигнатуру (e, r, fail): на отказе возвращают fail(msg)=false,
 * на успехе — undefined. Передаём свой fail-рекордер.
 *
 * Запуск: npx vitest run test/coverage_diplomacy.test.mjs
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
  newGameForTests,
} from "./helpers.js";
import {
  S, ruler, stock,
} from "../js/state.js";
import {
  setRng,
} from "../js/core/rng.js";
import {
  assimilationCost, entRaid, entSubvert, entUnion, entUnunion, setDipCd,
} from "../js/diplomacy.js";

import { describe, it, expect, beforeEach } from "vitest";



function makeFail() {
  let last = null;
  const fn = (m) => {
    last = m;
    return false;
  };
  fn.last = () => last;
  return fn;
}

describe("diplomacy.js — setDipCd / assimilationCost", () => {
  beforeEach(() => newGameForTests({ seed: 0, diff: "normal" }));

  it("setDipCd: пишет e.cd[act] = tick + таймер; null-сущность не валит", () => {
    const e = {};
    setDipCd(e, "gift");
    expect(e.cd.gift).toBe(S.tick + 4); // DIP_CD_TICKS = 4
    setDipCd(e, "trade", 10);
    expect(e.cd.trade).toBe(S.tick + 10);
    expect(() => setDipCd(null, "x")).not.toThrow();
  });

  it("assimilationCost: food = 30+stage*15+min(450,pop*0.6); kn = 15+st*15+era*4", () => {
    S.stage = 2;
    S.era = 1;
    const ac = assimilationCost({ pop: 100, stage: 1 });
    expect(ac.food).toBe(Math.round(30 + 2 * 15 + Math.min(450, 100 * 0.6))); // 120
    expect(ac.kn).toBe(Math.round(15 + 1 * 15 + 1 * 4)); // 34
    // без сущности — дефолты pop=10, stage=0
    const ac2 = assimilationCost(null);
    expect(ac2.food).toBe(Math.round(30 + 2 * 15 + Math.min(450, 10 * 0.6))); // 66
    expect(ac2.kn).toBe(Math.round(15 + 0 + 1 * 4)); // 19
  });
});

describe("diplomacy.js — entUnion / entUnunion", () => {
  let e, fail;
  beforeEach(() => {
    newGameForTests({ seed: 0, diff: "normal" });
    S.res.berries = 5000;
    S.knowledge = 200;
    S.world.ents = [];
    e = {
      id: 1,
      name: "У",
      stage: 0,
      pop: 10,
      mil: 1,
      rel: 0,
      status: "scouted",
      biome: {},
      spec: "berries",
      food: 100,
      personality: { ambition: 0.5 },
      leads: false,
    };
    S.world.ents.push(e);
    fail = makeFail();
  });

  it("entUnion: ветки отказа — уже подчинён / не союзник / rel<80 / без брака / чужой выше строем", () => {
    e.status = "vassal";
    expect(entUnion(e, ruler(), fail)).toBe(false);
    expect(/уже в составе/.test(fail.last())).toBe(true);

    e.status = "scouted";
    expect(entUnion(e, ruler(), fail)).toBe(false);
    expect(/Союз/.test(fail.last())).toBe(true);

    e.status = "ally";
    e.rel = 50;
    expect(entUnion(e, ruler(), fail)).toBe(false);
    expect(/≥ 80/.test(fail.last())).toBe(true);

    e.rel = 80;
    e.marriedInto = false;
    expect(entUnion(e, ruler(), fail)).toBe(false);
    expect(/брака/.test(fail.last())).toBe(true);

    e.marriedInto = true;
    e.stage = 5;
    S.stage = 0;
    expect(entUnion(e, ruler(), fail)).toBe(false);
    expect(/более высокого строя/.test(fail.last())).toBe(true);
  });

  it("entUnion: успех — союз + брак + rel>=80 + престиж/знания/пища -> status=union", () => {
    // Поднимаем державу, чтобы престиж (>=60) и ресурсы прошли.
    S.stage = 2;
    S.era = 2;
    S.demo.a = 100; // realmPop ~102
    S.lands = [{}, {}, {}];
    S.bld.palace = 1;
    S.knowledge = 200;
    S.res.berries = 5000;
    e.status = "ally";
    e.rel = 80;
    e.marriedInto = true;
    e.stage = 0;
    const kn0 = S.knowledge;
    const ok = entUnion(e, ruler(), fail);
    expect(ok).not.toBe(false); // успех (undefined)
    expect(e.status).toBe("union");
    expect(S.prestigeSpent).toBeGreaterThan(0);
    expect(S.knowledge).toBeLessThan(kn0); // списаны знания
  });

  it("entUnunion: отказ если не в унии; успех — union->ally, rel-=30, stability-=5", () => {
    e.status = "scouted";
    expect(entUnunion(e, ruler(), fail)).toBe(false);
    expect(/не состоите в унии/.test(fail.last())).toBe(true);

    e.status = "union";
    e.rel = 60;
    S.stability = 70;
    expect(entUnunion(e, ruler(), fail)).not.toBe(false);
    expect(e.status).toBe("ally");
    expect(e.rel).toBe(30);
    expect(S.stability).toBe(65);
    expect(e.cd.union).toBe(S.tick + 4);
  });
});

describe("diplomacy.js — entSubvert", () => {
  let e, fail;
  beforeEach(() => {
    newGameForTests({ seed: 0, diff: "normal" });
    S.res.berries = 5000;
    S.knowledge = 200;
    S.world.ents = [];
    e = {
      id: 1,
      name: "С",
      stage: 0,
      pop: 20,
      mil: 5,
      rel: 0,
      status: "scouted",
      biome: {},
      spec: "berries",
      food: 100,
      personality: { ambition: 0.5 },
      stability: 50,
      warriors: 5,
    };
    S.world.ents.push(e);
    fail = makeFail();
  });

  it("ветки отказа: wild / подчинённый / союзник / кулдаун / мало знаний+пищи", () => {
    e.status = "wild";
    expect(entSubvert(e, ruler(), fail)).toBe(false);
    expect(/разведать/.test(fail.last())).toBe(true);

    e.status = "vassal";
    expect(entSubvert(e, ruler(), fail)).toBe(false);
    expect(/подчинённых/.test(fail.last())).toBe(true);

    e.status = "ally";
    expect(entSubvert(e, ruler(), fail)).toBe(false);
    expect(/союзника/.test(fail.last())).toBe(true);

    e.status = "scouted";
    e.cd = { subvert: S.tick + 5 };
    expect(entSubvert(e, ruler(), fail)).toBe(false);
    expect(/интригу можно подготовить через/.test(fail.last())).toBe(true);

    e.cd = {};
    S.knowledge = 0; // knCost=20 -> мало
    expect(entSubvert(e, ruler(), fail)).toBe(false);
    expect(/подкупа/.test(fail.last())).toBe(true);
  });

  it("успех (forced win): снижает stability/mil/warriors/rel, списывает знания", () => {
    S.stage = 0; // knCost=20, fCost=25
    S.knowledge = 200;
    S.res.berries = 5000;
    e.status = "scouted";
    e.pop = 20; // <24 -> без раскола
    setRng(() => 0.0); // chance(pWin) -> always true (pWin in [0.2,0.85])
    const kn0 = S.knowledge;
    const ok = entSubvert(e, ruler(), fail);
    expect(ok).not.toBe(false);
    expect(e.stability).toBe(25); // 50 - 25
    expect(e.mil).toBeCloseTo(5 * 0.72); // 3.6
    expect(e.warriors).toBe(Math.max(1, Math.round(5 * 0.72))); // 4
    expect(e.rel).toBe(-20); // 0 - 20
    expect(S.knowledge).toBe(kn0 - 20);
    expect(e.cd.subvert).toBe(S.tick + 20); // setDipCd 20
  });
});

describe("diplomacy.js — entRaid", () => {
  let e, fail;
  beforeEach(() => {
    newGameForTests({ seed: 0, diff: "normal" });
    S.res.berries = 5000;
    S.world.ents = [];
    e = {
      id: 1,
      name: "Р",
      stage: 0,
      pop: 50,
      mil: 5,
      rel: 0,
      status: "scouted",
      biome: {},
      spec: "berries",
      food: 100,
      personality: { ambition: 0.5 },
    };
    S.world.ents.push(e);
    fail = makeFail();
  });

  it("ветки отказа: нет воинов / подчинённый / перемирие / кулдаун / мало пищи", () => {
    S.jobs = {};
    expect(entRaid(e, ruler(), fail)).toBe(false);
    expect(/Нужны воины/.test(fail.last())).toBe(true);

    S.jobs.warrior = 5;
    e.status = "vassal";
    expect(entRaid(e, ruler(), fail)).toBe(false);
    expect(/Нельзя совершать набеги/.test(fail.last())).toBe(true);

    e.status = "scouted";
    e.truceUntil = S.tick + 5;
    expect(entRaid(e, ruler(), fail)).toBe(false);
    expect(/перемирие/.test(fail.last())).toBe(true);

    e.truceUntil = 0;
    e.lastRaidTick = S.tick - 1; // <3 сез. назад
    expect(entRaid(e, ruler(), fail)).toBe(false);
    expect(/настороже/.test(fail.last())).toBe(true);

    e.lastRaidTick = null;
    S.res = {}; // foodUnits = 0
    expect(entRaid(e, ruler(), fail)).toBe(false);
    expect(/припасы/.test(fail.last())).toBe(true);
  });

  it("forced win: rel-=25, lastRaidTick/lastCombat выставлены, pop падает, mil*0.9", () => {
    S.jobs.warrior = 5; // 5 абстрактных воинов
    S.res.berries = 5000;
    S.stage = 0;
    setRng(() => 0.0); // chance(winProb) -> win
    const ok = entRaid(e, ruler(), fail);
    expect(ok).not.toBe(false);
    // детерминированные пред-бой эффекты
    expect(e.rel).toBe(-25); // clamp(0-25)
    expect(e.lastRaidTick).toBe(S.tick);
    expect(S.flags.lastCombat).toBe(S.tick);
    // эффекты победы: popLoss=round(50*0.08)=4, mil*0.9
    expect(e.pop).toBe(46);
    expect(e.mil).toBeCloseTo(5 * 0.9);
    expect(e.food).toBe(94); // 100 - loot(6)
    expect(stock("meat")).toBeGreaterThanOrEqual(3); // addRes meat
  });
});
