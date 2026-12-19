/* economy_tick_order.test.mjs — порядок сезонных тиков (план «Переезд на ES»,
 * раздел 4.2, задача № 4): реестр economy/core.js + интеграция с simulation.js.
 *
 * План требует тест, который фиксирует порядок вызовов и не позволяет
 * случайно его изменить. Проверки:
 *   1) фазы реестра SEASON_PHASES — явные списки имён (не порядок регистрации);
 *   2) runSeasonTicks/runSubTicks исполняют тики в порядке фаз;
 *   3) полный сезон simulation.js вызывает тики экономики в правильных
 *      местах цепочки: production -> [выход при game over остаётся в
 *      simulation.js] -> mapSeason -> build.
 *
 * Механика: DOM-тяжёлые модули стабятся по конвенции (test/stubs/*, как в
 * остальных тестах); подменяются ТОЛЬКО сами тик-функции (рекордеры в общий
 * массив calls) — реестр economy/core.js остаётся настоящим, index.js
 * регистрирует рекордеры как настоящие функции. map.js оборачивается Proxy,
 * чтобы live-binding T не застывал копией при подмене mapSeason.
 */
import { vi } from "vitest";

const calls = vi.hoisted(() => []);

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

/* Рекордеры тиков: importOriginal сохраняет остальные экспорты модуля. */
vi.mock("../js/economy/core.js", async (importOriginal) => {
  const real = await importOriginal();
  return {
    ...real,
    produce: () => calls.push("produce"),
    consume: () => calls.push("consume"),
  };
});
vi.mock("../js/economy/workers.js", async (importOriginal) => {
  const real = await importOriginal();
  return { ...real, autoWorkersTick: () => calls.push("autoWorkersTick") };
});
vi.mock("../js/economy/craft.js", async (importOriginal) => {
  const real = await importOriginal();
  return { ...real, autoCraftTick: () => calls.push("autoCraftTick") };
});
vi.mock("../js/economy/build.js", async (importOriginal) => {
  const real = await importOriginal();
  return {
    ...real,
    buildTick: () => calls.push("buildTick"),
    autoHousingTick: () => calls.push("autoHousingTick"),
    buildSubTick: () => calls.push("buildSubTick"),
  };
});
vi.mock("../js/economy/upkeep.js", async (importOriginal) => {
  const real = await importOriginal();
  return { ...real, upkeepTick: () => calls.push("upkeepTick") };
});
vi.mock("../js/map.js", async (importOriginal) => {
  const real = await importOriginal();
  /* Proxy поверх неймспейса: live-binding T/setT читается актуальным
   * значением, а не копией на момент подмены mapSeason. */
  return new Proxy(real, {
    get(target, prop) {
      if (prop === "mapSeason") return () => calls.push("mapSeason");
      return target[prop];
    },
  });
});
vi.mock("../js/research.js", async (importOriginal) => {
  const real = await importOriginal();
  return {
    ...real,
    researchTick: () => calls.push("researchTick"),
    researchSubTick: () => calls.push("researchSubTick"),
  };
});
vi.mock("../js/evolution.js", async (importOriginal) => {
  const real = await importOriginal();
  return { ...real, autoEvolveTick: () => calls.push("autoEvolveTick") };
});
vi.mock("../js/world.js", async (importOriginal) => {
  const real = await importOriginal();
  return {
    ...real,
    worldTick: () => calls.push("worldTick"),
    autoWorldTick: () => calls.push("autoWorldTick"),
    warsTick: () => calls.push("warsTick"),
  };
});

import { describe, expect, it } from "vitest";
import { newGameForTests, tickLogicOnly } from "./helpers.js";
import {
  SEASON_PHASES, runSeasonTicks, runSubTicks,
} from "../js/economy/core.js";

const SEASON_CHAIN = [
  "autoWorkersTick", "upkeepTick", "produce", "consume",
  "mapSeason", "autoCraftTick", "buildTick", "autoHousingTick",
  "researchTick", "autoEvolveTick", "worldTick", "autoWorldTick", "warsTick",
];

describe("реестр сезонных тиков экономики (план 4.2)", () => {
  it("фазы реестра — явные списки имён в порядке исполнения", () => {
    expect(SEASON_PHASES).toEqual({
      production: ["autoWorkersTick", "upkeepTick", "produce", "consume"],
      build: ["autoCraftTick", "buildTick", "autoHousingTick"],
    });
  });

  it("runSeasonTicks исполняет тики фазы в порядке списка", () => {
    newGameForTests();
    calls.length = 0;
    runSeasonTicks("production", 1, false);
    expect(calls).toEqual(["autoWorkersTick", "upkeepTick", "produce", "consume"]);
    calls.length = 0;
    runSeasonTicks("build", 1, false);
    expect(calls).toEqual(["autoCraftTick", "buildTick", "autoHousingTick"]);
  });

  it("runSubTicks зовёт подтики экономики (buildSubTick)", () => {
    calls.length = 0;
    runSubTicks(0.25);
    expect(calls).toEqual(["buildSubTick"]);
  });

  it("simulation.js: сезонная цепочка вызывает тики в заданном порядке", () => {
    newGameForTests();
    calls.length = 0;
    expect(tickLogicOnly()).toBe(true);
    /* Подтики (buildSubTick, researchSubTick) идут до сезонной цепочки —
     * вычленяем порядок первых появлений сезонных имён. */
    const firsts = [...new Set(calls)];
    const season = firsts.filter((n) => SEASON_CHAIN.includes(n));
    expect(season).toEqual(SEASON_CHAIN);
    expect(firsts.indexOf("buildSubTick")).toBeLessThan(
      firsts.indexOf("autoWorkersTick"),
    );
    expect(firsts.indexOf("researchSubTick")).toBeLessThan(
      firsts.indexOf("autoWorkersTick"),
    );
  });
});
