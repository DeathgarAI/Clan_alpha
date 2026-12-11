import { describe, it, expect, beforeEach, afterEach } from "vitest";

require("../js/data.js");
require("../js/util.js");
require("../js/map.js");
require("../js/economy.js");
require("../js/neighbors.js");
require("../js/world.js");
require("../js/tutorial.js");

describe("Этап 4: обучение и сквозная настройка автоматизации", () => {
  afterEach(() => {
    globalThis.S = null;
    T = null;
  });
  beforeEach(() => {
    globalThis.S = {
      v: 4,
      diff: "normal",
      speed: 1,
      tick: 8,
      era: 2,
      stage: 2,
      setName: "Тестград",
      res: {
        berries: 150,
        meat: 50,
        wood: 30,
        milk: 6,
        copperOre: 20,
        coal: 20,
        copper: 0,
      },
      seen: { berries: 1, meat: 1, wood: 1 },
      knowledge: 40,
      research: "drying",
      resQueue: [],
      resProg: { drying: 170 },
      tech: { fire: 1, knapping: 1, weaving: 1, domestication: 1, copper_t: 1 },
      jobs: {},
      demo: { a: 4, c: 0, e: 0 },
      people: [],
      nextId: 1,
      rulerId: null,
      dyn: [],
      bld: { hearth: 1, hut: 2, forge: 1, workshop: 1 },
      queue: [],
      auto: { copper: true },
      autoLim: {},
      autoCfg: Object.assign({}, AUTO_DEFAULTS, { ambassadors: [] }),
      autoMem: {},
      map: { size: 15, stage: 2, cx: 7, cy: 7, tiles: [] },
      lands: [],
      world: {
        region: 2,
        ents: [
          { id: 1, name: "Сосед-А", status: "wild", pop: 15, stage: 1, rel: 0 },
          {
            id: 2,
            name: "Сосед-Б",
            status: "scouted",
            pop: 20,
            stage: 1,
            rel: 10,
          },
        ],
      },
      warScore: {},
      holdings: [],
      stability: 65,
      trend: { food: 2, kn: 5, need: 4 },
      stats: { births: 0, deaths: 0, crafts: {}, warsWon: 0, generations: 1 },
      log: [],
      ui: { tab: "map", overlay: "diplomacy" },
      flags: {},
      __testMode: true,
    };
    T = {
      trees: 200,
      animalTotal: 50,
      fishTotal: 0,
      water: false,
      berryCap: 10,
      fiberCap: 6,
      herbCap: 4,
      min: {},
      idx: {},
      cells: [],
      owned: 9,
      area: 225,
    };
  });

  it("в обучении (TUT_STEPS) есть шаг про настройки и автоматизацию", () => {
    const step = TUT_STEPS.find((s) =>
      /автоматизац/i.test(s.title + " " + s.text),
    );
    expect(step).toBeDefined();
    expect(step.target).toBe('[data-a="menu"]');
  });

  it("пресет 'full' включает полный цикл автоматизации: работники, крафт с лимитом, наука, разведка и послы", () => {
    applyAutoPreset("full");
    setAutoLimit("copper", 2);

    autoWorkersTick(0);
    expect(assigned().abstractFree).toBe(0);

    autoCraftTick();
    expect(stock("copper")).toBe(2);
    expect(stock("cheese")).toBeGreaterThanOrEqual(2);

    researchTick();
    expect(has("drying")).toBe(true);

    autoWorldTick(true);
    expect(S.world.ents[0].status).toBe("scouted");
    expect(S.world.ents[1].status).toBe("trade");
  });

  it("пресет 'manual' полностью останавливает все авто-механики", () => {
    applyAutoPreset("manual");

    autoWorkersTick(0);
    expect(assigned().abstractFree).toBe(4);

    autoCraftTick();
    expect(stock("copper")).toBe(0);
    expect(stock("cheese")).toBe(0);

    autoWorldTick(true);
    expect(S.world.ents[0].status).toBe("wild");
    expect(S.world.ents[1].rel).toBe(10);
  });
});
