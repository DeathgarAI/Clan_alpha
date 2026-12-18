"use strict";
/* economy/upkeep.js — содержание построек (план «Переезд на ES», 5.1,
 * задача № 4): выделено из economy.js. Сезонное содержание
 * (upkeepTick/getUpkeepYearRecipe/bldSeasonNeedActive), ремонт
 * (repairAllBuildings), снос (demolish*) и утилизация излишков
 * (salvage*). */
import {
  BUILDINGS, RECIPES, RES, SALVAGE,
} from "../data.js";
import {
  bcount, bldCond, has, housingCap, isBldPaused, log, popTotal, recId, recUnlocked, toolDemand, workersOf,
} from "../util.js";
import {
  S, addRes, canPay, pay, stock,
} from "../state.js";

function getUpkeepYearRecipe(id) {
  const b = BUILDINGS[id];
  const u = b && b.upkeep;
  if (!u) return null;
  if (u.yearPrinting && has("printing")) return u.yearPrinting;
  if (u.yearRoads && (has("roads") || has("concrete"))) return u.yearRoads;
  if (u.yearEra2 && S.era >= 2) return u.yearEra2;
  return u.year || null;
}

function bldSeasonNeedActive(id, u, s) {
  if (!u) return false;
  if (u.needJob && workersOf(u.needJob).count === 0) return false;
  if (u.needAuto) {
    const hasAutoRec = RECIPES.some((r) => {
      const rk = typeof recId === "function" ? recId(r) : r.id || r.o;
      return r.auto === u.needAuto && S.auto && S.auto[rk] && recUnlocked(r);
    });
    if (!hasAutoRec) return false;
  }
  const hasSeason = !!u.season || !!u.seasonAlt || (s === 3 && !!u.winterAlt);
  return hasSeason;
}

function upkeepTick(s, newYear) {
  if (!S) return;
  if (!S.bldCond) S.bldCond = {};
  if (!S.bldPaused) S.bldPaused = {};
  if (!S.bldActive) S.bldActive = {};

  const sUpk = {};
  const yUpk = {};
  const lack = [];

  for (const id in BUILDINGS) {
    const b = BUILDINGS[id];
    const u = b && b.upkeep;
    const cnt = bcount(id);
    if (!cnt) {
      S.bldCond[id] = 100;
      S.bldActive[id] = 1;
      continue;
    }
    if (S.bldCond[id] == null) S.bldCond[id] = 100;
    if (isBldPaused(id)) {
      S.bldActive[id] = 0;
      continue;
    }

    let cond = S.bldCond[id];

    // 1. Годовой ремонт
    const yr = getUpkeepYearRecipe(id);
    const inGrace = u && u.graceYears && S.tick < u.graceYears * 4;
    const yearCnt = inGrace
      ? Math.max(0, cnt - (u.graceFreeCount || cnt))
      : cnt;

    if (yr && yearCnt > 0) {
      const yCost = {};
      for (const k in yr) {
        const amt = yr[k] * yearCnt;
        yCost[k] = amt;
        yUpk[k] = (yUpk[k] || 0) + amt;
      }
      if (newYear) {
        if (pay(yCost)) {
          cond = Math.min(100, cond + 25);
        } else {
          const prevCond = cond;
          cond = Math.max(25, cond - 15);
          lack.push(id);
          if (prevCond >= 85 && cond < 85 && typeof log === "function") {
            log(
              "people",
              b.i,
              `<b class="warn">${b.n}: не хватает материалов на ремонт</b> — состояние снизилось до ${Math.round(cond)}%.`,
            );
          }
        }
      }
    }
    S.bldCond[id] = cond;

    // 2. Сезонное снабжение (топливо / расходники)
    let seasonOk = true;
    if (bldSeasonNeedActive(id, u, s)) {
      const toPay = {};
      if (u.season) {
        for (const k in u.season) {
          toPay[k] = (toPay[k] || 0) + u.season[k] * cnt;
        }
      }
      const altList = s === 3 && u.winterAlt ? u.winterAlt : u.seasonAlt;
      let altPicked = null;
      if (altList) {
        for (const [ak, aAmt] of altList) {
          const needAmt = aAmt * cnt + (toPay[ak] || 0);
          if (stock(ak) + 1e-6 >= needAmt) {
            altPicked = [ak, aAmt * cnt];
            toPay[ak] = needAmt;
            break;
          }
        }
        if (!altPicked) seasonOk = false;
      }

      if (seasonOk && canPay(toPay)) {
        pay(toPay);
        for (const k in toPay) {
          sUpk[k] = (sUpk[k] || 0) + toPay[k];
        }
      } else {
        seasonOk = false;
        if (!lack.includes(id)) lack.push(id);
      }
    }

    const failMult = u && u.softFail != null ? u.softFail : 0;
    S.bldActive[id] = (seasonOk ? 1 : failMult) * (cond / 100);
  }

  // 3. Обязательное жалование монетами (при изученной технологии Монета)
  if (!S.flags) S.flags = {};
  const sciCnt = workersOf("scientist").count + workersOf("engineer").count;
  const sciWage = has("coin") && sciCnt > 0 ? sciCnt * 0.3 : 0;
  if (sciWage > 0) {
    if (stock("coins") + 1e-6 >= sciWage) {
      addRes("coins", -sciWage);
      sUpk.coins = (sUpk.coins || 0) + sciWage;
      S.flags.sciUnpaid = false;
    } else {
      S.flags.sciUnpaid = true;
      if (!lack.includes("sciWage")) lack.push("sciWage");
    }
  } else {
    S.flags.sciUnpaid = false;
  }

  const wc = workersOf("warrior").count;
  const atWar = !!(
    S.world &&
    Array.isArray(S.world.ents) &&
    S.world.ents.some((e) => e.status === "war")
  );
  let armyWage = 0;
  if (has("coin") && wc > 0) {
    if (stock("musket") > 0) armyWage = Math.min(wc, stock("musket")) * 0.4;
    else if (stock("steelsword") > 0)
      armyWage = Math.min(wc, stock("steelsword")) * 0.25;
    if (atWar) armyWage *= 1.5;
  }
  if (armyWage > 0) {
    if (stock("coins") + 1e-6 >= armyWage) {
      addRes("coins", -armyWage);
      sUpk.coins = (sUpk.coins || 0) + armyWage;
      S.flags.armyUnpaid = false;
    } else {
      S.flags.armyUnpaid = true;
      if (!lack.includes("army")) lack.push("army");
    }
  } else {
    S.flags.armyUnpaid = false;
  }

  S.trend.upkeep = sUpk;
  S.trend.upkeepYear = yUpk;
  S.trend.upkeepLack = lack;
}

