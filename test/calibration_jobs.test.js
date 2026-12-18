import { vi } from "vitest";
vi.mock("../js/ai_diplomacy.js", () => import("./stubs/ai_diplomacy.js"));
vi.mock("../js/events_era2.js", () => import("./stubs/events_era2.js"));
vi.mock("../js/events_era3.js", () => import("./stubs/events_era3.js"));
vi.mock("../js/events_era4.js", () => import("./stubs/events_era4.js"));
vi.mock("../js/events_era5.js", () => import("./stubs/events_era5.js"));
vi.mock("../js/events_surplus.js", () => import("./stubs/events_surplus.js"));
vi.mock("../js/main.js", () => import("./stubs/main.js"));
vi.mock("../js/mapView.js", () => import("./stubs/mapView.js"));
vi.mock("../js/modals.js", () => import("./stubs/modals.js"));
vi.mock("../js/ui.js", () => import("./stubs/ui.js"));

import {
  BUILDINGS, JOB_TREE, TECHS,
} from "../js/data.js";
import {
  S, age, alive, bcount, byId, canPay,
  has, housingCap, invalidateDynIndex, isPlayerControlled, jobReady, lvl,
  mulberry32, namedWorkers, pay, popTotal, setRng, setS,
  workersOf,
} from "../js/util.js";
import {
  genMap, rebuildTerritory,
} from "../js/map.js";
import {
  crown, heirCandidates, newPerson,
} from "../js/people.js";
import {
  bestJobFor, canPersonTakeJob,
} from "../js/professions.js";
import {
  execCraftPlan, planCostCraft,
} from "../js/economy.js";
import {
  queueTech,
} from "../js/research.js";
import {
  genRegion,
} from "../js/world.js";
import {
  AUTO_DEFAULTS, applyAutoPreset, ensureAutoCfg,
} from "../js/automation.js";
import {
  EVENTS,
} from "../js/events_data.js";
import {
  resolveChoice,
} from "../js/events.js";
import {
  proclaim, tickSimulation,
} from "../js/simulation.js";

import { describe, it, expect } from "vitest";






















function setupTestDomAndStubs() {
  if (typeof document !== "undefined") {
    document.body.innerHTML =
      '<div id="eraFlash"></div><div id="modalRoot"><div id="modalBox"></div></div><div id="decision"></div><div id="toasts"></div><div id="logList"></div>';
  }
  globalThis.openProclaim = () => {
    if (S) S.pendingProclaim = true;
  };
  globalThis.openSuccession = (cause) => {
    if (S) S.succession = { cause };
  };
  globalThis.showVictory = () => {
    if (S) S.victoryShown = true;
  };
  globalThis.showGameOver = () => {};
  globalThis.gameOverFn = (reason) => {
    if (S) S.gameOver = { reason };
  };
  globalThis.renderDecision = () => {};
  globalThis.closeModal = () => {};
  globalThis.markAll = () => {};
  globalThis.renderAll = () => {};
  globalThis.save = () => {};
  globalThis.rebuildLog = () => {};
  globalThis.appendLogNode = () => {};
}

const TECH_PATHS = {
  rush: [
    "drying",
    "farming",
    "construction",
    "mining",
    "copper_t",
    "bronze_t",
    "writing",
    "math",
    "forestry_t",
    "traps",
    "domestication",
    "fishfarm_t",
    "loom",
    "sail_t",
    "iron_t",
    "steel_t",
    "paper_t",
    "university",
    "scientific",
    "steam_t",
  ],
  wide: [
    "drying",
    "traps",
    "sewing",
    "dog",
    "pottery",
    "construction",
    "farming",
    "domestication",
    "forestry_t",
    "fishfarm_t",
    "loom",
    "wheel_t",
    "mining",
    "sail_t",
    "copper_t",
    "bronze_t",
    "writing",
    "math",
    "iron_t",
    "steel_t",
    "philosophy",
    "medicine",
    "roads",
    "law",
    "paper_t",
    "university",
    "printing",
    "scientific",
    "steam_t",
  ],
  casual: TECHS.filter((t) => t[3] > 0).map((t) => t[0]),
};

const TARGET_PROBES = [
  { tech: "farming", baseSkill: "gather", targetJob: "farmer" },
  { tech: "construction", baseSkill: "knap", targetJob: "builder" },
  { tech: "mining", baseSkill: "knap", targetJob: "miner" },
  { tech: "forestry_t", baseSkill: "wood", targetJob: "forester" },
  { tech: "domestication", baseSkill: "hunt", targetJob: "herder" },
  { tech: "fishfarm_t", baseSkill: "fish", targetJob: "fishfarmer" },
  { tech: "sail_t", baseSkill: "fish", targetJob: "sailor" },
  { tech: "writing", baseSkill: "lore", targetJob: "scientist" },
  { tech: "steam_t", baseSkill: "craft", targetJob: "engineer" },
];

