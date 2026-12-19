/* test/coverage_people.test.mjs
 *
 * Покрытие ранее НЕ тестируемых экспортов js/people.js:
 *   marriageCandidatesFor, marryWithLocal, marryWithOutside,
 *   heirCandidates, dynMaxLendable, dynBorrowEval, growChildAptitude.
 *
 * Запуск: npx vitest run test/coverage_people.test.mjs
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
  S,
} from "../js/state.js";
import {
  mulberry32, setRng,
} from "../js/core/rng.js";
import {
  dynBorrowEval, dynMaxLendable, growChildAptitude, heirCandidates, marriageCandidatesFor, marryWithLocal,
  marryWithOutside, newPerson,
} from "../js/people.js";

import { describe, it, expect, beforeEach } from "vitest";




describe("people.js — marriageCandidatesFor / marryWithLocal", () => {
  beforeEach(() => {
    __setS({ tick: 0 });
    setRng(mulberry32(7));
  });

  it("marriageCandidatesFor: подбор противоположного пола, 16-55, без близкого родства", () => {
    const a = newPerson({ name: "А", sex: "m", age: 25 });
    const b = newPerson({ name: "Б", sex: "f", age: 23 });
    const tooYoung = newPerson({ name: "В", sex: "f", age: 12 });
    const sameSex = newPerson({ name: "Г", sex: "m", age: 30 });
    S.rulerId = a.id;
    const cands = marriageCandidatesFor(a);
    expect(cands.map((c) => c.id)).toEqual([b.id]); // только Б подходит
    // уже в браке -> пусто
    a.spouse = b.id;
    expect(marriageCandidatesFor(a)).toEqual([]);
    // мёртв -> пусто
    a.spouse = null;
    a.alive = false;
    expect(marriageCandidatesFor(a)).toEqual([]);
  });

  it("marryWithLocal: успех связывает супругов; отказы — брак/пол/возраст/родство", () => {
    const a = newPerson({ name: "А", sex: "m", age: 25 });
    const b = newPerson({ name: "Б", sex: "f", age: 23 });
    expect(marryWithLocal(a, b).ok).toBe(true);
    expect(a.spouse).toBe(b.id);
    expect(b.spouse).toBe(a.id);

    // уже в браке
    const c = newPerson({ name: "В", sex: "f", age: 20 });
    expect(marryWithLocal(a, c).ok).toBe(false);

    // один пол
    const d = newPerson({ name: "Г", sex: "m", age: 20 });
    const e = newPerson({ name: "Д", sex: "m", age: 20 });
    expect(marryWithLocal(d, e).ok).toBe(false);

    // младше 16
    const kid = newPerson({ name: "К", sex: "m", age: 10 });
    const kidF = newPerson({ name: "КФ", sex: "f", age: 10 });
    expect(marryWithLocal(kid, kidF).ok).toBe(false);

    // близкое родство (родитель-ребёнок)
    const parent = newPerson({ name: "П", sex: "m", age: 40 });
    const child = newPerson({
      name: "Р",
      sex: "f",
      age: 20,
      parents: [parent.id, 999],
    });
    expect(marryWithLocal(parent, child).ok).toBe(false);
  });

  it("marryWithLocal: династический союз — партнёр без рода входит в род супруга", () => {
    S.dyn = [
      {
        id: 5,
        name: "Род Ключа",
        rep: 10,
        alive: true,
        demo: { a: 0, c: 0, e: 0 },
      },
    ];
    // Сватовство доступно только «своим».
    const rul = newPerson({ name: "ПР", sex: "m", age: 40, dyn: 5 });
    S.rulerId = rul.id;
    const dynP = newPerson({ name: "ДП", sex: "m", age: 25, dyn: 5 });
    const outsider = newPerson({ name: "О", sex: "f", age: 23, dyn: null });
    const r = marryWithLocal(dynP, outsider);
    expect(r.ok).toBe(true);
    expect(outsider.dyn).toBe(5); // вошёл в род
  });
});

describe("people.js — marryWithOutside", () => {
  beforeEach(() => {
    __setS({ tick: 0, stage: 0 });
    setRng(mulberry32(7));
  });

  it("отказы: уже в браке / младше 16 / мало пищи", () => {
    const a = newPerson({ name: "А", sex: "m", age: 25 });
    const b = newPerson({ name: "Б", sex: "f", age: 23 });
    a.spouse = b.id;
    expect(marryWithOutside(a).ok).toBe(false); // в браке

    a.spouse = null;
    const kid = newPerson({ name: "К", sex: "m", age: 10 });
    expect(marryWithOutside(kid).ok).toBe(false); // младше 16

    // без еды (cost = 12 + stage*5 = 12)
    S.res = {};
    expect(marryWithOutside(a).ok).toBe(false);
    expect(/свадебного пира|пища/.test(marryWithOutside(a).why || "")).toBe(
      true,
    );
  });

  it("успех: создаёт супруга извне и связывает; немедленный повтор — кулдаун", () => {
    const a = newPerson({ name: "А", sex: "m", age: 25 });
    S.rulerId = a.id;
    S.res.berries = 5000; // еды достаточно
    const before = S.people.length;
    const r = marryWithOutside(a);
    expect(r.ok).toBe(true);
    expect(a.spouse).toBeTruthy();
    expect(S.people.length).toBe(before + 1); // супруг добавлен
    expect(S.flags.lastOutsideMarryTick).toBe(S.tick);
    // сразу повторно — кулдаун дальних сватов (1 раз в год)
    const x = newPerson({ name: "Х", sex: "m", age: 25 });
    const r2 = marryWithOutside(x);
    expect(r2.ok).toBe(false);
    expect(/дальних сватов|раз в год/.test(r2.why || "")).toBe(true);
  });
});

describe("people.js — heirCandidates", () => {
  beforeEach(() => {
    __setS({ tick: 0 });
    setRng(mulberry32(7));
  });

  it("без династии: наследники = дети правителя, взрослые раньше; назначенный наследник первым", () => {
    const r = newPerson({
      name: "Прав",
      sex: "m",
      age: 30,
      sk: { rule: 0, dip: 0 },
    });
    S.rulerId = r.id;
    const sp = newPerson({ name: "Жен", sex: "f", age: 28 });
    r.spouse = sp.id;
    sp.spouse = r.id;
    const adult = newPerson({
      name: "Сын",
      sex: "m",
      age: 20,
      parents: [r.id, sp.id],
    });
    const child = newPerson({
      name: "Дочь",
      sex: "f",
      age: 10,
      parents: [r.id, sp.id],
    });

    const cands = heirCandidates();
    expect(cands.map((c) => c.id)).toEqual([adult.id, child.id]); // взрослый вперёд

    // назначенный наследник (даже ребёнок) встаёт первым
    S.flags.designatedHeir = child.id;
    const c2 = heirCandidates();
    expect(c2[0].id).toBe(child.id);
  });
});

describe("people.js — dynMaxLendable / dynBorrowEval", () => {
  beforeEach(() => __setS({ tick: 0 }));

  it("dynMaxLendable: floor(demo.a*0.5) - curLent, не меньше 0", () => {
    expect(dynMaxLendable({ alive: true, demo: { a: 10, c: 0, e: 0 } })).toBe(
      5,
    );
    expect(
      dynMaxLendable({
        alive: true,
        demo: { a: 10, c: 0, e: 0 },
        lent: { ruler: 3 },
      }),
    ).toBe(2);
    expect(
      dynMaxLendable({
        alive: true,
        demo: { a: 4, c: 0, e: 0 },
        lent: { ruler: 5 },
      }),
    ).toBe(0);
    expect(dynMaxLendable(null)).toBe(0);
    expect(dynMaxLendable({ alive: false, demo: { a: 10 } })).toBe(0);
  });

  it("dynBorrowEval: свой род / мёртв род -> Недоступно; враждебные отношения блокируют", () => {
    setRng(mulberry32(7));
    const r = newPerson({ name: "Р", sex: "m", age: 40, dyn: 1, sk: {} });
    S.rulerId = r.id;
    S.dyn = [
      {
        id: 1,
        name: "Правящий",
        rep: 50,
        alive: true,
        demo: { a: 100, c: 0, e: 0 },
        lent: { ruler: 0 },
        relToRuler: 0,
      },
      {
        id: 2,
        name: "Сосед",
        rep: 50,
        alive: true,
        demo: { a: 50, c: 0, e: 0 },
        lent: { ruler: 0 },
        relToRuler: -30,
      },
    ];
    // свой род -> Недоступно
    const own = dynBorrowEval(S.dyn[0]);
    expect(own.canGrant).toBe(0);
    expect(own.blockedWhy).toBe("Недоступно");
    // мёртв род -> Недоступно
    const dead = dynBorrowEval({
      id: 3,
      alive: false,
      demo: { a: 10 },
      rep: 10,
    });
    expect(dead.canGrant).toBe(0);
    // враждебные отношения (rel < -25)
    const hostile = dynBorrowEval(S.dyn[1]);
    expect(hostile.maxLend).toBe(25); // floor(50*0.5)
    expect(hostile.canGrant).toBe(0);
    expect(/Враждебные/.test(hostile.blockedWhy)).toBe(true);
  });
});

describe("people.js — growChildAptitude", () => {
  beforeEach(() => {
    __setS({ tick: 0 });
    setRng(mulberry32(7));
  });

  it("ребёнок 10 лет: задаток растёт в sk равными долями до 16", () => {
    const c = newPerson({ name: "К", sex: "m", age: 10, sk: {} });
    c.apt = { gather: 20 };
    growChildAptitude();
    const step = 20 / 6; // remYears = 16 - 10
    expect(c.sk.gather).toBeCloseTo(step, 5);
    expect(c.apt.gather).toBeCloseTo(20 - step, 5);
  });

  it("в 16 лет весь остаток задатка переходит в sk за один шаг", () => {
    const c = newPerson({ name: "К2", sex: "m", age: 16, sk: {} });
    c.apt = { gather: 12 };
    growChildAptitude();
    expect(c.sk.gather).toBe(12);
    expect(c.apt).toBeUndefined(); // остаток обнулён -> apt удалён
  });

  it("младше 6: задаток не трогается; пустой apt удаляется", () => {
    const young = newPerson({ name: "К3", sex: "m", age: 4, sk: {} });
    young.apt = { gather: 5 };
    growChildAptitude();
    expect(young.apt).toEqual({ gather: 5 });
    expect(young.sk.gather).toBeUndefined();

    const empty = newPerson({ name: "К4", sex: "m", age: 10, sk: {} });
    empty.apt = {};
    growChildAptitude();
    expect(empty.apt).toBeUndefined();
  });
});