function repairAllBuildings() {
  if (!S) return 0;
  if (!S.bldCond) S.bldCond = {};
  let fixed = 0;
  for (const id in BUILDINGS) {
    const cnt = bcount(id);
    if (!cnt || isBldPaused(id)) continue;
    const cond = bldCond(id);
    if (cond >= 100) continue;
    const yr = getUpkeepYearRecipe(id);
    if (!yr) {
      S.bldCond[id] = 100;
      fixed++;
      continue;
    }
    const mult = cnt * Math.max(0.25, (100 - cond) / 100);
    const cost = {};
    for (const k in yr) cost[k] = Math.round(yr[k] * mult * 100) / 100;
    if (pay(cost)) {
      S.bldCond[id] = 100;
      if (S.bldActive) S.bldActive[id] = 1;
      fixed++;
    }
  }
  return fixed;
}

function demolishRefund(id, count = 1) {
  const b = BUILDINGS[id];
  if (!b || !b.cost || count <= 0) return {};
  const condMult = (typeof bldCond === "function" ? bldCond(id) : 100) / 100;
  const rate = 0.35 * condMult;
  const out = {};
  for (const k in b.cost) {
    const perOne = Math.floor(b.cost[k] * rate);
    if (perOne > 0) out[k] = perOne * count;
  }
  return out;
}

function maxDemolishCount(id) {
  if (!S || !BUILDINGS[id]) return 0;
  const cnt = bcount(id);
  if (cnt <= 0 || id === "hearth") return 0;
  if (id === "launchpad" && S.voyage > 0) return 0;
  const seats = BUILDINGS[id].seats || 0;
  if (seats > 0) {
    const freeSeats = Math.max(0, housingCap() - popTotal());
    return Math.min(cnt, Math.floor(freeSeats / seats));
  }
  return cnt;
}

