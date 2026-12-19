"use strict";
import {
  BUILDINGS, ERAS, EVOLVE_LVL, ITEM_CAPS, JOBS, JOB_TREE,
  LOGCATS, RECIPES, REGIONS, RES, SALVAGE, SEASONS,
  SEASON_I, SKILLS, STAGES, TECHS, TRAITS,
} from "./data.js";
import {
  S, age, alive, byId, canPay, foodUnits, lvl, ruler, stock,
} from "./state.js";
import {
  clamp, skillMult,
} from "./core/calc.js";
import {
  $,
} from "./core/dom.js";
import {
  esc, fmt, fmt1, sanitizeLogHtml,
} from "./core/format.js";
import {
  assigned, bcount, bldCond, buildQueueMax, defensePower, dynById, effBcount, eraAvg, has, housingCap, isBldPaused, isLogCatVisible, isPlayerControlled, isRecAutoOn, jlvl, jobCapPlaces, jobLock, jobReady, jobUnlocked, kidsOf, knMult, militaryPower, overcrowdPenalty, popTotal, prestige, realmPop, recId, recUnlocked, rulingDyn, spouseOf, stabilityState, toast, toolDemand, totalDemo, totalLentAdults, warHeat, workersOf,
} from "./util.js";
import {
  T, mapScaleLabel,
} from "./map.js";
import {
  getSuccLaw, heirCandidates, heirReasonTip,
} from "./people.js";
import {
  STARTER_JOBS, baseSkillFor, canPersonTakeJob, getAvailableEvolutions, isEvolvedSkill, isJobObsolete,
  isJobUnlockedForSettlement, jobUnlockHint, secEvolveLvl,
} from "./professions.js";
import {
  canDemolishBuilding, canSalvageItem, constructCoeff, craftSupportStats, demolishRefund, estFishYield,
  estHuntYield, farmerFertilizerReq, farmerFertilizerShare, getUpkeepYearRecipe, leatherScraperChance, maxDemolishCount,
  minerYields, planCostCraft, planCraft, planMaxCraft, salvageExcessCount, toolMult,
} from "./economy/index.js";
import {
  dynTechBonus, eraProgressInfo, techGateStatus, techPrereqChain, techSeqValid,
} from "./research.js";
import {
  aiDefensePower, militaryPowerOnFront, warFrontShare,
} from "./world.js";
import {
  canAcceptPeace,
} from "./diplomacy.js";
import {
  getAutoLimit, isAutoOn,
} from "./automation.js";
import {
  EVENTS,
} from "./events_data.js";
import {
  skipBrokenDecision,
} from "./events.js";
import {
  calcStabilityTarget, nextStageName, objDesc,
} from "./simulation.js";
import {
  SCROLL_KEYS, cancelShowTip, dismissTipOnScroll, hideTip, scheduleShowTip, syncTip,
  tip, tipLocked, tipPendingEl, tipSourceEl,
} from "./tooltip.js";
import {
  bindMapCanvas, drawMap, mapHeaderHtml, mapOwnedCount, mapSubPanelHtml, viewMap,
} from "./mapView.js";
import {
  renderAdvisor,
} from "./tutorial.js";
import {
  save,
} from "./app/saveflow.js";

const D = {};
function markAll() {
  [
    "status",
    "ruler",
    "obj",
    "people",
    "craft",
    "tech",
    "rod",
    "settle",
    "build",
    "tabs",
    "map",
  ].forEach((k) => (D[k] = 1));
}
const chronVisible = () =>
  window.innerWidth > 1280 || (S && S.ui.tab === "log");
let pointerHeld = false,
  lastDecisionKey = "",
  lastObjHtml = "",
  lastTabsHtml = "";
