"use strict";
/* economy/craft.js — крафт (план «Переезд на ES», 5.1, задача № 4):
 * выделено из economy.js. Автокрафт (autoCraftTick, runAutoRecipe),
 * планирование партий (planCraft/planMaxCraft/execCraftPlan), резервы
 * сырья (RAW_RESERVE_KEYS, canPayWithReserve) и поддержка мастерской
 * (craftSupportStats). */
import {
  S, addRes, age, alive, canPay, pay, stock,
} from "../state.js";
import {
  bcount, bldCond, effBcount, findRecipe, has, isBldPaused, isRecAutoOn, jlvl, log, namedWorkers, popTotal, recId, recUnlocked, toolDemand, workersOf,
} from "../util.js";
import {
  clamp, skillMult,
} from "../core/calc.js";
import {
  chance,
} from "../core/rng.js";
import {
  BUILDINGS, ITEM_CAPS, JOBS, RECIPES, SKILLS,
} from "../data.js";
import {
  T,
} from "../map.js";
import {
  getAutoLimit, isAutoOn,
} from "../automation.js";

/* ============================ ДОБЫЧА И СТРОЙКА ============================ */

function craftSupportStats() {
  if (!S) return { count: 0, ops: 0, wearSave: 0, toolBoost: 1 };
  const w = workersOf("craft");
  if (w.count <= 0) return { count: 0, ops: 0, wearSave: 0, toolBoost: 1 };
  const eff = w.count * skillMult(w.avg);
  const ws =
    typeof effBcount === "function"
      ? effBcount("workshop")
      : bcount("workshop");
  const ops = Math.max(
    1,
    Math.min(16, Math.round(eff * 1.5 + ws * 1.5) * (has("conveyor") ? 2 : 1)),
  );
  const wearSave = clamp(1 - 1 / (1 + 0.35 * eff), 0, 0.65);
  const toolBoost = 1 + Math.min(0.5, 0.25 * eff);
  return { count: w.count, ops, wearSave, toolBoost };
}

function leatherScraperChance() {
  if (!S || stock("scraper") < 1) return 0;
  const craftCnt = Math.max(1, workersOf("craft").count);
  const ratio = Math.min(1, stock("scraper") / craftCnt);
  const cs = craftSupportStats();
  const baseFull = 0.5 * cs.toolBoost + Math.max(0, (cs.toolBoost - 1) * 0.2);
  return clamp(baseFull * ratio, 0, 0.85);
}

function craftLeatherBatch(batches = 1) {
  if (!S || batches <= 0) return 0;
  let bonus = 0;
  const before = stock("scraper");
  const cs = craftSupportStats();
  const wearMult = 1 - cs.wearSave;
  const craftCnt = Math.max(1, cs.count);
  for (let i = 0; i < batches; i++) {
    if (stock("scraper") < 1) break;
    if (chance(leatherScraperChance())) bonus++;
    const ratio = Math.min(1, stock("scraper") / craftCnt);
    const wearProb = clamp(0.055 * ratio * wearMult, 0, 0.9);
    if (chance(wearProb)) addRes("scraper", -1);
  }
  if (before >= 1 && stock("scraper") < 1 && typeof log === "function") {
    log(
      "people",
      "🔪",
      "Последний скребок затупился и сломался при выделке шкур.",
    );
  }
  return bonus;
}

const RAW_RESERVE_KEYS = new Set([
  "wood",
  "sticks",
  "flint",
  "stone",
  "clay",
  "fiber",
  "hides",
  "coal",
  "sand",
  "copperOre",
  "tinOre",
  "ironOre",
  "oil",
  "grain",
]);

function canPayWithReserve(cost, minKeep) {
  if (!canPay(cost)) return false;
  if (!minKeep || minKeep <= 0) return true;
  for (const k in cost) {
    if (!RAW_RESERVE_KEYS.has(k)) continue;
    const keep =
      k === "coal" ? (stock("wood") > 10 ? 0 : Math.min(2, minKeep)) : minKeep;
    if (stock(k) - cost[k] < keep) return false;
  }
  return true;
}

