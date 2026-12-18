"use strict";
import {
  AI_EVENTS, AI_PATH, ALIENS, DIFF, ERAS, ERA_GATES,
  FOOD_ORDER, NAMES_F, NAMES_M, NAME_POOLS, RES, SKILLS,
  TECHS, smult,
} from "./data.js";
import {
  S, addRes, age, alive, byId, foodUnits, lvl, removeFood, ruler, stock,
} from "./state.js";
import {
  clamp,
} from "./core/calc.js";
import {
  esc, fmt,
} from "./core/format.js";
import {
  chance, irnd, pick, rnd,
} from "./core/rng.js";
import {
  canReachPeace, capJobsToAdults, defensePower, giftCostFor, giftCostOf, has, hasNavalWar, housingCap, isWaterCrossExtraCost, log, maxTradeRoutes, maybeAutoPause, militaryPower, namedWorkers, popTotal, prestige, realmPop, reconcileJobsBySource, rulingDyn, scoutCost, scoutCostFor, stageBasePop, submitted, toast, totalLentAdults, tradeCostOf,
} from "./util.js";
import {
  SFX,
} from "./audio.js";
import {
  aiFindBridgeSpot, biomeOf, claimTerritory, entAccess, entClaimRadius, pickTribeSpot,
  rebuildReachability, rebuildTerritory, tileAt,
} from "./map.js";
import {
  killPerson,
} from "./people.js";
import {
  addInfamy, aiBreakPactsTick, aiDealEval, decayInfamy,
} from "./ai_diplomacy.js";
import {
  isAutoOn,
} from "./automation.js";
import {
  triggerEventById,
} from "./events.js";
import {
  D,
} from "./ui.js";

/* ============================ СОСЕДИ: РАВНЫЙ СТАРТ, СВОИ УГОДЬЯ ============================ */
function getWarAllocations() {
  if (!S || !S.world || !Array.isArray(S.world.ents)) return {};
  const wars = S.world.ents.filter((x) => x.status === "war");
  if (!wars.length) {
    S.warAlloc = {};
    return {};
  }
  if (wars.length === 1) {
    S.warAlloc = { [wars[0].id]: 100 };
    return S.warAlloc;
  }
  if (!S.warAlloc || typeof S.warAlloc !== "object") S.warAlloc = {};

  const activeIds = wars.map((w) => w.id);
  const existingKeys = Object.keys(S.warAlloc)
    .map(Number)
    .filter((id) => activeIds.includes(id));

  // Если состав войн изменился — делим поровну
  if (existingKeys.length !== wars.length) {
    const base = Math.floor(100 / wars.length);
    let rem = 100 - base * wars.length;
    const res = {};
    wars.forEach((w, idx) => {
      res[w.id] = base + (idx < rem ? 1 : 0);
    });
    S.warAlloc = res;
    return res;
  }

  // Проверка суммы на 100%
  let sum = 0;
  wars.forEach((w) => {
    sum += Math.max(0, Math.floor(Number(S.warAlloc[w.id]) || 0));
  });
  if (sum === 100) return S.warAlloc;

  if (sum > 0) {
    let acc = 0;
    const res = {};
    wars.forEach((w, idx) => {
      if (idx === wars.length - 1) {
        res[w.id] = Math.max(0, 100 - acc);
      } else {
        const val = Math.round(
          (Math.max(0, S.warAlloc[w.id] || 0) * 100) / sum,
        );
        res[w.id] = val;
        acc += val;
      }
    });
    S.warAlloc = res;
    return res;
  }

  const base = Math.floor(100 / wars.length);
  let rem = 100 - base * wars.length;
  const res = {};
  wars.forEach((w, idx) => {
    res[w.id] = base + (idx < rem ? 1 : 0);
  });
  S.warAlloc = res;
  return res;
}

function setWarAllocation(targetId, newVal) {
  if (!S || !S.world || !Array.isArray(S.world.ents)) return;
  const wars = S.world.ents.filter((x) => x.status === "war");
  if (wars.length <= 1) return;
  const alloc = getWarAllocations();

  const v = Math.max(0, Math.min(100, Math.round(Number(newVal) || 0)));
  const rem = 100 - v;
  const otherWars = wars.filter((w) => w.id !== targetId);

  let otherSum = 0;
  otherWars.forEach((w) => {
    otherSum += Math.max(0, alloc[w.id] || 0);
  });

  alloc[targetId] = v;

  if (otherSum > 0) {
    let allocatedOther = 0;
    otherWars.forEach((w, idx) => {
      if (idx === otherWars.length - 1) {
        alloc[w.id] = Math.max(0, rem - allocatedOther);
      } else {
        const part = Math.round(((alloc[w.id] || 0) * rem) / otherSum);
        alloc[w.id] = part;
        allocatedOther += part;
      }
    });
  } else {
    const base = Math.floor(rem / otherWars.length);
    let extra = rem - base * otherWars.length;
    otherWars.forEach((w, idx) => {
      alloc[w.id] = base + (idx < extra ? 1 : 0);
    });
  }

  S.warAlloc = alloc;
}

function warFrontShare(e) {
  if (!e) return 1;
  const alloc =
    typeof getWarAllocations === "function" ? getWarAllocations() : null;
  if (!alloc || alloc[e.id] == null) return 1;
  return (alloc[e.id] || 0) / 100;
}

function militaryPowerOnFront(e) {
  const total = typeof militaryPower === "function" ? militaryPower() : 0;
  return total * warFrontShare(e);
}

