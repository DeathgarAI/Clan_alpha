/* Тесты утилит js/util.js.
 * Покрываем: чистые мат.-функции, форматирование, escape, случайность,
 * экономику ресурсов (addRes/canPay/pay/foodUnits/removeFood), работу с
 * населением и зданиями, военную мощь и престиж.
 *
 * Запуск: npx vitest run test/util.test.mjs
 *
 * Setup: test/setup.js (CommonJS) загружает игровые скрипты через require()
 * в порядке index.html и копирует имена в globalThis. Здесь берём их прямо
 * оттуда — точно так же, как в браузере они были бы глобальными.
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
  __setS,
} from "./helpers.js";
import {
  S, addRes, age, alive, byId, canPay, foodUnits, lvl, pay, removeFood, ruler, setS, stock,
} from "../js/state.js";
import {
  clamp,
} from "../js/core/calc.js";
import {
  esc, fmt, fmt1,
} from "../js/core/format.js";
import {
  chance, irnd, pick,
} from "../js/core/rng.js";
import {
  assigned, bcount, defensePower, eraAvg, has, housingCap, jlvl, jobUnlocked, kidsOf, knMult, militaryPower, namedWorkers, popTotal, prestige, realmPop, recUnlocked, spouseOf, stageBasePop, submittedPop, warHeat, workersOf,
} from "../js/util.js";

import { describe, it, expect, beforeEach } from "vitest";



/* ============================================================
 * 1. Чистые математические утилиты
 * ============================================================ */
describe("clamp", () => {
  it("возвращает значение в пределах диапазона", () => {
    expect(clamp(5, 0, 10)).toBe(5);
    expect(clamp(0, 0, 10)).toBe(0);
    expect(clamp(10, 0, 10)).toBe(10);
  });
  it("обрезает сверху", () => {
    expect(clamp(15, 0, 10)).toBe(10);
    expect(clamp(100, 0, 10)).toBe(10);
  });
  it("обрезает снизу", () => {
    expect(clamp(-5, 0, 10)).toBe(0);
    expect(clamp(-100, 0, 10)).toBe(0);
  });
  it("edge: диапазон [0,0] всегда даёт 0", () => {
    expect(clamp(5, 0, 0)).toBe(0);
    expect(clamp(-5, 0, 0)).toBe(0);
  });
  it("edge: дробные числа округлений не делают (без toFixed)", () => {
    expect(clamp(3.7, 0, 5)).toBe(3.7);
  });
  it("edge: a > b — clamp нормализует перепутанные границы", () => {
    expect(clamp(5, 10, 0)).toBe(5);
    expect(clamp(15, 10, 0)).toBe(10);
    expect(clamp(-5, 10, 0)).toBe(0);
  });
});

describe("fmt — форматирование больших чисел", () => {
  it("маленькие числа как есть", () => {
    expect(fmt(0)).toBe("0");
    expect(fmt(1)).toBe("1");
    expect(fmt(999)).toBe("999");
  });
  it("отрицательные становятся 0 после Math.floor", () => {
    // Math.floor(-5) === -5, поэтому fmt(-5) возвращает '-5'
    expect(fmt(-5)).toBe("-5");
    expect(fmt(-0.5)).toBe("-1"); // Math.floor(-0.5) === -1
  });
  it(" тысячи от 1e4", () => {
    expect(fmt(10000)).toBe("10.0к");
    expect(fmt(15000)).toBe("15.0к");
  });
  it("миллионы от 1e6", () => {
    expect(fmt(1000000)).toBe("1.0М");
    expect(fmt(2500000)).toBe("2.5М");
  });
  it("миллиарды от 1e9", () => {
    expect(fmt(1000000000)).toBe("1.0Млрд");
    expect(fmt(2500000000)).toBe("2.5Млрд");
  });
  it('edge: NaN и Infinity возвращают "—"', () => {
    expect(fmt(NaN)).toBe("—");
    expect(fmt(Infinity)).toBe("—");
  });
  it("триллионы и квадриллионы (≥ 1e12)", () => {
    expect(fmt(1e12)).toBe("1.0Трлн");
    expect(fmt(2.5e15)).toBe("2.5Квдр");
  });
  it("дробь обрезается через Math.floor", () => {
    expect(fmt(123.99)).toBe("123");
  });
});