function autoToolTarget(id) {
  if (S && S.autoLim && typeof S.autoLim[id] === "number") return S.autoLim[id];
  if (typeof ITEM_CAPS !== "undefined" && ITEM_CAPS[id] != null)
    return ITEM_CAPS[id];
  if (id === "sharp" || id === "cord") return 4;
  if (id === "axe")
    return Math.max(
      stock("bronzetool") > 0 ? 0 : 1,
      (workersOf("wood").count + workersOf("knap").count) * 2 -
        stock("bronzetool") * 2,
    );
  if (id === "spear")
    return typeof toolDemand === "function"
      ? toolDemand("spear")
      : Math.max(1, workersOf("hunt").count + workersOf("warrior").count);
  if (id === "raft")
    return typeof toolDemand === "function" ? toolDemand("raft") : 2;
  if (id === "net") return T && T.water ? workersOf("fish").count * 4 : 0;
  if (id === "clothes") return Math.ceil(popTotal() * 0.35);
  if (id === "bread")
    return Math.max(getAutoLimit("bread"), Math.ceil(popTotal() * 1.5));
  if (id === "flour")
    return Math.max(getAutoLimit("flour"), Math.ceil(popTotal() * 1.0));
  if (id === "scraper") return has("sewing") ? toolDemand("scraper") : 0;
  if (id === "bonemeal")
    return Math.min(
      getAutoLimit("bonemeal"),
      Math.max(4, workersOf("farmer").count * 2),
    );
  if (id === "leather")
    return Math.min(
      getAutoLimit("leather"),
      Math.max(4, Math.ceil(popTotal() * 0.25)),
    );
  return getAutoLimit(id);
}

function runAutoRecipe(r, targetLim, rawMin, runsCap, job) {
  if (!r || !recUnlocked(r)) return 0;
  let runs = runsCap,
    done = 0;
  while (runs-- > 0) {
    if (targetLim != null && stock(r.o) >= targetLim) break;
    if (!canPayWithReserve(r.in, rawMin)) break;
    pay(r.in);
    addRes(r.o, r.q);
    if (r.o === "leather") {
      const extraL = craftLeatherBatch(1);
      if (extraL > 0) {
        addRes("leather", extraL);
        S.stats.crafts.leather = (S.stats.crafts.leather || 0) + extraL;
      }
    }
    done++;
    S.stats.crafts[r.o] = (S.stats.crafts[r.o] || 0) + r.q;
    namedWorkers(job).forEach((p) => {
      let sk = JOBS[job].sk;
      while (SKILLS[sk] && SKILLS[sk][2] && p.sk[SKILLS[sk][2]] != null)
        sk = SKILLS[sk][2];
      p.sk[sk] = (p.sk[sk] || 0) + 1.5;
    });
  }
  return done;
}

function jobForRecipe(r) {
  if (!r) return "craft";
  if (r.auto === "bakery" || r.o === "bread") return "baker";
  if (r.auto === "mill" || r.o === "flour") return "craft";
  if (
    r.auto === "forge" ||
    ["copper", "tin", "bronze", "iron", "steel", "glass"].includes(r.o)
  ) {
    return "smelter";
  }
  if (
    r.cat === "Машины" ||
    r.cat === "Космос" ||
    r.o === "chip" ||
    r.o === "ai"
  ) {
    return "engineer";
  }
  return "craft";
}

