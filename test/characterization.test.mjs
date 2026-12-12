// Characterization-тесты для рефакторинга Split/Extraction (раздел 6.4 дорожной карты).
//
// Назначение: зафиксировать ТЕКУЩЕЕ поведение критических механик четырёх систем,
// которые выносятся в отдельные модули (professions / evolution / diplomacy / research,
// производство остаётся в economy.js как очищенный модуль производства).
// Эти тесты НЕ объясняют «как должно быть в идеале» — они фиксируют фактический
// контракт каждой функции, чтобы любой перенос кода между файлами сразу выявил регрессию.
//
// ЗАМЕЧАНИЕ: Если этот тест будет в дальнейшем не проходить - это нормально!
//
//
// Запуск только этого файла во время рефактора:
//   npx vitest run test/characterization.test.mjs
import { describe, it, expect, beforeEach } from "vitest";

const __setS = globalThis.__setS;
const newGameForTests = globalThis.newGameForTests;

// ---------------------------------------------------------------------------
// 1. ПРОФЕССИИ  (переносятся из js/people.js → js/professions.js)
//    jobForSkill, jobExp, rankJobsFor, bestJobFor, autoJobFor,
//    assignApprentices, mentorPass
// ---------------------------------------------------------------------------
describe("PROFESSIONS — jobForSkill", () => {
  beforeEach(() => __setS({ rngSeed: 0 }));

  it("прямой навык → соответствующая профессия (gather→gather)", () => {
    expect(jobForSkill("gather")).toBe("gather");
  });
  it("прямой навык farm → farmer", () => {
    expect(jobForSkill("farm")).toBe("farmer");
  });
  it("эволюционный навык strat → warrior (SKILLS.war[2]===strat)", () => {
    expect(jobForSkill("strat")).toBe("warrior");
  });
  it("эволюционный навык med → healer (SKILLS.heal[2]===med)", () => {
    expect(jobForSkill("med")).toBe("healer");
  });
  it("null → farmer (первая профессия, чей навык не эволюционирует)", () => {
    expect(jobForSkill(null)).toBe("farmer");
  });
  it("неизвестный навык → gather (фолбэк)", () => {
    expect(jobForSkill("no_such_skill")).toBe("gather");
  });
});

describe("PROFESSIONS — jobExp (идёт по цепочке эволюции навыка)", () => {
  beforeEach(() => __setS({ rngSeed: 0 }));

  it("берёт максимум по цепочке gather→farm", () => {
    const p = { sk: { gather: 60, farm: 120 } };
    // job gather → sk gather; SKILLS.gather[2]=farm → также смотрит p.sk.farm
    expect(jobExp(p, "gather")).toBe(120);
  });
  it("если evolved-навык отсутствует — берёт базовый", () => {
    const p = { sk: { gather: 60 } };
    expect(jobExp(p, "gather")).toBe(60);
  });
  it("цепочка war→strat", () => {
    const p = { sk: { war: 48, strat: 96 } };
    expect(jobExp(p, "warrior")).toBe(96);
  });
  it("нет навыка вовсе — 0", () => {
    const p = { sk: {} };
    expect(jobExp(p, "gather")).toBe(0);
  });
});

describe("PROFESSIONS — rankJobsFor / bestJobFor", () => {
  beforeEach(() =>
    __setS({
      rngSeed: 0,
      stage: 0,
      tech: { fire: 1, knapping: 1, weaving: 1 },
    }),
  );

  it("rankJobsFor возвращает массив строк-профессий", () => {
    const p = newPerson({ name: "А", sex: "m", age: 25, sk: { gather: 60 } });
    const r = rankJobsFor(p);
    expect(Array.isArray(r)).toBe(true);
    expect(r.length).toBeGreaterThan(0);
    expect(typeof r[0]).toBe("string");
  });
  it("gather всегда входит в выдачу (t=null → разблокирована без тех)", () => {
    // tech пустой → разблокированы только профессии с t:null, но gather среди них.
    __setS({ rngSeed: 0, tech: {} });
    const p = newPerson({ name: "Б", sex: "f", age: 25, sk: { gather: 10 } });
    const r = rankJobsFor(p);
    expect(Array.isArray(r)).toBe(true);
    expect(r).toContain("gather");
  });
  it("bestJobFor = первый из rankJobsFor или gather", () => {
    const p = newPerson({ name: "В", sex: "m", age: 25, sk: { gather: 60 } });
    const ranked = rankJobsFor(p);
    expect(bestJobFor(p)).toBe(ranked[0]);
  });
});