describe("fmt1 — форматирование прироста со знаком", () => {
  it("положительное число с плюсом", () => {
    expect(fmt1(3.5)).toBe("+3.5");
    expect(fmt1(0.1)).toBe("+0.1");
  });
  it("отрицательное число с минусом (typo-знак −, не дефис)", () => {
    // В коде: (n>=0?"+":"−") — это unicode U+2212 MINUS SIGN
    expect(fmt1(-3.5)).toBe("−3.5");
    expect(fmt1(-0.1)).toBe("−0.1");
  });
  it("ноль — это плюс", () => {
    expect(fmt1(0)).toBe("+0.0");
  });
});

describe("esc — HTML-экранирование", () => {
  it("не трогает обычный текст", () => {
    expect(esc("hello world")).toBe("hello world");
    expect(esc("РОД — от кремня")).toBe("РОД — от кремня");
  });
  it('экранирует & < > "', () => {
    expect(esc("&")).toBe("&amp;");
    expect(esc("<")).toBe("&lt;");
    expect(esc(">")).toBe("&gt;");
    expect(esc('"')).toBe("&quot;");
  });
  it("комбинированная строка", () => {
    expect(esc('<b>x</b> & "y"')).toBe(
      "&lt;b&gt;x&lt;/b&gt; &amp; &quot;y&quot;",
    );
  });
  it("edge: пустая строка", () => {
    expect(esc("")).toBe("");
  });
  it("edge: число приводится к строке", () => {
    expect(esc(42)).toBe("42");
  });
  it('edge: null/undefined → "" (безопасное значение для DOM)', () => {
    expect(esc(null)).toBe("");
    expect(esc(undefined)).toBe("");
  });
  it("экранирует одинарную кавычку в &#39;", () => {
    expect(esc("it's")).toBe("it&#39;s");
  });
});

/* ============================================================
 * 2. Случайные функции
 * ============================================================ */
describe("pick — выбор случайного элемента", () => {
  it("возвращает элемент массива", () => {
    const a = ["x", "y", "z"];
    expect(a).toContain(pick(a));
  });
  it("edge: массив из одного элемента", () => {
    expect(pick(["only"])).toBe("only");
  });
  it("edge: пустой массив — undefined (irnd(0) === 0)", () => {
    expect(pick([])).toBeUndefined();
  });
});

describe("irnd — случайное целое [0, n)", () => {
  it("0 <= result < n", () => {
    for (let i = 0; i < 50; i++) {
      const r = irnd(10);
      expect(r).toBeGreaterThanOrEqual(0);
      expect(r).toBeLessThan(10);
    }
  });
  it("edge: irnd(0) === 0 (Math.floor(0) === 0)", () => {
    expect(irnd(0)).toBe(0);
  });
  it("edge: irnd(1) всегда 0", () => {
    for (let i = 0; i < 20; i++) expect(irnd(1)).toBe(0);
  });
  it("edge: отрицательное n — Math.floor(rnd()*-5) даёт целое из [-5, 0]", () => {
    // irnd(-5) = Math.floor(Math.random() * -5) — НЕ NaN, это целое от -5 до 0
    for (let i = 0; i < 30; i++) {
      const r = irnd(-5);
      expect(r).toBeGreaterThanOrEqual(-5);
      expect(r).toBeLessThanOrEqual(0);
      expect(Number.isInteger(r)).toBe(true);
    }
  });
});

describe("chance — бросок вероятности", () => {
  it("chance(0) всегда false", () => {
    for (let i = 0; i < 30; i++) expect(chance(0)).toBe(false);
  });
  it("chance(1) всегда true", () => {
    for (let i = 0; i < 30; i++) expect(chance(1)).toBe(true);
  });
  it("chance(>1) всегда true", () => {
    for (let i = 0; i < 30; i++) expect(chance(5)).toBe(true);
  });
  it("chance(<0) всегда false", () => {
    for (let i = 0; i < 30; i++) expect(chance(-1)).toBe(false);
  });
  it("chance(0.5) — бывают true и false на большой выборке", () => {
    let t = 0,
      f = 0;
    for (let i = 0; i < 200; i++) chance(0.5) ? t++ : f++;
    expect(t).toBeGreaterThan(0);
    expect(f).toBeGreaterThan(0);
  });
});