function createSimGame(seed, strategy) {
  setupTestDomAndStubs();
  setS({
    v: 4,
    diff: "normal",
    speed: 1,
    prevSpeed: 1,
    muted: true,
    tick: 0,
    sub: 0,
    era: 0,
    stage: 0,
    setName: "Калибровка",
    res: {
      berries: 10,
      meat: 4,
      sticks: 6,
      flint: 5,
      stone: 2,
      fiber: 8,
      hides: 1,
    },
    seen: {
      berries: 1,
      meat: 1,
      sticks: 1,
      flint: 1,
      stone: 1,
      fiber: 1,
      hides: 1,
    },
    knowledge: 0,
    prestigeSpent: 0,
    marketUsed: 0,
    research: null,
    resQueue: [],
    resProg: {},
    pinnedRes: [],
    tech: { fire: 1, knapping: 1, weaving: 1 },
    unlockedJobs: {
      gather: true,
      hunt: true,
      wood: true,
      knap: true,
      craft: true,
      keeper: true,
      healer: true,
      warrior: true,
    },
    jobs: {},
    jobsBySource: { own: {} },
    jobLocks: {},
    demo: { a: 0, c: 0, e: 0 },
    people: [],
    nextId: 1,
    rulerId: null,
    dyn: [],
    nextDyn: 1,
    bld: { hearth: 1, hut: 1 },
    bldCond: { hearth: 100, hut: 100 },
    bldPaused: {},
    bldActive: { hearth: 1, hut: 1 },
    queue: [],
    auto: {},
    autoLim: {},
    autoCfg: Object.assign({}, AUTO_DEFAULTS),
    autoMem: {},
    map: null,
    lands: [],
    world: { region: 0, ents: [] },
    warScore: {},
    holdings: [],
    stability: 62,
    hunger: 0,
    unrest: 0,
    objIndex: 0,
    proclaimReady: false,
    pendingProclaim: false,
    pendingDecision: null,
    decisionQueue: [],
    decisionBatchTotal: 0,
    decisionBatchDone: 0,
    succession: null,
    gameOver: null,
    victoryShown: false,
    launched: false,
    voyage: 0,
    eventCd: 9,
    regenUsed: {},
    trend: {
      food: 0,
      kn: 0,
      need: 0,
      foodIn: 0,
      spoil: 0,
      huntMeat: 0,
      fishMeat: 0,
      felled: 0,
      planted: 0,
      caught: 0,
      killed: 0,
      buildSpeed: 0,
      upkeep: {},
      upkeepYear: {},
      upkeepLack: [],
      prestige: 0,
    },
    stats: {
      births: 0,
      deaths: 0,
      crafts: {},
      warsWon: 0,
      generations: 1,
      raidsRepelled: 0,
      peakPop: 2,
    },
    reigns: [],
    reignStart: 0,
    log: [],
    ui: {
      tab: "settle",
      logFilter: "all",
      logHidden: {},
      selEnt: null,
      selDyn: null,
      selTile: null,
      unread: 0,
      overlay: "own",
      mv: { z: 1, ox: 0, oy: 0 },
    },
    flags: { lastCombat: -99, heatLogged: false, dynDemoV1: true },
    rngSeed: seed >>> 0,
    __testMode: true,
  });
  setRng(mulberry32(seed));
  const r = newPerson({
    name: "Вождь",
    sex: "m",
    age: 20,
    sk: { gather: 60, rule: 24, wood: 12 },
    job: null,
    traits: ["diligent"],
  });
  const sp = newPerson({
    name: "Хранительница",
    sex: "f",
    age: 18,
    sk: { craft: 48, gather: 20 },
    job: "gather",
    traits: ["fertile"],
  });
  r.spouse = sp.id;
  sp.spouse = r.id;
  S.rulerId = r.id;
  if (typeof invalidateDynIndex === "function") invalidateDynIndex();
  genMap(0);
  genRegion(0);
  rebuildTerritory();

  ensureAutoCfg(S);
  if (strategy === "casual") {
    applyAutoPreset("balanced");
    S.autoCfg.idleAssign = "balanced";
    S.autoCfg.autoToolsCraft = true;
    S.autoCfg.autoChildJob = true;
    S.autoCfg.autoHousing = true;
  } else {
    S.autoCfg.master = true;
    S.autoCfg.idleAssign = "balanced";
    S.autoCfg.builderReserve = true;
    S.autoCfg.winterFood = true;
    S.autoCfg.ecoGuard = true;
    S.autoCfg.autoFoodCraft = true;
    S.autoCfg.autoToolsCraft = true;
    S.autoCfg.autoPourKn = true;
    S.autoCfg.autoChildJob = false;
    S.autoCfg.autoHousing = true;
  }
}