function autoCraftTick() {
  if (S.autoCfg && !S.autoCfg.master) return;
  const useLim = typeof isAutoOn === "function" && isAutoOn("craftLimits");
  const rawMin = useLim && S.autoCfg ? S.autoCfg.craftRawMin : 0;
  const cap =
    1 +
    Math.floor(
      effBcount("workshop") + effBcount("forge") + effBcount("factory"),
    );

  // 1. Авто-рецепты Кузницы, Мельницы, Пекарни и Фабрики
  const breadRecRef =
    RECIPES.find((x) => x.o === "bread" && !x.id) ||
    RECIPES.find((x) => x.o === "bread");

  RECIPES.forEach((r) => {
    const rk = typeof recId === "function" ? recId(r) : r.id || r.o;
    const autoOn =
      typeof isRecAutoOn === "function"
        ? isRecAutoOn(r)
        : !!(r.auto && S.auto[rk]);
    if (!r.auto || !autoOn || !recUnlocked(r) || effBcount(r.auto) <= 0) return;

    let lim = useLim
      ? r.o === "bread"
        ? autoToolTarget("bread")
        : getAutoLimit(r.o)
      : null;

    if (rk === "flour_mill") {
      const breadLim = useLim ? autoToolTarget("bread") : Infinity;
      const someoneBakes =
        workersOf("baker").count > 0 ||
        (effBcount("bakery") > 0 &&
          breadRecRef &&
          recUnlocked(breadRecRef) &&
          isRecAutoOn(breadRecRef)) ||
        (workersOf("craft").count > 0 && isAutoOn("autoFoodCraft"));
      const canBakeNow =
        breadRecRef &&
        recUnlocked(breadRecRef) &&
        someoneBakes &&
        stock("bread") < breadLim;
      if (!canBakeNow && !(S.auto && S.auto[rk] === true)) return;
      if (!canBakeNow && S.auto && S.auto[rk] === true) {
        lim = lim != null ? lim : getAutoLimit("flour");
      }
    }

    const baseRuns =
      r.auto === "mill"
        ? Math.max(1, Math.round(effBcount("mill") * 3))
        : r.auto === "bakery"
          ? Math.max(1, Math.round(effBcount("bakery") * 2))
          : Math.min(8, cap);
    const runs = baseRuns * (has("conveyor") ? 2 : 1);
    const job = jobForRecipe(r);
    runAutoRecipe(r, lim, rawMin, runs, job);
  });

  const cs = craftSupportStats();
  if (cs.count > 0) {
    let opsLeft = cs.ops;
    const giveCraftXp = () => {
      namedWorkers("craft").forEach((p) => {
        let sk = JOBS.craft.sk;
        while (SKILLS[sk] && SKILLS[sk][2] && p.sk[SKILLS[sk][2]] != null)
          sk = SKILLS[sk][2];
        p.sk[sk] = (p.sk[sk] || 0) + 1.5;
      });
    };

    // 2. Авто-переработка пищи (мука, хлеб, сыр) — руками ремесленников
    if (
      opsLeft > 0 &&
      typeof isAutoOn === "function" &&
      isAutoOn("autoFoodCraft")
    ) {
      const foodCap = Math.min(
        4,
        1 + effBcount("hearth") + effBcount("workshop"),
      );
      const breadLim = useLim ? autoToolTarget("bread") : Infinity;
      const canManualBake =
        breadRecRef &&
        recUnlocked(breadRecRef) &&
        !(S.auto && S.auto.bread === false) &&
        stock("bread") < breadLim;
      for (const id of ["flour", "bread", "cheese"]) {
        if (opsLeft <= 0) break;
        if (id === "flour" && (effBcount("mill") > 0 || !canManualBake))
          continue;
        if (id === "bread" && S.auto && S.auto.bread === false) continue;
        const r =
          RECIPES.filter(
            (x) =>
              x.o === id &&
              recUnlocked(x) &&
              (!x.need || effBcount(x.need) > 0),
          ).sort((a, b) => b.q - a.q)[0] ||
          RECIPES.find((x) => x.o === id && recUnlocked(x));
        const lim = useLim
          ? id === "bread"
            ? autoToolTarget("bread")
            : getAutoLimit(id)
          : null;
        opsLeft -= runAutoRecipe(
          r,
          lim,
          rawMin,
          Math.min(foodCap, opsLeft),
          "craft",
        );
      }
    }

    // 3. Авто-поддержание базовых инструментов и полуфабрикатов
    if (
      opsLeft > 0 &&
      typeof isAutoOn === "function" &&
      isAutoOn("autoToolsCraft")
    ) {
      const toolCap = Math.min(3, 1 + effBcount("workshop"));
      for (const id of [
        "sharp",
        "cord",
        "scraper",
        "basket",
        "pot",
        "trap",
        "net",
        "net_bone",
        "raft",
        "axe",
        "spear",
        "leather",
        "clothes",
        "clothes_bone",
      ]) {
        if (opsLeft <= 0) break;
        const r =
          typeof findRecipe === "function"
            ? findRecipe(id)
            : RECIPES.find((x) => (x.id || x.o) === id);
        const target = autoToolTarget(r ? r.o : id);
        if (target > 0) {
          opsLeft -= runAutoRecipe(
            r,
            target,
            rawMin,
            Math.min(toolCap, opsLeft),
            "craft",
          );
        }
      }
    }

    // 3.5. Авто-помол костяной муки (оставляем минимум 2 кости на шитьё и ремонт)
    if (
      opsLeft > 0 &&
      has("farming") &&
      workersOf("farmer").count > 0 &&
      (isAutoOn("autoFoodCraft") || isAutoOn("autoToolsCraft"))
    ) {
      const bmRec =
        typeof findRecipe === "function"
          ? findRecipe("bonemeal")
          : RECIPES.find((x) => x.o === "bonemeal");
      const bmTarget = autoToolTarget("bonemeal");
      let bmRuns = Math.min(3, opsLeft);
      while (
        bmRuns-- > 0 &&
        opsLeft > 0 &&
        bmRec &&
        recUnlocked(bmRec) &&
        stock("bonemeal") < bmTarget &&
        stock("bone") >= 3
      ) {
        addRes("bone", -1);
        addRes("bonemeal", bmRec.q);
        S.stats.crafts.bonemeal = (S.stats.crafts.bonemeal || 0) + bmRec.q;
        giveCraftXp();
        opsLeft--;
      }
    }

    // 4. Мелкий ремонт обветшавших зданий (за кость или лишние палки)
    if (opsLeft > 0) {
      if (!S.bldCond) S.bldCond = {};
      const damaged = Object.keys(BUILDINGS)
        .filter((id) => bcount(id) > 0 && !isBldPaused(id) && bldCond(id) < 100)
        .sort((a, b) => bldCond(a) - bldCond(b));
      for (const id of damaged) {
        while (opsLeft > 0 && bldCond(id) < 100) {
          const mat =
            stock("bone") >= 1
              ? "bone"
              : stock("sticks") > Math.max(1, rawMin)
                ? "sticks"
                : null;
          if (!mat) break;
          addRes(mat, -1);
          S.bldCond[id] = clamp(bldCond(id) + 5, 25, 100);
          opsLeft--;
          giveCraftXp();
        }
        if (opsLeft <= 0) break;
      }
    }

    // 5. Выточка острия из залежалой кости (2 кости -> 1 остриё)
    const sharpTarget = Math.max(4, autoToolTarget("sharp"));
    while (opsLeft > 0 && stock("bone") >= 2 && stock("sharp") < sharpTarget) {
      addRes("bone", -2);
      addRes("sharp", 1);
      S.stats.crafts.sharp = (S.stats.crafts.sharp || 0) + 1;
      opsLeft--;
      giveCraftXp();
    }
  }
}

