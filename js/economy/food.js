"use strict";
/* economy/food.js — продовольствие (план «Переезд на ES», 5.1, задача № 4):
 * выделено из economy.js. Оценки добычи (estHuntYield/estFishYield/
 * estJobFoodPerWorker), выбор пищевых профессий (pickBestFoodJob,
 * planNeedJobs), удобрения (farmerFertilizer*). */
import {
  S, alive, foodUnits, stock,
} from "../state.js";
import {
  defensePower, effBcount, eraAvg, has, isRecAutoOn, jlvl, jobCapPlaces, jobReady, popTotal, recUnlocked, workersOf,
} from "../util.js";
import {
  clamp, skillMult,
} from "../core/calc.js";
import {
  T, fishTable,
} from "../map.js";
import {
  ANIMALS, BUILDINGS, FISH, FOOD_JOBS, JOBS, RECIPES,
} from "../data.js";
import {
  jobAssignable,
} from "../professions.js";
import {
  isAutoOn,
} from "../automation.js";

import {
  toolMult,
} from "./core.js";
import {
  autoToolTarget,
} from "./craft.js";

function farmerFertilizerReq(count, s = S ? S.tick % 4 : 0) {
  if (count <= 0) return 0;
  return count * (s === 3 ? 0.125 : 0.25);
}

function farmerFertilizerShare(s = S ? S.tick % 4 : 0) {
  if (!S || !has("farming") || stock("bonemeal") <= 0) return 0;
  const fc = workersOf("farmer").count;
  if (fc <= 0) return stock("bonemeal") >= 0.25 ? 1 : 0;
  const req = farmerFertilizerReq(fc, s);
  return req > 0 ? clamp(stock("bonemeal") / req, 0, 1) : 0;
}

function estHuntYield(w, tm) {
  const tMap = typeof T !== "undefined" && T && T.animals ? T.animals : null;
  let totW = 0;
  if (tMap) for (const k in tMap) if (ANIMALS[k]) totW += tMap[k];
  const entries =
    totW > 0
      ? Object.keys(tMap)
          .filter((k) => ANIMALS[k])
          .map((k) => [ANIMALS[k], tMap[k] / totW])
      : Object.values(ANIMALS).map((a) => [a, 1 / Object.keys(ANIMALS).length]);

  let att = 0,
    meat = 0;
  const addH = (lv) => {
    const x = 0.5 + 0.05 * Math.max(0, lv);
    const n = Math.floor(x) + 1;
    const x1 = x / n;
    att += n;
    for (let i = 0; i < entries.length; i++) {
      const [a, wt] = entries[i];
      meat += n * wt * a.meat * clamp(a.diff * tm * x1, 0.03, 0.95);
    }
  };
  if (w && Array.isArray(w.named)) {
    w.named.forEach((p) => addH(jlvl(p, "hunt")));
    const abTot = (w.ab || 0) + (w.foreignAb || 0);
    for (let i = 0; i < abTot; i++) addH(eraAvg());
  } else {
    const cnt = (w && w.count) || 0;
    const lv = w && w.avg != null ? w.avg : eraAvg();
    for (let i = 0; i < cnt; i++) addH(lv);
  }
  return { att, meat };
}

function estFishYield(count, avgSkill, tm) {
  if (!count || count <= 0) return { att: 0, meat: 0 };
  const sm = skillMult(avgSkill != null ? avgSkill : eraAvg());
  const att = Math.max(1, Math.round(count * 3 * sm));
  const ft = typeof fishTable === "function" ? fishTable() : FISH;
  const tMap = typeof T !== "undefined" && T && T.fish ? T.fish : null;
  let totW = 0;
  if (tMap) for (const k in tMap) if (ft[k] || FISH[k]) totW += tMap[k];
  const entries =
    totW > 0
      ? Object.keys(tMap)
          .filter((k) => ft[k] || FISH[k])
          .map((k) => [ft[k] || FISH[k], tMap[k] / totW])
      : Object.values(ft).map((f) => [f, 1 / Object.keys(ft).length]);

  let perCast = 0;
  for (let i = 0; i < entries.length; i++) {
    const [f, wt] = entries[i];
    perCast += wt * f.meat * clamp(f.diff * tm * sm, 0.05, 0.97);
  }
  return { att, meat: att * perCast };
}

function estJobFoodPerWorker(j, s = S ? S.tick % 4 : 0) {
  const sm = skillMult(eraAvg());
  const tm = toolMult(j);
  if (j === "fish") return estFishYield(1, eraAvg(), tm).meat;
  if (j === "hunt") return estHuntYield({ count: 1, avg: eraAvg() }, tm).meat;
  if (j === "baker") return 3.5 * tm * sm;
  if (j === "herder") return (1.8 + 0.5) * tm * sm;
  if (j === "rancher") return 2.2 * tm * sm;
  if (j === "farmer") {
    const y = JOBS.farmer.y(s);
    return ((y.grain || 0) * 0.8 + (y.berries || 0)) * tm * sm;
  }
  if (j === "gather") return (JOBS.gather.y(s).berries || 0) * tm * sm;
  return 0;
}