function botStep(strategy) {
  const pickPlayerNamedJob = (p) => {
    const want =
      strategy === "rush"
        ? [
            "gather",
            "keeper",
            "knap",
            "wood",
            "scientist",
            "craft",
            "hunt",
            "fish",
          ]
        : [
            "gather",
            "knap",
            "wood",
            "hunt",
            "fish",
            "keeper",
            "craft",
            "scientist",
          ];
    const uncovered = want.find((j) => {
      const ok =
        typeof canPersonTakeJob === "function"
          ? canPersonTakeJob(p, j)
          : jobReady(j).ok;
      return ok && namedWorkers(j).length === 0;
    });
    if (uncovered) return uncovered;
    if (strategy === "rush") {
      const sci = ["scientist", "keeper"].find(
        (j) =>
          (typeof canPersonTakeJob === "function"
            ? canPersonTakeJob(p, j)
            : jobReady(j).ok) && namedWorkers(j).length < 2,
      );
      if (sci) return sci;
    }
    return bestJobFor(p);
  };

  // 1. Разрешение блокирующих окон с разумным выбором живого игрока
  let guard = 0;
  while ((S.pendingDecision || S.decisionQueue.length) && guard++ < 10) {
    const pd = S.pendingDecision || S.decisionQueue[0];
    const ev = EVENTS.find((e) => e.id === pd.eid);
    const vars = pd.vars || {};
    if (pd.eid === "childGrown" && vars.pid != null) {
      const kid = byId(vars.pid);
      if (kid && kid.alive) vars.pickedJob = pickPlayerNamedJob(kid);
    }
    const valid = ev.ch
      .map((c, i) => ({ c, i }))
      .filter(
        ({ c }) =>
          (!c.cond || c.cond(vars)) && (!c.disabled || !c.disabled(vars)),
      );
    if (!valid.length) break;
    let pickIdx = valid[0].i;
    if (pd.eid === "wolves" && workersOf("warrior").count === 0) {
      const safe = valid.find((x) => x.i === 1) || valid.find((x) => x.i === 2);
      if (safe) pickIdx = safe.i;
    } else if (pd.eid === "fire") {
      const safe = valid.find((x) => x.i === 1);
      if (safe) pickIdx = safe.i;
    } else if (pd.eid === "winter") {
      pickIdx = valid[0].i;
    } else if (pd.eid === "rebellion") {
      const peace = valid.find((x) => x.i === 1);
      if (peace) pickIdx = peace.i;
    }
    resolveChoice(pickIdx);
  }
  if (S.succession) {
    const h = heirCandidates()[0];
    if (h) crown(h, false);
    else {
      const mem = alive().find((p) => p.dyn != null);
      if (mem) crown(mem, true);
    }
  }
  if (S.pendingProclaim) {
    proclaim();
  }

  // 2. Выбор исследования по профилю игрока
  if (!S.research) {
    const path = TECH_PATHS[strategy] || TECH_PATHS.wide;
    const next = path.find((id) => {
      const t = TECHS.find((x) => x[0] === id);
      return t && !has(id) && (!t[4] || has(t[4]));
    });
    if (next) queueTech(next, false);
  }

  // 3. Стройка жилья и ключевых зданий (с докрафтом верёвок и деталей при необходимости)
  if (S.queue.length < 2) {
    const needHut =
      popTotal() >= housingCap() - 1 &&
      !S.queue.some((q) => q.id === "hut" || q.id === "house");
    const bList = needHut
      ? ["house", "hut"]
      : [
          "store",
          "library",
          "workshop",
          "uni",
          "field",
          "pen",
          "mine",
          "forge",
          "hut",
        ];
    for (const bid of bList) {
      const b = BUILDINGS[bid];
      if (!b || (b.t && !has(b.t))) continue;
      const queued = S.queue.filter((q) => q.id === bid).length;
      if (bcount(bid) + queued >= b.max) continue;
      if (!canPay(b.cost) && typeof planCostCraft === "function") {
        const plan = planCostCraft(b.cost);
        if (plan && typeof execCraftPlan === "function") execCraftPlan(plan);
      }
      if (pay(b.cost)) {
        S.queue.push({ id: bid, left: b.time });
        break;
      }
    }
  }

  // 4. Назначение свободных именных правящего рода по ключевым профессиям
  if (strategy !== "casual") {
    const idleOwn = alive().filter(
      (p) =>
        p.id !== S.rulerId &&
        age(p) >= 12 &&
        age(p) < 70 &&
        !p.job &&
        (typeof isPlayerControlled !== "function" || isPlayerControlled(p)),
    );
    idleOwn.forEach((p) => {
      p.job = pickPlayerNamedJob(p);
    });
  }
}

