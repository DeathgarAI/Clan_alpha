"use strict";
import {
  BUILDINGS, ITEM_CAPS, JOBS, RES, SKILLS,
} from "./data.js";
import {
  S, addRes, age, alive, foodUnits, removeFood, stock,
} from "./state.js";
import {
  clamp,
} from "./core/calc.js";
import {
  esc,
} from "./core/format.js";
import {
  rnd,
} from "./core/rng.js";
import {
  bcount, bldCond, has, isBldPaused, knMult, log, popTotal, rulingDyn,
} from "./util.js";
import {
  SFX,
} from "./audio.js";
import {
  T, stockAnimals, stockFish,
} from "./map.js";
import {
  completeBuildHead,
} from "./economy/index.js";
import {
  getAutoLimit,
} from "./automation.js";
import {
  addEventPressure, clearEventPressure, eraMatches, registerEvents,
} from "./events.js";
import {
  D,
} from "./ui.js";


/* ============================ ИВЕНТЫ ИЗЛИШКОВ И СКРЫТЫЕ ЦЕПОЧКИ ============================ */

const SURPLUS_CFG = {
  // Лес, палки, волокно
  wood: { base: 45, perPop: 2.2, minAmt: 12, minRatio: 2.2, crisisRatio: 4.0 },
  sticks: {
    base: 35,
    perPop: 1.8,
    minAmt: 10,
    minRatio: 2.2,
    crisisRatio: 4.0,
  },
  fiber: { base: 30, perPop: 1.5, minAmt: 10, minRatio: 2.2 },
  cord: { base: 18, perPop: 0.8, minAmt: 6, minRatio: 2.2 },
  // Камень, кремень, глина, песок
  stone: { base: 45, perPop: 2.0, minAmt: 12, minRatio: 2.2 },
  flint: {
    base: 25,
    perPop: 1.0,
    minAmt: 8,
    minRatio: 2.2,
    era: { min: 0, max: 6 },
  },
  clay: { base: 28, perPop: 1.2, minAmt: 8, minRatio: 2.2 },
  sand: { base: 35, perPop: 1.2, minAmt: 10, minRatio: 2.4, era: { min: 2 } },
  // Шкуры, кожа, кость, ткани
  hides: { base: 16, perPop: 0.8, minAmt: 5, minRatio: 2.2 },
  leather: {
    base: 12,
    perPop: 0.6,
    minAmt: 4,
    minRatio: 2.2,
    era: { min: 0, max: 7 },
  },
  bone: { base: 14, perPop: 0.6, minAmt: 5, minRatio: 2.2 },
  thread: { base: 16, perPop: 0.7, minAmt: 5, minRatio: 2.3, era: { min: 1 } },
  cloth: { base: 14, perPop: 0.6, minAmt: 4, minRatio: 2.2, era: { min: 1 } },
  // Травы и удобрения
  herbs: { base: 14, perPop: 0.6, minAmt: 4, minRatio: 2.2 },
  bonemeal: {
    base: 14,
    perPop: 0.7,
    minAmt: 4,
    minRatio: 2.3,
    era: { min: 1, max: 6 },
  },
  // Уголь, руды, металлы
  coal: { base: 24, perPop: 1.0, minAmt: 8, minRatio: 2.3, era: { min: 2 } },
  copperOre: {
    base: 22,
    perPop: 0.9,
    minAmt: 6,
    minRatio: 2.3,
    era: { min: 2, max: 6 },
  },
  tinOre: {
    base: 18,
    perPop: 0.7,
    minAmt: 5,
    minRatio: 2.4,
    era: { min: 2, max: 5 },
  },
  copper: { base: 16, perPop: 0.7, minAmt: 5, minRatio: 2.3, era: { min: 2 } },
  tin: {
    base: 12,
    perPop: 0.5,
    minAmt: 4,
    minRatio: 2.4,
    era: { min: 2, max: 6 },
  },
  bronze: {
    base: 16,
    perPop: 0.7,
    minAmt: 5,
    minRatio: 2.3,
    era: { min: 2, max: 5 },
  },
  ironOre: { base: 24, perPop: 1.0, minAmt: 8, minRatio: 2.3, era: { min: 3 } },
  iron: { base: 18, perPop: 0.8, minAmt: 6, minRatio: 2.3, era: { min: 3 } },
  steel: { base: 20, perPop: 0.9, minAmt: 6, minRatio: 2.3, era: { min: 3 } },
  // Монеты
  coins: { base: 60, perPop: 2.5, minAmt: 20, minRatio: 2.4, era: { min: 2 } },
  // Бумага и стекло
  paper: { base: 20, perPop: 0.9, minAmt: 6, minRatio: 2.3, era: { min: 5 } },
  glass: { base: 16, perPop: 0.7, minAmt: 5, minRatio: 2.3, era: { min: 4 } },
  // Порох и индустрия
  saltpeter: {
    base: 16,
    perPop: 0.7,
    minAmt: 5,
    minRatio: 2.3,
    era: { min: 5 },
  },
  sulfur: { base: 14, perPop: 0.6, minAmt: 5, minRatio: 2.3, era: { min: 5 } },
  powder: {
    base: 16,
    perPop: 0.7,
    minAmt: 5,
    minRatio: 2.2,
    crisisRatio: 3.8,
    era: { min: 5 },
  },
  oil: { base: 22, perPop: 0.9, minAmt: 6, minRatio: 2.3, era: { min: 7 } },
  fuel: { base: 20, perPop: 0.8, minAmt: 6, minRatio: 2.3, era: { min: 7 } },
  plastic: { base: 18, perPop: 0.7, minAmt: 5, minRatio: 2.3, era: { min: 9 } },
  aluminum: {
    base: 18,
    perPop: 0.7,
    minAmt: 5,
    minRatio: 2.3,
    era: { min: 8 },
  },
  silicon: { base: 16, perPop: 0.6, minAmt: 5, minRatio: 2.3, era: { min: 9 } },
  parts: { base: 20, perPop: 0.8, minAmt: 6, minRatio: 2.3, era: { min: 7 } },
  uranium: { base: 12, perPop: 0.4, minAmt: 4, minRatio: 2.4, era: { min: 9 } },
};

function reservedRes(id) {
  if (!S) return 0;
  const sUpk = (S.trend && S.trend.upkeep && S.trend.upkeep[id]) || 0;
  const yUpk = (S.trend && S.trend.upkeepYear && S.trend.upkeepYear[id]) || 0;
  const autoLim =
    S.autoCfg && S.autoCfg.craftLimits && typeof getAutoLimit === "function"
      ? getAutoLimit(id)
      : 0;
  const cap = typeof ITEM_CAPS !== "undefined" ? ITEM_CAPS[id] || 0 : 0;
  return sUpk * 8 + yUpk * 2 + Math.max(autoLim, cap);
}

function calcResSurplus(id, overrideMinRatio) {
  const cfg = SURPLUS_CFG[id];
  if (!S || !cfg || !RES[id]) return null;
  if (
    cfg.era &&
    typeof eraMatches === "function" &&
    !eraMatches(cfg.era, S.era)
  ) {
    return null;
  }
  const cur = stock(id);
  if (cur <= 0) return null;
  const norm =
    cfg.base * (1 + S.stage * 0.55 + S.era * 0.3) + popTotal() * cfg.perPop;
  const safeFloor = norm + reservedRes(id);
  const excess = cur - safeFloor;
  const ratio = cur / Math.max(1, safeFloor);
  const minR =
    overrideMinRatio != null ? overrideMinRatio : cfg.minRatio || 2.2;
  if (excess < cfg.minAmt || ratio < minR) return null;
  return { id, cur, safeFloor, excess, ratio, cfg };
}

function calcFoodSurplus() {
  if (!S) return null;
  const need = Math.max(1, (S.trend && S.trend.need) || popTotal());
  const fTot = foodUnits();
  const seasons = fTot / need;
  const perish =
    stock("milk") + stock("fish") + stock("meat") + stock("berries");
  const perishRatio = perish / Math.max(1, need * 10);
  const stores = bcount("store");
  const safeFood = need * 12;
  const excess = Math.max(0, fTot - safeFood);
  const crisis =
    seasons >= 28 || (perishRatio >= 1.4 && stores < 3 && excess >= 15);
  const opp = seasons >= 16 && excess >= 15;
  if (!opp && !crisis) return null;
  return {
    seasons,
    excess,
    perish,
    crisis,
    ratio: Math.max(seasons / 10, crisis ? perishRatio * 2.5 : 0),
  };
}