function planNeedJobs(poolCount, opts = {}) {
  const pool = Math.max(0, Math.floor(Number(poolCount) || 0));
  const out = {};
  if (!S || pool <= 0) return out;

  const s = opts.season != null ? opts.season : S.tick % 4;
  const eco = opts.eco != null ? !!opts.eco : false;
  const canDo = (j) =>
    typeof jobAssignable === "function" ? jobAssignable(j) : jobReady(j).ok;
  const namedCnt = (j) => (JOBS[j] ? workersOf(j).named.length : 0);

  const millFlourRec = RECIPES.find((x) => x.id === "flour_mill");
  const canMillFlour =
    effBcount("mill") > 0 &&
    stock("grain") >= 3 &&
    millFlourRec &&
    recUnlocked(millFlourRec) &&
    typeof isRecAutoOn === "function" &&
    isRecAutoOn(millFlourRec);
  const bakeableFlour =
    stock("flour") +
    (canMillFlour
      ? Math.min(stock("grain"), Math.round(effBcount("mill") * 3) * 3)
      : 0);
  const breadNeedRoom =
    !(typeof isAutoOn === "function" && isAutoOn("craftLimits")) ||
    stock("bread") < autoToolTarget("bread");

  let rem = pool;
  const addJob = (j, n) => {
    const take = Math.min(rem, Math.max(0, Math.floor(n)));
    if (take <= 0) return 0;
    out[j] = (out[j] || 0) + take;
    rem -= take;
    return take;
  };
  const totalIn = (j) => namedCnt(j) + (out[j] || 0);

  // 0. Закреплённые игроком минимумы (замки) — резервируем в первую очередь
  if (S.jobLocks && typeof S.jobLocks === "object") {
    for (const j in S.jobLocks) {
      if (rem <= 0) break;
      const lk = Math.floor(Number(S.jobLocks[j]) || 0);
      if (lk > 0 && canDo(j)) addJob(j, lk);
    }
  }

  // 1. Потолки по ресурсам и состоянию поселения
  const trees = T ? T.trees : 0;
  const treesMax =
    T && Array.isArray(T.cells)
      ? T.cells.reduce((a, c) => a + (c.treesMax || 0), 0)
      : trees;
  const anim = T ? T.animalTotal : 0;
  const fish = T && T.water ? T.fishTotal : 0;
  const berryCap = T ? T.berryCap || 0 : 0;

  const capOf = (j) => {
    if (!canDo(j)) return 0;
    if (j === "hunt") {
      if (eco && anim <= 10) return 0;
      return Math.floor(anim / (eco ? 20 : 15));
    }
    if (j === "fish") {
      if (!T || !T.water || (eco && fish <= 20)) return 0;
      return Math.floor(fish / (eco ? 35 : 30));
    }
    if (j === "wood") {
      if (eco && trees <= 20) return 0;
      return Math.floor(trees / (eco ? 30 : 25));
    }
    if (j === "gather") {
      const yB = Math.max(
        0.5,
        JOBS.gather.y(s).berries * toolMult("gather") * skillMult(eraAvg()),
      );
      const maxForBerry = Math.max(
        1,
        Math.ceil((berryCap * (eco ? 1.0 : 1.25)) / yB),
      );
      return maxForBerry;
    }
    if (j === "builder") {
      if (!S.queue || S.queue.length === 0) return 0;
      const qLeft = S.queue.reduce((a, q) => a + Math.max(0, q.left || 0), 0);
      return clamp(Math.ceil(qLeft / 5), 1, Math.max(2, Math.ceil(pool * 0.3)));
    }
    if (j === "healer") {
      const wounded = alive().filter((p) => p.health < 90).length;
      if (stock("herbs") < 1 && wounded === 0) return pool >= 12 ? 1 : 0;
      return clamp(Math.ceil(Math.max(1, wounded) / 2), 1, 3);
    }
    if (j === "smelter") {
      const fc = effBcount("forge");
      if (fc <= 0) return 0;
      const hasRaw =
        (stock("copperOre") >= 2 ||
          stock("tinOre") >= 2 ||
          stock("ironOre") >= 2 ||
          stock("sand") >= 2) &&
        (stock("coal") >= 1 || stock("wood") >= 4);
      return hasRaw ? Math.min(3, Math.ceil(fc) + 1) : 0;
    }
    if (j === "forester") {
      if (trees >= Math.max(120, Math.round(treesMax * 0.85))) return 0;
      return Math.max(1, Math.ceil(pool * 0.15));
    }
    if (j === "fishfarmer") {
      if (!T || !T.water) return 0;
      if (fish >= 220) return 0;
      return Math.max(1, Math.ceil(pool * 0.12));
    }
    if (j === "craft") {
      return Math.max(1, Math.min(3, Math.ceil(pool * 0.12)));
    }
    if (j === "scientist") {
      return typeof jobCapPlaces === "function"
        ? jobCapPlaces("scientist")
        : 14;
    }
    if (j === "keeper") {
      return typeof jobCapPlaces === "function" ? jobCapPlaces("keeper") : 2;
    }
    if (j === "baker") {
      const maxP =
        typeof jobCapPlaces === "function" ? jobCapPlaces("baker") : 1;
      if (maxP <= 0 || !breadNeedRoom || bakeableFlour < 2) return 0;
      return Math.min(maxP, Math.max(1, Math.ceil(bakeableFlour / 4)));
    }
    return pool;
  };
  const roomFor = (j) => Math.max(0, capOf(j) - totalIn(j));

  // 2. Воины (мир / угроза / война)
  const atWar =
    S.world &&
    Array.isArray(S.world.ents) &&
    S.world.ents.some((e) => e.status === "war");
  const threat =
    !atWar &&
    S.world &&
    Array.isArray(S.world.ents) &&
    S.world.ents.some(
      (e) =>
        e.status === "scouted" && e.rel < -25 && e.mil > defensePower() * 0.7,
    );
  const warShare = atWar ? 0.22 : threat ? 0.14 : pool <= 4 ? 0 : 0.08;
  const warTarget = canDo("warrior")
    ? Math.max(atWar ? 2 : 0, Math.round(popTotal() * warShare))
    : 0;

  // 3. Адаптивный бюджет еды с учётом сезона и текущего запаса
  const need = Math.max(1, S.trend && S.trend.need ? S.trend.need : popTotal());
  const foodSeasons = foodUnits() / need;
  const winterSoon = s === 2;
  const foodMult =
    foodSeasons < 3
      ? 1.65
      : foodSeasons < 6 || (winterSoon && foodSeasons < 8)
        ? 1.35
        : foodSeasons < 12
          ? 1.15
          : 0.85;
  const targetFoodIn = need * foodMult;

  const estFoodYield = (j) => {
    if (j === "baker") {
      if (!breadNeedRoom || bakeableFlour < 2) return 0;
      const denom = Math.max(1, namedCnt("baker"));
      return Math.min(
        estJobFoodPerWorker("baker", s),
        ((bakeableFlour / 2) * 2.0) / denom,
      );
    }
    return estJobFoodPerWorker(j, s);
  };

  let curFoodEst = 0;
  let foodAssigned = 0;
  FOOD_JOBS.forEach((j) => {
    curFoodEst += totalIn(j) * estFoodYield(j);
    foodAssigned += out[j] || 0;
  });

  const foodRanked = FOOD_JOBS.filter(
    (j) => roomFor(j) > 0 && estFoodYield(j) > 0,
  ).sort((a, b) => estFoodYield(b) - estFoodYield(a));

  const maxFoodPool =
    foodSeasons < 3
      ? Math.ceil(pool * 0.85)
      : foodSeasons < 6
        ? Math.ceil(pool * 0.65)
        : Math.ceil(pool * 0.55);

  for (const j of foodRanked) {
    if (curFoodEst >= targetFoodIn || foodAssigned >= maxFoodPool || rem <= 0)
      break;
    const perW = estFoodYield(j);
    const needW = Math.ceil((targetFoodIn - curFoodEst) / perW);
    const take = addJob(
      j,
      Math.min(needW, roomFor(j), maxFoodPool - foodAssigned),
    );
    curFoodEst += take * perW;
    foodAssigned += take;
  }

  // 4. Обязательные службы: стройка, лечение, оборона, восстановление угодий
  if (rem > 0 && roomFor("builder") > 0) {
    addJob("builder", roomFor("builder"));
  }
  if (rem > 0 && roomFor("healer") > 0) {
    addJob("healer", roomFor("healer"));
  }
  if (
    rem > 0 &&
    warTarget > totalIn("warrior") &&
    !(foodSeasons < 2 && !atWar)
  ) {
    addJob("warrior", warTarget - totalIn("warrior"));
  }
  if (rem > 0 && roomFor("forester") > 0 && totalIn("wood") > 0) {
    const needF = Math.max(
      1,
      Math.ceil((totalIn("wood") * 1.1) / (3 * (1 + effBcount("nursery")))),
    );
    addJob("forester", Math.min(needF, roomFor("forester")));
  }
  if (rem > 0 && roomFor("fishfarmer") > 0 && totalIn("fish") > 0) {
    addJob("fishfarmer", Math.min(2, roomFor("fishfarmer")));
  }
  // 4b. Ремесленник обязателен, если включён авто-крафт пищи или инструментов —
  // иначе пресет "full" включает autoFoodCraft/autoToolsCraft, но planNeedJobs
  // может не выдать ни одного craft-рабочего (низкий вес в секции 5), и
  // автоматизация простаивает без исполнителя.
  if (
    rem > 0 &&
    roomFor("craft") > 0 &&
    typeof isAutoOn === "function" &&
    (isAutoOn("autoFoodCraft") || isAutoOn("autoToolsCraft"))
  ) {
    addJob("craft", Math.min(1, roomFor("craft")));
  }
  if (rem > 0 && roomFor("baker") > 0 && bakeableFlour >= 2 && breadNeedRoom) {
    addJob("baker", roomFor("baker"));
  }

  // 5. Материалы, наука, ремёсла — по текущему дефициту и весам
  if (rem > 0) {
    const qNeed = { wood: 0, stone: 0, clay: 0 };
    if (Array.isArray(S.queue)) {
      S.queue.forEach((q) => {
        const c = BUILDINGS[q.id] && BUILDINGS[q.id].cost;
        if (!c) return;
        for (const k in qNeed) qNeed[k] += c[k] || 0;
      });
    }
    const upkWood = (S.trend && S.trend.upkeep && S.trend.upkeep.wood) || 0;
    const upkStone = (S.trend && S.trend.upkeep && S.trend.upkeep.stone) || 0;
    const needWood = stock("wood") < 35 + qNeed.wood + upkWood * 4;
    const needStone =
      stock("stone") < 20 + qNeed.stone + upkStone * 4 ||
      stock("flint") < 12 ||
      stock("clay") < 10 + qNeed.clay;

    const weights = [
      ["wood", needWood ? 26 : 12],
      ["knap", needStone ? 24 : canDo("miner") ? 6 : 12],
      ["miner", canDo("miner") ? 26 : 0],
      ["smelter", roomFor("smelter") > 0 ? 14 : 0],
      ["scientist", canDo("scientist") ? 32 : 0],
      ["engineer", canDo("engineer") ? 20 : 0],
      ["keeper", canDo("scientist") ? 6 : 20],
      ["craft", roomFor("craft") > 0 ? 8 : 0],
      ["forester", roomFor("forester") > 0 ? 10 : 0],
      ["fishfarmer", roomFor("fishfarmer") > 0 ? 8 : 0],
    ].filter(([j, w]) => w > 0 && roomFor(j) > 0);

    const wSum = weights.reduce((a, x) => a + x[1], 0);
    if (wSum > 0) {
      const remStart = rem;
      for (const [j, w] of weights) {
        if (rem <= 0) break;
        const share = Math.round((remStart * w) / wSum);
        addJob(j, Math.min(share, roomFor(j)));
      }
      // Добираем остаток округления по убыванию веса
      for (const [j] of weights.slice().sort((a, b) => b[1] - a[1])) {
        if (rem <= 0) break;
        addJob(j, roomFor(j));
      }
    }
  }

  // 6. Если в редком случае все приоритеты забиты под потолок — пристраиваем остаток
  if (rem > 0) {
    const fallback = [
      "scientist",
      "keeper",
      "farmer",
      "gather",
      "miner",
      "knap",
      "craft",
      "engineer",
      "herder",
      "rancher",
      "warrior",
    ].filter((j) => canDo(j));
    if (fallback.length) {
      let idx = 0;
      let guard = 0;
      while (rem > 0 && guard++ < pool * 2) {
        const j = fallback[idx % fallback.length];
        if (roomFor(j) > 0) addJob(j, 1);
        else if (fallback.every((x) => roomFor(x) <= 0)) {
          addJob(j, rem);
          break;
        }
        idx++;
      }
    }
  }

  return out;
}

function pickBestFoodJob(eco, s) {
  const canDo = (j) =>
    typeof jobAssignable === "function" ? jobAssignable(j) : jobReady(j).ok;
  const order =
    s === 3
      ? ["fish", "herder", "gather", "hunt", "farmer"]
      : ["fish", "herder", "farmer", "gather", "hunt"];
  for (const j of order) {
    if (!canDo(j)) continue;
    if (eco && j === "hunt" && T && T.animalTotal <= 10) continue;
    if (eco && j === "fish" && T && T.fishTotal <= 20) continue;
    return j;
  }
  return canDo("gather") ? "gather" : canDo("farmer") ? "farmer" : null;
}
export {
  estFishYield, estHuntYield, farmerFertilizerReq, farmerFertilizerShare, pickBestFoodJob, planNeedJobs,
};