document.addEventListener("pointerdown", () => (pointerHeld = true));
document.addEventListener("pointerup", () => (pointerHeld = false));
document.addEventListener("pointercancel", () => (pointerHeld = false));
function appendLogNode(e) {
  const list = $("logList");
  if (!list) return;
  if (typeof isLogCatVisible === "function" && !isLogCatVisible(e.cat)) return;
  const d = document.createElement("div");
  d.className = "log-entry c-" + e.cat;
  const safeHtml =
    typeof sanitizeLogHtml === "function" ? sanitizeLogHtml(e.html) : e.html;
  d.innerHTML = `<span class="li">${esc(e.icon || "")}</span><span><span class="lt">Год ${e.y} · ${SEASONS[e.s]}</span>${safeHtml}</span>`;
  list.prepend(d);
  while (list.children.length > 200) list.lastChild.remove();
}
function rebuildLog() {
  const l = $("logList");
  if (!l) return;
  l.innerHTML = "";
  const arr = S.log
    .filter(
      (e) => typeof isLogCatVisible !== "function" || isLogCatVisible(e.cat),
    )
    .slice(-120);
  if (!arr.length) {
    l.innerHTML = `<div class="hint" style="text-align:center;padding:32px 10px;color:var(--muted)">Все записи скрыты текущими фильтрами.<br><button class="btn btn-s" data-a="logFilter" data-id="all" style="margin-top:10px">✨ Включить все</button></div>`;
    return;
  }
  for (let i = arr.length - 1; i >= 0; i--) {
    const e = arr[i];
    const d = document.createElement("div");
    d.className = "log-entry c-" + e.cat;
    d.style.animation = "none";
    const safeHtml =
      typeof sanitizeLogHtml === "function" ? sanitizeLogHtml(e.html) : e.html;
    d.innerHTML = `<span class="li">${esc(e.icon || "")}</span><span><span class="lt">Год ${e.y} · ${SEASONS[e.s]}</span>${safeHtml}</span>`;
    l.append(d);
  }
}
function renderAll() {
  if (!S) return;
  renderStatus();
  renderRuler();
  renderMini();
  renderObjs();
  renderTabs();
  D.tabs = 0;
  renderDecision();
  renderWarBanner();
  renderPanel(false);
  if (S.ui.tab === "map") drawMap();
  if (typeof renderAdvisor === "function") renderAdvisor();
  if (typeof syncTip === "function") syncTip();
}
function renderStatus() {
  const f = foodUnits(),
    trend = S.trend.food || 0,
    house = popTotal(),
    cap = housingCap(),
    idle = assigned();
  const idleSum = idle.abstractFree + idle.namedIdle;
  const techIdle =
    !S.research &&
    S.era < 11 &&
    TECHS.some(
      (t) =>
        t[3] > 0 &&
        !has(t[0]) &&
        (!t[4] || has(t[4])) &&
        (typeof techGateStatus !== "function" || techGateStatus(t[0]).ok),
    );
  $("hSet").textContent = S.setName;
  $("eraBadge").innerHTML = `${ERAS[S.era][1]} ${ERAS[S.era][0]}`;
  $("eraBadge").dataset.wiki = `eras:${S.era}`;
  $("stageBadge").innerHTML =
    `${STAGES[Math.min(S.stage, 10)][2]} ${S.stage < STAGES.length ? STAGES[S.stage][0] : "Предел-" + (S.stage - 10)}`;
  $("stageBadge").dataset.wiki =
    `stages:${Math.min(S.stage, STAGES.length - 1)}`;
  $("dateTxt").innerHTML =
    `Год ${Math.floor(S.tick / 4) + 1} · ${SEASON_I[S.tick % 4]} ${SEASONS[S.tick % 4]}`;
  const stabCls =
    S.stability > 55 ? "m-ok" : S.stability > 30 ? "m-warn" : "m-bad";
  const curSt = Math.round(S.stability);
  const stInfo =
    typeof stabilityState === "function"
      ? stabilityState(curSt)
      : {
          tier: 2,
          name: "⚖️ Спокойствие",
          cls: "",
          prod: 1,
          foodProd: 1,
          build: 1,
          kn: 1,
          birth: 1,
          trade: 1,
        };
  const stCalcNow =
    typeof calcStabilityTarget === "function"
      ? calcStabilityTarget()
      : {
          target: S.trend.stabTarget ?? 54,
          factors: S.trend.stabFactors || [],
        };
  const pctStr = (m) => {
    const d = Math.round((m - 1) * 100);
    return (d >= 0 ? "+" : "−") + Math.abs(d) + "%";
  };
  const armMult = (0.7 + (S.stability / 100) * 0.5).toFixed(2);
  const stFx =
    stInfo.tier === 2
      ? `Базовый уровень · Армия ×${armMult}`
      : `Добыча ${pctStr(stInfo.prod)}${stInfo.foodProd !== stInfo.prod ? ` (пища ${pctStr(stInfo.foodProd)})` : ""} · Стройка ${pctStr(stInfo.build)} · Наука ${pctStr(stInfo.kn)} · Торговля ${pctStr(stInfo.trade)} · Рост ${pctStr(stInfo.birth)}${stInfo.tier === 4 ? " · Род +1 реп./год" : ""} · Армия ×${armMult}`;
  const nextHint =
    stInfo.tier === 4
      ? "Максимум: +10% ко всему и +1 реп./год"
      : stInfo.tier === 3
        ? "До 85+ (✨ Воодушевление +10%)"
        : stInfo.tier === 2
          ? "70+ даст 🙂 Благоденствие (+5%); ниже 45 — спад"
          : stInfo.tier === 1
            ? "Ниже 30 начнётся смута и риск бунта!"
            : "Опасность бунта! Срочно поднимите едой или пиром";

  const factorsLine = stCalcNow.factors.length
    ? `<div class='tip-sec'><b style='color:var(--ink)'>Факторы:</b> ${stCalcNow.factors.join(" · ")}</div>`
    : "";
  const stabTip = `<b>${stInfo.name}</b> (${curSt}/100 → цель ${Math.round(stCalcNow.target)})<br><span class='${stInfo.cls || "inf"}'>${stFx}</span>${factorsLine}<div class='tip-sec' style='color:#a89a8a;border-top:none;margin-top:3px'>${nextHint}</div>`;
  if (!Array.isArray(S.pinnedRes)) S.pinnedRes = [];
  const pinnedKeys = S.pinnedRes.filter((k) => RES[k] && S.seen[k]).slice(0, 8);
  let pinnedHtml = "";
  if (pinnedKeys.length) {
    pinnedHtml += `<span class="stat-sep" title="Отслеживаемые ресурсы склада"></span>`;
    pinnedKeys.forEach((k) => {
      pinnedHtml += `<span class="stat stat-pinned" data-a="openWarehouse" data-tip="<b>${RES[k][0]}</b><br>${RES[k][5]}<br><span class='dim'>клик — открыть склад</span>" data-wiki="resources:${k}">${RES[k][1]} <b>${fmt(stock(k))}</b></span>`;
    });
  }
  pinnedHtml += `<button class="stat stat-pin-btn" data-a="openWarehouse" data-tip="<b>Отслеживание склада</b><br>Закрепить до 8 ресурсов на верхней панели">📌 ${pinnedKeys.length ? `${pinnedKeys.length}/8` : "+ Отслеживать"}</button>`;

  const winBadge = S.launched
    ? `<span class="stat stat-inf" data-tip="Колония у звёзд основана! Основной путь летописи завершён." data-wiki="world:victory">🏆 <b>Победа</b></span>`
    : "";
  const popCls = house > cap ? "bad" : house === cap ? "warn" : "";
  const overPen = overcrowdPenalty(house, cap);
  const pTrend = (S.trend && S.trend.prestige) || 0;
  const pShow = Math.abs(pTrend) < 0.05 ? 0 : pTrend;
  const rSt = ruler();
  const pRecov =
    2 + S.stage + Math.floor((rSt && rSt.alive ? lvl(rSt, "dip") : 0) * 0.5);
  const pSpentTip =
    S.prestigeSpent > 0
      ? `<br><span class='warn'>Расход на вассалов: −${Math.round(S.prestigeSpent)} (восст. +${pRecov}/год)</span>`
      : "";
  const popTip = `<b>Народ и жильё</b>: ${fmt(house)} чел. / ${fmt(cap)} мест<br>Всего в державе: ${fmt(realmPop())} душ${house > cap ? `<br><span class='bad'>⚠️ Перенаселение! −${overPen} к согласию, дети не рождаются</span>` : house === cap ? "<br><span class='warn'>Все места заняты — для роста нужны хижины</span>" : `<br><span class='ok'>Свободных мест: ${fmt(cap - house)}</span>`}`;
  $("status").innerHTML = `
 ${winBadge}<span class="stat ${popCls}" data-a="tab" data-id="people" style="cursor:pointer" data-tip="${popTip}" data-wiki="buildings:hut">👥 <b>${fmt(house)}/${fmt(cap)}</b></span>
 <span class="stat" data-tip="Расход: ${(S.trend.need || 0).toFixed(1)}/сез. · Добыча: ${(S.trend.foodIn || 0).toFixed(1)} · Порча: ${(S.trend.spoil || 0).toFixed(1)}" data-wiki="mechanics:food">🍖 <b>${fmt(f)}</b><span class="${trend >= 0 ? "trend-up" : "trend-down"}">${fmt1(trend)}</span></span>
 <span class="stat" data-tip="Деревья во владениях. Без лесопосадок запасы иссякнут" data-wiki="mechanics:gather">🌲 <b>${fmt(T ? T.trees : 0)}</b></span>
 <span class="stat" data-tip="Численность дикого зверя. Без разведения запасы иссякнут" data-wiki="mechanics:gather">🦌 <b>${fmt(T ? T.animalTotal : 0)}</b></span>
 <span class="stat" data-tip="${T && T.water ? "Рыба в водоёмах владений" : "Во владениях нет водоёма — рыбалка недоступна"}" data-wiki="mechanics:water">🐟 <b>${T && T.water ? fmt(T.fishTotal) : "—"}</b></span>
 <span class="stat ${techIdle ? "stat-inf" : ""}" data-a="tab" data-id="tech" style="cursor:pointer" data-tip="${techIdle ? "<b>Исследование не выбрано!</b> Нажмите, чтобы перейти в «Знания»" : "Знания: население даёт ×" + knMult().toFixed(2)}" data-wiki="mechanics:knowledge">📚 <b>${fmt(S.knowledge)}</b><span class="trend-up">${fmt1(S.trend.kn || 0)}</span></span>
 <span class="stat" data-tip="${stabTip}" data-wiki="mechanics:stability">⚖️ <span class="meter ${stabCls}"><i style="width:${S.stability}%"></i></span><b>${Math.round(S.stability)}</b></span>
 <span class="stat ${house > cap ? "bad" : ""}" data-a="tab" data-id="build" style="cursor:pointer" data-tip="Жильё: ${fmt(house)}/${fmt(cap)} мест (хижин: ${bcount("hut")}). Нажмите, чтобы открыть «Стройку»" data-wiki="buildings:hut">🏠 <b>${fmt(cap)}</b></span>
 ${(() => {
   const aw =
     S.world && Array.isArray(S.world.ents)
       ? S.world.ents.find((e) => e.status === "war")
       : null;
   const wTip = aw
     ? `<b>⚔️ Идёт война: ${esc(aw.name)}</b> (счёт ${Math.round((S.warScore && S.warScore[aw.id]) || 0)}/100)<br>Ваша мощь ${militaryPower().toFixed(1)} vs враг ${aw.mil.toFixed(1)}.<br><span class='dim'>клик — перейти к управлению войной</span>`
     : "<b>Военная мощь / оборона</b><br>Определяет исход войн и защиту от набегов.<br><span class='dim'>клик — нанять воинов во вкладке «Народ»</span>";
   const wAttr = aw
     ? `data-a="openEntDip" data-id="${aw.id}"`
     : `data-a="tab" data-id="people"`;
   return `<span class="stat ${aw ? "stat-alert" : ""}" ${wAttr} style="cursor:pointer" data-tip="${wTip}" data-wiki="mechanics:war">⚔️ <b>${militaryPower().toFixed(1)}/${defensePower().toFixed(1)}</b>${warHeat() > 1 ? " 🔥" : ""}</span>`;
 })()}
 <span class="stat" data-a="bonusesMenu" style="cursor:pointer" data-tip="<b>Престиж державы</b>: ${Math.round(prestige())} (${fmt1(pShow)} за сезон)${pSpentTip}<br>Нужен для вассализации («Старшинство») и удержания вассалов от бунта.<br><span class='dim'>Строй, прежние земли, дворцы, храмы, техи, репутация рода</span>" data-wiki="mechanics:prestige">⚜️ <b>${Math.round(prestige())}</b><span class="${pShow >= 0 ? "trend-up" : "trend-down"}" style="${pShow === 0 ? "color:var(--dim)" : ""}">${fmt1(pShow)}</span></span>
 ${has("coin") || stock("coins") > 0 ? `<span class="stat ${S.flags && (S.flags.armyUnpaid || S.flags.sciUnpaid) ? "stat-alert" : ""}" data-a="openMarket" style="cursor:pointer" data-tip="<b>Казна державы</b>: ${fmt(stock("coins"))} 🪙 (${fmt1((S.trend && S.trend.coins) || 0)}/сез. чистого дохода)${S.flags && S.flags.armyUnpaid ? "<br><span class='bad'>⚠️ Не хватает монет на жалование войску (−25% мощи, −3 ⚖️)</span>" : ""}${S.flags && S.flags.sciUnpaid ? "<br><span class='warn'>⚠️ Не хватает монет учёным/инженерам (−35% выработки)</span>" : ""}<br><span class='dim'>клик — открыть Купеческую лавку</span>" data-wiki="resources:coins">🪙 <b>${fmt(stock("coins"))}</b><span class="${((S.trend && S.trend.coins) || 0) >= 0 ? "trend-up" : "trend-down"}">${fmt1((S.trend && S.trend.coins) || 0)}</span></span>` : ""}
 <span class="stat ${S.tick >= 2 && idleSum > 0 ? "stat-alert" : ""}" data-a="tab" data-id="people" style="cursor:pointer" data-tip="Праздные руки — свободные работники без дела. Нажмите, чтобы назначить">💤 <b>${idleSum}</b></span>${pinnedHtml}`;
}
function renderRuler() {
  const r = ruler(),
    el = $("rulerCard");
  if (!r) {
    el.innerHTML = `<div class="hint">Трон пуст…</div>`;
    return;
  }
  const a = age(r),
    sp = spouseOf(r),
    kids = kidsOf(r.id),
    reign = Math.floor(S.tick / 4) - S.reignStart + 1,
    dyn = rulingDyn(),
    heir = heirCandidates()[0];
  const hCls = r.health > 60 ? "m-ok" : r.health > 30 ? "m-warn" : "m-bad";
  el.innerHTML = `
 <div class="r-top"><div class="portrait">${esc(r.name[0] || "?")}</div>
 <div><div class="r-name">${esc(r.name)}</div><div class="hint">${S.stage < STAGES.length ? STAGES[S.stage][1] : "Владыка Предела"} · ${a} лет · правит ${reign} г.</div>
 ${dyn ? `<span class="tag" style="color:${dyn.color};border-color:${dyn.color}">🏛️ ${esc(dyn.name)}</span>` : `<span class="tag">Безымянный род</span>`}</div></div>
 <div class="kv"><span>❤️ Здоровье</span><span class="meter ${hCls}" style="width:110px"><i style="width:${r.health}%"></i></span></div>
 <div class="kv"><span>👑 Правление</span><b class="mono">ур. ${lvl(r, "rule")}</b></div>
 ${(() => {
   const pars = (r.parents || []).map(byId).filter(Boolean);
   return pars.length
     ? `<div class="kv"><span>👪 Родители</span><span>${pars.map((x) => esc(x.name) + (x.alive ? "" : " †")).join(" и ")}</span></div>`
     : "";
 })()}
 ${(() => {
   if (!S.flags.regent) return "";
   const reg = S.regentId != null ? byId(S.regentId) : null;
   return `<div class="hint warn" style="margin:4px 0 6px">👑 Регент: ${reg && reg.alive ? `<b>${esc(reg.name)}</b> (${age(reg)} л., правление ур. ${lvl(reg, "rule")})` : "Совет старейшин"}</div>`;
 })()}
 <div class="kv"><span>💞 Супруг(а)</span><span>${sp && sp.alive ? esc(sp.name) + ", " + age(sp) + " л." : a >= 16 ? `<span class='warn'>нет</span> <button class="btn btn-s btn-p" data-a="openMarry" data-id="${r.id}" style="padding:1px 7px;font-size:11px;margin-left:4px">💞 Найти пару</button>` : "<span class='dim'>рано (с 16 л.)</span>"}</span></div>
 <div class="kv"><span>👶 Дети</span><span>${kids.length ? kids.map((k) => esc(k.name) + " (" + age(k) + ")").join(", ") : "<span class='warn'>нет</span>"}</span></div>
 <div class="traits">${r.traits.map((t) => `<span class="chip" data-tip="${TRAITS[t][1]}">${TRAITS[t][0]}</span>`).join("")}</div>
 ${S.flags && S.flags.usurpUntil && S.tick < S.flags.usurpUntil ? `<div class="hint bad" style="margin-top:6px">⚔️ Смута престола: −15% добычи, −6 ⚖️ (ещё ${Math.ceil((S.flags.usurpUntil - S.tick) / 4)} г.)</div>` : ""}${heir ? `<div class="hint" style="margin-top:9px;cursor:help" data-tip="${typeof heirReasonTip === "function" ? heirReasonTip(r, heir) : ""}" data-wiki="mechanics:dynasty">👑 Наследник рода: <b>${esc(heir.name)}</b>${S.flags && S.flags.designatedHeir === heir.id ? " <span class='gold'>(названый)</span>" : ""}</div>` : a > 38 ? `<div class="heir-warn">⚠ В роду нет наследника!</div>` : `<div class="hint warn" style="margin-top:9px">Роду нужен наследник.</div>`}`;
}
function renderMini() {
  const r = ruler();
  if (!r) return;
  const h = heirCandidates()[0];
  const house = popTotal(),
    cap = housingCap();
  $("miniRuler").innerHTML =
    `<b class="serif" style="color:var(--acc1)">${esc(r.name)}</b><span>${age(r)} лет</span><span>❤️ ${Math.round(r.health)}</span><span class="${house > cap ? "bad" : ""}">👥 ${fmt(house)}/${fmt(cap)}</span><span>🌲${fmt(T ? T.trees : 0)} 🦌${fmt(T ? T.animalTotal : 0)} 🐟${T && T.water ? fmt(T.fishTotal) : "—"}</span><span>${h ? "👑 " + esc(h.name) : "<span class='bad'>нет наследника</span>"}</span>`;
}
function renderObjs() {
  let html = `<div class="sect" style="margin-top:0">🎯 Путь рода <button class="wiki-q" data-wl="basics:objectives" title="О целях и развитии">?</button></div>`;
  for (let i = S.objIndex; i < S.objIndex + 2; i++) {
    const o = objDesc(i),
      [cur, max] = o.p(),
      pct = clamp((cur / max) * 100, 0, 100),
      isCur = i === S.objIndex;
    const showTab =
      isCur &&
      o.tab &&
      (S.ui.tab !== o.tab || (o.tabOverlay && S.ui.overlay !== o.tabOverlay));
    html += `<div class="obj ${i > S.objIndex ? "next" : ""}"><div class="obj-t"><span>${o.icon}</span><span>${o.t}</span></div><div class="hint">${o.d}</div><div class="meter"><i style="width:${pct}%"></i></div><div class="hint mono" style="margin-top:3px">${fmt(cur)} / ${fmt(max)}</div>`;
    if (isCur && o.tip) html += `<div class="obj-tip">${o.tip}</div>`;
    if (isCur && (showTab || o.wiki))
      html += `<div class="obj-links">${showTab ? `<button class="btn btn-s" data-a="tab" data-id="${o.tab}" ${o.tabOverlay ? `data-overlay="${o.tabOverlay}"` : ""}>${o.tabLabel}</button>` : ""}${o.wiki ? `<button class="btn btn-s" data-wl="${o.wiki}">📖 Подробнее</button>` : ""}</div>`;
    html += `</div>`;
  }
  if (html !== lastObjHtml) {
    $("objCard").innerHTML = html;
    lastObjHtml = html;
  }
}
const TABS = [
  ["settle", "🏕️ Поселение"],
  ["build", "🏗️ Стройка"],
  ["map", "🗺️ Карта мира"],
  ["people", "👥 Народ"],
  ["craft", "⚒️ Мастерская"],
  ["tech", "📚 Знания"],
  ["rod", "🏛️ Род"],
];
function renderTabs() {
  const idle = assigned(),
    idleSum = idle.abstractFree + idle.namedIdle;
  const techAlert =
    !S.research &&
    S.era < 11 &&
    TECHS.some(
      (t) =>
        t[3] > 0 &&
        !has(t[0]) &&
        (!t[4] || has(t[4])) &&
        (typeof techGateStatus !== "function" || techGateStatus(t[0]).ok),
    );
  const pplAlert = S.tick >= 2 && idleSum > 0;
  const worldAlert = !!S.proclaimReady;
  const upkeepWarn =
    S.trend &&
    Array.isArray(S.trend.upkeepLack) &&
    S.trend.upkeepLack.length > 0;
  const builderOpen =
    typeof isJobUnlockedForSettlement === "function"
      ? isJobUnlockedForSettlement("builder")
      : has("construction");
  const buildHalt =
    S.queue.length > 0 && builderOpen && workersOf("builder").count === 0;
  let html = TABS.map(([id, n]) => {
    let dot = "";
    if (id === "tech" && techAlert)
      dot = `<span class="t-dot t-dot-inf" title="Исследование не выбрано"></span>`;
    if (id === "people" && pplAlert)
      dot = `<span class="t-dot" title="Есть свободные работники: ${idleSum}"></span>`;
    if (id === "map" && worldAlert)
      dot = `<span class="t-dot t-dot-gold" title="Готово провозглашение!"></span>`;
    if (id === "build" && (buildHalt || upkeepWarn))
      dot = `<span class="t-dot" style="background:var(--warn)" title="${buildHalt ? "Стройка остановлена: нужен строитель!" : "Не хватает ресурсов на содержание построек!"}"></span>`;
    return `<button class="tab ${S.ui.tab === id ? "sel" : ""}" data-a="tab" data-id="${id}">${n}${dot}</button>`;
  }).join("");
  if (window.innerWidth <= 1280) {
    const u = S.ui.unread || 0;
    html += `<button class="tab ${S.ui.tab === "log" ? "sel" : ""}" data-a="tab" data-id="log">🕯️ Летопись${u ? `<span class="nbadge">${u > 99 ? "99+" : u}</span>` : ""}</button>`;
  }
  if (html !== lastTabsHtml) {
    $("tabs").innerHTML = html;
    lastTabsHtml = html;
  }
}
function renderDecision() {
  if (!S) return;
  if (
    !S.pendingDecision &&
    Array.isArray(S.decisionQueue) &&
    S.decisionQueue.length > 0
  ) {
    S.pendingDecision = S.decisionQueue[0];
  }
  const pd = S.pendingDecision;
  const ev = pd ? EVENTS.find((e) => e.id === pd.eid) : null;
  const vars = pd ? pd.vars || {} : {};
  const queueLen = Array.isArray(S.decisionQueue)
    ? S.decisionQueue.length
    : pd
      ? 1
      : 0;
  const totalBatch = Math.max(queueLen, S.decisionBatchTotal || 0);
  const doneCount = S.decisionBatchDone || 0;

  const el = $("decision");
  if (!pd) {
    lastDecisionKey = "";
    el.innerHTML = "";
    return;
  }
  if (!ev) {
    lastDecisionKey = "";
    if (typeof skipBrokenDecision === "function") {
      skipBrokenDecision(
        pd.eid,
        "render:missing",
        new Error("Event not found"),
      );
    } else {
      S.pendingDecision = null;
      if (typeof toast === "function")
        toast("Событие пропущено из-за ошибки", "bad", "⚠️");
    }
    if (typeof save === "function") save(true);
    if (S.pendingDecision) renderDecision();
    else el.innerHTML = "";
    return;
  }
  try {
    const visSig = ev.ch
      .map((c) => {
        if (c.cond && !c.cond(vars)) return "0";
        const dis = c.disabled && c.disabled(vars) ? 1 : 0;
        const h = typeof c.h === "function" ? c.h(vars) : c.h;
        return `1:${dis}:${h}`;
      })
      .join("|");
    const key =
      pd.eid +
      JSON.stringify(vars) +
      "#" +
      visSig +
      "#" +
      queueLen +
      "#" +
      doneCount;
    if (key === lastDecisionKey) return;
    lastDecisionKey = key;

    const visCh = ev.ch
      .map((c, i) => ({ c, i }))
      .filter(({ c }) => !c.cond || c.cond(vars));
    const firstOk = visCh.find(({ c }) => !(c.disabled && c.disabled(vars)));

    const queueBadge =
      totalBatch > 1
        ? `<div class="hint ok mono" style="margin-left:auto;font-weight:700">📋 Решено: ${doneCount}/${totalBatch} (осталось: ${queueLen})</div>`
        : "";

    el.innerHTML = `<div class="decision">
      <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px">
        <div class="timefreeze">⏸ ВРЕМЯ ОСТАНОВЛЕНО — ТРЕБУЕТСЯ РЕШЕНИЕ</div>
        ${queueBadge}
      </div>
      <h3>${ev.icon} ${ev.title}${ev.wiki ? ` <button class="wiki-q" data-wl="${ev.wiki}" title="Открыть статью в Кодексе">?</button>` : ""}</h3>
      <p>${ev.text(vars)}</p>
      ${ev.extraHtml ? ev.extraHtml(vars) : ""}
      <div class="dec-choices">${visCh
        .map(({ c, i }) => {
          const dis = c.disabled ? c.disabled(vars) : false;
          const t = typeof c.t === "function" ? c.t(vars) : c.t;
          const h = typeof c.h === "function" ? c.h(vars) : c.h;
          return `<button class="btn ${firstOk && firstOk.i === i ? "btn-p" : ""}" data-a="choice" data-i="${i}" ${dis ? "disabled" : ""}>${t}<small>${h}</small></button>`;
        })
        .join("")}</div>
    </div>`;
  } catch (err) {
    lastDecisionKey = "";
    if (typeof skipBrokenDecision === "function") {
      skipBrokenDecision(pd.eid, "render", err);
    } else {
      console.error("Ошибка события (render):", pd.eid, err);
      if (Array.isArray(S.decisionQueue) && S.decisionQueue.length) {
        S.decisionQueue.shift();
        S.pendingDecision = S.decisionQueue[0] || null;
      } else {
        S.pendingDecision = null;
      }
      if (typeof toast === "function")
        toast("Событие пропущено из-за ошибки", "bad", "⚠️");
    }
    if (typeof save === "function") save(true);
    if (S.pendingDecision) renderDecision();
    else el.innerHTML = "";
  }
}
function renderPanel(force) {
  const t = S.ui.tab,
    key = t === "log" ? "tabs" : t;
  if (!force && !D[key] && !(t === "map" && D.world)) return;
  const ae = document.activeElement;
  const isTyping =
    ae &&
    ae.tagName === "INPUT" &&
    Date.now() - Number(ae.dataset.typing || 0) < 3500;
  if (
    !force &&
    (pointerHeld ||
      (ae && (ae.tagName === "SELECT" || isTyping) && $("panel").contains(ae)))
  )
    return;
  D[key] = 0;
  if (t === "map") D.world = 0;
  if (t === "map" && !force && $("mapCanvas")) {
    const mh = $("mapHeader"),
      ms = $("mapScale"),
      sub = $("mapSubPanel");
    if (mh) mh.innerHTML = mapHeaderHtml();
    if (ms)
      ms.textContent = `${mapScaleLabel(S.map.stage)} · под контролем ${mapOwnedCount()}/${S.map.size * S.map.size}`;
    if (sub) sub.innerHTML = mapSubPanelHtml();
    if (
      typeof tipSourceEl !== "undefined" &&
      tipSourceEl &&
      !tipSourceEl.isConnected
    )
      hideTip();
    drawMap();
    return;
  }
  rescueNodes();
  const p = $("panel");
  if (t === "settle") p.innerHTML = viewSettle();
  else if (t === "build") p.innerHTML = viewBuild();
  else if (t === "map" || t === "world") p.innerHTML = viewMap();
  else if (t === "people") p.innerHTML = viewPeople();
  else if (t === "craft") p.innerHTML = viewCraft();
  else if (t === "tech") p.innerHTML = viewTech();
  else if (t === "rod") p.innerHTML = `<div id="rodTop"></div>` + viewRod();
  else if (t === "log") {
    p.innerHTML = `<div id="logDock"></div>`;
    S.ui.unread = 0;
    renderTabs();
  }
  mountNodes();
  hideTip();
  if (force) {
    renderObjs();
    if (typeof renderAdvisor === "function") renderAdvisor();
  }
  if (t === "map" || t === "world") {
    bindMapCanvas();
    drawMap();
  }
}
function rescueNodes() {
  const rc = $("rulerCard"),
    oc = $("objCard"),
    ch = $("chronicle");
  if (rc && rc.parentElement.id !== "leftHome") $("leftHome").append(rc);
  if (oc && oc.parentElement.id !== "leftHome") $("leftHome").append(oc);
  if (ch && ch.parentElement.id !== "chronHome") $("chronHome").append(ch);
}
function mountNodes() {
  if (window.innerWidth <= 920 && S.ui.tab === "rod") {
    const d = $("rodTop");
    if (d) {
      d.style.display = "flex";
      d.style.flexDirection = "column";
      d.style.gap = "12px";
      d.style.marginBottom = "14px";
      d.append($("rulerCard"));
      d.append($("objCard"));
    }
  }
  if (window.innerWidth <= 1280 && S.ui.tab === "log") {
    const d = $("logDock");
    if (d) {
      d.style.height = "calc(100vh - 250px)";
      d.style.display = "flex";
      d.style.flexDirection = "column";
      d.append($("chronicle"));
      $("chronicle").style.flex = "1";
      rebuildLog();
    }
  }
}
function layout() {
  lastObjHtml = "";
  lastTabsHtml = "";
  renderTabs();
  renderObjs();
  renderPanel(true);
}
function craftSpendStr(netSpent) {
  return Object.entries(netSpent)
    .map(([k, v]) => `${v % 1 ? v.toFixed(1) : v} ${RES[k] ? RES[k][1] : k}`)
    .join(" + ");
}
function resChips(cost) {
  return Object.keys(cost)
    .map((k) => {
      const lack = stock(k) + 1e-6 < cost[k];
      if (!lack)
        return `<span class="chip" data-tip="<b>${RES[k][0]}</b><br>${RES[k][5]}">${RES[k][1]} ${fmt(stock(k))}/${fmt(cost[k])}</span>`;
      const miss = Math.max(0, cost[k] - stock(k));
      const plan = typeof planCraft === "function" ? planCraft(k, miss) : null;
      if (plan) {
        const outAmt = plan.steps
          .filter((s) => s.r.o === k)
          .reduce((sum, s) => sum + s.r.q * s.batches, 0);
        const spend = craftSpendStr(plan.netSpent);
        return `<button type="button" class="chip lack craftable" data-a="quickCraft" data-id="${k}" data-need="${miss}" data-craft-res="${k}" data-craft-need="${miss}" data-craft-out="${outAmt}" data-craft-spend="${esc(spend)}" data-tip="<b>${RES[k][0]}</b><br>${RES[k][5]}<br><span class='ok'>⚒️ Можно создать +${outAmt} из: ${esc(spend)}</span>">${RES[k][1]} ${fmt(stock(k))}/${fmt(cost[k])} <b>⚒️</b></button>`;
      }
      return `<span class="chip lack" data-tip="<b>${RES[k][0]}</b><br>${RES[k][5]}">${RES[k][1]} ${fmt(stock(k))}/${fmt(cost[k])}</span>`;
    })
    .join("");
}
function territoryCard() {
  const a = T || {
    trees: 0,
    animalTotal: 0,
    fishTotal: 0,
    water: false,
    min: {},
    owned: 0,
    area: 0,
  };
  const minerals = Object.keys(a.min)
    .filter((k) => RES[k])
    .sort((x, y) => a.min[y] - a.min[x])
    .slice(0, 8);
  return `<div class="card"><div class="rec-head"><span class="ri">🗺️</span>Зона добычи · уч.: ${a.owned}${S.lands.length ? ` + прежних земель: ${S.lands.length}` : ""}</div>
 <div class="tile-grid">
  <div class="res-chip" data-tip="Деревья. Вырубка без посадок истощает лес"><span class="ri">🌲</span>Деревья<b>${fmt(a.trees)}</b></div>
  <div class="res-chip" data-tip="Численность дикого зверя. Без разведения запасы иссякнут"><span class="ri">🦌</span>Зверь<b>${fmt(a.animalTotal)}</b></div>
  <div class="res-chip ${a.water ? "" : "lack"}" data-tip="${a.water ? "Рыба в водоёмах владений" : "Во владениях нет водоёма — рыбалка недоступна"}"><span class="ri">🐟</span>Рыба<b>${a.water ? fmt(a.fishTotal) : "—"}</b></div>
  <div class="res-chip" data-tip="Текущий запас / максимум ягодников во владениях"><span class="ri">🍓</span>Ягодники<b>${fmt(a.berry != null ? a.berry : a.berryCap)}/${fmt(a.berryCap)}</b></div>
 </div>
 <div class="chain" style="margin-top:9px">${minerals.map((k) => `<span class="chip" data-tip="Запас в породе: ${RES[k][0]}">${RES[k][1]} ${fmt(a.min[k])}</span>`).join("") || '<span class="hint">Недра ещё не разведаны</span>'}</div>
 ${!a.water ? '<div class="hint warn" style="margin-top:7px">🚫 Водоёма во владениях нет. Займите чужой берег — и откроется рыбалка.</div>' : '<div class="hint ok" style="margin-top:7px">💧 Водоём есть: при зарыблении рыбалка станет надёжным источником пищи.</div>'}
 </div>`;
}

