"use strict";
/* economy/core.js — базовые операции экономики (план «Переезд на ES»,
 * 5.1, задача № 4): выделено из economy.js. Производство и потребление
 * (produce/consume/applySpoilage), общие коэффициенты (toolMult,
 * constructCoeff, minerYields). Сюда же планируется реестр сезонных
 * тиков (раздел 4.2 плана). */
import {
  bcount, effBcount, eraAvg, has, jlvl, jobCapPlaces, jobReady, knMult, log, maybeAutoPause, namedWorkers, popTotal, realmPop, reconcileJobsBySource, rulingDyn, spouseOf, stabilityState, totalDemo, warHeat, workersOf,
} from "../util.js";
import {
  S, addRes, age, alive, byId, foodUnits, lvl, removeFood, ruler, stock,
} from "../state.js";
import {
  ANIMALS, DIFF, FISH, FOOD_JOBS, FOOD_ORDER, JOBS, RES, SKILLS,
} from "../data.js";
import {
  clamp, skillMult,
} from "../core/calc.js";
import {
  isAutoOn,
} from "../automation.js";
import {
  T, fishOnce, fishTable, floraSeasonTick, huntOnce, plantTrees, stockAnimals, stockFish, takeFlora, takeMin, takeTrees,
} from "../map.js";
import {
  chance, irnd, rnd,
} from "../core/rng.js";
import {
  esc,
} from "../core/format.js";
import {
  killPerson,
} from "../people.js";
import {
  D,
} from "../ui.js";
import {
  gameOverFn,
} from "../app/boot.js";

import {
  autoToolTarget, craftSupportStats,
} from "./craft.js";
import {
  farmerFertilizerReq, farmerFertilizerShare,
} from "./food.js";
import {
  syncForeignDynJobs,
} from "./workers.js";
import {
  toolWearTick,
} from "./tools.js";

function toolMult(job) {
  const w = Math.max(1, workersOf(job).count);
  const axes = stock("axe") + stock("bronzetool") * 2;
  const tb = job !== "craft" ? craftSupportStats().toolBoost : 1;
  let m = 1;
  if (job === "wood" || job === "knap")
    m = 1 + 0.2 * Math.min(2, axes / w) * tb;
  if (job === "hunt") {
    m *= 1 + 0.25 * Math.min(1, stock("spear") / w) * tb;
    if (has("dog")) m *= 1.15;
  }
  if (job === "fish") m *= 1 + 0.2 * Math.min(4, stock("net") / w) * tb;
  if (job === "farmer") {
    m *= 1 + 0.25 * Math.min(3, effBcount("field"));
    m *= 1 + 0.3 * Math.min(3, stock("plow")) * tb;
    m *= 1 + 0.25 * farmerFertilizerShare();
    if (has("aqueduct")) m *= 1.1;
  }
  if (job === "herder" || job === "rancher")
    m *= 1 + 0.3 * Math.min(2, effBcount("pen"));
  if (job === "miner" && effBcount("mine") > 0)
    m *= 1 + 0.5 * Math.min(5, effBcount("mine"));
  if (job === "sailor") {
    m *= 1 + 0.2 * Math.min(3, stock("sail")) * tb;
    if (effBcount("port") > 0) m *= 1 + 0.5 * Math.min(2, effBcount("port"));
  }
  m *= 1 + 0.15 * Math.min(2, effBcount("power"));
  if (has("robotics")) m *= 1.2;
  if (FOOD_JOBS.includes(job)) m *= DIFF[S.diff].food;
  if (typeof stabilityState === "function") {
    const st = stabilityState();
    m *= FOOD_JOBS.includes(job) ? st.foodProd : st.prod;
  }
  if (S.flags.regent) m *= 0.85;
  if (S.flags.usurpUntil && S.tick < S.flags.usurpUntil) m *= 0.85;
  return m;
}

/* Каменное дело ускоряет стройку: +2%/ур. обработки камня, +5%/ур. каменного дела, +8%/ур. зодчества. */