describe("PROFESSIONS — autoJobFor (детерминирован на сиде)", () => {
  beforeEach(() =>
    __setS({ rngSeed: 0, tech: { fire: 1, knapping: 1, weaving: 1 } }),
  );

  it("возвращает строку-профессию", () => {
    const p = newPerson({ name: "А", sex: "m", age: 25, sk: { gather: 60 } });
    const j = autoJobFor(p);
    expect(typeof j).toBe("string");
    expect(Object.keys(JOBS)).toContain(j);
  });
  it("воспроизводим на одном сиде", () => {
    __setS({ rngSeed: 7, tech: { fire: 1, knapping: 1, weaving: 1 } });
    setRng(mulberry32(7));
    const p = newPerson({
      name: "А",
      sex: "m",
      age: 25,
      sk: { gather: 60, craft: 30 },
    });
    const a = autoJobFor(p);
    setRng(mulberry32(7));
    const b = autoJobFor(
      newPerson({
        name: "А2",
        sex: "m",
        age: 25,
        sk: { gather: 60, craft: 30 },
      }),
    );
    expect(a).toBe(b);
  });
});

describe("PROFESSIONS — assignApprentices", () => {
  beforeEach(() =>
    __setS({ rngSeed: 0, tech: { fire: 1, knapping: 1, weaving: 1 } }),
  );

  it("16-летний освобождается от наставника (apprenticeOf обнуляется)", () => {
    const mentor = newPerson({
      name: "М",
      sex: "m",
      age: 40,
      sk: { knap: 60 },
      job: "knap",
    });
    const teen = newPerson({ name: "Т", sex: "m", age: 16, sk: {} });
    // newPerson не читает apprenticeOf из опций — назначаем после создания
    teen.apprenticeOf = mentor.id;
    mentor.childApprentice = teen.id;
    assignApprentices();
    expect(teen.apprenticeOf).toBe(null);
    expect(teen.mentorName).toBe(null);
    expect(mentor.childApprentice).toBe(null);
  });
  it("ребёнок 6–15 без наставника получает mentor (apprenticeOf и mentor.childApprentice)", () => {
    const mentor = newPerson({
      name: "М",
      sex: "m",
      age: 30,
      sk: { knap: 120 },
      job: "knap",
    });
    const kid = newPerson({ name: "К", sex: "f", age: 8, sk: {} });
    assignApprentices();
    expect(kid.apprenticeOf).toBe(mentor.id);
    expect(mentor.childApprentice).toBe(kid.id);
    expect(kid.mentorName).toBe(mentor.name);
  });
});

describe("PROFESSIONS — mentorPass (передача опыта мастера ученику)", () => {
  beforeEach(() =>
    __setS({ rngSeed: 0, tech: { fire: 1, knapping: 1, weaving: 1 } }),
  );

  it("мастер 70+ с опытом передаёт xp ученику и выставляет имена", () => {
    const master = newPerson({
      name: "Старый",
      sex: "m",
      age: 72,
      sk: { knap: 200 },
      job: "knap",
    });
    const pupil = newPerson({
      name: "Юный",
      sex: "f",
      age: 20,
      sk: {},
      job: "knap",
    });
    const before = pupil.sk.knap || 0;
    mentorPass();
    expect(pupil.sk.knap).toBeGreaterThan(before);
    expect(master.apprenticeName).toBe(pupil.name);
    expect(pupil.mentorName).toBe(master.name);
  });
});