function surplusPickRes(ids, overrideMinRatio) {
  let best = null;
  for (let i = 0; i < ids.length; i++) {
    const info = calcResSurplus(ids[i], overrideMinRatio);
    if (info && (!best || info.ratio > best.ratio)) best = info;
  }
  return best;
}

function surplusSpreadXp(jobs, xp) {
  const list = alive().filter(
    (p) =>
      p.id !== S.rulerId && age(p) >= 12 && (!jobs || jobs.includes(p.job)),
  );
  list.forEach((p) => {
    let sk = p.job && JOBS[p.job] ? JOBS[p.job].sk : "craft";
    while (SKILLS[sk] && SKILLS[sk][2] && p.sk[SKILLS[sk][2]] != null)
      sk = SKILLS[sk][2];
    p.sk[sk] = (p.sk[sk] || 0) + xp;
  });
  return list.length;
}

function surplusRepairAll() {
  if (!S.bldCond) S.bldCond = {};
  let fixed = 0;
  for (const id in BUILDINGS) {
    if (bcount(id) > 0 && bldCond(id) < 100) {
      S.bldCond[id] = 100;
      if (!isBldPaused(id) && S.bldActive) S.bldActive[id] = 1;
      fixed++;
    }
  }
  return fixed;
}

function surplusBoostQueue(amt) {
  if (!S.queue || !S.queue.length) return false;
  S.queue[0].left -= amt;
  if (S.queue[0].left <= 0 && typeof completeBuildHead === "function") {
    completeBuildHead();
  }
  return true;
}

function surplusPickTargetEnt() {
  if (!S.world || !Array.isArray(S.world.ents)) return null;
  const subs = S.world.ents
    .filter((e) => ["vassal", "conquered"].includes(e.status))
    .sort((a, b) => a.rel - b.rel);
  if (subs.length) return subs[0];
  const known = S.world.ents
    .filter((e) => !["wild", "war"].includes(e.status))
    .sort((a, b) => a.rel - b.rel);
  return known[0] || null;
}

function surplusShiftDynRel(delta) {
  const rd = rulingDyn();
  const rdId = rd ? rd.id : null;
  if (!Array.isArray(S.dyn)) return;
  S.dyn.forEach((d) => {
    if (d && d.alive !== false && d.id !== rdId) {
      d.relToRuler = clamp((d.relToRuler || 0) + delta, -100, 100);
    }
  });
}

function surplusTradePayout(baseAmt) {
  if (has("coin")) {
    const c = Math.max(8, Math.round(baseAmt * 2.2));
    addRes("coins", c);
    return `+${c} 🪙`;
  }
  if (has("mining")) {
    const ore = Math.max(3, Math.round(baseAmt * 0.55));
    addRes("tinOre", ore);
    return `+${ore} ⚪ олова`;
  }
  const kn = Math.round((10 + S.era * 4) * knMult());
  S.knowledge += kn;
  return `+${kn} 📚`;
}

