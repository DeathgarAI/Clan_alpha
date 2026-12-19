/* Тесты js/people.js — родственные связи, наследие, наследники.
 * Покрываем: isCloseKin, inheritBirth, jobForSkill, heirPresumptive.
 *
 * Запуск: npx vitest run test/people.test.mjs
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
  JOBS,
} from "../js/data.js";
import {
  S, alive, ruler,
} from "../js/state.js";
import {
  mulberry32, setRng,
} from "../js/core/rng.js";
import {
  kidsOf,
} from "../js/util.js";
import {
  birthRoll, cadetBirths, crown, familyYear, heirPresumptive, inheritBirth,
  isCloseKin, killPerson, newPerson, yearlyPeople,
} from "../js/people.js";
import {
  assignApprentices, autoJobFor, bestJobFor, jobExp, jobForSkill, mentorPass,
  rankJobsFor,
} from "../js/professions.js";

import { describe, it, expect, beforeEach, afterEach } from "vitest";



function makePerson(over) {
  return Object.assign(
    {
      id: 1,
      name: "Тест",
      sex: "m",
      birth: 0,
      sk: {},
      job: null,
      traits: [],
      alive: true,
      parents: null,
      spouse: null,
      health: 100,
      dyn: null,
      mastered: {},
      deathCause: null,
      mentorName: null,
      apprenticeName: null,
      apprenticeOf: null,
      childApprentice: null,
      inheritShare: null,
      leftRod: false,
    },
    over || {},
  );
}

/* ============================================================
 * 1. isCloseKin — проверка близкого родства
 * ============================================================ */
describe("isCloseKin — близкое родство", () => {
  it("родитель и ребёнок — близкие (a родитель b)", () => {
    const parent = makePerson({ id: 1 });
    const child = makePerson({ id: 2, parents: [1, 3] });
    expect(isCloseKin(parent, child)).toBe(true);
  });

  it("родитель и ребёнок — близкие (b родитель a)", () => {
    const parent = makePerson({ id: 1 });
    const child = makePerson({ id: 2, parents: [1, 3] });
    expect(isCloseKin(child, parent)).toBe(true);
  });

  it("братья — близкие (общий родитель)", () => {
    const a = makePerson({ id: 1, parents: [10, 11] });
    const b = makePerson({ id: 2, parents: [10, 11] });
    expect(isCloseKin(a, b)).toBe(true);
  });

  it("сводные братья (один общий родитель) — близкие", () => {
    const a = makePerson({ id: 1, parents: [10, 11] });
    const b = makePerson({ id: 2, parents: [10, 12] }); // общий 10
    expect(isCloseKin(a, b)).toBe(true);
  });

  it("чужие — не близкие", () => {
    const a = makePerson({ id: 1, parents: [10, 11] });
    const b = makePerson({ id: 2, parents: [20, 21] });
    expect(isCloseKin(a, b)).toBe(false);
  });

  it("без родителей у обоих — не близкие", () => {
    const a = makePerson({ id: 1, parents: null });
    const b = makePerson({ id: 2, parents: null });
    expect(isCloseKin(a, b)).toBe(false);
  });

  it("edge: один с родителями, другой без — не близкие", () => {
    const a = makePerson({ id: 1, parents: [10, 11] });
    const b = makePerson({ id: 2, parents: null });
    expect(isCloseKin(a, b)).toBe(false);
  });

  it("edge: тот же человек (a === b по id) — близкий (нельзя жениться на себе)", () => {
    const a = makePerson({ id: 1, parents: null });
    expect(isCloseKin(a, a)).toBe(true);
  });
});

/* ============================================================
 * 2. inheritBirth — наследие мастерства при рождении
 * ============================================================ */