function constructCoeff() {
  let knap = 0,
    mason = 0,
    arch = 0;
  alive()
    .filter((p) => p.job === "builder" || p.job === "knap")
    .forEach((p) => {
      knap = Math.max(knap, lvl(p, "knap"));
      mason = Math.max(mason, lvl(p, "mason"));
      arch = Math.max(arch, lvl(p, "arch"));
    });
  let c = 1 + knap * 0.02 + mason * 0.05 + arch * 0.08;
  if (has("construction")) c *= 1.25;
  if (has("roads")) c *= 1.2;
  if (has("concrete")) c *= 1.4;
  if (has("gothic")) c *= 1.15;
  if (has("railway")) c *= 1.4;
  return Math.min(6, c);
}

function minerYields() {
  const y = { stone: 0.5, sand: 1, flint: 0.4 };
  if (has("mining")) {
    y.copperOre = 1.2;
    y.tinOre = 0.7;
    y.coal = 0.4;
  }
  if (has("iron_t")) y.ironOre = 1.2;
  if (has("gunpowder")) {
    y.saltpeter = 0.7;
    y.sulfur = 0.4;
  }
  if (has("petrochem")) y.oil = 1.4;
  if (has("electricity")) y.bauxite = 1;
  if (has("atom_t")) y.uranium = 0.6;
  return y;
}

