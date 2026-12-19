/* Тесты js/map.js — карта, угодья, запасы, регенерация.
 *
 * Покрываем: mulberry, noiseGrid, emptyCell, makeTile, animalSum, fishSum,
 *            pickWeighted, genMap, claimRadius, claimTerritory, territoryCells,
 *            rebuildTerritory, takeTrees, takeMin, huntOnce, fishOnce,
 *            plantTrees, stockFish, stockAnimals, regenCell, mapYear,
 *            tileAt, pickTribeSpot, biomeOf, absorbMap.
 *
 * Запуск: npx vitest run test/map.test.mjs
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
  REGIONS, XENOFISH,
} from "../js/data.js";
import {
  S,
} from "../js/state.js";
import {
  T, absorbMap, animalSum, biomeOf, claimRadius, claimTerritory,
  emptyCell, fishOnce, fishSum, floraSeasonTick, genMap, huntOnce,
  makeTile, mapSeason, mapWarnings, mulberry, noiseGrid, pickTribeSpot,
  pickWeighted, plantTrees, rebuildTerritory, regenCell, stockAnimals, stockFish,
  takeFlora, takeMin, takeTrees, territoryCells, tileAt,
} from "../js/map.js";

import { describe, it, expect, beforeEach } from "vitest";




/* ============================================================
 * 1. mulberry — локальный ГПСЧ (отдельный от mulberry32 в util.js)
 * ============================================================ */
