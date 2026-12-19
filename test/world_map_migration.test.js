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
  S, foodUnits, setS,
} from "../js/state.js";
import {
  migrateSave,
} from "../js/storage.js";
import {
  entAtTile, nearestEntToTile, rebuildTerritory,
} from "../js/map.js";
import {
  entAction,
} from "../js/diplomacy.js";

import { describe, it, expect, beforeEach } from "vitest";

// Подгружаем модули в том же порядке, что и в проекте (через CommonJS-экспорт)




function makeMinimalState(overrides = {}) {
  return {
    v: 4,
    diff: "normal",
    speed: 1,
    tick: 12,
    era: 0,
    stage: 0,
    setName: "Костёр",
    res: { berries: 50, meat: 20 },
    seen: { berries: 1, meat: 1 },
    knowledge: 0,
    tech: { fire: 1 },
    jobs: {},
    demo: { a: 2, c: 0, e: 0 },
    people: [],
    nextId: 1,
    rulerId: null,
    dyn: [],
    nextDyn: 1,
    bld: { hearth: 1, hut: 1 },
    queue: [],
    auto: {},
    map: {
      size: 9,
      stage: 0,
      cx: 4,
      cy: 4,
      tiles: Array.from({ length: 81 }, (_, idx) => ({
        x: idx % 9,
        y: Math.floor(idx / 9),
        terr: "grass",
        owned:
          Math.abs((idx % 9) - 4) <= 1 &&
          Math.abs(Math.floor(idx / 9) - 4) <= 1,
        trees: 10,
        treesMax: 10,
        animals: {},
        animalCap: {},
        fish: {},
        fishCap: {},
        min: {},
        berryCap: 4,
        fiberCap: 2,
        herbCap: 1,
        water: false,
      })),
    },
    lands: [],
    world: { region: 0, ents: [] },
    warScore: {},
    holdings: [],
    stability: 60,
    stats: {
      births: 0,
      deaths: 0,
      crafts: {},
      warsWon: 0,
      generations: 1,
      raidsRepelled: 0,
      peakPop: 4,
    },
    reigns: [],
    reignStart: 0,
    log: [],
    ui: {
      tab: "settle",
      logFilter: "all",
      selEnt: null,
      selTile: null,
      unread: 0,
      overlay: "own",
      mv: { z: 1, ox: 0, oy: 0 },
    },
    flags: {},
    __testMode: true,
    ...overrides,
  };
}

describe("Миграция сохранений при объединении Мир + Карта", () => {
  it("переводит старый сейв со вкладкой 'world' на 'map' с оверлеем 'diplomacy'", () => {
    const oldSave = makeMinimalState({
      ui: {
        tab: "world",
        logFilter: "all",
        selEnt: 7,
        unread: 12,
        overlay: "own",
      },
      resQueue: undefined,
    });

    const migrated = migrateSave(oldSave);
    expect(migrated).not.toBeNull();
    expect(migrated.ui.tab).toBe("map");
    expect(migrated.ui.overlay).toBe("diplomacy");
    expect(migrated.ui.selEnt).toBe(7);
    expect(migrated.ui.unread).toBe(0);
    expect(Array.isArray(migrated.resQueue)).toBe(true);
    expect(migrated.ui.mv).toEqual({ z: 1, ox: 0, oy: 0 });
  });

  it("сохраняет выбранный режим карты у сейва, уже бывшего на 'map'", () => {
    const save = makeMinimalState({
      ui: {
        tab: "map",
        overlay: "trees",
        unread: 3,
        mv: { z: 2, ox: 10, oy: -5 },
      },
    });
    const migrated = migrateSave(save);
    expect(migrated.ui.tab).toBe("map");
    expect(migrated.ui.overlay).toBe("trees");
    expect(migrated.ui.mv).toEqual({ z: 2, ox: 10, oy: -5 });
  });

  it("чинит повреждённый или неизвестный overlay на 'own', мигрирует v3 и отклоняет битые сейвы", () => {
    const badOverlay = makeMinimalState({
      ui: { tab: "map", overlay: "broken_mode" },
    });
    expect(migrateSave(badOverlay).ui.overlay).toBe("own");
    expect(migrateSave(null)).toBeNull();
    expect(migrateSave({ v: 3, map: { tiles: [] } }).v).toBe(4);
    expect(migrateSave({ v: 4, map: {} })).toBeNull();
    expect(migrateSave({ v: 3 })).toBeNull();
    expect(migrateSave({ v: 4 })).toBeNull();
  });
});

describe("Дипломатия на основной карте (неизвестные и известные участки)", () => {
  beforeEach(() => {
    setS(makeMinimalState());
    S.world.ents = [
      {
        id: 10,
        name: "Волчий Зуб",
        stage: 0,
        pop: 8,
        status: "wild",
        mx: 1,
        my: 1,
        rel: 0,
        mil: 2,
        biome: { water: false, trees: 50, animals: 20, fish: 0 },
      },
      {
        id: 11,
        name: "Тихая Заводь",
        stage: 1,
        pop: 20,
        status: "scouted",
        mx: 7,
        my: 7,
        rel: 10,
        mil: 4,
        biome: { water: true, trees: 60, animals: 15, fish: 40 },
      },
    ];
    rebuildTerritory();
  });

  it("находит неизвестное (wild) племя по точной координате, но не раскрывает его зону вокруг", () => {
    expect(entAtTile(1, 1, false)?.id).toBe(10);
    expect(entAtTile(1, 1, true)?.id).toBe(10);
    // Соседняя клетка (1,2) не привязывается к неразведанному племени
    expect(entAtTile(1, 2, true)).toBeNull();
  });

  it("находит известное племя как по центру, так и по прилегающим землям при includeInfluence=true", () => {
    expect(entAtTile(7, 7, false)?.id).toBe(11);
    expect(entAtTile(6, 7, false)).toBeNull();
    expect(entAtTile(6, 7, true)?.id).toBe(11);
  });

  it("находит ближайшего неизвестного соседа от пустого чужого участка", () => {
    const nearWild = nearestEntToTile(0, 2, true);
    expect(nearWild?.id).toBe(10);
    // Даже если ближе известный сосед (7,7), onlyWild=true вернёт неизвестного (1,1)
    expect(nearestEntToTile(6, 6, true)?.id).toBe(10);
    expect(nearestEntToTile(6, 6, false)?.id).toBe(11);
  });

  it("разведка найденного на карте неизвестного участка открывает его и переводит в scouted", () => {
    const ent = entAtTile(1, 1, true);
    expect(ent.status).toBe("wild");
    entAction(ent.id, "scout");
    expect(ent.status).toBe("scouted");
    expect(foodUnits()).toBeLessThan(70); // списано 5 ед. пищи
    expect(S.knowledge).toBe(2);
  });
});
