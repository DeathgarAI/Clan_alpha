/* Property tests через fast-check.
 *
 * В отличие от обычных тестов (где мы проверяем конкретный кейс),
 * property tests описывают СВОЙСТВО, которое должно выполняться для
 * ЛЮБЫХ входов — а fast-check сам генерирует сотни входов и пытается
 * свойство сломать. Если находит падающий вход — автоматически сжимает
 * его до минимального воспроизводителя (shrinking).
 *
 * Покрываем:
 *   - clamp        — чистая функция, классика для property testing
 *   - mulberry32   — детерминизм PRNG
 *   - takeMin      — инварианты добычи ресурсов
 *   - genMap       — генератор карты не падает ни на каком stage/seed
 *
 * Запуск:
 *   npx vitest run test/property.test.mjs
 *   npx vitest run  # весь набор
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
  __setS, newGameForTests, tickLogicOnly,
} from "./helpers.js";
import {
  S,
} from "../js/state.js";
import {
  clamp,
} from "../js/core/calc.js";
import {
  mulberry32,
} from "../js/core/rng.js";
import {
  popTotal,
} from "../js/util.js";
import {
  T, genMap, rebuildTerritory, takeMin, tileAt,
} from "../js/map.js";

import { describe, it, expect, beforeEach } from "vitest";
import fc from "fast-check";




/* ============================================================
 * 1. clamp — чистая функция, классика property testing
 *
 *   const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
 * ============================================================ */
describe("clamp — property tests", () => {
  it("результат всегда в диапазоне [min(a,b), max(a,b)]", () => {
    fc.assert(
      fc.property(fc.integer(), fc.integer(), fc.integer(), (v, a, b) => {
        const lo = Math.min(a, b),
          hi = Math.max(a, b);
        const result = clamp(v, lo, hi);
        return result >= lo && result <= hi;
      }),
      { numRuns: 500 },
    );
  });

  it("clamp(v, v, v) === v — фиксированная точка", () => {
    fc.assert(
      fc.property(fc.integer(), (v) => {
        expect(clamp(v, v, v)).toBe(v);
      }),
    );
  });

  it("clamp идемпотентен: clamp(clamp(v,a,b),a,b) === clamp(v,a,b)", () => {
    fc.assert(
      fc.property(fc.integer(), fc.integer(), fc.integer(), (v, a, b) => {
        const lo = Math.min(a, b),
          hi = Math.max(a, b);
        const once = clamp(v, lo, hi);
        expect(clamp(once, lo, hi)).toBe(once);
      }),
      { numRuns: 300 },
    );
  });

  it("clamp(v, lo, hi) для v в [lo,hi] возвращает v без изменений", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: -1000, max: 1000 }),
        fc.integer({ min: -1000, max: 1000 }),
        (lo, hi) => {
          fc.pre(lo <= hi);
          const v = fc.sample(fc.integer({ min: lo, max: hi }), 1)[0];
          expect(clamp(v, lo, hi)).toBe(v);
        },
      ),
      { numRuns: 200 },
    );
  });
});

/* ============================================================
 * 2. mulberry32 — детерминизм PRNG
 *
 *   function mulberry32(seed) { return function() { ... }; }
 * ============================================================ */
describe("mulberry32 — property tests", () => {
  it("один seed → одинаковая серия (детерминизм)", () => {
    fc.assert(
      fc.property(fc.integer(), fc.nat(100), (seed, length) => {
        const a = mulberry32(seed);
        const b = mulberry32(seed);
        for (let i = 0; i < length + 1; i++) {
          if (a() !== b()) return false;
        }
        return true;
      }),
      { numRuns: 200 },
    );
  });

  it("все значения в [0, 1) — никогда не NaN, не отрицательное, не >= 1", () => {
    fc.assert(
      fc.property(fc.integer(), fc.nat(200), (seed, count) => {
        const r = mulberry32(seed);
        for (let i = 0; i < count + 1; i++) {
          const v = r();
          if (Number.isNaN(v) || v < 0 || v >= 1) return false;
        }
        return true;
      }),
      { numRuns: 200 },
    );
  });

  it("распределение ~0.5 (по 1000 значений, отклонение < 0.1)", () => {
    fc.assert(
      fc.property(fc.integer(), (seed) => {
        const r = mulberry32(seed);
        let sum = 0;
        for (let i = 0; i < 1000; i++) sum += r();
        const mean = sum / 1000;
        return mean > 0.4 && mean < 0.6;
      }),
      { numRuns: 50 },
    );
  });
});