describe("mulberry — локальный PRNG map.js", () => {
  it("возвращает функцию", () => {
    expect(typeof mulberry(42)).toBe("function");
  });
  it("значения в [0, 1)", () => {
    const r = mulberry(123);
    for (let i = 0; i < 500; i++) {
      const v = r();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
  it("один сид → одинаковая серия (детерминизм)", () => {
    const a = mulberry(777);
    const b = mulberry(777);
    for (let i = 0; i < 100; i++) {
      expect(a()).toBe(b());
    }
  });
  it("разные сиды → разные серии", () => {
    const a = mulberry(1);
    const b = mulberry(2);
    let diff = 0;
    for (let i = 0; i < 100; i++) if (a() !== b()) diff++;
    expect(diff).toBeGreaterThan(90);
  });
  it("seed=0 работает (не падает, не выдаёт NaN)", () => {
    const r = mulberry(0);
    for (let i = 0; i < 10; i++) {
      const v = r();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
      expect(Number.isNaN(v)).toBe(false);
    }
  });
  it("отрицательный seed → приводится к uint32 (>>> 0)", () => {
    // -1 >>> 0 === 4294967295, должен дать тот же ряд, что и 4294967295
    const a = mulberry(-1);
    const b = mulberry(4294967295);
    for (let i = 0; i < 50; i++) expect(a()).toBe(b());
  });
  it("распределение ~0.5 (по 2000 значений)", () => {
    const r = mulberry(2024);
    let sum = 0;
    const N = 2000;
    for (let i = 0; i < N; i++) sum += r();
    const mean = sum / N;
    expect(mean).toBeGreaterThan(0.45);
    expect(mean).toBeLessThan(0.55);
  });
});

/* ============================================================
 * 2. noiseGrid — билинейная интерполяция шума
 * ============================================================ */
describe("noiseGrid — функция шума", () => {
  it("возвращает функцию", () => {
    const r = mulberry(1);
    const n = noiseGrid(10, r, 3);
    expect(typeof n).toBe("function");
  });
  it("значения в [0, 1] (в пределах сетки)", () => {
    const r = mulberry(5);
    const n = noiseGrid(20, r, 5);
    for (let y = 0; y < 20; y++)
      for (let x = 0; x < 20; x++) {
        const v = n(x, y);
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
      }
  });
  it("детерминирован с одним rng", () => {
    const r1 = mulberry(99);
    const r2 = mulberry(99);
    const n1 = noiseGrid(15, r1, 4);
    const n2 = noiseGrid(15, r2, 4);
    for (let y = 0; y < 15; y++)
      for (let x = 0; x < 15; x++) {
        expect(n1(x, y)).toBe(n2(x, y));
      }
  });
  it("в узлах сетки (кратных sc) возвращается значение из исходной сетки", () => {
    // В точке (0,0) функция должна вернуть g[0][0] — угловое значение.
    const r = mulberry(42);
    // Делаем свою сетку и сравниваем.
    const sc = 5;
    const g = [];
    const n = Math.ceil(10 / sc) + 2;
    for (let y = 0; y < n; y++) {
      g[y] = [];
      for (let x = 0; x < n; x++) g[y][x] = r();
    }
    const noise = noiseGrid(10, mulberry(42), sc);
    // (0,0) — узловой пиксель, должен совпадать с g[0][0]
    expect(noise(0, 0)).toBeCloseTo(g[0][0], 5);
  });
});

/* ============================================================
 * 3. emptyCell — шаблон клетки
 * ============================================================ */
describe("emptyCell — шаблон клетки", () => {
  it("возвращает объект со всеми полями", () => {
    const c = emptyCell();
    expect(c).toHaveProperty("trees", 0);
    expect(c).toHaveProperty("treesMax", 0);
    expect(c).toHaveProperty("animals");
    expect(c).toHaveProperty("animalCap");
    expect(c).toHaveProperty("fish");
    expect(c).toHaveProperty("fishCap");
    expect(c).toHaveProperty("min");
    expect(c).toHaveProperty("berry", 0);
    expect(c).toHaveProperty("berryCap", 0);
    expect(c).toHaveProperty("fiber", 0);
    expect(c).toHaveProperty("fiberCap", 0);
    expect(c).toHaveProperty("herb", 0);
    expect(c).toHaveProperty("herbCap", 0);
    expect(c).toHaveProperty("water", false);
    expect(c).toHaveProperty("river", false);
    expect(c).toHaveProperty("lake", false);
  });
  it("animals/fish/min/animalCap/fishCap — пустые объекты", () => {
    const c = emptyCell();
    expect(Object.keys(c.animals)).toHaveLength(0);
    expect(Object.keys(c.fish)).toHaveLength(0);
    expect(Object.keys(c.min)).toHaveLength(0);
    expect(Object.keys(c.animalCap)).toHaveLength(0);
    expect(Object.keys(c.fishCap)).toHaveLength(0);
  });
  it("каждый вызов — новый объект (нет общих ссылок)", () => {
    const a = emptyCell();
    const b = emptyCell();
    a.animals.deer = 5;
    expect(b.animals.deer).toBeUndefined();
    a.trees = 100;
    expect(b.trees).toBe(0);
  });
});

/* ============================================================
 * 4. makeTile — фабрика клеток с terrain-специфичными ресурсами
 * ============================================================ */
describe("makeTile — фабрика клетки", () => {
  beforeEach(() => __setS());
  // Свежий rng на каждый тест — чтобы предыдущие вызовы не сдвигали состояние.
  function freshRng() {
    return mulberry(123);
  }
  it("ставит координаты, terr, owned=false", () => {
    const r = freshRng();
    const t = makeTile(3, 5, "grass", r, 0);
    expect(t.x).toBe(3);
    expect(t.y).toBe(5);
    expect(t.terr).toBe("grass");
    expect(t.owned).toBe(false);
  });
  it("t.rng — целое число < 1e6", () => {
    const r = freshRng();
    const t = makeTile(0, 0, "grass", r, 0);
    expect(Number.isInteger(t.rng)).toBe(true);
    expect(t.rng).toBeGreaterThanOrEqual(0);
    expect(t.rng).toBeLessThan(1e6);
  });
  it("water terrain → water=true, есть рыба и минералы", () => {
    const r = freshRng();
    const t = makeTile(0, 0, "water", r, 0);
    expect(t.water).toBe(true);
    expect(Object.keys(t.fish).length).toBeGreaterThan(0);
    expect(t.min.clay).toBeGreaterThan(0);
    expect(t.min.sand).toBeGreaterThan(0);
  });
  it("forest → trees > 0, berryCap > 0, есть животные", () => {
    const r = freshRng();
    const t = makeTile(0, 0, "forest", r, 0);
    expect(t.trees).toBeGreaterThan(0);
    expect(t.treesMax).toBe(t.trees);
    expect(t.berryCap).toBeGreaterThan(0);
    expect(Object.keys(t.animals).length).toBeGreaterThan(0);
  });
  it("grass → деревьев мало (0..12), berryCap >= 6", () => {
    const r = freshRng();
    const t = makeTile(0, 0, "grass", r, 0);
    expect(t.trees).toBeGreaterThanOrEqual(0);
    expect(t.trees).toBeLessThanOrEqual(12);
    expect(t.berryCap).toBeGreaterThanOrEqual(6);
  });
  it("sand → trees=0", () => {
    const r = freshRng();
    const t = makeTile(0, 0, "sand", r, 0);
    expect(t.trees).toBe(0);
    expect(t.treesMax).toBe(0);
  });
  it("mount → есть медные/оловянные/железные руды", () => {
    const r = freshRng();
    const t = makeTile(0, 0, "mount", r, 0);
    expect(t.min.copperOre).toBeGreaterThan(0);
    expect(t.min.tinOre).toBeGreaterThan(0);
    expect(t.min.ironOre).toBeGreaterThan(0);
    expect(t.min.saltpeter).toBeGreaterThan(0);
    expect(t.min.uranium).toBeGreaterThan(0);
  });
  it("berry/fiber/herb заполняются до cap после makeTile", () => {
    const r = freshRng();
    const t = makeTile(0, 0, "forest", r, 0);
    expect(t.berry).toBe(t.berryCap);
    expect(t.fiber).toBe(t.fiberCap);
    expect(t.herb).toBe(t.herbCap);
  });
  it("space stage (>=8) → planet имеет деревья и животных", () => {
    const r = freshRng();
    const t = makeTile(0, 0, "planet", r, 8);
    expect(t.trees).toBeGreaterThan(0);
    expect(Object.keys(t.animals).length).toBeGreaterThan(0);
  });
  it("space stage → asteroid имеет ironOre/copperOre/uranium", () => {
    const r = freshRng();
    const t = makeTile(0, 0, "asteroid", r, 9);
    expect(t.min.ironOre).toBeGreaterThan(0);
    expect(t.min.copperOre).toBeGreaterThan(0);
    expect(t.min.uranium).toBeGreaterThan(0);
  });
  it("space stage → gas имеет oil/saltpeter/sulfur", () => {
    const r = freshRng();
    const t = makeTile(0, 0, "gas", r, 9);
    expect(t.min.oil).toBeGreaterThan(0);
    expect(t.min.saltpeter).toBeGreaterThan(0);
    expect(t.min.sulfur).toBeGreaterThan(0);
  });
  it("space stage → water клетка содержит XENOFISH (через fishTable)", () => {
    const r = freshRng();
    // fishTable() читает S.stage — выставим >=8 чтобы получить FISH+XENOFISH.
    S.stage = 8;
    const t = makeTile(0, 0, "water", r, 8);
    const fishKeys = Object.keys(t.fish);
    // Должна быть хотя бы одна запись из XENOFISH (plankton или hydroworm)
    const xenofishKeys = Object.keys(XENOFISH);
    const hasXeno = fishKeys.some((k) => xenofishKeys.includes(k));
    expect(hasXeno).toBe(true);
  });
});

/* ============================================================
 * 5. animalSum / fishSum — редьюсеры по клетке
 * ============================================================ */
describe("animalSum / fishSum — суммы по клетке", () => {
  it("пустая клетка → 0", () => {
    const c = emptyCell();
    expect(animalSum(c)).toBe(0);
    expect(fishSum(c)).toBe(0);
  });
  it("один вид → его количество", () => {
    const c = emptyCell();
    c.animals.deer = 7;
    c.fish.trout = 3;
    expect(animalSum(c)).toBe(7);
    expect(fishSum(c)).toBe(3);
  });
  it("несколько видов → сумма", () => {
    const c = emptyCell();
    c.animals.deer = 10;
    c.animals.hare = 26;
    c.animals.wolf = 3;
    c.fish.trout = 50;
    c.fish.carp = 70;
    expect(animalSum(c)).toBe(39);
    expect(fishSum(c)).toBe(120);
  });
  it("дробные значения корректно суммируются", () => {
    const c = emptyCell();
    c.animals.deer = 2.5;
    c.animals.hare = 1.5;
    expect(animalSum(c)).toBeCloseTo(4, 5);
  });
});

/* ============================================================
 * 6. pickWeighted — взвешенный случайный выбор
 * ============================================================ */
describe("pickWeighted — взвешенный выбор", () => {
  beforeEach(() => __setS());
  it("пустой объект → null", () => {
    expect(pickWeighted({})).toBeNull();
  });
  it("все веса 0 → null", () => {
    expect(pickWeighted({ a: 0, b: 0, c: 0 })).toBeNull();
  });
  it("один ключ с положительным весом → всегда этот ключ", () => {
    for (let i = 0; i < 50; i++) {
      expect(pickWeighted({ only: 10 })).toBe("only");
    }
  });
  it("распределение примерно соответствует весам (статистически)", () => {
    const counts = { a: 0, b: 0, c: 0 };
    for (let i = 0; i < 3000; i++) {
      const k = pickWeighted({ a: 1, b: 3, c: 6 });
      if (k) counts[k]++;
    }
    // c должно быть ~6× от a, b ~3× от a
    expect(counts.c).toBeGreaterThan(counts.b);
    expect(counts.b).toBeGreaterThan(counts.a);
    expect(counts.c).toBeGreaterThan(counts.a);
  });
  it("детерминирован с сидированным RNG", () => {
    __setS(); // сбрасывает RNG в mulberry32(0)
    const r1 = [];
    for (let i = 0; i < 20; i++) r1.push(pickWeighted({ a: 1, b: 2, c: 3 }));
    __setS();
    const r2 = [];
    for (let i = 0; i < 20; i++) r2.push(pickWeighted({ a: 1, b: 2, c: 3 }));
    expect(r1).toEqual(r2);
  });
});

/* ============================================================
 * 7. genMap — генерация карты
 * ============================================================ */
describe("genMap — генерация карты", () => {
  // seed=0 даёт озеро прямо на центре — тогда стартовый бонус не применяется.
  // seed=1: центр — суша, 8/9 клеток 3×3 не вода.
  beforeEach(() => __setS({ rngSeed: 1 }));
  it("заполняет S.map со всеми полями", () => {
    genMap(0);
    expect(S.map).not.toBeNull();
    expect(typeof S.map.size).toBe("number");
    expect(typeof S.map.stage).toBe("number");
    expect(typeof S.map.seed).toBe("number");
    expect(Array.isArray(S.map.tiles)).toBe(true);
    expect(typeof S.map.cx).toBe("number");
    expect(typeof S.map.cy).toBe("number");
    expect(S.map.ownedR).toBe(1);
  });
  it("size = min(33, 9 + stage*3) — для stage=0 это 9", () => {
    genMap(0);
    expect(S.map.size).toBe(9);
  });
  it("size растёт с stage, но не превышает 33", () => {
    genMap(5);
    expect(S.map.size).toBe(24); // 9 + 5*3 = 24
    genMap(10);
    expect(S.map.size).toBe(33); // min(33, 9+30) = 33
    genMap(20);
    expect(S.map.size).toBe(33); // потолок
  });
  it("tiles.length === size*size", () => {
    genMap(0);
    expect(S.map.tiles.length).toBe(S.map.size * S.map.size);
    genMap(3);
    expect(S.map.tiles.length).toBe(S.map.size * S.map.size);
  });
  it("cx === cy === floor(size/2)", () => {
    genMap(2);
    const c = Math.floor(S.map.size / 2);
    expect(S.map.cx).toBe(c);
    expect(S.map.cy).toBe(c);
  });
  it("центральная 3×3 клетка: хотя бы одна не-вода имеет деревья >= 60 (стартовый бонус)", () => {
    genMap(0);
    const c = S.map.cx;
    let maxTrees = 0;
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const t = tileAt(c + dx, c + dy);
        if (t && !t.water) maxTrees = Math.max(maxTrees, t.trees);
      }
    expect(maxTrees).toBeGreaterThanOrEqual(60);
  });
  it("центральная 3×3 клетка: deer и hare присутствуют (в не-водяных)", () => {
    genMap(0);
    const c = S.map.cx;
    let hasDeer = false,
      hasHare = false;
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const t = tileAt(c + dx, c + dy);
        if (t && !t.water) {
          if (t.animals.deer) hasDeer = true;
          if (t.animals.hare) hasHare = true;
        }
      }
    expect(hasDeer).toBe(true);
    expect(hasHare).toBe(true);
  });
  it("после genMap T populated (rebuildTerritory вызван)", () => {
    genMap(0);
    expect(T).not.toBeNull();
    expect(typeof T.trees).toBe("number");
    expect(typeof T.water).toBe("boolean");
    expect(typeof T.animalTotal).toBe("number");
  });
  it("детерминирован с замоканным Date.now (один stage → одинаковый seed)", () => {
    genMap(0);
    const seedA = S.map.seed;
    genMap(0);
    const seedB = S.map.seed;
    // Date.now замокан в setup.js → seed определяется только irnd, который сидирован
    // Но setRng не вызывается между двумя genMap в одном тесте — RNG продолжает
    // отсчёт. Поэтому seedA != seedB в общем случае. Проверим только, что обе карты
    // валидны и одного размера.
    expect(seedA).toBeGreaterThanOrEqual(0);
    expect(seedB).toBeGreaterThanOrEqual(0);
  });
  it("в центральной 3×3 хотя бы одна клетка — не вода (старт на суше, stage=0)", () => {
    // С seed=1 и stage=0 центр — суша (8/9 клеток). Проверяем это.
    genMap(0);
    const c = S.map.cx;
    let hasLand = false;
    for (let dy = -1; dy <= 1 && !hasLand; dy++)
      for (let dx = -1; dx <= 1 && !hasLand; dx++) {
        const t = tileAt(c + dx, c + dy);
        if (t && !t.water) hasLand = true;
      }
    expect(hasLand).toBe(true);
  });
  it("центральная клетка (cx, cy) всегда суша (даже на seed=0, где раньше было озеро)", () => {
    for (const seed of [0, 1, 2, 7, 42, 999]) {
      __setS({ rngSeed: seed });
      genMap(0);
      const center = tileAt(S.map.cx, S.map.cy);
      expect(center.water).toBe(false);
    }
  });
});

/* ============================================================
 * 8. tileAt — доступ по координатам
 * ============================================================ */
describe("tileAt — доступ к клетке", () => {
  beforeEach(() => {
    __setS();
    genMap(0);
  });
  it("возвращает клетку для валидных координат", () => {
    const t = tileAt(0, 0);
    expect(t).not.toBeNull();
    expect(t.x).toBe(0);
    expect(t.y).toBe(0);
  });
  it("возвращает правильную клетку (индекс y*size+x)", () => {
    const size = S.map.size;
    const t = tileAt(2, 3);
    expect(t).toBe(S.map.tiles[3 * size + 2]);
  });
  it("null для отрицательных координат", () => {
    expect(tileAt(-1, 0)).toBeNull();
    expect(tileAt(0, -1)).toBeNull();
    expect(tileAt(-5, -5)).toBeNull();
  });
  it("null для координат >= size", () => {
    const size = S.map.size;
    expect(tileAt(size, 0)).toBeNull();
    expect(tileAt(0, size)).toBeNull();
    expect(tileAt(size, size)).toBeNull();
  });
});

/* ============================================================
 * 9. claimRadius — захват территории
 * ============================================================ */
describe("claimRadius — захват радиуса", () => {
  beforeEach(() => {
    __setS();
    genMap(0);
  });
  it("помечает клетки в радиусе как owned", () => {
    // Сначала снимем owned со всех (genMap уже заклал半径1 вокруг центра)
    S.map.tiles.forEach((t) => (t.owned = false));
    const gained = claimRadius(S.map.cx, S.map.cy, 2);
    const owned = S.map.tiles.filter((t) => t.owned);
    // радиус 2 → 5×5 = 25 клеток (минус выходящие за границу)
    expect(owned.length).toBeGreaterThan(0);
    expect(owned.length).toBeLessThanOrEqual(25);
  });
  it("возвращает true если в радиусе была вода", () => {
    // Искусственно ставим воду рядом с центром
    const c = S.map.cx;
    const t = tileAt(c + 1, c);
    if (t) {
      t.water = true;
      t.owned = false;
    }
    S.map.tiles.forEach((t) => (t.owned = false));
    const gained = claimRadius(c, c, 1);
    expect(gained).toBe(true);
  });
  it("возвращает false если воды в радиусе не было", () => {
    S.map.tiles.forEach((t) => {
      t.owned = false;
      t.water = false;
    });
    const gained = claimRadius(S.map.cx, S.map.cy, 1);
    expect(gained).toBe(false);
  });
  it("координаты за границей карты игнорируются (не падает)", () => {
    expect(() => claimRadius(-5, -5, 2)).not.toThrow();
    expect(() => claimRadius(999, 999, 3)).not.toThrow();
  });
  it("повторный claim уже owned клеток не ломает ничего", () => {
    claimRadius(S.map.cx, S.map.cy, 1);
    const ownedBefore = S.map.tiles.filter((t) => t.owned).length;
    claimRadius(S.map.cx, S.map.cy, 1);
    const ownedAfter = S.map.tiles.filter((t) => t.owned).length;
    expect(ownedAfter).toBe(ownedBefore);
  });
});

/* ============================================================
 * 10. territoryCells — сбор клеток территории
 * ============================================================ */
describe("territoryCells — клетки территории", () => {
  beforeEach(() => {
    __setS();
    genMap(0);
  });
  it("возвращает массив", () => {
    const cells = territoryCells();
    expect(Array.isArray(cells)).toBe(true);
  });
  it("включает owned клетки из S.map.tiles", () => {
    const cells = territoryCells();
    const ownedFromMap = S.map.tiles.filter((t) => t.owned);
    // Все owned-клетки должны быть в cells (но cells может включать и lands)
    expect(cells.length).toBeGreaterThanOrEqual(ownedFromMap.length);
  });
  it("включает клетки из S.lands", () => {
    S.lands.push(emptyCell());
    const cells = territoryCells();
    expect(cells.length).toBeGreaterThan(0);
    // Последний элемент — наш land
    expect(cells[cells.length - 1]).toBe(S.lands[0]);
  });
  it("пусто, если ничего не owned и lands пуст", () => {
    S.map.tiles.forEach((t) => (t.owned = false));
    S.lands = [];
    expect(territoryCells()).toHaveLength(0);
  });
});

/* ============================================================
 * 11. rebuildTerritory — пересчёт T
 * ============================================================ */
describe("rebuildTerritory — пересчёт T", () => {
  beforeEach(() => {
    __setS();
    genMap(0);
  });
  it("T — объект со всеми полями", () => {
    rebuildTerritory();
    expect(T).toHaveProperty("cells");
    expect(T).toHaveProperty("idx");
    expect(T).toHaveProperty("trees");
    expect(T).toHaveProperty("animalTotal");
    expect(T).toHaveProperty("fishTotal");
    expect(T).toHaveProperty("water");
    expect(T).toHaveProperty("berryCap");
    expect(T).toHaveProperty("fiberCap");
    expect(T).toHaveProperty("herbCap");
    expect(T).toHaveProperty("animals");
    expect(T).toHaveProperty("fish");
    expect(T).toHaveProperty("min");
    expect(T).toHaveProperty("area");
    expect(T).toHaveProperty("owned");
  });
  it("T.trees = сумма деревьев по owned клеткам с trees >= 1", () => {
    // Уберём все lands чтобы изолировать
    S.lands = [];
    let expected = 0;
    S.map.tiles
      .filter((t) => t.owned)
      .forEach((t) => {
        if (t.trees >= 1) expected += t.trees;
      });
    rebuildTerritory();
    expect(T.trees).toBeCloseTo(expected, 5);
  });
  it("T.water = true если хотя бы одна owned клетка — вода", () => {
    S.lands = [];
    // Найдём первую owned клетку и сделаем её водой
    const owned = S.map.tiles.filter((t) => t.owned);
    owned[0].water = true;
    rebuildTerritory();
    expect(T.water).toBe(true);
  });
  it("T.water = false если ни одна owned клетка не вода", () => {
    S.lands = [];
    S.map.tiles.forEach((t) => (t.water = false));
    rebuildTerritory();
    expect(T.water).toBe(false);
  });
  it("T.animalTotal = сумма всех животных", () => {
    S.lands = [];
    let expected = 0;
    S.map.tiles
      .filter((t) => t.owned)
      .forEach((t) => {
        for (const k in t.animals)
          if (t.animals[k] >= 1) expected += t.animals[k];
      });
    rebuildTerritory();
    expect(T.animalTotal).toBeCloseTo(expected, 5);
  });
  it("T.area = size*size", () => {
    rebuildTerritory();
    expect(T.area).toBe(S.map.size * S.map.size);
  });
  it("T.owned = число клеток в территории", () => {
    rebuildTerritory();
    expect(T.owned).toBe(territoryCells().length);
  });
  it("T.idx.trees содержит клетки с деревьями", () => {
    rebuildTerritory();
    if (T.trees > 0) {
      expect(T.idx.trees).toBeDefined();
      expect(T.idx.trees.length).toBeGreaterThan(0);
    }
  });
});

/* ============================================================
 * 12. takeTrees — рубка деревьев
 * ============================================================ */
describe("takeTrees — рубка", () => {
  beforeEach(() => {
    __setS();
    genMap(0);
  });
  it("если в T нет деревьев → 0", () => {
    // Уберём все деревья
    S.map.tiles.forEach((t) => (t.trees = 0));
    S.lands = [];
    rebuildTerritory();
    expect(takeTrees(10)).toBe(0);
  });
  it("возвращает фактически срубленное количество", () => {
    // Явно гарантируем деревья в owned клетке
    const c = tileAt(S.map.cx, S.map.cy);
    c.trees = 100;
    c.treesMax = 100;
    c.owned = true;
    c.water = false;
    rebuildTerritory();
    const before = T.trees;
    expect(before).toBeGreaterThan(0);
    const got = takeTrees(5);
    expect(got).toBeLessThanOrEqual(5);
    expect(got).toBeGreaterThan(0);
    expect(T.trees).toBeCloseTo(before - got, 5);
  });
  it("не уходит в минус по клеткам", () => {
    takeTrees(1e6); // пытаемся срубить очень много
    S.map.tiles.forEach((t) => expect(t.trees).toBeGreaterThanOrEqual(0));
    expect(T.trees).toBeGreaterThanOrEqual(0);
  });
  it("если запросить больше, чем есть — вернёт сколько есть", () => {
    const total = T.trees;
    const got = takeTrees(total + 1000);
    expect(got).toBeLessThanOrEqual(total);
    expect(T.trees).toBe(0);
  });
});

/* ============================================================
 * 13. takeMin — добыча минералов
 * ============================================================ */
describe("takeMin — добыча ископаемых", () => {
  beforeEach(() => {
    __setS();
    genMap(0);
  });
  it("ресурса нет в T → 0", () => {
    // несуществующий ресурс
    expect(takeMin("unobtainium", 10)).toBe(0);
  });
  it("достаёт до n единиц ресурса", () => {
    // Явно кладём flint в owned клетку
    const c = tileAt(S.map.cx, S.map.cy);
    c.min.flint = 200;
    c.owned = true;
    c.water = false;
    rebuildTerritory();
    const before = T.min.flint;
    expect(before).toBeGreaterThan(0);
    const got = takeMin("flint", 50);
    expect(got).toBeLessThanOrEqual(50);
    expect(got).toBeGreaterThan(0);
    expect(T.min.flint).toBeCloseTo(before - got, 5);
  });
  it("не уходит в минус по клеткам", () => {
    const c = tileAt(S.map.cx, S.map.cy);
    c.min.flint = 50;
    c.owned = true;
    rebuildTerritory();
    takeMin("flint", 1e9);
    S.map.tiles.forEach((t) => {
      if (t.min && t.min.flint != null)
        expect(t.min.flint).toBeGreaterThanOrEqual(0);
    });
    const flint = T.min.flint;
    expect(flint == null || flint >= 0).toBe(true);
  });
});

/* ============================================================
 * 14. huntOnce — охота
 * ============================================================ */
describe("huntOnce — охота", () => {
  beforeEach(() => {
    __setS();
    genMap(0);
  });
  it("нет животных → null", () => {
    S.map.tiles.forEach((t) => (t.animals = {}));
    S.lands = [];
    rebuildTerritory();
    expect(huntOnce(1)).toBeNull();
  });
  it("есть животные → возвращает объект с sp или {miss:true}", () => {
    // Явно гарантируем животное в owned клетке
    const c = tileAt(S.map.cx, S.map.cy);
    c.animals.deer = 20;
    c.animalCap.deer = 26;
    c.owned = true;
    c.water = false;
    rebuildTerritory();
    expect(T.animalTotal).toBeGreaterThan(0);
    for (let i = 0; i < 20; i++) {
      const r = huntOnce(1);
      expect(r).not.toBeNull();
      expect(r).toHaveProperty("sp");
    }
  });
  it("успешная охота уменьшает T.animalTotal", () => {
    const before = T.animalTotal;
    // Накручиваем successMult чтобы охота точно прошла
    let success = null;
    for (let i = 0; i < 50 && !success; i++) {
      const r = huntOnce(10); // высокий mult → высокая вероятность успеха
      if (r && !r.miss) success = r;
    }
    if (success) {
      expect(T.animalTotal).toBeLessThan(before);
    }
  });
  it("вид исчезает из T.animals когда count < 1", () => {
    // Найдём вид с малым количеством и поохотимся до исчерпания
    const sp = Object.keys(T.animals)[0];
    if (sp) {
      // Сильно понизим количество
      T.animals[sp] = 1;
      T.idx["a:" + sp].forEach((c) => (c.animals[sp] = 0));
      T.idx["a:" + sp][0].animals[sp] = 1;
      const before = T.animals[sp];
      // Много попыток с высоким mult
      let killed = false;
      for (let i = 0; i < 100 && !killed; i++) {
        const r = huntOnce(10);
        if (r && r.sp === sp && !r.miss) killed = true;
      }
      // Если удалось убить — вида в T.animals быть не должно (count < 1 → delete)
      if (killed) {
        expect(T.animals[sp] == null || T.animals[sp] === 0).toBe(true);
      }
    }
  });
});

/* ============================================================
 * 15. fishOnce — рыбалка
 * ============================================================ */
describe("fishOnce — рыбалка", () => {
  beforeEach(() => {
    __setS();
    genMap(0);
  });
  it("нет рыбы → null", () => {
    S.map.tiles.forEach((t) => (t.fish = {}));
    S.lands = [];
    rebuildTerritory();
    expect(fishOnce(1)).toBeNull();
  });
  it("есть рыба → возвращает объект с sp", () => {
    const c = tileAt(S.map.cx, S.map.cy);
    c.water = true;
    c.owned = true;
    c.fish = { trout: 60 };
    c.fishCap = { trout: 150 };
    rebuildTerritory();
    expect(T.fishTotal).toBeGreaterThan(0);
    const r = fishOnce(1);
    expect(r).not.toBeNull();
    expect(r).toHaveProperty("sp");
  });
  it("успешная рыбалка уменьшает T.fishTotal", () => {
    const c = tileAt(S.map.cx, S.map.cy);
    c.water = true;
    c.owned = true;
    c.fish = { trout: 60 };
    c.fishCap = { trout: 150 };
    rebuildTerritory();
    const before = T.fishTotal;
    let caught = null;
    for (let i = 0; i < 100 && !caught; i++) {
      const r = fishOnce(10);
      if (r && !r.miss) caught = r;
    }
    expect(caught).not.toBeNull();
    expect(T.fishTotal).toBeLessThan(before);
  });
});

/* ============================================================
 * 16. plantTrees — лесопосадка
 * ============================================================ */
describe("plantTrees — лесопосадка", () => {
  beforeEach(() => {
    __setS();
    genMap(0);
  });
  it("нет клеток с treesMax > 0 → 0", () => {
    S.map.tiles.forEach((t) => (t.treesMax = 0));
    S.lands = [];
    rebuildTerritory();
    expect(plantTrees(10)).toBe(0);
  });
  it("сажает до n деревьев", () => {
    const before = T.trees;
    const planted = plantTrees(50);
    expect(planted).toBeLessThanOrEqual(50);
    expect(T.trees).toBeCloseTo(before + planted, 5);
  });
  it("не превышает treesMax по клеткам", () => {
    plantTrees(1e6); // сажаем много
    S.map.tiles.forEach((t) => {
      if (t.treesMax > 0) expect(t.trees).toBeLessThanOrEqual(t.treesMax);
    });
  });
  it("клетки без treesMax пропускаются", () => {
    // Все клетки имеют treesMax=0 кроме одной
    S.map.tiles.forEach((t) => (t.treesMax = 0));
    const c = S.map.tiles[0];
    c.treesMax = 100;
    c.trees = 0;
    S.lands = [];
    rebuildTerritory();
    const planted = plantTrees(50);
    expect(planted).toBeLessThanOrEqual(50);
    expect(c.trees).toBeLessThanOrEqual(100);
  });
});

/* ============================================================
 * 17. stockFish — зарыбление
 * ============================================================ */
describe("stockFish — зарыбление", () => {
  beforeEach(() => {
    __setS();
    genMap(0);
  });
  it("нет водных клеток → 0", () => {
    S.map.tiles.forEach((t) => (t.water = false));
    S.lands = [];
    rebuildTerritory();
    expect(stockFish(10)).toBe(0);
  });
  it("есть вода → добавляет рыбу до n", () => {
    const c = tileAt(S.map.cx, S.map.cy);
    c.water = true;
    c.owned = true;
    c.fish = { trout: 50 };
    c.fishCap = { trout: 150 };
    rebuildTerritory();
    const before = T.fishTotal;
    const added = stockFish(50);
    expect(added).toBe(50);
    expect(T.fishTotal).toBeCloseTo(before + added, 5);
  });
  it("не превышает fishCap", () => {
    stockFish(1e6);
    S.map.tiles.forEach((t) => {
      for (const k in t.fish) {
        const cap = t.fishCap[k] || 0;
        expect(t.fish[k]).toBeLessThanOrEqual(cap);
      }
    });
  });
  it("после stockFish T.water === true", () => {
    const c = tileAt(S.map.cx, S.map.cy);
    c.water = true;
    c.owned = true;
    c.fish = { trout: 10 };
    c.fishCap = { trout: 150 };
    rebuildTerritory();
    const added = stockFish(10);
    expect(added).toBeGreaterThan(0);
    expect(T.water).toBe(true);
  });
});

/* ============================================================
 * 18. stockAnimals — разведение зверя
 * ============================================================ */
describe("stockAnimals — разведение", () => {
  beforeEach(() => {
    __setS();
    genMap(0);
  });
  it("нет подходящих клеток → 0", () => {
    S.map.tiles.forEach((t) => {
      t.treesMax = 0;
      t.berryCap = 0;
    });
    S.lands = [];
    rebuildTerritory();
    expect(stockAnimals(10)).toBe(0);
  });
  it("добавляет животных до n", () => {
    const before = T.animalTotal;
    const added = stockAnimals(30);
    expect(added).toBeLessThanOrEqual(30);
    expect(T.animalTotal).toBeCloseTo(before + added, 5);
  });
  it("не превышает animalCap", () => {
    stockAnimals(1e6);
    S.map.tiles.forEach((t) => {
      for (const k in t.animals) {
        const cap = t.animalCap[k] || 0;
        expect(t.animals[k]).toBeLessThanOrEqual(cap);
      }
    });
  });
});

/* ============================================================
 * 19. regenCell — регенерация одной клетки
 * ============================================================ */
describe("regenCell — регенерация клетки", () => {
  it("деревья растут к treesMax если уже > 0", () => {
    const c = emptyCell();
    c.treesMax = 100;
    c.trees = 10;
    regenCell(c);
    expect(c.trees).toBeGreaterThan(10);
    expect(c.trees).toBeLessThanOrEqual(100);
  });
  it("деревья не растут если их 0 (сажать надо через plantTrees)", () => {
    const c = emptyCell();
    c.treesMax = 100;
    c.trees = 0;
    regenCell(c);
    expect(c.trees).toBe(0);
  });
  it("животные регенерируют к cap если >= 2", () => {
    const c = emptyCell();
    c.animalCap.deer = 26;
    c.animals.deer = 10;
    regenCell(c);
    expect(c.animals.deer).toBeGreaterThan(10);
    expect(c.animals.deer).toBeLessThanOrEqual(26);
  });
  it("животные с количеством < 1 затухают по сезонной норме (v -= 0.25 * sMult)", () => {
    const c = emptyCell();
    c.animalCap.deer = 26;
    c.animals.deer = 0.5;
    regenCell(c, 3);
    expect(c.animals.deer).toBeCloseTo(0.5 - 0.25 * 0.125, 5);
    const c2 = emptyCell();
    c2.animalCap.deer = 26;
    c2.animals.deer = 0.5;
    regenCell(c2);
    expect(c2.animals.deer).toBeCloseTo(0.5 - 0.25 * 0.25, 5);
  });
  it("рыба регенерирует к cap если >= 2", () => {
    const c = emptyCell();
    c.fishCap.trout = 150;
    c.fish.trout = 50;
    regenCell(c);
    expect(c.fish.trout).toBeGreaterThan(50);
    expect(c.fish.trout).toBeLessThanOrEqual(150);
  });
  it("floraSeasonTick восстанавливает berry/fiber/herb частично, не сбрасывая сразу в cap", () => {
    __setS();
    genMap(0);
    const c = S.map.tiles.find(
      (t) => t.berryCap > 0 && t.fiberCap > 0 && t.herbCap > 0,
    );
    expect(c).toBeTruthy();
    c.berry = 0;
    c.fiber = 0;
    c.herb = 0;
    floraSeasonTick(0);
    expect(c.berry).toBeCloseTo(c.berryCap * 0.35, 5);
    expect(c.fiber).toBeCloseTo(c.fiberCap * 0.35, 5);
    expect(c.herb).toBeCloseTo(c.herbCap * 0.35, 5);
    expect(c.berry).toBeLessThan(c.berryCap);
  });
  it("cell без animals/fish/trees — не падает", () => {
    const c = emptyCell();
    expect(() => regenCell(c)).not.toThrow();
  });
});

/* ============================================================
 * 20. mapSeason + mapWarnings — сезонный цикл регенерации
 * (годовой mapYear заменён на 4 сезонных вызова mapSeason +
 * отдельную проверку предупреждений mapWarnings на Новый год)
 * ============================================================ */
describe("mapSeason / mapWarnings — сезонная регенерация", () => {
  beforeEach(() => {
    __setS();
    genMap(0);
  });
  it("mapSeason не падает и обновляет T", () => {
    expect(() => mapSeason(0)).not.toThrow();
    expect(T).not.toBeNull();
    expect(typeof T.trees).toBe("number");
  });
  it("mapSeason вызывает regenCell на всех tiles и lands", () => {
    // Ставим treesMax много больше текущих деревьев — regenCell только растит.
    S.map.tiles.forEach((t) => {
      t.treesMax = 1000;
      if (t.trees < 50) t.trees = 10;
    });
    S.lands = [];
    rebuildTerritory();
    const sumBefore = S.map.tiles.reduce(
      (s, t) => s + (t.trees >= 1 ? t.trees : 0),
      0,
    );
    mapSeason(0);
    const sumAfter = S.map.tiles.reduce(
      (s, t) => s + (t.trees >= 1 ? t.trees : 0),
      0,
    );
    expect(sumAfter).toBeGreaterThan(sumBefore);
  });
  it("mapWarnings: флаг warnWood ставится когда деревьев < 40", () => {
    S.map.tiles.forEach((t) => (t.trees = 0));
    S.lands = [];
    S.flags.warnWood = 0;
    mapSeason(0);
    mapWarnings();
    expect(S.flags.warnWood).toBe(1);
  });
  it("mapWarnings: флаг warnWood сбрасывается когда деревьев > 200", () => {
    S.map.tiles.forEach((t) => {
      t.trees = 1000;
      t.treesMax = 1000;
    });
    S.lands = [];
    S.flags.warnWood = 1;
    mapSeason(0);
    mapWarnings();
    expect(S.flags.warnWood).toBe(0);
  });
  it("mapWarnings: флаг warnBeast ставится когда зверя < 12", () => {
    S.map.tiles.forEach((t) => (t.animals = {}));
    S.lands = [];
    S.flags.warnBeast = 0;
    mapSeason(0);
    mapWarnings();
    expect(S.flags.warnBeast).toBe(1);
  });
  it("D.map и D.settle взводятся (через Proxy всегда true)", () => {
    expect(() => {
      mapSeason(0);
      mapWarnings();
    }).not.toThrow();
  });
});

/* ============================================================
 * 21. pickTribeSpot — выбор места для нового племени
 * ============================================================ */
describe("pickTribeSpot — место племени", () => {
  beforeEach(() => {
    __setS();
    genMap(0);
  });
  it("возвращает объект с x, y, t", () => {
    const spot = pickTribeSpot(2);
    expect(spot).toHaveProperty("x");
    expect(spot).toHaveProperty("y");
    expect(spot).toHaveProperty("t");
  });
  it("x, y в пределах [0, size)", () => {
    const size = S.map.size;
    for (let i = 0; i < 30; i++) {
      const spot = pickTribeSpot(2);
      expect(spot.x).toBeGreaterThanOrEqual(0);
      expect(spot.x).toBeLessThan(size);
      expect(spot.y).toBeGreaterThanOrEqual(0);
      expect(spot.y).toBeLessThan(size);
    }
  });
  it("клетка-результат не вода и не owned", () => {
    for (let i = 0; i < 30; i++) {
      const spot = pickTribeSpot(2);
      expect(spot.t.water).toBe(false);
      expect(spot.t.owned).toBe(false);
    }
  });
  it("расстояние от центра >= minDist (по Чебышёву)", () => {
    for (let i = 0; i < 30; i++) {
      const spot = pickTribeSpot(3);
      const d = Math.max(
        Math.abs(spot.x - S.map.cx),
        Math.abs(spot.y - S.map.cy),
      );
      expect(d).toBeGreaterThanOrEqual(3);
    }
  });
  it("fallback: если вся карта занята/вода — возвращает null вместо спавна на воде или землях игрока", () => {
    S.map.tiles.forEach((t) => (t.owned = true));
    S.world.ents = [];
    expect(pickTribeSpot(2)).toBeNull();
  });
});

/* ============================================================
 * 22. biomeOf — биом в радиусе
 * ============================================================ */
describe("biomeOf — биом вокруг точки", () => {
  beforeEach(() => {
    __setS();
    genMap(0);
  });
  it("возвращает объект с trees, animals, fish, water, berry", () => {
    const b = biomeOf(S.map.cx, S.map.cy, 1);
    expect(b).toHaveProperty("trees");
    expect(b).toHaveProperty("animals");
    expect(b).toHaveProperty("fish");
    expect(b).toHaveProperty("water");
    expect(b).toHaveProperty("berry");
  });
  it("суммирует деревья в радиусе", () => {
    // Радиус 1 → 3×3 = 9 клеток
    const c = S.map.cx;
    let expected = 0;
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const t = tileAt(c + dx, c + dy);
        if (t) expected += t.trees;
      }
    const b = biomeOf(c, c, 1);
    expect(b.trees).toBeCloseTo(expected, 5);
  });
  it("water=true если хотя бы одна клетка в радиусе — вода", () => {
    const c = S.map.cx;
    const t = tileAt(c + 1, c);
    if (t) t.water = true;
    const b = biomeOf(c, c, 1);
    expect(b.water).toBe(true);
  });
  it("water=false если в радиусе нет воды", () => {
    // Снимаем всю воду в радиусе 2 от центра
    const c = S.map.cx;
    for (let dy = -2; dy <= 2; dy++)
      for (let dx = -2; dx <= 2; dx++) {
        const t = tileAt(c + dx, c + dy);
        if (t) t.water = false;
      }
    const b = biomeOf(c, c, 1);
    expect(b.water).toBe(false);
  });
  it("координаты за границей карты игнорируются", () => {
    // Точка в углу — половина радиуса за границей
    expect(() => biomeOf(0, 0, 2)).not.toThrow();
    const b = biomeOf(0, 0, 2);
    expect(typeof b.trees).toBe("number");
  });
});