function canDemolishBuilding(id, count = 1) {
  if (!S) return { ok: false, why: "Нет активной игры" };
  const b = BUILDINGS[id];
  if (!b) return { ok: false, why: "Неизвестная постройка" };
  const n = Math.floor(Number(count) || 0);
  if (n <= 0) return { ok: false, why: "Некорректное количество" };
  if (id === "hearth") {
    return { ok: false, why: "Очаг нельзя разобрать — это сердце поселения" };
  }
  if (id === "launchpad" && S.voyage > 0) {
    return {
      ok: false,
      why: "Ковчег уже в пути — нельзя разбирать космодром",
    };
  }
  if (bcount(id) < n) return { ok: false, why: "Недостаточно построек" };
  const seats = b.seats || 0;
  if (seats > 0) {
    const free = housingCap() - popTotal();
    const need = seats * n;
    if (free < need) {
      return {
        ok: false,
        why: `Нужно ещё ${need - Math.max(0, free)} свободных мест для расселения`,
      };
    }
  }
  return { ok: true, why: "" };
}

function demolishBuilding(id, count = 1) {
  const chk = canDemolishBuilding(id, count);
  if (!chk.ok) return chk;
  const n = Math.floor(Number(count) || 0);
  const b = BUILDINGS[id];
  const refund = demolishRefund(id, n);
  S.bld[id] = Math.max(0, (S.bld[id] || 0) - n);
  for (const k in refund) addRes(k, refund[k]);
  if (S.bld[id] <= 0) {
    if (S.bldCond) S.bldCond[id] = 100;
    if (S.bldPaused) delete S.bldPaused[id];
    if (S.bldActive) S.bldActive[id] = 1;
  }
  const retStr = Object.entries(refund)
    .map(([k, v]) => `${v} ${RES[k][1]}`)
    .join(", ");
  if (typeof log === "function") {
    log(
      "people",
      "🧹",
      `${b.seats ? "Расселено и разобрано" : "Разобрано"}: <b>${b.n}</b>${n > 1 ? ` ×${n}` : ""}${retStr ? ` (возврат: ${retStr})` : ""}.`,
    );
  }
  return { ok: true, count: n, refund };
}

function salvageExcessCount(id) {
  if (!S || typeof SALVAGE === "undefined" || !SALVAGE[id]) return 0;
  const have = Math.floor(stock(id) + 1e-6);
  if (have <= 0) return 0;
  const dem =
    typeof toolDemand === "function"
      ? Math.max(0, Math.ceil(toolDemand(id)))
      : 0;
  return Math.max(0, have - dem);
}

function canSalvageItem(id, count = 1) {
  if (!S) return { ok: false, why: "Нет активной игры" };
  const sp = typeof SALVAGE !== "undefined" ? SALVAGE[id] : null;
  if (!sp) return { ok: false, why: "Этот предмет нельзя разобрать" };
  const n = Math.floor(Number(count) || 0);
  if (n <= 0) return { ok: false, why: "Некорректное количество" };
  if (sp.forge && bcount("forge") <= 0) {
    return { ok: false, why: "Для переплавки требуется Кузница" };
  }
  if (Math.floor(stock(id) + 1e-6) < n) {
    return { ok: false, why: "Недостаточно предметов на складе" };
  }
  return { ok: true, why: "" };
}

function salvageItem(id, count = 1) {
  const chk = canSalvageItem(id, count);
  if (!chk.ok) return chk;
  const n = Math.floor(Number(count) || 0);
  const sp = SALVAGE[id];
  addRes(id, -n);
  const got = {};
  for (const k in sp.out) {
    const amt = sp.out[k] * n;
    if (amt > 0) {
      addRes(k, amt);
      got[k] = amt;
    }
  }
  const outStr = Object.entries(got)
    .map(([k, v]) => `${v} ${RES[k][1]}`)
    .join(", ");
  if (typeof log === "function") {
    log(
      "people",
      sp.forge ? "🔥" : "♻️",
      `${sp.forge ? "Переплавлено" : "Разобрано"}: <b>${RES[id][1]} ${RES[id][0]}</b> ×${n} → ${outStr}.`,
    );
  }
  return { ok: true, count: n, got, forge: !!sp.forge };
}
export {
  canDemolishBuilding, canSalvageItem, demolishBuilding, demolishRefund, getUpkeepYearRecipe, maxDemolishCount, repairAllBuildings, salvageExcessCount, salvageItem, upkeepTick,
};