function aiWeapon(era) {
  return era >= 6 ? 3.2 : era >= 3 ? 2.4 : era >= 2 ? 1.7 : 1.25;
}
function aiTechIdx(era) {
  let n = 0;
  for (const id of AI_PATH) {
    const t = TECHS.find((x) => x[0] === id);
    if (t[2] <= era) n++;
    else break;
  }
  return n;
}
// Множитель знаний ИИ: 1 + min(2, pop*0.008), лимит 3 при pop>=250.
function knMultAI(e) {
  return 1 + Math.min(2, ((e && e.pop) || 0) * 0.008);
}
function genEntity(stage, ring, i, total, laggard) {
  const st = Math.max(0, stage),
    era = Math.min(st, 11),
    basePop = stageBasePop(st),
    pop =
      st === 0
        ? basePop
        : Math.max(
            4,
            Math.round(
              Math.max(basePop * 0.4, realmPop() * (0.6 + rnd() * 0.5)),
            ),
          );
  const spot = pickTribeSpot(2 + Math.min(3, st));
  if (!spot) return null;
  const biome = biomeOf(spot.x, spot.y, 1);
  const pool = NAME_POOLS[Math.min(st, NAME_POOLS.length - 1)];
  let name =
    st >= NAME_POOLS.length
      ? "Предел-" + (st - NAME_POOLS.length + 2) + "-" + irnd(90)
      : pick(pool);
  if (S.world.ents.some((e) => e.name === name))
    name += " " + pick(["Меньший", "Дальний", "Верхний", "Нижний"]);
  let race = "люди";
  if (S.stage >= 8) race = chance(0.6) ? pick(ALIENS) : "люди";
  else if (S.stage >= 5 && chance(0.3))
    race = pick(["северяне", "степники", "горцы", "люди моря"]);
  const personality = {
    aggr:
      (0.2 + rnd() * 0.6) *
      DIFF[S.diff].aggr *
      (race !== "люди" && S.stage >= 8 ? 1.4 : 1),
    industry: 0.2 + rnd() * 0.7,
    curiosity: 0.2 + rnd() * 0.7,
    caution: 0.2 + rnd() * 0.7,
    ambition: 0.2 + rnd() * 0.7,
  };
  const warriors = Math.max(1, Math.round(pop * 0.12));
  const rulerSex = chance(0.35) ? "f" : "m";
  const specs = [
    "flint",
    "hides",
    "herbs",
    "copperOre",
    "ironOre",
    "fiber",
    "clay",
    "saltpeter",
    "oil",
    "bauxite",
    "uranium",
  ];
  return {
    id: S.nextId++,
    name,
    race,
    stage: st,
    pop,
    food: pop * 7,
    knowledge: 0,
    techIdx: aiTechIdx(era),
    prog: 0,
    era,
    techCount: aiTechIdx(era),
    stability: 60,
    warriors,
    mil: warriors * (1 + era * 0.16) * aiWeapon(era),
    rel: -20 + irnd(30),
    status: "wild",
    personality,
    strategy: "grow",
    dist: ring,
    angle: (i / total) * Math.PI * 2 + rnd() * 0.4,
    spec: pick(specs.slice(0, Math.min(specs.length, 4 + S.era))),
    leads: false,
    rulerSex,
    rulerName: pick(rulerSex === "f" ? NAMES_F : NAMES_M),
    rulerAge: 20,
    laggard: !!laggard,
    hunger: 0,
    mx: spot.x,
    my: spot.y,
    biome,
  };
}
function genRegion(stage) {
  S.world.ents = [];
  S.world.region = stage;
  const n = 5 + Math.min(4, stage);
  for (let i = 0; i < n; i++) {
    const lag = stage > 0 && i >= 2 && chance(0.18);
    const ent = genEntity(lag ? stage - 1 : stage, 1 + (i % 3), i, n, lag);
    if (ent) {
      if (stage >= 1 && !lag && i < 2) {
        ent.pop = Math.round(ent.pop * 1.25);
        ent.food = ent.pop * 8;
        ent.warriors = Math.max(1, Math.round(ent.pop * 0.14));
        ent.mil = ent.warriors * (1 + ent.era * 0.16) * aiWeapon(ent.era);
      }
      S.world.ents.push(ent);
    }
  }
  S.ui.selEnt = null;
  S.warScore = {};
  D.world = 1;
  D.map = 1;
}
function aiTick(e, s, newYear) {
  // Сезоны игрока (собирательство, земледелие, зимний расход) — в data.js и economy.js
  const known = e.status !== "wild",
    wf = Math.max(1, e.pop * 0.6),
    need = e.pop * (s === 3 ? 1.25 : 1),
    b = e.biome;
  const threat =
    S.world.ents.some((o) => o !== e && o.status === "war") || e.rel < -30;
  if (e.food < need * 2.5) e.strategy = "food";
  else if (e.stability < 35) e.strategy = "calm";
  else if (threat && e.personality.caution < 0.6) e.strategy = "arm";
  else {
    const w = [
      ["learn", e.personality.curiosity],
      ["grow", e.personality.industry],
      ["arm", e.personality.aggr],
    ];
    let tot = w.reduce((a, x) => a + x[1], 0),
      roll = rnd() * tot;
    e.strategy = "grow";
    for (const [k, v] of w) {
      roll -= v;
      if (roll <= 0) {
        e.strategy = k;
        break;
      }
    }
  }
  const foodShare =
    e.strategy === "food" ? 0.75 : e.strategy === "calm" ? 0.6 : 0.45;
  const foodW = wf * foodShare,
    knW = wf * (e.strategy === "learn" ? 0.22 : 0.12);
  const canFish = b.water && b.fish > 4,
    canHunt = b.animals > 2;
  let gather =
    foodW *
    (canFish ? 0.35 : canHunt ? 0.5 : 0.8) *
    2.6 *
    smult(s, [1, 1.15, 1.25, 0.45]);
  let hunt = 0,
    fish = 0;
  if (canHunt) {
    const tries = foodW * 0.35;
    const kills = Math.min(b.animals, tries * 0.5);
    b.animals -= kills;
    hunt = kills * 9;
  }
  if (canFish) {
    const tries = foodW * 0.4 * 3;
    const catchN = Math.min(b.fish, tries * 0.75);
    b.fish -= catchN;
    fish = catchN * 2.3;
  }
  b.trees = Math.max(0, b.trees - foodW * 0.25);
  e.food += (gather + hunt + fish) * DIFF[S.diff].food - need;
  e.food *= 0.82;
  if (e.food < 0) {
    e.food = 0;
    e.hunger++;
    e.stability -= 4;
    if (e.hunger > 2 && chance(0.3)) {
      e.pop = Math.max(0, e.pop - 1);
      if (known && chance(0.25))
        log(
          "world",
          "💀",
          `<b>${esc(e.name)}</b>: голод — угодья истощены, как и у всех вокруг.`,
        );
    }
  } else e.hunger = 0;
  if (newYear) {
    b.trees = Math.min(
      400,
      b.trees * 1.015 +
        1.5 +
        (e.techIdx > AI_PATH.indexOf("forestry_t") ? 40 : 0),
    );
    b.animals = Math.min(
      220,
      b.animals * (b.animals > 2 ? 1.14 : 0.6) +
        0.5 +
        (e.techIdx > AI_PATH.indexOf("domestication") ? 8 : 0),
    );
    if (b.water)
      b.fish = Math.min(
        900,
        b.fish * (b.fish > 2 ? 1.3 : 0.6) +
          1.5 +
          (e.techIdx > AI_PATH.indexOf("fishfarm_t") ? 30 : 0),
      );
  }
  // Базовый прирост (0.8 = очаг 0.5 + правитель 0.2 + род 0.1) зеркалит формулу в economy.js
  const kn =
    (knW * 0.8 * (1 + e.era * 0.12) + 0.8 + Math.min(2, e.pop * 0.008)) *
    knMultAI(e) *
    DIFF[S.diff].kn;
  const id = AI_PATH[e.techIdx];
  if (id) {
    const t = TECHS.find((x) => x[0] === id);
    e.prog += kn;
    if (e.prog >= t[3]) {
      e.prog = 0;
      e.techIdx++;
      e.techCount = e.techIdx;
      const gi = ERA_GATES.indexOf(id);
      if (gi > 0 && gi > e.era) {
        e.era = Math.min(e.era + 1, gi);
        if (known)
          log(
            "world",
            "🌅",
            `<b>${esc(e.name)}</b> — новая эпоха: ${ERAS[e.era][0]}.`,
          );
      } else if (known && chance(0.2))
        log("world", "📚", `${esc(e.name)}: освоено знание «${t[1]}».`);
    }
  } else e.knowledge += kn;
  const targetWar = Math.max(
    1,
    Math.round(e.pop * (e.strategy === "arm" ? 0.2 : 0.1)),
  );
  e.warriors += clamp(targetWar - e.warriors, -1, 1);
  e.mil =
    e.warriors *
    (1 + e.era * 0.16) *
    aiWeapon(e.era) *
    (0.7 + (e.stability / 100) * 0.5);
  const aiPopCap = stageBasePop(e.stage + 1) * 1.4;
  if (newYear) {
    if (e.food > e.pop * 2 && e.pop < aiPopCap) {
      if (e.pop < 8) {
        if (chance(0.34)) e.pop++;
      } else {
        const rate = e.pop >= stageBasePop(e.stage + 1) * 0.8 ? 0.008 : 0.022;
        e.pop = Math.min(
          aiPopCap,
          e.pop + Math.max(1, Math.round(e.pop * rate)),
        );
      }
      if (e.era < 2 && chance(0.03)) e.pop = Math.max(0, e.pop - 1);
    }
    e.rulerAge++;
    let mort = 0.0012 * DIFF[S.diff].mort;
    if (e.rulerAge > 48) mort += (e.rulerAge - 48) * 0.0042 * DIFF[S.diff].mort;
    if (chance(mort)) {
      const old = e.rulerName;
      const oldSex = e.rulerSex || "m";
      const newSex = chance(0.35) ? "f" : "m";
      e.rulerSex = newSex;
      e.rulerName = pick(newSex === "f" ? NAMES_F : NAMES_M);
      e.rulerAge = 18 + irnd(12);
      e.stability -= 8;
      if (known)
        log(
          "world",
          "⚱️",
          `${esc(e.name)}: ${oldSex === "f" ? "правительница" : "правитель"} ${esc(old)} ${oldSex === "f" ? "ушла" : "ушёл"} из жизни; ${newSex === "f" ? "преемница" : "преемник"} — ${esc(e.rulerName)}.`,
        );
    }
    if (chance(0.3)) {
      let tot = AI_EVENTS.reduce((a, x) => a + x.w, 0),
        roll = rnd() * tot,
        ev = AI_EVENTS[0];
      for (const x of AI_EVENTS) {
        roll -= x.w;
        if (roll <= 0) {
          ev = x;
          break;
        }
      }
      const msg = ev.run(e);
      if (known && chance(0.3))
        log("world", "🔮", `Народ «${esc(e.name)}» ${msg}.`);
    }
  }
  const target =
    58 +
    (e.hunger === 0 && e.food > e.pop * 3 ? 8 : 0) -
    (e.hunger > 0 ? 18 : 0);
  e.stability = clamp(e.stability + (target - e.stability) * 0.06, 0, 100);
  if (e.stability < 22 && chance(0.12)) {
    e.pop = Math.max(0, Math.floor(e.pop * 0.9));
    e.stability = 40;
    if (known)
      log("world", "🔥", `<b>${esc(e.name)}</b>: бунт! Население поредело.`);
  }
  if (
    e.pop >= stageBasePop(e.stage + 1) * 0.85 &&
    e.era >= Math.min(e.stage + 1, 11) &&
    e.stage < S.stage
  ) {
    e.stage++;
    e.laggard = false;
    const labels = [
      "основано поселение",
      "вырос город",
      "образовано графство",
      "провозглашена страна",
      "рождена империя",
      "континент объединён",
      "планета под единой властью",
      "выход к звёздам",
    ];
    if (known) {
      log(
        "world",
        "🌍",
        `Вести: <b>${esc(e.name)}</b> — ${labels[Math.min(e.stage - 1, 7)]}.`,
      );
      D.world = 1;
      D.map = 1;
    }
  }
}
function tickSubjectEntity(e, newYear, def) {
  const rNow = ruler();
  const dipLvl = rNow && rNow.alive ? lvl(rNow, "dip") : 0;
  const popCap = stageBasePop(e.stage + 1) * 1.5;
  if (e.pop < popCap) e.pop = Math.min(popCap, e.pop * 1.003);
  if (newYear) {
    const amb =
      e.personality && e.personality.ambition != null
        ? e.personality.ambition
        : 0.5;
    const dipSave = Math.min(1.5, dipLvl * 0.25);
    if (e.status === "conquered") {
      let drift = 1.5 + rnd() * 2.5 + amb * 1.0 - dipSave;
      if (S.stability < 45 || S.flags.regent || def < e.mil * 1.2)
        drift += S.flags.regent ? 3 : 1.5;
      else if (def >= e.mil * 2.5 && S.stability >= 75) drift *= 0.4;
      e.rel = clamp(e.rel - Math.max(0.5, drift), -100, 100);
    } else if (e.status === "vassal") {
      let drift =
        0.5 + rnd() * 1.5 + amb * 0.8 - dipSave - (has("feudalism") ? 0.4 : 0);
      if (S.stability < 45 || S.flags.regent || prestige() < e.stage * 20)
        drift += 2;
      if (drift > 0) e.rel = clamp(e.rel - drift, -100, 100);
      else if (dipLvl >= 5 && S.stability >= 70)
        e.rel = clamp(e.rel + 0.5, -100, 100);
    }
    const canRebel =
      (e.status !== "assimilated" || e.rel < 0) &&
      (!e.truceUntil || S.tick >= e.truceUntil);
    if (canRebel && (e.rel < 25 || S.stability < 35 || S.flags.regent)) {
      let rebP = 0;
      if (e.rel < 25) rebP += (25 - e.rel) * 0.0025;
      if (S.stability < 40) rebP += (40 - S.stability) * 0.003;
      if (S.flags.regent) rebP += 0.04;
      if (e.status === "conquered") rebP *= 1.3;
      if (e.status === "vassal" && has("feudalism")) rebP *= 0.7;
      if (def > e.mil * 2) rebP *= 0.35;
      if (dipLvl > 0) rebP *= Math.max(0.5, 1 - dipLvl * 0.02);
      if (chance(clamp(rebP, 0, 0.45))) rebelSubject(e);
    }
  }
}