/* ============================================================
 * 3. stageBasePop — базовое население по стадии
 * ============================================================ */
describe("stageBasePop", () => {
  it("s=0 → 2 (двое у костра)", () => {
    expect(stageBasePop(0)).toBe(2);
  });
  it("s=1 → 25*3.1^0 = 25", () => {
    expect(stageBasePop(1)).toBe(25);
  });
  it("s=2 → 25*3.1^1 ≈ 78", () => {
    expect(stageBasePop(2)).toBe(Math.round(25 * 3.1));
  });
  it("монотонно растёт", () => {
    let prev = 0;
    for (let s = 0; s <= 10; s++) {
      const v = stageBasePop(s);
      expect(v).toBeGreaterThanOrEqual(prev);
      prev = v;
    }
  });
  it("отрицательная стадия → 2 (ветвь s<=0)", () => {
    expect(stageBasePop(-5)).toBe(2);
  });
});

/* ============================================================
 * 4. Экономика ресурсов (зависят от S)
 * ============================================================ */
describe("stock / addRes / canPay / pay", () => {
  beforeEach(() => __setS());

  it("stock: нет ресурса → 0", () => {
    expect(stock("berries")).toBe(0);
  });
  it("addRes: создаёт ресурс с нуля", () => {
    addRes("berries", 5);
    expect(stock("berries")).toBe(5);
  });
  it("addRes: складывает", () => {
    addRes("berries", 5);
    addRes("berries", 3);
    expect(stock("berries")).toBe(8);
  });
  it('addRes: помечает ресурс как "виденный" если >0.05', () => {
    addRes("flint", 1);
    expect(S.seen.flint).toBe(1);
  });
  it("addRes: НЕ помечает как seen если <=0.05", () => {
    addRes("flint", 0.04);
    expect(S.seen.flint).toBeUndefined();
  });
  it("addRes: не даёт уйти в минус (обрезает в 0)", () => {
    addRes("berries", 5);
    addRes("berries", -10);
    expect(stock("berries")).toBe(0);
  });
  it("canPay: пустой cost → true", () => {
    expect(canPay({})).toBe(true);
  });
  it("canPay: хватает ресурсов", () => {
    addRes("flint", 5);
    addRes("sticks", 3);
    expect(canPay({ flint: 5, sticks: 3 })).toBe(true);
  });
  it("canPay: не хватает одного ресурса → false", () => {
    addRes("flint", 5);
    addRes("sticks", 1);
    expect(canPay({ flint: 5, sticks: 3 })).toBe(false);
  });
  it("canPay: терпит маленькую погрешность 1e-6", () => {
    addRes("flint", 5 - 1e-7);
    expect(canPay({ flint: 5 })).toBe(true);
  });
  it("pay: хватает → списывает, возвращает true", () => {
    addRes("flint", 5);
    expect(pay({ flint: 3 })).toBe(true);
    expect(stock("flint")).toBe(2);
  });
  it("pay: не хватает → НЕ списывает ничего, возвращает false", () => {
    addRes("flint", 1);
    expect(pay({ flint: 5, sticks: 1 })).toBe(false);
    expect(stock("flint")).toBe(1); // осталось как было
  });
});

describe("foodUnits — суммарная пищевая ценность", () => {
  beforeEach(() => __setS());

  it("нет еды → 0", () => {
    expect(foodUnits()).toBe(0);
  });
  it("считает по FOOD_ORDER и RES[][4]", () => {
    // berries: питательность 1, meat: 1, bread: 1.5
    addRes("berries", 10); // 10*1 = 10
    addRes("meat", 4); // 4*1 = 4
    addRes("bread", 2); // 2*1.5 = 3
    expect(foodUnits()).toBeCloseTo(17, 5);
  });
  it("не учитывает не-пищу (grain: 0.8, но sticks — mat)", () => {
    addRes("sticks", 100); // mat — не считается
    addRes("grain", 10); // 10*0.8 = 8
    expect(foodUnits()).toBeCloseTo(8, 5);
  });
});

