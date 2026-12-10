// Тест проверки системы автоматизации


import { describe, it, expect, beforeEach } from "vitest";

require("../js/data.js");
require("../js/util.js");
require("../js/map.js");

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
    globalThis.S = baseSave();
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