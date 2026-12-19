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
  T, setT,
} from "../js/map.js";
import {
  autoHousingTick, autoWorkersTick,
} from "../js/economy/index.js";
import {
  autoEvolveTick,
} from "../js/evolution.js";
import {
  autoWorldTick,
} from "../js/world.js";
import {
  toggleAmbassador,
} from "../js/diplomacy.js";
import {
  AUTO_DEFAULTS,
} from "../js/automation.js";

import { describe, it, expect, beforeEach, afterEach } from "vitest";








function makeStage3State(overrides = {}) {
  setS({
    v: 4,
    diff: "normal",
    speed: 1,
    tick: 4,
    era: 2,
    stage: 1,
    setName: "Град",
    res: { berries: 120, meat: 60, wood: 100, sticks: 60, hides: 10, cord: 20 },
    seen: { berries: 1, meat: 1, wood: 1 },
    knowledge: 0,
    research: null,
    resQueue: [],
    resProg: {},
    tech: { fire: 1, knapping: 1, weaving: 1, farming: 1, construction: 1 },
    jobs: { gather: 2 },
    demo: { a: 6, c: 0, e: 0 }, // 4 свободных взрослых
    people: [],
    nextId: 1,
    rulerId: null,
    dyn: [],
    bld: { hearth: 1, hut: 1 },
    queue: [],
    auto: {},
    autoLim: {},
    autoCfg: Object.assign({}, AUTO_DEFAULTS, { ambassadors: [] }),
    autoMem: {},
    map: { size: 12, stage: 1, cx: 6, cy: 6, tiles: [] },
    lands: [],
    world: { region: 1, ents: [] },
    warScore: {},
    holdings: [],
    stability: 60,
    trend: { food: 2, kn: 2, need: 6 },
    stats: { births: 0, deaths: 0, crafts: {}, warsWon: 0, generations: 1 },
    log: [],
    ui: { tab: "map", overlay: "diplomacy" },
    flags: {},
    __testMode: true,
    ...overrides,
  });
  setT({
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
    area: 144,
  });
}