describe("inheritBirth — передача мастерства", () => {
  beforeEach(() => __setS({ tech: {} }));

  it("без genetics: базовый share 0.48..0.60", () => {
    const child = makePerson({ sk: {} });
    const parent = makePerson({ sk: { gather: 60, craft: 30 } });
    const share = inheritBirth(child, [parent]);
    expect(share).toBeGreaterThanOrEqual(0.48);
    expect(share).toBeLessThanOrEqual(0.6);
    // максимум навыка копируется в задаток (apt) с коэффициентом; в sk растёт позже
    expect(child.apt.gather).toBeCloseTo(60 * share, 5);
    expect(child.apt.craft).toBeCloseTo(30 * share, 5);
  });

  it("с genetics: базовый share 0.62..0.74", () => {
    S.tech.genetics = 1;
    const child = makePerson({ sk: {} });
    const parent = makePerson({ sk: { gather: 100 } });
    const share = inheritBirth(child, [parent]);
    expect(share).toBeGreaterThanOrEqual(0.62);
    expect(share).toBeLessThanOrEqual(0.74);
    expect(child.apt.gather).toBeCloseTo(100 * share, 5);
  });

  it("двое родителей: берётся максимум навыка (не делится пополам)", () => {
    const child = makePerson({ sk: {} });
    const p1 = makePerson({ sk: { gather: 100 } });
    const p2 = makePerson({ sk: { gather: 50 } });
    const share = inheritBirth(child, [p1, p2]);
    // берётся максимальный родительский навык (100 * share) в задаток
    expect(child.apt.gather).toBeCloseTo(100 * share, 5);
  });

  it("родитель = null — не падает, ничего не копирует", () => {
    const child = makePerson({ sk: {} });
    const share = inheritBirth(child, [null]);
    expect(share).toBeGreaterThanOrEqual(0.48);
    expect(share).toBeLessThanOrEqual(0.6);
    expect(child.sk).toEqual({});
  });

  it("множественные навыки копируются", () => {
    const child = makePerson({ sk: {} });
    const parent = makePerson({ sk: { gather: 60, craft: 30, hunt: 12 } });
    inheritBirth(child, [parent]);
    expect(child.apt.gather).toBeGreaterThan(0);
    expect(child.apt.craft).toBeGreaterThan(0);
    expect(child.apt.hunt).toBeGreaterThan(0);
  });

  it("child.inheritShare сохраняется", () => {
    const child = makePerson({ sk: {} });
    const parent = makePerson({ sk: { gather: 100 } });
    const share = inheritBirth(child, [parent]);
    expect(child.inheritShare).toBe(share);
  });
});

/* ============================================================
 * 3. jobForSkill — поиск работы по навыку
 * ============================================================ */
describe("jobForSkill — поиск работы по навыку", () => {
  beforeEach(() => __setS({ tech: {} }));

  it('прямой навык: gather → "gather"', () => {
    // JOBS.gather.sk === 'gather'
    expect(jobForSkill("gather")).toBe("gather");
  });

  it('прямой навык: hunt → "hunt"', () => {
    expect(jobForSkill("hunt")).toBe("hunt");
  });

  it('прямой навык: farm → "farmer" (JOBS.farmer.sk === "farm")', () => {
    expect(jobForSkill("farm")).toBe("farmer");
  });

  it('эволюционный навык: strat → warrior (SKILLS.war[2]==="strat")', () => {
    // нет работы с sk='strat', но SKILLS[JOBS.warrior.sk][2] === 'strat'
    expect(jobForSkill("strat")).toBe("warrior");
  });

  it('эволюционный навык: med → healer (SKILLS.heal[2]==="med")', () => {
    expect(jobForSkill("med")).toBe("healer");
  });

  it('несуществующий навык → "gather" (default)', () => {
    expect(jobForSkill("nonexistent")).toBe("gather");
  });

  it('edge: null → "farmer" (SKILLS.farm[2]===null===null → true)', () => {
    // null сначала ищется как JOBS[j].sk===null — не находится.
    // Потом как SKILLS[JOBS[j].sk][2]===null — SKILLS.farm[2]=null → 'farmer'.
    expect(jobForSkill(null)).toBe("farmer");
  });
});

/* ============================================================
 * 4. heirPresumptive — предполагаемый наследник
 * ============================================================ */