const SURPLUS_EVENTS = [
  /* 1. ИЗЛИШЕК ПИЩИ — ВОЗМОЖНОСТЬ */
  {
    id: "surplus_food_caravan",
    w: 0,
    cd: 34,
    cond: () => !!calcFoodSurplus(),
    surplusScore: () => {
      const f = calcFoodSurplus();
      return f ? f.ratio : 0;
    },
    title: "Переполненные закрома",
    icon: "🌾",
    wiki: "mechanics:food",
    prep: (v) => {
      const f = calcFoodSurplus() || { excess: 40 };
      v.spendFood = Math.max(15, Math.round(f.excess * 0.35));
      v.feastFood = Math.max(12, Math.round(f.excess * 0.25));
      const ent = surplusPickTargetEnt();
      v.entId = ent ? ent.id : null;
      v.entName = ent ? ent.name : null;
      v.repGain = 4 + Math.min(4, S.stage);
    },
    text: (v) =>
      `Закрома и погреба ломятся от припасов. Совет предлагает с умом распорядиться излишком${v.entName ? ` — тем более, что у земли <b>${esc(v.entName)}</b> сейчас ценят помощь` : ""}, а не держать еду под замком.`,
    ch: [
      {
        t: "Отправить гуманитарный обоз",
        cond: (v) => v.entId != null,
        h: (v) =>
          foodUnits() + 1e-6 >= v.spendFood
            ? `−${v.spendFood} ед. пищи · +18 к отн. (${esc(v.entName)}), +${v.repGain} реп. рода`
            : `Не хватает пищи (нужно ${v.spendFood})`,
        disabled: (v) => foodUnits() + 1e-6 < v.spendFood,
        fx: (v) => {
          if (foodUnits() + 1e-6 < v.spendFood) return;
          removeFood(v.spendFood);
          const e = S.world.ents.find((x) => x.id === v.entId);
          if (e) e.rel = clamp(e.rel + 18, -100, 100);
          const rd = rulingDyn();
          if (rd) rd.rep = clamp(rd.rep + v.repGain, 0, 200);
          if (typeof addEventPressure === "function") {
            addEventPressure("trader", {
              mult: 2.0,
              add: 3,
              ticks: 32,
              src: "generous",
            });
            addEventPressure("wanderers", {
              mult: 1.8,
              add: 3,
              ticks: 28,
              src: "generous",
            });
          }
          log(
            "world",
            "🌾",
            `Щедрый обоз провизии отправлен в земли <b>${esc(v.entName || "соседей")}</b> (−${v.spendFood} ед. пищи, +18 к отн., +${v.repGain} реп.).`,
          );
          SFX.win();
          D.world = 1;
          D.rod = 1;
        },
      },
      {
        t: "Устроить общее застолье для народа",
        h: (v) =>
          foodUnits() + 1e-6 >= v.feastFood
            ? `−${v.feastFood} ед. пищи · +7 ⚖️, +10 ❤️ именным, +4 реп. рода`
            : `Не хватает пищи (нужно ${v.feastFood})`,
        disabled: (v) => foodUnits() + 1e-6 < v.feastFood,
        fx: (v) => {
          if (foodUnits() + 1e-6 < v.feastFood) return;
          removeFood(v.feastFood);
          S.stability = clamp(S.stability + 7, 0, 100);
          alive().forEach((p) => (p.health = clamp(p.health + 10, 0, 100)));
          const rd = rulingDyn();
          if (rd) rd.rep = clamp(rd.rep + 4, 0, 200);
          if (typeof clearEventPressure === "function")
            clearEventPressure("grumble");
          log(
            "rod",
            "🎉",
            `Народное застолье укрепило здоровье и согласие в общине (−${v.feastFood} ед. пищи, +7 ⚖️).`,
          );
          SFX.win();
          D.people = 1;
        },
      },
      {
        t: "Запереть амбары — никому не давать",
        h: "Еда остаётся на складе · −5 ⚖️, роды недовольны (−10 отн.), риск ропота и набегов",
        fx: () => {
          S.stability = clamp(S.stability - 5, 0, 100);
          surplusShiftDynRel(-10);
          if (typeof addEventPressure === "function") {
            addEventPressure("grumble", {
              mult: 2.2,
              add: 5,
              ticks: 32,
              relaxCond: true,
              src: "hoarded_food",
            });
            addEventPressure("nomad_threat", {
              mult: 2.0,
              add: 4,
              ticks: 36,
              src: "hoarded_food",
            });
          }
          log(
            "rod",
            "🔒",
            "Амбары заперты на засов. В хижинах шепчутся о скупости, а слухи о полных складах пошли за рубеж (−5 ⚖️).",
          );
          D.rod = 1;
        },
      },
    ],
  },

  /* 2. ИЗЛИШЕК ПИЩИ — КРИЗИС (ГНИЕНИЕ И ГРЫЗУНЫ) */
  {
    id: "surplus_food_rot",
    w: 0,
    cd: 38,
    cond: () => {
      const f = calcFoodSurplus();
      return !!(f && f.crisis);
    },
    surplusScore: () => {
      const f = calcFoodSurplus();
      return f && f.crisis ? f.ratio * 1.4 : 0;
    },
    title: "Грызуны и прелость в закромах",
    icon: "🐀",
    wiki: "mechanics:food",
    prep: (v) => {
      const f = calcFoodSurplus() || { excess: 50 };
      v.spendFood = Math.max(18, Math.round(f.excess * 0.35));
      v.rotLoss = Math.max(20, Math.round(f.excess * 0.45));
      v.woodNeed = Math.max(4, Math.round(4 + S.stage * 2));
      v.cheeseGain = Math.max(4, Math.round(v.spendFood * 0.3));
      v.knGain = Math.round((12 + S.era * 5) * knMult());
      v.animGain = Math.max(6, Math.round(6 + S.stage * 4));
    },
    text: () =>
      "Припасов скопилось больше, чем успевают съедать: в дальних углах завелась плесень и грызуны.",
    ch: [
      {
        t: "Срочно просушить и переработать в сыр",
        h: (v) =>
          foodUnits() + 1e-6 >= v.spendFood &&
          (stock("wood") >= v.woodNeed || stock("sticks") >= v.woodNeed)
            ? `−${v.spendFood} скоропорт. пищи, −${v.woodNeed} 🌲/🥢 · +${v.cheeseGain} 🧀 сыра, +${v.knGain} 📚`
            : `Нужно ${v.spendFood} ед. пищи и ${v.woodNeed} 🌲 дерева или 🥢 палок`,
        disabled: (v) =>
          foodUnits() + 1e-6 < v.spendFood ||
          (stock("wood") < v.woodNeed && stock("sticks") < v.woodNeed),
        fx: (v) => {
          if (foodUnits() + 1e-6 < v.spendFood) return;
          if (stock("wood") >= v.woodNeed) addRes("wood", -v.woodNeed);
          else if (stock("sticks") >= v.woodNeed) addRes("sticks", -v.woodNeed);
          else return;
          removeFood(v.spendFood);
          addRes("cheese", v.cheeseGain);
          S.knowledge += v.knGain;
          log(
            "people",
            "🧀",
            `Излишки перетопили и заквасили в долгохранимый сыр (+${v.cheeseGain} 🧀, +${v.knGain} 📚).`,
          );
          SFX.craft();
        },
      },
      {
        t: "Вывезти на прикорм угодий",
        h: (v) =>
          foodUnits() + 1e-6 >= v.spendFood
            ? `−${v.spendFood} ед. пищи · +${v.animGain} дичи${T && T.water ? ` и +${v.animGain * 2} рыбы` : ""} в угодья, +2 ⚖️`
            : `Не хватает пищи (нужно ${v.spendFood})`,
        disabled: (v) => foodUnits() + 1e-6 < v.spendFood,
        fx: (v) => {
          if (foodUnits() + 1e-6 < v.spendFood) return;
          removeFood(v.spendFood);
          stockAnimals(v.animGain);
          if (T && T.water) stockFish(v.animGain * 2);
          S.stability = clamp(S.stability + 2, 0, 100);
          log(
            "people",
            "🦌",
            `Подпорченный запас вывезли в угодья — дичь и рыба расплодились (+2 ⚖️).`,
          );
          D.map = 1;
        },
      },
      {
        t: "Ничего не предпринимать",
        h: (v) =>
          `Пропадёт ≈${v.rotLoss} ед. пищи, −4 ⚖️ · сырость и крысы грозят хворью`,
        fx: (v) => {
          removeFood(Math.min(foodUnits(), v.rotLoss));
          S.stability = clamp(S.stability - 4, 0, 100);
          if (typeof addEventPressure === "function") {
            addEventPressure("plague", {
              mult: 2.2,
              add: 4,
              ticks: 36,
              relaxCond: true,
              src: "food_rot",
            });
            addEventPressure("rulerSick", {
              mult: 2.0,
              add: 4,
              ticks: 36,
              src: "food_rot",
            });
            addEventPressure("grumble", {
              mult: 1.8,
              add: 4,
              ticks: 24,
              src: "food_rot",
            });
          }
          log(
            "people",
            "🐀",
            `Гниль и грызуны погубили часть закромов (−${v.rotLoss} ед. пищи, −4 ⚖️).`,
          );
        },
      },
    ],
  },

  /* 3. ЛЕС, ПАЛКИ И ВОЛОКНО — ВОЗМОЖНОСТЬ */
  {
    id: "surplus_wood_yard",
    w: 0,
    cd: 34,
    cond: () => !!surplusPickRes(["wood", "sticks", "fiber", "cord"]),
    surplusScore: () => {
      const r = surplusPickRes(["wood", "sticks", "fiber", "cord"]);
      return r ? r.ratio : 0;
    },
    title: "Затоваренный лесной двор",
    icon: "🪵",
    prep: (v) => {
      const r = surplusPickRes(["wood", "sticks", "fiber", "cord"]) || {
        id: "wood",
        excess: 20,
      };
      v.resId = r.id;
      v.spendAmt = Math.max(
        SURPLUS_CFG[r.id].minAmt,
        Math.round(r.excess * 0.35),
      );
      v.coalGain = Math.max(4, Math.round(v.spendAmt * 0.45));
    },
    text: (v) =>
      `Дворы завалены припасами (<b>${RES[v.resId][1]} ${RES[v.resId][0]}</b>). Мастера просят пустить излишек в дело, пока штабеля не отсырели.`,
    ch: [
      {
        t: "Пустить в ремонт построек и стройку",
        h: (v) =>
          stock(v.resId) + 1e-6 >= v.spendAmt
            ? `−${v.spendAmt} ${RES[v.resId][1]} · ремонт всех зданий до 100%, +опыт${S.queue.length ? ", ускорение стройки (−3 сез.)" : ""}`
            : `Не хватает ресурса (${v.spendAmt})`,
        disabled: (v) => stock(v.resId) + 1e-6 < v.spendAmt,
        fx: (v) => {
          if (stock(v.resId) + 1e-6 < v.spendAmt) return;
          addRes(v.resId, -v.spendAmt);
          const fixed = surplusRepairAll();
          const boosted = surplusBoostQueue(3);
          surplusSpreadXp(["builder", "forester", "craft"], 14);
          log(
            "people",
            "🏗️",
            `Излишки пошли в дело: −${v.spendAmt} ${RES[v.resId][1]}${fixed ? `, отремонтировано построек: ${fixed}` : ""}${boosted ? ", стройка ускорилась" : ""}.`,
          );
          SFX.craft();
          D.build = 1;
        },
      },
      {
        t: "Пережечь / выменять у соседей",
        h: (v) =>
          stock(v.resId) + 1e-6 >= v.spendAmt
            ? `−${v.spendAmt} ${RES[v.resId][1]} · ${v.resId === "wood" || v.resId === "sticks" ? `+${v.coalGain} ⚫ угля` : "выручка"} и +6 к отн. мирных соседей`
            : `Не хватает ресурса (${v.spendAmt})`,
        disabled: (v) => stock(v.resId) + 1e-6 < v.spendAmt,
        fx: (v) => {
          if (stock(v.resId) + 1e-6 < v.spendAmt) return;
          addRes(v.resId, -v.spendAmt);
          let payStr = "";
          if (v.resId === "wood" || v.resId === "sticks") {
            addRes("coal", v.coalGain);
            payStr = `+${v.coalGain} ⚫ угля`;
          } else {
            payStr = surplusTradePayout(v.spendAmt * 0.5);
          }
          S.world.ents.forEach((e) => {
            if (["scouted", "trade", "ally"].includes(e.status))
              e.rel = clamp(e.rel + 6, -100, 100);
          });
          log(
            "world",
            "⚖️",
            `Излишек (${v.spendAmt} ${RES[v.resId][1]}) выгодно сбыт: ${payStr}, отношения с соседями укрепились.`,
          );
          D.world = 1;
        },
      },
      {
        t: "Не трогать штабеля",
        h: "Запасы остаются месте · −3 ⚖️, но захламлённый двор повышает риск пожара",
        fx: () => {
          S.stability = clamp(S.stability - 3, 0, 100);
          if (typeof addEventPressure === "function") {
            addEventPressure("fire", {
              mult: 2.2,
              add: 4,
              ticks: 32,
              src: "dry_pile",
            });
          }
          log(
            "people",
            "🪵",
            "Высокие штабеля оставили у хижин — ходить тесно, да и от одной искры недолго до беды (−3 ⚖️).",
          );
        },
      },
    ],
  },

  /* 4. СУХОЙ ЗАВАЛ — КРИЗИС ЛЕСА И ПАЛОК */
  {
    id: "surplus_dry_pile",
    w: 0,
    cd: 40,
    cond: () => !!surplusPickRes(["wood", "sticks"], 4.0),
    surplusScore: () => {
      const r = surplusPickRes(["wood", "sticks"], 4.0);
      return r ? r.ratio * 1.35 : 0;
    },
    title: "Сухой завал у очагов",
    icon: "🔥",
    prep: (v) => {
      const r = surplusPickRes(["wood", "sticks"], 4.0) || {
        id: "wood",
        excess: 40,
      };
      v.resId = r.id;
      v.spendAmt = Math.max(12, Math.round(r.excess * 0.35));
      v.burnAmt = Math.max(15, Math.round(r.excess * 0.45));
    },
    text: (v) =>
      `Сухих припасов (<b>${RES[v.resId][1]} ${RES[v.resId][0]}</b>) скопилось выше крыш: любая шальная искра грозит большим пожаром.`,
    ch: [
      {
        t: "Растащить завалы и проложить просеки",
        h: (v) =>
          stock(v.resId) + 1e-6 >= v.spendAmt
            ? `−${v.spendAmt} ${RES[v.resId][1]} · +3 ⚖️, +опыт, снимает угрозу пожара`
            : `Не хватает (${v.spendAmt})`,
        disabled: (v) => stock(v.resId) + 1e-6 < v.spendAmt,
        fx: (v) => {
          if (stock(v.resId) + 1e-6 < v.spendAmt) return;
          addRes(v.resId, -v.spendAmt);
          S.stability = clamp(S.stability + 3, 0, 100);
          surplusSpreadXp(["wood", "forester", "builder"], 12);
          if (typeof clearEventPressure === "function")
            clearEventPressure("fire");
          log(
            "people",
            "🪓",
            `Дворы расчистили от опасного сухостоя (−${v.spendAmt} ${RES[v.resId][1]}, +3 ⚖️).`,
          );
        },
      },
      {
        t: "Срочно сбыть лишнее дёшево",
        h: (v) =>
          stock(v.resId) + 1e-6 >= v.spendAmt
            ? `−${v.spendAmt} ${RES[v.resId][1]} · небольшая выручка без штрафов`
            : `Не хватает (${v.spendAmt})`,
        disabled: (v) => stock(v.resId) + 1e-6 < v.spendAmt,
        fx: (v) => {
          if (stock(v.resId) + 1e-6 < v.spendAmt) return;
          addRes(v.resId, -v.spendAmt);
          const got = surplusTradePayout(v.spendAmt * 0.4);
          log("world", "🪵", `Опасный избыток вывезли со двора (${got}).`);
        },
      },
      {
        t: "Авось не вспыхнет",
        h: (v) =>
          `Вспышка сожжёт ${v.burnAmt} ${RES[v.resId][1]}, −4 ⚖️ и высокий риск большого пожара`,
        fx: (v) => {
          addRes(v.resId, -Math.min(stock(v.resId), v.burnAmt));
          S.stability = clamp(S.stability - 4, 0, 100);
          if (bcount("hut") > 0 && S.bldCond) {
            S.bldCond.hut = Math.max(25, (S.bldCond.hut ?? 100) - 10);
          }
          if (typeof addEventPressure === "function") {
            addEventPressure("fire", {
              mult: 3.0,
              add: 6,
              ticks: 36,
              relaxCond: true,
              src: "dry_pile",
            });
          }
          log(
            "people",
            "🔥",
            `Крайний штабель занялся ночью: едва потушили (−${v.burnAmt} ${RES[v.resId][1]}, −4 ⚖️). Угроза пожара сохраняется.`,
          );
        },
      },
    ],
  },

  /* 5. КАМЕНЬ, КРЕМЕНЬ, ГЛИНА, ПЕСОК */
  {
    id: "surplus_stone_clay",
    w: 0,
    cd: 34,
    cond: () => !!surplusPickRes(["stone", "flint", "clay", "sand"]),
    surplusScore: () => {
      const r = surplusPickRes(["stone", "flint", "clay", "sand"]);
      return r ? r.ratio : 0;
    },
    title: "Горы камня и глины",
    icon: "🗿",
    prep: (v) => {
      const r = surplusPickRes(["stone", "flint", "clay", "sand"]) || {
        id: "stone",
        excess: 24,
      };
      v.resId = r.id;
      v.spendAmt = Math.max(
        SURPLUS_CFG[r.id].minAmt,
        Math.round(r.excess * 0.35),
      );
      v.knGain = Math.round((14 + S.era * 5) * knMult());
      v.repGain = 6 + Math.min(6, S.stage);
    },
    text: (v) =>
      `Каменоломни и карьеры завалили площадку (<b>${RES[v.resId][1]} ${RES[v.resId][0]}</b>). Мастера предлагают обратить избыток на благо державы.`,
    ch: [
      {
        t: "Вымостить пути и укрепить фундаменты",
        h: (v) =>
          stock(v.resId) + 1e-6 >= v.spendAmt
            ? `−${v.spendAmt} ${RES[v.resId][1]} · +5 ⚖️, ремонт построек до 100%${S.queue.length ? ", ускорение стройки (−4 сез.)" : ""}`
            : `Не хватает (${v.spendAmt})`,
        disabled: (v) => stock(v.resId) + 1e-6 < v.spendAmt,
        fx: (v) => {
          if (stock(v.resId) + 1e-6 < v.spendAmt) return;
          addRes(v.resId, -v.spendAmt);
          S.stability = clamp(S.stability + 5, 0, 100);
          surplusRepairAll();
          const boosted = surplusBoostQueue(4);
          surplusSpreadXp(["builder", "knap", "miner"], 14);
          log(
            "people",
            "🛣️",
            `Мостовые и фундаменты зданий обновлены за счёт избытка (−${v.spendAmt} ${RES[v.resId][1]}, +5 ⚖️${boosted ? ", стройка ускорена" : ""}).`,
          );
          SFX.craft();
          D.build = 1;
        },
      },
      {
        t: "Поставить памятные стелы и высечь летопись в камне",
        h: (v) =>
          stock(v.resId) + 1e-6 >= v.spendAmt
            ? `−${v.spendAmt} ${RES[v.resId][1]} · +${v.repGain} реп. рода, +${v.knGain} 📚, снижение долга престижа`
            : `Не хватает (${v.spendAmt})`,
        disabled: (v) => stock(v.resId) + 1e-6 < v.spendAmt,
        fx: (v) => {
          if (stock(v.resId) + 1e-6 < v.spendAmt) return;
          addRes(v.resId, -v.spendAmt);
          const rd = rulingDyn();
          if (rd) rd.rep = clamp(rd.rep + v.repGain, 0, 200);
          if (S.prestigeSpent > 0)
            S.prestigeSpent = Math.max(0, S.prestigeSpent - 8);
          S.knowledge += v.knGain;
          log(
            "rod",
            "🗿",
            `Памятные стелы прославили род (−${v.spendAmt} ${RES[v.resId][1]}, +${v.repGain} реп., +${v.knGain} 📚).`,
          );
          SFX.win();
          D.rod = 1;
        },
      },
      {
        t: "Свалить отвалы за околицей",
        h: "Запас сохранён · −4 ⚖️ , обида родов (−10 отн.)",
        fx: () => {
          S.stability = clamp(S.stability - 4, 0, 100);
          surplusShiftDynRel(-10);
          log(
            "people",
            "🪨",
            "Отвалы камня и глины загромоздили подходы к домам (−4 ⚖️).",
          );
        },
      },
    ],
  },

  /* 6. ШКУРЫ, КОЖА, ТКАНИ */
  {
    id: "surplus_hides_cloth",
    w: 0,
    cd: 36,
    cond: () => !!surplusPickRes(["hides", "leather", "thread", "cloth"]),
    surplusScore: () => {
      const r = surplusPickRes(["hides", "leather", "thread", "cloth"]);
      return r ? r.ratio : 0;
    },
    title: "Залежалые меха и полотна",
    icon: "🧵",
    prep: (v) => {
      const r = surplusPickRes(["hides", "leather", "thread", "cloth"]) || {
        id: "hides",
        excess: 12,
      };
      v.resId = r.id;
      v.spendAmt = Math.max(
        SURPLUS_CFG[r.id].minAmt,
        Math.round(r.excess * 0.35),
      );
      v.rotAmt = Math.max(3, Math.round(r.excess * 0.25));
      v.clothesGain = Math.max(2, Math.round(v.spendAmt * 0.4));
    },
    text: (v) =>
      `В сундуках много запасов (<b>${RES[v.resId][1]} ${RES[v.resId][0]}</b>): в сырых тюках может завестись моль и плесень.`,
    ch: [
      {
        t: "Сшить тёплую одежду для народа",
        h: (v) =>
          stock(v.resId) + 1e-6 >= v.spendAmt
            ? `−${v.spendAmt} ${RES[v.resId][1]} · +${v.clothesGain} 🧥 одежды, +4 ⚖️, +8 ❤️ именным`
            : `Не хватает (${v.spendAmt})`,
        disabled: (v) => stock(v.resId) + 1e-6 < v.spendAmt,
        fx: (v) => {
          if (stock(v.resId) + 1e-6 < v.spendAmt) return;
          addRes(v.resId, -v.spendAmt);
          addRes("clothes", v.clothesGain);
          S.stability = clamp(S.stability + 4, 0, 100);
          alive().forEach((p) => (p.health = clamp(p.health + 8, 0, 100)));
          log(
            "people",
            "🧥",
            `Излишки пустили на тёплую одежду (+${v.clothesGain} 🧥, +4 ⚖️, +8 ❤️).`,
          );
          SFX.craft();
        },
      },
      {
        t: "Отправить ремесленный караван соседям",
        h: (v) =>
          stock(v.resId) + 1e-6 >= v.spendAmt
            ? `−${v.spendAmt} ${RES[v.resId][1]} · выручка, +8 к отн. мирных соседей, +опыт ремесленникам`
            : `Не хватает (${v.spendAmt})`,
        disabled: (v) => stock(v.resId) + 1e-6 < v.spendAmt,
        fx: (v) => {
          if (stock(v.resId) + 1e-6 < v.spendAmt) return;
          addRes(v.resId, -v.spendAmt);
          const got = surplusTradePayout(v.spendAmt * 0.9);
          S.world.ents.forEach((e) => {
            if (["scouted", "trade", "ally"].includes(e.status))
              e.rel = clamp(e.rel + 8, -100, 100);
          });
          surplusSpreadXp(["craft"], 15);
          log(
            "world",
            "🐫",
            `Караван с мехами и тканью удачно прошёлся по соседним землям (${got}, +8 отн.).`,
          );
          D.world = 1;
        },
      },
      {
        t: "Оставить тюки в сараях",
        h: (v) =>
          `Моль и сырость погубят ${v.rotAmt} ${RES[v.resId][1]}, −3 ⚖️`,
        fx: (v) => {
          addRes(v.resId, -Math.min(stock(v.resId), v.rotAmt));
          S.stability = clamp(S.stability - 3, 0, 100);
          log(
            "people",
            "🪱",
            `Моль побила часть залежалых тюков (−${v.rotAmt} ${RES[v.resId][1]}, −3 ⚖️).`,
          );
        },
      },
    ],
  },

  /* 7. КОСТЬ — ЦЕПОЧКА «СВАЛКА У СТЕН → ВОЛКИ / БОЛЕЗНИ» */
  {
    id: "surplus_bone_heap",
    w: 0,
    cd: 36,
    cond: () => !!calcResSurplus("bone"),
    surplusScore: () => {
      const r = calcResSurplus("bone");
      return r ? r.ratio * 1.15 : 0;
    },
    title: "Гора костей у скотобоен",
    icon: "🦴",
    prep: (v) => {
      const r = calcResSurplus("bone") || { excess: 10 };
      v.resId = "bone";
      v.spendAmt = Math.max(5, Math.round(r.excess * 0.4));
      v.bmGain = v.spendAmt * 2;
      v.sharpGain = Math.max(2, Math.round(v.spendAmt * 0.5));
      v.knGain = Math.round((10 + S.era * 4) * knMult());
    },
    text: (v) =>
      `После удачных охот и забоев скопилась целая гора костей (излишек ~${v.spendAmt} 🦴). Если не пустить их в дело или не вывезти, смрад пойдёт по всему стану.`,
    ch: [
      {
        t: () =>
          has("farming")
            ? "Перемолоть в костяную муку"
            : "Выточить костяные острия",
        h: (v) => {
          if (stock("bone") + 1e-6 < v.spendAmt)
            return `Не хватает кости (${v.spendAmt})`;
          return has("farming")
            ? `−${v.spendAmt} 🦴 · +${v.bmGain} 🪴 костяной муки, +опыт земледельцам`
            : `−${v.spendAmt} 🦴 · +${v.sharpGain} 🔺 острий, +опыт ремесленникам`;
        },
        disabled: (v) => stock("bone") + 1e-6 < v.spendAmt,
        fx: (v) => {
          if (stock("bone") + 1e-6 < v.spendAmt) return;
          addRes("bone", -v.spendAmt);
          if (has("farming")) {
            addRes("bonemeal", v.bmGain);
            surplusSpreadXp(["farmer", "craft"], 14);
            log(
              "people",
              "🪴",
              `Гору костей перемололи в удобрение (+${v.bmGain} 🪴).`,
            );
          } else {
            addRes("sharp", v.sharpGain);
            surplusSpreadXp(["craft", "knap"], 14);
            log(
              "people",
              "🔺",
              `Мастера обточили костяные наконечники (+${v.sharpGain} 🔺).`,
            );
          }
          SFX.craft();
        },
      },
      {
        t: "Отдать резчикам на амулеты и сбрую",
        h: (v) =>
          stock("bone") + 1e-6 >= v.spendAmt
            ? `−${v.spendAmt} 🦴 · +5 реп. рода, +${v.knGain} 📚, +2 ⚖️`
            : `Не хватает кости (${v.spendAmt})`,
        disabled: (v) => stock("bone") + 1e-6 < v.spendAmt,
        fx: (v) => {
          if (stock("bone") + 1e-6 < v.spendAmt) return;
          addRes("bone", -v.spendAmt);
          const rd = rulingDyn();
          if (rd) rd.rep = clamp(rd.rep + 5, 0, 200);
          S.knowledge += v.knGain;
          S.stability = clamp(S.stability + 2, 0, 100);
          log(
            "rod",
            "🦴",
            `Резные амулеты и гребни украсили дома (+5 реп., +${v.knGain} 📚, +2 ⚖️).`,
          );
          SFX.win();
          D.rod = 1;
        },
      },
      {
        t: "Свалить в овраг у стен",
        h: "Кости останутся · −4 ⚖️ согласия и смрад может привлечь волков и болезни",
        fx: () => {
          S.stability = clamp(S.stability - 4, 0, 100);
          if (typeof addEventPressure === "function") {
            addEventPressure("wolves", {
              mult: 2.8,
              add: 6,
              ticks: 40,
              relaxCond: true,
              src: "bone_dump",
            });
            addEventPressure("plague", {
              mult: 2.4,
              add: 4,
              ticks: 40,
              relaxCond: true,
              src: "bone_dump",
            });
            addEventPressure("rulerSick", {
              mult: 2.0,
              add: 4,
              ticks: 40,
              src: "bone_dump",
            });
          }
          log(
            "people",
            "🤢",
            "Кости свалили в овраг у стен (−4 ⚖️). Тяжёлый дух от свалки далеко разносится ветром по лесу…",
          );
        },
      },
    ],
  },

  /* 8. ТРАВЫ И УДОБРЕНИЯ */
  {
    id: "surplus_herbs_pile",
    w: 0,
    cd: 36,
    cond: () => !!surplusPickRes(["herbs", "bonemeal"]),
    surplusScore: () => {
      const r = surplusPickRes(["herbs", "bonemeal"]);
      return r ? r.ratio : 0;
    },
    title: "Полные сушильни трав и тука",
    icon: "🌿",
    prep: (v) => {
      const r = surplusPickRes(["herbs", "bonemeal"]) || {
        id: "herbs",
        excess: 10,
      };
      v.resId = r.id;
      v.spendAmt = Math.max(
        SURPLUS_CFG[r.id].minAmt,
        Math.round(r.excess * 0.35),
      );
      v.rotAmt = Math.max(3, Math.round(r.excess * 0.3));
      v.knGain = Math.round((16 + S.era * 6) * knMult());
    },
    text: (v) =>
      `Пучки и мешки (<b>${RES[v.resId][1]} ${RES[v.resId][0]}</b>) переполнили полки. Прошлогодний сбор скоро выдохнется.`,
    ch: [
      {
        t: (v) =>
          v.resId === "herbs"
            ? "Устроить оздоровительные отвары и бани"
            : "Провести обильную подкормку почв и пастбищ",
        h: (v) => {
          if (stock(v.resId) + 1e-6 < v.spendAmt)
            return `Не хватает (${v.spendAmt})`;
          return v.resId === "herbs"
            ? `−${v.spendAmt} 🌿 · +15 ❤️ именным, +4 ⚖️, +опыт целителям, защита от хвори`
            : `−${v.spendAmt} 🪴 · +${v.spendAmt} 🌾 зерна, +4 ⚖️, +опыт земледельцам`;
        },
        disabled: (v) => stock(v.resId) + 1e-6 < v.spendAmt,
        fx: (v) => {
          if (stock(v.resId) + 1e-6 < v.spendAmt) return;
          addRes(v.resId, -v.spendAmt);
          S.stability = clamp(S.stability + 4, 0, 100);
          if (v.resId === "herbs") {
            alive().forEach((p) => (p.health = clamp(p.health + 15, 0, 100)));
            surplusSpreadXp(["healer"], 15);
            if (typeof clearEventPressure === "function") {
              clearEventPressure("plague");
              clearEventPressure("rulerSick");
            }
            log(
              "people",
              "🌿",
              `Общие отвары укрепили здоровье всего поселения (+15 ❤️, +4 ⚖️).`,
            );
          } else {
            addRes("grain", v.spendAmt);
            surplusSpreadXp(["farmer"], 15);
            log(
              "people",
              "🌾",
              `Удобренные поля отплатили внеочередным сбором (+${v.spendAmt} 🌾, +4 ⚖️).`,
            );
          }
          SFX.win();
          D.people = 1;
        },
      },
      {
        t: "Продать сбор и записать наблюдения",
        h: (v) =>
          stock(v.resId) + 1e-6 >= v.spendAmt
            ? `−${v.spendAmt} ${RES[v.resId][1]} · +${v.knGain} 📚, выручка и +6 отн. соседям`
            : `Не хватает (${v.spendAmt})`,
        disabled: (v) => stock(v.resId) + 1e-6 < v.spendAmt,
        fx: (v) => {
          if (stock(v.resId) + 1e-6 < v.spendAmt) return;
          addRes(v.resId, -v.spendAmt);
          S.knowledge += v.knGain;
          const got = surplusTradePayout(v.spendAmt * 0.8);
          S.world.ents.forEach((e) => {
            if (["scouted", "trade", "ally"].includes(e.status))
              e.rel = clamp(e.rel + 6, -100, 100);
          });
          log(
            "tech",
            "📜",
            `Травники обменяли избыток на редкие рецепты (+${v.knGain} 📚, ${got}).`,
          );
          SFX.tech();
        },
      },
      {
        t: "Не перебирать мешки",
        h: (v) => `Пересохнет ${v.rotAmt} ${RES[v.resId][1]} впустую, −2 ⚖️`,
        fx: (v) => {
          addRes(v.resId, -Math.min(stock(v.resId), v.rotAmt));
          S.stability = clamp(S.stability - 2, 0, 100);
          log(
            "people",
            "🍂",
            `Часть старого сбора выдохлась и пошла в труху (−${v.rotAmt} ${RES[v.resId][1]}).`,
          );
        },
      },
    ],
  },

  /* 9. УГОЛЬ, РУДЫ И МЕТАЛЛЫ */
  {
    id: "surplus_metal_stock",
    w: 0,
    cd: 38,
    cond: () =>
      !!surplusPickRes([
        "steel",
        "iron",
        "bronze",
        "copper",
        "tin",
        "coal",
        "ironOre",
        "copperOre",
        "tinOre",
      ]),
    surplusScore: () => {
      const r = surplusPickRes([
        "steel",
        "iron",
        "bronze",
        "copper",
        "tin",
        "coal",
        "ironOre",
        "copperOre",
        "tinOre",
      ]);
      return r ? r.ratio : 0;
    },
    title: "Переполненные металлом склады",
    icon: "⚒️",
    prep: (v) => {
      const r = surplusPickRes([
        "steel",
        "iron",
        "bronze",
        "copper",
        "tin",
        "coal",
        "ironOre",
        "copperOre",
        "tinOre",
      ]) || { id: "copper", excess: 12 };
      v.resId = r.id;
      v.spendAmt = Math.max(
        SURPLUS_CFG[r.id].minAmt,
        Math.round(r.excess * 0.35),
      );
      v.knGain = Math.round((18 + S.era * 6) * knMult());
      v.repGain = 6 + Math.min(4, S.stage);
    },
    text: (v) =>
      `Кузницы и амбары забиты слитками и породой (<b>${RES[v.resId][1]} ${RES[v.resId][0]}</b>). Округа уже знает о вашем богатстве.`,
    ch: [
      {
        t: "Перековать для войска и показать силу",
        h: (v) => {
          if (stock(v.resId) + 1e-6 < v.spendAmt)
            return `Не хватает (${v.spendAmt})`;
          const roomArmor = has("steel_t")
            ? Math.max(0, 10 - stock("armor"))
            : 0;
          return `−${v.spendAmt} ${RES[v.resId][1]} · +20 опыта воинам, +${v.repGain} реп. рода${roomArmor > 0 ? ", +1 🛡️ доспех" : ""}`;
        },
        disabled: (v) => stock(v.resId) + 1e-6 < v.spendAmt,
        fx: (v) => {
          if (stock(v.resId) + 1e-6 < v.spendAmt) return;
          addRes(v.resId, -v.spendAmt);
          surplusSpreadXp(["warrior", "smelter"], 20);
          const rd = rulingDyn();
          if (rd) rd.rep = clamp(rd.rep + v.repGain, 0, 200);
          let gotA = false;
          if (has("steel_t") && stock("armor") < 10) {
            addRes("armor", 1);
            gotA = true;
          }
          log(
            "war",
            "🛡️",
            `Избыток металла ушёл на закалку отрядов (+20 опыта, +${v.repGain} реп.${gotA ? ", +1 🛡️ доспех" : ""}).`,
          );
          SFX.craft();
          D.rod = 1;
        },
      },
      {
        t: "Принять крупный заморский заказ",
        h: (v) =>
          stock(v.resId) + 1e-6 >= v.spendAmt
            ? `−${v.spendAmt} ${RES[v.resId][1]} · крупная выручка, +${v.knGain} 📚, +8 к отн. торговых партнёров`
            : `Не хватает (${v.spendAmt})`,
        disabled: (v) => stock(v.resId) + 1e-6 < v.spendAmt,
        fx: (v) => {
          if (stock(v.resId) + 1e-6 < v.spendAmt) return;
          addRes(v.resId, -v.spendAmt);
          const got = surplusTradePayout(v.spendAmt * 1.4);
          S.knowledge += v.knGain;
          S.world.ents.forEach((e) => {
            if (["trade", "ally", "union"].includes(e.status))
              e.rel = clamp(e.rel + 8, -100, 100);
          });
          log(
            "world",
            "🚢",
            `Заморский заказ на металл исполнен (${got}, +${v.knGain} 📚).`,
          );
          SFX.win();
          D.world = 1;
        },
      },
      {
        t: "Запереть склады",
        h: "Запас сохранён · −4 ⚖️, обида цехов (−10 отн.) и риск набегов на богатые склады",
        fx: () => {
          S.stability = clamp(S.stability - 4, 0, 100);
          surplusShiftDynRel(-10);
          if (typeof addEventPressure === "function") {
            addEventPressure("nomad_threat", {
              mult: 2.5,
              add: 5,
              ticks: 36,
              relaxCond: true,
              src: "hoarded_metal",
            });
            addEventPressure("clan_dispute", {
              mult: 2.0,
              add: 4,
              ticks: 32,
              src: "hoarded_metal",
            });
          }
          log(
            "rod",
            "🔒",
            "Склады закрыты, мастера без заказов ропщут, а слухи о богатстве будоражат соседей (−4 ⚖️).",
          );
        },
      },
    ],
  },

  /* 10. МОНЕТЫ — ПЕРЕПОЛНЕННАЯ КАЗНА */
  {
    id: "surplus_coins_treasury",
    w: 0,
    cd: 36,
    cond: () => has("coin") && !!calcResSurplus("coins"),
    surplusScore: () => {
      const r = calcResSurplus("coins");
      return r ? r.ratio * 1.2 : 0;
    },
    title: "Переполненная казна",
    icon: "🪙",
    wiki: "resources:coins",
    prep: (v) => {
      const r = calcResSurplus("coins") || { excess: 40 };
      v.resId = "coins";
      v.spendAmt = Math.max(20, Math.round(r.excess * 0.35));
      v.knGain = Math.round((36 + S.era * 14) * knMult());
    },
    text: (v) =>
      `В сундуках скопилась гора звонкой монеты (в дело можно пустить ~${v.spendAmt} 🪙). Если золото просто лежит мёртвым грузом, цены и ропот начинают расти.`,
    ch: [
      {
        t: "Меценатство: гранты учёным",
        h: (v) =>
          stock("coins") + 1e-6 >= v.spendAmt
            ? `−${v.spendAmt} 🪙 · +${v.knGain} 📚, +16 опыта учёным/инженерам, +5 реп. рода`
            : `Не хватает монет (${v.spendAmt} 🪙)`,
        disabled: (v) => stock("coins") + 1e-6 < v.spendAmt,
        fx: (v) => {
          if (stock("coins") + 1e-6 < v.spendAmt) return;
          addRes("coins", -v.spendAmt);
          S.knowledge += v.knGain;
          surplusSpreadXp(["scientist", "engineer", "keeper"], 16);
          const rd = rulingDyn();
          if (rd) rd.rep = clamp(rd.rep + 5, 0, 200);
          log(
            "tech",
            "🎓",
            `Щедрые гранты казны продвинули науку вперёд (−${v.spendAmt} 🪙, +${v.knGain} 📚, +5 реп.).`,
          );
          SFX.tech();
          D.rod = 1;
        },
      },
      {
        t: "Милости вассалам и выкуп престижа",
        h: (v) =>
          stock("coins") + 1e-6 >= v.spendAmt
            ? `−${v.spendAmt} 🪙 · +12 к лояльности вассалов/покорённых, +4 ⚖️, снятие долга престижа`
            : `Не хватает монет (${v.spendAmt} 🪙)`,
        disabled: (v) => stock("coins") + 1e-6 < v.spendAmt,
        fx: (v) => {
          if (stock("coins") + 1e-6 < v.spendAmt) return;
          addRes("coins", -v.spendAmt);
          S.world.ents.forEach((e) => {
            if (["vassal", "conquered"].includes(e.status))
              e.rel = clamp(e.rel + 12, -100, 100);
          });
          S.stability = clamp(S.stability + 4, 0, 100);
          if (S.prestigeSpent > 0)
            S.prestigeSpent = Math.max(0, S.prestigeSpent - 15);
          log(
            "world",
            "👑",
            `Золотые милости укрепили трон и верность подчинённых земель (−${v.spendAmt} 🪙, +4 ⚖️).`,
          );
          SFX.win();
          D.world = 1;
        },
      },
      {
        t: "Субсидия гильдиям (обновить рынок)",
        h: (v) =>
          stock("coins") + 1e-6 >= v.spendAmt
            ? `−${v.spendAmt} 🪙 · сброс годового лимита рынка купцов, +8 к отн. соседей`
            : `Не хватает монет (${v.spendAmt} 🪙)`,
        disabled: (v) => stock("coins") + 1e-6 < v.spendAmt,
        fx: (v) => {
          if (stock("coins") + 1e-6 < v.spendAmt) return;
          addRes("coins", -v.spendAmt);
          S.marketUsed = 0;
          S.world.ents.forEach((e) => {
            if (!["wild", "war"].includes(e.status))
              e.rel = clamp(e.rel + 8, -100, 100);
          });
          log(
            "world",
            "🪙",
            `Купеческие гильдии расширили ярмарку — годовой оборот рынка полностью обновлён!`,
          );
          SFX.win();
          D.world = 1;
        },
      },
      {
        t: "Чахнуть над сундуками",
        h: "Монеты в казне · инфляция и зависть: −6 ⚖️, −12 отн. родов, риск ропота и набегов",
        fx: () => {
          S.stability = clamp(S.stability - 6, 0, 100);
          surplusShiftDynRel(-12);
          if (typeof addEventPressure === "function") {
            addEventPressure("grumble", {
              mult: 2.4,
              add: 5,
              ticks: 32,
              relaxCond: true,
              src: "hoarded_coins",
            });
            addEventPressure("nomad_threat", {
              mult: 2.2,
              add: 4,
              ticks: 36,
              relaxCond: true,
              src: "hoarded_coins",
            });
          }
          log(
            "rod",
            "💰",
            "Мёртвый груз золота разогрел цены и раздражает роды (−6 ⚖️, −12 отн. родов).",
          );
          D.rod = 1;
        },
      },
    ],
  },

  /* 11. БУМАГА И СТЕКЛО */
  {
    id: "surplus_paper_glass",
    w: 0,
    cd: 36,
    cond: () => !!surplusPickRes(["paper", "glass"]),
    surplusScore: () => {
      const r = surplusPickRes(["paper", "glass"]);
      return r ? r.ratio : 0;
    },
    title: "Книжный и стекольный бум",
    icon: "📜",
    prep: (v) => {
      const r = surplusPickRes(["paper", "glass"]) || {
        id: "paper",
        excess: 12,
      };
      v.resId = r.id;
      v.spendAmt = Math.max(
        SURPLUS_CFG[r.id].minAmt,
        Math.round(r.excess * 0.35),
      );
      v.rotAmt = Math.max(3, Math.round(r.excess * 0.3));
      v.knGain = Math.round((28 + S.era * 12) * knMult());
    },
    text: (v) =>
      `Склады заполнены стопками и ящиками (<b>${RES[v.resId][1]} ${RES[v.resId][0]}</b>). Писцы и мастера спорят, куда пустить избыток.`,
    ch: [
      {
        t: "Открыть школы грамоты и переписать архивы",
        h: (v) =>
          stock(v.resId) + 1e-6 >= v.spendAmt
            ? `−${v.spendAmt} ${RES[v.resId][1]} · +${v.knGain} 📚, +14 опыта учёным и молодёжи`
            : `Не хватает (${v.spendAmt})`,
        disabled: (v) => stock(v.resId) + 1e-6 < v.spendAmt,
        fx: (v) => {
          if (stock(v.resId) + 1e-6 < v.spendAmt) return;
          addRes(v.resId, -v.spendAmt);
          S.knowledge += v.knGain;
          surplusSpreadXp(["scientist", "keeper"], 14);
          alive()
            .filter((p) => age(p) >= 6 && age(p) < 16)
            .forEach((p) => {
              p.sk.lore = (p.sk.lore || 0) + 12;
            });
          log(
            "tech",
            "📖",
            `Школы и архивы получили новые материалы (−${v.spendAmt} ${RES[v.resId][1]}, +${v.knGain} 📚).`,
          );
          SFX.tech();
        },
      },
      {
        t: "Остеклить и обновить здания",
        h: (v) =>
          stock(v.resId) + 1e-6 >= v.spendAmt
            ? `−${v.spendAmt} ${RES[v.resId][1]} · +5 ⚖️, +6 ❤️ именным, ремонт зданий до 100%`
            : `Не хватает (${v.spendAmt})`,
        disabled: (v) => stock(v.resId) + 1e-6 < v.spendAmt,
        fx: (v) => {
          if (stock(v.resId) + 1e-6 < v.spendAmt) return;
          addRes(v.resId, -v.spendAmt);
          S.stability = clamp(S.stability + 5, 0, 100);
          alive().forEach((p) => (p.health = clamp(p.health + 6, 0, 100)));
          surplusRepairAll();
          log(
            "people",
            "🔮",
            `Светлые застеклённые мастерские и дома улучшили быт (+5 ⚖️, +6 ❤️).`,
          );
          D.build = 1;
        },
      },
      {
        t: "Оставить стопки в сыром подвале",
        h: (v) => `Порча и бой сгубят ${v.rotAmt} ${RES[v.resId][1]}, −2 ⚖️`,
        fx: (v) => {
          addRes(v.resId, -Math.min(stock(v.resId), v.rotAmt));
          S.stability = clamp(S.stability - 2, 0, 100);
          log(
            "people",
            "📜",
            `Сырость и теснота испортили часть запасов (−${v.rotAmt} ${RES[v.resId][1]}).`,
          );
        },
      },
    ],
  },

  /* 12. ПОРОХ И ИНДУСТРИАЛЬНЫЕ ЗАПАСЫ */
  {
    id: "surplus_powder_industry",
    w: 0,
    cd: 38,
    cond: () =>
      !!surplusPickRes([
        "powder",
        "saltpeter",
        "sulfur",
        "fuel",
        "oil",
        "parts",
        "aluminum",
        "plastic",
        "silicon",
        "uranium",
      ]),
    surplusScore: () => {
      const r = surplusPickRes([
        "powder",
        "saltpeter",
        "sulfur",
        "fuel",
        "oil",
        "parts",
        "aluminum",
        "plastic",
        "silicon",
        "uranium",
      ]);
      return r ? r.ratio * (r.id === "powder" || r.id === "oil" ? 1.25 : 1) : 0;
    },
    title: "Перегруженные арсеналы и резервуары",
    icon: "⚙️",
    prep: (v) => {
      const r = surplusPickRes([
        "powder",
        "saltpeter",
        "sulfur",
        "fuel",
        "oil",
        "parts",
        "aluminum",
        "plastic",
        "silicon",
        "uranium",
      ]) || { id: "powder", excess: 10 };
      v.resId = r.id;
      v.isMil = ["powder", "saltpeter", "sulfur"].includes(r.id);
      v.spendAmt = Math.max(
        SURPLUS_CFG[r.id].minAmt,
        Math.round(r.excess * 0.35),
      );
      v.rotAmt = Math.max(4, Math.round(r.excess * 0.4));
      v.knGain = Math.round((40 + S.era * 16) * knMult());
    },
    text: (v) =>
      `Опасные припасы (<b>${RES[v.resId][1]} ${RES[v.resId][0]}</b>) скопились сверх нормы — держать их без дела рискованно.`,
    ch: [
      {
        t: (v) =>
          v.isMil
            ? "Провести большие стрельбы и салют"
            : "Промышленный форсаж и модернизация",
        h: (v) => {
          if (stock(v.resId) + 1e-6 < v.spendAmt)
            return `Не хватает (${v.spendAmt})`;
          return v.isMil
            ? `−${v.spendAmt} ${RES[v.resId][1]} · +20 опыта воинам, +6 реп. рода, +3 ⚖️`
            : `−${v.spendAmt} ${RES[v.resId][1]} · ремонт фабрик/станций до 100%, +16 опыта инженерам${S.queue.length ? ", рывок стройки (−6 сез.)" : ""}`;
        },
        disabled: (v) => stock(v.resId) + 1e-6 < v.spendAmt,
        fx: (v) => {
          if (stock(v.resId) + 1e-6 < v.spendAmt) return;
          addRes(v.resId, -v.spendAmt);
          if (v.isMil) {
            surplusSpreadXp(["warrior"], 20);
            const rd = rulingDyn();
            if (rd) rd.rep = clamp(rd.rep + 6, 0, 200);
            S.stability = clamp(S.stability + 3, 0, 100);
            log(
              "war",
              "💥",
              `Большие учения и праздничный салют подняли выучку и дух (−${v.spendAmt} ${RES[v.resId][1]}, +6 реп., +3 ⚖️).`,
            );
            SFX.win();
            D.rod = 1;
          } else {
            surplusRepairAll();
            const boosted = surplusBoostQueue(6);
            surplusSpreadXp(["engineer", "scientist"], 16);
            log(
              "tech",
              "⚙️",
              `Обновление оборудования (−${v.spendAmt} ${RES[v.resId][1]}${boosted ? ", стройка сдвинулась на −6 сез." : ""}).`,
            );
            SFX.craft();
            D.build = 1;
          }
        },
      },
      {
        t: "Продать на внешние рынки",
        h: (v) =>
          stock(v.resId) + 1e-6 >= v.spendAmt
            ? `−${v.spendAmt} ${RES[v.resId][1]} · крупная выручка, +${v.knGain} 📚, +8 к отн. соседей`
            : `Не хватает (${v.spendAmt})`,
        disabled: (v) => stock(v.resId) + 1e-6 < v.spendAmt,
        fx: (v) => {
          if (stock(v.resId) + 1e-6 < v.spendAmt) return;
          addRes(v.resId, -v.spendAmt);
          const got = surplusTradePayout(v.spendAmt * 1.8);
          S.knowledge += v.knGain;
          S.world.ents.forEach((e) => {
            if (!["wild", "war"].includes(e.status))
              e.rel = clamp(e.rel + 8, -100, 100);
          });
          log(
            "world",
            "🛢️",
            `Крупный экспортный контракт исполнен (${got}, +${v.knGain} 📚).`,
          );
          SFX.win();
          D.world = 1;
        },
      },
      {
        t: "Законсервировать без присмотра",
        h: (v) =>
          `Утечка/подрыв унесёт ${v.rotAmt} ${RES[v.resId][1]}, −5 ⚖️, износ складов и риск пожара`,
        fx: (v) => {
          addRes(v.resId, -Math.min(stock(v.resId), v.rotAmt));
          S.stability = clamp(S.stability - 5, 0, 100);
          ["walls", "factory", "power"].forEach((bid) => {
            if (bcount(bid) > 0 && S.bldCond) {
              S.bldCond[bid] = Math.max(25, (S.bldCond[bid] ?? 100) - 15);
            }
          });
          if (typeof addEventPressure === "function") {
            addEventPressure("fire", {
              mult: 2.8,
              add: 5,
              ticks: 36,
              relaxCond: true,
              src: "dry_pile",
            });
          }
          log(
            "people",
            "💥",
            `Авария в перегруженном хранилище! Потеряно ${v.rotAmt} ${RES[v.resId][1]}, −5 ⚖️, повреждены постройки.`,
          );
          D.build = 1;
        },
      },
    ],
  },
];