describe("Этап 3: частичная автоматизация (делегирование)", () => {
  beforeEach(() => {
    makeStage3State();
  });
  afterEach(() => {
    setS(null);
    setT(null);
  });

  it("autoHousing закладывает хижину при нехватке мест (с stage>=1) и не дублирует её в очереди", () => {
    // housingCap() при stage=1, hut=1: 2 + 1*4 + 1*10 = 16
    S.demo.a = 16; // popTotal = 16 >= 16
    S.stage = 0; // на Племени ещё заблокировано
    S.autoCfg.autoHousing = true;
    autoHousingTick();
    expect(S.queue.length).toBe(0);

    S.stage = 1; // Поселение — открывается
    autoHousingTick();
    expect(S.queue.length).toBe(1);
    expect(S.queue[0].id).toBe("hut");

    // Повторный вызов не ставит вторую хижину в очередь
    autoHousingTick();
    expect(S.queue.length).toBe(1);
  });

  it("autoEvolve эволюционирует профессию на 25+ уровне и не сбрасывает прогресс повторно", () => {
    S.stage = 1;
    S.autoCfg.autoEvolve = true;
    S.people.push({
      id: 1,
      name: "Мастер",
      sex: "m",
      birth: -80,
      alive: true,
      job: "gather",
      sk: { gather: 12000 }, // 12000 / 12 = 1000 ур. (>= EVOLVE_LVL 25)
      traits: [],
      mastered: {},
    });

    autoEvolveTick();
    expect(S.people[0].job).toBe("farmer");
    expect(S.people[0].sk.farm).toBe(0);
    expect(S.unlockedJobs.farmer).toBe(true);

    // Имитируем накопление опыта в новом навыке — повторный тик не должен сбрасывать в 0
    S.people[0].sk.farm = 48;
    autoEvolveTick();
    expect(S.people[0].job).toBe("farmer");
    expect(S.people[0].sk.farm).toBe(48);
  });

  it("autoEvolve не срабатывает при выключенной опции, без нужной технологии или ниже порога уровня", () => {
    S.stage = 1;
    const p = {
      id: 1,
      name: "Ученик",
      sex: "m",
      birth: -80,
      alive: true,
      job: "gather",
      sk: { gather: 360 }, // 30 ур.
      traits: [],
      mastered: {},
    };
    S.people.push(p);

    // 1. Опция выключена
    S.autoCfg.autoEvolve = false;
    autoEvolveTick();
    expect(p.job).toBe("gather");
    expect(p.sk.farm).toBeUndefined();

    // 2. Нет технологии farming
    S.autoCfg.autoEvolve = true;
    delete S.tech.farming;
    autoEvolveTick();
    expect(p.job).toBe("gather");
    expect(p.sk.farm).toBeUndefined();

    // 3. Технология есть, но уровень ниже порога (10 < 25)
    S.tech.farming = 1;
    p.sk.gather = 120;
    autoEvolveTick();
    expect(p.job).toBe("gather");
    expect(p.sk.farm).toBeUndefined();
  });

  it("autoWarReinforce набирает воинов при войне и распускает резерв после мира", () => {
    S.stage = 1;
    S.autoCfg.autoWarReinforce = true;
    S.world.ents = [
      {
        id: 5,
        name: "Враг",
        status: "war",
        mil: 5,
        rel: -60,
        stage: 1,
        pop: 20,
      },
    ];

    autoWorkersTick(0);
    expect(S.jobs.warrior).toBeGreaterThanOrEqual(2);
    expect(S.autoMem.warRecruited).toBe(S.jobs.warrior);

    // Война закончилась
    S.world.ents[0].status = "scouted";
    autoWorkersTick(1);
    expect(S.jobs.warrior).toBe(0);
    expect(S.autoMem.warRecruited).toBe(0);
  });

  it("autoScout открывает по 1 неизвестному племени в год с stage>=2 при запасе еды", () => {
    S.stage = 2;
    S.autoCfg.autoScout = true;
    S.world.ents = [
      { id: 1, name: "Волчий Зуб", status: "wild", pop: 10, stage: 1, rel: 0 },
      {
        id: 2,
        name: "Тихая Заводь",
        status: "wild",
        pop: 12,
        stage: 1,
        rel: 0,
      },
    ];

    // В обычный сезон (не новый год) разведка не срабатывает
    autoWorldTick(false);
    expect(S.world.ents[0].status).toBe("wild");

    // В новый год открывает ровно 1 племя
    autoWorldTick(true);
    expect(S.world.ents[0].status).toBe("scouted");
    expect(S.world.ents[1].status).toBe("wild");
    expect(S.knowledge).toBe(2);

    // Если еды мало — разведка не тратит последний паёк
    S.res = { berries: 4 };
    autoWorldTick(true);
    expect(S.world.ents[1].status).toBe("wild");
  });

  it("autoDiplomacy и toggleAmbassador сближают с выбранным соседом раз в год и открывают торговлю", () => {
    S.stage = 2;
    S.autoCfg.autoDiplomacy = true;
    S.world.ents = [
      {
        id: 10,
        name: "Сосед-1",
        status: "scouted",
        pop: 15,
        stage: 1,
        rel: -4,
      },
      {
        id: 11,
        name: "Сосед-2",
        status: "scouted",
        pop: 15,
        stage: 1,
        rel: 40,
      },
    ];

    toggleAmbassador(10);
    expect(S.autoCfg.ambassadors).toEqual([10]);

    // В не-новый год послы ждут
    autoWorldTick(false);
    expect(S.world.ents[0].rel).toBe(-4);

    // В новый год шлют дар (+8 -> rel=4) и на следующий раз открывают торговлю
    autoWorldTick(true);
    expect(S.world.ents[0].rel).toBe(4);
    expect(S.world.ents[1].rel).toBe(40); // не отмечен послом, не трогали

    autoWorldTick(true);
    expect(S.world.ents[0].status).toBe("trade");
    expect(S.world.ents[0].rel).toBe(12);
  });
});
