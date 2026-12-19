/* test/child_job_window.test.mjs
 *
 * Регресс: «некоторые дети не попадают в окно выбора профессии, берут
 * случайные профессии, а игрок обнаруживает именных на никем не
 * назначенных делах».
 *
 * Причины (найдены в headless-симуляции):
 *  1) assignMissingJobs молча «увольнял» именных с профессии при ВРЕМЕННОЙ
 *     нехватке ресурса (лес вырублен → все именные лесорубы мгновенно
 *     рассыпались по bestJobFor, без окна и записи в летописи);
 *  2) дети СМЕШАННЫХ семей (родитель из рода игрока, второй — из чужого)
 *     окно выбора дела не получали ВООБЩЕ — считались «чужими» и молча
 *     получали случайную профессию. Теперь окно получают дети семьи
 *     игрока; чисто чужие подростки направляются своим родом, но с
 *     записью в летопись.
 *
 * Плюс: первые механики на под-тиках (buildSubTick / researchSubTick) —
 * прогресс течёт внутри сезона, итог сезона не меняется.
 *
 * Запуск: npx vitest run test/child_job_window.test.mjs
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
  S, ruler,
} from "../js/state.js";
import {
  mulberry32, setRng,
} from "../js/core/rng.js";
import {
  bcount, jobReady,
} from "../js/util.js";
import {
  genMap, rebuildTerritory,
} from "../js/map.js";
import {
  assignMissingJobs, awaitsChildWindow, newPerson,
} from "../js/people.js";
import {
  canPersonKeepJob, canPersonTakeJob,
} from "../js/professions.js";
import {
  autoWorkersTick, buildSpeedNow, buildTick,
} from "../js/economy/index.js";
import {
  dynTechBonus, researchTick,
} from "../js/research.js";
import {
  AUTO_DEFAULTS,
} from "../js/automation.js";
import {
  subTickSimulation, subTickStep,
} from "../js/simulation.js";

import { describe, it, expect, beforeEach } from "vitest";




function makeDyn(id, name) {
  return {
    id,
    name,
    epi: name,
    founder: "Основатель",
    sk: "gather",
    spec: "gather",
    specWeight: 0.5,
    rep: 12,
    color: "#c0a",
    motto: "«Дело живёт в потомках»",
    born: 1,
    cadet: false,
    parent: null,
    alive: true,
    demo: { a: 0, c: 0, e: 0 },
    jobs: {},
    skillPool: {},
    relToRuler: 0,
    lent: { ruler: 0 },
    strategy: "balanced",
    taxRate: 0,
  };
}

function setUpRulingAndForeign() {
  S.dyn = [makeDyn(1, "Род Свой"), makeDyn(2, "Род Чужой")];
  const rul = newPerson({ name: "Правитель", sex: "m", age: 40, dyn: 1 });
  S.rulerId = rul.id;
  return rul;
}

describe("окно выбора профессии (childGrown) — детям семьи игрока", () => {
  beforeEach(() => {
    __setS({ tick: 0 });
    setRng(mulberry32(11));
    setUpRulingAndForeign();
  });

  it("подросток своего рода получает окно (прежнее поведение)", () => {
    const kid = newPerson({ name: "Свой", sex: "f", age: 12, dyn: 1 });
    assignMissingJobs();
    expect(kid.job).toBeNull();
    expect(
      S.decisionQueue.some(
        (d) => d.eid === "childGrown" && d.vars && d.vars.pid === kid.id,
      ),
    ).toBe(true);
  });

  it("ребёнок смешанной семьи (чужой род, но родитель — свой) получает окно, а не случайную профессию", () => {
    const dad = newPerson({ name: "Папа", sex: "m", age: 40, dyn: 1 });
    const mom = newPerson({ name: "Мама", sex: "f", age: 38, dyn: 2 });
    const kid = newPerson({
      name: "Смеш",
      sex: "m",
      age: 13,
      dyn: 2, // род матери, но отец — из рода игрока
      parents: [dad.id, mom.id],
    });
    expect(awaitsChildWindow(kid)).toBe(true);
    assignMissingJobs();
    expect(kid.job).toBeNull(); // никто не назначил молча
    expect(kid.jobAsked).toBe(true);
    expect(
      S.decisionQueue.some(
        (d) => d.eid === "childGrown" && d.vars && d.vars.pid === kid.id,
      ),
    ).toBe(true);
  });

  it("чисто чужой подросток: окном не заваливаем — род решает сам, но с записью в летопись", () => {
    const dad = newPerson({ name: "ЧужПапа", sex: "m", age: 40, dyn: 2 });
    const kid = newPerson({
      name: "ЧистоЧужой",
      sex: "m",
      age: 13,
      dyn: 2,
      parents: [dad.id, 999],
    });
    expect(awaitsChildWindow(kid)).toBe(false);
    assignMissingJobs();
    expect(kid.job).toBeTruthy(); // род направил
    expect(kid.jobAsked).toBe(true); // окна не будет
    expect(S.log.some((l) => (l.html || "").includes("ЧистоЧужой"))).toBe(true); // но записано в летопись
    expect((S.decisionQueue || []).length).toBe(0);
  });

  it("autoChildJob выбирает дело автоматически (без окна) детям семьи игрока", () => {
    S.autoCfg = Object.assign({}, AUTO_DEFAULTS || {}, {
      master: true,
      autoChildJob: true,
    });
    const own = newPerson({ name: "С", sex: "f", age: 12, dyn: 1 });
    const dad = newPerson({ name: "П", sex: "m", age: 40, dyn: 1 });
    const mixed = newPerson({
      name: "М",
      sex: "m",
      age: 13,
      dyn: 2,
      parents: [dad.id, 999],
    });
    assignMissingJobs();
    expect(own.job).toBeTruthy();
    expect(mixed.job).toBeTruthy();
    expect(
      (S.decisionQueue || []).filter((d) => d.eid === "childGrown").length,
    ).toBe(0);
  });

  it("autoWorkersTick не хватает ждущих окно; остальным чужим род решает сам", () => {
    const dad = newPerson({ name: "П", sex: "m", age: 40, dyn: 1 });
    const mixedTeen = newPerson({
      name: "МТ",
      sex: "m",
      age: 13,
      dyn: 2,
      parents: [dad.id, 999],
    });
    const foreignTeen = newPerson({ name: "ЧТ", sex: "m", age: 13, dyn: 2 });
    const foreignAdult = newPerson({ name: "ЧВ", sex: "m", age: 20, dyn: 2 });
    autoWorkersTick(0);
    expect(mixedTeen.job).toBeNull(); // ждёт окна выбора дела
    expect(foreignTeen.job).toBeTruthy(); // чисто чужой — род направляет
    expect(foreignAdult.job).toBeTruthy();
  });
});

describe("тихая смена профессии (canKeepCur) — больше не рассеивает", () => {
  beforeEach(() => {
    __setS({ tick: 0 });
    setRng(mulberry32(11));
    setUpRulingAndForeign();
    genMap(0); // нужна карта для проверки вырубленного леса
  });

  it("вырубленный лес НЕ снимает именных лесорубов (временная нехватка ресурса)", () => {
    const wc = newPerson({
      name: "Рубака",
      sex: "m",
      age: 30,
      dyn: 1,
      job: "wood",
    });
    S.map.tiles.forEach((t) => (t.trees = 0));
    rebuildTerritory();
    expect(jobReady("wood").ok).toBe(false); // ресурс временно недоступен
    expect(canPersonTakeJob(wc, "wood")).toBe(false); // раньше = увольнение
    expect(canPersonKeepJob(wc, "wood")).toBe(true); // теперь = остаётся
    assignMissingJobs();
    expect(wc.job).toBe("wood");
  });

  it("закрытая профессия: своего сбрасывает с уведомлением, подростку снова покажут окно", () => {
    // miner без нужной техи = разблокировка потеряна
    const miner = newPerson({
      name: "Шахтёр",
      sex: "m",
      age: 30,
      dyn: 1,
      job: "miner",
    });
    assignMissingJobs();
    expect(miner.job).toBeNull(); // сброшено, запись в летописи сделана
    expect(S.log.some((l) => (l.html || "").includes("Шахтёр"))).toBe(true);

    // подросток на закрытой профессии: jobAsked сбрасывается → окно вернётся
    const teen = newPerson({
      name: "Тин",
      sex: "f",
      age: 13,
      dyn: 1,
      job: "miner",
    });
    teen.jobAsked = true;
    assignMissingJobs();
    expect(teen.job).toBeNull();
    expect(teen.jobAsked).toBe(false);
  });

  it("закрытая профессия у чужого рода: род перераспределяет своих сам", () => {
    const fMiner = newPerson({
      name: "ЧужГорн",
      sex: "m",
      age: 30,
      dyn: 2,
      job: "miner",
    });
    assignMissingJobs();
    expect(fMiner.job).toBeTruthy();
    expect(fMiner.job).not.toBe("miner");
  });
});

describe("под-тики: стройка и наука текут внутри сезона, итог сезона тот же", () => {
  beforeEach(() => {
    __setS({ tick: 0 });
    setRng(mulberry32(11));
    setUpRulingAndForeign();
  });

  it("buildSubTick продвигает стройку; buildTick довносит остаток до прежнего итога", () => {
    newPerson({
      name: "Кам",
      sex: "m",
      age: 30,
      dyn: 1,
      job: "builder",
      sk: { mason: 60 },
    });
    S.queue = [{ id: "hut", left: 10 }];
    const speed = buildSpeedNow();
    expect(speed).toBeGreaterThan(0);

    subTickStep(0.25);
    subTickStep(0.25);
    subTickStep(0.25);
    const leftMid = S.queue[0].left;
    expect(leftMid).toBeCloseTo(10 - speed * 0.75, 9); // течёт внутри сезона
    expect(S.subAccBuild).toBeCloseTo(speed * 0.75, 9);

    buildTick(); // граница сезона: довносит только остаток
    expect(S.queue[0].left).toBeCloseTo(10 - speed, 9); // как в старой модели
    expect(S.subAccBuild).toBe(0);
  });

  it("researchSubTick капает знание; researchTick довносит остаток до прежнего итога", () => {
    S.research = "drying";
    S.resProg = {};
    S.trend.kn = 8;
    const fullInc = 8 * dynTechBonus("drying");

    subTickStep(0.25);
    subTickStep(0.25);
    subTickStep(0.25);
    expect(S.resProg.drying).toBeCloseTo(fullInc * 0.75, 9);
    expect(S.subAccKn).toBeCloseTo(fullInc * 0.75, 9);

    researchTick(); // граница сезона: довносит только остаток
    expect(S.resProg.drying).toBeCloseTo(fullInc, 9); // как в старой модели
    expect(S.subAccKn).toBe(0);
  });

  it("полный сезон через subTickSimulation достраивает здание как раньше", () => {
    newGameForTests({ seed: 7 });
    S.dyn = [makeDyn(1, "Род Свой")];
    ruler().dyn = 1;
    newPerson({
      name: "Кам",
      sex: "m",
      age: 30,
      dyn: 1,
      job: "builder",
      sk: { mason: 120 },
    });
    S.queue = [{ id: "hut", left: 0.01 }];
    S.res.berries = 500;
    const huts = bcount("hut");
    let guard = 0;
    while (S.queue.length && guard++ < 12) subTickSimulation();
    expect(bcount("hut")).toBe(huts + 1); // стройка завершилась
    expect(S.subAccBuild).toBeGreaterThan(0);
    let res = subTickSimulation();
    let guard2 = 0;
    while (!res.seasonDone && guard2++ < 12) res = subTickSimulation();
    expect(res.seasonDone).toBe(true);
    expect(S.subAccBuild).toBe(0);
  });

  it("пустые под-тики без стройки/науки безопасны", () => {
    expect(subTickStep(0.25)).toBe(true);
    expect(S.subAccBuild || 0).toBe(0);
    expect(S.subAccKn || 0).toBe(0);
  });
});
