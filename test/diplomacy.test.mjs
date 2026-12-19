/* Тесты js/diplomacy.js — требования вассалитета и дипломатические действия.
 *
 * Запуск: npx vitest run test/diplomacy.test.mjs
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
  S, foodUnits, ruler,
} from "../js/state.js";
import {
  entAction, vassalReq,
} from "../js/diplomacy.js";

import { describe, it, expect, beforeEach } from "vitest";



describe("DIPLOMACY — vassalReq", () => {
  beforeEach(() => newGameForTests({ seed: 0, diff: "normal" }));
  it("фиксированные значения для эталонной сущности", () => {
    const e = { stage: 2, pop: 100, mil: 50, personality: { ambition: 0.5 } };
    // Формула перебалансирована: cost=max(6,round(need*0.3)),
    // minPresForForce=round(need*0.6), need масштабируется от clamped-мощи
    // игрока (myPop=max(10,realmPop)=10, myMil=max(1,militaryPower)=1 при
    // свежей игре): need=round((67.5+250+1000)*1.0)=1318.
    expect(vassalReq(e)).toEqual({
      need: 1318,
      cost: 395,
      minMil: 62.5,
      minPresForForce: 791,
    });
  });

  it("возвращает все четыре поля", () => {
    const e = { stage: 0, pop: 10, mil: 1, personality: { ambition: 0 } };
    const r = vassalReq(e);
    expect(r).toHaveProperty("need");
    expect(r).toHaveProperty("cost");
    expect(r).toHaveProperty("minMil");
    expect(r).toHaveProperty("minPresForForce");
  });

  it("без personality — амбиция считается 0.5", () => {
    const e = { stage: 0, pop: 10, mil: 1 };
    const withP = vassalReq({
      stage: 0,
      pop: 10,
      mil: 1,
      personality: { ambition: 0.5 },
    });
    expect(vassalReq(e)).toEqual(withP);
  });
});

describe("DIPLOMACY — entAction", () => {
  let e;
  beforeEach(() => {
    newGameForTests({ seed: 0, diff: "normal" });
    S.res.berries = 5000;
    S.knowledge = 200;
    e = {
      id: 999,
      name: "Соседи",
      stage: 0,
      pop: 50,
      mil: 5,
      rel: 0,
      status: "scouted",
      biome: { water: true },
      spec: "berries",
      food: 100,
      personality: { ambition: 0.5 },
      leads: false,
    };
    S.world.ents.push(e);
    S.ui.selEnt = null;
  });

  it("scout: status=scouted, +2 знания, пища списана", () => {
    const kn0 = S.knowledge;
    const f0 = foodUnits();
    entAction(e.id, "scout");
    expect(e.status).toBe("scouted");
    expect(S.knowledge).toBe(kn0 + 2);
    expect(foodUnits()).toBeLessThan(f0);
  });

  it("gift: rel растёт на 8 (без dip/charm у правителя)", () => {
    e.rel = 0;
    entAction(e.id, "gift");
    expect(e.rel).toBe(8);
  });

  it("trade: нужен rel>=10 → status=trade, при <10 — отказ", () => {
    e.rel = -1;
    entAction(e.id, "trade");
    expect(e.status).toBe("scouted");

    e.rel = 5;
    entAction(e.id, "trade");
    expect(e.status).toBe("scouted"); // rel < 10 — отказ

    e.rel = 15;
    entAction(e.id, "trade");
    expect(e.status).toBe("trade");
  });

  it("untrade: status → scouted", () => {
    e.status = "trade";
    entAction(e.id, "untrade");
    expect(e.status).toBe("scouted");
  });

  it("ally / unally: порог rel>=50 и выход из союза с −20 к отн.", () => {
    e.rel = 49;
    entAction(e.id, "ally");
    expect(e.status).not.toBe("ally");

    e.rel = 60;
    entAction(e.id, "ally");
    expect(e.status).toBe("ally");

    entAction(e.id, "unally");
    expect(e.status).toBe("trade");
    expect(e.rel).toBe(40);
  });

  it("war / peace: сразу после начала войны мир отвергается; при счёте ≥ 20 — перемирие на 20 тиков", () => {
    S.jobs.warrior = 5;
    e.rel = 30;
    entAction(e.id, "war");
    expect(e.status).toBe("war");
    expect(S.warScore[e.id]).toBe(0);
    expect(e.rel).toBe(-10);

    const t = S.tick;
    entAction(e.id, "peace");
    expect(e.status).toBe("war");
    S.warScore[e.id] = 20;
    entAction(e.id, "peace");
    expect(e.status).toBe("scouted");
    expect(e.truceUntil).toBe(t + 20);
    expect(e.rel).toBe(0);
  });

  it("assimilate: rel>=60 + знания → status=assimilated, rel=100", () => {
    // Ассимиляция требует e.stage<=S.stage, e.pop<=realmPop()*popMult и
    // prestige()>=(e.stage+1)*20. Свежая игра (pop 2, prestige ~3.6) не проходит
    // эти гарды — поднимаем державу.
    S.stage = 1; // prestige ≥ 25 > minPres 20
    S.demo.a = 100; // realmPop 102, *1.15=117 > e.pop 50
    e.rel = 80;
    const kn0 = S.knowledge;
    entAction(e.id, "assimilate");
    expect(e.status).toBe("assimilated");
    expect(e.rel).toBe(100);
    expect(S.knowledge).toBe(kn0 - 15);
  });

  it("marry: правитель холост + пища → создаётся супруг, rel+=20", () => {
    const r = ruler();
    r.spouse = null;
    e.rel = 10;
    const pop0 = S.people.length;
    entAction(e.id, "marry");
    expect(S.people.length).toBe(pop0 + 1);
    expect(r.spouse).not.toBeNull();
    expect(e.rel).toBe(30);
  });

  it("lead / unlead: правитель возглавляет поход и возвращается", () => {
    entAction(e.id, "lead");
    expect(e.leads).toBe(true);
    entAction(e.id, "unlead");
    expect(e.leads).toBe(false);
  });

  it("vassal: rel>=20 + достаточно мощи/престижа → status=vassal, rel-=30, prestigeSpent>0", () => {
    S.stage = 3;
    S.demo.a = 100; // realmPop 102, *1.3=132.6 > e.pop 50 — иначе гард населения режет заявку
    S.jobs.warrior = 20;
    e.rel = 80;
    e.status = "scouted";
    e.mil = 5;
    const spent0 = S.prestigeSpent || 0;
    entAction(e.id, "vassal");
    expect(e.status).toBe("vassal");
    expect(e.rel).toBe(50);
    expect(S.prestigeSpent).toBeGreaterThan(spent0);
  });
});