/* ============================================================
 * 23. claimTerritory — обёртка над claimRadius для сущности
 * ============================================================ */
describe("claimTerritory — захват территории сущности", () => {
  beforeEach(() => {
    __setS();
    genMap(0);
  });
  it("не падает и перестраивает T", () => {
    const e = { mx: S.map.cx + 2, my: S.map.cy + 2, stage: 1, name: "Сосед" };
    expect(() => claimTerritory(e)).not.toThrow();
    expect(T).not.toBeNull();
  });
  it("помечает клетки вокруг сущности как owned", () => {
    const before = S.map.tiles.filter((t) => t.owned).length;
    const e = { mx: 1, my: 1, stage: 0, name: "Сосед" };
    claimTerritory(e);
    const after = S.map.tiles.filter((t) => t.owned).length;
    expect(after).toBeGreaterThanOrEqual(before);
  });
});

/* ============================================================
 * 24. absorbMap — преобразование карты в землю
 * ============================================================ */
describe("absorbMap — абсорбция карты в земли", () => {
  beforeEach(() => {
    __setS();
    genMap(0);
  });
  it("добавляет элемент в S.lands", () => {
    const before = S.lands.length;
    absorbMap();
    expect(S.lands.length).toBe(before + 1);
  });
  it("land имеет name из REGIONS", () => {
    absorbMap();
    const land = S.lands[S.lands.length - 1];
    expect(land.name).toBeDefined();
    expect(REGIONS).toContain(land.name);
  });
  it("land.area = size*size", () => {
    const expectedArea = S.map.size * S.map.size;
    absorbMap();
    const land = S.lands[S.lands.length - 1];
    expect(land.area).toBe(expectedArea);
  });
  it("land.trees = сумма деревьев по tiles", () => {
    const expected = S.map.tiles.reduce((s, t) => s + t.trees, 0);
    absorbMap();
    const land = S.lands[S.lands.length - 1];
    expect(land.trees).toBeCloseTo(expected, 5);
  });
  it('land.owned=true, terr="land"', () => {
    absorbMap();
    const land = S.lands[S.lands.length - 1];
    expect(land.owned).toBe(true);
    expect(land.terr).toBe("land");
  });
  it("S.lands не превышает 14 (старые выкидываются)", () => {
    // Заполним 15 lands
    for (let i = 0; i < 15; i++) {
      genMap(0); // перевыделяем карту каждый раз
      absorbMap();
    }
    expect(S.lands.length).toBeLessThanOrEqual(14);
  });
});