function rebelSubject(e, isChain = false) {
  e.status = "war";
  e.isRebel = true;
  e.warStartTick = S.tick;
  e.defeatWarned = false;
  S.warScore[e.id] = 0;
  e.rel = clamp(e.rel - 25, -100, 100);
  e.warriors = Math.max(1, Math.round(e.pop * 0.14));
  e.mil = e.warriors * (1 + e.era * 0.16) * aiWeapon(e.era);
  if (S.map && Array.isArray(S.map.tiles)) {
    const rClaim = entClaimRadius(e);
    for (let yy = e.my - rClaim; yy <= e.my + rClaim; yy++) {
      for (let xx = e.mx - rClaim; xx <= e.mx + rClaim; xx++) {
        if (Math.abs(xx - S.map.cx) <= 1 && Math.abs(yy - S.map.cy) <= 1)
          continue;
        const keptByOther = S.world.ents.some(
          (o) =>
            o !== e &&
            ["conquered", "assimilated", "vassal"].includes(o.status) &&
            Math.abs(xx - o.mx) <= entClaimRadius(o) &&
            Math.abs(yy - o.my) <= entClaimRadius(o),
        );
        if (!keptByOther) {
          const t = tileAt(xx, yy);
          if (t) t.owned = false;
        }
      }
    }
    rebuildTerritory();
  }
  if (S.proclaimReady && submitted().length < S.world.ents.length) {
    S.proclaimReady = false;
    S.pendingProclaim = false;
  }
  if (!isChain) {
    log(
      "war",
      "🔥",
      `<b class="bad">Мятеж!</b> Подчинённый народ <b>${esc(e.name)}</b> поднял восстание и объявил войну!`,
    );
  }
  toast(`Восстание: ${e.name}!`, "bad", "🔥");
  SFX.war();
  if (!isChain && S.world && Array.isArray(S.world.ents)) {
    S.world.ents.forEach((other) => {
      if (
        other !== e &&
        ["vassal", "conquered"].includes(other.status) &&
        other.rel < 30 &&
        (!other.truceUntil || S.tick >= other.truceUntil) &&
        chance(0.45)
      ) {
        log(
          "war",
          "🔥",
          `<b class="bad">Цепной мятеж!</b> Видя восстание, недовольный сосед <b>${esc(other.name)}</b> также берётся за оружие!`,
        );
        rebelSubject(other, true);
      }
    });
  }
  D.world = 1;
  D.map = 1;
  if (!isChain && typeof maybeAutoPause === "function")
    maybeAutoPause("war", `Автопауза: восстание в землях ${e.name}!`);
}