/* ============================================================
 * 3. takeMin — инварианты добычи ресурсов
 *
 *   function takeMin(res, n) { ... возвращает сколько реально взял ... }
 * ============================================================ */
describe("takeMin — property tests", () => {
  beforeEach(() => __setS());

  // Тестам нужна карта с owned-клеткой, где есть flint.
  // Готовим её один раз на каждый тест через хелпер.
  function setupWithFlint(amount) {
    __setS();
    genMap(0);
    const c = tileAt(S.map.cx, S.map.cy);
    c.min.flint = amount;
    c.owned = true;
    c.water = false;
    rebuildTerritory();
    return T.min.flint;
  }

  it("никогда не возвращает отрицательное число", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 1000 }), // amount
        fc.integer({ min: 0, max: 10000 }), // n
        (amount, n) => {
          setupWithFlint(amount);
          const got = takeMin("flint", n);
          return got >= 0;
        },
      ),
      { numRuns: 200 },
    );
  });

  it("никогда не берёт больше n", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 1000 }),
        fc.integer({ min: 0, max: 10000 }),
        (amount, n) => {
          setupWithFlint(amount);
          const got = takeMin("flint", n);
          return got <= n;
        },
      ),
      { numRuns: 200 },
    );
  });

  it("фактически взятый объём равен уменьшению суммы по клеткам", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 1000 }),
        fc.integer({ min: 0, max: 10000 }),
        (amount, n) => {
          setupWithFlint(amount);
          // Считаем реальную сумму по owned клеткам (включая дробные < 1,
          // которые rebuildTerritory не включает в T.min).
          const sumBefore = S.map.tiles
            .filter((t) => t.owned && t.min && t.min.flint != null)
            .reduce((s, t) => s + t.min.flint, 0);
          const got = takeMin("flint", n);
          const sumAfter = S.map.tiles
            .filter((t) => t.owned && t.min && t.min.flint != null)
            .reduce((s, t) => s + t.min.flint, 0);
          // got должно равняться разнице (с точностью до float)
          return Math.abs(sumBefore - sumAfter - got) < 0.001;
        },
      ),
      { numRuns: 200 },
    );
  });

  it("после takeMin T.min[res] >= 0 (не уходит в минус)", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 1000 }),
        fc.integer({ min: 0, max: 100000 }), // n может быть очень большим
        (amount, n) => {
          setupWithFlint(amount);
          takeMin("flint", n);
          const after = T.min.flint;
          return after == null || after >= 0;
        },
      ),
      { numRuns: 200 },
    );
  });

  it("если ресурса нет в T — всегда возвращает 0", () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 20 }), // несуществующий ресурс
        fc.integer({ min: 0, max: 1000 }),
        (res, n) => {
          fc.pre(
            ![
              "flint",
              "stone",
              "clay",
              "sand",
              "copperOre",
              "ironOre",
              "tinOre",
              "saltpeter",
              "sulfur",
              "uranium",
              "bauxite",
              "oil",
              "coal",
            ].includes(res),
          );
          __setS();
          genMap(0);
          // Уберём все минералы из owned клеток
          S.map.tiles.forEach((t) => {
            if (t.min) delete t.min[res];
          });
          rebuildTerritory();
          return takeMin(res, n) === 0;
        },
      ),
      { numRuns: 100 },
    );
  });
});

/* ============================================================
 * 4. genMap — генератор карты не падает ни на каком stage/seed
 *
 *    Это тот самый тест, который поймал бы баг с рекой у нижнего края
 *    (js/map.js:79, Object.assign(undefined, ...)) — БЕЗ ручного поиска
 *    через debug_balance.js. fast-check сам нашёл бы падающий seed и
 *    сжал бы его до минимального воспроизводителя.
 * ============================================================ */