function produce(s) {
  if (typeof reconcileJobsBySource === "function") reconcileJobsBySource();
  syncForeignDynJobs(s);
  let foodIn = 0,
    knIn = 0;
  const heat = warHeat();
  S.trend.huntMeat = 0;
  S.trend.fishMeat = 0;
  S.trend.felled = 0;
  S.trend.planted = 0;
  S.trend.caught = 0;
  S.trend.killed = 0;
  for (const j in JOBS) {
    const ready = jobReady(j);
    if (!ready.ok) continue;
    const w = workersOf(j);
    if (w.count === 0) continue;
    const maxPlaces =
      typeof jobCapPlaces === "function" ? jobCapPlaces(j) : Infinity;
    const effectiveCount = Number.isFinite(maxPlaces)
      ? Math.min(w.count, maxPlaces)
      : w.count;
    if (effectiveCount <= 0) continue;
    const def = JOBS[j],
      tm = toolMult(j),
      sm = skillMult(w.avg);
    const power = effectiveCount * sm * tm;
    if (j === "hunt") {
      const eco = typeof isAutoOn === "function" && isAutoOn("ecoGuard");
      const spearDiv = 1 + Math.min(3, stock("spear") / Math.max(1, w.count));
      const runHunter = (lvlVal, person) => {
        const x = 0.5 + 0.05 * Math.max(0, lvlVal);
        const n = Math.floor(x) + 1;
        const x1 = x / n;
        const dangers = [];
        for (let i = 0; i < n; i++) {
          if (T.animalTotal < 1 || (eco && T.animalTotal <= 6)) break;
          const r = huntOnce(tm * x1, eco ? 2 : 0);
          if (!r) break;
          const a = ANIMALS[r.sp];
          if (a) {
            dangers.push({ a, d: (a.danger * 0.12) / spearDiv });
            if (!r.miss) {
              addRes("meat", a.meat);
              addRes("hides", a.hide);
              addRes("bone", a.bone);
              foodIn += a.meat;
              S.trend.huntMeat += a.meat;
              S.trend.killed++;
            }
          }
        }
        if (dangers.length > 0) {
          const actualN = dangers.length;
          const k =
            dangers.reduce((sum, item) => sum + item.d, 0) /
            (actualN * actualN);
          if (chance(k)) {
            const worst = dangers.reduce((a, b) => (b.d > a.d ? b : a));
            if (person && person.alive) {
              person.health -= 18 + irnd(18);
              log(
                "people",
                "🤕",
                `${esc(person.name)} ${person.sex === "f" ? "ранена" : "ранен"} зверем (${worst.a.n}).`,
              );
              if (person.health <= 0)
                killPerson(
                  person,
                  person.sex === "f" ? "погибла на охоте" : "погиб на охоте",
                );
            } else if (!person && S.demo.a > 0 && chance(0.25)) {
              S.demo.a--;
              if ((S.jobs.hunt || 0) > 0) S.jobs.hunt--;
              S.stats.deaths++;
              log("people", "💀", `Охотник погиб на охоте (${worst.a.n}).`);
              D.people = 1;
              D.status = 1;
            }
          }
        }
      };

      w.named.forEach((p) => {
        if (p.alive) runHunter(jlvl(p, "hunt"), p);
      });
      const totalAbHunt = w.ab + (w.foreignAb || 0);
      for (let i = 0; i < totalAbHunt; i++) {
        if (T.animalTotal < 1 || (eco && T.animalTotal <= 6)) break;
        runHunter(eraAvg(), null);
      }
    } else if (j === "fish") {
      const eco = typeof isAutoOn === "function" && isAutoOn("ecoGuard");
      const attempts = Math.max(1, Math.round(w.count * 3 * sm));
      for (let i = 0; i < attempts; i++) {
        if (eco && T.fishTotal <= 12) break;
        const r = fishOnce(tm * sm, eco ? 2 : 0);
        if (r && !r.miss) {
          const ft = fishTable(),
            f = ft[r.sp] || FISH[r.sp];
          if (f) {
            addRes("fish", f.meat);
            foodIn += f.meat;
            S.trend.fishMeat += f.meat;
            S.trend.caught++;
          }
        }
      }
    } else if (j === "wood") {
      const eco = typeof isAutoOn === "function" && isAutoOn("ecoGuard");
      const maxCut = eco ? Math.max(0, T.trees - 15) : Infinity;
      const fell = takeTrees(Math.min(power * 1.0, maxCut));
      addRes("wood", fell * 3);
      addRes("sticks", fell * 2);
      S.trend.felled += fell;
    } else if (j === "knap" || j === "miner") {
      const y = j === "miner" ? minerYields() : def.y(s);
      for (const r in y) {
        const got = takeMin(r, y[r] * power);
        addRes(r, got);
      }
    } else if (j === "gather") {
      const y = def.y(s);
      const b =
        typeof takeFlora === "function"
          ? takeFlora("berry", "berryCap", y.berries * power)
          : Math.min(y.berries * power, T.berryCap * sm * tm);
      const f =
        typeof takeFlora === "function"
          ? takeFlora("fiber", "fiberCap", y.fiber * power)
          : Math.min(y.fiber * power, T.fiberCap * sm * tm);
      const h =
        typeof takeFlora === "function"
          ? takeFlora("herb", "herbCap", y.herbs * power)
          : Math.min(y.herbs * power, T.herbCap * sm * tm);
      addRes("berries", b);
      addRes("fiber", f);
      addRes("herbs", h);
      foodIn += b;
    } else if (j === "forester") {
      const n = plantTrees(power * 3 * (1 + effBcount("nursery")));
      S.trend.planted += n;
    } else if (j === "fishfarmer") {
      stockFish(power * 4 * (1 + effBcount("fishpond")));
    } else if (j === "baker") {
      const flourAvail = Math.floor(stock("flour"));
      if (flourAvail >= 2) {
        const lim =
          typeof isAutoOn === "function" && isAutoOn("craftLimits")
            ? autoToolTarget("bread")
            : Infinity;
        const curBread = stock("bread");
        const room = Math.max(0, lim - curBread);
        if (room > 0) {
          const maxBatches = Math.floor(flourAvail / 2);
          const wantBatches = Math.min(
            maxBatches,
            Math.ceil(room / 3),
            Math.max(1, Math.round(power * 1.8)),
          );
          if (wantBatches > 0) {
            const spentFlour = wantBatches * 2;
            const gotBread = wantBatches * 3;
            addRes("flour", -spentFlour);
            addRes("bread", gotBread);
            foodIn += gotBread * RES.bread[4];
            S.stats.crafts.bread = (S.stats.crafts.bread || 0) + gotBread;
          }
        }
      }
    } else if (j === "herder" || j === "rancher") {
      const y = def.y(s);
      for (const r in y) {
        const amt = y[r] * power;
        addRes(r, amt);
        if (RES[r][2] === "food") foodIn += amt * RES[r][4];
      }
      if (effBcount("pen") > 0) {
        stockAnimals(power * (j === "rancher" ? 0.8 : 0.6));
      }
    } else {
      const y = def.y(s);
      for (const r in y) {
        const amt = y[r] * power;
        addRes(r, amt);
        if (RES[r][2] === "food") foodIn += amt * RES[r][4];
      }
      if (j === "farmer" && has("farming") && stock("bonemeal") > 0) {
        const req = farmerFertilizerReq(w.count, s);
        const spent = Math.min(stock("bonemeal"), req);
        if (spent > 0) addRes("bonemeal", -spent);
      }
    }
    if (def.kn) {
      let k = def.kn * power;
      const curN = w.named.filter(
        (p) => p.traits && p.traits.includes("curious"),
      ).length;
      if (curN > 0 && w.count > 0) k *= 1 + (0.2 * curN) / w.count;
      if (j === "scientist") {
        const libC =
          typeof effBcount === "function"
            ? effBcount("library")
            : bcount("library");
        const uniC =
          typeof effBcount === "function" ? effBcount("uni") : bcount("uni");
        k *= 1 + 0.15 * Math.min(3, libC) + 0.2 * Math.min(3, uniC);
      }
      if (
        (j === "scientist" || j === "engineer") &&
        S.flags &&
        S.flags.sciUnpaid
      ) {
        k *= 0.65;
      }
      knIn += k;
    }
    w.named.forEach((p) => {
      let sk = def.sk;
      while (SKILLS[sk] && SKILLS[sk][2] && p.sk[SKILLS[sk][2]] != null)
        sk = SKILLS[sk][2];
      let g = 5.2 + rnd() * 1.2;
      if (j === "warrior") g *= heat;
      if (j === "healer") g = 3.2 + rnd() * 1.0;
      if (p.traits && p.traits.includes("diligent")) g *= 1.2;
      if (p.traits && p.traits.includes("lazy")) g *= 0.85;
      if (j === "warrior" && p.traits && p.traits.includes("brave")) g *= 1.25;
      const ch = p.childApprentice != null ? byId(p.childApprentice) : null;
      if (ch && ch.alive && age(ch) >= 6 && age(ch) < 16) {
        let csk = JOBS[j].sk;
        while (SKILLS[csk] && SKILLS[csk][2] && ch.sk[SKILLS[csk][2]] != null)
          csk = SKILLS[csk][2];
        const mLevel = lvl(p, sk);
        const mentorMult = clamp(0.2 + mLevel * 0.006, 0.2, 0.85);
        ch.sk[csk] = (ch.sk[csk] || 0) + g * mentorMult;
        g *= 0.75;
      }
      p.sk[sk] = (p.sk[sk] || 0) + g;
    });
    if (Array.isArray(S.dyn)) {
      const rd = rulingDyn();
      const rdId = rd ? rd.id : null;
      S.dyn.forEach((d) => {
        if (!d || d.alive === false) return;
        const cnt = d.id === rdId ? S.jobs[j] || 0 : (d.jobs && d.jobs[j]) || 0;
        if (cnt > 0) {
          if (!d.skillPool) d.skillPool = {};
          const gain =
            (0.5 + (d.spec === j ? 0.35 : 0)) * Math.min(2, 1 + cnt * 0.05);
          d.skillPool[j] = Math.min(360, (d.skillPool[j] || 0) + gain);
        }
      });
    }
  }
  if (heat > 1 && !S.flags.heatLogged) {
    S.flags.heatLogged = true;
    log("war", "⚔️", "<b>Война куёт воинов:</b> опыт воинского дела ×2.5.");
  }
  if (heat === 1) S.flags.heatLogged = false;
  addRes("meat", Math.min(6, stock("trap")) * 0.4);
  foodIn += Math.min(6, stock("trap")) * 0.4;
  knIn +=
    effBcount("hearth") * 0.5 +
    effBcount("library") * 1.5 +
    effBcount("uni") * 4;
  const r = ruler();
  const regent =
    S.flags && S.flags.regent && S.regentId != null ? byId(S.regentId) : null;
  const effLeader = regent && regent.alive ? regent : r;
  if (effLeader && effLeader.alive) {
    knIn +=
      0.2 +
      (effLeader.traits.includes("wise") ? 0.4 : 0) +
      (effLeader.traits.includes("curious") ? 0.2 : 0);
    let rsk = "rule";
    while (
      SKILLS[rsk] &&
      SKILLS[rsk][2] &&
      effLeader.sk[SKILLS[rsk][2]] != null
    )
      rsk = SKILLS[rsk][2];
    effLeader.sk[rsk] = (effLeader.sk[rsk] || 0) + 4.5;
  }
  knIn += 0.1 + Math.min(2, popTotal() * 0.008);
  knIn *= knMult() * DIFF[S.diff].kn;
  if (r && r.alive && r.traits.includes("farsight")) knIn *= 1.15;
  knIn *= 1 + 0.02 * Math.min(10, stock("book"));
  knIn *= 1 + 0.02 * Math.min(3, stock("spyglass"));
  if (has("math")) knIn *= 1.15;
  if (has("printing")) knIn *= 1.2;
  if (has("internet")) knIn *= 1.3;
  if (typeof stabilityState === "function") knIn *= stabilityState().kn;
  let tributeFood = 0,
    tributeKn = 0,
    tributeCoins = 0;
  const leaderDip = effLeader && effLeader.alive ? lvl(effLeader, "dip") : 0;
  let tradeMult =
    1 +
    leaderDip * 0.02 +
    (has("coin") ? 0.25 : 0) +
    (has("banking") ? 0.5 : 0) +
    (has("trireme") ? 0.3 : 0) +
    (has("ocean") ? 0.3 : 0) +
    (has("roads") ? 0.1 : 0) +
    0.2 * Math.min(3, stock("sail")) +
    0.08 * Math.min(3, stock("spyglass")) +
    0.5 * Math.min(2, effBcount("port"));
  if (typeof stabilityState === "function") tradeMult *= stabilityState().trade;
  let tradeN = 0,
    subN = 0,
    holdN = 0;
  const specGain = {};
  const addSpec = (id, amt) => {
    if (id && RES[id]) specGain[id] = (specGain[id] || 0) + amt;
  };
  S.world.ents.forEach((e) => {
    if (e.status === "trade" || e.status === "union") {
      const dim = 1 / (1 + 0.2 * tradeN++);
      addSpec(e.spec, 0.5 * tradeMult * dim);
      tributeFood += 0.4 * tradeMult * dim;
      tributeKn += 0.15 * dim;
      if (has("coin")) tributeCoins += 1.5 * tradeMult * dim;
      if (e.rel < 65) e.rel = clamp(Math.min(65, e.rel + 0.3), -100, 100);
    }
    if (["vassal", "conquered", "assimilated"].includes(e.status)) {
      const dim = 1 / (1 + 0.2 * subN++);
      const m =
        (has("feudalism") ? 1.3 : 1) *
        (has("railway") ? 1.3 : 1) *
        (has("moon") ? 1.5 : 1);
      tributeFood += (e.stage + 1) * 0.6 * m * dim;
      addSpec(e.spec, 0.35 * m * dim);
      tributeKn += (e.stage + 1) * 0.12 * m * dim;
      if (has("law") || has("feudalism"))
        tributeCoins += (e.stage + 1) * 0.8 * m * dim;
    }
  });
  S.holdings.forEach((h) => {
    const dim = 1 / (1 + 0.15 * holdN++);
    tributeFood += (h.stage + 1) * 0.5 * dim;
    tributeKn += (h.stage + 1) * 0.1 * dim;
    addSpec(h.spec, 0.3 * dim);
    if (has("law") || has("feudalism"))
      tributeCoins += (h.stage + 1) * 0.6 * dim;
  });
  tributeFood = Math.min(50, tributeFood);
  tributeKn = Math.min(12, tributeKn);
  tributeCoins = Math.min(60, tributeCoins);
  for (const k in specGain) addRes(k, Math.min(6, specGain[k]));
  if (tributeCoins > 0) addRes("coins", tributeCoins);
  const coinOut = (S.trend && S.trend.upkeep && S.trend.upkeep.coins) || 0;
  S.trend.coins = tributeCoins - coinOut;
  foodIn += tributeFood;
  knIn += tributeKn;
  if (tributeFood > 0) {
    addRes("meat", (tributeFood * 0.5) / RES.meat[4]);
    addRes("grain", (tributeFood * 0.5) / RES.grain[4]);
  }
  const healers = workersOf("healer");
  alive().forEach((p) => {
    p.health = clamp(p.health + 1, 0, 100);
  });
  if (healers.count > 0) {
    const wounded = alive()
      .filter((p) => p.health < 100)
      .sort((a, b) => a.health - b.health)
      .slice(0, Math.round(healers.count * 2));
    const baseBonus = has("medicine") ? 4 : 2;
    const maxBonus = Math.min(8, baseBonus * skillMult(healers.avg));
    let patientsTreated = 0;
    wounded.forEach((p) => {
      let healAmt = 0.5;
      if (stock("herbs") >= 0.5) {
        addRes("herbs", -0.5);
        healAmt = maxBonus;
        patientsTreated++;
      }
      p.health = clamp(p.health + healAmt, 0, 100);
    });
    if (patientsTreated > 0) {
      const burst = Math.min(6, patientsTreated * 1.5);
      namedWorkers("healer").forEach((hl) => {
        let sk = "heal";
        while (SKILLS[sk] && SKILLS[sk][2] && hl.sk[SKILLS[sk][2]] != null)
          sk = SKILLS[sk][2];
        hl.sk[sk] = (hl.sk[sk] || 0) + burst;
      });
    }
  }
  toolWearTick(s, heat);
  if (typeof floraSeasonTick === "function") floraSeasonTick(s);
  S.trend.food = foodIn;
  S.trend.kn = knIn;
  S.trend.foodIn = foodIn;
  S.trend.spoil = 0;
}