function aiCanReachWar(e) {
  if (!e || !S || !S.map || S.map.space) return true;
  if (typeof entAccess !== "function") return true;
  const m = entAccess(e).mode;
  if (m === "space" || m === "land" || m === "bridge") return true;
  if (typeof hasNavalWar === "function" && hasNavalWar()) return true;
  return (e.era || 0) >= 4;
}

function tryAiBuildBridge(e, inWar) {
  if (!e || !S || !S.map || S.map.space) return false;
  if (typeof aiFindBridgeSpot !== "function") return false;
  const spot = aiFindBridgeSpot(e);
  if (!spot) return false;
  const ind = (e.personality && e.personality.industry) || 0.5;
  const step = inWar
    ? 26 + (e.era || 0) * 6 + ind * 16
    : 12 + (e.era || 0) * 4 + ind * 10;
  e.bridgeProg = (e.bridgeProg || 0) + step;
  if (e.bridgeProg < 100) return false;

  const t = tileAt(spot.x, spot.y);
  if (!t || !t.water || t.bridge) {
    e.bridgeProg = 0;
    return false;
  }
  const kind = (e.era || 0) >= 3 ? "stone" : "wood";
  if (e.biome && e.biome.trees >= 6) e.biome.trees -= 6;
  t.bridge = kind;
  t.bridgeOwner = e.id;
  e.bridgeProg = 0;
  if (typeof rebuildReachability === "function") rebuildReachability();
  if (e.status === "wild") e.status = "scouted";
  e.standoffLogged = false;
  log(
    inWar ? "war" : "world",
    "🌉",
    `<b class="warn">Вражеская переправа!</b> Народ <b>${esc(e.name)}</b> возвёл ${kind === "stone" ? "каменный" : "деревянный"} мост на участке ${spot.x}:${spot.y}.`,
  );
  if (inWar)
    toast(`${e.name}: возвели мост (${spot.x}:${spot.y})!`, "warn", "🌉");
  D.map = 1;
  D.world = 1;
  return true;
}

function tryNeighborRaid(e, def) {
  const hungry = e.food < e.pop * 1.5;
  const raidCdOk = e.lastAiRaidTick == null || S.tick - e.lastAiRaidTick >= 8;
  const minRaidRatio =
    hungry && e.personality.caution < 0.45
      ? 0.55
      : 0.85 + e.personality.caution * 0.45;
  if (
    raidCdOk &&
    (e.rel < -25 || (hungry && e.personality.aggr > 0.5)) &&
    chance(0.025 * e.personality.aggr) &&
    e.mil > def * minRaidRatio
  ) {
    if (!aiCanReachWar(e)) {
      if (e.status === "scouted" && e.rel < -25) tryAiBuildBridge(e, false);
      return;
    }
    e.lastAiRaidTick = S.tick;
    const wasWild = e.status === "wild";
    if (wasWild) {
      e.status = "scouted";
      D.world = 1;
      D.map = 1;
    }
    const atk = e.mil * (hungry ? 0.75 : 0.65);
    const repelP = clamp(def / (def + atk + 1), 0.15, 0.92);
    if (chance(repelP)) {
      S.stats.raidsRepelled++;
      e.mil = Math.max(1, e.mil * 0.9);
      e.rel = clamp(e.rel - 5, -100, 100);
      namedWorkers("warrior").forEach((p) => {
        let sk = "war";
        while (SKILLS[sk] && SKILLS[sk][2] && p.sk[SKILLS[sk][2]] != null)
          sk = SKILLS[sk][2];
        p.sk[sk] = (p.sk[sk] || 0) + 3;
        if (repelP < 0.75 && chance(0.2))
          p.health = clamp(p.health - (5 + irnd(8)), 0, 100);
      });
      S.flags.lastCombat = S.tick;
      log(
        "war",
        "🛡️",
        `Набег соседа (<b>${esc(e.name)}</b>${wasWild ? ", ранее неизвестного" : ""}) отбит!`,
      );
      SFX.war();
    } else {
      FOOD_ORDER.forEach((f) => addRes(f, -stock(f) * 0.15));
      S.stability = clamp(S.stability - 6, 0, 100);
      e.rel = clamp(e.rel - 8, -100, 100);
      e.food += popTotal() * 0.5;
      namedWorkers("warrior").forEach((p) => {
        let sk = "war";
        while (SKILLS[sk] && SKILLS[sk][2] && p.sk[SKILLS[sk][2]] != null)
          sk = SKILLS[sk][2];
        p.sk[sk] = (p.sk[sk] || 0) + 5;
      });
      S.flags.lastCombat = S.tick;
      const victims = alive().filter((p) => p.id !== S.rulerId && age(p) >= 12);
      if (victims.length && chance(0.4)) {
        const v = pick(victims);
        v.health -= 35;
        if (v.health <= 0)
          killPerson(v, v.sex === "f" ? "пала при набеге" : "пал при набеге");
      }
      log(
        "war",
        "🔥",
        `<b class="bad">Набег!</b> Воины земли <b>${esc(e.name)}</b>${hungry ? " от голода" : ""} сожгли часть запасов.`,
      );
      toast(`Набег: ${e.name}`, "bad", "🔥");
      SFX.raid();
      D.world = 1;
      if (typeof maybeAutoPause === "function")
        maybeAutoPause("war", `Автопауза: набег соседа (${e.name})!`);
    }
  }
}

function cleanupDeadNeighbors(dead) {
  if (dead.length) {
    dead.forEach((e) => {
      delete S.warScore[e.id];
      if (S.ui && S.ui.selEnt === e.id) S.ui.selEnt = null;
      if (S.autoCfg && Array.isArray(S.autoCfg.ambassadors)) {
        S.autoCfg.ambassadors = S.autoCfg.ambassadors.filter(
          (aid) => aid !== e.id,
        );
      }
      if (e.status !== "wild")
        log(
          "world",
          "🕯️",
          `Земли <b>${esc(e.name)}</b> опустели — народ угас.`,
        );
    });
    S.world.ents = S.world.ents.filter((e) => !dead.includes(e));
    D.world = 1;
    D.map = 1;
  }
}