function fmtUpkAmt(n) {
  return n % 1 ? n.toFixed(1) : String(n);
}
function bldUpkeepLine(id, b, cnt) {
  const u = b.upkeep;
  if (!u || cnt <= 0) return "";
  const cond = Math.round(bldCond(id));
  const paused = isBldPaused(id);
  const lack =
    S.trend &&
    Array.isArray(S.trend.upkeepLack) &&
    S.trend.upkeepLack.includes(id);
  const parts = [];
  if (u.season) {
    parts.push(
      Object.entries(u.season)
        .map(([k, v]) => `${fmtUpkAmt(v * cnt)} ${RES[k][1]}`)
        .join(" + ") + "/сез.",
    );
  }
  if (u.seasonAlt) {
    parts.push(
      u.seasonAlt
        .map(([k, v]) => `${fmtUpkAmt(v * cnt)} ${RES[k][1]}`)
        .join(" или ") + "/сез.",
    );
  }
  if (u.winterAlt) {
    parts.push(
      "зимой: " +
        u.winterAlt
          .map(([k, v]) => `${fmtUpkAmt(v * cnt)} ${RES[k][1]}`)
          .join(" или "),
    );
  }
  const yr =
    typeof getUpkeepYearRecipe === "function"
      ? getUpkeepYearRecipe(id)
      : u.year;
  if (yr) {
    const inGrace = !!(u.graceYears && S.tick < u.graceYears * 4);
    const yearCnt = inGrace
      ? Math.max(0, cnt - (u.graceFreeCount || cnt))
      : cnt;
    if (yearCnt > 0) {
      parts.push(
        Object.entries(yr)
          .map(([k, v]) => `${fmtUpkAmt(v * yearCnt)} ${RES[k][1]}`)
          .join(" + ") +
          "/год" +
          (inGrace && yearCnt < cnt ? ` (льгота на ${cnt - yearCnt})` : ""),
      );
    } else if (inGrace) {
      const yrsLeft = Math.max(1, Math.ceil((u.graceYears * 4 - S.tick) / 4));
      parts.push(`ремонт: льгота (${yrsLeft} г.)`);
    }
  }
  const condCls = cond >= 80 ? "ok" : cond >= 50 ? "warn" : "bad";
  const stTag = paused
    ? `<span class="tag">⏸ На паузе</span>`
    : lack
      ? `<span class="tag bad">⚠️ Нехватка</span>`
      : "";
  const pauseBtn = u.toggleable
    ? `<button class="btn btn-s" data-a="toggleBldPause" data-id="${id}" title="${paused ? "Возобновить работу здания" : "Приостановить, чтобы не тратить ресурсы"}">${paused ? "▶ Вкл" : "⏸ Пауза"}</button>`
    : "";
  return `<div class="hint" style="margin:4px 0 7px;display:flex;align-items:center;gap:6px;flex-wrap:wrap">
    <span>🔧 <b class="${condCls}">${cond}%</b></span>
    ${parts.length ? `<span>· ${parts.join(" · ")}</span>` : ""}
    ${stTag}
    ${pauseBtn}
  </div>`;
}
function viewBuild() {
  const coeff = constructCoeff();
  const bWorkers = workersOf("builder");
  const speed = S.trend.buildSpeed || 0;
  const builderOpen =
    typeof isJobUnlockedForSettlement === "function"
      ? isJobUnlockedForSettlement("builder")
      : has("construction");
  const isSlowNoBuilder = S.queue.length > 0 && bWorkers.count === 0;

  let html = `<div class="sect" style="margin-top:0"><span>🏗️ Строительство</span> <button class="wiki-q" data-wl="buildings:hut" title="О постройках и зодчестве">?</button></div>
  <p class="hint">Скорость работ: <b>${speed.toFixed(2)} сез./сез.</b> · Множитель зодчества: <b>×${coeff.toFixed(2)}</b> (мастерство строителей + технологии) · Строителей: <b>${bWorkers.count}</b> чел.</p>`;

  if (isSlowNoBuilder) {
    const msg = builderOpen
      ? "Строители не назначены — община строит вполсилы (база 0.35). Назначьте строителя, чтобы ускорить работы."
      : `Община строит базовыми силами (0.35). Профессия строителя откроется позже: ${typeof jobUnlockHint === "function" ? jobUnlockHint("builder") : ""}`;
    html += `<div class="card" style="margin:10px 0;border-color:var(--warn);display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px">
      <span class="hint">🏗️ <b>Строительство идёт неспешно:</b> ${msg}</span>
      <button class="btn btn-s ${builderOpen ? "btn-p" : ""}" data-a="tab" data-id="people">👥 Перейти в «Народ»</button>
    </div>`;
  }

  const qMax = typeof buildQueueMax === "function" ? buildQueueMax() : 3;
  html += `<div class="sect">📋 Очередь строительства (${S.queue.length}/${qMax})</div>`;
  if (S.queue.length) {
    html += S.queue
      .map((q, i) => {
        const b = BUILDINGS[q.id];
        const pct = clamp((1 - q.left / b.time) * 100, 0, 100);
        const stalled = speed <= 0;
        const fullRef = q.left >= b.time;
        const eta = speed > 0.05 ? Math.ceil(q.left / speed) : null;
        const gCost = 12 + S.stage * 6;
        const guildBtn =
          i === 0 && has("coin")
            ? `<button class="btn btn-s" data-a="hireGuild" ${stock("coins") + 1e-6 < gCost ? "disabled" : ""} data-tip="Нанять строительную артель за ${gCost} 🪙 (−2.5 сез. труда)">🪙 Артель (−${gCost})</button>`
            : "";
        return `<div class="queue-item"><span class="tq-num">${i + 1}</span>${b.i} <b>${b.n}</b><span class="meter"><i style="width:${pct}%"></i></span><span class="mono hint">${stalled ? '<span class="warn">⏸ нужен строитель</span>' : `${Math.max(0, q.left).toFixed(1)} сез.${eta ? ` (≈${eta} сез.)` : ""}`}</span>${guildBtn}<span class="tq-btns"><button class="tq-btn" data-a="moveBuild" data-i="${i}" data-dir="-1" ${i > 0 ? "" : "disabled"} title="Выше в очереди">▲</button><button class="tq-btn" data-a="moveBuild" data-i="${i}" data-dir="1" ${i < S.queue.length - 1 ? "" : "disabled"} title="Ниже в очереди">▼</button><button class="tq-btn" data-a="cancelBuild" data-i="${i}" title="${fullRef ? "Убрать из очереди (возврат 100%)" : "Отменить стройку (возврат 50%)"}">✕</button></span></div>`;
      })
      .join("");
  } else {
    html += `<p class="hint" style="margin-bottom:12px">Сейчас ничего не строится. Выберите здание ниже, чтобы заложить строительство (до ${qMax} объектов в очереди).</p>`;
  }

  const hasDamaged = Object.keys(BUILDINGS).some(
    (id) => bcount(id) > 0 && !isBldPaused(id) && bldCond(id) < 100,
  );
  html += `<div class="sect">🏛️ Здания и сооружения <span class="hint">(цена ≈ 16 сез. труда)</span>${hasDamaged ? `<button class="btn btn-s btn-p" data-a="repairAllBld" style="margin-left:auto">🔧 Починить все</button>` : ""}</div><div class="grid-cards">`;
  for (const id in BUILDINGS) {
    const b = BUILDINGS[id],
      techOk = !b.t || has(b.t),
      stageOk = !b.stage || S.stage >= b.stage,
      un = techOk && stageOk;
    if (!techOk && TECHS.find((t) => t[0] === b.t)[2] > S.era + 1) continue;
    if (!stageOk && S.stage + 1 < b.stage) continue;
    const lockReasons = [];
    if (!techOk) lockReasons.push(TECHS.find((t) => t[0] === b.t)[1]);
    if (!stageOk) {
      const stName =
        (STAGES[Math.min(b.stage, STAGES.length - 1)] || [])[0] || "Предел";
      lockReasons.push(`Строй: ${stName}`);
    }
    const cnt = bcount(id),
      queued = S.queue.filter((q) => q.id === id).length,
      maxed = cnt + queued >= b.max,
      afford = canPay(b.cost);
    const craftPlan =
      un && !afford && !maxed && typeof planCostCraft === "function"
        ? planCostCraft(b.cost)
        : null;
    let demHtml = "";
    if (cnt > 0 && id !== "hearth") {
      const seats = b.seats || 0;
      const freeSeats = Math.max(0, housingCap() - popTotal());
      const demChk =
        typeof canDemolishBuilding === "function"
          ? canDemolishBuilding(id, 1)
          : { ok: true, why: "" };
      const ref1 =
        typeof demolishRefund === "function" ? demolishRefund(id, 1) : {};
      const refStr = Object.entries(ref1)
        .map(([k, v]) => `${v} ${RES[k][1]}`)
        .join(", ");
      const demTip = demChk.ok
        ? `${seats > 0 ? "Расселить и разобрать" : "Разобрать"} 1 шт.${refStr ? ` (возврат 35% с учётом прочности: ${refStr})` : ""}`
        : demChk.why;
      demHtml += `<button class="btn btn-s btn-d" data-a="demolish" data-id="${id}" data-n="1" ${demChk.ok ? "" : "disabled"} data-tip="${esc(demTip)}">🧹 Разобрать</button>`;
      if (
        seats > 0 &&
        freeSeats >= 8 &&
        typeof maxDemolishCount === "function"
      ) {
        const maxDem = maxDemolishCount(id);
        if (maxDem >= 2) {
          const refAll = demolishRefund(id, maxDem);
          const refAllStr = Object.entries(refAll)
            .map(([k, v]) => `${v} ${RES[k][1]}`)
            .join(", ");
          demHtml += `<button class="btn btn-s btn-d" data-a="demolish" data-id="${id}" data-n="${maxDem}" data-tip="${esc(`Расселить и разобрать лишние (${maxDem} шт., возврат: ${refAllStr || "нет"})`)}">🧹 Все лишние (${maxDem})</button>`;
        }
      }
    }
    const pausedBld = cnt > 0 && isBldPaused(id);
    html += `<div class="bld-card ${un ? "" : "locked"}" style="${pausedBld ? "opacity:.68;border-style:dashed" : ""}" data-tip="<b>${b.n}</b><br>${b.d}" data-wiki="buildings:${id}"><div class="rec-head"><span class="ri">${b.i}</span>${b.n} ${cnt ? `<span class="tag">×${cnt}</span>` : ""}</div><div class="hint" style="margin-bottom:7px">${b.d} · ${b.time} сез. работы</div> ${bldUpkeepLine(id, b, cnt)}
  ${un ? `<div class="chain">${resChips(b.cost)}</div><div class="rec-actions"><button class="btn btn-s ${afford && !maxed && S.queue.length < qMax ? "btn-p" : ""}" data-a="build" data-id="${id}" ${!afford || maxed || S.queue.length >= qMax ? "disabled" : ""}>${maxed ? (cnt >= b.max ? "Предел" : "В очереди") : S.queue.length >= qMax ? "Очередь полна" : "Построить"}</button>${craftPlan ? `<button class="btn btn-s btn-g" data-a="quickCraftCost" data-kind="bld" data-id="${id}" data-tip="Создать недостающие детали из запасов: ${esc(craftSpendStr(craftPlan.netSpent))}">⚒️ Докрафтить</button>` : ""}${demHtml}</div>` : `<div class="lockline">🔒 ${lockReasons.join(" · ")}</div>`}</div>`;
  }
  html += `</div>`;
  return html;
}

let lastWarBannerHtml = "";
function renderWarBanner() {
  let el = $("warBanner");
  if (!el) {
    const center = $("center"),
      panel = $("panel");
    if (!center || !panel) return;
    el = document.createElement("div");
    el.id = "warBanner";
    center.insertBefore(el, $("advisor") || panel);
  }
  const html = warBannerHtml();
  if (html !== lastWarBannerHtml) {
    el.innerHTML = html;
    lastWarBannerHtml = html;
  }
}

