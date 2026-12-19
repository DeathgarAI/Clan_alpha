/* test/marry_guard.test.mjs
 *
 * Регресс: эксплойт «сватовство в чужих родах».
 *
 * До фикса: во вкладке «Род» инспектор СТОРОННЕГО рода показывал кнопку
 * «💞 Найти пару» для любого холостого члена, и игрок мог найти супруга
 * чужому человеку (в т.ч. за еду правящего рода: свадьба с соседом,
 * «путник со стороны» — новый именной в ЧУЖОЙ род). Сами функции брака
 * (marryWithLocal / marryWithOutside / entMarryForPerson) никого не
 * проверяли — проходил и прямой вызов.
 *
 * После фикса: инициировать сватовство можно только для «своих» —
 * членов правящего рода и безродных (критерий isPlayerControlled).
 * Кандидаты в пару из других родов по-прежнему допустимы — это штатная
 * механика «союза родов» (+3 репутации обоим родам).
 *
 * Запуск: npx vitest run test/marry_guard.test.mjs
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
  __setS,
} from "./helpers.js";
import {
  S, byId, foodUnits,
} from "../js/state.js";
import {
  mulberry32, setRng,
} from "../js/core/rng.js";
import {
  isPlayerControlled,
} from "../js/util.js";
import {
  marryWithLocal, marryWithOutside, newPerson,
} from "../js/people.js";
import {
  entMarryForPerson,
} from "../js/diplomacy.js";

import { describe, it, expect, beforeEach } from "vitest";



function makeDyn(id, name) {
  return {
    id,
    name,
    epi: name,
    founder: "Основатель",
    sk: "gather",
    spec: "gather",
    specWeight: 0.5,
    rep: 12,
    color: "#c0a",
    motto: "«Дело живёт в потомках»",
    born: 1,
    cadet: false,
    parent: null,
    alive: true,
    demo: { a: 0, c: 0, e: 0 },
    jobs: {},
    skillPool: {},
    relToRuler: 0,
    lent: { ruler: 0 },
    strategy: "balanced",
    taxRate: 0,
  };
}

function setUpRulingAndForeign() {
  S.dyn = [makeDyn(1, "Род Свой"), makeDyn(2, "Род Чужой")];
  const rul = newPerson({ name: "Правитель", sex: "m", age: 40, dyn: 1 });
  S.rulerId = rul.id;
  return rul;
}

describe("эксплойт «найти пару» в чужом роде — блокировка", () => {
  beforeEach(() => {
    __setS({ tick: 0 });
    setRng(mulberry32(11));
  });

  it("isPlayerControlled: свои = правящий род + безродные; чужой род = нет", () => {
    setUpRulingAndForeign();
    const own = newPerson({ name: "Свой", sex: "m", age: 30, dyn: 1 });
    const noRod = newPerson({ name: "Безродный", sex: "m", age: 30 });
    const foreign = newPerson({ name: "Чужой", sex: "m", age: 30, dyn: 2 });
    expect(isPlayerControlled(own)).toBe(true);
    expect(isPlayerControlled(noRod)).toBe(true);
    expect(isPlayerControlled(foreign)).toBe(false);
  });

  it("marryWithLocal: чужого сватать нельзя даже прямым вызовом", () => {
    setUpRulingAndForeign();
    const foreign = newPerson({ name: "Чужая", sex: "f", age: 25, dyn: 2 });
    const cand = newPerson({ name: "Жених", sex: "m", age: 27 });
    const res = marryWithLocal(foreign, cand);
    expect(res.ok).toBe(false);
    expect(/только для своего рода/.test(res.why || "")).toBe(true);
    expect(foreign.spouse).toBeNull();
    expect(cand.spouse).toBeNull();
  });

  it("marryWithLocal: своего по-прежнему можно (в т.ч. с кандидатом из чужого рода — союз родов)", () => {
    setUpRulingAndForeign();
    const own = newPerson({ name: "Свой", sex: "m", age: 25, dyn: 1 });
    const foreignCand = newPerson({ name: "Чужая", sex: "f", age: 23, dyn: 2 });
    const res = marryWithLocal(own, foreignCand);
    expect(res.ok).toBe(true);
    expect(own.spouse).toBe(foreignCand.id);
    expect(foreignCand.spouse).toBe(own.id);
    // союз родов: +3 репутации обоим
    const d1 = S.dyn.find((d) => d.id === 1);
    const d2 = S.dyn.find((d) => d.id === 2);
    expect(d1.rep).toBe(15);
    expect(d2.rep).toBe(15);
  });

  it("marryWithOutside: чужому «позвать путника» нельзя; своему — можно, путник входит в СВОЙ род", () => {
    setUpRulingAndForeign();
    S.res.berries = 5000;
    const foreign = newPerson({ name: "Чужой", sex: "m", age: 25, dyn: 2 });
    const cnt = S.people.length;
    const r1 = marryWithOutside(foreign);
    expect(r1.ok).toBe(false);
    expect(/только для своего рода/.test(r1.why || "")).toBe(true);
    expect(S.people.length).toBe(cnt); // никого не призвали

    const own = newPerson({ name: "Свой", sex: "m", age: 25, dyn: 1 });
    const r2 = marryWithOutside(own);
    expect(r2.ok).toBe(true);
    expect(own.spouse).toBeTruthy();
    expect(byId(own.spouse).dyn).toBe(1); // путник вошёл в род жениха
  });

  it("entMarryForPerson: династический брак чужого — отказ, еда не списана, отношения не тронуты", () => {
    setUpRulingAndForeign();
    const e = {
      id: 900,
      name: "Долина Туманов",
      stage: 1,
      pop: 40,
      mil: 10,
      status: "scouted",
      rel: 20,
    };
    S.world.ents = [e];
    S.res.berries = 5000;
    const foodBefore = foodUnits();
    const foreign = newPerson({ name: "Чужая", sex: "f", age: 25, dyn: 2 });
    let why = "";
    const ok = entMarryForPerson(e, foreign, (m) => {
      why = m;
      return false;
    });
    expect(ok).toBe(false);
    expect(/только для своего рода/.test(why)).toBe(true);
    expect(foreign.spouse).toBeNull();
    expect(e.rel).toBe(20);
    expect(e.marriedInto).toBeFalsy();
    expect(foodUnits()).toBeCloseTo(foodBefore, 6);
  });

  it("entMarryForPerson: для своего — работает как раньше (+20 к отношениям)", () => {
    setUpRulingAndForeign();
    const e = {
      id: 901,
      name: "Озёрный край",
      stage: 1,
      pop: 40,
      mil: 10,
      status: "scouted",
      rel: 20,
    };
    S.world.ents = [e];
    S.res.berries = 5000;
    const own = newPerson({ name: "Свой", sex: "m", age: 25, dyn: 1 });
    const ok = entMarryForPerson(e, own, (m) => {
      throw new Error("не ожидали отказа: " + m);
    });
    expect(ok).toBe(true);
    expect(own.spouse).toBeTruthy();
    expect(e.rel).toBe(40);
    expect(e.marriedInto).toBe(true);
    expect(byId(own.spouse).dyn).toBe(1);
  });
});