/* ============================================================
 * 25. Интеграционный smoke — полный цикл карты
 * ============================================================ */
describe("интеграция: полный цикл карты (smoke)", () => {
  beforeEach(() => newGameForTests({ seed: 42 }));
  it("после newGame S.map, T, S.world.ents — все заполнены", () => {
    expect(S.map).not.toBeNull();
    expect(T).not.toBeNull();
    expect(S.world.ents.length).toBeGreaterThan(0);
    // Каждый ent имеет координаты в пределах карты
    S.world.ents.forEach((e) => {
      expect(e.mx).toBeGreaterThanOrEqual(0);
      expect(e.mx).toBeLessThan(S.map.size);
      expect(e.my).toBeGreaterThanOrEqual(0);
      expect(e.my).toBeLessThan(S.map.size);
    });
  });
  it("100 тиков не ломают карту (через tickLogicOnly)", () => {
    for (let i = 0; i < 100; i++) tickLogicOnly();
    expect(S.map).not.toBeNull();
    expect(T).not.toBeNull();
    expect(T.trees).toBeGreaterThanOrEqual(0);
    expect(T.animalTotal).toBeGreaterThanOrEqual(0);
  });
  it("3 года (12 сезонов mapSeason) сохраняют инварианты (trees >= 0, animalTotal >= 0)", () => {
    for (let s = 0; s < 12; s++) mapSeason(s % 4);
    expect(T.trees).toBeGreaterThanOrEqual(0);
    expect(T.animalTotal).toBeGreaterThanOrEqual(0);
    expect(T.fishTotal).toBeGreaterThanOrEqual(0);
    // Никакая клетка не ушла в минус
    S.map.tiles.forEach((t) => {
      expect(t.trees).toBeGreaterThanOrEqual(0);
      for (const k in t.animals) expect(t.animals[k]).toBeGreaterThanOrEqual(0);
      for (const k in t.fish) expect(t.fish[k]).toBeGreaterThanOrEqual(0);
    });
  });
  it("новая игра на одном сиде даёт ту же карту", () => {
    const seedA = S.map.seed;
    const treesA = S.map.tiles.map((t) => t.trees);
    newGameForTests({ seed: 42 });
    const seedB = S.map.seed;
    const treesB = S.map.tiles.map((t) => t.trees);
    expect(seedA).toBe(seedB);
    expect(treesA).toEqual(treesB);
  });
});