function evalSurplusSlot() {
  if (!S) return null;
  const last =
    S.flags && S.flags.lastSurplusTick != null ? S.flags.lastSurplusTick : -99;
  if (S.tick - last < 14) return null;
  if (!S.regenUsed || typeof S.regenUsed !== "object") S.regenUsed = {};

  const cands = [];
  let maxScore = 0;
  for (let i = 0; i < SURPLUS_EVENTS.length; i++) {
    const ev = SURPLUS_EVENTS[i];
    if (S.regenUsed[ev.id] && S.tick - S.regenUsed[ev.id] < ev.cd) continue;
    if (!ev.cond()) continue;
    const sc = Math.max(1, ev.surplusScore ? ev.surplusScore() : 2);
    if (sc > maxScore) maxScore = sc;
    cands.push({ ev, sc });
  }
  if (!cands.length) return null;

  const slotW = clamp(2 + Math.floor(maxScore), 3, 7);
  return {
    w: slotW,
    pick: () => {
      let tot = 0;
      cands.forEach((c) => (tot += c.sc));
      let roll = rnd() * tot;
      for (let i = 0; i < cands.length; i++) {
        roll -= cands[i].sc;
        if (roll <= 0) return cands[i].ev;
      }
      return cands[0].ev;
    },
  };
}

if (typeof registerEvents === "function") registerEvents(SURPLUS_EVENTS);

export {
  evalSurplusSlot,
};