function warBannerHtml() {
  if (!S || !S.world || !Array.isArray(S.world.ents)) return "";
  const wars = S.world.ents.filter((e) => e.status === "war");
  if (!wars.length) {
    if (S.ui) S.ui.warOpen = undefined;
    return "";
  }
  const multi = wars.length > 1;
  const warOpen = S.ui ? S.ui.warOpen : undefined;
  const isOpen = multi ? warOpen === true : warOpen !== false;
  const our = militaryPower();
  const wc = workersOf("warrior").count;
  const r = ruler(),
    reg =
      S.flags && S.flags.regent && S.regentId != null ? byId(S.regentId) : null;
  const ldr = S.flags && S.flags.regent ? reg : r;
  const braveB =
    ldr && ldr.alive && ldr.traits && ldr.traits.includes("brave") ? 1.5 : 0;

  if (!isOpen) {
    return `<div class="card" style="padding:9px 12px;border-color:var(--bad);background:linear-gradient(135deg,rgba(255,92,92,.12),var(--bg1))">
      <div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap">
        <span>⚔️</span>
        <b>${multi ? `Войны (${wars.length})` : `Война: ${esc(wars[0].name)}`}</b>
        ${wars
          .map((e) => {
            const sc = (S.warScore && S.warScore[e.id]) || 0;
            return `<button class="chip" style="cursor:pointer;border-color:var(--bad)" data-a="openEntDip" data-id="${e.id}" title="Открыть в дипломатии">${multi ? `${esc(e.name)}: ` : ""}<b class="${sc >= 0 ? "ok" : "bad"}">${Math.round(sc)}/100</b></button>`;
          })
          .join("")}
        <span class="hint mono">⚔️ ${our.toFixed(1)}</span>
        <button class="btn btn-s" style="margin-left:auto" data-a="toggleWarBanner">▼ Развернуть</button>
      </div>
    </div>`;
  }

  const cards = wars
    .map((e, idx) => {
      const sc = (S.warScore && S.warScore[e.id]) || 0;
      const sh = typeof warFrontShare === "function" ? warFrontShare(e) : 1;
      const ourFront =
        typeof militaryPowerOnFront === "function"
          ? militaryPowerOnFront(e)
          : our;
      const frontW = Math.round(wc * sh);
      const their =
        typeof aiDefensePower === "function" ? aiDefensePower(e) : e.mil || 0;
      const avgD =
        ((ourFront - their) / (ourFront + their + 1)) * 10 +
        (e.leads ? 3 + braveB : 0);
      const canLead = r && r.alive && (age(r) >= 16 || (reg && reg.alive));
      const curPct = Math.round(sh * 100);
      return `<div class="card" style="${multi && idx < wars.length - 1 ? "margin-bottom:8px;" : ""}border-color:var(--bad);background:linear-gradient(135deg,rgba(255,92,92,.12),var(--bg1))">
        <div class="rec-head" style="margin-bottom:4px">
          <span class="ri">⚔️</span><b>Война: ${esc(e.name)}</b>${e.leads ? ` <span class="tag" style="color:var(--gold);border-color:var(--gold)">👑 Во главе</span>` : ""}
          <span class="tag ${sc >= 0 ? "ok" : "bad"}" style="margin-left:auto">счёт ${Math.round(sc)}/100</span>
          ${!multi ? `<button class="btn btn-s" data-a="toggleWarBanner" title="Свернуть карточку войны">▲</button>` : ""}
        </div>
        ${
          multi
            ? `<div style="display:flex;align-items:center;gap:8px;margin:4px 0 6px;flex-wrap:wrap">
                <span class="hint" style="min-width:110px">🎯 Доля армии:</span>
                <input type="range" class="war-alloc-slider" data-id="${e.id}" min="0" max="100" step="1" value="${curPct}" style="flex:1;min-width:120px;accent-color:var(--acc1)" title="Доля армии на этом фронте">
                <b class="mono alloc-val" data-id="${e.id}" style="font-size:12px;color:var(--acc1);min-width:85px;text-align:right">${curPct}% (${ourFront.toFixed(1)} ⚔️)</b>
              </div>`
            : ""
        }
        ${
          e.riverStandoff
            ? `<div class="hint warn" style="margin-bottom:6px">🌊 <b>Стояние на берегах:</b> без моста сухопутных боёв нет${e.bridgeProg > 0 ? ` · враг строит переправу (${Math.min(99, Math.round(e.bridgeProg))}%)` : ""}. Постройте мост на реке или заключите мир.</div>`
            : `<div class="hint war-subline" data-id="${e.id}" style="margin-bottom:6px">
          Ваша мощь: <b>${ourFront.toFixed(1)}</b> (воинов: ${frontW}${multi ? `, ${Math.round(sh * 100)}%` : ""}) vs Враг: <b>${their.toFixed(1)}</b> · прогноз: <b class="${avgD >= 0 ? "ok" : "bad"}">${fmt1(avgD)}/сез.</b> · автобой каждый сезон
        </div>`
        }
        <div class="meter ${sc >= 0 ? "m-ok" : "m-bad"}" style="margin-bottom:8px"><i style="width:${clamp(((sc + 100) / 200) * 100, 0, 100)}%"></i></div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <button class="btn btn-s" data-a="tab" data-id="people">👥 Нанять воинов</button>
          <button class="btn btn-s" data-a="tab" data-id="craft">⚒️ Скрафтить оружие</button>
          ${e.leads ? `<button class="btn btn-s" data-a="ent" data-id="${e.id}" data-do="unlead">🏕️ Вернуться</button>` : `<button class="btn btn-s btn-d" data-a="ent" data-id="${e.id}" data-do="lead" ${canLead ? "" : "disabled"}>👑 Возглавить (+3/сез.)</button>`}
          ${(() => {
            const pChk =
              typeof canAcceptPeace === "function"
                ? canAcceptPeace(e)
                : {
                    ok: sc >= 0,
                    why: sc < 0 ? "Враг побеждает (нужен счёт больше 0)" : "",
                  };
            return `<button class="btn btn-s" data-a="ent" data-id="${e.id}" data-do="peace" ${pChk.ok ? "" : "disabled"} data-tip="${pChk.ok ? "Белый мир и перемирие на 20 сезонов" : pChk.why}">🏳️ Мир</button>`;
          })()}
          <button class="btn btn-s btn-p" data-a="openEntDip" data-id="${e.id}">🕊️ Карточка</button>
        </div>
      </div>`;
    })
    .join("");

  if (multi) {
    return `<div class="card" style="padding:10px;border-color:var(--bad);background:rgba(255,92,92,.06)">
      <div style="display:flex;align-items:center;gap:8px;margin-bottom:8px;flex-wrap:wrap">
        <span>⚔️</span><b>Активные войны (${wars.length})</b>
        <span class="hint">Общая мощь: <b>${our.toFixed(1)}</b> (${wc} воинов)</span>
        <button class="btn btn-s" data-a="equalizeWarFronts" title="Распределить войска поровну">⚖️ Поровну</button>
        <button class="btn btn-s" style="margin-left:auto" data-a="toggleWarBanner">▲ Свернуть все</button>
      </div>
      ${cards}
    </div>`;
  }
  return cards;
}

function viewSettle() {
  const house = popTotal(),
    cap = housingCap();
  const overPen = overcrowdPenalty(house, cap);
  const houseNote =
    house > cap
      ? `<span class="bad">🏠 перенаселение: ${fmt(house)}/${fmt(cap)} (−${overPen} ⚖️)</span>`
      : `🏠 жильё: <b>${fmt(house)}/${fmt(cap)}</b>`;
  let html = `<div class="sect" style="margin-top:0">${STAGES[Math.min(S.stage, 10)][2]} ${esc(S.setName)} <button class="wiki-q" data-wl="stages:${Math.min(S.stage, STAGES.length - 1)}" title="О текущем строе">?</button></div>
 <p class="hint">${S.stage < STAGES.length ? STAGES[S.stage][0] : "Держава Предела"} · регион «${REGIONS[Math.min(S.world.region, REGIONS.length - 1)] || "Предел-" + S.world.region}» · ${houseNote} · держава: ${fmt(realmPop())} · престиж: ${Math.round(prestige())}</p>`;
  if (S.proclaimReady)
    html += `<div class="proclaim-banner"><button class="btn btn-p" data-a="proclaimOpen">👑 Провозгласить: ${nextStageName()}!</button></div>`;
  if (bcount("launchpad") > 0) {
    const note = S.launched
      ? "Ковчег у звёзд"
      : S.voyage > 0
        ? "В пути (" + S.voyage + " сез.)"
        : stock("ark") >= 1
          ? "Готов к старту"
          : "Нужен Ковчег";
    html += `<div class="card" style="margin:10px 0;border-color:var(--acc2)"><b>🌠 Космодром</b> <span class="hint">${note}</span> <button class="btn btn-p btn-s" data-a="launch" ${S.launched || S.voyage > 0 || stock("ark") < 1 ? "disabled" : ""}>🛸 Запустить</button></div>`;
  }
  html += territoryCard();
  html += `<div class="sect"><span>⚖️ Баланс сезона</span> <button class="btn btn-s" data-a="bonusesMenu" style="margin-left:auto">⚡ Все бонусы</button> <button class="wiki-q" data-wl="mechanics:food" title="О пище и балансе">?</button></div><table class="prod-table">
 <tr><td>🍖 Добыча пищи</td><td class="ok">+${(S.trend.foodIn || 0).toFixed(1)}</td></tr>
 <tr><td>🏹 в т. ч. охота (добыто: ${S.trend.killed || 0})</td><td>${(S.trend.huntMeat || 0).toFixed(1)}</td></tr>
 <tr><td>🎣 в т. ч. рыбалка (улов: ${S.trend.caught || 0})</td><td>${(S.trend.fishMeat || 0).toFixed(1)}</td></tr>
 <tr><td>🍽️ Потребление</td><td class="bad">−${(S.trend.need || 0).toFixed(1)}</td></tr>
 <tr><td>🦠 Порча припасов</td><td class="bad">−${(S.trend.spoil || 0).toFixed(1)}</td></tr>
 <tr><td><b>Итог по пище</b></td><td class="${(S.trend.food || 0) >= 0 ? "ok" : "bad"}"><b>${fmt1(S.trend.food || 0)}</b></td></tr>
 <tr><td>🪓 Срублено / 🌱 посажено</td><td>${(S.trend.felled || 0).toFixed(1)} / ${(S.trend.planted || 0).toFixed(1)}</td></tr>
 <tr><td>🏗️ Скорость стройки (мастерство камня ×${constructCoeff().toFixed(2)})</td><td>${(S.trend.buildSpeed || 0).toFixed(2)} сез./сез.</td></tr>
 <tr><td>📚 Знания (население ×${knMult().toFixed(2)})</td><td class="inf">+${(S.trend.kn || 0).toFixed(2)}</td></tr></table>
 ${(() => {
   const su = (S.trend && S.trend.upkeep) || {};
   const yu = (S.trend && S.trend.upkeepYear) || {};
   const sStr = Object.entries(su)
     .filter(([, v]) => v > 0.01)
     .map(([k, v]) => `${RES[k][1]} ${fmtUpkAmt(v)}`)
     .join(" ");
   const yStr = Object.entries(yu)
     .filter(([, v]) => v > 0.01)
     .map(([k, v]) => `${RES[k][1]} ${fmtUpkAmt(v)}`)
     .join(" ");
   if (!sStr && !yStr) return "";
   return `<div class="hint" style="margin:6px 0">🛠️ Содержание построек: ${sStr ? `<b>${sStr}</b>/сез.` : "нет сезонных трат"}${yStr ? ` · ремонт: <b>${yStr}</b>/год` : ""}</div>`;
 })()}
 <div class="sect"><span>📦 Запасы на складе</span> <span style="margin-left:auto;display:flex;gap:6px">${has("coin") ? `<button class="btn btn-s btn-p" data-a="openMarket">🪙 Рынок купцов</button>` : ""}<button class="btn btn-s" data-a="openWarehouse">📦 Открыть склад</button></span></div><div class="grid-res">`;
  Object.keys(S.seen)
    .filter((k) => RES[k])
    .sort(
      (a, b) =>
        (RES[a][2] === "food" ? 0 : 1) - (RES[b][2] === "food" ? 0 : 1) ||
        stock(b) - stock(a),
    )
    .forEach((k) => {
      html += `<div class="res-chip" data-tip="<b>${RES[k][0]}</b><br>${RES[k][5]}" data-wiki="resources:${k}"><span class="ri">${RES[k][1]}</span><span>${RES[k][0]}</span><b>${fmt(stock(k))}</b></div>`;
    });
  return html + `</div>`;
}