function tickAiSkirmishes() {
  const free = S.world.ents.filter((e) =>
    ["wild", "scouted"].includes(e.status),
  );
  if (free.length >= 2) {
    const a = pick(free),
      b = pick(free);
    if (a !== b && a.stage === b.stage) {
      const knownA = a.status !== "wild",
        knownB = b.status !== "wild";
      if (a.mil > b.mil * 2.2) {
        const aiPopCapA = stageBasePop(a.stage + 1) * 1.4;
        a.pop = Math.min(aiPopCapA, a.pop + Math.round(b.pop * 0.6));
        a.food += b.food;
        a.warriors = Math.min(
          Math.max(1, Math.round(aiPopCapA * 0.22)),
          (a.warriors || 1) + Math.max(1, Math.round((b.warriors || 1) * 0.4)),
        );
        a.mil =
          a.warriors *
          (1 + a.era * 0.16) *
          aiWeapon(a.era) *
          (0.7 + (a.stability / 100) * 0.5);
        if (a.biome && b.biome) {
          a.biome.trees = Math.min(
            400,
            (a.biome.trees || 0) + (b.biome.trees || 0) * 0.5,
          );
          a.biome.animals = Math.min(
            220,
            (a.biome.animals || 0) + (b.biome.animals || 0) * 0.5,
          );
          if (b.biome.water) {
            a.biome.water = true;
            a.biome.fish = Math.min(
              900,
              (a.biome.fish || 0) + (b.biome.fish || 0) * 0.5,
            );
          }
        }
        if (knownB && !knownA) a.status = "scouted";
        const bLabel = knownB
          ? `<b>${esc(b.name)}</b>`
          : "неизвестного племени";
        if (
          !a.name.includes(" и ") &&
          !a.name.startsWith("Союз") &&
          !a.name.startsWith("Великий союз") &&
          !a.name.startsWith("Звёздный союз") &&
          a.name.length < 24
        ) {
          a.name = a.name + " и " + b.name.split(" ")[0];
        } else if (
          !a.name.startsWith("Союз") &&
          !a.name.startsWith("Великий союз") &&
          !a.name.startsWith("Звёздный союз")
        ) {
          const baseUnion =
            S.stage >= 8
              ? "Звёздный союз"
              : S.stage >= 3
                ? "Великий союз"
                : "Союз племён";
          a.name = S.world.ents.some((x) => x !== a && x.name === baseUnion)
            ? `${baseUnion} ${pick(["Севера", "Юга", "Запада", "Востока", "Границ"])}`
            : baseUnion;
        }
        S.world.ents = S.world.ents.filter((e) => e !== b);
        if (S.ui && S.ui.selEnt === b.id)
          S.ui.selEnt = a.status !== "wild" ? a.id : null;
        if (knownA || knownB) {
          log(
            "world",
            "🌍",
            `Народ ${bLabel} поглощён соседями (<b>${esc(a.name)}</b>).`,
          );
        }
        D.world = 1;
        D.map = 1;
      } else {
        const loot = Math.min(b.food * 0.2, b.pop * 0.5);
        b.food -= loot;
        a.food += loot;
        b.pop = Math.max(0, b.pop - 1);
        if (b.pop < 1) {
          delete S.warScore[b.id];
          if (S.ui && S.ui.selEnt === b.id) S.ui.selEnt = null;
          if (S.autoCfg && Array.isArray(S.autoCfg.ambassadors)) {
            S.autoCfg.ambassadors = S.autoCfg.ambassadors.filter(
              (aid) => aid !== b.id,
            );
          }
          S.world.ents = S.world.ents.filter((e) => e !== b);
          if (knownA || knownB) {
            log(
              "war",
              "🕯️",
              `Народ ${knownB ? `<b>${esc(b.name)}</b>` : "неизвестного племени"} уничтожен в стычке с ${knownA ? `соседями (<b>${esc(a.name)}</b>)` : "неизвестным племенем"}.`,
            );
          }
          D.world = 1;
          D.map = 1;
        } else if ((knownA || knownB) && chance(0.35)) {
          const na = knownA ? `<b>${esc(a.name)}</b>` : "неизвестное племя";
          const nb = knownB ? `<b>${esc(b.name)}</b>` : "неизвестное племя";
          log(
            "war",
            "🗡️",
            `Стычка у соседей: ${na} и ${nb} сошлись в бою. Войны идут и без вас.`,
          );
        }
      }
    }
  }
}

function trySpawnFrontierNeighbor(newYear) {
  const activeEnts = S.world.ents.filter(
    (e) => !["conquered", "assimilated", "vassal"].includes(e.status),
  );
  const maxRegionEnts = 7 + Math.min(5, S.stage);
  const spawnCooldownOk =
    !S.world.lastSpawnTick || S.tick - S.world.lastSpawnTick >= 16;

  if (
    activeEnts.length < 3 &&
    S.world.ents.length < maxRegionEnts &&
    spawnCooldownOk &&
    newYear &&
    chance(0.35)
  ) {
    S.world.lastSpawnTick = S.tick;
    const frontierStage = Math.max(0, S.stage - 1);
    const ent = genEntity(frontierStage, 3, irnd(6), 6, true);
    if (ent) {
      ent.pop = Math.max(4, Math.round(stageBasePop(frontierStage) * 0.45));
      ent.food = ent.pop * 5;
      ent.warriors = Math.max(1, Math.round(ent.pop * 0.1));
      ent.mil = ent.warriors * (1 + ent.era * 0.16) * aiWeapon(ent.era);
      S.world.ents.push(ent);
      log(
        "world",
        "🌍",
        S.stage >= 8
          ? "На дальних рубежах замечены слабые сигналы нового мира (метка ❔)."
          : "Из-за дальних холмов доходят слухи о новом племени (метка ❔).",
      );
      D.world = 1;
      D.map = 1;
    }
  }
}