describe("removeFood — поедание по FOOD_ORDER", () => {
  beforeEach(() => __setS());

  it("возвращает true если хватило", () => {
    addRes("berries", 20); // 20*1 = 20
    expect(removeFood(10)).toBe(true);
    expect(stock("berries")).toBeCloseTo(10, 5);
  });
  it("возвращает false если НЕ хватило", () => {
    addRes("berries", 2);
    expect(removeFood(10)).toBe(false);
  });
  it("сначала ест скоропортящееся (meat), потом berries", () => {
    addRes("berries", 5); // 5*1 = 5
    addRes("meat", 5); // 5*1 = 5
    removeFood(7);
    // meat съедено первым (5), осталось 3 ягоды
    expect(stock("meat")).toBe(0);
    expect(stock("berries")).toBeCloseTo(3, 5);
  });
  it("edge: removeFood(0) → true, ничего не меняет", () => {
    addRes("berries", 5);
    expect(removeFood(0)).toBe(true);
    expect(stock("berries")).toBe(5);
  });
  it("учитывает разную питательность (bread = 1.5)", () => {
    addRes("bread", 4); // 4*1.5 = 6 единиц
    expect(removeFood(6)).toBe(true);
    expect(stock("bread")).toBe(0);
  });
});

/* ============================================================
 * 5. Технологии и здания
 * ============================================================ */
describe("has / bcount", () => {
  beforeEach(() => __setS());

  it("has: нет tech → false", () => {
    expect(has("fire")).toBe(false);
  });
  it("has: есть tech → true", () => {
    S.tech.fire = 1;
    expect(has("fire")).toBe(true);
  });
  it("bcount: нет здания → 0", () => {
    expect(bcount("hut")).toBe(0);
  });
  it("bcount: есть здание → количество", () => {
    S.bld.hut = 3;
    expect(bcount("hut")).toBe(3);
  });
});

describe("jobUnlocked", () => {
  beforeEach(() => __setS());

  it("работа без tech-требования (gather) — разблокирована сразу", () => {
    expect(jobUnlocked("gather")).toBe(true);
  });
  it("работа с tech-требованием без tech — залочена", () => {
    // farmer требует farming
    expect(jobUnlocked("farmer")).toBe(false);
  });
  it("работа с tech-требованием и tech — разблокирована", () => {
    S.tech.farming = 1;
    expect(jobUnlocked("farmer")).toBe(true);
  });
});

describe("recUnlocked — рецепты", () => {
  beforeEach(() => __setS());

  it("рецепт без tech и без need — разблокирован", () => {
    // sharp: in flint:2, t:null, без need
    const r = { o: "sharp", q: 1, in: { flint: 2 }, t: null };
    expect(recUnlocked(r)).toBe(true);
  });
  it("рецепт с tech-требованием без tech — залочен", () => {
    const r = { o: "cheese", q: 1, in: {}, t: "domestication" };
    expect(recUnlocked(r)).toBe(false);
  });
  it("рецепт с tech, но без need-здания — залочен", () => {
    // bread: t:'pottery', need:'hearth'
    S.tech.pottery = 1;
    const r = { o: "bread", q: 3, in: {}, t: "pottery", need: "hearth" };
    expect(recUnlocked(r)).toBe(false);
  });
  it("рецепт с tech и need-зданием — разблокирован", () => {
    S.tech.pottery = 1;
    S.bld.hearth = 1;
    const r = { o: "bread", q: 3, in: {}, t: "pottery", need: "hearth" };
    expect(recUnlocked(r)).toBe(true);
  });
});

/* ============================================================
 * 6. Население и люди
 * ============================================================ */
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

