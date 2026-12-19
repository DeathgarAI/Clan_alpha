/* Тесты js/events.js — события, анти-эксплойт фиксация ставок, цепочки кризисов.
 *
 * Запуск: npx vitest run test/events.test.mjs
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
  S, stock,
} from "../js/state.js";
import {
  mulberry32, setRng,
} from "../js/core/rng.js";
import {
  T, rebuildTerritory, tileAt,
} from "../js/map.js";
import {
  newPerson,
} from "../js/people.js";
import {
  EVENTS,
} from "../js/events_data.js";
import {
  maybeEvent, resolveChoice, triggerEventById,
} from "../js/events.js";

import { describe, it, expect, beforeEach, afterEach } from "vitest";



describe("EVENTS — структура и диспетчеризация", () => {
  beforeEach(() => newGameForTests({ seed: 10 }));
  afterEach(() => setRng(mulberry32(0)));

  it("все события имеют id, title, text и непустой массив вариантов ch", () => {
    EVENTS.forEach((e) => {
      expect(typeof e.id).toBe("string");
      expect(typeof e.title).toBe("string");
      expect(typeof e.text).toBe("function");
      expect(Array.isArray(e.ch)).toBe(true);
      expect(e.ch.length).toBeGreaterThan(0);
      e.ch.forEach((c) => {
        expect(c.t).toBeDefined();
        expect(c.h).toBeDefined();
        expect(typeof c.fx).toBe("function");
      });
    });
  });

  it("triggerEventById выставляет S.pendingDecision и S.regenUsed, а resolveChoice сбрасывает", () => {
    triggerEventById("inspiration", {});
    expect(S.pendingDecision).not.toBeNull();
    expect(S.pendingDecision.eid).toBe("inspiration");
    expect(S.regenUsed.inspiration).toBe(S.tick);

    const knBefore = S.knowledge;
    resolveChoice(2); // «Обсудить у костра» (+2 знаний)
    expect(S.pendingDecision).toBeNull();
    expect(S.knowledge).toBe(knBefore + 2);
  });

  it("resolveChoice игнорирует заблокированный (disabled) вариант", () => {
    S.res = { berries: 0 };
    triggerEventById("matchmake", {});
    resolveChoice(0); // нужно 12 ед. пищи
    expect(S.pendingDecision).not.toBeNull();
    expect(S.pendingDecision.eid).toBe("matchmake");
  });

  it("maybeEvent уважает cooldown и не срабатывает при активном pendingDecision", () => {
    S.eventCd = 2;
    maybeEvent();
    expect(S.eventCd).toBe(1);
    expect(S.pendingDecision).toBeNull();

    S.pendingDecision = { eid: "inspiration", vars: {} };
    maybeEvent();
    expect(S.eventCd).toBe(1); // не уменьшился, т.к. уже висит решение
  });
});

describe("EVENTS — фиксация ставок (анти-эксплойт) и кризисные цепочки", () => {
  beforeEach(() => newGameForTests({ seed: 12 }));
  afterEach(() => setRng(mulberry32(0)));

  it("defeat: фиксирует 20% еды + 15% материалов, даёт мир и блокируется при трате ниже ставки", () => {
    const enemy = S.world.ents[0];
    enemy.status = "war";
    S.warScore[enemy.id] = -65;
    S.res = { berries: 100, wood: 40, flint: 20 };

    triggerEventById("defeat", { eid: enemy.id, en: enemy.name });
    const pd = S.pendingDecision;
    expect(pd.vars.hasFood).toBe(true);
    expect(pd.vars.dueFood).toBe(20);
    expect(pd.vars.dueMats.wood).toBe(6);

    // Если успеть снизить еду ниже зафиксированной ставки, кнопка мира блокируется
    S.res.berries = 5;
    expect(EVENTS.find((e) => e.id === "defeat").ch[0].disabled(pd.vars)).toBe(
      true,
    );

    // Восстанавливаем ставку и принимаем дань
    S.res.berries = 100;
    const stabBefore = S.stability;
    resolveChoice(0);

    expect(S.pendingDecision).toBeNull();
    expect(enemy.status).toBe("scouted");
    expect(enemy.truceUntil).toBe(S.tick + 24);
    expect(S.warScore[enemy.id]).toBe(0);
    expect(stock("berries")).toBeCloseTo(80, 5);
    expect(stock("wood")).toBeCloseTo(34, 5);
    expect(S.stability).toBeCloseTo(stabBefore - 6, 5);
  });

  it("defeat: без еды, материалов и внешних земель откуп заблокирован (нет бесплатного мира)", () => {
    const enemy = S.world.ents[0];
    enemy.status = "war";
    S.res = {};
    S.map.tiles.forEach((t) => {
      if (Math.abs(t.x - S.map.cx) > 1 || Math.abs(t.y - S.map.cy) > 1)
        t.owned = false;
    });

    triggerEventById("defeat", { eid: enemy.id, en: enemy.name });
    const ev = EVENTS.find((e) => e.id === "defeat");
    expect(S.pendingDecision.vars.canTribute).toBe(false);
    expect(ev.ch[0].disabled(S.pendingDecision.vars)).toBe(true);
  });

  it("defeat: без еды, но с внешней пограничной клеткой забирает землю и −8 ⚖️", () => {
    const enemy = S.world.ents[0];
    enemy.status = "war";
    S.res = { berries: 0 };
    const outer = tileAt(0, 0);
    outer.owned = true;
    rebuildTerritory();

    triggerEventById("defeat", { eid: enemy.id, en: enemy.name });
    expect(S.pendingDecision.vars.takeLand).toBe(true);
    const stabBefore = S.stability;
    resolveChoice(0);

    expect(outer.owned).toBe(false);
    expect(enemy.status).toBe("scouted");
    expect(S.stability).toBeCloseTo(stabBefore - 8, 5);
  });

  it("fire: фиксирует потери шкур и дерева при открытии события", () => {
    S.res = { hides: 10, wood: 20 };
    triggerEventById("fire", {});
    expect(S.pendingDecision.vars.dueHides).toBe(7);
    expect(S.pendingDecision.vars.dueWood).toBe(7);

    // Если игрок попытается спрятать шкуры, вариант блокируется
    S.res.hides = 1;
    expect(
      EVENTS.find((e) => e.id === "fire").ch[1].disabled(
        S.pendingDecision.vars,
      ),
    ).toBe(true);

    S.res.hides = 10;
    resolveChoice(1);
    expect(stock("hides")).toBeCloseTo(3, 5);
    expect(stock("wood")).toBeCloseTo(13, 5);
  });

  it("grumble → rebellion: подавление при ропоте ≥ 2 и согласии < 35 запускает восстание", () => {
    S.stability = 32;
    S.unrest = 1;
    const grumble = EVENTS.find((e) => e.id === "grumble");
    expect(grumble.cond()).toBe(true);

    triggerEventById("grumble", {});
    resolveChoice(1); // «Подавить силой» -> unrest=2, stability=29 (<35)

    expect(S.unrest).toBe(2);
    expect(S.stability).toBe(29);
    expect(S.pendingDecision).not.toBeNull();
    expect(S.pendingDecision.eid).toBe("rebellion");
  });

  it("wolves → wolfInjury: гибель ребёнка учитывается в смертях, а лечение делит опыт между лекарями", () => {
    S.res = { meat: 0, herbs: 6 };
    S.demo.c = 2;
    S.jobs.warrior = 0;
    const deathsBefore = S.stats.deaths;

    triggerEventById("wolves", {});
    resolveChoice(0); // нет воинов -> волки утаскивают ребёнка
    expect(S.demo.c).toBe(1);
    expect(S.stats.deaths).toBe(deathsBefore + 1);

    // Тест цепочки wolfInjury и деления опыта между топ-2 целителями
    const h1 = newPerson({
      name: "Лекарь1",
      sex: "f",
      age: 28,
      job: "healer",
      sk: { heal: 36 },
    });
    const h2 = newPerson({
      name: "Лекарь2",
      sex: "m",
      age: 26,
      job: "healer",
      sk: { heal: 24 },
    });
    const h3 = newPerson({
      name: "Лекарь3",
      sex: "f",
      age: 22,
      job: "healer",
      sk: { heal: 0 },
    });
    const victim = newPerson({
      name: "Раненый",
      sex: "m",
      age: 24,
      health: 50,
    });

    setRng(() => 0.01); // гарантированный успех лечения
    triggerEventById("wolfInjury", { pid: victim.id, dmg: 30 });
    resolveChoice(0);

    expect(stock("herbs")).toBe(4);
    expect(victim.health).toBeGreaterThan(50);
    expect(h1.sk.heal).toBe(39); // +3
    expect(h2.sk.heal).toBe(27); // +3
    expect(h3.sk.heal).toBe(0); // +0 (не размножается на всех)
  });

  it("newwater: захват берега открывает воду и портит отношения с ближайшим соседом", () => {
    S.map.tiles.forEach((t) => {
      t.water = false;
    });
    const farWater = tileAt(0, 0);
    farWater.water = true;
    farWater.owned = false;
    rebuildTerritory();
    expect(T.water).toBe(false);

    const nb = S.world.ents[0];
    nb.mx = 1;
    nb.my = 0;
    S.world.ents = [nb];
    const relBefore = nb.rel;

    triggerEventById("newwater", {});
    resolveChoice(0);

    expect(T.water).toBe(true);
    expect(nb.rel).toBe(relBefore - 25);
  });

  it("dispute: без подходящих кандидатов наказание даёт −2 ⚖️ вместо бесплатного бонуса", () => {
    // Оставим только правителя (нет других взрослых без wrath)
    S.people = S.people.filter((p) => p.id === S.rulerId);
    S.unrest = 1;
    const stabBefore = S.stability;

    triggerEventById("dispute", {});
    resolveChoice(1);

    expect(S.stability).toBe(stabBefore - 2);
    expect(S.unrest).toBe(1);
  });

  it("flintvein: добавляет кремень максимум в 3 клетки суши, а не во всю карту", () => {
    S.map.tiles.forEach((t) => {
      t.owned = true;
      t.water = false;
      t.min.flint = 0;
    });
    rebuildTerritory();

    triggerEventById("flintvein", {});
    resolveChoice(0);

    expect(T.min.flint).toBe(120); // ровно 3 * 40
    expect(stock("flint")).toBe(17); // стартовые 5 + 12
  });
});