function worldTick(newYear) {
  if (newYear && typeof decayInfamy === "function") decayInfamy();
  const def = defensePower(),
    dead = [];
  const vassalCnt = S.world.ents.filter((x) => x.status === "vassal").length;
  S.world.ents.forEach((e) => {
    if (e.status === "union") {
      const uCap = stageBasePop(e.stage + 1) * 1.4;
      if (e.pop < uCap) e.pop = Math.min(uCap, e.pop * 1.002);
      return;
    }
    if (["conquered", "assimilated", "vassal"].includes(e.status)) {
      tickSubjectEntity(e, newYear, def);
      return;
    }
    aiTick(e, S.tick % 4, newYear);
    if (e.pop < 1) {
      dead.push(e);
      return;
    }
    if (e.status !== "war") {
      e.riverStandoff = false;
      e.standoffLogged = false;
    }
    if (e.status === "war") return;
    if (typeof aiBreakPactsTick === "function") aiBreakPactsTick(e);
    if (e.truceUntil && S.tick < e.truceUntil) return;
    tryNeighborRaid(e, def);
    if (
      e.status === "scouted" &&
      e.rel < -45 &&
      chance(0.01 * e.personality.aggr) &&
      e.mil > def * 0.8
    ) {
      if (!aiCanReachWar(e)) {
        tryAiBuildBridge(e, false);
        if (!aiCanReachWar(e)) return;
      }
      e.status = "war";
      e.isRebel = false;
      e.warStartTick = S.tick;
      e.defeatWarned = false;
      S.warScore[e.id] = 0;
      log(
        "war",
        "⚔️",
        `<b class="bad">Война! Соседи (${esc(e.name)}) идут на вас походом!</b>`,
      );
      toast(`Война: ${e.name}`, "bad", "⚔️");
      SFX.war();
      D.world = 1;
      if (typeof maybeAutoPause === "function")
        maybeAutoPause("war", `Автопауза: ${e.name} объявляет войну!`);
    }
    if (newYear)
      e.rel = clamp(
        e.rel +
          (e.status === "ally" ? 0.5 : 0) +
          (ruler() && ruler().traits.includes("kind") ? 0.3 : 0) -
          (e.personality.aggr > 0.6 ? 0.5 : 0) -
          Math.min(1.5, vassalCnt * 0.35),
        -100,
        100,
      );
  });
  if (dead.length) cleanupDeadNeighbors(dead);
  if (newYear && chance(0.05)) tickAiSkirmishes();
  trySpawnFrontierNeighbor(newYear);
  S.holdings.forEach((h) => {
    const hCap = stageBasePop(h.stage + 1) * 1.5;
    if (h.pop < hCap) h.pop = Math.min(hCap, h.pop * 1.002);
  });
}
function loseAbstractWarriors(want) {
  if (!S || want <= 0) return 0;
  if (
    typeof reconcileJobsBySource === "function" &&
    S.jobsBySource &&
    S.flags &&
    S.flags.dynWorkforceV1
  ) {
    reconcileJobsBySource();
  }
  const rd = typeof rulingDyn === "function" ? rulingDyn() : null;
  const rdId = rd ? rd.id : null;
  const useSrc = !!(S.jobsBySource && S.flags && S.flags.dynWorkforceV1);

  const pools = [];
  if (useSrc) {
    const ownW = Math.min(
      Math.max(0, (S.demo && S.demo.a) || 0),
      (S.jobsBySource.own && S.jobsBySource.own.warrior) || 0,
    );
    if (ownW > 0) pools.push({ type: "own", left: ownW });

    if (Array.isArray(S.dyn)) {
      S.dyn.forEach((d) => {
        if (!d || d.alive === false || d.id === rdId) return;
        const srcKey = "dyn_" + d.id;
        const lw = Math.min(
          Math.max(0, (d.demo && d.demo.a) || 0),
          Math.max(0, (d.lent && d.lent.ruler) || 0),
          (S.jobsBySource[srcKey] && S.jobsBySource[srcKey].warrior) || 0,
        );
        if (lw > 0) pools.push({ type: "lent", d, srcKey, left: lw });
      });
    }
  } else {
    const ownW = Math.min(
      Math.max(0, (S.demo && S.demo.a) || 0),
      (S.jobs && S.jobs.warrior) || 0,
    );
    if (ownW > 0) pools.push({ type: "own", left: ownW });
  }

  if (Array.isArray(S.dyn)) {
    S.dyn.forEach((d) => {
      if (!d || d.alive === false || d.id === rdId || !d.jobs) return;
      const unlent = Math.max(
        0,
        ((d.demo && d.demo.a) || 0) - ((d.lent && d.lent.ruler) || 0),
      );
      const fw = Math.min(unlent, d.jobs.warrior || 0);
      if (fw > 0) pools.push({ type: "foreign", d, left: fw });
    });
  }

  let totalAvail = pools.reduce((s, p) => s + p.left, 0);
  const toLose = Math.min(totalAvail, Math.floor(want));
  let dead = 0;

  while (dead < toLose && totalAvail > 0) {
    let r = irnd(totalAvail);
    let chosen = pools[0];
    for (let i = 0; i < pools.length; i++) {
      if (pools[i].left <= 0) continue;
      if (r < pools[i].left) {
        chosen = pools[i];
        break;
      }
      r -= pools[i].left;
    }
    if (!chosen || chosen.left <= 0) break;

    chosen.left--;
    totalAvail--;
    if (chosen.type === "own") {
      S.demo.a = Math.max(0, (S.demo.a || 0) - 1);
      S.jobs.warrior = Math.max(0, (S.jobs.warrior || 0) - 1);
      if (useSrc && S.jobsBySource.own && S.jobsBySource.own.warrior > 0) {
        S.jobsBySource.own.warrior--;
        if (S.jobsBySource.own.warrior <= 0) delete S.jobsBySource.own.warrior;
      }
    } else if (chosen.type === "lent") {
      const d = chosen.d;
      d.demo.a = Math.max(0, (d.demo.a || 0) - 1);
      d.lent.ruler = Math.max(0, (d.lent.ruler || 0) - 1);
      S.jobs.warrior = Math.max(0, (S.jobs.warrior || 0) - 1);
      if (
        useSrc &&
        S.jobsBySource[chosen.srcKey] &&
        S.jobsBySource[chosen.srcKey].warrior > 0
      ) {
        S.jobsBySource[chosen.srcKey].warrior--;
        if (S.jobsBySource[chosen.srcKey].warrior <= 0)
          delete S.jobsBySource[chosen.srcKey].warrior;
      }
    } else {
      const d = chosen.d;
      d.demo.a = Math.max(0, (d.demo.a || 0) - 1);
      d.jobs.warrior = Math.max(0, (d.jobs.warrior || 0) - 1);
    }
    S.stats.deaths++;
    dead++;
  }

  if (dead > 0 && typeof reconcileJobsBySource === "function" && useSrc) {
    reconcileJobsBySource();
  }
  return dead;
}

function applyFrontlineCasualties(e, our, their) {
  const warAvail =
    Math.min(
      Math.max(0, (S.demo && S.demo.a) || 0) +
        (typeof totalLentAdults === "function" ? totalLentAdults() : 0),
      (S.jobs && S.jobs.warrior) || 0,
    ) +
    (Array.isArray(S.dyn)
      ? S.dyn.reduce((s, d) => {
          const rd = typeof rulingDyn === "function" ? rulingDyn() : null;
          if (!d || d.alive === false || (rd && d.id === rd.id) || !d.jobs)
            return s;
          const unlent = Math.max(
            0,
            ((d.demo && d.demo.a) || 0) - ((d.lent && d.lent.ruler) || 0),
          );
          return s + Math.min(unlent, d.jobs.warrior || 0);
        }, 0)
      : 0);
  const rawLoss = Math.min(warAvail, (their / (our + 1)) * 0.4);
  const wantLoss = Math.min(
    warAvail,
    Math.floor(rawLoss) + (chance(rawLoss % 1) ? 1 : 0),
  );
  const lost = loseAbstractWarriors(wantLoss);
  if (lost > 0) {
    D.people = 1;
    D.status = 1;
  }
  namedWorkers("warrior").forEach((p) => {
    let wsk = "war";
    while (SKILLS[wsk] && SKILLS[wsk][2] && p.sk[SKILLS[wsk][2]] != null)
      wsk = SKILLS[wsk][2];
    p.sk[wsk] = (p.sk[wsk] || 0) + 4;
    if (chance(0.1)) {
      p.health -= 8 + irnd(10);
      if (p.health <= 0)
        killPerson(p, p.sex === "f" ? "пала в бою" : "пал в бою");
    }
  });
  e.mil = Math.max(1, e.mil - Math.max(0, (our / (their + 1)) * 0.5));
  e.warriors = Math.max(1, e.warriors - Math.max(0, (our / (their + 1)) * 0.3));
}