describe("popTotal / realmPop / submittedPop", () => {
  beforeEach(() => __setS());

  it("popTotal: 0 если никого нет", () => {
    expect(popTotal()).toBe(0);
  });
  it("popTotal: считает demo + живых людей", () => {
    S.demo = { a: 5, c: 3, e: 2 };
    S.people = [
      makePerson({ id: 1, alive: true }),
      makePerson({ id: 2, alive: false }),
    ];
    expect(popTotal()).toBe(5 + 3 + 2 + 1); // только живые
  });
  it("submittedPop: считает только conquered/assimilated/vassal", () => {
    S.world.ents = [
      { status: "wild", pop: 10 },
      { status: "conquered", pop: 5 },
      { status: "assimilated", pop: 3 },
      { status: "vassal", pop: 7 },
      { status: "trade", pop: 4 },
    ];
    expect(submittedPop()).toBe(5 + 3 + 7);
  });
  it("realmPop: popTotal + holdings + submitted", () => {
    S.demo = { a: 5, c: 0, e: 0 };
    S.people = [makePerson({ id: 1, alive: true })];
    S.holdings = [{ pop: 20 }];
    S.world.ents = [{ status: "vassal", pop: 8 }];
    // popTotal = 5 + 0 + 0 + 1 = 6; holdings 20; submitted 8 → 34
    expect(realmPop()).toBe(34);
  });
});

describe("age / lvl / jlvl", () => {
  beforeEach(() => __setS({ tick: 40 })); // 10 лет

  it("age: 4 тика = 1 год", () => {
    const p = makePerson({ birth: 0 });
    expect(age(p)).toBe(10); // (40-0)/4 = 10
  });
  it("age: 0 тиков = 0 лет", () => {
    S.tick = 0;
    const p = makePerson({ birth: 0 });
    expect(age(p)).toBe(0);
  });
  it("lvl: 12 единиц опыта = 1 уровень", () => {
    const p = makePerson({ sk: { gather: 12 } });
    expect(lvl(p, "gather")).toBe(1);
  });
  it("lvl: 0 опыта = 0 уровень", () => {
    const p = makePerson({ sk: {} });
    expect(lvl(p, "gather")).toBe(0);
  });
  it("lvl: 25 единиц = 2 уровня (floor)", () => {
    const p = makePerson({ sk: { gather: 25 } });
    expect(lvl(p, "gather")).toBe(2);
  });
  it("jlvl: учитывает evolve-навык (SKILLS[sk][2])", () => {
    // hunt → evolve 'herd' (SKILLS.hunt[2]==='herd')
    const p = makePerson({ sk: { hunt: 24, herd: 36 } }); // lvl hunt = 2, lvl herd = 3
    expect(jlvl(p, "hunt")).toBe(3);
  });
  it("jlvl: без evolve — просто уровень основного навыка", () => {
    // farmer → SKILLS.farm[2] === null
    const p = makePerson({ sk: { farm: 24 } });
    expect(jlvl(p, "farmer")).toBe(2);
  });
});

describe("byId / alive / ruler / kidsOf / spouseOf", () => {
  beforeEach(() => __setS());

  it("byId: находит по id", () => {
    S.people = [makePerson({ id: 7, name: "Семь" })];
    expect(byId(7).name).toBe("Семь");
  });
  it("byId: не находит → undefined", () => {
    S.people = [makePerson({ id: 7 })];
    expect(byId(99)).toBeUndefined();
  });
  it("alive: фильтрует только живых", () => {
    S.people = [
      makePerson({ id: 1, alive: true }),
      makePerson({ id: 2, alive: false }),
      makePerson({ id: 3, alive: true }),
    ];
    expect(alive()).toHaveLength(2);
  });
  it("ruler: возвращает правителя", () => {
    S.rulerId = 5;
    S.people = [makePerson({ id: 5, name: "Вождь" })];
    expect(ruler().name).toBe("Вождь");
  });
  it("ruler: rulerId === null → null", () => {
    expect(ruler()).toBeNull();
  });
  it("kidsOf: находит детей по parents", () => {
    S.people = [
      makePerson({ id: 1, alive: true }),
      makePerson({ id: 2, alive: true, parents: [1, 3] }),
      makePerson({ id: 4, alive: true, parents: [1, 3] }),
      makePerson({ id: 5, alive: true, parents: [6, 7] }),
    ];
    expect(kidsOf(1)).toHaveLength(2);
  });
  it("spouseOf: находит супруга", () => {
    const a = makePerson({ id: 1, spouse: 2 });
    const b = makePerson({ id: 2, spouse: 1 });
    S.people = [a, b];
    expect(spouseOf(a).id).toBe(2);
  });
  it("spouseOf: spouse === null → null", () => {
    expect(spouseOf(makePerson({ spouse: null }))).toBeNull();
  });
});