function planCostCraft(cost, preferRec = null) {
  if (!S || !cost) return null;
  const sim = {};
  const getSim = (k) => (sim[k] != null ? sim[k] : (sim[k] = stock(k)));
  const steps = [];
  const recListMap = new Map();
  RECIPES.forEach((r) => {
    if (!recUnlocked(r)) return;
    if (!recListMap.has(r.o)) recListMap.set(r.o, []);
    recListMap.get(r.o).push(r);
  });
  const flList = recListMap.get("flour");
  if (flList && flList.length > 1 && effBcount("mill") > 0) {
    flList.sort((a, b) => b.q - a.q);
  }
  const craftNeed = (id, amt, visiting) => {
    const cands =
      preferRec && preferRec.o === id ? [preferRec] : recListMap.get(id);
    if (!cands || !cands.length || visiting.has(id)) return false;
    visiting.add(id);
    for (const r of cands) {
      const batches = Math.ceil((amt - 1e-6) / r.q);
      if (batches <= 0) {
        visiting.delete(id);
        return true;
      }
      const simSnap = Object.assign({}, sim);
      const stepsLen = steps.length;
      let ok = true;
      for (const inKey in r.in) {
        const req = r.in[inKey] * batches;
        const have = getSim(inKey);
        if (have + 1e-6 < req) {
          if (
            !craftNeed(inKey, req - have, visiting) ||
            getSim(inKey) + 1e-6 < req
          ) {
            ok = false;
            break;
          }
        }
        sim[inKey] = getSim(inKey) - req;
      }
      if (ok) {
        sim[id] = getSim(id) + batches * r.q;
        steps.push({ r, batches });
        visiting.delete(id);
        return true;
      }
      for (const k in sim) delete sim[k];
      Object.assign(sim, simSnap);
      steps.length = stepsLen;
    }
    visiting.delete(id);
    return false;
  };
  let neededAny = false;
  for (const k in cost) {
    const have = getSim(k);
    if (have + 1e-6 < cost[k]) {
      neededAny = true;
      if (!craftNeed(k, cost[k] - have, new Set())) return null;
    }
  }
  if (!neededAny || !steps.length) return null;
  const netSpent = {};
  for (const k in sim) {
    const used = stock(k) - sim[k];
    if (used > 1e-6) netSpent[k] = Math.round(used * 100) / 100;
  }
  return { steps, netSpent };
}