function resolveWarVictory(e) {
  S.stats.warsWon++;
  S.stability = clamp(S.stability + 5, 0, 100);
  const rd = rulingDyn();
  if (rd) rd.rep = clamp(rd.rep + 10, 0, 200);
  const handleVictoryMigration = (ratio) => {
    const totalMig = e.joinedOnce ? 0 : Math.round(e.pop * ratio);
    if (totalMig <= 0) return 0;
    e.pop = Math.max(1, e.pop - totalMig);
    const freeRooms = Math.max(0, housingCap() - popTotal());
    const immediate = Math.min(totalMig, Math.min(freeRooms, 8));
    const queued = totalMig - immediate;
    e.migrantsQueue = (e.migrantsQueue || 0) + queued;

    if (immediate > 0) {
      const migKids = immediate >= 4 ? Math.floor(immediate * 0.25) : 0;
      S.demo.a += immediate - migKids;
      S.demo.c += migKids;
    }
    return immediate;
  };

  if (e.rel > 20) {
    e.status = "assimilated";
    const mig = handleVictoryMigration(0.1);
    log(
      "war",
      "🤝",
      `Народ <b>${esc(e.name)}</b> принимает вашу власть${mig > 0 ? ` (заселено: ${fmt(mig)} чел.)` : ""}.`,
    );
  } else {
    e.status = "conquered";
    const mig = handleVictoryMigration(0.15);
    log(
      "war",
      "🏆",
      `<b class="gold">Победа!</b> Земля <b>${esc(e.name)}</b> признаёт вашу власть${mig > 0 ? ` (заселено: ${fmt(mig)} чел.)` : ""}.`,
    );
  }
  if (e.status === "conquered") {
    if (typeof addInfamy === "function") addInfamy(12);
    S.world.ents.forEach((o) => {
      if (o !== e && ["scouted", "trade", "ally"].includes(o.status))
        o.rel = clamp(o.rel - 8, -100, 100);
    });
  }
  e.joinedOnce = true;
  e.rel = clamp(e.rel + 30, -100, 100);
  e.leads = false;
  e.isRebel = false;
  delete e.warStartTick;
  if (S.warAlloc) delete S.warAlloc[e.id];
  e.defeatWarned = false;
  e.riverStandoff = false;
  e.standoffLogged = false;
  e.bridgeProg = 0;
  claimTerritory(e);
  toast(`Победа: ${e.name}`, "ok", "🏆");
  SFX.win();
  D.world = 1;
}

function resolveWarDefeat(e) {
  e.status = "scouted";
  e.truceUntil = S.tick + 24;
  e.leads = false;
  e.isRebel = false;
  delete e.warStartTick;
  if (S.warAlloc) delete S.warAlloc[e.id];
  e.defeatWarned = false;
  e.riverStandoff = false;
  e.standoffLogged = false;
  e.bridgeProg = 0;
  S.warScore[e.id] = 0;
  e.rel = clamp(Math.max(-15, e.rel + 15), -100, 100);
  const beforeFood = foodUnits();
  FOOD_ORDER.forEach((f) => addRes(f, -stock(f) * 0.3));
  const lostFood = Math.max(0, beforeFood - foodUnits());
  for (const k in S.res)
    if (RES[k] && RES[k][2] !== "food") addRes(k, -stock(k) * 0.2);
  e.food += lostFood;
  const lostPop = Math.min(S.demo.a, Math.max(1, Math.round(popTotal() * 0.1)));
  if (lostPop > 0) {
    S.demo.a -= lostPop;
    S.stats.deaths += lostPop;
    if (typeof capJobsToAdults === "function") capJobsToAdults();
  }
  S.stability = clamp(S.stability - 15, 0, 100);
  const rd = rulingDyn();
  if (rd) rd.rep = Math.max(0, rd.rep - 10);
  if (S.map && Array.isArray(S.map.tiles)) {
    const outer = S.map.tiles
      .filter(
        (t) =>
          t.owned &&
          (Math.abs(t.x - S.map.cx) > 1 || Math.abs(t.y - S.map.cy) > 1),
      )
      .sort(
        (a, b) =>
          Math.hypot(a.x - e.mx, a.y - e.my) -
          Math.hypot(b.x - e.mx, b.y - e.my),
      )
      .slice(0, 3);
    outer.forEach((t) => (t.owned = false));
    if (outer.length) rebuildTerritory();
  }
  log(
    "war",
    "💀",
    `<b class="bad">Разгром!</b> Держава <b>${esc(e.name)}</b> принудила вас к тяжёлому миру (дань, потери${lostPop ? `: ${lostPop} чел.` : ""} и уступка пограничных земель).`,
  );
  toast(`Поражение: ${e.name}`, "bad", "🏳️");
  SFX.raid();
  D.world = 1;
  D.map = 1;
  D.people = 1;
  if (typeof maybeAutoPause === "function")
    maybeAutoPause("war", `Автопауза: поражение в войне с ${e.name}!`);
}

function aiDefensePower(e) {
  if (!e) return 0;
  let fort = e.stage * 5 + e.era * 3;
  if (has("chariot")) fort *= 0.85;
  if (has("siege")) fort *= 0.6;
  if (has("gunpowder")) fort *= 0.75;
  if (has("aviation")) fort *= 0.55;
  return e.mil + fort;
}
function warsTick() {
  S.world.ents.forEach((e) => {
    if (e.status !== "war") return;
    if (!aiCanReachWar(e)) {
      e.riverStandoff = true;
      if (!e.standoffLogged) {
        e.standoffLogged = true;
        log(
          "war",
          "🌊",
          `<b>Стояние на берегах:</b> армии <b>${esc(e.name)}</b> и вашего поселения разделены водой — бои остановлены, враг готовит переправу.`,
        );
      }
      tryAiBuildBridge(e, true);
      if (!aiCanReachWar(e)) return;
    }
    e.riverStandoff = false;
    e.standoffLogged = false;
    S.flags.lastCombat = S.tick;
    const our =
      typeof militaryPowerOnFront === "function"
        ? militaryPowerOnFront(e)
        : militaryPower();
    const their = aiDefensePower(e);
    let d = ((our - their) / (our + their + 1)) * 10 + (rnd() * 6 - 3);
    const r = ruler();
    const regent =
      S.flags && S.flags.regent && S.regentId != null ? byId(S.regentId) : null;
    const leader = S.flags && S.flags.regent ? regent : r;
    if (e.leads && leader && leader.alive) {
      const leadBonus =
        3 + (leader.traits && leader.traits.includes("brave") ? 1.5 : 0);
      d += leadBonus;
      leader.health -= 2 + rnd() * 3;
      if (leader.health <= 0) {
        e.leads = false;
        d -= leadBonus;
        killPerson(
          leader,
          leader.sex === "f" ? "пала во главе войска" : "пал во главе войска",
        );
        if (S.gameOver) return;
      }
    }
    S.warScore[e.id] = (S.warScore[e.id] || 0) + d;
    applyFrontlineCasualties(e, our, their);
    const sc = S.warScore[e.id];
    if (sc >= 100) resolveWarVictory(e);
    else if (sc <= -100) resolveWarDefeat(e);
    else if (sc <= -60 && !e.defeatWarned) {
      e.defeatWarned = true;
      triggerEventById("defeat", { en: e.name, eid: e.id });
    }
  });
  const warIds = new Set(
    S.world.ents.filter((e) => e.status === "war").map((e) => String(e.id)),
  );
  if (warIds.size > 0) {
    const rW = ruler();
    const dipL = rW && rW.alive ? lvl(rW, "dip") : 0;
    const warDrain = Math.max(
      0.25,
      (1.0 - Math.min(0.5, dipL * 0.05)) * (has("feudalism") ? 0.65 : 1),
    );
    S.world.ents.forEach((v) => {
      if (v.status === "vassal") {
        v.rel = clamp(v.rel - warDrain, -100, 100);
      }
    });
  }
  for (const id in S.warScore) {
    if (!warIds.has(id)) delete S.warScore[id];
  }
}

