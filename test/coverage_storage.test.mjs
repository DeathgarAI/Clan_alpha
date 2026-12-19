/* test/coverage_storage.test.mjs
 *
 * Покрытие ранее НЕ тестируемых экспортов js/storage.js:
 *   validateSaveData (валидация/миграция сохранений),
 *   loadPrefs/savePrefs/setPref/getPref/resetPrefs (настройки игрока),
 *   loadGamePrefs/saveGamePrefs (состояние игры).
 *
 * Запуск: npx vitest run test/coverage_storage.test.mjs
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
  S,
} from "../js/state.js";
import {
  PREFS_KEY, getPref, loadGamePrefs, loadPrefs, resetPrefs, saveGamePrefs,
  savePrefs, setPref, validateSaveData,
} from "../js/storage.js";

import { describe, it, expect, beforeEach } from "vitest";



function validSave() {
  const size = 5;
  return {
    app: "rod_chronicle",
    v: 4,
    tick: 0,
    setName: "Тест",
    map: {
      size,
      tiles: Array.from({ length: size * size }, (_, i) => ({
        x: i % size,
        y: Math.floor(i / size),
        terr: "forest",
      })),
    },
    people: [],
    world: { ents: [] },
    res: {},
    tech: {},
    bld: {},
  };
}

describe("storage.js — validateSaveData", () => {
  it("корректное сохранение проходит", () => {
    expect(validateSaveData(validSave())).toBe(true);
  });

  it("app может отсутствовать, но не может быть чужим", () => {
    const d = validSave();
    delete d.app;
    expect(validateSaveData(d)).toBe(true);
    d.app = "other_game";
    expect(validateSaveData(d)).toBe(false);
  });

  it("v: число в диапазоне 1..4 (не обязательно целое)", () => {
    for (const v of [0, 5, -1, "4", null]) {
      const d = validSave();
      d.v = v;
      expect(validateSaveData(d)).toBe(false);
    }
    // 1 и 4 — допустимые границы
    expect(validateSaveData(Object.assign(validSave(), { v: 1 }))).toBe(true);
    expect(validateSaveData(Object.assign(validSave(), { v: 4 }))).toBe(true);
  });

  it("tick: неотрицательное число", () => {
    const d = validSave();
    d.tick = -1;
    expect(validateSaveData(d)).toBe(false);
    d.tick = "0";
    expect(validateSaveData(d)).toBe(false);
  });

  it("setName: непустая строка", () => {
    const d = validSave();
    d.setName = "   ";
    expect(validateSaveData(d)).toBe(false);
    d.setName = 5;
    expect(validateSaveData(d)).toBe(false);
  });

  it("map: размер 5..64, tiles.length === size*size, tiles[0] с x/y/terr", () => {
    let d = validSave();
    d.map.size = 4;
    expect(validateSaveData(d)).toBe(false);
    d = validSave();
    d.map.size = 65;
    expect(validateSaveData(d)).toBe(false);
    d = validSave();
    d.map.size = 5.5;
    expect(validateSaveData(d)).toBe(false);
    d = validSave();
    d.map.tiles = []; // wrong length
    expect(validateSaveData(d)).toBe(false);
    d = validSave();
    d.map.tiles[0] = { x: 0, y: 0 }; // нет terr
    expect(validateSaveData(d)).toBe(false);
    d = validSave();
    d.map = null;
    expect(validateSaveData(d)).toBe(false);
  });

  it("people/world/res/tech/bld: структурные проверки", () => {
    let d = validSave();
    d.people = {};
    expect(validateSaveData(d)).toBe(false);
    d = validSave();
    d.world = { ents: "nope" };
    expect(validateSaveData(d)).toBe(false);
    d = validSave();
    delete d.world.ents;
    expect(validateSaveData(d)).toBe(false);
    d = validSave();
    d.res = [];
    expect(validateSaveData(d)).toBe(false);
    d = validSave();
    d.tech = "x";
    expect(validateSaveData(d)).toBe(false);
    d = validSave();
    d.bld = [];
    expect(validateSaveData(d)).toBe(false);
  });

  it("не-объект (null/array/строка) -> false", () => {
    expect(validateSaveData(null)).toBe(false);
    expect(validateSaveData([])).toBe(false);
    expect(validateSaveData("save")).toBe(false);
    expect(validateSaveData(undefined)).toBe(false);
  });
});

describe("storage.js — prefs (localStorage)", () => {
  beforeEach(() => {
    __setS();
    localStorage.clear();
  });

  it("loadPrefs: по умолчанию возвращает DEFAULT_PREFS", () => {
    const p = loadPrefs();
    expect(p.sfx).toBe(true);
    expect(p.music).toBe(true);
    expect(p.pauseTech).toBe("chain");
    expect(p.pauseDeath).toBe("family");
  });

  it("savePrefs/loadPrefs: раундтрип со слиянием дефолтов", () => {
    savePrefs({ sfx: false, music: false });
    const p = loadPrefs();
    expect(p.sfx).toBe(false);
    expect(p.music).toBe(false);
    expect(p.pauseTech).toBe("chain"); // незаполненное поле осталось дефолтным
  });

  it("setPref / getPref / resetPrefs", () => {
    setPref("sfx", false);
    expect(getPref("sfx")).toBe(false);
    setPref("pauseTech", "off");
    expect(getPref("pauseTech")).toBe("off");
    resetPrefs();
    expect(getPref("sfx")).toBe(true);
    expect(getPref("pauseTech")).toBe("chain");
  });

  it("loadPrefs: повреждённый JSON -> дефолт (не падает)", () => {
    localStorage.setItem(PREFS_KEY, "{bad json");
    const p = loadPrefs();
    expect(p.sfx).toBe(true); // дефолт
  });

  it("loadGamePrefs / saveGamePrefs: патч мержится поверх", () => {
    expect(loadGamePrefs()).toEqual({});
    saveGamePrefs({ muted: true });
    expect(loadGamePrefs().muted).toBe(true);
    saveGamePrefs({ diff: "hard" });
    const gp = loadGamePrefs();
    expect(gp.muted).toBe(true);
    expect(gp.diff).toBe("hard");
  });

  it("saveGamePrefs без patch: снимает состояние с S и вырезает ambassadors", () => {
    S.muted = true;
    S.diff = "normal";
    S.autoCfg = { master: true, ambassadors: [1, 2] };
    S.autoLim = { copper: 5 };
    S.auto = { copper: true };
    saveGamePrefs();
    const gp = loadGamePrefs();
    expect(gp.muted).toBe(true);
    expect(gp.diff).toBe("normal");
    expect(gp.autoCfg.master).toBe(true);
    expect(gp.autoCfg.ambassadors).toBeUndefined(); // вырезается
    expect(gp.autoLim.copper).toBe(5);
    expect(gp.auto.copper).toBe(true);
  });
});