/* ---------- НАРОД ---------- */
function evoChip(p, sk) {
  const treeNode =
    p.job && typeof JOB_TREE !== "undefined" ? JOB_TREE[p.job] : null;
  const isJobPrimarySk = p.job && JOBS[p.job] && JOBS[p.job].sk === sk;

  // 1. Для текущей профессии приоритет у веток JOB_TREE
  if (treeNode && isJobPrimarySk) {
    const branches = (treeNode.evolvesTo || []).filter(
      (b) => typeof isJobObsolete !== "function" || !isJobObsolete(b.job),
    );
    if (branches.length) {
      const cur = lvl(p, sk);
      const reqLvl = Math.min(
        ...branches.map((b) => (b.reqLvl != null ? b.reqLvl : EVOLVE_LVL)),
      );
      const readyBranches = branches.filter(
        (b) => !b.reqTech || has(b.reqTech),
      );
      if (readyBranches.length) {
        if (cur >= reqLvl) {
          return `<span class="hint ok" data-tip="Готово к переходу в новую профессию">🧬 готово</span>`;
        }
        return `<span class="hint" data-tip="До эволюции профессии (${readyBranches.map((b) => JOBS[b.job].n).join(" / ")})">🧬 ${cur}/${reqLvl}</span>`;
      }
      const techNames = [
        ...new Set(
          branches
            .map((b) => {
              const t = b.reqTech && TECHS.find((x) => x[0] === b.reqTech);
              return t ? t[1] : b.reqTech;
            })
            .filter(Boolean),
        ),
      ].join(" / ");
      if (cur >= reqLvl) {
        return `<span class="hint warn" data-tip="Уровень достаточен (${cur}/${reqLvl}), откройте технологию: ${esc(techNames)}">🔒 ${esc(techNames)}</span>`;
      }
      return `<span class="hint" data-tip="Эволюция на ${reqLvl}-м ур. после изучения: ${esc(techNames)}">🧬 ${cur}/${reqLvl} 🔒</span>`;
    }
  }

  // 2. Профессионные навыки из JOB_TREE не показывают лишний счётчик (кроме строителя без навыка mason)
  const treeSkills = new Set([
    "gather",
    "hunt",
    "fish",
    "knap",
    "craft",
    "wood",
    "lore",
  ]);
  const builderNeedsMason =
    sk === "knap" && p.job === "builder" && p.sk.mason == null;
  if (treeSkills.has(sk) && !builderNeedsMason) return "";

  // 3. Вторичные навыки без смены профессии (rule→dip, heal→med, war→strat, smelt→chem, mason→arch)
  if (sk === "rule" && p.id !== S.rulerId) return "";
  if (sk !== "rule") {
    const activeSec =
      p.job &&
      JOBS[p.job] &&
      (JOBS[p.job].sk === sk || (sk === "mason" && p.job === "builder"));
    if (!activeSec) return "";
  }
  const ev = SKILLS[sk] && SKILLS[sk][2];
  if (!ev) return "";
  const et = SKILLS[sk][3];
  const cur = lvl(p, sk);
  const req =
    typeof secEvolveLvl === "function" ? secEvolveLvl(sk) : EVOLVE_LVL;
  if (p.sk[ev] != null) return "";
  if (et && !has(et)) {
    const t = TECHS.find((x) => x[0] === et);
    const tn = t ? t[1] : et;
    if (cur >= req) {
      return `<span class="hint warn" data-tip="Уровень достаточен (${cur}/${req}), откройте технологию: ${esc(tn)}">🔒 ${esc(tn)}</span>`;
    }
    return `<span class="hint" data-tip="Эволюция в «${SKILLS[ev][0]}» на ${req}-м ур. после изучения «${esc(tn)}»">🧬 ${cur}/${req} 🔒</span>`;
  }
  if (cur >= req) return "";
  return `<span class="hint" data-tip="До эволюции в «${SKILLS[ev][0]}»">🧬 ${cur}/${req}</span>`;
}
function jobEstimate(j, w) {
  const ready = jobReady(j);
  if (!ready.ok) return `<span class="bad">${ready.why}</span>`;
  const power = w.count * skillMult(w.avg) * toolMult(j),
    s = S.tick % 4;
  if (j === "hunt") {
    const est = estHuntYield(w, toolMult(j));
    return `≈${est.meat.toFixed(1)} 🍖 · попыток: ${est.att} · зверь: ${fmt(T.animalTotal)}`;
  }
  if (j === "fish") {
    const est = estFishYield(w.count, w.avg, toolMult(j));
    return `≈${est.meat.toFixed(1)} 🍖 · попыток: ${est.att} · рыба: ${fmt(T.fishTotal)}`;
  }
  if (j === "wood")
    return `≈${power.toFixed(1)} дер. → ${(power * 3).toFixed(1)} 🌲 + ${(power * 2).toFixed(1)} 🥢 · лес: ${fmt(T.trees)}`;
  if (j === "forester")
    return `+${(power * 3 * (1 + effBcount("nursery"))).toFixed(1)} 🌱 посажено`;
  if (j === "fishfarmer")
    return `+${(power * 4 * (1 + effBcount("fishpond"))).toFixed(1)} 🐠 зарыблено`;
  if (j === "knap" || j === "miner") {
    const y = j === "miner" ? minerYields() : JOBS[j].y(s);
    return (
      Object.keys(y)
        .map((k) => RES[k][1] + (y[k] * power).toFixed(1))
        .join(" ") + ` · стройка ×${constructCoeff().toFixed(2)}`
    );
  }
  if (j === "gather") {
    const y = JOBS[j].y(s);
    const availB = T.berry != null ? T.berry : T.berryCap;
    const availF = T.fiber != null ? T.fiber : T.fiberCap;
    const availH = T.herb != null ? T.herb : T.herbCap;
    return `≈${Math.min(y.berries * power, availB).toFixed(1)} 🍓 + ${Math.min(y.fiber * power, availF).toFixed(1)} 🍃 + ${Math.min(y.herbs * power, availH).toFixed(1)} 🌿 (запас: ${fmt(availB)}/${fmt(T.berryCap)})`;
  }
  const y = JOBS[j].y(s);
  let out = Object.keys(y)
    .map((k) => RES[k][1] + (y[k] * power).toFixed(1))
    .join(" ");
  if (JOBS[j].kn) out += " 📚" + (JOBS[j].kn * power).toFixed(1);
  if (j === "warrior")
    out =
      "⚔️ мощь " +
      militaryPower().toFixed(1) +
      (warHeat() > 1 ? " 🔥×2.5 опыта" : "");
  if (j === "builder")
    out = S.queue.length
      ? "🏗️ " +
        BUILDINGS[S.queue[0].id].n +
        ` · ×${constructCoeff().toFixed(2)}`
      : "ожидает строек";
  if (j === "baker") {
    const maxP = typeof jobCapPlaces === "function" ? jobCapPlaces("baker") : 1;
    const effCnt = Math.min(w.count, maxP);
    const effPow = effCnt * skillMult(w.avg) * toolMult("baker");
    const maxBread = effCnt > 0 ? Math.max(1, Math.round(effPow * 1.8)) * 3 : 0;
    const flourNow = stock("flour");
    const capWarn =
      w.count > maxP ? ` <span class="warn">(лимит ${maxP})</span>` : "";
    const flourNote =
      flourNow < 2
        ? `<span class="warn">нет 🥣 муки (${fmt(flourNow)})</span>`
        : `🥣 ${fmt(flourNow)}`;
    return `🥖 ${effCnt > 0 ? `до ${maxBread} 🍞/сез.` : "пекут хлеб"} · ${flourNote} · мест: ${w.count}/${maxP}${capWarn}`;
  }
  if (j === "healer") {
    const perPat = Math.min(8, (has("medicine") ? 4 : 2) * skillMult(w.avg));
    out =
      w.count > 0
        ? `🌿 до ${w.count * 2} ран. (+${perPat.toFixed(1)} ❤️, 0.5🌿)`
        : `🌿 +${perPat.toFixed(1)} ❤️/ран. (0.5🌿)`;
  }
  if (j === "herder") out += " · возврат зверя в угодья";
  if (j === "craft") {
    const cs =
      typeof craftSupportStats === "function" ? craftSupportStats() : null;
    if (!cs || cs.count === 0)
      return "Нет мастеров: автокрафт Мастерской стоит, орудия без ухода";
    const scTxt =
      has("sewing") && typeof leatherScraperChance === "function"
        ? ` · 🔪 ×2 кожи ${Math.round(leatherScraperChance() * 100)}%`
        : "";
    return `⚒️ автокрафт ${cs.ops}/сез. · 🔨 орудия +${Math.round((cs.toolBoost - 1) * 100)}% · 🛡️ износ −${Math.round(cs.wearSave * 100)}% · 🔧 ремонт${scTxt}`;
  }
  if (
    j === "farmer" &&
    has("farming") &&
    typeof farmerFertilizerShare === "function" &&
    stock("bonemeal") > 0
  ) {
    const fSh = farmerFertilizerShare();
    const fReq =
      typeof farmerFertilizerReq === "function"
        ? farmerFertilizerReq(w.count, s)
        : 0;
    if (fSh > 0)
      out += ` · 🪴 +${Math.round(25 * fSh)}% (−${fReq.toFixed(2)}/сез.)`;
  }
  return out || JOBS[j].note || "—";
}
function viewPeople() {
  const idle = assigned();
  const aliveList = alive();
  const pMap = new Map(S.people.map((p) => [p.id, p]));
  const dynMap = new Map(S.dyn.map((d) => [d.id, d]));
  const unlockedJobs = Object.keys(JOBS).filter(jobUnlocked);
  const jobReadyMap = new Map(unlockedJobs.map((j) => [j, jobReady(j)]));
  const step = Math.max(1, Number(S.ui.jobStep || 1));
  const assignedAb = Object.values(S.jobs).reduce((s, v) => s + v, 0);
  const unlockedAssignedAb = Object.keys(S.jobs).reduce((s, k) => {
    const lk = typeof jobLock === "function" ? jobLock(k) : 0;
    return s + Math.max(0, (S.jobs[k] || 0) - lk);
  }, 0);
  const idleSum = idle.abstractFree + idle.namedIdle;
  const house = popTotal(),
    cap = housingCap();
  const houseBadge =
    house > cap
      ? `<span class="tag bad" style="margin-left:auto;font-size:11.5px" data-tip="Людей больше, чем мест в хижинах. Это снижает согласие (−${overcrowdPenalty(house, cap)} ⚖️) и останавливает рождение детей!">⚠️ Жильё: <b>${fmt(house)}/${fmt(cap)}</b> (тесно!)</span>`
      : house === cap
        ? `<span class="tag warn" style="margin-left:auto;font-size:11.5px" data-tip="Все жилые места заняты. Чтобы рождались новые дети, постройте хижину.">🏠 Жильё: <b>${fmt(house)}/${fmt(cap)}</b> (заполнено)</span>`
        : `<span class="tag ok" style="margin-left:auto;font-size:11.5px" data-tip="Жилых мест достаточно для роста племени.">🏠 Жильё: <b>${fmt(house)}/${fmt(cap)}</b> (своб.: ${fmt(cap - house)})</span>`;
  const canBuildHut =
    BUILDINGS.hut &&
    canPay(BUILDINGS.hut.cost) &&
    S.queue.length <
      (typeof buildQueueMax === "function" ? buildQueueMax() : 3) &&
    bcount("hut") < BUILDINGS.hut.max;
  const quickHutBtn =
    house >= cap
      ? `<button class="btn btn-s ${canBuildHut ? "btn-p" : ""}" data-a="build" data-id="hut" ${!canBuildHut ? "disabled" : ""} data-tip="Заложить хижину (+4 жилых места)">🏠 +Хижина</button>`
      : "";
  let html = `<div class="sect" style="margin-top:0">👥 Народ — ${fmt(house)} душ ${houseBadge} <button class="wiki-q" data-wl="buildings:hut" title="О жилье и хижинах">?</button></div>
 <p class="hint">Добыча: база 100% и <b>+5% за уровень</b> навыка. Дети в 6–15 лет постепенно раскрывают 48–62%+ опыта родителей. Ребёнок-ученик получает 20–85% опыта учителя (от его уровня), а наставник старше 70 лет ежегодно передаёт опыт молодому коллеге. Эволюция профессии открывается по мере роста мастерства (ранние ремёсла — с 30–55 ур., земледелие и учёные — с 70–80 ур., вторичные навыки открываются автоматически при достижении порога).</p>
 <div class="ppl-bar">
  <button class="btn btn-s" data-a="distribute" data-tip="Сбросить и оптимально перераспределить всех свободных и безымянных работников">🧭 Распределить разумно</button>
  <button class="btn btn-s ${idleSum > 0 ? "btn-p" : ""}" data-a="assignIdle" ${idleSum === 0 ? "disabled" : ""} data-tip="Направить только свободных людей, не трогая текущие назначения">⚡ Занять свободных${idleSum > 0 ? " (" + fmt(idleSum) + ")" : ""}</button>
  <button class="btn btn-s" data-a="clearJobs" ${unlockedAssignedAb === 0 ? "disabled" : ""} data-tip="Освободить незакреплённых безымянных работников для ручной перестановки">↩️ Освободить</button>
  ${quickHutBtn}
  <span class="seg" title="Шаг кнопок − / + для профессий">${[1, 5, 10, 50].map((v) => `<button data-a="jobStep" data-id="${v}" class="${step === v ? "sel" : ""}">${v}×</button>`).join("")}</span>
  <span class="ppl-idle ${idleSum > 0 ? "warn" : "ok"}">${idleSum > 0 ? `💤 Свободно: <b>${fmt(idle.abstractFree)}</b> рук${idle.namedIdle ? ` + <b>${idle.namedIdle}</b> имен.` : ""}` : "✓ Все при деле"}</span>
 </div>`;
  for (const j of unlockedJobs) {
    const def = JOBS[j],
      w = workersOf(j),
      ready = jobReadyMap.get(j);
    const isObsolete = typeof isJobObsolete === "function" && isJobObsolete(j);
    const isUnlocked =
      typeof isJobUnlockedForSettlement === "function"
        ? isJobUnlockedForSettlement(j)
        : true;
    const mentors = aliveList.filter((p) => p.job === j && age(p) >= 70).length;

    let badge = "";
    if (isObsolete) {
      badge = `<span class="tag bad" style="margin-right:6px">🔒 Устарело</span>`;
    } else if (!isUnlocked) {
      badge = `<span class="tag warn" style="margin-right:6px">🔒 Не освоено</span>`;
    } else if (!STARTER_JOBS.has(j)) {
      badge = `<span class="tag ok" style="margin-right:6px">★ Открыто</span>`;
    }

    const unlockMsg =
      !isObsolete && !isUnlocked && typeof jobUnlockHint === "function"
        ? jobUnlockHint(j)
        : "Не открыто поселением";
    html += `<div class="job-row ${ready.ok && !isObsolete && isUnlocked ? "" : "blocked"} ${(S.jobs[j] || 0) > 0 ? "active" : ""}" style="${isObsolete ? "opacity:.45;order:99" : ""}" data-tip="<b>${def.n}</b><br>${def.note || ""}<br>Навык: ${SKILLS[def.sk][0]}${isObsolete ? "<br><span class='bad'>Профессия устарела в этой эпохе</span>" : !isUnlocked ? `<br><span class='warn'>${unlockMsg}</span>` : ""}" data-wiki="jobs:${j}">
      <span class="ji">${def.i}</span>
      <span class="job-name">${def.n}</span>
      ${badge}
      <span class="job-out">${isObsolete ? "<span class='bad'>Устарело в этой эпохе</span>" : !isUnlocked ? `<span class='warn'>${unlockMsg}</span>` : jobEstimate(j, w)}</span>
      ${w.named.length ? `<span class="hint" data-tip="${w.named.map((p) => esc(p.name) + " (ур. " + jlvl(p, j) + ")").join(", ")}">👤${w.named.length}</span>` : ""}
      ${w.foreignAb ? `<span class="hint" data-tip="Своя работа чужих родов (${w.foreignAb} чел.)">🏛️${w.foreignAb}</span>` : ""}
      ${(() => {
        if (!S.jobsBySource) return "";
        let bCnt = 0,
          bWarn = false;
        const bParts = [];
        for (const src in S.jobsBySource) {
          if (!src.startsWith("dyn_")) continue;
          const c = (S.jobsBySource[src] && S.jobsBySource[src][j]) || 0;
          if (c > 0) {
            bCnt += c;
            const sd =
              typeof dynById === "function" ? dynById(+src.slice(4)) : null;
            if (sd && sd.recallWarn) bWarn = true;
            bParts.push(
              `${sd ? esc(sd.name) : src}: ${c}${sd && sd.recallWarn ? " ⚠️" : ""}`,
            );
          }
        }
        return bCnt > 0
          ? `<span class="chip ${bWarn ? "warn" : "inf"}" style="padding:1px 7px;font-size:11px" data-tip="<b>Заёмные работники в этой профессии (${bCnt})</b><br>${bParts.join("<br>")}${bWarn ? "<br><span class='warn'>⚠️ Возможен отзыв через год!</span>" : ""}">🤝${bCnt}${bWarn ? "⚠" : ""}</span>`
          : "";
      })()}
      ${mentors ? `<span class="hint ok" data-tip="Наставники старше 70 лет отдают 50% опыта">🕯️${mentors}</span>` : ""}
      ${(() => {
        const cur = S.jobs[j] || 0;
        const lk = typeof jobLock === "function" ? jobLock(j) : 0;
        const isLocked = lk > 0;
        const blocked = !ready.ok || isObsolete || !isUnlocked;
        return `<span class="job-lock ${isLocked ? "on" : ""}" data-tip="${isLocked ? `<b>Минимум: ${lk} чел.</b><br>Перераспределение и автоматика не понизят ниже этого числа` : "Введите нужный минимум работников и нажмите 🔓, чтобы закрепить его от перераспределения"}">
          <input type="number" min="0" max="9999" class="lock-in" data-ch="jobLockVal" data-id="${j}" value="${isLocked ? lk : cur}" ${blocked && !isLocked ? "disabled" : ""} aria-label="Минимум для ${def.n}">
          <button class="lock-btn ${isLocked ? "on" : ""}" data-a="toggleJobLock" data-id="${j}" ${blocked && !isLocked ? "disabled" : ""} title="${isLocked ? "Снять замок" : "Закрепить минимум"}">${isLocked ? "🔒" : "🔓"}</button>
        </span>
        <span class="stepper">
          <button data-a="jobMinus" data-id="${j}" ${cur <= lk ? "disabled" : ""} title="${isLocked && cur <= lk ? `Закреплено замком (мин. ${lk})` : ""}">−</button>
          <b>${fmt(cur)}</b>
          <button data-a="jobPlus" data-id="${j}" ${idle.abstractFree <= 0 || blocked ? "disabled" : ""}>+</button>
        </span>`;
      })()}
    </div>`;
  }
  const ownDemoTot = S.demo.a + S.demo.c + S.demo.e;
  const lentIn = typeof totalLentAdults === "function" ? totalLentAdults() : 0;
  const allDemoTot =
    typeof totalDemo === "function"
      ? totalDemo()
      : { a: S.demo.a, c: S.demo.c, e: S.demo.e };
  const otherDemoTot = Math.max(
    0,
    allDemoTot.a + allDemoTot.c + allDemoTot.e - ownDemoTot,
  );
  if (ownDemoTot > 0 || otherDemoTot > 0 || lentIn > 0) {
    const activeJobs = Object.keys(S.jobs)
      .filter((j) => S.jobs[j] > 0 && JOBS[j])
      .sort((a, b) => S.jobs[b] - S.jobs[a]);
    const lockSum = S.jobLocks
      ? Object.values(S.jobLocks).reduce((s, v) => s + (Number(v) || 0), 0)
      : 0;
    const lentChips = (Array.isArray(S.dyn) ? S.dyn : [])
      .filter((d) => d && d.alive !== false && d.lent && d.lent.ruler > 0)
      .map(
        (d) =>
          `<button class="chip ${d.recallWarn ? "warn" : "inf"}" data-a="openBorrow" data-id="${d.id}" style="cursor:pointer" data-tip="Нажмите, чтобы договориться или вернуть работников">🤝 ${esc(d.name)}: ${d.lent.ruler}${d.recallWarn ? " ⚠️" : ""}</button>`,
      )
      .join("");
    html += `<div class="card demo-card">
      <div class="rec-head"><span class="ri">👥</span>Ваши безымянные · ${fmt(ownDemoTot)} душ${lentIn > 0 ? ` <span class="inf">(+ ${fmt(lentIn)} заёмных)</span>` : ""}${otherDemoTot > 0 ? ` <span class="hint">· ${fmt(otherDemoTot)} в чужих родах</span>` : ""} <span class="tag" style="margin-left:auto">навык эпохи: ур. ${eraAvg()} (+${eraAvg() * 5}%)</span></div>
      <div class="tile-grid" style="margin-top:6px">
        <div class="res-chip"><span class="ri">👷</span>Рабочий пул (своих+заёмн.)<b>${fmt(S.demo.a)}${lentIn > 0 ? `+${fmt(lentIn)}` : ""} (${fmt(assignedAb)}/${fmt(idle.abstractFree)})</b></div>
        <div class="res-chip"><span class="ri">👶</span>Дети<b>${fmt(S.demo.c)}</b></div>
        <div class="res-chip"><span class="ri">🕯️</span>Старейшины<b>${fmt(S.demo.e)}</b></div>
      </div>
      ${lentChips ? `<div class="chain" style="margin-top:8px;margin-bottom:0">${lentChips}</div>` : ""}
      ${lockSum > S.demo.a ? `<div class="hint warn" style="margin-top:6px">⚠️ Замки (🔒 ${lockSum}) превышают число ваших собственных взрослых (${S.demo.a}) и опираются на заёмных!</div>` : ""}
      ${
        activeJobs.length
          ? `<div class="chain" style="margin-top:9px;margin-bottom:0">${activeJobs
              .map(
                (j) =>
                  `<span class="chip">${JOBS[j].i} ${JOBS[j].n} <b>×${fmt(S.jobs[j])}</b> <button class="chip-x" data-a="jobMinus" data-id="${j}" data-step="${step}" title="Снять ${step}">−</button></span>`,
              )
              .join("")}</div>`
          : `<div class="hint" style="margin-top:7px">${S.demo.a > 0 ? "Ни один безымянный рабочий ещё не назначен на дело." : "Свободных взрослых пока нет."}</div>`
      }
    </div>`;
  }
  const renderPersonCard = (p, controlled) => {
    const a = age(p),
      isR = p.id === S.rulerId;
    const top = Object.keys(p.sk)
      .filter((k) => p.sk[k] >= 12)
      .sort((x, y) => p.sk[y] - p.sk[x])
      .slice(0, 3);
    let activeSk = p.job && JOBS[p.job] ? JOBS[p.job].sk : null;
    while (
      activeSk &&
      SKILLS[activeSk] &&
      SKILLS[activeSk][2] &&
      p.sk[SKILLS[activeSk][2]] != null
    )
      activeSk = SKILLS[activeSk][2];
    if (activeSk && p.sk[activeSk] != null && !top.includes(activeSk))
      top.push(activeSk);
    for (const sk in SKILLS) {
      const ev = SKILLS[sk][2];
      if (ev && p.sk[ev] != null && !top.includes(ev)) top.push(ev);
    }
    const dyn = p.dyn != null ? dynMap.get(p.dyn) : null;
    let jobCtrlHtml = "";
    let evo = "";
    if (isR) {
      jobCtrlHtml = `<div class="hint gold" style="margin-top:7px">Правит родом</div>`;
    } else if (controlled && a >= 12 && a < 70) {
      const jobOpts = unlockedJobs
        .map((j) => {
          const r = jobReadyMap.get(j);
          const canTake =
            typeof canPersonTakeJob === "function"
              ? canPersonTakeJob(p, j)
              : r.ok;
          let disReason = "";
          if (!r.ok) {
            disReason = r.why.replace(/^[^ ]+ /, "");
          } else if (
            !canTake &&
            typeof isEvolvedSkill === "function" &&
            isEvolvedSkill(JOBS[j].sk)
          ) {
            const baseSk =
              typeof baseSkillFor === "function"
                ? baseSkillFor(JOBS[j].sk)
                : JOBS[j].sk;
            disReason = `нужна эволюция «${SKILLS[baseSk] ? SKILLS[baseSk][0] : baseSk}»`;
          }
          return `<option value="${j}" ${p.job === j ? "selected" : ""} ${canTake || p.job === j ? "" : "disabled"}>${JOBS[j].n}${disReason ? " (" + disReason + ")" : ""}</option>`;
        })
        .join("");
      jobCtrlHtml = `<select data-ch="job" data-id="${p.id}" style="margin-top:7px"><option value="">— без дела —</option>${jobOpts}</select>`;
      if (typeof getAvailableEvolutions === "function") {
        const avBranches = getAvailableEvolutions(p);
        if (avBranches.length === 1) {
          const b = avBranches[0];
          evo = `<button class="btn btn-g btn-s" data-a="evolve" data-id="${p.id}" style="margin-top:7px">🧬 Эволюция: ${JOBS[b.job].n}</button>`;
        } else if (avBranches.length > 1) {
          evo = `<button class="btn btn-g btn-s" data-a="evolve" data-id="${p.id}" style="margin-top:7px">🧬 Выбрать стезю (${avBranches.length})</button>`;
        }
      }
    } else if (!controlled && a >= 12 && a < 70) {
      jobCtrlHtml = `<div class="hint" style="margin-top:7px">${p.job && JOBS[p.job] ? `${JOBS[p.job].i} ${JOBS[p.job].n}` : "💤 без дела"} · <span class="dim">только наблюдение</span></div>`;
    }
    const sp = p.spouse != null ? pMap.get(p.spouse) : null;
    const pars = (p.parents || []).map((id) => pMap.get(id)).filter(Boolean);
    const pKids = aliveList.filter(
      (q) => q.parents && q.parents.includes(p.id),
    );
    return `<div class="person-card"><div class="p-head"><div class="p-ava">${esc(p.name[0])}</div><div><b>${isR ? "👑 " : p.sex === "m" ? "♂ " : "♀ "}${esc(p.name)}</b><div class="hint">${a} лет ${a >= 70 ? "· наставник" : a < 12 ? "· ребёнок" : ""} ${dyn ? `· <span style="color:${dyn.color}">${esc(dyn.name)}</span>` : ""}</div></div></div>
  ${p.inheritShare != null && a < 16 ? `<div class="hint">🧬 задаток ${Math.round(p.inheritShare * 100)}% ${a < 6 ? "(с 6 лет)" : "(раскрывается до 16)"}</div>` : ""}
  ${pars.length ? `<div class="hint">👪 от ${pars.map((x) => esc(x.name) + (x.alive ? "" : " †")).join(" и ")}</div>` : ""}
  ${sp && sp.alive ? `<div class="hint">💞 ${esc(sp.name)}</div>` : controlled && a >= 16 ? `<div class="hint" style="margin-top:4px"><button class="btn btn-s" data-a="openMarry" data-id="${p.id}" style="padding:2px 8px;font-size:11px">💞 Найти пару</button></div>` : ""}
  ${pKids.length ? `<div class="hint">👶 ${pKids.map((k) => `${esc(k.name)} (${age(k)})`).join(", ")}</div>` : ""}
  ${
    top
      .map((sk) => {
        const reqBar =
          typeof secEvolveLvl === "function" ? secEvolveLvl(sk) : EVOLVE_LVL;
        return `<div class="skillbar"><span data-tip="Опыт ${Math.round(p.sk[sk])} · +${lvl(p, sk) * 5}% к добыче" data-wiki="skills:${sk}">${SKILLS[sk][1]} ${SKILLS[sk][0]}</span><span class="meter"><i style="width:${clamp((lvl(p, sk) / reqBar) * 100, 0, 100)}%"></i></span><b>${lvl(p, sk)}</b>${evoChip(p, sk)}</div>`;
      })
      .join("") || `<div class="hint">Навыки ещё спят</div>`
  }
  <div class="traits">${p.traits.map((t) => `<span class="chip" data-tip="${TRAITS[t][1]}" data-wiki="traits:${t}">${TRAITS[t][0]}</span>`).join("")}
  ${p.apprenticeOf != null ? `<span class="chip inf" data-tip="Получает 20–85% опыта от работы наставника (зависит от его уровня)">🎓 ${esc(p.mentorName || "")}</span>` : ""}
  ${p.childApprentice != null ? `<span class="chip warn" data-tip="Учитель копит опыт на 25% медленнее, обучая ученика">🧒 ученик</span>` : ""}
  ${a >= 70 && p.job ? `<span class="chip ok" data-tip="Ежегодно передаёт до 15% своего навыка молодому работнику той же профессии">🕯️ наставник</span>` : ""}
  ${p.leftRod ? `<span class="chip">🌿 свой род</span>` : ""}</div>
  ${jobCtrlHtml}${evo}${p.health < 50 ? `<div class="hint bad" style="margin-top:5px">❤️ ${Math.round(p.health)} — ${p.sex === "f" ? "слаба" : "слаб"}</div>` : ""}</div>`;
  };
  const ownNamed = aliveList
    .filter(
      (p) => typeof isPlayerControlled !== "function" || isPlayerControlled(p),
    )
    .sort(
      (a, b) => (b.id === S.rulerId ? 1 : 0) - (a.id === S.rulerId ? 1 : 0),
    );
  const foreignNamed = aliveList.filter(
    (p) => typeof isPlayerControlled === "function" && !isPlayerControlled(p),
  );
  html += `<div class="sect">👑 Именные вашего рода (${ownNamed.length})</div><div class="grid-cards">`;
  ownNamed.forEach((p) => {
    html += renderPersonCard(p, true);
  });
  html += `</div>`;
  if (foreignNamed.length) {
    html += `<div class="sect">🏛️ Именные других родов (${foreignNamed.length}) <span class="hint">(только наблюдение)</span></div>`;
    if (foreignNamed.length > 24) {
      html += `<p class="hint" style="margin-bottom:8px">Показаны первые 24 из ${foreignNamed.length}. Полный состав по каждому роду — во вкладке <button class="btn btn-s" data-a="tab" data-id="rod">🏛️ Род</button>.</p>`;
    }
    html += `<div class="grid-cards">`;
    foreignNamed.slice(0, 24).forEach((p) => {
      html += renderPersonCard(p, false);
    });
    html += `</div>`;
  }
  return html;
}
function viewCraft() {
  const cats = [
    "Инструменты",
    "Материалы",
    "Пища",
    "Оружие",
    "Машины",
    "Космос",
  ];
  let html = `<div class="sect" style="margin-top:0">⚒️ Мастерская <button class="wiki-q" data-wl="resources:cat_tool" title="Об инструментах и ремёслах">?</button>${has("coin") ? `<button class="btn btn-s btn-p" data-a="openMarket" style="margin-left:auto">🪙 Рынок купцов</button>` : ""}</div><p class="hint">Каждый предмет собирается из отдельных компонентов. Автоматическое производство работает при наличии нужной постройки.</p>`;
  cats.forEach((cat) => {
    const hideManualFlour =
      cat === "Пища" &&
      effBcount("mill") > 0 &&
      RECIPES.some((x) => x.id === "flour_mill" && recUnlocked(x));
    const rs = RECIPES.filter((r) => {
      if (r.cat !== cat) return false;
      if (hideManualFlour && r.o === "flour" && !r.id) return false;
      if (recUnlocked(r) || !r.t) return true;
      const t = TECHS.find((x) => x[0] === r.t);
      return t && t[2] <= S.era + 1;
    });
    if (!rs.length) return;
    html += `<div class="sect">${cat}</div><div class="grid-cards">`;
    rs.forEach((r) => {
      const un = recUnlocked(r),
        afford = canPay(r.in),
        out = RES[r.o],
        recKey = typeof recId === "function" ? recId(r) : r.id || r.o,
        autoOk = r.auto && effBcount(r.auto) > 0,
        autoPaused = r.auto && bcount(r.auto) > 0 && isBldPaused(r.auto),
        t = r.t ? TECHS.find((x) => x[0] === r.t) : null,
        cap = typeof ITEM_CAPS !== "undefined" ? ITEM_CAPS[r.o] : null,
        cur = stock(r.o),
        isMaxed = cap != null && cur >= cap;
      const dem = typeof toolDemand === "function" ? toolDemand(r.o) : cap || 0;
      let stockBadge = "";
      if (dem > 0) {
        if (cur >= dem) {
          stockBadge = `<span class="tag ok" style="margin-left:auto" title="Запас покрывает текущую потребность работников (${cur}/${dem} шт.)">✓ ${fmt(cur)}/${dem}</span>`;
        } else {
          stockBadge = `<span class="tag warn" style="margin-left:auto" title="Не хватает для полного оснащения: есть ${cur}, нужно ${dem} шт.">⚠️ ${fmt(cur)}/${dem} нужно</span>`;
        }
      } else if (cap != null) {
        stockBadge = isMaxed
          ? `<span class="tag ok" style="margin-left:auto" title="Достигнут предел (${cap} шт.)">Предел (${fmt(cur)}/${cap})</span>`
          : `<span class="hint mono" style="margin-left:auto">${fmt(cur)}/${cap}</span>`;
      } else if (cur >= 1) {
        stockBadge = `<span class="hint mono" style="margin-left:auto">есть ${fmt(cur)}</span>`;
      }
      const capTip =
        cap != null
          ? `<br><span class='dim'>Максимальный полезный запас: ${cap} шт.</span>`
          : "";
      html += `<div class="rec-card ${un ? "" : "locked"}" data-tip="<b>${out[0]}</b>${r.label ? ` (${r.label})` : ""}<br>${r.d}<br><i>${out[5]}</i>${capTip}" data-wiki="resources:${r.o}"><div class="rec-head"><span class="ri">${out[1]}</span>${out[0]}${r.label ? ` <span class="hint">(${r.label})</span>` : ""}${r.q > 1 ? ` <span class="tag">×${r.q}</span>` : ""}${stockBadge}</div>
   <div class="chain">${resChips(r.in)}<span class="arr">→</span><span class="chip">${out[1]} ${r.q}</span>${
     r.o === "leather" && un && typeof leatherScraperChance === "function"
       ? (() => {
           const scP = Math.round(leatherScraperChance() * 100);
           return `<span class="chip ${scP > 0 ? "" : "dim"}" style="${scP > 0 ? "border-color:rgba(111,214,111,.45);color:var(--ok)" : ""}" data-tip="Скребки (до 1 на ремесленника) дают шанс удвоить выход кожи">🔪 ${scP > 0 ? `+${scP}% ×2` : "нет 🔪"}</span>`;
         })()
       : ""
   }</div>
   ${(() => {
     if (!un)
       return `<div class="lockline">🔒 ${t ? t[1] : ""}${r.need && !bcount(r.need) ? " · " + BUILDINGS[r.need].n : ""}</div>`;
     if (isMaxed)
       return `<div class="rec-actions"><button class="btn btn-s" disabled data-tip="Достигнут максимальный полезный запас (${cap} шт.) — дальнейший крафт не даёт эффекта">Предел (${cap}/${cap})</button></div>`;
     const craftPlan =
       !afford && typeof planCostCraft === "function"
         ? planCostCraft(r.in)
         : null;
     const remain = cap != null ? cap - cur : Infinity;
     const directMax = afford
       ? Math.min(
           Math.ceil(remain / r.q),
           ...Object.keys(r.in).map((k) => Math.floor(stock(k) / r.in[k])),
         )
       : 0;
     const maxRes =
       (afford || craftPlan) && typeof planMaxCraft === "function"
         ? planMaxCraft(recKey)
         : null;
     const maxPlan5 =
       maxRes &&
       maxRes.batches >= 5 &&
       directMax < 5 &&
       typeof planMaxCraft === "function"
         ? planMaxCraft(recKey, 5)
         : null;
     const n5 = Math.min(5, Math.ceil(remain / r.q));
     const n5Label = n5 < 5 ? `+${n5} (макс)` : "×5";
     const showMaxBtn =
       maxRes &&
       (maxRes.batches > 1 || (!afford && maxRes.batches === 1)) &&
       !(afford && maxRes.batches <= 5 && directMax === maxRes.batches);
     let salvCraftHtml = "";
     if (
       !r.id &&
       typeof SALVAGE !== "undefined" &&
       SALVAGE[r.o] &&
       typeof salvageExcessCount === "function"
     ) {
       const ex = salvageExcessCount(r.o);
       if (ex >= 1) {
         const sp = SALVAGE[r.o];
         const sChk = canSalvageItem(r.o, ex);
         const outEx = Object.entries(sp.out)
           .map(([ok, ov]) => `${ov * ex} ${RES[ok][1]}`)
           .join(", ");
         const sIcon = sp.forge ? "🔥" : "♻️";
         const sVerb = sp.forge ? "Переплавить" : "Разобрать";
         salvCraftHtml = `<button class="btn btn-s btn-d" data-a="salvage" data-id="${r.o}" data-n="${ex}" ${sChk.ok ? "" : "disabled"} data-tip="${esc(sChk.ok ? `${sVerb} лишнее (${ex} шт.) → ${outEx}` : sChk.why)}">${sIcon} Лишнее (${ex})</button>`;
       }
     }
     const recAutoChecked =
       r.auto &&
       (typeof isRecAutoOn === "function" ? isRecAutoOn(r) : !!S.auto[recKey]);
     return `<div class="rec-actions"><button class="btn btn-s ${afford ? "btn-p" : ""}" data-a="craft" data-id="${recKey}" data-n="1" ${afford ? "" : "disabled"}>Создать</button>${n5 > 1 ? `<button class="btn btn-s" data-a="craft" data-id="${recKey}" data-n="${n5}" ${afford ? "" : "disabled"}>${n5Label}</button>` : ""}${craftPlan ? `<button class="btn btn-s btn-g" data-a="quickCraftCost" data-kind="rec" data-id="${recKey}" data-tip="Создать недостающие детали из запасов: ${esc(craftSpendStr(craftPlan.netSpent))}">⚒️ Докрафтить</button>` : ""}${maxPlan5 ? `<button class="btn btn-s btn-g" data-a="quickCraftMax" data-id="${recKey}" data-n="5" data-tip="Скрафтить +${maxPlan5.out} шт. с докрафтом деталей из: ${esc(craftSpendStr(maxPlan5.plan.netSpent))}">⚒️ ×5</button>` : ""}${showMaxBtn ? `<button class="btn btn-s btn-g" data-a="quickCraftMax" data-id="${recKey}" data-tip="Скрафтить максимум (+${maxRes.out} шт.) с докрафтом деталей из: ${esc(craftSpendStr(maxRes.plan.netSpent))}">⚒️ Макс (+${maxRes.out})</button>` : ""}${salvCraftHtml}
   ${r.auto ? `<label class="auto-t"><input type="checkbox" data-ch="auto" data-id="${recKey}" ${recAutoChecked ? "checked" : ""} ${autoOk ? "" : "disabled"}> авто${autoPaused ? " (пауза)" : typeof isAutoOn === "function" && isAutoOn("craftLimits") ? ` (до ${getAutoLimit(r.o)})` : ""}</label>` : ""}</div>`;
   })()}</div>`;
    });
    html += `</div>`;
  });
  return html;
}
function viewTech() {
  const q = Array.isArray(S.resQueue) ? S.resQueue : [];
  const inChain = (id) => S.research === id || q.includes(id);
  let html = `<div class="sect" style="margin-top:0">📚 Знания <button class="wiki-q" data-wl="mechanics:knowledge" title="О науке и знаниях">?</button></div><p class="hint">Население даёт множитель ×${knMult().toFixed(2)} к науке. Лес, зверь и рыба исчерпаемы — возобновить их помогут лесопосадки, одомашнивание и разведение рыбы.</p>`;
  if (S.research) {
    const t = TECHS.find((x) => x[0] === S.research),
      prog = S.resProg[S.research] || 0,
      pct = clamp((prog / t[3]) * 100, 0, 100),
      dMult = typeof dynTechBonus === "function" ? dynTechBonus(S.research) : 1,
      rate = Math.max(0.1, (S.trend.kn || 0.1) * dMult),
      left = Math.max(0, (t[3] - prog) / rate);
    let totalNeed = Math.max(0, t[3] - prog);
    q.forEach((qid) => {
      const qt = TECHS.find((x) => x[0] === qid);
      if (qt) totalNeed += Math.max(0, qt[3] - (S.resProg[qid] || 0));
    });
    html += `<div class="card" style="border-color:var(--acc1);margin-top:10px">
   <div style="display:flex;align-items:center;gap:8px"><b>${t[1]}</b> <span class="hint">${t[5]}</span><button class="btn btn-s" style="margin-left:auto" data-a="unqueueTech" data-id="${t[0]}" title="Отменить исследование">✕</button></div>
   <div class="meter" style="margin:8px 0"><i style="width:${pct}%"></i></div>
   <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">
    <span class="mono hint">${fmt(Math.round(prog))}/${fmt(t[3])} · ≈${Math.ceil(left)} сез.${dMult > 1 ? ` <span class="ok">(🏛️ роды +${Math.round((dMult - 1) * 100)}%)</span>` : ""}${q.length ? ` (цепочка ≈${Math.ceil(totalNeed / rate)} сез.)` : ""}</span>
    <button class="btn btn-s" data-a="pour" ${S.knowledge < 1 ? "disabled" : ""}>⚡ Ускорить (${fmt(S.knowledge)} 📚)</button>
   </div>`;
    if (q.length) {
      html += `<div class="tech-queue"><div class="tq-head"><span class="hint">🔗 Очередь исследований (${q.length}):</span>${q.length > 1 ? `<button class="tq-clear" data-a="clearTechQueue">Очистить</button>` : ""}</div>`;
      q.forEach((qid, idx) => {
        const qt = TECHS.find((x) => x[0] === qid);
        if (!qt) return;
        const prevPlanned = new Set();
        if (idx === 0) {
          if (S.research && techGateStatus(qid).ok) {
            const pT = TECHS.find((x) => x[0] === S.research);
            if (pT && pT[4] !== qid) prevPlanned.add(qid);
          }
        }
        const canUp =
          idx === 0
            ? (!qt[4] || has(qt[4])) &&
              techGateStatus(qid).ok &&
              (!S.research || techGateStatus(S.research, prevPlanned).ok)
            : (() => {
                const sw = q.slice();
                sw[idx] = sw[idx - 1];
                sw[idx - 1] = qid;
                return typeof techSeqValid === "function"
                  ? techSeqValid(S.research, sw)
                  : qt[4] !== q[idx - 1];
              })();
        const canDown =
          idx < q.length - 1 &&
          (() => {
            const sw = q.slice();
            sw[idx] = sw[idx + 1];
            sw[idx + 1] = qid;
            return typeof techSeqValid === "function"
              ? techSeqValid(S.research, sw)
              : true;
          })();
        html += `<div class="tq-item"><span class="tq-num">${idx + 1}</span><span class="tq-name">${qt[1]}</span><span class="mono hint">📚 ${fmt(qt[3])}</span>
     <span class="tq-btns"><button class="tq-btn" data-a="moveQueueTech" data-id="${qid}" data-dir="-1" ${canUp ? "" : "disabled"} title="Выше в очереди">▲</button><button class="tq-btn" data-a="moveQueueTech" data-id="${qid}" data-dir="1" ${canDown ? "" : "disabled"} title="Ниже в очереди">▼</button><button class="tq-btn" data-a="unqueueTech" data-id="${qid}" title="Убрать из очереди">✕</button></span></div>`;
      });
      html += `</div>`;
    }
    html += `</div>`;
  } else
    html += `<p class="hint" style="margin-top:8px">Исследование не выбрано — накоплено ${fmt(S.knowledge)} 📚. Выберите одну технологию или сразу цепочку.</p>`;
  const plannedSet = new Set(q);
  if (S.research) plannedSet.add(S.research);
  for (let e = 0; e <= Math.min(11, S.era + 1); e++) {
    const ep =
      typeof eraProgressInfo === "function" ? eraProgressInfo(e) : null;
    const epBadge =
      ep && e <= S.era && e < 11
        ? ` <span class="hint ${ep.ok ? "ok" : ""}">(${ep.done}/${ep.total} · порог след. эры: ${ep.need}${ep.ok ? " ✓" : ""})</span>`
        : "";
    html += `<div class="sect">${ERAS[e][1]} ${ERAS[e][0]}${epBadge} ${e > S.era ? "<span class='hint'>(впереди)</span>" : ""}</div><div class="grid-cards">`;
    TECHS.filter((t) => t[2] === e).forEach((t) => {
      const [id, n, era, cost, req, desc] = t,
        known = has(id),
        active = S.research === id,
        qIdx = q.indexOf(id),
        queued = qIdx >= 0;
      const reqOk = !req || has(req) || inChain(req),
        gate =
          typeof techGateStatus === "function"
            ? techGateStatus(id, plannedSet)
            : { ok: true },
        prog = S.resProg[id] || 0;
      const chain = techPrereqChain(id).filter(
        (cid) => !has(cid) && !inChain(cid),
      );
      const chainPlanned = new Set(plannedSet);
      chain.forEach((cid) => chainPlanned.add(cid));
      const chainGateOk = chain.every((cid) =>
        typeof techGateStatus === "function"
          ? techGateStatus(cid, chainPlanned).ok
          : true,
      );
      const reqTech = req ? TECHS.find((x) => x[0] === req) : null;
      const locks = [];
      if (!reqOk && reqTech) locks.push(reqTech[1]);
      if (!gate.ok)
        locks.push(
          `70% эпохи «${ERAS[gate.era][0]}» (${gate.done}/${gate.need})`,
        );
      const isLocked = !known && (!reqOk || !gate.ok);
      html += `<div class="tech-card ${known ? "known" : ""} ${active ? "active" : ""} ${queued ? "queued" : ""} ${isLocked ? "locked" : ""}" data-tip="<b>${n}</b><br>${desc}" data-wiki="techs:${id}"><b style="font-size:13px">${n}</b><div class="hint" style="margin:3px 0 6px">${desc}</div>`;
      if (known)
        html += `<span class="tag" style="color:var(--ok)">изучено</span>`;
      else if (cost === 0) html += `<span class="tag">дар предков</span>`;
      else if (active)
        html += `<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap"><span class="tech-cost">📚 ${fmt(Math.round(prog))}/${fmt(cost)}</span><span class="tag">изучается…</span><button class="btn btn-s" data-a="unqueueTech" data-id="${id}" title="Отменить">✕</button></div>`;
      else if (queued)
        html += `<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap"><span class="tech-cost">📚 ${fmt(cost)}${prog > 0 ? " (" + fmt(Math.round(prog)) + ")" : ""}</span><span class="tag">в очереди #${qIdx + 1}</span><button class="btn btn-s" data-a="unqueueTech" data-id="${id}" title="Убрать из очереди">✕</button></div>`;
      else if (!isLocked)
        html += `<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap"><span class="tech-cost">📚 ${fmt(cost)}${prog > 0 ? " (" + fmt(Math.round(prog)) + ")" : ""}</span><button class="btn btn-s ${S.research ? "" : "btn-p"}" data-a="research" data-id="${id}">${S.research ? "+ В цепочку" : "Изучать"}</button></div>`;
      else
        html += `<div class="lockline" style="margin-bottom:6px">🔒 ${locks.join(" · ")}</div><div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap"><span class="tech-cost">📚 ${fmt(cost)}</span>${chain.length > 1 && chainGateOk ? `<button class="btn btn-s" data-a="researchChain" data-id="${id}" title="Поставить в очередь всю цепочку: ${esc(chain.map((c) => (TECHS.find((x) => x[0] === c) || [, c])[1]).join(" → "))}">🔗 Цепочкой (${chain.length})</button>` : ""}</div>`;
      html += `</div>`;
    });
    html += `</div>`;
  }
  return html;
}