describe("heirPresumptive — старший ребёнок правителя", () => {
  beforeEach(() => __setS({ tick: 100, rulerId: 1 }));

  it("возвращает id старшего ребёнка", () => {
    S.people = [
      makePerson({ id: 1, alive: true }), // правитель
      makePerson({ id: 2, alive: true, parents: [1, 9], birth: 20 }), // 20 лет
      makePerson({ id: 3, alive: true, parents: [1, 9], birth: 60 }), // 10 лет
    ];
    expect(heirPresumptive()).toBe(2);
  });

  it("нет живых детей → null", () => {
    S.people = [makePerson({ id: 1, alive: true })];
    expect(heirPresumptive()).toBeNull();
  });

  it("не учитывает чужих детей", () => {
    S.people = [
      makePerson({ id: 1, alive: true }),
      makePerson({ id: 2, alive: true, parents: [5, 6], birth: 20 }), // не ребёнок правителя
    ];
    expect(heirPresumptive()).toBeNull();
  });

  it("учитывает только ЖИВЫХ детей", () => {
    S.people = [
      makePerson({ id: 1, alive: true }),
      makePerson({ id: 2, alive: false, parents: [1, 9], birth: 20 }), // мёртв
      makePerson({ id: 3, alive: true, parents: [1, 9], birth: 60 }),
    ];
    expect(heirPresumptive()).toBe(3);
  });

  it("нет правителя (rulerId === null) → null", () => {
    S.rulerId = null;
    expect(heirPresumptive()).toBeNull();
  });
});

describe("isCloseKin — эпохи и генетика", () => {
  beforeEach(() => __setS({ tick: 100 }));

  it("дед и внук запрещены в любую эпоху (включая era=0)", () => {
    S.era = 0;
    const gp = makePerson({ id: 1 });
    const par = makePerson({ id: 2, parents: [1, 99] });
    const gc = makePerson({ id: 3, parents: [2, 98] });
    S.people = [gp, par, gc];
    expect(isCloseKin(gp, gc)).toBe(true);
  });

  it("дядя и племянница разрешены при era < 3 и запрещены с era >= 3", () => {
    const g1 = makePerson({ id: 1 });
    const g2 = makePerson({ id: 2 });
    const uncle = makePerson({ id: 3, parents: [1, 2] });
    const sib = makePerson({ id: 4, parents: [1, 2] });
    const niece = makePerson({ id: 5, parents: [4, 99] });
    S.people = [g1, g2, uncle, sib, niece];

    S.era = 2;
    expect(isCloseKin(uncle, niece)).toBe(false);

    S.era = 3;
    expect(isCloseKin(uncle, niece)).toBe(true);
  });

  it("кузены с генетикой избегают брака при наличии альтернативы и допускаются без неё", () => {
    S.era = 9;
    S.tech.genetics = 1;
    const g1 = makePerson({ id: 1 });
    const g2 = makePerson({ id: 2 });
    const p1 = makePerson({ id: 3, parents: [1, 2] });
    const p2 = makePerson({ id: 4, parents: [1, 2] });
    const c1 = makePerson({
      id: 5,
      sex: "m",
      birth: 20,
      parents: [3, 90],
    });
    const c2 = makePerson({
      id: 6,
      sex: "f",
      birth: 20,
      parents: [4, 91],
    });
    S.people = [g1, g2, p1, p2, c1, c2];

    // Без альтернативного партнёра — разрешено
    expect(isCloseKin(c1, c2)).toBe(false);

    // С неродственной свободной девушкой — кузены запрещены
    const alt = makePerson({
      id: 7,
      sex: "f",
      birth: 20,
      parents: [80, 81],
    });
    S.people.push(alt);
    expect(isCloseKin(c1, c2)).toBe(true);
  });
});