function applySpoilage() {
  let spoilMult =
    1 -
    Math.min(
      0.85,
      effBcount("store") * 0.1 +
        effBcount("hearth") * 0.05 +
        Math.min(4, stock("basket")) * 0.02 +
        Math.min(4, stock("pot")) * 0.03 +
        (has("drying") ? 0.1 : 0),
    );
  const rr = ruler();
  if (rr && rr.alive && rr.traits && rr.traits.includes("thrifty"))
    spoilMult *= 0.85;
  let spoil = 0;
  for (const f of FOOD_ORDER) {
    const loss = ((stock(f) * RES[f][3]) / 400) * spoilMult;
    addRes(f, -loss);
    spoil += loss * RES[f][4];
  }
  return spoil;
}

function consume(s) {
  let need = 0;
  alive().forEach(
    (p) =>
      (need +=
        (age(p) < 12 ? 0.5 : 1) *
        (p.traits && p.traits.includes("ascetic") ? 0.7 : 1)),
  );
  if (!S.demo || typeof S.demo !== "object") S.demo = { a: 0, c: 0, e: 0 };
  S.demo.a = Math.max(0, Number(S.demo.a) || 0);
  S.demo.c = Math.max(0, Number(S.demo.c) || 0);
  S.demo.e = Math.max(0, Number(S.demo.e) || 0);
  const td = typeof totalDemo === "function" ? totalDemo() : S.demo;
  need += td.a + td.e + td.c * 0.5;
  const clothed = stock("clothes") >= popTotal() * 0.3;
  const coldHearth = s === 3 && effBcount("hearth") === 0;
  if (s === 3) {
    need *= (clothed ? 1.1 : 1.3) + (coldHearth ? 0.1 : 0);
    if (stock("clothes") >= 1) {
      const w = Math.min(stock("clothes"), popTotal() * 0.01);
      const lost = Math.floor(w) + (chance(w % 1) ? 1 : 0);
      if (lost > 0) addRes("clothes", -lost);
    }
  }
  const activeWars =
    S.world && Array.isArray(S.world.ents)
      ? S.world.ents.filter((e) => e.status === "war").length
      : 0;
  if (activeWars > 0) {
    need += workersOf("warrior").count * 0.5 * Math.min(3, activeWars);
  }
  if (!Number.isFinite(need) || need < 0) need = 0;
  S.trend.need = need;
  const beforeFood = foodUnits();
  const lacked = !removeFood(need);
  S.trend.food -= beforeFood - foodUnits();
  const spoil = applySpoilage();
  S.trend.spoil = spoil;
  S.trend.food -= spoil;
  if (lacked) {
    S.hunger++;
    S.stability = clamp(S.stability - 4, 0, 100);
    alive().forEach((p) => (p.health = clamp(p.health - 5, 0, 100)));
    if (S.hunger === 1)
      log(
        "people",
        "🍽️",
        "<b class='bad'>Голод.</b> Пищи не хватило — в народе растёт недовольство правителем.",
      );
    if (S.hunger === 1 && typeof maybeAutoPause === "function")
      maybeAutoPause("crisis", "Автопауза: в поселении начался голод!");
    const r = ruler();
    if (r && r.alive && r.health <= 0)
      killPerson(r, r.sex === "f" ? "угасла от голода" : "угас от голода");
  } else S.hunger = 0;
  if (popTotal() <= 0) {
    gameOverFn("Народ вымер. Последний костёр погас над пустой землёй.");
    return;
  }
  const curR = ruler();
  if (
    popTotal() === 1 &&
    curR &&
    curR.alive &&
    spouseOf(curR) == null &&
    age(curR) >= 50
  ) {
    gameOverFn(
      "Последний хранитель костра остался один на склоне лет. Род угас без потомков.",
    );
    return;
  }
  S.stats.peakPop = Math.max(S.stats.peakPop || 0, realmPop());
}
/* === Реестр сезонных тиков экономики (план 4.2) ===
 * Порядок задаётся явными списками фаз ниже, а НЕ порядком регистрации
 * или импортов. Симуляция зовёт реестр в двух точках сезона: фаза
 * "production" (до досрочного выхода при game over — тот остаётся в
 * simulation.js) и фаза "build" (после mapSeason). Годовая логика
 * остаётся внутри upkeepTick(s, newYear). Подтики — runSubTicks(dt)
 * из subTickStep. Привязку имён к функциям делает economy/index.js.
 * Порядок зафиксирован тестом test/economy_tick_order.test.mjs. */
const SEASON_PHASES = {
  production: ["autoWorkersTick", "upkeepTick", "produce", "consume"],
  build: ["autoCraftTick", "buildTick", "autoHousingTick"],
};
const SUB_TICKS = ["buildSubTick"];
const TICK_FNS = new Map();

function registerSeasonTick(name, fn) {
  TICK_FNS.set(name, fn);
}
function registerSubTick(name, fn) {
  TICK_FNS.set(name, fn);
}
function runSeasonTicks(phase, s, newYear) {
  for (const name of SEASON_PHASES[phase]) TICK_FNS.get(name)(s, newYear);
}
function runSubTicks(dt) {
  for (const name of SUB_TICKS) TICK_FNS.get(name)(dt);
}

export {
  SEASON_PHASES, applySpoilage, constructCoeff, consume, minerYields, produce,
  registerSeasonTick, registerSubTick, runSeasonTicks, runSubTicks, toolMult,
};