const AI_STRAT = {
  food: ["🍖", "Кормить народ"],
  learn: ["📚", "Учиться"],
  arm: ["⚔️", "Копить воинов"],
  grow: ["🏗️", "Расти"],
  calm: ["🕊️", "Успокоить народ"],
};

const shortDynName = (d) =>
  d && d.name ? esc(String(d.name).replace(/^Род\s+/i, "")) : "Безымянный";

function dynCard(d, isSel) {
  const mem = alive().filter((p) => p.dyn === d.id),
    rd = rulingDyn();
  const spec =
    d.spec && JOBS[d.spec] ? `${JOBS[d.spec].i} ${JOBS[d.spec].n}` : "—";
  const parent = d.parent ? S.dyn.find((x) => x.id === d.parent) : null;
  const selStyle = isSel
    ? `border-color:${d.color};box-shadow:0 0 0 1px ${d.color}88,0 6px 20px ${d.color}22`
    : `border-color:${d.color}44;opacity:.88`;
  return `<button type="button" class="dyn-card" data-a="selDyn" data-id="${d.id}" style="text-align:left;width:100%;cursor:pointer;${selStyle}">
 <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:4px">
  <b style="color:${d.color}">${esc(d.name)}</b>${rd && rd.id === d.id ? " 👑" : ""}${d.alive === false ? ` <span class="tag bad" style="white-space:nowrap">🕯️ угас</span>` : d.cadet ? ` <span class="tag" style="white-space:nowrap">отделившийся</span>` : ""}
  ${isSel ? `<span class="tag" style="margin-left:auto;white-space:nowrap;color:${d.color};border-color:${d.color}">✓ Выбран</span>` : ""}
 </div>
 <div class="hint">${esc(d.motto)}</div>
 <div class="hint">Основатель ${esc(d.founder)} · год ${d.born}${parent ? " · от " + esc(parent.name) : ""}</div>
 <div class="hint">Склонность: <b>${spec}</b> (${Math.round((d.specWeight || 0.5) * 100)}%)${!(rd && rd.id === d.id) && d.alive !== false ? ` · отн. <b class="${(d.relToRuler || 0) >= 15 ? "ok" : (d.relToRuler || 0) < 0 ? "bad" : ""}">${Math.round(d.relToRuler || 0)}</b>` : ""}</div>
 <div class="hint">Живых именных: ${mem.length} · безымянных: ${d.demo ? (d.demo.a || 0) + (d.demo.c || 0) + (d.demo.e || 0) : 0}${
   mem.length
     ? " — " +
       mem
         .slice(0, 4)
         .map((p) => esc(p.name))
         .join(", ") +
       (mem.length > 4 ? "…" : "")
     : ""
 }</div>
 <div class="dyn-rep"><span class="hint">Репутация</span><span class="meter"><i style="width:${clamp(d.rep, 0, 100)}%;background:${d.color}"></i></span><b class="mono">${Math.round(d.rep)}</b></div></button>`;
}