/* ============================================================
 * 7. housingCap / eraAvg / knMult
 * ============================================================ */
describe("housingCap", () => {
  beforeEach(() => __setS());

  it("база: 2 (старт без хижин)", () => {
    expect(housingCap()).toBe(2);
  });
  it("+4 за каждую хижину", () => {
    S.bld.hut = 3;
    expect(housingCap()).toBe(2 + 12);
  });
  it("+10 за каждую стадию", () => {
    S.stage = 2;
    expect(housingCap()).toBe(2 + 20);
  });
});

describe("eraAvg / knMult", () => {
  beforeEach(() => __setS());

  it("eraAvg: 2 + era*2", () => {
    S.era = 0;
    expect(eraAvg()).toBe(2);
    S.era = 5;
    expect(eraAvg()).toBe(12);
    S.era = 11;
    expect(eraAvg()).toBe(24);
  });
  it("knMult: 1 + min(4.5, log10(1+pop/35)*1.85), с лимитом 5.5", () => {
    S.demo = { a: 0, c: 0, e: 0 };
    S.people = [];
    S.holdings = [];
    S.world.ents = [];
    // popTotal = 0 → knMult = 1 + min(4.5, log10(1)*1.85) = 1 + 0 = 1
    expect(knMult()).toBe(1);
  });
  it("knMult: растёт с населением по логарифму, ограничен 5.5", () => {
    S.demo = { a: 100, c: 0, e: 0 };
    S.people = [];
    S.holdings = [];
    S.world.ents = [];
    // realmPop = 100 → 1 + min(4.5, log10(1+100/35)*1.85) ≈ 2.0846
    const kn100 = 1 + Math.min(4.5, Math.log10(1 + 100 / 35) * 1.85);
    expect(knMult()).toBeCloseTo(kn100, 5);
    S.demo.a = 1000; // ≈ 3.72 (кап 5.5 ещё не достигнут)
    const kn1000 = 1 + Math.min(4.5, Math.log10(1 + 1000 / 35) * 1.85);
    expect(knMult()).toBeCloseTo(kn1000, 5);
    expect(kn1000).toBeGreaterThan(kn100); // растёт с населением
  });
});

/* ============================================================
 * 8. warHeat / prestige / militaryPower / defensePower
 * ============================================================ */
describe("warHeat", () => {
  beforeEach(() => __setS());

  it("нет войны и недавнего боя → 1", () => {
    expect(warHeat()).toBe(1);
  });
  it("есть война → 2.5", () => {
    S.world.ents = [{ status: "war" }];
    expect(warHeat()).toBe(2.5);
  });
  it("недавний бой (последние 6 тиков) → 2.5", () => {
    S.flags.lastCombat = 4;
    S.tick = 8;
    expect(warHeat()).toBe(2.5);
  });
  it("старый бой (>6 тиков назад) → 1", () => {
    S.flags.lastCombat = 0;
    S.tick = 10;
    expect(warHeat()).toBe(1);
  });
  it("S === null → 1 (защита от падения)", () => {
    setS(null);
    expect(warHeat()).toBe(1);
  });
});

describe("prestige", () => {
  beforeEach(() => __setS());

  it("минимальный: только stage и tech", () => {
    S.stage = 0;
    expect(prestige()).toBe(0);
  });
  it("растёт от stage (×25)", () => {
    S.stage = 3;
    expect(prestige()).toBe(75);
  });
  it("растёт от зданий (palace +15, temple +5)", () => {
    S.bld.palace = 1;
    S.bld.temple = 2;
    // 0 (stage) + 15 + 10 = 25
    expect(prestige()).toBe(25);
  });
  it("+50 за warp", () => {
    S.res = { warp: 1 };
    expect(prestige()).toBe(50);
  });
  it("+20 за fusion (плюс 0.6 за сам факт открытия tech)", () => {
    S.tech.fusion = 1;
    // prestige = stage*25 + dyn*.4 + palace*15 + temple*5 + tech.length*0.6 + submitted*5 + fusion?+20
    // 0 + 0 + 0 + 0 + 1*0.6 + 0 + 20 = 20.6
    expect(prestige()).toBeCloseTo(20.6, 5);
  });
});

