/* Тесты js/data.js — консистентность данных мира.
 * Покрываем: smult, целостность ссылок между RES/RECIPES/BUILDINGS/TECHS,
 * пищевые цепочки, тех-зависимости.
 *
 * Запуск: npx vitest run test/data.test.mjs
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
  AI_PATH, BUILDINGS, DIFF, ERA_GATES, FOOD_ORDER, JOBS,
  RECIPES, RES, SKILLS, STAGES, TECHS, smult,
} from "../js/data.js";

import { describe, it, expect } from "vitest";

describe("smult — сезонный множитель", () => {
  // function smult(s,arr){return arr[s]}
  it("s=0 (Весна) → arr[0]", () => {
    expect(smult(0, [1, 1.15, 1.25, 0.45])).toBe(1);
  });
  it("s=1 (Лето) → arr[1]", () => {
    expect(smult(1, [1, 1.15, 1.25, 0.45])).toBe(1.15);
  });
  it("s=2 (Осень) → arr[2]", () => {
    expect(smult(2, [1, 1.15, 1.25, 0.45])).toBe(1.25);
  });
  it("s=3 (Зима) → arr[3]", () => {
    expect(smult(3, [1, 1.15, 1.25, 0.45])).toBe(0.45);
  });
  it("edge: выход за границы — undefined", () => {
    expect(smult(4, [1, 2, 3, 4])).toBeUndefined();
    expect(smult(-1, [1, 2, 3, 4])).toBeUndefined();
  });
});

describe("RES — структура ресурсов", () => {
  it("каждый ресурс — массив из 6 элементов", () => {
    for (const id in RES) {
      expect(Array.isArray(RES[id])).toBe(true);
      expect(RES[id].length).toBe(6);
    }
  });
  it("FOOD_ORDER состоит только из ресурсов типа food", () => {
    FOOD_ORDER.forEach((id) => {
      expect(RES[id][2]).toBe("food");
    });
  });
  it("у пищевых ресурсов питательность RES[id][4] > 0", () => {
    for (const id in RES) {
      if (RES[id][2] === "food") {
        expect(RES[id][4]).toBeGreaterThan(0);
      }
    }
  });
  it("ресурсы-инструменты/материалы имеют питательность 0", () => {
    for (const id in RES) {
      if (
        RES[id][2] === "mat" ||
        RES[id][2] === "tool" ||
        RES[id][2] === "weapon" ||
        RES[id][2] === "mach"
      ) {
        expect(RES[id][4]).toBe(0);
      }
    }
  });
});

describe("RECIPES — рецепты крафта", () => {
  it("каждый рецепт имеет o, q, in, t", () => {
    RECIPES.forEach((r) => {
      expect(typeof r.o).toBe("string");
      expect(typeof r.q).toBe("number");
      expect(typeof r.in).toBe("object");
      expect(r.t === null || typeof r.t === "string").toBe(true);
    });
  });
  it("выходной ресурс существует в RES", () => {
    RECIPES.forEach((r) => {
      expect(RES[r.o]).toBeDefined();
    });
  });
  it("все входные ресурсы существуют в RES", () => {
    RECIPES.forEach((r) => {
      for (const k in r.in) {
        expect(RES[k]).toBeDefined();
      }
    });
  });
  it("количество выхода q > 0", () => {
    RECIPES.forEach((r) => {
      expect(r.q).toBeGreaterThan(0);
    });
  });
  it("если есть tech-требование — оно существует в TECHS", () => {
    const techIds = new Set(TECHS.map((t) => t[0]));
    RECIPES.forEach((r) => {
      if (r.t !== null) {
        expect(techIds.has(r.t)).toBe(true);
      }
    });
  });
  it("если есть need — это здание из BUILDINGS", () => {
    RECIPES.forEach((r) => {
      if (r.need) {
        expect(BUILDINGS[r.need]).toBeDefined();
      }
    });
  });
});

describe("BUILDINGS — здания", () => {
  it("каждое здание имеет cost, time, max", () => {
    for (const id in BUILDINGS) {
      const b = BUILDINGS[id];
      expect(typeof b.cost).toBe("object");
      expect(typeof b.time).toBe("number");
      expect(typeof b.max).toBe("number");
      expect(typeof b.n).toBe("string");
    }
  });
  it("cost состоит из существующих ресурсов", () => {
    for (const id in BUILDINGS) {
      for (const k in BUILDINGS[id].cost) {
        expect(RES[k]).toBeDefined();
      }
    }
  });
  it("tech-требование существует в TECHS или null", () => {
    const techIds = new Set(TECHS.map((t) => t[0]));
    for (const id in BUILDINGS) {
      const t = BUILDINGS[id].t;
      expect(t === null || techIds.has(t)).toBe(true);
    }
  });
  it("максимальное количество > 0", () => {
    for (const id in BUILDINGS) {
      expect(BUILDINGS[id].max).toBeGreaterThan(0);
    }
  });
});

describe("TECHS — технологии", () => {
  it("каждая технология — массив из 6 элементов [id, name, era, cost, dep, desc]", () => {
    TECHS.forEach((t) => {
      expect(Array.isArray(t)).toBe(true);
      expect(t.length).toBe(6);
      expect(typeof t[0]).toBe("string"); // id
      expect(typeof t[1]).toBe("string"); // name
      expect(typeof t[2]).toBe("number"); // era
      expect(typeof t[3]).toBe("number"); // cost
      expect(t[4] === null || typeof t[4] === "string").toBe(true); // dep
      expect(typeof t[5]).toBe("string"); // desc
    });
  });
  it("id уникальны", () => {
    const ids = TECHS.map((t) => t[0]);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it("era в диапазоне [0, 11]", () => {
    TECHS.forEach((t) => {
      expect(t[2]).toBeGreaterThanOrEqual(0);
      expect(t[2]).toBeLessThanOrEqual(11);
    });
  });
  it("cost >= 0 для всех технологий (3 базовых имеют cost=0)", () => {
    // fire, knapping, weaving — стартовые техники с cost=0
    const zeroCost = TECHS.filter((t) => t[3] === 0).map((t) => t[0]);
    expect(zeroCost).toEqual(["fire", "knapping", "weaving"]);
    TECHS.forEach((t) => {
      expect(t[3]).toBeGreaterThanOrEqual(0);
    });
  });
  it("зависимость t[4] либо null, либо существует в TECHS", () => {
    const ids = new Set(TECHS.map((t) => t[0]));
    TECHS.forEach((t) => {
      if (t[4] !== null) {
        expect(ids.has(t[4])).toBe(true);
      }
    });
  });
});

describe("ERA_GATES — переходы между эпохами", () => {
  it("12 элементов (null + 11 эпох)", () => {
    expect(ERA_GATES.length).toBe(12);
  });
  it("первый элемент null (эпоха 0 не требует gate)", () => {
    expect(ERA_GATES[0]).toBeNull();
  });
  it("каждый gate — существующая технология", () => {
    const ids = new Set(TECHS.map((t) => t[0]));
    ERA_GATES.forEach((g, i) => {
      if (i === 0) return;
      expect(ids.has(g)).toBe(true);
    });
  });
});

describe("STAGES — стадии развития", () => {
  it("11 элементов", () => {
    expect(STAGES.length).toBe(11);
  });
  it("каждый — массив из 3 элементов [название, титул, иконка]", () => {
    STAGES.forEach((s) => {
      expect(Array.isArray(s)).toBe(true);
      expect(s.length).toBe(3);
    });
  });
});

describe("DIFF — уровни сложности", () => {
  it("три сложности: soft, normal, hard", () => {
    expect(DIFF.soft).toBeDefined();
    expect(DIFF.normal).toBeDefined();
    expect(DIFF.hard).toBeDefined();
  });
  it("каждая сложность имеет mort, kn, food, aggr", () => {
    for (const d in DIFF) {
      expect(DIFF[d].mort).toBeDefined();
      expect(DIFF[d].kn).toBeDefined();
      expect(DIFF[d].food).toBeDefined();
      expect(DIFF[d].aggr).toBeDefined();
    }
  });
  it("hard сложнее soft: mort выше, food ниже, aggr выше", () => {
    expect(DIFF.hard.mort).toBeGreaterThan(DIFF.soft.mort);
    expect(DIFF.hard.food).toBeLessThan(DIFF.soft.food);
    expect(DIFF.hard.aggr).toBeGreaterThan(DIFF.soft.aggr);
  });
});

describe("JOBS — профессии", () => {
  it("каждая работа имеет n, i, sk, t, y", () => {
    for (const id in JOBS) {
      const j = JOBS[id];
      expect(typeof j.n).toBe("string");
      expect(typeof j.i).toBe("string");
      expect(typeof j.sk).toBe("string");
      expect(j.t === null || typeof j.t === "string").toBe(true);
      expect(typeof j.y).toBe("function");
    }
  });
  it("каждый навык работы существует в SKILLS", () => {
    for (const id in JOBS) {
      expect(SKILLS[JOBS[id].sk]).toBeDefined();
    }
  });
  it("tech-требование работы существует в TECHS", () => {
    const ids = new Set(TECHS.map((t) => t[0]));
    for (const id in JOBS) {
      const t = JOBS[id].t;
      if (t !== null) expect(ids.has(t)).toBe(true);
    }
  });
  it("y(s) возвращает объект с ресурсами", () => {
    for (const id in JOBS) {
      const y = JOBS[id].y(0);
      expect(typeof y).toBe("object");
      for (const r in y) {
        expect(RES[r]).toBeDefined();
      }
    }
  });
});

describe("AI_PATH — путь развития ИИ", () => {
  it("непустой массив", () => {
    expect(Array.isArray(AI_PATH)).toBe(true);
    expect(AI_PATH.length).toBeGreaterThan(0);
  });
  it("содержит только id технологий с era >= 0 и cost > 0", () => {
    // AI_PATH = TECHS.filter(t => t[3] > 0) — все техи с ненулевой ценой,
    // включая 5 техов с era=0 (drying, sewing, traps, dog, pottery).
    const techMap = new Map(TECHS.map((t) => [t[0], t]));
    AI_PATH.forEach((id) => {
      expect(techMap.has(id)).toBe(true);
      expect(techMap.get(id)[2]).toBeGreaterThanOrEqual(0);
      expect(techMap.get(id)[3]).toBeGreaterThan(0);
    });
  });
});