describe("yearlyPeople / birthRoll / cadetBirths / familyYear", () => {
  beforeEach(() => newGameForTests({ seed: 11 }));
  afterEach(() => setRng(mulberry32(0)));

  it("yearlyPeople: малые группы S.demo.c и S.demo.e взрослеют и умирают вероятностно (нет заморозки)", () => {
    S.bld.hut = 10;
    S.res.berries = 200;
    S.demo = { a: 0, c: 5, e: 4 };
    const deathsBefore = S.stats.deaths;

    setRng(() => 0.1); // chance(5/14) и chance(4/13) срабатывают, а 1/48 — нет
    yearlyPeople();

    expect(S.demo.c).toBe(4);
    expect(S.demo.a).toBe(1);
    expect(S.demo.e).toBe(3);
    expect(S.stats.deaths).toBeGreaterThanOrEqual(deathsBefore + 1);
  });

  it("yearlyPeople при голоде уменьшает S.demo.a и урезает S.jobs под остаток рабочих", () => {
    S.hunger = 2;
    S.demo = { a: 5, c: 0, e: 0 };
    S.jobs = { gather: 5 };
    const deathsBefore = S.stats.deaths;

    setRng(() => 0.0);
    yearlyPeople();

    expect(S.demo.a).toBeLessThan(5);
    expect(S.jobs.gather).toBe(S.demo.a);
    expect(S.stats.deaths).toBeGreaterThanOrEqual(deathsBefore + 1);
  });

  it("birthRoll: при 26+ именных правитель всё равно получает именного наследника", () => {
    for (let i = 0; i < 26; i++) {
      newPerson({ name: "Житель" + i, sex: "m", age: 25 });
    }
    expect(alive().length).toBeGreaterThanOrEqual(26);
    S.bld.hut = 20;
    S.res.berries = 200;
    const r = ruler();
    const beforeKids = kidsOf(r.id).length;

    setRng(() => 0.0);
    birthRoll();

    expect(kidsOf(r.id).length).toBe(beforeKids + 1);
  });

  it("cadetBirths: при 26+ именных сторонние семьи дают прирост в S.demo.c", () => {
    S.bld.hut = 20;
    S.res.berries = 200;
    for (let i = 0; i < 26; i++) {
      newPerson({ name: "Житель" + i, sex: "m", age: 25 });
    }
    const m = newPerson({ name: "Мать", sex: "f", age: 24 });
    const f = newPerson({ name: "Отец", sex: "m", age: 25 });
    m.spouse = f.id;
    f.spouse = m.id;
    const cBefore = S.demo.c;

    setRng(() => 0.0);
    cadetBirths();

    expect(S.demo.c).toBeGreaterThan(cBefore);
  });

  it("familyYear: назначает учеников детям 6–15 лет", () => {
    const child = newPerson({ name: "Юнец", sex: "m", age: 10 });
    const worker = newPerson({
      name: "Мастер",
      sex: "m",
      age: 30,
      job: "gather",
      sk: { gather: 48 },
    });

    familyYear();
    expect(child.apprenticeOf).toBe(worker.id);
    expect(worker.childApprentice).toBe(child.id);
  });
});

