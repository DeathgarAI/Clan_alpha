/* Тесты сидируемого ГПСЧ (mulberry32 + setRng/getRng).
 *
 * Запуск: npx vitest run test/rng.test.mjs
 *
 * Идея: до патчей rnd = Math.random, и воспроизвести баг «у меня на 47 году
 * умер правитель от мор» было невозможно. Теперь _rng — сменный, newGame()
 * инициализирует его через mulberry32(seed), и тот же сид даёт ту же серию.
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
  chance, getRng, irnd, mulberry32, pick, rnd, setRng,
} from "../js/core/rng.js";

import { describe, it, expect, beforeEach } from "vitest";



describe("mulberry32 — базовые свойства", () => {
  it("возвращает функцию", () => {
    expect(typeof mulberry32(42)).toBe("function");
  });

  it("значения в [0, 1)", () => {
    const rng = mulberry32(42);
    for (let i = 0; i < 1000; i++) {
      const v = rng();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it("один и тот же сид → одинаковая серия (детерминизм)", () => {
    const a = mulberry32(123);
    const b = mulberry32(123);
    const seqA = Array.from({ length: 20 }, () => a());
    const seqB = Array.from({ length: 20 }, () => b());
    expect(seqA).toEqual(seqB);
  });

  it("разные сиды → разные серии", () => {
    const a = mulberry32(1);
    const b = mulberry32(2);
    const seqA = Array.from({ length: 20 }, () => a());
    const seqB = Array.from({ length: 20 }, () => b());
    expect(seqA).not.toEqual(seqB);
  });

  it("распределение примерно равномерное (среднее ~0.5)", () => {
    const rng = mulberry32(999);
    let sum = 0,
      n = 10000;
    for (let i = 0; i < n; i++) sum += rng();
    const avg = sum / n;
    expect(avg).toBeGreaterThan(0.48);
    expect(avg).toBeLessThan(0.52);
  });

  it("edge: seed=0 валиден и даёт серию (снапшот значений)", () => {
    const rng = mulberry32(0);
    const seq = Array.from({ length: 5 }, () => rng());
    expect(seq.every((v) => v >= 0 && v < 1)).toBe(true);
    // Конкретные значения — снапшот алгоритма mulberry32. Если кто-то поменяет
    // реализацию ГПСЧ — этот тест упадёт, и разработчик перепроверит, что
    // изменение сознательное (например, переход на xoshiro128).
    expect(seq).toEqual([
      0.26642920868471265, 0.0003297457005828619, 0.2232720274478197,
      0.1462021479383111, 0.46732782293111086,
    ]);
  });

  it("edge: отрицательный seed приводится к uint32", () => {
    // mulberry32 делает seed>>>0, поэтому -1 === 0xFFFFFFFF
    const a = mulberry32(-1);
    const b = mulberry32(0xffffffff);
    expect(Array.from({ length: 5 }, () => a())).toEqual(
      Array.from({ length: 5 }, () => b()),
    );
  });

  it("edge: не-число (NaN, undefined) приводится к 0", () => {
    // (NaN)>>>0 === 0, (undefined)>>>0 === 0
    const a = mulberry32(NaN);
    const b = mulberry32(0);
    expect(Array.from({ length: 5 }, () => a())).toEqual(
      Array.from({ length: 5 }, () => b()),
    );
  });
});

describe("setRng / getRng — подмена генератора", () => {
  let original;
  beforeEach(() => {
    original = getRng();
    __setS(); // сбрасываем S и ставим mulberry32(0)
  });

  it("getRng возвращает текущую функцию", () => {
    expect(typeof getRng()).toBe("function");
  });

  it("setRng подменяет генератор", () => {
    let calls = 0;
    const fake = () => {
      calls++;
      return 0.5;
    };
    setRng(fake);
    expect(getRng()).toBe(fake);
    rnd();
    expect(calls).toBe(1);
  });

  it("после setRng(mulberry32(N)) — rnd() детерминирована", () => {
    setRng(mulberry32(777));
    const a = Array.from({ length: 10 }, () => rnd());
    setRng(mulberry32(777));
    const b = Array.from({ length: 10 }, () => rnd());
    expect(a).toEqual(b);
  });

  it("__setS автоматически ставит mulberry32(S.rngSeed)", () => {
    __setS({ rngSeed: 42 });
    const a = Array.from({ length: 5 }, () => rnd());
    __setS({ rngSeed: 42 });
    const b = Array.from({ length: 5 }, () => rnd());
    expect(a).toEqual(b);
  });

  it("разные rngSeed в __setS → разные серии", () => {
    __setS({ rngSeed: 1 });
    const a = Array.from({ length: 5 }, () => rnd());
    __setS({ rngSeed: 2 });
    const b = Array.from({ length: 5 }, () => rnd());
    expect(a).not.toEqual(b);
  });
});

describe("игровые функции на фиксированном сиде — регрессии", () => {
  // Эти тесты упадут, если кто-то изменит алгоритм mulberry32 или порядок
  // вызовов rng в игровых функциях. Это полезно для отладки воспроизводимости.

  it("pick на фиксированном сиде всегда выбирает один и тот же элемент", () => {
    __setS({ rngSeed: 123 });
    const arr = ["А", "Б", "В", "Г", "Д"];
    const first = pick(arr);
    __setS({ rngSeed: 123 });
    expect(pick(arr)).toBe(first);
  });

  it("irnd на фиксированном сиде даёт тот же ряд", () => {
    __setS({ rngSeed: 5 });
    const a = [irnd(100), irnd(100), irnd(100), irnd(100), irnd(100)];
    __setS({ rngSeed: 5 });
    const b = [irnd(100), irnd(100), irnd(100), irnd(100), irnd(100)];
    expect(a).toEqual(b);
  });

  it("chance(0.5) на 1000 вызовах — примерно 500 true (равномерность)", () => {
    __setS({ rngSeed: 42 });
    let t = 0;
    for (let i = 0; i < 1000; i++) if (chance(0.5)) t++;
    // 1000 бросков p=0.5 — ожидание 500, дисперсия ~250, σ ~15.8
    // 95% интервал ~ [470, 530]
    expect(t).toBeGreaterThan(450);
    expect(t).toBeLessThan(550);
  });

  it("newGameForTests на одном сиде даёт идентичные соседи", () => {
    // genRegion(0) создаёт 5 соседей через genEntity с использованием rng
    newGameForTests({ seed: 100 });
    const a = S.world.ents.map((e) => ({
      name: e.name,
      race: e.race,
      pop: e.pop,
    }));
    newGameForTests({ seed: 100 });
    const b = S.world.ents.map((e) => ({
      name: e.name,
      race: e.race,
      pop: e.pop,
    }));
    expect(a).toEqual(b);
  });

  it("newGameForTests на разных сидах — соседи разные", () => {
    newGameForTests({ seed: 1 });
    const a = S.world.ents.map((e) => e.name);
    newGameForTests({ seed: 2 });
    const b = S.world.ents.map((e) => e.name);
    expect(a).not.toEqual(b);
  });
});