function planCraft(resId, needAmt) {
  if (!S || !resId || needAmt <= 0) return null;
  if (typeof ITEM_CAPS !== "undefined" && ITEM_CAPS[resId] != null) {
    const cur = stock(resId);
    if (cur >= ITEM_CAPS[resId]) return null;
    needAmt = Math.min(needAmt, ITEM_CAPS[resId] - cur);
  }
  return planCostCraft({ [resId]: stock(resId) + needAmt });
}

function planMaxCraft(resId, maxBatches = Infinity) {
  if (!S || !resId || maxBatches <= 0) return null;
  const r = RECIPES.find((x) => (x.id || x.o) === resId && recUnlocked(x));
  if (!r) return null;
  const outId = r.o;
  const cap = typeof ITEM_CAPS !== "undefined" ? ITEM_CAPS[outId] : null;
  if (cap != null) {
    const room = cap - stock(outId);
    if (room <= 0) return null;
    maxBatches = Math.min(maxBatches, Math.ceil(room / r.q));
  }
  const hardCap = Math.min(maxBatches, 10000);
  if (hardCap <= 0) return null;

  const tryBatches = (b) =>
    b > 0 ? planCostCraft({ [outId]: stock(outId) + b * r.q }, r) : null;

  let loPlan = tryBatches(1);
  if (!loPlan) return null;
  let lo = 1;
  if (hardCap === 1) return { batches: 1, out: r.q, plan: loPlan };

  let hi = Math.min(hardCap, 2);
  while (true) {
    const p = tryBatches(hi);
    if (p) {
      lo = hi;
      loPlan = p;
      if (hi >= hardCap) break;
      hi = Math.min(hardCap, hi * 2);
    } else {
      break;
    }
  }
  if (lo < hi) {
    let l = lo + 1,
      rBound = hi - 1;
    while (l <= rBound) {
      const mid = Math.floor((l + rBound) / 2);
      const p = tryBatches(mid);
      if (p) {
        lo = mid;
        loPlan = p;
        l = mid + 1;
      } else {
        rBound = mid - 1;
      }
    }
  }
  return { batches: lo, out: lo * r.q, plan: loPlan };
}

function execCraftPlan(plan) {
  if (!S || !plan || !Array.isArray(plan.steps) || !plan.steps.length)
    return null;
  const made = {};
  for (const st of plan.steps) {
    const r = st.r;
    if (!r || !recUnlocked(r) || st.batches <= 0) return null;
    const job = jobForRecipe(r);
    const p =
      namedWorkers(job).sort((x, y) => jlvl(y, job) - jlvl(x, job))[0] ||
      alive().find((x) => x.id !== S.rulerId && age(x) >= 12);
    const needAll = {};
    for (const k in r.in) needAll[k] = r.in[k] * st.batches;
    if (!pay(needAll)) return null;
    const totalOut = r.q * st.batches;
    addRes(r.o, totalOut);
    made[r.o] = (made[r.o] || 0) + totalOut;
    S.stats.crafts[r.o] = (S.stats.crafts[r.o] || 0) + totalOut;
    if (r.o === "leather") {
      const extraL = craftLeatherBatch(st.batches);
      if (extraL > 0) {
        addRes("leather", extraL);
        made.leather = (made.leather || 0) + extraL;
        S.stats.crafts.leather = (S.stats.crafts.leather || 0) + extraL;
      }
    }
    if (p) {
      let sk = JOBS[job].sk;
      while (SKILLS[sk] && SKILLS[sk][2] && p.sk[SKILLS[sk][2]] != null)
        sk = SKILLS[sk][2];
      p.sk[sk] = (p.sk[sk] || 0) + 6 * st.batches;
    }
  }
  return made;
}
export {
  autoCraftTick, autoToolTarget, craftLeatherBatch, craftSupportStats, execCraftPlan, jobForRecipe, leatherScraperChance, planCostCraft, planCraft, planMaxCraft,
};