function dynInspectorHtml(d, isRuling) {
  const mem = alive()
    .filter((p) => p.dyn === d.id)
    .sort((a, b) => {
      if (a.id === S.rulerId) return -1;
      if (b.id === S.rulerId) return 1;
      return age(b) - age(a);
    });
  const spec =
    d.spec && JOBS[d.spec] ? `${JOBS[d.spec].i} ${JOBS[d.spec].n}` : "—";
  const parent = d.parent ? S.dyn.find((x) => x.id === d.parent) : null;

  // Сводка профессий внутри рода
  const jobCounts = {};
  let kidsCnt = 0,
    idleCnt = 0;
  mem.forEach((p) => {
    const a = age(p);
    if (p.id === S.rulerId) {
      jobCounts._ruler = (jobCounts._ruler || 0) + 1;
    } else if (a < 12) {
      kidsCnt++;
    } else if (p.job && JOBS[p.job]) {
      jobCounts[p.job] = (jobCounts[p.job] || 0) + 1;
    } else if (a < 70) {
      idleCnt++;
    } else {
      jobCounts._elder = (jobCounts._elder || 0) + 1;
    }
  });
  const profChips = [];
  if (jobCounts._ruler)
    profChips.push(
      `<span class="chip">👑 Правитель ×${jobCounts._ruler}</span>`,
    );
  Object.keys(jobCounts)
    .filter((k) => k !== "_ruler" && k !== "_elder" && JOBS[k])
    .sort((a, b) => jobCounts[b] - jobCounts[a])
    .forEach((j) =>
      profChips.push(
        `<span class="chip">${JOBS[j].i} ${JOBS[j].n} ×${jobCounts[j]}</span>`,
      ),
    );
  if (idleCnt)
    profChips.push(`<span class="chip warn">💤 Без дела ×${idleCnt}</span>`);
  if (kidsCnt) profChips.push(`<span class="chip">👶 Дети ×${kidsCnt}</span>`);
  if (jobCounts._elder)
    profChips.push(
      `<span class="chip">🕯️ Наставники ×${jobCounts._elder}</span>`,
    );

  const membersHtml = mem.length
    ? `<div class="grid-cards">${mem
        .map((p) => {
          const a = age(p),
            isR = p.id === S.rulerId;
          const top = Object.keys(p.sk || {})
            .filter((k) => SKILLS[k] && p.sk[k] >= 12)
            .sort((x, y) => p.sk[y] - p.sk[x])[0];
          const sp = spouseOf(p);
          const pars = (p.parents || []).map(byId).filter(Boolean);
          const pKids = alive().filter(
            (q) => q.parents && q.parents.includes(p.id),
          );
          const role = isR
            ? "👑 Правит державой"
            : a < 12
              ? "👶 Ребёнок" +
                (p.mentorName ? ` (уч. ${esc(p.mentorName)})` : "")
              : p.job && JOBS[p.job]
                ? `${JOBS[p.job].i} ${JOBS[p.job].n}`
                : a >= 70
                  ? "🕯️ Старейшина"
                  : "💤 Без дела";
          return `<div class="person-card">
            <div class="p-head">
              <div class="p-ava">${esc(p.name[0])}</div>
              <div>
                <b>${isR ? "👑 " : p.sex === "m" ? "♂ " : "♀ "}${esc(p.name)}</b>
                <div class="hint">${a} лет · ${role}</div>
              </div>
            </div>
            ${top ? `<div class="hint">${SKILLS[top][1]} ${SKILLS[top][0]} — ур. ${lvl(p, top)}</div>` : ""}
            ${sp && sp.alive ? `<div class="hint">💞 ${esc(sp.name)}</div>` : isRuling && a >= 16 ? `<div class="hint" style="margin-top:4px"><button class="btn btn-s" data-a="openMarry" data-id="${p.id}" style="padding:2px 8px;font-size:11px">💞 Найти пару</button></div>` : ""}
            ${pars.length ? `<div class="hint">👪 от ${pars.map((x) => esc(x.name) + (x.alive ? "" : " †")).join(" и ")}</div>` : ""}
            ${pKids.length ? `<div class="hint">👶 ${pKids.map((k) => `${esc(k.name)} (${age(k)})`).join(", ")}</div>` : ""}
            ${p.health < 65 ? `<div class="hint bad">❤️ ${Math.round(p.health)}/100</div>` : ""}
            <div class="traits">${(p.traits || []).map((t) => (TRAITS[t] ? `<span class="chip" data-tip="${TRAITS[t][1]}" data-wiki="traits:${t}">${TRAITS[t][0]}</span>` : "")).join("")}</div>
          </div>`;
        })
        .join("")}</div>`
    : `<p class="hint">В этом роду сейчас нет живых представителей.</p>`;

  return `<div class="card" style="border-color:${d.color}88">
    <div class="rec-head" style="margin-bottom:4px;flex-wrap:wrap">
      <span class="ri">🏛️</span>
      <b class="serif" style="font-size:19px;color:${d.color}">Род: ${shortDynName(d)}</b>
      <span class="tag" style="margin-left:auto;border-color:${d.color}66;color:${d.color}">${isRuling ? "👑 Правящий род" : "Сторонний род"}</span>
    </div>
    <div class="hint">${esc(d.motto)} · основатель ${esc(d.founder)} (год ${d.born})${parent ? ` · от ${esc(parent.name)}` : ""}${d.cadet ? " · отделившаяся ветвь" : ""}</div>
    ${(() => {
      const rivals =
        d.alive !== false && d.spec
          ? S.dyn.filter(
              (x) =>
                x && x.alive !== false && x.id !== d.id && x.spec === d.spec,
            ).length
          : 0;
      const dynStratNames = {
        food: "🍖 Сытость",
        war: "⚔️ Оборона",
        learn: "📚 Знания",
        spec: "⚒️ Профиль",
        balanced: "⚖️ Баланс",
      };
      const rel = Math.round(d.relToRuler || 0);
      return `<div class="hint" style="margin-top:4px">Склонность: <b>${spec}</b> (${Math.round((d.specWeight || 0.5) * 100)}%)${rivals > 0 ? ` <span class="warn">· ⚡ конкуренция (${rivals + 1} рода)</span>` : ""} · живых именных: <b>${mem.length}</b></div>
      ${!isRuling && d.alive !== false ? `<div class="hint" style="margin-top:3px">Отношения с правящим родом: <b class="${rel >= 15 ? "ok" : rel < 0 ? "bad" : ""}">${rel}</b> · линия рода: ${dynStratNames[d.strategy] || "⚖️ Баланс"}</div>` : ""}`;
    })()}
    <div class="dyn-rep"><span class="hint">Репутация</span><span class="meter"><i style="width:${clamp(d.rep, 0, 100)}%;background:${d.color}"></i></span><b class="mono">${Math.round(d.rep)}</b></div>
    <div class="sect" style="font-size:14px;margin:12px 0 6px">👷 Безымянные рода</div>
    ${(() => {
      const dm = d.demo || { a: 0, c: 0, e: 0 };
      const lentOut = (d.lent && d.lent.ruler) || 0;
      const dj =
        !isRuling && d.jobs
          ? Object.keys(d.jobs).filter((j) => d.jobs[j] > 0 && JOBS[j])
          : [];
      const skTop = d.skillPool
        ? Object.keys(d.skillPool)
            .filter((j) => JOBS[j] && d.skillPool[j] >= 12)
            .sort((a, b) => d.skillPool[b] - d.skillPool[a])
            .slice(0, 4)
        : [];
      const borrowedMap =
        (S.jobsBySource && S.jobsBySource["dyn_" + d.id]) || {};
      const borrowedChips = Object.keys(borrowedMap)
        .filter((j) => borrowedMap[j] > 0 && JOBS[j])
        .map(
          (j) =>
            `<span class="chip inf">${JOBS[j].i} ${JOBS[j].n} ×${borrowedMap[j]}</span>`,
        )
        .join("");
      const canBorrowUi =
        !isRuling &&
        d.alive !== false &&
        rulingDyn() &&
        ((dm.a || 0) >= 2 || lentOut > 0);
      return `<div class="tile-grid" style="margin-top:4px">
        <div class="res-chip"><span class="ri">👷</span>Взрослые<b>${fmt(dm.a || 0)}${lentOut > 0 ? ` <span class="inf">(−${lentOut} у вас)</span>` : ""}</b></div>
        <div class="res-chip"><span class="ri">👶</span>Дети<b>${fmt(dm.c || 0)}</b></div>
        <div class="res-chip"><span class="ri">🕯️</span>Старейшины<b>${fmt(dm.e || 0)}</b></div>
      </div>
      ${canBorrowUi ? `<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:8px"><button class="btn btn-s btn-p" data-a="openBorrow" data-id="${d.id}">👷 ${lentOut > 0 ? `Заёмные работники (${lentOut})` : "Запросить работников"}</button>${d.recallWarn ? `<span class="tag warn">⚠️ Риск отзыва!</span>` : ""}</div>` : ""}
      ${borrowedChips ? `<div class="hint" style="margin-top:5px">Работают у вас: ${borrowedChips}</div>` : ""}
      ${dj.length ? `<div class="chain" style="margin-top:6px;margin-bottom:2px">${dj.map((j) => `<span class="chip">${JOBS[j].i} ${JOBS[j].n} ×${fmt(d.jobs[j])}</span>`).join("")}</div>` : ""}
      ${skTop.length ? `<div class="hint" style="margin-top:5px">🎯 Накопленное мастерство безымянных: ${skTop.map((j) => `${JOBS[j].i} ${JOBS[j].n} (+${Math.floor(d.skillPool[j] / 12)} ур.)`).join(", ")}</div>` : ""}`;
    })()}
    <div class="sect" style="font-size:14px;margin:12px 0 6px">⚒️ Профессии именных</div>
    <div class="chain" style="margin-bottom:4px">${profChips.join("") || '<span class="hint">Нет работников</span>'}</div>
    <div class="sect" style="font-size:14px;margin:12px 0 8px">👥 Именные рода (${mem.length}/26)</div>
    ${membersHtml}
  </div>`;
}