function getReqLvl(baseJob, targetJob) {
  const node = JOB_TREE[baseJob];
  const br =
    node && node.evolvesTo && node.evolvesTo.find((b) => b.job === targetJob);
  return br ? br.reqLvl : null;
}

describe("Калибровка порогов эволюции профессий", () => {
  it(
    "собирает статистику уровней к моменту изучения технологий",
    { timeout: 60000 },
    () => {
      const SEEDS = [101, 202, 303, 404, 505, 606, 707, 808];
      const MAX_TICKS = 1200; // 300 лет
      const stats = {};
      const summary = {};
      for (const str of ["rush", "wide", "casual"]) {
        stats[str] = {};
        summary[str] = { survived: 0, endYear: 0, endPop: 0, endEra: 0 };
        TARGET_PROBES.forEach((p) => (stats[str][p.tech] = []));

        for (const seed of SEEDS) {
          createSimGame(seed, str);
          const seenTech = new Set();

          for (let t = 0; t < MAX_TICKS && !S.gameOver; t++) {
            botStep(str);
            tickSimulation();

            for (const pr of TARGET_PROBES) {
              if (!seenTech.has(pr.tech) && has(pr.tech)) {
                seenTech.add(pr.tech);
                const lvls = alive()
                  .filter((p) => p.id !== S.rulerId && age(p) >= 12)
                  .map((p) => lvl(p, pr.baseSkill));
                const maxL = lvls.length ? Math.max(...lvls) : 0;
                const top3 = lvls
                  .slice()
                  .sort((a, b) => b - a)
                  .slice(0, 3);
                const avgTop = top3.length
                  ? top3.reduce((a, b) => a + b, 0) / top3.length
                  : 0;
                stats[str][pr.tech].push({
                  year: Math.floor(S.tick / 4) + 1,
                  maxL,
                  avgTop,
                  pop: popTotal(),
                });
              }
            }
          }
          if (!S.gameOver) summary[str].survived++;
          summary[str].endYear += Math.floor(S.tick / 4) + 1;
          summary[str].endPop += popTotal();
          summary[str].endEra += S.era;
        }
      }

      const avg = (arr, k) =>
        arr.length ? arr.reduce((s, x) => s + x[k], 0) / arr.length : null;

      console.log(
        "\n=== КАЛИБРОВКА ПОРОГОВ ЭВОЛЮЦИИ (среднее по 8 сидам за 150 лет) ===",
      );
      for (const pr of TARGET_PROBES) {
        const baseJob = Object.keys(JOB_TREE).find((j) =>
          (JOB_TREE[j].evolvesTo || []).some((b) => b.job === pr.targetJob),
        );
        const curReq = baseJob ? getReqLvl(baseJob, pr.targetJob) : "?";
        const line = ["rush", "wide", "casual"]
          .map((str) => {
            const arr = stats[str][pr.tech];
            if (!arr.length) return `${str}: не изуч.`;
            return `${str}: год ${avg(arr, "year").toFixed(0)}, макс=${avg(arr, "maxL").toFixed(0)}, топ3=${avg(arr, "avgTop").toFixed(0)} (${arr.length}/${SEEDS.length})`;
          })
          .join(" | ");
        console.log(
          `[${pr.tech} -> ${pr.targetJob}] (сейчас reqLvl=${curReq}, навык ${pr.baseSkill}) -> ${line}`,
        );
      }

      for (const str of ["rush", "wide", "casual"]) {
        const m = summary[str];
        console.log(
          `Сводка [${str}]: дожили до 300г = ${m.survived}/${SEEDS.length}, ср. год = ${(m.endYear / SEEDS.length).toFixed(0)}, ср. поп = ${(m.endPop / SEEDS.length).toFixed(0)}, ср. эпоха = ${(m.endEra / SEEDS.length).toFixed(1)}`,
        );
      }

      expect(true).toBe(true);
    },
  );
});