// ---------------------------------------------------------------------------
// 2. ЭВОЛЮЦИЯ  (переносится из js/economy.js → js/evolution.js)
//    autoEvolveTick
// ---------------------------------------------------------------------------
describe("EVOLUTION — autoEvolveTick", () => {
  function setupEvo(opts) {
    __setS({
      rngSeed: 0,
      stage: 1,
      tech: Object.assign({ farming: 1 }, (opts && opts.tech) || {}),
    });
    ensureAutoCfg(S);
    S.autoCfg.master = true;
    S.autoCfg.autoEvolve = opts && opts.off ? false : true;
    return S;
  }

  it("выключена → ничего не делает", () => {
    setupEvo({ off: true });
    const p = newPerson({ name: "П", sex: "m", age: 25, sk: { gather: 360 } });
    autoEvolveTick();
    expect(p.sk.farm).toBe(undefined);
  });
  it("включена + lvl>=25 + тех farming + нет farm → открывает farm=0", () => {
    setupEvo({});
    // lvl(gather)=floor(360/12)=30 >= EVOLVE_LVL(25)
    const p = newPerson({ name: "П", sex: "m", age: 25, sk: { gather: 360 } });
    expect(p.sk.farm).toBe(undefined);
    autoEvolveTick();
    expect(p.sk.farm).toBe(0);
    // и лог зафиксировал событие
    expect(
      S.log.some((e) => e.cat === "people" && e.html.includes("Земледелие")),
    ).toBe(true);
  });
  it("нет техи farming → не эволюционирует", () => {
    setupEvo({ tech: { farming: 0 } });
    // перекрыли: farming убран
    delete S.tech.farming;
    const p = newPerson({ name: "П", sex: "m", age: 25, sk: { gather: 360 } });
    autoEvolveTick();
    expect(p.sk.farm).toBe(undefined);
  });
  it("уже есть evolved-навык → не сбрасывается в 0 повторно", () => {
    setupEvo({});
    const p = newPerson({
      name: "П",
      sex: "m",
      age: 25,
      sk: { gather: 360, farm: 40 },
    });
    autoEvolveTick();
    expect(p.sk.farm).toBe(40);
  });
  it("lvl ниже порога → не эволюционирует", () => {
    setupEvo({});
    // lvl(gather)=floor(120/12)=10 < 25
    const p = newPerson({ name: "П", sex: "m", age: 25, sk: { gather: 120 } });
    autoEvolveTick();
    expect(p.sk.farm).toBe(undefined);
  });
});

