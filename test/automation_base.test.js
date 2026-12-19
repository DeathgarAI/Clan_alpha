// Тест проверки системы автоматизации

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
  S, setS,
} from "../js/state.js";
import {
  migrateSave,
} from "../js/storage.js";
import {
  AUTO_DEFAULTS, applyAutoPreset, autoUnlocked, ensureAutoCfg, getAutoLimit, isAutoOn,
  setAutoLimit,
} from "../js/automation.js";

import { describe, it, expect, beforeEach } from "vitest";





function baseSave(overrides = {}) {
  return {
    v: 4,
    stage: 0,
    map: { size: 9, stage: 0, cx: 4, cy: 4, tiles: [] },
    ui: { tab: "settle", overlay: "own" },
    auto: { coal: true },
    ...overrides,
  };
}

describe("Этап 1: основа системы автоматизации", () => {
  beforeEach(() => {
    setS(baseSave());
    ensureAutoCfg(S);
  });

  it("миграция старого сейва достраивает autoCfg, autoLim и autoMem без потери старых данных", () => {
    const old = baseSave({ auto: { iron: true } });
    const mig = migrateSave(old);
    expect(mig).not.toBeNull();
    expect(mig.auto.iron).toBe(true);
    expect(mig.autoCfg.master).toBe(true);
    expect(mig.autoCfg.idleAssign).toBe("off");
    expect(Array.isArray(mig.autoCfg.ambassadors)).toBe(true);
    expect(mig.autoLim).toEqual({});
    expect(mig.autoMem).toEqual({});
  });

  it("блокирует опции Этапа 3 на стадии Племя (0) и открывает по мере роста строя", () => {
    S.stage = 0;
    expect(autoUnlocked("idleAssign").ok).toBe(true);
    expect(autoUnlocked("autoHousing").ok).toBe(false);
    expect(autoUnlocked("autoScout").ok).toBe(false);

    S.stage = 1; // Поселение
    expect(autoUnlocked("autoHousing").ok).toBe(true);
    expect(autoUnlocked("autoEvolve").ok).toBe(true);
    expect(autoUnlocked("autoWarReinforce").ok).toBe(true);
    expect(autoUnlocked("autoScout").ok).toBe(false);

    S.stage = 2; // Город
    expect(autoUnlocked("autoScout").ok).toBe(true);
    expect(autoUnlocked("autoDiplomacy").ok).toBe(true);
  });

  it("isAutoOn учитывает главный рубильник master и статус открытия", () => {
    S.stage = 0;
    S.autoCfg.autoHousing = true;
    S.autoCfg.ecoGuard = true;

    expect(isAutoOn("ecoGuard")).toBe(true);
    expect(isAutoOn("autoHousing")).toBe(false); // ещё Племя

    S.stage = 1;
    expect(isAutoOn("autoHousing")).toBe(true);

    S.autoCfg.master = false;
    expect(isAutoOn("ecoGuard")).toBe(false);
    expect(isAutoOn("autoHousing")).toBe(false);
  });

  it("управляет лимитами авто-крафта по умолчанию и индивидуально", () => {
    expect(getAutoLimit("coal")).toBe(AUTO_DEFAULTS.craftLimitDef);
    setAutoLimit("coal", 45);
    expect(getAutoLimit("coal")).toBe(45);
    setAutoLimit("coal", -10);
    expect(getAutoLimit("coal")).toBe(0);
  });

  it("пресеты manual / balanced / full корректно переключают конфигурацию", () => {
    S.stage = 2;
    applyAutoPreset("full");
    expect(isAutoOn("autoScout")).toBe(true);
    expect(S.autoCfg.idleAssign).toBe("balanced");

    applyAutoPreset("balanced");
    expect(isAutoOn("ecoGuard")).toBe(true);
    expect(isAutoOn("autoScout")).toBe(false);

    applyAutoPreset("manual");
    expect(S.autoCfg.master).toBe(false);
    expect(isAutoOn("ecoGuard")).toBe(false);
  });
});