function viewRod() {
  const r = ruler(),
    rd = rulingDyn();
  const sortedDyns = S.dyn
    .slice()
    .sort(
      (a, b) =>
        (b.alive !== false ? 1 : 0) - (a.alive !== false ? 1 : 0) ||
        (rd && b.id === rd.id ? 1 : 0) - (rd && a.id === rd.id ? 1 : 0) ||
        b.rep - a.rep,
    );
  const fMode = (S.ui && S.ui.dynFilter) || "active";
  const matchFilter = (d) => {
    if (fMode === "all") return true;
    if (fMode === "extinct") return d.alive === false;
    if (d.alive === false) return false;
    if (fMode === "allies")
      return (
        (rd && d.id === rd.id) ||
        (d.relToRuler || 0) >= 15 ||
        (d.lent && d.lent.ruler > 0)
      );
    if (fMode === "rivals")
      return (
        (!rd || d.id !== rd.id) &&
        ((d.relToRuler || 0) < 0 ||
          !!d.recallWarn ||
          (rd && rd.spec && d.spec === rd.spec))
      );
    return true;
  };
  const filteredDyns = sortedDyns.filter(matchFilter);
  let selDyn =
    S.ui && S.ui.selDyn != null
      ? S.dyn.find((x) => x.id === S.ui.selDyn)
      : null;
  if (!selDyn) selDyn = filteredDyns[0] || rd || sortedDyns[0] || null;

  const aliveCnt = sortedDyns.filter((d) => d.alive !== false).length;
  const extCnt = sortedDyns.length - aliveCnt;
  let html = "";

  {
    const law = typeof getSuccLaw === "function" ? getSuccLaw() : "seniority";
    const costStab = 50;
    const isReg = !!(S.flags && S.flags.regent);
    const changedThisReign = !!(
      S.flags &&
      S.flags.succLawRulerId != null &&
      S.flags.succLawRulerId === S.rulerId
    );
    const canSwitch = !isReg && !changedThisReign && S.stability >= costStab;
    const whyLock = isReg
      ? "При регентстве закон менять нельзя"
      : changedThisReign
        ? "Закон уже менялся в этом правлении"
        : S.stability < costStab
          ? `Нужно согласие ≥ ${costStab}`
          : "";
    const curHeir = heirCandidates()[0];
    html += `<div class="sect" style="margin-top:0">⚖️ Закон престола <button class="wiki-q" data-wl="mechanics:dynasty" title="О родах и престолонаследии">?</button></div>
    <div class="card" style="margin-bottom:12px">
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px">
        <span class="tag">${law === "primogeniture" ? "👑 Прямая кровь (Первородство)" : "🏛️ Родовое старшинство"}</span>
        ${curHeir ? `<span class="hint">Текущий преемник: <b>${esc(curHeir.name)}</b> (${age(curHeir)} л.)</span>` : ""}
      </div>
      <p class="hint" style="margin-bottom:8px">${
        law === "primogeniture"
          ? "Сперва наследуют прямые дети правителя в правящем роду (от старшего к младшему); если их нет — остальные сородичи."
          : "Наследник избирается среди всех совершеннолетних членов правящего рода по формуле «Правление × 2 + возраст»; отделившиеся ветви не учитываются."
      }</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
        <button class="btn btn-s ${law === "seniority" ? "btn-p" : ""}" data-a="setSuccLaw" data-id="seniority" ${law === "seniority" || !canSwitch ? "disabled" : ""} data-tip="${whyLock || `Перейти к родовому старшинству (−${costStab} ⚖️, раз за правление)`}">🏛️ Родовое старшинство</button>
        <button class="btn btn-s ${law === "primogeniture" ? "btn-p" : ""}" data-a="setSuccLaw" data-id="primogeniture" ${law === "primogeniture" || !canSwitch ? "disabled" : ""} data-tip="${whyLock || `Перейти к прямой крови — дети правителя наследуют первыми (−${costStab} ⚖️, раз за правление)`}">👑 Прямая кровь</button>
        <span class="hint">${whyLock ? `<span class="warn">${whyLock}</span>` : `Смена: −${costStab} ⚖️ (1 раз за правление)`}</span>
      </div>
    </div>`;
  }

  html += `<div class="sect">🏛️ ${sortedDyns.length ? `Роды державы (${aliveCnt}/40${extCnt ? ` · 🕯️${extCnt}` : ""})` : "Род и память"}</div>`;

  if (sortedDyns.length) {
    const fBtns = [
      ["active", `Живые (${aliveCnt})`],
      ["allies", "🤝 Дружественные"],
      ["rivals", "⚡ Соперники"],
      ...(extCnt ? [["extinct", `🕯️ Угасшие (${extCnt})`]] : []),
      ["all", `Все (${sortedDyns.length})`],
    ]
      .map(
        ([id, lbl]) =>
          `<button class="fchip ${fMode === id ? "sel" : ""}" data-a="dynFilter" data-id="${id}">${lbl}</button>`,
      )
      .join("");
    html += `<div class="ch-filters" style="margin-bottom:10px">${fBtns}</div>`;

    const showAll = !!(S.ui && S.ui.dynShowAll);
    let shownDyns = showAll ? filteredDyns : filteredDyns.slice(0, 9);
    if (
      selDyn &&
      filteredDyns.includes(selDyn) &&
      !shownDyns.includes(selDyn)
    ) {
      shownDyns = shownDyns.slice(0, 8).concat([selDyn]);
    }

    if (shownDyns.length) {
      html += `<div class="grid-cards" style="margin-bottom:10px;grid-template-columns:repeat(auto-fill,minmax(min(100%,320px),1fr))">${shownDyns
        .map((d) => dynCard(d, !!(selDyn && selDyn.id === d.id)))
        .join("")}</div>`;
      if (filteredDyns.length > 9) {
        html += `<div style="margin-bottom:12px"><button class="btn btn-s" data-a="toggleDynAll">${showAll ? "▲ Свернуть список" : `▼ Показать все (${filteredDyns.length})`}</button></div>`;
      }
    } else {
      html += `<p class="hint" style="margin-bottom:12px">В этой категории сейчас нет родов.</p>`;
    }
    if (selDyn) html += dynInspectorHtml(selDyn, !!(rd && rd.id === selDyn.id));
  } else {
    html += `<div class="card"><b>Безымянный род</b><p class="hint">Род возникает, когда кто-либо из жителей достигает 10-го уровня мастерства. После основания первого рода здесь появятся карточки родов.</p></div>`;
  }

  if (r) {
    const kids = kidsOf(r.id);
    html += `<div class="sect">👶 Кровь правителя</div>`;
    if (kids.length)
      html +=
        `<div class="grid-cards">` +
        kids
          .map((k) => {
            const top = Object.keys(k.sk).sort((a, b) => k.sk[b] - k.sk[a])[0];
            const kSp = spouseOf(k);
            const kMarry =
              kSp && kSp.alive
                ? `<div class="hint">💞 ${esc(kSp.name)}</div>`
                : isPlayerControlled(k) && age(k) >= 16
                  ? `<div style="margin-top:5px"><button class="btn btn-s" data-a="openMarry" data-id="${k.id}" style="padding:2px 8px;font-size:11px">💞 Устроить брак</button></div>`
                  : "";
            return `<div class="person-card"><b>${k.sex === "m" ? "👦" : "👧"} ${esc(k.name)}</b><div class="hint">${age(k)} лет · наследие ${k.inheritShare != null ? Math.round(k.inheritShare * 100) : "—"}%${top ? " · " + SKILLS[top][1] + " ур. " + lvl(k, top) : ""}</div>${kMarry}</div>`;
          })
          .join("") +
        `</div>`;
    else html += `<p class="hint warn">Колыбель пуста.</p>`;
  }
  if (S.reigns.length)
    html +=
      `<div class="sect">⚱️ Ушедшие правители</div>` +
      S.reigns
        .map(
          (x) =>
            `<div class="kv"><span>${esc(x.name)}</span><span class="hint mono">${x.from}–${x.to} · ${esc(x.cause)}</span></div>`,
        )
        .join("");
  html += `<div class="sect">📜 Числа летописи</div><div class="statgrid">
 <div class="statbox"><b>${Math.floor(S.tick / 4) + 1}</b><span>год мира</span></div>
 <div class="statbox"><b>${S.stats.generations}</b><span>поколений</span></div>
 <div class="statbox"><b>${S.stats.births}</b><span>рождений</span></div>
 <div class="statbox"><b>${S.stats.deaths}</b><span>смертей</span></div>
 <div class="statbox"><b>${S.lands.length}</b><span>прежних земель</span></div>
 <div class="statbox"><b>${S.stats.warsWon}</b><span>побед</span></div></div>`;
  return html;
}

function renderFilters() {
  const el = $("chFilters");
  if (!el) return;
  const realCats = Object.keys(LOGCATS).filter((k) => k !== "all");
  const hiddenCount =
    S && S.ui && S.ui.logHidden
      ? realCats.filter((k) => S.ui.logHidden[k]).length
      : 0;
  const allOn = hiddenCount === 0;
  const total = realCats.length;

  let html = `<button class="fchip ${allOn ? "sel" : ""}" data-a="logFilter" data-id="all" title="${allOn ? "Все категории включены" : "Включить все категории"}">✨ Все${!allOn ? ` (${total - hiddenCount}/${total})` : ""}</button>`;

  html += realCats
    .map((k) => {
      const on = typeof isLogCatVisible !== "function" || isLogCatVisible(k);
      return `<button class="fchip ${on ? "on" : "off"}" data-a="logFilter" data-id="${k}" title="${on ? `Отключить «${LOGCATS[k][0]}» (Shift+клик — оставить только эту)` : `Включить «${LOGCATS[k][0]}»`}">${LOGCATS[k][1]} ${LOGCATS[k][0]}</button>`;
    })
    .join("");

  el.innerHTML = html;
}

document.addEventListener("mouseover", (e) => {
  const el = e.target.closest("[data-tip]");
  if (!el) return;
  scheduleShowTip(el);
});

document.addEventListener("mouseout", (e) => {
  const el = e.target.closest("[data-tip]");
  if (!el) return;
  const rel = e.relatedTarget;
  // Курсор переместился на дочерний элемент внутри той же карточки — ничего не сбрасываем
  if (rel && el.contains(rel)) return;

  if (el === tipPendingEl) cancelShowTip();

  if (el === tipSourceEl) {
    if (tipLocked && rel && tip.contains(rel)) return;
    hideTip();
  }
});

tip.addEventListener("mouseleave", (e) => {
  const rel = e.relatedTarget;
  if (rel && tipSourceEl && tipSourceEl.contains(rel)) return;
  hideTip();
});

// Клик мимо залоченной подсказки сразу её закрывает (и отменяет ожидающий дебаунс)
document.addEventListener("pointerdown", (e) => {
  if (!tip.contains(e.target)) hideTip();
});

document.addEventListener(
  "pointermove",
  () => {
    document.body.classList.remove("is-scrolling");
  },
  { passive: true },
);

document.addEventListener("scroll", dismissTipOnScroll, true);
document.addEventListener(
  "wheel",
  (e) => {
    if (
      e.defaultPrevented ||
      (e.target && e.target.closest && e.target.closest("#mapCanvas"))
    ) {
      hideTip();
      return;
    }
    dismissTipOnScroll();
  },
  { passive: true },
);
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && tip.style.display === "block") {
    hideTip();
    return;
  }
  if (!SCROLL_KEYS.has(e.key)) return;
  if (
    e.target.tagName === "INPUT" ||
    e.target.tagName === "SELECT" ||
    e.target.tagName === "TEXTAREA"
  ) {
    return;
  }
  dismissTipOnScroll();
});

export {
  AI_STRAT, D, appendLogNode, chronVisible, layout, markAll,
  pointerHeld, rebuildLog, renderAll, renderDecision, renderFilters, renderPanel,
  renderStatus, renderTabs, renderWarBanner, resChips, rescueNodes,
};