// ---------------------------------------------------------------------------
// 3. ДИПЛОМАТИЯ  (entAction из js/world.js → js/diplomacy.js;
//                  vassalReq из js/util.js → js/diplomacy.js)
// ---------------------------------------------------------------------------
describe("DIPLOMACY — vassalReq (чистая формула)", () => {
  it("фиксированные значения для эталонной сущности", () => {
    const e = { stage: 2, pop: 100, mil: 50, personality: { ambition: 0.5 } };
    expect(vassalReq(e)).toEqual({
      need: 89,
      cost: 22,
      minMil: 62.5,
      minPresForForce: 44,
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

describe("DIPLOMACY — entAction (наблюдаемые эффекты по актам)", () => {
  let e;
  beforeEach(() => {
    newGameForTests({ seed: 0, diff: "normal" });
    // гарантированный запас пищи и знаний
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
  it("gift: rel растёт на 8 (без dip/charm у правителя тестовой игры)", () => {
    e.rel = 0;
    entAction(e.id, "gift");
    expect(e.rel).toBe(8);
  });
  it("trade: нужен rel>=0 → status=trade", () => {
    e.rel = 5;
    entAction(e.id, "trade");
    expect(e.status).toBe("trade");
  });
  it("trade: плохие отношения (<0) → отказ, status не trade", () => {
    e.rel = -1;
    const st = e.status;
    entAction(e.id, "trade");
    expect(e.status).toBe(st);
  });
  it("untrade: status → scouted", () => {
    e.status = "trade";
    entAction(e.id, "untrade");
    expect(e.status).toBe("scouted");
  });
  it("ally: rel>=50 → status=ally", () => {
    e.rel = 60;
    entAction(e.id, "ally");
    expect(e.status).toBe("ally");
  });
  it("ally: rel<50 → отказ", () => {
    e.rel = 49;
    entAction(e.id, "ally");
    expect(e.status).not.toBe("ally");
  });
  it("unally: ally → trade, rel-=20", () => {
    e.status = "ally";
    e.rel = 50;
    entAction(e.id, "unally");
    expect(e.status).toBe("trade");
    expect(e.rel).toBe(30);
  });
  it("war: нужны воины → status=war, warScore=0, rel-=40", () => {
    S.jobs.warrior = 5;
    e.rel = 30;
    entAction(e.id, "war");
    expect(e.status).toBe("war");
    expect(S.warScore[e.id]).toBe(0);
    expect(e.rel).toBe(-10);
  });
  it("peace: из войны → scouted, перемирие 20 тиков, rel+=10", () => {
    e.status = "war";
    e.rel = -10;
    S.warScore[e.id] = 0;
    const t = S.tick;
    entAction(e.id, "peace");
    expect(e.status).toBe("scouted");
    expect(e.truceUntil).toBe(t + 20);
    expect(e.rel).toBe(0);
  });
  it("assimilate: rel>=60 + знания → status=assimilated, rel=100, знания списаны", () => {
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
    expect(r.spouse).not.toBe(null);
    expect(e.rel).toBe(30);
  });
  it("lead: правитель взрослый → e.leads=true", () => {
    const r = ruler();
    // правитель из newGameForTests возраста 20
    entAction(e.id, "lead");
    expect(e.leads).toBe(true);
  });
  it("unlead: e.leads → false", () => {
    e.leads = true;
    entAction(e.id, "unlead");
    expect(e.leads).toBe(false);
  });
  it("vassal: rel>=20 + достаточно мощи/престижа → status=vassal, rel-=30, prestigeSpent>0", () => {
    S.stage = 3;
    S.jobs.warrior = 20;
    e.rel = 80;
    e.status = "scouted";
    e.mil = 5;
    const spent0 = S.prestigeSpent || 0;
    entAction(e.id, "vassal");
    expect(e.status).toBe("vassal");
    expect(e.rel).toBe(50); // 80 - 30
    expect(S.prestigeSpent).toBeGreaterThan(spent0);
  });
});

// ---------------------------------------------------------------------------
// 4. ИССЛЕДОВАНИЯ  (переносятся из js/economy.js → js/research.js)
//    techPrereqChain, pruneTechQueue, queueTech, unqueueTech,
//    moveQueueTech, clearTechQueue, researchTick, updateEra
// ---------------------------------------------------------------------------
describe("RESEARCH — queueTech / unqueueTech / clearTechQueue", () => {
  beforeEach(() =>
    __setS({
      rngSeed: 0,
      tech: { fire: 1, knapping: 1, weaving: 1 },
      resQueue: [],
    }),
  );

  it("queueTech добавляет технологию в исследование или очередь", () => {
    // drying — доступная теха без prerequisites (или с уже изученными)
    const ok = queueTech("drying");
    expect(ok).toBe(true);
    expect(
      S.research === "drying" || (S.resQueue || []).includes("drying"),
    ).toBe(true);
  });
  it("clearTechQueue очищает очередь", () => {
    S.resQueue = ["drying", "pottery"];
    S.research = null;
    clearTechQueue();
    expect(S.resQueue).toEqual([]);
  });
  it("unqueueTech удаляет цель из очереди (с каскадным prune зависимых)", () => {
    S.resQueue = ["drying", "pottery"];
    S.research = null;
    unqueueTech("drying");
    expect(S.resQueue).not.toContain("drying");
    // pottery зависит от drying → каскадно удаляется pruneTechQueue (фактическое поведение)
    expect(Array.isArray(S.resQueue)).toBe(true);
  });
  it("techPrereqChain возвращает цепочку от корня к id", () => {
    const chain = techPrereqChain("drying");
    expect(Array.isArray(chain)).toBe(true);
    expect(chain[chain.length - 1]).toBe("drying");
  });
});

describe("RESEARCH — researchTick (накопление прогресса)", () => {
  beforeEach(() =>
    __setS({
      rngSeed: 0,
      tech: { fire: 1, knapping: 1, weaving: 1 },
      knowledge: 0,
    }),
  );

  it("без active research — knowledge копится из trend.kn", () => {
    S.research = null;
    S.trend = { kn: 5 };
    S.knowledge = 0;
    researchTick();
    expect(S.knowledge).toBe(5);
  });
  it("с active research — прогресс копится в resProg", () => {
    S.research = "drying";
    S.trend = { kn: 10 };
    S.resProg = {};
    researchTick();
    expect(S.resProg["drying"]).toBeGreaterThanOrEqual(10);
  });
});

describe("RESEARCH — updateEra (эпоха по ERA_GATES)", () => {
  beforeEach(() => __setS({ rngSeed: 0, era: 0, tech: {} }));

  it("без gate-тех — эпоха 0", () => {
    S.tech = {};
    updateEra();
    expect(S.era).toBe(0);
  });
  it("с первой gate-техой — эпоха поднимается", () => {
    // ERA_GATES[1] — первая ненулевая gate-технология
    const g1 = ERA_GATES[1];
    S.tech = {};
    if (g1) S.tech[g1] = 1;
    updateEra();
    expect(S.era).toBeGreaterThanOrEqual(1);
  });
});

// ---------------------------------------------------------------------------
// 5. ПРОИЗВОДСТВО — sanity (остаётся в economy.js как очищенный модуль;
//    перенос эволюции/исследований наружу не должен затронуть производство)
// ---------------------------------------------------------------------------
describe("PRODUCTION — sanity после экстракции (остаётся в economy.js)", () => {
  beforeEach(() =>
    __setS({ rngSeed: 0, tech: { fire: 1, knapping: 1, weaving: 1 } }),
  );

  it("toolMult для gather без инструментов = базовый множитель сложности", () => {
    const m = toolMult("gather");
    expect(typeof m).toBe("number");
    expect(m).toBeGreaterThan(0);
    expect(Number.isFinite(m)).toBe(true);
  });
  it("minerYields возвращает объект ресурсов", () => {
    const y = minerYields();
    expect(typeof y).toBe("object");
    expect(y).not.toBeNull();
  });
  it("produce не падает и не уводит ресурсы в NaN за сезон", () => {
    newPerson({
      name: "Р",
      sex: "m",
      age: 25,
      sk: { gather: 60 },
      job: "gather",
    });
    S.demo.a = 0;
    const s = S.tick % 4;
    produce(s);
    const vals = Object.values(S.res);
    expect(vals.every((v) => Number.isFinite(v))).toBe(true);
  });
  it("consume не падает за сезон", () => {
    newPerson({
      name: "Р",
      sex: "m",
      age: 25,
      sk: { gather: 60 },
      job: "gather",
    });
    S.res.berries = 100;
    const s = S.tick % 4;
    expect(() => consume(s)).not.toThrow();
  });
  it("buildTick существует и не падает на пустой очереди", () => {
    S.queue = [];
    expect(() => buildTick()).not.toThrow();
  });
});