describe("killPerson / crown / findBestRegent / mentorPass", () => {
  beforeEach(() => newGameForTests({ seed: 18 }));
  afterEach(() => setRng(mulberry32(0)));

  it("killPerson при смерти ученика очищает связь у наставника", () => {
    const mentor = newPerson({
      name: "Наставник",
      sex: "m",
      age: 35,
      job: "gather",
    });
    const kid = newPerson({ name: "Ученик", sex: "m", age: 10 });
    mentor.childApprentice = kid.id;
    mentor.apprenticeName = kid.name;
    kid.apprenticeOf = mentor.id;
    kid.mentorName = mentor.name;

    killPerson(kid, "несчастный случай");

    expect(kid.alive).toBe(false);
    expect(mentor.childApprentice).toBeNull();
    expect(mentor.apprenticeName).toBeNull();
  });

  it("killPerson на правителе открывает succession, а crown на ребёнке включает регентство", () => {
    const r = ruler();
    const spId = r.spouse;
    const child = newPerson({
      name: "Наследник",
      sex: "m",
      age: 8,
      parents: [r.id, spId],
    });
    const adult = newPerson({
      name: "Советник",
      sex: "m",
      age: 35,
      sk: { rule: 60 },
    });

    killPerson(r, "ушёл к предкам");
    expect(S.succession).not.toBeNull();
    expect(S.reigns.length).toBe(1);

    crown(child, false);
    expect(S.rulerId).toBe(child.id);
    expect(S.succession).toBeNull();
    expect(S.flags.regent).toBe(true);
    expect(S.regentId).toBeTruthy();
    expect([spId, adult.id]).toContain(S.regentId);
  });

  it("mentorPass передаёт опыт от старца (70+) молодому без вычитания собственного навыка", () => {
    const elder = newPerson({
      name: "Старец",
      sex: "m",
      age: 75,
      job: "gather",
      sk: { gather: 120 },
    });
    const young = newPerson({
      name: "Молодой",
      sex: "m",
      age: 14,
      job: "gather",
      sk: { gather: 12 },
    });

    setRng(() => 0.5);
    mentorPass();

    expect(elder.sk.gather).toBe(120); // опыт наставника не уменьшается
    expect(young.sk.gather).toBeGreaterThan(12);
    // mentorPass фиксирует связь со стороны наставника (apprenticeName),
    // а не со стороны ученика — mentorName зарезервирован для формального
    // ученичества через assignApprentices (наставники 16–70, не старцы 70+).
    expect(elder.apprenticeName).toBe(young.name);
  });

  it("assignApprentices: в 16 лет ученик освобождается от наставника", () => {
    const mentor = newPerson({
      name: "М",
      sex: "m",
      age: 40,
      sk: { knap: 60 },
      job: "knap",
    });
    const teen = newPerson({ name: "Т", sex: "m", age: 16, sk: {} });
    teen.apprenticeOf = mentor.id;
    teen.mentorName = mentor.name;
    mentor.childApprentice = teen.id;

    assignApprentices();

    expect(teen.apprenticeOf).toBeNull();
    expect(teen.mentorName).toBeNull();
    expect(mentor.childApprentice).toBeNull();
  });
});

describe("jobExp / rankJobsFor / bestJobFor / autoJobFor", () => {
  beforeEach(() =>
    __setS({
      rngSeed: 0,
      stage: 0,
      tech: { fire: 1, knapping: 1, weaving: 1 },
    }),
  );
  afterEach(() => setRng(mulberry32(0)));

  it("jobExp берёт максимум по цепочке эволюции навыка или 0 при отсутствии опыта", () => {
    expect(jobExp({ sk: { gather: 60, farm: 120 } }, "gather")).toBe(120);
    expect(jobExp({ sk: { gather: 60 } }, "gather")).toBe(60);
    expect(jobExp({ sk: { war: 48, strat: 96 } }, "warrior")).toBe(96);
    expect(jobExp({ sk: {} }, "gather")).toBe(0);
  });

  it("rankJobsFor возвращает доступные профессии (включая gather при пустых техах), а bestJobFor — первую", () => {
    __setS({ rngSeed: 0, tech: {} });
    const p = newPerson({ name: "А", sex: "m", age: 25, sk: { gather: 60 } });
    const ranked = rankJobsFor(p);

    expect(Array.isArray(ranked)).toBe(true);
    expect(ranked.length).toBeGreaterThan(0);
    expect(ranked).toContain("gather");
    expect(bestJobFor(p)).toBe(ranked[0]);
  });

  it("autoJobFor возвращает валидную профессию и воспроизводим на одном сиде", () => {
    setRng(mulberry32(7));
    const p1 = newPerson({
      name: "А",
      sex: "m",
      age: 25,
      sk: { gather: 60, craft: 30 },
    });
    const a = autoJobFor(p1);
    expect(Object.keys(JOBS)).toContain(a);

    setRng(mulberry32(7));
    const p2 = newPerson({
      name: "А2",
      sex: "m",
      age: 25,
      sk: { gather: 60, craft: 30 },
    });
    expect(autoJobFor(p2)).toBe(a);
  });
});