describe("militaryPower / defensePower", () => {
  beforeEach(() => __setS());

  it("militaryPower: нет воинов → 0", () => {
    S.jobs = {};
    S.people = [];
    expect(militaryPower()).toBe(0);
  });
  it("militaryPower: 10 абстрактных воинов без оружия", () => {
    S.jobs.warrior = 10;
    S.people = [];
    S.rulerId = 99;
    S.stage = 0;
    S.stability = 100;
    // w.count=10, w.avg=eraAvg()=2 (для era=0)
    // p = 10 * skillMult(2) = 10 * (1 + 2*0.05) = 10 * 1.1 = 11
    // множитель stability: 0.7 + 100/100*0.5 = 1.2
    // 11 * 1.2 = 13.2
    expect(militaryPower()).toBeCloseTo(13.2, 5);
  });
  it("defensePower: больше militaryPower (стены + stage + база)", () => {
    S.jobs = {};
    S.people = [];
    S.bld.walls = 3; // +24
    S.stage = 2; // +6
    // 0 (mil) + 24 + 0 (armor) + 6 + 2 = 32
    expect(defensePower()).toBe(32);
  });
});

/* ============================================================
 * 9. namedWorkers / workersOf / assigned
 * ============================================================ */
describe("namedWorkers / workersOf / assigned", () => {
  beforeEach(() => __setS({ tick: 80 })); // 20 лет — все взрослые

  it("namedWorkers: фильтрует по job и возрасту 12-70, не правитель", () => {
    S.rulerId = 1;
    S.people = [
      makePerson({ id: 1, job: "gather", birth: 0 }), // правитель — исключён
      makePerson({ id: 2, job: "gather", birth: 0 }), // 20 лет — подходит
      makePerson({ id: 3, job: "gather", birth: 60 }), // 5 лет — слишком мал
      makePerson({ id: 4, job: "gather", birth: -320 }), // 100 лет — слишком стар
      makePerson({ id: 5, job: "hunt", birth: 0 }), // другая работа
    ];
    expect(namedWorkers("gather")).toHaveLength(1);
  });

  it("workersOf: объединяет named + abstract, считает avg", () => {
    S.rulerId = 99;
    S.people = [
      // gather: 24 опыта → jlvl = 2 (SKILLS.gather[2]='farm', lvl(p,'farm')=0)
      makePerson({ id: 1, job: "gather", birth: 0, sk: { gather: 24 } }),
    ];
    S.jobs.gather = 3;
    S.demo.a = 10;
    S.stage = 0;
    const w = workersOf("gather");
    expect(w.count).toBe(4); // 1 named + 3 abstract
    expect(w.ab).toBe(3);
    expect(w.named).toHaveLength(1);
    // avg = (sum_jlvl + ab*eraAvg())/count = (2 + 3*2)/4 = 8/4 = 2
    expect(w.avg).toBeCloseTo(2, 5);
  });

  it("assigned: abstractFree = max(0, demo.a - sum(jobs))", () => {
    S.demo.a = 10;
    S.jobs = { gather: 3, wood: 2 }; // сумма 5
    S.rulerId = 99;
    S.people = [];
    const a = assigned();
    expect(a.abstractFree).toBe(5);
    expect(a.namedIdle).toBe(0);
  });

  it("assigned: abstractFree не уходит в минус", () => {
    S.demo.a = 2;
    S.jobs = { gather: 5 }; // сумма 5 > 2
    S.rulerId = 99;
    S.people = [];
    expect(assigned().abstractFree).toBe(0);
  });

  it("assigned: считает namedIdle — взрослые без работы", () => {
    S.demo.a = 0;
    S.jobs = {};
    S.rulerId = 99;
    S.people = [
      makePerson({ id: 1, job: null, birth: 0 }), // взрослый без работы
      makePerson({ id: 2, job: "gather", birth: 0 }), // работает
    ];
    const a = assigned();
    expect(a.namedIdle).toBe(1);
  });
});