describe("genMap — property tests (не падает ни на каком stage/seed)", () => {
  it("genMap не бросает исключений для любого stage 0..10 и любого seed", () => {
    fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 0, max: 10 }), // stage
        fc.integer({ min: 0, max: 100000 }), // seed (имитирует rngSeed)
        (stage, seed) => {
          // genMap использует глобальный RNG (irnd, chance) — состояние которого
          // определяется setRng(mulberry32(seed)). Сбрасываем перед каждым вызовом.
          __setS({ rngSeed: seed });
          try {
            genMap(stage);
          } catch (e) {
            // Ловим и возвращаем false с описанием — fast-check сгенерирует
            // контрпример и сжимает его до минимального stage/seed.
            return false;
          }
          // Базовые инварианты структуры карты
          return (
            S.map !== null &&
            typeof S.map.size === "number" &&
            S.map.tiles.length === S.map.size * S.map.size &&
            S.map.cx === Math.floor(S.map.size / 2) &&
            S.map.cy === Math.floor(S.map.size / 2)
          );
        },
      ),
      { numRuns: 500, seed: 42 },
    );
  });

  it("после genMap T populated (rebuildTerritory вызван)", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 10 }),
        fc.integer({ min: 0, max: 100000 }),
        (stage, seed) => {
          __setS({ rngSeed: seed });
          genMap(stage);
          return (
            T !== null &&
            typeof T.trees === "number" &&
            typeof T.water === "boolean" &&
            typeof T.animalTotal === "number" &&
            typeof T.fishTotal === "number"
          );
        },
      ),
      { numRuns: 300 },
    );
  });

  it("size = min(33, 9 + stage*3) для любого stage 0..20", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 20 }),
        fc.integer({ min: 0, max: 100000 }),
        (stage, seed) => {
          __setS({ rngSeed: seed });
          genMap(stage);
          const expected = Math.min(33, 9 + stage * 3);
          return S.map.size === expected;
        },
      ),
      { numRuns: 200 },
    );
  });

  it("все tiles имеют x, y в пределах [0, size) и terr — строка", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 10 }),
        fc.integer({ min: 0, max: 100000 }),
        (stage, seed) => {
          __setS({ rngSeed: seed });
          genMap(stage);
          const size = S.map.size;
          return S.map.tiles.every(
            (t) =>
              typeof t.x === "number" &&
              t.x >= 0 &&
              t.x < size &&
              typeof t.y === "number" &&
              t.y >= 0 &&
              t.y < size &&
              typeof t.terr === "string",
          );
        },
      ),
      { numRuns: 200 },
    );
  });
});

/* ============================================================
 * 5. Инварианты после нескольких tickLogicOnly — smoke property
 *
 *    Прогоняем N тиков на случайном seed и проверяем, что ресурсы
 *    не ушли в минус, stability в [0,100], popTotal >= 0.
 * ============================================================ */
describe("инварианты игры после N тиков (smoke property)", () => {
  it("после 50..200 тиков: stability ∈ [0,100], ресурсы >= 0, popTotal >= 0", () => {
    fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 0, max: 100000 }), // seed
        fc.integer({ min: 50, max: 200 }), // ticks
        fc.constantFrom("soft", "normal", "hard"),
        (seed, ticks, diff) => {
          newGameForTests({ seed, diff });
          for (let i = 0; i < ticks; i++) {
            tickLogicOnly();
            if (S.gameOver) break;
          }
          // Инварианты
          if (S.stability < 0 || S.stability > 100) return false;
          if (popTotal() < 0) return false;
          // Ни один ресурс не NaN и не отрицательный
          for (const k in S.res) {
            const v = S.res[k];
            if (Number.isNaN(v) || v < 0) return false;
          }
          if (Number.isNaN(S.knowledge) || S.knowledge < 0) return false;
          return true;
        },
      ),
      { numRuns: 100, seed: 123, timeout: 30000 },
    );
  });
});