/* === ПЕРЕНЕСЕНО из neighbors.js: авто-тик мировой дипломатии (разведка/послы/умиротворение) === */
function autoWorldTick(newYear) {
  if (!S || !S.world || !Array.isArray(S.world.ents)) return;
  if (!S.autoCfg || !S.autoCfg.master) return;

  // 1. Служба разведки (по 1 неизвестному племени в год при запасе еды)
  if (newYear && typeof isAutoOn === "function" && isAutoOn("autoScout")) {
    const wilds = S.world.ents.filter((e) => e.status === "wild");
    const target =
      wilds.find(
        (e) =>
          typeof isWaterCrossExtraCost !== "function" ||
          !isWaterCrossExtraCost(e),
      ) || wilds[0];
    if (target) {
      const cost =
        typeof scoutCostFor === "function" ? scoutCostFor(target) : scoutCost();
      const safeFood = Math.max(cost + 10, (S.trend.need || popTotal()) * 2.5);
      if (foodUnits() >= safeFood) {
        removeFood(cost);
        target.status = "scouted";
        S.knowledge += 2;
        log(
          "world",
          "🧭",
          `Служба разведки: открыт народ <b>${esc(target.name)}</b> (жителей: ${fmt(target.pop)}).`,
        );
        D.world = 1;
        D.map = 1;
      }
    }
  }

  // 2. Послы (раз в год на Новый год, сближение с отмеченными соседями до отношений 65)
  if (newYear && typeof isAutoOn === "function" && isAutoOn("autoDiplomacy")) {
    const validTarget = (e) =>
      e &&
      e.status !== "wild" &&
      e.status !== "war" &&
      !["conquered", "assimilated", "vassal", "union"].includes(e.status);

    if (Array.isArray(S.autoCfg.ambassadors)) {
      const remaining = [];
      for (const id of S.autoCfg.ambassadors) {
        const ent = S.world.ents.find((x) => x.id === id);
        if (validTarget(ent)) {
          remaining.push(id);
        } else if (ent) {
          const reason = ["conquered", "assimilated", "vassal"].includes(
            ent.status,
          )
            ? "земли присоединены"
            : ent.status === "war"
              ? "началась война"
              : "цель недоступна";
          log(
            "world",
            "🕊️",
            `Посол отозван: народ <b>${esc(ent.name)}</b> (${reason}).`,
          );
          D.world = 1;
        }
      }
      S.autoCfg.ambassadors = remaining;
    }

    let targets = [];
    if (S.autoCfg.ambassadors && S.autoCfg.ambassadors.length > 0) {
      targets = S.autoCfg.ambassadors
        .map((id) => S.world.ents.find((x) => x.id === id))
        .filter(validTarget);
    } else {
      const best = S.world.ents
        .filter((e) => validTarget(e) && e.rel < 35)
        .sort((a, b) => b.rel - a.rel)[0];
      if (best) targets = [best];
    }

    let sent = 0;
    const maxR = typeof maxTradeRoutes === "function" ? maxTradeRoutes() : 99;
    for (const e of targets) {
      if (sent >= 2) break;
      if (e.rel < 35) {
        const cost =
          typeof giftCostFor === "function"
            ? giftCostFor(e)
            : typeof giftCostOf === "function"
              ? giftCostOf(e)
              : 10 + S.stage * 5;
        const safeFood = Math.max(cost * 2, (S.trend.need || popTotal()) * 4);
        if (foodUnits() < safeFood) break;
        removeFood(cost);
        e.rel = clamp(Math.min(35, e.rel + 8), -100, 100);
        sent++;
        log(
          "world",
          "🕊️",
          `Послы укрепили отношения с народом <b>${esc(e.name)}</b> (${Math.round(e.rel)}).`,
        );
        D.world = 1;
      }
      if (
        e.status === "scouted" &&
        e.rel >= 10 &&
        (typeof canReachPeace !== "function" || canReachPeace(e)) &&
        (typeof aiDealEval !== "function" || aiDealEval(e, "trade").ok)
      ) {
        const used = S.world.ents.filter((z) => z.status === "trade").length;
        const tCost = typeof tradeCostOf === "function" ? tradeCostOf(e) : 12;
        const safeTradeFood = Math.max(
          tCost * 2,
          (S.trend.need || popTotal()) * 4,
        );
        if (used < maxR && foodUnits() >= safeTradeFood) {
          removeFood(tCost);
          e.status = "trade";
          log(
            "world",
            "🤝",
            `Послы открыли торговлю: <b>${esc(e.name)}</b> (−${tCost} 🍖).`,
          );
          D.world = 1;
          D.map = 1;
        }
      }
    }
  }

  // 3. Авто-умиротворение вассалов и покорённых при просадке отношений (< 30)
  if (typeof isAutoOn === "function" && isAutoOn("autoPacify")) {
    const minKeep = Math.max(0, Number(S.autoCfg.autoPacifyMinFood) || 0);
    const r = ruler();
    const dipB = r && r.alive ? Math.round(lvl(r, "dip") * 0.35) : 0;
    const charmB =
      r && r.alive && r.traits && r.traits.includes("charming") ? 3 : 0;

    // Авто-дары работают каждый сезон, пока лояльность < 30 (не чаще 1 раза в сезон на соседа)
    const targets = S.world.ents
      .filter(
        (e) =>
          ["vassal", "conquered"].includes(e.status) &&
          e.rel < 30 &&
          e.lastPacifyTick !== S.tick,
      )
      .sort((a, b) => a.rel - b.rel);

    let sentPacify = 0;
    for (const e of targets) {
      if (sentPacify >= 2) break;
      const giftCost =
        typeof giftCostOf === "function" ? giftCostOf(e) : 10 + S.stage * 5;
      if (foodUnits() - giftCost < minKeep) break;
      removeFood(giftCost);
      e.lastPacifyTick = S.tick;
      e.rel = clamp(Math.min(75, e.rel + 8 + dipB + charmB), -100, 100);
      sentPacify++;
      log(
        "world",
        "🎁",
        `Авто-умиротворение: отправлен дар народу <b>${esc(e.name)}</b> (лояльность: ${Math.round(e.rel)}).`,
      );
      D.world = 1;
    }
  }
}

export {
  aiDefensePower, aiTechIdx, aiTick, aiWeapon, autoWorldTick, genEntity,
  genRegion, knMultAI, loseAbstractWarriors, militaryPowerOnFront, setWarAllocation, warFrontShare,
  warsTick, worldTick,
};
