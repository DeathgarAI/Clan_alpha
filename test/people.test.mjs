/* Тесты js/people.js — родственные связи, наследие, наследники.
 * Покрываем: isCloseKin, inheritBirth, jobForSkill, heirPresumptive.
 *
 * Запуск: npx vitest run test/people.test.mjs
 */
import { describe, it, expect, beforeEach } from "vitest";

const __setS = globalThis.__setS;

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

  it("edge: тот же человек (a === b по id) — не близкий (!!! не проверяется)", () => {
    // isCloseKin не проверяет a.id === b.id, только parent-связи
    const a = makePerson({ id: 1, parents: null });
    expect(isCloseKin(a, a)).toBe(false);
  });
});

/* ============================================================
 * 2. inheritBirth — наследие мастерства при рождении
 * ============================================================ */
describe("inheritBirth — передача мастерства", () => {
  beforeEach(() => __setS({ tech: {} }));

  it("без genetics: базовый share 0 + rnd*0.5 (в диапазоне [0, 0.5])", () => {
    const child = makePerson({ sk: {} });
    const parent = makePerson({ sk: { gather: 60, craft: 30 } });
    const share = inheritBirth(child, [parent]);
    expect(share).toBeGreaterThanOrEqual(0);
    expect(share).toBeLessThanOrEqual(0.5);
    // доля мастерства скопирована
    expect(child.sk.gather).toBeCloseTo(60 * share, 5);
    expect(child.sk.craft).toBeCloseTo(30 * share, 5);
  });

  it("с genetics: базовый 0.15 + rnd*0.45 (в диапазоне [0.15, 0.6])", () => {
    globalThis.S.tech.genetics = 1;
    const child = makePerson({ sk: {} });
    const parent = makePerson({ sk: { gather: 100 } });
    const share = inheritBirth(child, [parent]);
    expect(share).toBeGreaterThanOrEqual(0.15);
    expect(share).toBeLessThanOrEqual(0.6);
    expect(child.sk.gather).toBeCloseTo(100 * share, 5);
  });

  it("двое родителей: доля делится поровну", () => {
    const child = makePerson({ sk: {} });
    const p1 = makePerson({ sk: { gather: 100 } });
    const p2 = makePerson({ sk: { gather: 50 } });
    const share = inheritBirth(child, [p1, p2]);
    // каждый родитель даёт sk * share/2
    expect(child.sk.gather).toBeCloseTo(
      (100 * share) / 2 + (50 * share) / 2,
      5,
    );
  });

  it("родитель = null — не падает, ничего не копирует", () => {
    const child = makePerson({ sk: {} });
    const share = inheritBirth(child, [null]);
    expect(share).toBeGreaterThanOrEqual(0);
    expect(share).toBeLessThanOrEqual(0.5);
    expect(child.sk).toEqual({});
  });

  it("множественные навыки копируются", () => {
    const child = makePerson({ sk: {} });
    const parent = makePerson({ sk: { gather: 60, craft: 30, hunt: 12 } });
    inheritBirth(child, [parent]);
    expect(child.sk.gather).toBeGreaterThan(0);
    expect(child.sk.craft).toBeGreaterThan(0);
    expect(child.sk.hunt).toBeGreaterThan(0);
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
    globalThis.S.people = [
      makePerson({ id: 1, alive: true }), // правитель
      makePerson({ id: 2, alive: true, parents: [1, 9], birth: 20 }), // 20 лет
      makePerson({ id: 3, alive: true, parents: [1, 9], birth: 60 }), // 10 лет
    ];
    expect(heirPresumptive()).toBe(2);
  });

  it("нет живых детей → null", () => {
    globalThis.S.people = [makePerson({ id: 1, alive: true })];
    expect(heirPresumptive()).toBeNull();
  });

  it("не учитывает чужих детей", () => {
    globalThis.S.people = [
      makePerson({ id: 1, alive: true }),
      makePerson({ id: 2, alive: true, parents: [5, 6], birth: 20 }), // не ребёнок правителя
    ];
    expect(heirPresumptive()).toBeNull();
  });

  it("учитывает только ЖИВЫХ детей", () => {
    globalThis.S.people = [
      makePerson({ id: 1, alive: true }),
      makePerson({ id: 2, alive: false, parents: [1, 9], birth: 20 }), // мёртв
      makePerson({ id: 3, alive: true, parents: [1, 9], birth: 60 }),
    ];
    expect(heirPresumptive()).toBe(3);
  });

  it("нет правителя (rulerId === null) → null", () => {
    globalThis.S.rulerId = null;
    expect(heirPresumptive()).toBeNull();
  });
});
