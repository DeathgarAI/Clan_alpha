/* test/coverage_market.test.js
 *
 * Здесь подключаем модуль явно
 * и покрываем ранее нетестируемые экспорты: marketUnlocked / marketGoodsList /
 * marketRates / marketRemaining.
 *
 * Запуск: npx vitest run test/coverage_market.test.js
 */
"use strict";

require("../js/market.js");

import { describe, it, expect, beforeEach } from "vitest";
const __setS = globalThis.__setS;

describe("market.js — доступность, товары, курсы, остаток", () => {
  beforeEach(() =>
    __setS({
      era: 0,
      stage: 0,
      bld: {},
      tech: {},
      res: {},
      world: { region: 0, ents: [] },
    }),
  );

  it("marketUnlocked: только после технологии «Монета»", () => {
    expect(marketUnlocked()).toBe(false);
    S.tech.coin = 1;
    expect(marketUnlocked()).toBe(true);
  });

  it("marketGoodsList: базовые товары без tech; tech-зависимые режутся", () => {
    const ids = marketGoodsList().map((g) => g.id);
    expect(ids).toContain("grain");
    expect(ids).not.toContain("cloth"); // требует loom
    expect(ids).not.toContain("bronze"); // требует bronze_t
    S.tech.loom = 1;
    expect(marketGoodsList().map((g) => g.id)).toContain("cloth");
  });

  it("marketRates: spreadBonus от coin/banking/port; buyMult>=1.15, sellMult<=0.8", () => {
    let r = marketRates();
    expect(r.buyMult).toBeCloseTo(1.4);
    expect(r.sellMult).toBeCloseTo(0.6);
    S.tech.coin = 1; // +0.05
    r = marketRates();
    expect(r.buyMult).toBeCloseTo(1.35);
    expect(r.sellMult).toBeCloseTo(0.65);
    S.tech.banking = 1; // +0.12
    r = marketRates();
    expect(r.buyMult).toBeCloseTo(1.23); // 1.4 - 0.17
    expect(r.sellMult).toBeCloseTo(0.77); // 0.6 + 0.17
    S.bld.port = 3; // min(0.08, 3*0.04=0.12) -> +0.08
    r = marketRates();
    expect(r.buyMult).toBeCloseTo(1.15); // упёрлись в floor 1.15
    expect(r.sellMult).toBeCloseTo(0.8); // упёрлись в ceil 0.8
  });

  it("marketRemaining: без coin -> 0; с coin -> annualCap - used", () => {
    expect(marketRemaining()).toBe(0);
    S.tech.coin = 1;
    S.stage = 0;
    S.bld = {};
    S.marketUsed = 0;
    expect(marketRemaining()).toBe(80); // round(80 + 0 + 0 + 0 + 0)
    S.marketUsed = 30;
    expect(marketRemaining()).toBe(50);
    // торговые/унионные соседи увеличивают cap (по +35 за маршрут)
    S.world.ents = [
      { status: "trade" },
      { status: "union" },
      { status: "war" },
    ];
    S.marketUsed = 0;
    expect(marketRemaining()).toBe(80 + 2 * 35);
  });
});