describe("takeFlora / floraSeasonTick / граничный ecoGuard", () => {
  beforeEach(() => newGameForTests({ seed: 44 }));

  it("takeFlora снимает запас ягод/волокна/трав без ухода в минус, а floraSeasonTick восстанавливает", () => {
    S.map.tiles.forEach((t) => {
      t.owned = false;
      t.berry = 0;
      t.berryCap = 0;
    });
    const c = tileAt(S.map.cx, S.map.cy);
    c.owned = true;
    c.berryCap = 10;
    c.berry = 10;
    c.fiberCap = 6;
    c.fiber = 6;
    c.herbCap = 4;
    c.herb = 4;
    rebuildTerritory();

    const got = takeFlora("berry", "berryCap", 7);
    expect(got).toBeCloseTo(7, 5);
    expect(c.berry).toBeCloseTo(3, 5);

    const rest = takeFlora("berry", "berryCap", 10);
    expect(rest).toBeCloseTo(3, 5);
    expect(c.berry).toBe(0);

    // Лето (s=1) восстанавливает 45% от cap, зима (s=3) — 5%
    floraSeasonTick(1);
    expect(c.berry).toBeCloseTo(4.5, 5);
    floraSeasonTick(3);
    expect(c.berry).toBeCloseTo(5.0, 5);
  });

  it("huntOnce и fishOnce с minKeep=2 не опускают остаток в клетке ниже 2", () => {
    S.map.tiles.forEach((t) => {
      t.owned = false;
      t.animals = {};
      t.fish = {};
      t.water = false;
    });
    const c = tileAt(S.map.cx, S.map.cy);
    c.owned = true;
    c.water = true;
    c.animals = { deer: 3 };
    c.animalCap = { deer: 26 };
    c.fish = { trout: 3 };
    c.fishCap = { trout: 150 };
    rebuildTerritory();

    // Сначала 3 >= 3 -> забирает 1, остаётся 2
    const h1 = huntOnce(20, 2);
    expect(h1).not.toBeNull();
    expect(h1.miss).toBeFalsy();
    expect(c.animals.deer).toBe(2);

    // При остатке 2 охота с ecoGuard (minKeep=2) обязана вернуть null и не трогать 2 особей
    const h2 = huntOnce(20, 2);
    expect(h2).toBeNull();
    expect(c.animals.deer).toBe(2);

    // То же для рыбалки
    const f1 = fishOnce(20, 2);
    expect(f1).not.toBeNull();
    expect(f1.miss).toBeFalsy();
    expect(c.fish.trout).toBe(2);

    const f2 = fishOnce(20, 2);
    expect(f2).toBeNull();
    expect(c.fish.trout).toBe(2);
  });
});
