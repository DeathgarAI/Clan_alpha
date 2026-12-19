/* Тесты js/world.js — соседние племена и ИИ.
 * Покрываем: aiWeapon, aiTechIdx, knMultAI.
 *
 * Запуск: npx vitest run test/world.test.mjs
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
  newGameForTests,
} from "./helpers.js";
import {
  AI_PATH,
} from "../js/data.js";
import {
  S, addRes, ruler, stock,
} from "../js/state.js";
import {
  mulberry32, setRng,
} from "../js/core/rng.js";
import {
  realmPop,
} from "../js/util.js";
import {
  entAccess, genMap, rebuildTerritory, tileAt,
} from "../js/map.js";
import {
  aiTechIdx, aiTick, aiWeapon, genEntity, knMultAI, warsTick,
  worldTick,
} from "../js/world.js";
import {
  entAction,
} from "../js/diplomacy.js";

import { describe, it, expect, beforeEach, afterEach } from "vitest";

describe("aiWeapon — множитель силы оружия по эпохам", () => {
  // function aiWeapon(era){return era>=6?3.2:era>=3?2.4:era>=2?1.7:1.25}
  it("era 0-1: 1.25", () => {
    expect(aiWeapon(0)).toBe(1.25);
    expect(aiWeapon(1)).toBe(1.25);
  });
  it("era 2: 1.7", () => {
    expect(aiWeapon(2)).toBe(1.7);
  });
  it("era 3-5: 2.4", () => {
    expect(aiWeapon(3)).toBe(2.4);
    expect(aiWeapon(5)).toBe(2.4);
  });
  it("era 6+: 3.2", () => {
    expect(aiWeapon(6)).toBe(3.2);
    expect(aiWeapon(11)).toBe(3.2);
  });
  it("edge: отрицательная era → 1.25 (все пороги не пройдены)", () => {
    expect(aiWeapon(-5)).toBe(1.25);
  });
});

describe("aiTechIdx — индекс технологии ИИ по эпохе", () => {
  // Считает сколько техов из AI_PATH имеют t[2] <= era
  it("era 0: 5 техник с era=0 и cost>0 (drying, sewing, traps, dog, pottery)", () => {
    // aiTechIdx считает сколько тех из AI_PATH имеют t[2] <= era.
    // AI_PATH = TECHS.filter(t => t[3] > 0). 5 техов с era=0 имеют cost>0.
    expect(aiTechIdx(0)).toBe(5);
  });
  it("монотонно растёт с эпохой", () => {
    let prev = -1;
    for (let e = 0; e <= 11; e++) {
      const idx = aiTechIdx(e);
      expect(idx).toBeGreaterThanOrEqual(prev);
      prev = idx;
    }
  });
  it("era 11: ровно AI_PATH.length", () => {
    expect(aiTechIdx(11)).toBe(AI_PATH.length);
  });
  it("не превышает длину AI_PATH", () => {
    for (let e = 0; e <= 11; e++) {
      expect(aiTechIdx(e)).toBeLessThanOrEqual(AI_PATH.length);
    }
  });
  it("edge: отрицательная era → 0", () => {
    expect(aiTechIdx(-1)).toBe(0);
  });
});

describe("knMultAI — множитель знаний ИИ", () => {
  // function knMultAI(e){return 1+Math.min(2,e.pop*.008)}
  it("pop 0 → 1", () => {
    expect(knMultAI({ pop: 0 })).toBe(1);
  });
  it("pop 100 → 1.8 (1 + min(2, 100*0.008)=1+0.8)", () => {
    expect(knMultAI({ pop: 100 })).toBeCloseTo(1.8, 5);
  });
  it("поп 250 → 3 (1 + min(2, 250*0.008)=1+2=3, лимит)", () => {
    expect(knMultAI({ pop: 250 })).toBe(3);
  });
  it("поп 1000 → 3 (лимит 3 не превышается)", () => {
    expect(knMultAI({ pop: 1000 })).toBe(3);
  });
  it("монотонно растёт до лимита", () => {
    let prev = 0;
    for (let p = 0; p <= 300; p += 10) {
      const v = knMultAI({ pop: p });
      expect(v).toBeGreaterThanOrEqual(prev);
      prev = v;
    }
  });
});

describe("genRegion / genEntity / aiTick — соседи и развитие ИИ", () => {
  beforeEach(() => newGameForTests({ seed: 15 }));
  afterEach(() => setRng(mulberry32(0)));

  it("genRegion(0) создаёт 5 соседей в границах карты", () => {
    expect(S.world.ents.length).toBe(5);
    S.world.ents.forEach((e) => {
      expect(e.status).toBe("wild");
      expect(e.mx).toBeGreaterThanOrEqual(0);
      expect(e.mx).toBeLessThan(S.map.size);
      expect(e.my).toBeGreaterThanOrEqual(0);
      expect(e.my).toBeLessThan(S.map.size);
      expect(e.mil).toBeGreaterThan(0);
    });
  });

  it("genEntity на поздней стадии масштабирует население под державу игрока", () => {
    S.stage = 4;
    S.demo.a = 3000;
    genMap(4);
    const e = genEntity(4, 1, 0, 5, false);
    expect(e).not.toBeNull();
    expect(e.pop).toBeGreaterThanOrEqual(Math.round(realmPop() * 0.6) - 1);
  });

  it("aiTick растит прогресс технологий, пересчитывает войско и обрабатывает голод", () => {
    const e = S.world.ents[0];
    const progBefore = e.prog;
    aiTick(e, 0, false);
    expect(e.prog).toBeGreaterThan(progBefore);

    // Голод при нулевых запасах
    e.food = 0;
    e.pop = 50;
    e.biome.trees = 0;
    e.biome.animals = 0;
    e.biome.water = false;
    aiTick(e, 3, false);
    expect(e.hunger).toBeGreaterThan(0);
  });

  it("неразведанное (wild) племя не попадает с именем в летопись при событиях ИИ", () => {
    const e = S.world.ents[0];
    e.status = "wild";
    e.stability = 10;
    e.prog = 999999;
    const lenBefore = S.log.length;

    setRng(() => 0.0);
    aiTick(e, 0, true);

    const added = S.log.slice(lenBefore);
    expect(added.some((x) => x.html.includes(e.name))).toBe(false);
  });
});

describe("entAction — дипломатия, вассалитет, брак, набеги и война", () => {
  beforeEach(() => newGameForTests({ seed: 25 }));
  afterEach(() => setRng(mulberry32(0)));

  it("scout открывает племя, а без еды не срабатывает", () => {
    const e = S.world.ents[0];
    S.res = { berries: 1 };
    entAction(e.id, "scout");
    expect(e.status).toBe("wild");

    addRes("berries", 20);
    entAction(e.id, "scout");
    expect(e.status).toBe("scouted");
    expect(S.knowledge).toBe(2);
  });

  it("gift / trade / ally / assimilate меняют отношения и присоединяют земли", () => {
    const e = S.world.ents[0];
    e.status = "scouted";
    e.rel = 0;
    addRes("berries", 200);

    entAction(e.id, "gift");
    expect(e.rel).toBe(8);

    // торговля требует rel>=10
    e.rel = 15;
    entAction(e.id, "trade");
    expect(e.status).toBe("trade");

    e.rel = 55;
    entAction(e.id, "ally");
    expect(e.status).toBe("ally");

    // ассимиляция требует e.stage<=S.stage, prestige>=(e.stage+1)*20 и знания
    S.stage = 1;
    S.knowledge = 20;
    e.rel = 65;
    const popBefore = S.demo.a;
    entAction(e.id, "assimilate");
    expect(e.status).toBe("assimilated");
    expect(S.demo.a).toBeGreaterThanOrEqual(popBefore + 1);
  });

  it("vassal: без армии не даёт завассалить сильного соседа, а с армией/престижем на 6+ стадии работает", () => {
    S.stage = 6;
    S.lands = [{}, {}, {}, {}, {}, {}];
    S.bld.palace = 1;
    S.bld.temple = 2;
    S.demo.a = 6000; // realmPop 6002, *1.3=7803 > e.pop 7157 — иначе гард населения режет заявку
    const e = S.world.ents[0];
    e.status = "scouted";
    e.stage = 6;
    e.pop = 7157;
    e.rel = 30;
    e.mil = 5000;

    // С нулевой армией против 5000 мощи — отказ
    entAction(e.id, "vassal");
    expect(e.status).toBe("scouted");

    // С сопоставимым войском (или когда престиж + армия достаточны) — успех
    S.era = 6;
    S.jobs.warrior = 4000; // прикрывает армией >= e.mil * 1.25 и prestige >= 6*22
    entAction(e.id, "vassal");
    expect(e.status).toBe("vassal");
  });

  it("marry запрещён для wild / врагов / без пищи и работает при нормальных условиях", () => {
    const r = ruler();
    r.spouse = null;
    const e = S.world.ents[0];

    // wild нельзя
    entAction(e.id, "marry");
    expect(r.spouse).toBeNull();
    expect(e.status).toBe("wild");

    // rel < 0 нельзя
    e.status = "scouted";
    e.rel = -10;
    addRes("berries", 50);
    entAction(e.id, "marry");
    expect(r.spouse).toBeNull();

    // без пищи нельзя
    e.rel = 10;
    S.res = {};
    entAction(e.id, "marry");
    expect(r.spouse).toBeNull();

    // валидный брак
    addRes("berries", 30);
    entAction(e.id, "marry");
    expect(r.spouse).not.toBeNull();
    expect(e.rel).toBe(30);
  });

  it("raid при поражении корректно списывает абстрактного воина и увеличивает deaths", () => {
    const e = S.world.ents[0];
    e.status = "scouted";
    S.demo.a = 4;
    S.jobs.warrior = 2;
    addRes("berries", 20);
    const deathsBefore = S.stats.deaths;

    setRng(() => 0.99); // провал набега
    entAction(e.id, "raid");

    expect(S.jobs.warrior).toBe(1);
    expect(S.demo.a).toBe(3);
    expect(S.stats.deaths).toBe(deathsBefore + 1);
  });

  it("war / peace / lead: белый мир требует счёт ≥ 20, при счёте < 0 — отказ", () => {
    const e = S.world.ents[0];
    e.status = "scouted";
    S.demo.a = 3;
    S.jobs.warrior = 3;

    entAction(e.id, "war");
    expect(e.status).toBe("war");

    // Отрицательный счёт: враг побеждает и отвергает белый мир.
    S.warScore[e.id] = -30;
    entAction(e.id, "peace");
    expect(e.status).toBe("war"); // отказ при счёте < 0

    // Счёт < 20 в начале войны: враг полон решимости — тоже отказ.
    S.warScore[e.id] = 10;
    entAction(e.id, "peace");
    expect(e.status).toBe("war");

    // Счёт 20 сламывает решимость врага — мир заключается.
    S.warScore[e.id] = 20;
    entAction(e.id, "peace");
    expect(e.status).toBe("scouted");
    expect(e.truceUntil).toBe(S.tick + 20);
  });
});

describe("warsTick и worldTick — победы, разгромы, мятежи и угасание", () => {
  beforeEach(() => newGameForTests({ seed: 30 }));
  afterEach(() => setRng(mulberry32(0)));

  it("warsTick: победа при warScore >= 100 забирает земли и увеличивает warsWon", () => {
    // Война через водную преграду «стоит на берегах» и счёт не растёт —
    // берём соседа с сухопутным доступом (entAccess mode === "land").
    const e = S.world.ents.find((x) => entAccess(x).mode === "land");
    expect(e).toBeTruthy();
    e.status = "war";
    e.rel = -20;
    S.demo.a = 5;
    S.jobs.warrior = 5;
    S.warScore[e.id] = 105;

    warsTick();
    expect(e.status).toBe("conquered");
    expect(S.stats.warsWon).toBe(1);
    expect(S.warScore[e.id]).toBeUndefined();
  });

  it("warsTick: при счёте <= -60 открывает событие defeat, при <= -100 наступает разгром", () => {
    // Сосед с сухопутным доступом: через воду warsTick лишь фиксирует
    // «стояние на берегах», не трогая счёт войны.
    const e = S.world.ents.find((x) => entAccess(x).mode === "land");
    expect(e).toBeTruthy();
    e.status = "war";
    e.mil = 100;
    S.warScore[e.id] = -65;
    warsTick();
    expect(e.defeatWarned).toBe(true);
    expect(S.pendingDecision).not.toBeNull();
    expect(S.pendingDecision.eid).toBe("defeat");

    // Сбрасываем событие и доводим до разгрома
    S.pendingDecision = null;
    S.res = { berries: 100, wood: 50 };
    S.demo.a = 10;
    const outer = tileAt(0, 0);
    outer.owned = true;
    S.warScore[e.id] = -105;

    warsTick();
    expect(e.status).toBe("scouted");
    expect(e.truceUntil).toBe(S.tick + 24);
    expect(S.demo.a).toBe(9);
    expect(outer.owned).toBe(false);
    expect(stock("berries")).toBeLessThan(100);
  });

  it("worldTick: мятеж покорённого соседа отнимает его клетки и сбрасывает proclaimReady", () => {
    const e = S.world.ents[0];
    e.mx = 0;
    e.my = 0;
    e.status = "conquered";
    e.rel = -50;
    S.stability = 20;
    S.proclaimReady = true;
    S.pendingProclaim = true;
    tileAt(0, 0).owned = true;
    rebuildTerritory();

    setRng(() => 0.0); // гарантируем срабатывание chance(rebP)
    worldTick(true);

    expect(e.status).toBe("war");
    expect(tileAt(0, 0).owned).toBe(false);
    expect(S.proclaimReady).toBe(false);
  });

  it("worldTick: вымерший сосед удаляется из ents, warScore и ambassadors", () => {
    const e = S.world.ents[0];
    e.status = "scouted";
    e.pop = 0;
    S.warScore[e.id] = 10;
    S.autoCfg.ambassadors = [e.id];

    worldTick(false);
    expect(S.world.ents.some((x) => x.id === e.id)).toBe(false);
    expect(S.warScore[e.id]).toBeUndefined();
    expect(S.autoCfg.ambassadors).toEqual([]);
  });
});
