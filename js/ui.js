"use strict";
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
  if (S.ui.logFilter !== "all" && e.cat !== S.ui.logFilter) return;
  const d = document.createElement("div");
  d.className = "log-entry c-" + e.cat;
  d.innerHTML = `<span class="li">${e.icon}</span><span><span class="lt">Год ${e.y} · ${SEASONS[e.s]}</span>${e.html}</span>`;
  list.prepend(d);
  while (list.children.length > 200) list.lastChild.remove();
}
function rebuildLog() {
  const l = $("logList");
  l.innerHTML = "";
  const f = S.ui.logFilter;
  const arr = S.log.filter((e) => f === "all" || e.cat === f).slice(-120);
  for (let i = arr.length - 1; i >= 0; i--) {
    const e = arr[i];
    const d = document.createElement("div");
    d.className = "log-entry c-" + e.cat;
    d.style.animation = "none";
    d.innerHTML = `<span class="li">${e.icon}</span><span><span class="lt">Год ${e.y} · ${SEASONS[e.s]}</span>${e.html}</span>`;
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
    TECHS.some((t) => t[3] > 0 && !has(t[0]) && (!t[4] || has(t[4])));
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
  const overPen =
    house > cap
      ? Math.min(32, 10 + Math.round(((house - cap) / Math.max(1, cap)) * 20))
      : 0;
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
 <span class="stat" data-tip="Согласие народа. При падении ниже 30 возможен бунт" data-wiki="mechanics:stability">⚖️ <span class="meter ${stabCls}"><i style="width:${S.stability}%"></i></span><b>${Math.round(S.stability)}</b></span>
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
 ${dyn ? `<span class="tag" style="color:${dyn.color};border-color:${dyn.color}">🏛️ ${dyn.name}</span>` : `<span class="tag">Безымянный род</span>`}</div></div>
 <div class="kv"><span>❤️ Здоровье</span><span class="meter ${hCls}" style="width:110px"><i style="width:${r.health}%"></i></span></div>
 <div class="kv"><span>👑 Правление</span><b class="mono">ур. ${lvl(r, "rule")}</b></div>
 ${(() => {
   if (!S.flags.regent) return "";
   const reg = S.regentId != null ? byId(S.regentId) : null;
   return `<div class="hint warn" style="margin:4px 0 6px">👑 Регент: ${reg && reg.alive ? `<b>${esc(reg.name)}</b> (${age(reg)} л., правление ур. ${lvl(reg, "rule")})` : "Совет старейшин"}</div>`;
 })()}
 <div class="kv"><span>💞 Супруг(а)</span><span>${sp && sp.alive ? esc(sp.name) + ", " + age(sp) + " л." : "<span class='warn'>нет</span>"}</span></div>
 <div class="kv"><span>👶 Дети</span><span>${kids.length ? kids.map((k) => esc(k.name) + " (" + age(k) + ")").join(", ") : "<span class='warn'>нет</span>"}</span></div>
 <div class="traits">${r.traits.map((t) => `<span class="chip" data-tip="${TRAITS[t][1]}">${TRAITS[t][0]}</span>`).join("")}</div>
 ${S.flags && S.flags.usurpUntil && S.tick < S.flags.usurpUntil ? `<div class="hint bad" style="margin-top:6px">⚔️ Смута престола: −15% добычи, −6 ⚖️ (ещё ${Math.ceil((S.flags.usurpUntil - S.tick) / 4)} г.)</div>` : ""}${heir ? `<div class="hint" style="margin-top:9px">👑 Наследник рода: <b>${esc(heir.name)}</b>${S.flags && S.flags.designatedHeir === heir.id ? " <span class='gold'>(названый)</span>" : ""}</div>` : a > 38 ? `<div class="heir-warn">⚠ В роду нет наследника!</div>` : `<div class="hint warn" style="margin-top:9px">Роду нужен наследник.</div>`}`;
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
    TECHS.some((t) => t[3] > 0 && !has(t[0]) && (!t[4] || has(t[4])));
  const pplAlert = S.tick >= 2 && idleSum > 0;
  const worldAlert = !!S.proclaimReady;
  const buildHalt =
    S.queue.length > 0 &&
    has("construction") &&
    workersOf("builder").count === 0;
  let html = TABS.map(([id, n]) => {
    let dot = "";
    if (id === "tech" && techAlert)
      dot = `<span class="t-dot t-dot-inf" title="Исследование не выбрано"></span>`;
    if (id === "people" && pplAlert)
      dot = `<span class="t-dot" title="Есть свободные работники: ${idleSum}"></span>`;
    if (id === "map" && worldAlert)
      dot = `<span class="t-dot t-dot-gold" title="Готово провозглашение!"></span>`;
    if (id === "build" && buildHalt)
      dot = `<span class="t-dot" style="background:var(--warn)" title="Стройка остановлена: нужен строитель!"></span>`;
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
  const pd = S.pendingDecision;
  const ev = pd ? EVENTS.find((e) => e.id === pd.eid) : null;
  const vars = pd ? pd.vars || {} : {};
  const visSig = ev
    ? ev.ch
        .map(
          (c) =>
            `${!c.cond || c.cond(vars) ? 1 : 0}:${c.disabled && c.disabled(vars) ? 1 : 0}:${typeof c.h === "function" ? c.h(vars) : c.h}`,
        )
        .join("|")
    : "";
  const key = pd ? pd.eid + JSON.stringify(vars) + "#" + visSig : "";
  if (key === lastDecisionKey) return;
  lastDecisionKey = key;
  const el = $("decision");
  if (!pd || !ev) {
    el.innerHTML = "";
    return;
  }
  const visCh = ev.ch
    .map((c, i) => ({ c, i }))
    .filter(({ c }) => !c.cond || c.cond(vars));
  const firstOk = visCh.find(({ c }) => !(c.disabled && c.disabled(vars)));
  el.innerHTML = `<div class="decision"><div class="timefreeze">⏸ ВРЕМЯ ОСТАНОВЛЕНО — ТРЕБУЕТСЯ РЕШЕНИЕ</div><h3>${ev.icon} ${ev.title}${ev.wiki ? ` <button class="wiki-q" data-wl="${ev.wiki}" title="Открыть статью в Кодексе">?</button>` : ""}</h3><p>${ev.text(vars)}</p>${ev.extraHtml ? ev.extraHtml(vars) : ""}<div class="dec-choices">${visCh
    .map(({ c, i }) => {
      const dis = c.disabled ? c.disabled(vars) : false;
      const t = typeof c.t === "function" ? c.t(vars) : c.t;
      const h = typeof c.h === "function" ? c.h(vars) : c.h;
      return `<button class="btn ${firstOk && firstOk.i === i ? "btn-p" : ""}" data-a="choice" data-i="${i}" ${dis ? "disabled" : ""}>${t}<small>${h}</small></button>`;
    })
    .join("")}</div></div>`;
}
function renderPanel(force) {
  const t = S.ui.tab,
    key = t === "log" ? "tabs" : t;
  if (!force && !D[key] && !(t === "map" && D.world)) return;
  const ae = document.activeElement;
  if (
    !force &&
    (pointerHeld || (ae && ae.tagName === "SELECT" && $("panel").contains(ae)))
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

function viewBuild() {
  const coeff = constructCoeff();
  const bWorkers = workersOf("builder");
  const speed = S.trend.buildSpeed || 0;
  const isStalled =
    S.queue.length > 0 && has("construction") && bWorkers.count === 0;

  let html = `<div class="sect" style="margin-top:0"><span>🏗️ Строительство</span> <button class="wiki-q" data-wl="buildings:hut" title="О постройках и зодчестве">?</button></div>
  <p class="hint">Скорость работ: <b>${speed.toFixed(2)} сез./сез.</b> · Множитель зодчества: <b>×${coeff.toFixed(2)}</b> (мастерство строителей + технологии) · Строителей: <b>${bWorkers.count}</b> чел.</p>`;

  if (isStalled) {
    html += `<div class="heir-warn" style="margin:10px 0;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px">
      <span>⚠️ <b>Стройка остановлена!</b> Открыто знание «Строительство», но в поселении не назначено ни одного строителя.</span>
      <button class="btn btn-s btn-p" data-a="tab" data-id="people">👥 Назначить в «Народе»</button>
    </div>`;
  }

  const qMax = typeof buildQueueMax === "function" ? buildQueueMax() : 3;
  html += `<div class="sect">📋 Очередь строительства (${S.queue.length}/${qMax})</div>`;
  if (S.queue.length) {
    html += S.queue
      .map((q, i) => {
        const b = BUILDINGS[q.id];
        const pct = clamp((1 - q.left / b.time) * 100, 0, 100);
        const stalled = i === 0 && has("construction") && bWorkers.count === 0;
        const fullRef = i > 0 || q.left >= b.time;
        const eta = speed > 0.05 ? Math.ceil(q.left / speed) : null;
        return `<div class="queue-item">${b.i} <b>${b.n}</b><span class="meter"><i style="width:${pct}%"></i></span><span class="mono hint">${stalled ? '<span class="warn">⏸ нужен строитель</span>' : `${Math.max(0, q.left).toFixed(1)} сез.${eta ? ` (≈${eta} сез.)` : ""}`}</span><button class="btn btn-s" data-a="cancelBuild" data-i="${i}" title="${fullRef ? "Убрать из очереди (возврат 100%)" : "Отменить стройку (возврат 50%)"}">✕</button></div>`;
      })
      .join("");
  } else {
    html += `<p class="hint" style="margin-bottom:12px">Сейчас ничего не строится. Выберите здание ниже, чтобы заложить строительство (до ${qMax} объектов в очереди).</p>`;
  }

  html += `<div class="sect">🏛️ Здания и сооружения <span class="hint">(цена ≈ 16 сез. труда)</span></div><div class="grid-cards">`;
  for (const id in BUILDINGS) {
    const b = BUILDINGS[id],
      un = !b.t || has(b.t);
    if (!un && TECHS.find((t) => t[0] === b.t)[2] > S.era + 1) continue;
    const cnt = bcount(id),
      queued = S.queue.filter((q) => q.id === id).length,
      maxed = cnt + queued >= b.max,
      afford = canPay(b.cost);
    const craftPlan =
      un && !afford && !maxed && typeof planCostCraft === "function"
        ? planCostCraft(b.cost)
        : null;
    html += `<div class="bld-card ${un ? "" : "locked"}" data-tip="<b>${b.n}</b><br>${b.d}" data-wiki="buildings:${id}"><div class="rec-head"><span class="ri">${b.i}</span>${b.n} ${cnt ? `<span class="tag">×${cnt}</span>` : ""}</div><div class="hint" style="margin-bottom:7px">${b.d} · ${b.time} сез. работы</div>
  ${un ? `<div class="chain">${resChips(b.cost)}</div><div class="rec-actions"><button class="btn btn-s ${afford && !maxed && S.queue.length < qMax ? "btn-p" : ""}" data-a="build" data-id="${id}" ${!afford || maxed || S.queue.length >= qMax ? "disabled" : ""}>${maxed ? (cnt >= b.max ? "Предел" : "В очереди") : S.queue.length >= qMax ? "Очередь полна" : "Построить"}</button>${craftPlan ? `<button class="btn btn-s btn-g" data-a="quickCraftCost" data-kind="bld" data-id="${id}" data-tip="Создать недостающие детали из запасов: ${esc(craftSpendStr(craftPlan.netSpent))}">⚒️ Докрафтить</button>` : ""}</div>` : `<div class="lockline">🔒 ${TECHS.find((t) => t[0] === b.t)[1]}</div>`}</div>`;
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
      const their = e.mil || 0;
      const avgD =
        ((our - their) / (our + their + 1)) * 10 + (e.leads ? 3 + braveB : 0);
      const canLead = r && r.alive && (age(r) >= 16 || (reg && reg.alive));
      return `<div class="card" style="${multi && idx < wars.length - 1 ? "margin-bottom:8px;" : ""}border-color:var(--bad);background:linear-gradient(135deg,rgba(255,92,92,.12),var(--bg1))">
        <div class="rec-head" style="margin-bottom:4px">
          <span class="ri">⚔️</span><b>Война: ${esc(e.name)}</b>
          <span class="tag ${sc >= 0 ? "ok" : "bad"}" style="margin-left:auto">счёт ${Math.round(sc)}/100</span>
          ${!multi ? `<button class="btn btn-s" data-a="toggleWarBanner" title="Свернуть карточку войны">▲</button>` : ""}
        </div>
        <div class="hint" style="margin-bottom:6px">
          Ваша мощь: <b>${our.toFixed(1)}</b> (воинов: ${wc}) vs Враг: <b>${their.toFixed(1)}</b> · прогноз: <b class="${avgD >= 0 ? "ok" : "bad"}">${fmt1(avgD)}/сез.</b> · автобой каждый сезон (победа +100, разгром −100)
        </div>
        <div class="meter ${sc >= 0 ? "m-ok" : "m-bad"}" style="margin-bottom:8px"><i style="width:${clamp(((sc + 100) / 200) * 100, 0, 100)}%"></i></div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <button class="btn btn-s" data-a="tab" data-id="people">👥 Нанять воинов</button>
          <button class="btn btn-s" data-a="tab" data-id="craft">⚒️ Скрафтить оружие</button>
          ${e.leads ? `<button class="btn btn-s" data-a="ent" data-id="${e.id}" data-do="unlead">🏕️ Вернуться</button>` : `<button class="btn btn-s btn-d" data-a="ent" data-id="${e.id}" data-do="lead" ${canLead ? "" : "disabled"}>👑 Возглавить (+3/сез.)</button>`}
          <button class="btn btn-s" data-a="ent" data-id="${e.id}" data-do="peace" ${sc < -20 ? "disabled" : ""} data-tip="${sc < -20 ? "Враг побеждает (нужен счёт ≥ −20)" : "Белый мир и перемирие на 20 сезонов"}">🏳️ Мир</button>
          <button class="btn btn-s btn-p" data-a="openEntDip" data-id="${e.id}">🕊️ Карточка</button>
        </div>
      </div>`;
    })
    .join("");

  if (multi) {
    return `<div class="card" style="padding:10px;border-color:var(--bad);background:rgba(255,92,92,.06)">
      <div style="display:flex;align-items:center;gap:8px;margin-bottom:8px">
        <span>⚔️</span><b>Активные войны (${wars.length})</b>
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
  const houseNote =
    house > cap
      ? `<span class="bad">🏠 перенаселение: ${fmt(house)}/${fmt(cap)} (−6 ⚖️)</span>`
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
 <div class="sect"><span>📦 Запасы на складе</span> <button class="btn btn-s" data-a="openWarehouse" style="margin-left:auto">📦 Открыть склад</button></div><div class="grid-res">`;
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

/* ---------- КАРТА ---------- */
const OVERLAYS = [
  ["own", "👑 Владения"],
  ["diplomacy", "🕊️ Дипломатия"],
  ["trees", "🌲 Деревья"],
  ["animals", "🦌 Зверь"],
  ["fish", "🐟 Рыба"],
  ["min", "⛏️ Порода"],
];

function entStatusColor(status) {
  if (status === "war") return "#ff5c5c";
  if (["conquered", "assimilated", "vassal"].includes(status)) return "#6fd66f";
  if (status === "ally") return "#8fd6a0";
  if (status === "trade") return "#59c8ff";
  if (status === "wild") return "#8a7f72";
  return "#ffc24d";
}

function mapHeaderHtml() {
  const m = S.map,
    sub = submitted().length,
    tot = S.world.ents.length;
  let html = `<div class="sect" style="margin-top:0">🗺️ ${REGIONS[Math.min(m.stage, REGIONS.length - 1)] || "Предел-" + m.stage} <button class="wiki-q" data-wl="world:map" title="О карте и масштабе">?</button></div>
 <p class="hint">Масштаб: ${m.size}×${m.size} уч. (клетка — ${mapScaleLabel(m.stage)}) · объединено соседей: <b>${sub}/${tot}</b> · престиж: <b>${Math.round(prestige())}</b></p>`;
  if (S.proclaimReady)
    html += `<div class="proclaim-banner"><button class="btn btn-p" data-a="proclaimOpen">👑 Провозгласить: ${nextStageName()}!</button></div>`;
  else if (tot > 0 && sub === tot && typeof reqEraForStage === "function") {
    const re = reqEraForStage(S.stage);
    if (S.era < re)
      html += `<div class="hint warn" style="margin-bottom:8px">⏳ Все соседи объединены! Для провозглашения строя «${nextStageName()}» достигните эпохи: <b>${ERAS[re][1]} ${ERAS[re][0]}</b>.</div>`;
    else if (S.stage === 7 && !S.launched)
      html += `<div class="hint warn" style="margin-bottom:8px">🚀 Все соседи объединены! Для перехода дальше постройте и запустите Ковчег.</div>`;
  }
  return html;
}

function diplomacyCardHtml() {
  const e = S.world.ents.find((x) => x.id === S.ui.selEnt);
  if (e) {
    const known = e.status !== "wild",
      subSt = ["conquered", "assimilated", "vassal"].includes(e.status);
    const stNames = {
      wild: "Неизвестны",
      scouted: "Разведаны",
      trade: "Торговля",
      ally: "Союз",
      war: "ВОЙНА",
      vassal: "Вассал",
      conquered: "Покорены",
      assimilated: "Ассимилированы",
    };
    let html = `<div class="card"><div class="rec-head"><span class="ri">${known ? STAGES[Math.min(e.stage, 10)][2] : "❔"}</span><b class="serif" style="font-size:18px">${known ? esc(e.name) : "Неизвестный участок / племя"}</b><span class="tag" style="margin-left:auto">${stNames[e.status]}</span><button class="btn btn-s" data-a="clearEnt" title="К списку всех связей">← Все связи</button></div>`;
    if (known) {
      const r = ruler();
      const st = AI_STRAT[e.strategy] || AI_STRAT.grow;
      html += `<div class="hint">${e.race !== "люди" ? "👽 " + e.race + " · " : ""}${STAGES[Math.min(e.stage, 10)][0]} · ${fmt(e.pop)} душ · ${ERAS[e.era][0]}${e.laggard ? " · <span class='warn'>отстают в развитии</span>" : ""}</div>
   <div class="hint">👑 ${esc(e.rulerName)}, ${e.rulerAge} · ⚖️ ${Math.round(e.stability)} · 🍖 ${fmt(e.food)} · ⚔️ ${e.mil.toFixed(1)} · координаты ${e.mx}:${e.my}</div>
   <div class="ai-mind"><span class="chip">${st[0]} ${st[1]}</span><span class="chip">🌲 ${fmt(e.biome.trees)}</span><span class="chip">🦌 ${fmt(e.biome.animals)}</span><span class="chip ${e.biome.water ? "" : "lack"}">🐟 ${e.biome.water ? fmt(e.biome.fish) : "нет воды"}</span></div>
   <div class="hint" style="margin-top:6px">Отношения: <b>${Math.round(e.rel)}</b></div><div class="relbar"><i style="left:${(e.rel + 100) / 2}%"></i></div>`;
      if (e.status === "war") {
        const sc = (S.warScore && S.warScore[e.id]) || 0;
        const our = militaryPower(),
          their = e.mil;
        const rW = ruler(),
          regW =
            S.flags && S.flags.regent && S.regentId != null
              ? byId(S.regentId)
              : null;
        const ldrW = S.flags && S.flags.regent ? regW : rW;
        const braveB =
          ldrW && ldrW.alive && ldrW.traits && ldrW.traits.includes("brave")
            ? 1.5
            : 0;
        const avgD =
          ((our - their) / (our + their + 1)) * 10 + (e.leads ? 3 + braveB : 0);
        html += `<div class="hint" style="margin-top:6px">Ход войны: <b class="${sc >= 0 ? "ok" : "bad"}">${Math.round(sc)}</b>/100 · ваша мощь <b>${our.toFixed(1)}</b> vs <b>${their.toFixed(1)}</b> · прогноз: <b class="${avgD >= 0 ? "ok" : "bad"}">${fmt1(avgD)}/сез.</b></div>
        <div class="meter ${sc >= 0 ? "m-ok" : "m-bad"}" style="margin:6px 0 8px"><i style="width:${clamp(((sc + 100) / 200) * 100, 0, 100)}%"></i></div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px">
          <button class="btn btn-s" data-a="tab" data-id="people">👥 Нанять воинов</button>
          <button class="btn btn-s" data-a="tab" data-id="craft">⚒️ Скрафтить оружие</button>
        </div>`;
      }
      const acts = [];
      const A = (d, l, t, dis, c) =>
        acts.push(
          `<button class="btn btn-s ${c || ""}" data-a="ent" data-id="${e.id}" data-do="${d}" ${dis ? "disabled" : ""} data-tip="${t}">${l}</button>`,
        );
      if (!subSt) {
        if (e.status !== "war") {
          A(
            "gift",
            "🎁 Дар",
            "−" + (10 + S.stage * 5) + " пищи",
            foodUnits() < 10 + S.stage * 5,
          );
          if (e.status === "trade")
            A("untrade", "🚫 Разорвать", "Остановить обмен", false);
          else
            A(
              "trade",
              "⚖️ Торговля",
              "+отношения",
              e.rel < 0 || e.status === "ally",
            );
          if (e.status === "ally")
            A("unally", "🚫 Разорвать союз", "−20 к отношениям", false);
          else A("ally", "🕊️ Союз", "Отношения ≥ 50", e.rel < 50);
          const vr = vassalReq(e);
          A(
            "vassal",
            "👑 Старшинство",
            `+земли и дань · престиж ${Math.round(prestige())}/${vr.need} (расход −${vr.cost} ⚜️) или мощь ${militaryPower().toFixed(1)}/${vr.minMil.toFixed(1)}`,
            e.rel < 20,
            "btn-g",
          );
          A(
            "assimilate",
            "🤝 Ассимилировать",
            "+земли мирно",
            e.rel < 60,
            "btn-g",
          );
          const marryCost = 12 + S.stage * 5;
          A(
            "marry",
            "💞 Брак",
            `−${marryCost} пищи · отн. ≥ 0, +20 к отн.`,
            !r ||
              !r.alive ||
              r.spouse != null ||
              e.rel < 0 ||
              foodUnits() < marryCost,
          );
          if (
            typeof autoUnlocked === "function" &&
            autoUnlocked("autoDiplomacy").ok
          ) {
            const isAmb =
              S.autoCfg &&
              Array.isArray(S.autoCfg.ambassadors) &&
              S.autoCfg.ambassadors.includes(e.id);
            acts.push(
              `<button class="btn btn-s ${isAmb ? "btn-p" : ""}" data-a="toggleAmb" data-id="${e.id}" data-tip="Послы раз в год укрепляют отношения дарами (до 65)">${isAmb ? "🕊️ Посол: ВКЛ" : "🕊️ Посол"}</button>`,
            );
          }
          A(
            "raid",
            "🗡️ Набег",
            "Добыча; воины +опыт",
            workersOf("warrior").count === 0,
            "btn-d",
          );
          A(
            "war",
            "⚔️ ВОЙНА",
            "Победа отдаст вам их земли",
            workersOf("warrior").count === 0,
            "btn-d",
          );
        } else {
          const scWar = (S.warScore && S.warScore[e.id]) || 0;
          A(
            "peace",
            "🏳️ Мир",
            scWar < -20
              ? "Враг побеждает (нужен счёт ≥ −20)"
              : "Белый мир и перемирие на 20 сезонов",
            scWar < -20,
          );
          if (e.leads) A("unlead", "🏕️ Вернуться", "Уйти с передовой", false);
          else {
            const isChild = r && r.alive && age(r) < 16;
            const reg = S.regentId != null ? byId(S.regentId) : null;
            const canLead = r && r.alive && (!isChild || (reg && reg.alive));
            const leadTip = isChild
              ? reg && reg.alive
                ? `+3 к счёту/сез., риск ранения регента (${esc(reg.name)})`
                : "Малолетний правитель без регента не может вести войска"
              : "+3 к счёту/сез., риск для жизни";
            A("lead", "👑 Возглавить", leadTip, !canLead, "btn-d");
          }
        }
      } else {
        html += `<div class="hint ok" style="margin-top:6px">Их земли теперь часть вашей зоны добычи.</div>`;
        if (e.status !== "assimilated" && e.rel < 25)
          html += `<div class="hint warn" style="margin-top:4px">⚠ Низкая лояльность (${Math.round(e.rel)}) — возможен мятеж! Укрепляйте отношения дарами или держите сильное войско.</div>`;
        if (e.rel < 80)
          A(
            "gift",
            "🎁 Умиротворить",
            "−" + (10 + S.stage * 5) + " пищи · +8 к отношениям",
            foodUnits() < 10 + S.stage * 5,
          );
      }
      html += `<div class="ent-actions">${acts.join("")}</div>`;
    } else {
      html += `<p class="hint">Земли (${e.mx}:${e.my}) скрыты туманом неизвестности. Отправьте разведчиков, чтобы открыть дипломатию и торговлю.</p>
      <div class="ent-actions"><button class="btn btn-s btn-p" data-a="ent" data-id="${e.id}" data-do="scout">🧭 Разведать (${scoutCost()} пищи)</button></div>`;
    }
    return html + `</div>`;
  }

  let out = "";
  const sel = S.ui.selTile;
  if (sel) {
    const t = tileAt(sel.x, sel.y);
    if (t && !t.owned) {
      const tr = TERRAIN[t.terr];
      const nearWild = nearestEntToTile(t.x, t.y, true);
      const nearAny = nearWild || nearestEntToTile(t.x, t.y, false);
      let extra = "";
      if (nearWild) {
        extra = `<div class="ent-actions">
          <button class="btn btn-s btn-p" data-a="ent" data-id="${nearWild.id}" data-do="scout">🧭 Разведать ближайшее племя (${scoutCost()} пищи)</button>
          <button class="btn btn-s" data-a="selEnt" data-id="${nearWild.id}">❔ Перейти к метке (${nearWild.mx}:${nearWild.my})</button>
        </div>`;
      } else if (nearAny) {
        extra = `<div class="ent-actions"><button class="btn btn-s" data-a="selEnt" data-id="${nearAny.id}">🕊️ Ближайший народ: ${esc(nearAny.name)}</button></div>`;
      }
      out += `<div class="card" style="margin-bottom:10px"><div class="rec-head"><span class="ri">❔</span><b>Участок ${t.x}:${t.y}</b><span class="tag" style="margin-left:auto">${tr.i} ${tr.n}</span></div>
        <p class="hint">На самой клетке нет стоянки, но вы можете разведать ближайшее племя или выбрать народ из списка ниже.</p>${extra}</div>`;
    }
  }

  const stNames = {
    scouted: "Разведаны",
    trade: "Торговля",
    ally: "Союз",
    war: "ВОЙНА",
    vassal: "Вассал",
    conquered: "Покорены",
    assimilated: "Ассимилированы",
  };
  const stRank = {
    war: 0,
    ally: 1,
    trade: 2,
    scouted: 3,
    vassal: 4,
    conquered: 5,
    assimilated: 6,
  };
  const knownEnts = S.world.ents
    .filter((x) => x.status !== "wild")
    .sort(
      (a, b) =>
        (stRank[a.status] ?? 9) - (stRank[b.status] ?? 9) || b.rel - a.rel,
    );
  const wildEnts = S.world.ents
    .filter((x) => x.status === "wild")
    .sort(
      (a, b) =>
        Math.hypot(a.mx - S.map.cx, a.my - S.map.cy) -
        Math.hypot(b.mx - S.map.cx, b.my - S.map.cy),
    );
  const giftCost = 10 + S.stage * 5;
  const sCost = scoutCost();

  const pacOn = typeof isAutoOn === "function" && isAutoOn("autoPacify");
  const pacMin =
    S.autoCfg && S.autoCfg.autoPacifyMinFood != null
      ? S.autoCfg.autoPacifyMinFood
      : 50;
  out += `<div class="card"><div class="rec-head" style="flex-wrap:wrap"><span class="ri">🕊️</span>Дипломатические связи<span style="margin-left:auto;display:flex;align-items:center;gap:6px"><button class="btn btn-s ${pacOn ? "btn-p" : ""}" data-a="togglePacify" data-tip="Автоматически слать дары вассалам и покорённым при отн. < 30 (оставляя на складе минимум ${pacMin} 🍖)">🎁 Авто-дары: ${pacOn ? "ВКЛ" : "ВЫКЛ"}</button><button class="btn btn-s" data-a="autoMenu" title="Настроить порог запасов пищи">⚙️</button><span class="tag">${knownEnts.length}/${S.world.ents.length} изв.</span></span></div>`;
  if (!knownEnts.length) {
    out += `<p class="hint">Пока вы не знаете ни одного соседа. Нажмите на метку ❔ на карте или отправьте разведчиков в неизвестные земли ниже.</p>`;
  } else {
    out += `<div class="dip-list">${knownEnts
      .map((x) => {
        const subSt = ["conquered", "assimilated", "vassal"].includes(x.status);
        const col = entStatusColor(x.status);
        const sc = S.warScore[x.id] || 0;
        const assimCost = 30 + S.stage * 10;
        const canAssimPay = S.knowledge >= 15 || foodUnits() >= assimCost;
        const vr = vassalReq(x);
        const quickGift =
          (!subSt && x.status !== "war") || (subSt && x.rel < 80)
            ? `<button class="btn btn-s" data-a="ent" data-id="${x.id}" data-do="gift" ${foodUnits() < giftCost ? "disabled" : ""} data-tip="${subSt ? "Умиротворить" : "Дар"} (−${giftCost} пищи · +8 отн.)">🎁</button>`
            : "";
        const quickTrade =
          x.status === "scouted" && x.rel >= 0
            ? `<button class="btn btn-s" data-a="ent" data-id="${x.id}" data-do="trade" data-tip="Открыть торговлю">⚖️</button>`
            : "";
        const quickAlly =
          !subSt && x.status !== "war" && x.status !== "ally"
            ? `<button class="btn btn-s" data-a="ent" data-id="${x.id}" data-do="ally" ${x.rel < 50 ? "disabled" : ""} data-tip="Союз (нужны отн. ≥ 50)">🕊️</button>`
            : "";
        const quickVassal =
          !subSt && x.status !== "war"
            ? `<button class="btn btn-s btn-g" data-a="ent" data-id="${x.id}" data-do="vassal" ${x.rel < 20 ? "disabled" : ""} data-tip="Старшинство — вассал (отн. ≥ 20, престиж ≥ ${vr.need} [расход −${vr.cost} ⚜️] или мощь ≥ ${vr.minMil.toFixed(1)})">👑</button>`
            : "";
        const quickAssim =
          !subSt && x.status !== "war"
            ? `<button class="btn btn-s btn-g" data-a="ent" data-id="${x.id}" data-do="assimilate" ${x.rel < 60 || !canAssimPay ? "disabled" : ""} data-tip="Ассимилировать мирно (отн. ≥ 60, 15 📚 или ${assimCost} 🍖)">🤝</button>`
            : "";
        return `<div class="dip-row" style="border-left:3px solid ${col}">
          <div class="dip-meta">
            <div><b>${STAGES[Math.min(x.stage, 10)][2]} ${esc(x.name)}</b> <span class="tag" style="color:${col};border-color:${col}55">${stNames[x.status]}</span></div>
            <div class="hint">👥 ${fmt(x.pop)} · ⚔️ ${x.mil.toFixed(1)} · отн. <b class="${x.rel >= 20 ? "ok" : x.rel < 0 ? "bad" : ""}">${Math.round(x.rel)}</b>${subSt && x.status !== "assimilated" && x.rel < 25 ? ' <span class="warn" title="Опасность мятежа!">⚠️</span>' : ""}${x.status === "war" ? ` · <b class="${sc >= 0 ? "ok" : "bad"}">счёт ${Math.round(sc)}/100</b>` : ""} · ${x.mx}:${x.my}</div>
          </div>
          <div class="dip-btns">${quickGift}${quickTrade}${quickAlly}${quickVassal}${quickAssim}<button class="btn btn-s btn-p" data-a="selEnt" data-id="${x.id}">Открыть</button></div>
        </div>`;
      })
      .join("")}</div>`;
  }
  out += `</div>`;

  if (wildEnts.length) {
    out += `<div class="card" style="margin-top:10px"><div class="rec-head"><span class="ri">🧭</span>Неизвестные рубежи<span class="tag" style="margin-left:auto">${wildEnts.length}</span></div>
      <p class="hint" style="margin-bottom:8px">Эти земли скрыты туманом — названия и сила племён откроются только после разведки.</p>
      <div class="dip-list">${wildEnts
        .map((w) => {
          const wt = tileAt(w.mx, w.my);
          const tr = wt ? TERRAIN[wt.terr] : null;
          return `<div class="dip-row">
            <div class="dip-meta">
              <b>❔ Земли у ${w.mx}:${w.my}</b>
              <div class="hint">${tr ? tr.i + " " + tr.n : "дальние земли"} · дикое племя</div>
            </div>
            <div class="dip-btns">
              <button class="btn btn-s" data-a="selEnt" data-id="${w.id}" title="Показать на карте">👁️</button>
              <button class="btn btn-s btn-p" data-a="ent" data-id="${w.id}" data-do="scout" ${foodUnits() < sCost ? "disabled" : ""}>🧭 Разведать (${sCost} 🍖)</button>
            </div>
          </div>`;
        })
        .join("")}</div></div>`;
  }
  return out;
}

function ttxTable(map, defs, isFish) {
  const keys = Object.keys(map).filter((k) => defs[k]);
  if (!keys.length)
    return `<p class="hint">${isFish ? "Водоём пуст или отсутствует." : "Зверь в округе выбит."}</p>`;
  return `<table class="ttx"><tr><th>Вид</th><th>Особей</th><th>Мясо</th>${isFish ? "" : "<th>Шкура</th>"}<th>Шанс</th><th>Риск</th><th>Прирост/год</th></tr>
 ${keys
   .sort((a, b) => map[b] - map[a])
   .map((k) => {
     const d = defs[k];
     return `<tr data-tip="<b>${d.n}</b><br>${d.d}"><td>${d.i} ${d.n}</td><td>${Math.floor(map[k])}</td><td>${d.meat}</td>${isFish ? "" : `<td>${d.hide}</td>`}<td>${Math.round(d.diff * 100)}%</td><td>${Math.round((d.danger || 0) * 100)}%</td><td>+${Math.round(d.regen * 100)}%</td></tr>`;
   })
   .join("")}</table>`;
}

function tileInfoHtml() {
  const sel = S.ui.selTile;
  if (sel == null)
    return `<p class="hint" style="margin-top:10px">Выберите участок на карте, чтобы увидеть его запасы и особенности добычи.</p>`;
  const t = tileAt(sel.x, sel.y);
  if (!t) return "";
  const tr = TERRAIN[t.terr];
  const owner = t.owned
    ? "<span class='tag' style='color:var(--ok)'>ваши владения</span>"
    : "<span class='tag'>чужая земля</span>";
  const ent = entAtTile(t.x, t.y, false);
  let html = `<div class="card" style="margin-top:11px"><div class="rec-head"><span class="ri">${tr.i}</span>${tr.n} · ${t.x}:${t.y} ${owner}${t.river ? ' <span class="tag">река</span>' : ""}${t.lake ? ' <span class="tag">озеро</span>' : ""}</div>`;
  if (ent) {
    html += `<div class="hint" style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px">
      <span>${ent.status === "wild" ? "❔ Здесь замечено неизвестное племя." : `${STAGES[Math.min(ent.stage, 10)][2]} Здесь живёт народ <b>${esc(ent.name)}</b> (численность: ${fmt(ent.pop)}).`}</span>
      <button class="btn btn-s btn-p" data-a="openEntDip" data-id="${ent.id}">${ent.status === "wild" ? "🧭 Разведать / Дипломатия" : "🕊️ Дипломатия"}</button>
    </div>`;
  }
  html += `<div class="tile-grid">
  <div class="res-chip"><span class="ri">🌲</span>Деревья<b>${Math.floor(t.trees)}/${Math.floor(t.treesMax)}</b></div>
  <div class="res-chip"><span class="ri">🍓</span>Ягодники<b>${(t.berry != null ? t.berry : t.berryCap).toFixed(1)}/${t.berryCap.toFixed(1)}</b></div>
  <div class="res-chip"><span class="ri">🍃</span>Волокно<b>${(t.fiber != null ? t.fiber : t.fiberCap).toFixed(1)}/${t.fiberCap.toFixed(1)}</b></div>
  <div class="res-chip"><span class="ri">🌿</span>Травы<b>${(t.herb != null ? t.herb : t.herbCap).toFixed(1)}/${t.herbCap.toFixed(1)}</b></div></div>`;
  const mins = Object.keys(t.min).filter((k) => t.min[k] >= 1 && RES[k]);
  if (mins.length)
    html += `<div class="chain" style="margin-top:9px">${mins.map((k) => `<span class="chip">${RES[k][1]} ${RES[k][0]} ${fmt(t.min[k])}</span>`).join("")}</div>`;
  html += `<div class="sect" style="font-size:14px">🦌 Дичь и особенности охоты</div>${ttxTable(t.animals, ANIMALS, false)}`;
  html += `<div class="sect" style="font-size:14px">🐟 Рыба и особенности лова</div>${t.water ? ttxTable(t.fish, fishTable(), true) : '<p class="hint">Водоёма нет — ловить нечего.</p>'}`;
  return html + `</div>`;
}

function mapSubPanelHtml() {
  let html = "";
  if (S.ui.overlay === "diplomacy") {
    const stRank = {
      war: 0,
      ally: 1,
      trade: 2,
      scouted: 3,
      vassal: 4,
      conquered: 5,
      assimilated: 6,
    };
    const stIcon = {
      war: "⚔️",
      ally: "🕊️",
      trade: "⚖️",
      scouted: "🧭",
      vassal: "👑",
      conquered: "🏳️",
      assimilated: "🤝",
    };
    const knownEnts = S.world.ents
      .filter((e) => e.status !== "wild")
      .sort(
        (a, b) =>
          (stRank[a.status] ?? 9) - (stRank[b.status] ?? 9) || b.rel - a.rel,
      );
    const wildCount = S.world.ents.length - knownEnts.length;
    html += `<div class="region-chips">
      <button class="rchip ${S.ui.selEnt == null ? "sel" : ""}" data-a="clearEnt">📜 Все связи (${knownEnts.length}${wildCount ? ` · ❔ ${wildCount}` : ""})</button>
      ${knownEnts
        .map(
          (e) =>
            `<button class="rchip ${S.ui.selEnt === e.id ? "sel" : ""}" data-a="selEnt" data-id="${e.id}" style="border-color:${entStatusColor(e.status)}66">${stIcon[e.status] || ""} ${esc(e.name)} <span class="mono" style="opacity:.75">${Math.round(e.rel)}</span></button>`,
        )
        .join("")}
    </div>`;
    html += diplomacyCardHtml();
  } else {
    html += `<div id="tileInfo">${tileInfoHtml()}</div>`;
    html += `<div class="sect">🏞️ Прежние земли (${S.lands.length})</div>`;
    if (!S.lands.length)
      html += `<p class="hint">Пока это первая земля рода. При провозглашении нового строя вся она целиком войдёт в зону добычи.</p>`;
    else
      html += S.lands
        .slice()
        .reverse()
        .map(
          (l) =>
            `<div class="land-row"><b>${esc(l.name)}</b><span class="hint">${l.area} уч. · строй ${l.stage}</span><span class="chip">🌲 ${fmt(l.trees)}</span><span class="chip">🦌 ${fmt(animalSum(l))}</span><span class="chip ${l.water ? "" : "lack"}">🐟 ${l.water ? fmt(fishSum(l)) : "—"}</span></div>`,
        )
        .join("");
  }
  return html;
}

function renderMapSubPanel() {
  const sub = $("mapSubPanel");
  if (sub) sub.innerHTML = mapSubPanelHtml();
}

function renderTileInfo() {
  renderMapSubPanel();
}

const mapOwnedCount = () =>
  S && S.map && Array.isArray(S.map.tiles)
    ? S.map.tiles.filter((t) => t.owned).length
    : 0;
function viewMap() {
  const m = S.map;
  return `<div id="mapHeader">${mapHeaderHtml()}</div>
 <div class="map-toolbar">${OVERLAYS.map(([k, n]) => `<button class="ov-chip ${S.ui.overlay === k ? "sel" : ""}" data-a="overlay" data-id="${k}">${n}</button>`).join("")}
 <button class="ov-chip ${S.ui.mv.center !== false ? "sel" : ""}" id="mapCenterBtn" data-a="mapCenter" style="margin-left:auto" data-tip="При включении приближение, отдаление и обзор удерживают центр на вашем поселении">Центр: ${S.ui.mv.center !== false ? "вкл" : "выкл"}</button></div>
 <div class="map-shell"><canvas id="mapCanvas"></canvas>
  <div class="map-zoom"><button data-a="zoom" data-id="in" aria-label="Приблизить">+</button><button data-a="zoom" data-id="out" aria-label="Отдалить">−</button><button data-a="zoom" data-id="fit" aria-label="Вписать">⤢</button></div>
  <div class="map-scale" id="mapScale">${mapScaleLabel(m.stage)} · под контролем ${mapOwnedCount()}/${m.size * m.size}</div>
 </div>
 <div class="map-legend">${
   S.ui.overlay === "diplomacy"
     ? `<span><i style="background:var(--acc1)"></i>👑 вы</span><span><i style="background:#8a7f72"></i>❔ неизвестны</span><span><i style="background:#ffc24d"></i>🧭 разведаны</span><span><i style="background:#59c8ff"></i>⚖️ торговля</span><span><i style="background:#8fd6a0"></i>🕊️ союз</span><span><i style="background:#6fd66f"></i>🤝 подчинены</span><span><i style="background:#ff5c5c"></i>⚔️ война</span>`
     : `${Object.keys(TERRAIN)
         .filter((k) =>
           m.space
             ? ["void", "planet", "asteroid", "gas", "star", "water"].includes(
                 k,
               )
             : [
                 "water",
                 "forest",
                 "grass",
                 "hill",
                 "mount",
                 "marsh",
                 "sand",
               ].includes(k),
         )
         .map(
           (k) =>
             `<span><i style="background:${TERRAIN[k].c}"></i>${TERRAIN[k].i} ${TERRAIN[k].n}</span>`,
         )
         .join(
           "",
         )}<span><i style="background:var(--acc1)"></i>👑 ваше</span><span><i style="background:var(--bad)"></i>⚔️ война</span>`
 }</div>
 <div id="mapSubPanel">${mapSubPanelHtml()}</div>`;
}

let mapDrag = null;
function mapEntAt(px, py) {
  const g = mapGeom();
  if (!g || !S || !S.world) return null;
  const r = Math.max(10, Math.min(18, g.cs * 0.55));
  let best = null,
    bestD = Infinity;
  S.world.ents.forEach((e) => {
    const ex = g.ox + (e.mx + 0.5) * g.cs,
      ey = g.oy + (e.my + 0.5) * g.cs;
    const d = Math.hypot(px - ex, py - ey);
    if (d <= r && d < bestD) {
      best = e;
      bestD = d;
    }
  });
  return best;
}

function bindMapCanvas() {
  const cv = $("mapCanvas");
  if (!cv || cv.dataset.bound) return;
  cv.dataset.bound = "1";
  const pos = (e) => {
    const r = cv.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  cv.addEventListener("pointerdown", (e) => {
    mapAnim.active = false;
    cv.setPointerCapture(e.pointerId);
    mapDrag = { ...pos(e), moved: 0 };
    cv.classList.add("drag");
  });
  cv.addEventListener("pointermove", (e) => {
    const p = pos(e);
    if (mapDrag) {
      const dx = p.x - mapDrag.x,
        dy = p.y - mapDrag.y;
      mapDrag.moved += Math.abs(dx) + Math.abs(dy);
      if (mapDrag.moved >= 6 && S.ui.mv.center !== false) {
        S.ui.mv.center = false;
        const btn = $("mapCenterBtn");
        if (btn) {
          btn.classList.remove("sel");
          btn.textContent = "Центр: выкл";
        }
      }
      S.ui.mv.ox += dx;
      S.ui.mv.oy += dy;
      mapDrag.x = p.x;
      mapDrag.y = p.y;
      drawMap();
      return;
    }
    const ent = mapEntAt(p.x, p.y);
    const t = mapTileAt(p.x, p.y);
    if (ent) {
      if (ent.status === "wild") {
        showTipAt(
          e.clientX,
          e.clientY,
          `<b>❔ Неизвестный участок / племя</b><br><span class="dim">клик — разведать земли</span>`,
        );
      } else {
        showTipAt(
          e.clientX,
          e.clientY,
          `<b>${STAGES[Math.min(ent.stage, 10)][2]} ${esc(ent.name)}</b><br>Народ: ${fmt(ent.pop)} · отн. ${Math.round(ent.rel)}<br><span class="dim">клик — дипломатия</span>`,
        );
      }
      return;
    }
    if (t) {
      const tr = TERRAIN[t.terr];
      if (S.ui.overlay === "diplomacy" && !t.owned) {
        const inf = entAtTile(t.x, t.y, true);
        showTipAt(
          e.clientX,
          e.clientY,
          inf
            ? `<b>${STAGES[Math.min(inf.stage, 10)][2]} Владения «${esc(inf.name)}»</b><br><span class="dim">клик — дипломатия</span>`
            : `<b>❔ Неизвестные земли</b> (${tr.i} ${tr.n})<br><span class="dim">клик — осмотреть / разведать</span>`,
        );
      } else {
        showTipAt(
          e.clientX,
          e.clientY,
          `<b>${tr.i} ${tr.n}</b> ${t.owned ? "· ваше" : "· чужое"}<br>🌲 ${Math.floor(t.trees)} · 🦌 ${Math.floor(animalSum(t))} · 🐟 ${t.water ? Math.floor(fishSum(t)) : "—"}<br><span class="dim">клик — подробности</span>`,
        );
      }
    } else hideTip();
  });
  cv.addEventListener("pointerup", (e) => {
    cv.classList.remove("drag");
    if (mapDrag && mapDrag.moved < 6) {
      const p = pos(e);
      const entHit = mapEntAt(p.x, p.y);
      const t = mapTileAt(p.x, p.y);
      if (S.ui.overlay === "diplomacy") {
        if (entHit) {
          S.ui.selEnt = entHit.id;
          S.ui.selTile = { x: entHit.mx, y: entHit.my };
        } else if (t) {
          S.ui.selTile = { x: t.x, y: t.y };
          const ent = entAtTile(t.x, t.y, true);
          S.ui.selEnt = ent ? ent.id : null;
        }
        renderMapSubPanel();
        drawMap();
        SFX.click();
      } else if (t) {
        S.ui.selTile = { x: t.x, y: t.y };
        const ent = entHit || entAtTile(t.x, t.y, false);
        if (ent) S.ui.selEnt = ent.id;
        renderMapSubPanel();
        drawMap();
        SFX.click();
      }
    }
    mapDrag = null;
  });
  cv.addEventListener("pointerleave", () => {
    hideTip();
    if (mapDrag) {
      mapDrag = null;
      cv.classList.remove("drag");
    }
  });
  cv.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      e.stopPropagation();
      hideTip();
      const p = pos(e);
      const factor = Math.exp(-clamp(e.deltaY, -180, 180) * 0.0014);
      zoomMap(factor, p.x, p.y);
    },
    { passive: false },
  );
}

let mapAnim = { active: false, tz: 1, tox: 0, toy: 0, raf: 0 };

function centerOffsetFor(z) {
  const cv = $("mapCanvas");
  if (!cv || !S || !S.map) return { ox: 0, oy: 0 };
  const w = cv.clientWidth || 600,
    h = cv.clientHeight || 420,
    m = S.map;
  const cs = (Math.min(w, h) / m.size) * z;
  return {
    ox: (m.size / 2 - (m.cx + 0.5)) * cs,
    oy: (m.size / 2 - (m.cy + 0.5)) * cs,
  };
}

function animateMapTo(tz, tox, toy) {
  mapAnim.tz = tz;
  mapAnim.tox = tox;
  mapAnim.toy = toy;
  mapAnim.active = true;
  if (mapAnim.raf) return;
  const step = () => {
    mapAnim.raf = 0;
    if (!mapAnim.active || !S || !S.ui || !S.ui.mv || S.ui.tab !== "map") {
      mapAnim.active = false;
      return;
    }
    const v = S.ui.mv;
    const dz = mapAnim.tz - v.z,
      dx = mapAnim.tox - v.ox,
      dy = mapAnim.toy - v.oy;
    if (Math.abs(dz) < 0.002 && Math.abs(dx) < 0.3 && Math.abs(dy) < 0.3) {
      v.z = mapAnim.tz;
      v.ox = mapAnim.tox;
      v.oy = mapAnim.toy;
      mapAnim.active = false;
      drawMap();
      return;
    }
    v.z += dz * 0.28;
    v.ox += dx * 0.28;
    v.oy += dy * 0.28;
    drawMap();
    mapAnim.raf = requestAnimationFrame(step);
  };
  mapAnim.raf = requestAnimationFrame(step);
}

function mapGeom() {
  const cv = $("mapCanvas");
  if (!cv) return null;
  const w = cv.clientWidth,
    h = cv.clientHeight,
    m = S.map,
    v = S.ui.mv;
  const base = Math.min(w, h) / m.size;
  const cs = base * v.z;
  const ox = (w - cs * m.size) / 2 + v.ox,
    oy = (h - cs * m.size) / 2 + v.oy;
  return { w, h, cs, ox, oy };
}

function mapTileAt(px, py) {
  const g = mapGeom();
  if (!g) return null;
  const x = Math.floor((px - g.ox) / g.cs),
    y = Math.floor((py - g.oy) / g.cs);
  return tileAt(x, y);
}

function zoomMap(f, px, py) {
  const g = mapGeom();
  if (!g) return;
  const v = S.ui.mv;
  const curZ = mapAnim.active ? mapAnim.tz : v.z;
  const curOx = mapAnim.active ? mapAnim.tox : v.ox;
  const curOy = mapAnim.active ? mapAnim.toy : v.oy;
  const nz = clamp(curZ * f, 0.6, 6);
  let targetOx = curOx,
    targetOy = curOy;
  if (v.center !== false) {
    const co = centerOffsetFor(nz);
    targetOx = co.ox;
    targetOy = co.oy;
  } else if (px != null) {
    const base = Math.min(g.w, g.h) / S.map.size;
    const cs1 = base * curZ;
    const ox1 = (g.w - cs1 * S.map.size) / 2 + curOx;
    const oy1 = (g.h - cs1 * S.map.size) / 2 + curOy;
    const wx = (px - ox1) / cs1,
      wy = (py - oy1) / cs1;
    const cs2 = base * nz;
    const ox2 = (g.w - cs2 * S.map.size) / 2,
      oy2 = (g.h - cs2 * S.map.size) / 2;
    targetOx = px - (ox2 + wx * cs2);
    targetOy = py - (oy2 + wy * cs2);
  }
  animateMapTo(nz, targetOx, targetOy);
}

function drawMap() {
  const cv = $("mapCanvas");
  if (!cv || !S || !S.map) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = cv.clientWidth || 600,
    h = cv.clientHeight || 420;
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(h * dpr);
  }
  const ctx = cv.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const g = mapGeom();
  if (!g) return;
  ctx.clearRect(0, 0, w, h);
  const cs = getComputedStyle(document.body),
    acc = cs.getPropertyValue("--acc1").trim() || "#ff9d45",
    acc2 = cs.getPropertyValue("--acc2").trim() || "#ff5c33";
  const m = S.map,
    ov = S.ui.overlay,
    dip = ov === "diplomacy";
  const maxTrees = Math.max(1, ...m.tiles.map((t) => t.treesMax));

  for (let i = 0; i < m.tiles.length; i++) {
    const t = m.tiles[i],
      x = g.ox + t.x * g.cs,
      y = g.oy + t.y * g.cs;
    if (x + g.cs < 0 || y + g.cs < 0 || x > w || y > h) continue;
    const tr = TERRAIN[t.terr];
    ctx.fillStyle = tr.c;
    ctx.globalAlpha = t.owned ? 1 : dip ? 0.36 : 0.5;
    ctx.fillRect(x, y, g.cs + 0.5, g.cs + 0.5);
    ctx.globalAlpha = 1;

    if (dip && !t.owned) {
      const inf = entAtTile(t.x, t.y, true);
      if (inf) {
        ctx.fillStyle = entStatusColor(inf.status);
        ctx.globalAlpha = 0.24;
        ctx.fillRect(x, y, g.cs + 0.5, g.cs + 0.5);
        ctx.globalAlpha = 0.65;
        ctx.strokeStyle = entStatusColor(inf.status);
        ctx.lineWidth = 1;
        ctx.strokeRect(x + 0.5, y + 0.5, g.cs - 1, g.cs - 1);
        ctx.globalAlpha = 1;
      }
    }

    let heat = 0,
      col = null;
    if (ov === "trees" && t.treesMax > 0) {
      heat = t.trees / maxTrees;
      col = "#7ef07e";
    } else if (ov === "animals") {
      heat = clamp(animalSum(t) / 70, 0, 1);
      col = "#ffc24d";
    } else if (ov === "fish" && t.water) {
      heat = clamp(fishSum(t) / 500, 0, 1);
      col = "#7de8ff";
    } else if (ov === "min") {
      heat = clamp(
        Object.values(t.min).reduce((s, v) => s + v, 0) / 1600,
        0,
        1,
      );
      col = "#e8a13c";
    }
    if (col && heat > 0.02) {
      ctx.fillStyle = col;
      ctx.globalAlpha = 0.12 + heat * 0.55;
      ctx.fillRect(x, y, g.cs + 0.5, g.cs + 0.5);
      ctx.globalAlpha = 1;
    }
    if (t.owned) {
      ctx.strokeStyle = acc;
      ctx.globalAlpha = dip ? 0.75 : 0.55;
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, y + 0.5, g.cs - 1, g.cs - 1);
      ctx.globalAlpha = 1;
    }
    if (g.cs > 13 && t.water && (t.river || t.lake)) {
      ctx.fillStyle = "rgba(255,255,255,.5)";
      ctx.font = `${Math.min(11, g.cs * 0.5)}px serif`;
      ctx.textAlign = "center";
      ctx.fillText(t.river ? "〰" : "◍", x + g.cs / 2, y + g.cs * 0.68);
    }
  }

  const cx = g.ox + (m.cx + 0.5) * g.cs,
    cy = g.oy + (m.cy + 0.5) * g.cs;

  S.world.ents.forEach((e) => {
    const sub = ["conquered", "assimilated", "vassal"].includes(e.status);
    if (!dip && e.status !== "war") return;
    if (!["trade", "ally", "war"].includes(e.status) && !sub) return;
    const x = g.ox + (e.mx + 0.5) * g.cs,
      y = g.oy + (e.my + 0.5) * g.cs;
    ctx.save();
    ctx.beginPath();
    ctx.setLineDash(sub ? [] : [5, 5]);
    ctx.moveTo(cx, cy);
    ctx.lineTo(x, y);
    ctx.strokeStyle = entStatusColor(e.status);
    ctx.globalAlpha = e.status === "war" ? 0.75 : 0.55;
    ctx.lineWidth = e.status === "war" ? 2 : 1.5;
    ctx.stroke();
    ctx.restore();
  });

  S.world.ents.forEach((e) => {
    const x = g.ox + (e.mx + 0.5) * g.cs,
      y = g.oy + (e.my + 0.5) * g.cs;
    if (x < -20 || y < -20 || x > w + 20 || y > h + 20) return;
    const col = entStatusColor(e.status);
    const r = Math.max(dip ? 7 : 5, Math.min(14, g.cs * (dip ? 0.48 : 0.42)));
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 7);
    ctx.fillStyle = "rgba(8,5,3,.86)";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = col;
    ctx.stroke();
    if (e.status === "war" || (dip && e.status === "wild")) {
      const pulse =
        (Math.sin(performance.now() / (e.status === "war" ? 300 : 650)) + 1) /
        2;
      ctx.beginPath();
      ctx.arc(x, y, r + 3 + pulse * 4, 0, 7);
      ctx.strokeStyle =
        e.status === "war"
          ? `rgba(255,92,92,${0.55 - pulse * 0.35})`
          : `rgba(255,194,77,${0.45 - pulse * 0.25})`;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    if (g.cs > 10) {
      ctx.fillStyle = "#f2e9dc";
      ctx.font = `${Math.min(12, r * 1.2)}px serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(
        e.status === "wild" ? "❔" : STAGES[Math.min(e.stage, 10)][2],
        x,
        y + 0.5,
      );
    }
    if (dip && g.cs > 24 && e.status !== "wild") {
      ctx.fillStyle = "#f2e9dc";
      ctx.font = "10px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(e.name.slice(0, 14), x, y + r + 11);
    }
    if (S.ui.selEnt === e.id) {
      ctx.beginPath();
      ctx.arc(x, y, r + 6, 0, 7);
      ctx.strokeStyle = acc2;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  });

  const pr = Math.max(8, Math.min(16, g.cs * 0.6));
  const pulse = (Math.sin(performance.now() / 700) + 1) / 2;
  ctx.beginPath();
  ctx.arc(cx, cy, pr + 4 + pulse * 5, 0, 7);
  ctx.strokeStyle = "rgba(255,157,69," + (0.45 - pulse * 0.3) + ")";
  ctx.lineWidth = 2;
  ctx.stroke();
  const grd = ctx.createRadialGradient(cx, cy, 1, cx, cy, pr);
  grd.addColorStop(0, acc);
  grd.addColorStop(1, acc2);
  ctx.beginPath();
  ctx.arc(cx, cy, pr, 0, 7);
  ctx.fillStyle = grd;
  ctx.fill();
  ctx.fillStyle = "#1a1006";
  ctx.font = `${Math.min(15, pr * 1.1)}px serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("👑", cx, cy + 1);

  if (S.ui.selTile) {
    const t = tileAt(S.ui.selTile.x, S.ui.selTile.y);
    if (t) {
      ctx.strokeStyle = acc2;
      ctx.lineWidth = 2.5;
      ctx.strokeRect(
        g.ox + t.x * g.cs + 1,
        g.oy + t.y * g.cs + 1,
        g.cs - 2,
        g.cs - 2,
      );
    }
  }
  ctx.textBaseline = "alphabetic";
  const ms = $("mapScale");
  if (ms)
    ms.textContent = `${mapScaleLabel(m.stage)} · ${Math.round((S.ui.mv.z || 1) * 100)}% · под контролем ${mapOwnedCount()}/${m.size * m.size}`;
}

function showTipAt(cx, cy, html) {
  if (typeof getPref === "function" && getPref("tipMode") === "off") {
    hideTip();
    return;
  }
  cancelShowTip();
  resetTipLock();
  const tip = $("tip");
  tip.classList.remove("has-wiki");
  tip.innerHTML = html;
  tip.style.display = "block";
  let x = clamp(cx + 14, 8, window.innerWidth - 300),
    y = cy + 16;
  if (y + 110 > window.innerHeight) y = cy - tip.offsetHeight - 10;
  tip.style.left = x + "px";
  tip.style.top = Math.max(8, y) + "px";
}

/* ---------- НАРОД ---------- */
function evoChip(p, sk) {
  const ev = SKILLS[sk][2];
  if (!ev) return "";
  const et = SKILLS[sk][3];
  if (!has(et)) {
    const t = TECHS.find((x) => x[0] === et);
    return `<span class="hint" data-tip="Эволюция: ${EVOLVE_LVL}-й уровень и знание «${t ? t[1] : ""}»">🧬 🔒 ${lvl(p, sk)}/${EVOLVE_LVL}</span>`;
  }
  if (p.sk[ev] != null || lvl(p, sk) >= EVOLVE_LVL) return "";
  return `<span class="hint" data-tip="До эволюции в «${SKILLS[ev][0]}»">🧬 ${Math.min(lvl(p, sk), EVOLVE_LVL)}/${EVOLVE_LVL}</span>`;
}
function jobEstimate(j, w) {
  const ready = jobReady(j);
  if (!ready.ok) return `<span class="bad">${ready.why}</span>`;
  const power = w.count * skillMult(w.avg) * toolMult(j),
    s = S.tick % 4;
  if (j === "hunt") {
    const att = Math.round(w.count * skillMult(w.avg));
    const avgMeat =
      Object.keys(ANIMALS).reduce(
        (a, k) => a + ANIMALS[k].meat * ANIMALS[k].diff,
        0,
      ) / Object.keys(ANIMALS).length;
    return `≈${(att * avgMeat * toolMult(j)).toFixed(1)} 🍖 · попыток: ${att} · зверь: ${fmt(T.animalTotal)}`;
  }
  if (j === "fish") {
    const att = Math.round(w.count * 3 * skillMult(w.avg));
    return `≈${(att * 2.3 * 0.7 * toolMult(j)).toFixed(1)} 🍖 · попыток: ${att} · рыба: ${fmt(T.fishTotal)}`;
  }
  if (j === "wood")
    return `≈${power.toFixed(1)} дер. → ${(power * 3).toFixed(1)} 🌲 + ${(power * 2).toFixed(1)} 🥢 · лес: ${fmt(T.trees)}`;
  if (j === "forester")
    return `+${(power * 3 * (1 + bcount("nursery"))).toFixed(1)} 🌱 посажено`;
  if (j === "fishfarmer")
    return `+${(power * 4 * (1 + bcount("fishpond"))).toFixed(1)} 🐠 зарыблено`;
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
    return `≈${Math.min(y.berries * power, availB).toFixed(1)} 🍓 + ${Math.min(y.fiber * power, availF).toFixed(1)} 🍃 (запас: ${fmt(availB)}/${fmt(T.berryCap)})`;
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
  if (j === "healer") {
    const perPat = Math.min(8, (has("medicine") ? 4 : 2) * skillMult(w.avg));
    out =
      w.count > 0
        ? `🌿 до ${w.count * 2} ран. (+${perPat.toFixed(1)} ❤️, 0.5🌿)`
        : `🌿 +${perPat.toFixed(1)} ❤️/ран. (0.5🌿)`;
  }
  if (j === "herder") out += " · возврат зверя в угодья";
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
  const idleSum = idle.abstractFree + idle.namedIdle;
  const house = popTotal(),
    cap = housingCap();
  const houseBadge =
    house > cap
      ? `<span class="tag bad" style="margin-left:auto;font-size:11.5px" data-tip="Людей больше, чем мест в хижинах. Это снижает согласие (−${Math.min(32, 10 + Math.round(((house - cap) / Math.max(1, cap)) * 20))} ⚖️) и останавливает рождение детей!">⚠️ Жильё: <b>${fmt(house)}/${fmt(cap)}</b> (тесно!)</span>`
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
 <p class="hint">Добыча: база 100% и <b>+5% за уровень</b> навыка. Дети наследуют от 0 до 50% опыта. Ребёнок-ученик получает 30% опыта учителя, а наставник старше 70 лет отдаёт 50%. Эволюция профессии — на ${EVOLVE_LVL}-м уровне.</p>
 <div class="ppl-bar">
  <button class="btn btn-s" data-a="distribute" data-tip="Сбросить и оптимально перераспределить всех свободных и безымянных работников">🧭 Распределить разумно</button>
  <button class="btn btn-s ${idleSum > 0 ? "btn-p" : ""}" data-a="assignIdle" ${idleSum === 0 ? "disabled" : ""} data-tip="Направить только свободных людей, не трогая текущие назначения">⚡ Занять свободных${idleSum > 0 ? " (" + fmt(idleSum) + ")" : ""}</button>
  <button class="btn btn-s" data-a="clearJobs" ${assignedAb === 0 ? "disabled" : ""} data-tip="Освободить всех безымянных работников для ручной перестановки">↩️ Освободить</button>
  ${quickHutBtn}
  <span class="seg" title="Шаг кнопок − / + для профессий">${[1, 5, 10, 50].map((v) => `<button data-a="jobStep" data-id="${v}" class="${step === v ? "sel" : ""}">${v}×</button>`).join("")}</span>
  <span class="ppl-idle ${idleSum > 0 ? "warn" : "ok"}">${idleSum > 0 ? `💤 Свободно: <b>${fmt(idle.abstractFree)}</b> рук${idle.namedIdle ? ` + <b>${idle.namedIdle}</b> имен.` : ""}` : "✓ Все при деле"}</span>
 </div>`;
  for (const j of unlockedJobs) {
    const def = JOBS[j],
      w = workersOf(j),
      ready = jobReadyMap.get(j);
    const mentors = aliveList.filter((p) => p.job === j && age(p) >= 70).length;
    html += `<div class="job-row ${ready.ok ? "" : "blocked"} ${(S.jobs[j] || 0) > 0 ? "active" : ""}" data-tip="<b>${def.n}</b><br>${def.note || ""}<br>Навык: ${SKILLS[def.sk][0]}" data-wiki="jobs:${j}"><span class="ji">${def.i}</span><span class="job-name">${def.n}</span><span class="job-out">${jobEstimate(j, w)}</span>
  ${w.named.length ? `<span class="hint" data-tip="${w.named.map((p) => esc(p.name) + " (ур. " + jlvl(p, j) + ")").join(", ")}">👤${w.named.length}</span>` : ""}
  ${mentors ? `<span class="hint ok" data-tip="Наставники старше 70 лет отдают 50% опыта">🕯️${mentors}</span>` : ""}
  <span class="stepper"><button data-a="jobMinus" data-id="${j}" ${(S.jobs[j] || 0) <= 0 ? "disabled" : ""}>−</button><b>${fmt(S.jobs[j] || 0)}</b><button data-a="jobPlus" data-id="${j}" ${idle.abstractFree <= 0 || !ready.ok ? "disabled" : ""}>+</button></span></div>`;
  }
  const unnamedTot = S.demo.a + S.demo.c + S.demo.e;
  if (unnamedTot > 0) {
    const activeJobs = Object.keys(S.jobs)
      .filter((j) => S.jobs[j] > 0 && JOBS[j])
      .sort((a, b) => S.jobs[b] - S.jobs[a]);
    html += `<div class="card demo-card">
      <div class="rec-head"><span class="ri">👥</span>Безымянные жители · ${fmt(unnamedTot)} душ <span class="tag" style="margin-left:auto">навык эпохи: ур. ${eraAvg()} (+${eraAvg() * 5}%)</span></div>
      <div class="tile-grid" style="margin-top:6px">
        <div class="res-chip"><span class="ri">👷</span>Взрослые (занято/своб.)<b>${fmt(assignedAb)}/${fmt(idle.abstractFree)}</b></div>
        <div class="res-chip"><span class="ri">👶</span>Дети<b>${fmt(S.demo.c)}</b></div>
        <div class="res-chip"><span class="ri">🕯️</span>Старейшины<b>${fmt(S.demo.e)}</b></div>
      </div>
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
  html += `<div class="sect">👥 Именованные жители</div><div class="grid-cards">`;
  aliveList
    .slice()
    .sort((a, b) => (b.id === S.rulerId ? 1 : 0) - (a.id === S.rulerId ? 1 : 0))
    .forEach((p) => {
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
      const jobOpts = unlockedJobs
        .map((j) => {
          const r = jobReadyMap.get(j);
          return `<option value="${j}" ${p.job === j ? "selected" : ""} ${r.ok || p.job === j ? "" : "disabled"}>${JOBS[j].n}${r.ok ? "" : " (" + r.why.replace(/^[^ ]+ /, "") + ")"}</option>`;
        })
        .join("");
      let evo = "";
      for (const sk in SKILLS) {
        const ev = SKILLS[sk][2],
          et = SKILLS[sk][3];
        if (
          ev &&
          et &&
          has(et) &&
          p.sk[ev] == null &&
          lvl(p, sk) >= EVOLVE_LVL
        ) {
          evo = `<button class="btn btn-g btn-s" data-a="evolve" data-id="${p.id}" data-sk="${sk}" style="margin-top:7px">🧬 ${SKILLS[sk][0]} → ${SKILLS[ev][0]}</button>`;
          break;
        }
      }
      const sp = p.spouse != null ? pMap.get(p.spouse) : null;
      html += `<div class="person-card"><div class="p-head"><div class="p-ava">${esc(p.name[0])}</div><div><b>${isR ? "👑 " : p.sex === "m" ? "♂ " : "♀ "}${esc(p.name)}</b><div class="hint">${a} лет ${a >= 70 ? "· наставник" : a < 12 ? "· ребёнок" : ""} ${dyn ? `· <span style="color:${dyn.color}">${dyn.name}</span>` : ""}</div></div></div>
  ${p.inheritShare != null && a < 16 ? `<div class="hint">🧬 наследие ${Math.round(p.inheritShare * 100)}%</div>` : ""}
  ${sp && sp.alive ? `<div class="hint">💞 ${esc(sp.name)}</div>` : ""}
  ${top.map((sk) => `<div class="skillbar"><span data-tip="Опыт ${Math.round(p.sk[sk])} · +${lvl(p, sk) * 5}% к добыче" data-wiki="skills:${sk}">${SKILLS[sk][1]} ${SKILLS[sk][0]}</span><span class="meter"><i style="width:${clamp((lvl(p, sk) / EVOLVE_LVL) * 100, 0, 100)}%"></i></span><b>${lvl(p, sk)}</b>${evoChip(p, sk)}</div>`).join("") || `<div class="hint">Навыки ещё спят</div>`}
  <div class="traits">${p.traits.map((t) => `<span class="chip" data-tip="${TRAITS[t][1]}" data-wiki="traits:${t}">${TRAITS[t][0]}</span>`).join("")}
  ${p.apprenticeOf != null ? `<span class="chip inf" data-tip="30% опыта учителя идёт ребёнку">🎓 ${esc(p.mentorName || "")}</span>` : ""}
  ${p.childApprentice != null ? `<span class="chip warn" data-tip="Учитель копит опыт на 30% медленнее">🧒 ученик</span>` : ""}
  ${a >= 70 && p.job ? `<span class="chip ok">🕯️ наставник</span>` : ""}
  ${p.leftRod ? `<span class="chip">🌿 свой род</span>` : ""}</div>
  ${isR ? `<div class="hint gold" style="margin-top:7px">Правит родом</div>` : a >= 12 && a < 70 ? `<select data-ch="job" data-id="${p.id}" style="margin-top:7px"><option value="">— без дела —</option>${jobOpts}</select>` : ""}
  ${evo}${p.health < 50 ? `<div class="hint bad" style="margin-top:5px">❤️ ${Math.round(p.health)} — ${p.sex === "f" ? "слаба" : "слаб"}</div>` : ""}</div>`;
    });
  html += `</div>`;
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
  let html = `<div class="sect" style="margin-top:0">⚒️ Мастерская <button class="wiki-q" data-wl="resources:cat_tool" title="Об инструментах и ремёслах">?</button></div><p class="hint">Каждый предмет собирается из отдельных компонентов. Автоматическое производство работает при наличии нужной постройки.</p>`;
  cats.forEach((cat) => {
    const rs = RECIPES.filter((r) => {
      if (r.cat !== cat) return false;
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
        autoOk = r.auto && bcount(r.auto) > 0,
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
      html += `<div class="rec-card ${un ? "" : "locked"}" data-tip="<b>${out[0]}</b><br>${r.d}<br><i>${out[5]}</i>${capTip}" data-wiki="resources:${r.o}"><div class="rec-head"><span class="ri">${out[1]}</span>${out[0]}${r.q > 1 ? ` <span class="tag">×${r.q}</span>` : ""}${stockBadge}</div>
   <div class="chain">${resChips(r.in)}<span class="arr">→</span><span class="chip">${out[1]} ${r.q}</span></div>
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
     const n5 = Math.min(5, Math.ceil(remain / r.q));
     const n5Label = n5 < 5 ? `+${n5} (макс)` : "×5";
     return `<div class="rec-actions"><button class="btn btn-s ${afford ? "btn-p" : ""}" data-a="craft" data-id="${r.o}" data-n="1" ${afford ? "" : "disabled"}>Создать</button>${n5 > 1 ? `<button class="btn btn-s" data-a="craft" data-id="${r.o}" data-n="${n5}" ${afford ? "" : "disabled"}>${n5Label}</button>` : ""}${craftPlan ? `<button class="btn btn-s btn-g" data-a="quickCraftCost" data-kind="rec" data-id="${r.o}" data-tip="Создать недостающие компоненты: ${esc(craftSpendStr(craftPlan.netSpent))}">⚒️ Докрафтить</button>` : ""}
   ${r.auto ? `<label class="auto-t"><input type="checkbox" data-ch="auto" data-id="${r.o}" ${S.auto[r.o] ? "checked" : ""} ${autoOk ? "" : "disabled"}> авто${typeof isAutoOn === "function" && isAutoOn("craftLimits") ? ` (до ${getAutoLimit(r.o)})` : ""}</label>` : ""}</div>`;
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
      rate = Math.max(0.1, S.trend.kn || 0.1),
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
    <span class="mono hint">${fmt(Math.round(prog))}/${fmt(t[3])} · ≈${Math.ceil(left)} сез.${q.length ? ` (цепочка ≈${Math.ceil(totalNeed / rate)} сез.)` : ""}</span>
    <button class="btn btn-s" data-a="pour" ${S.knowledge < 1 ? "disabled" : ""}>⚡ Ускорить (${fmt(S.knowledge)} 📚)</button>
   </div>`;
    if (q.length) {
      html += `<div class="tech-queue"><div class="tq-head"><span class="hint">🔗 Очередь исследований (${q.length}):</span>${q.length > 1 ? `<button class="tq-clear" data-a="clearTechQueue">Очистить</button>` : ""}</div>`;
      q.forEach((qid, idx) => {
        const qt = TECHS.find((x) => x[0] === qid);
        if (!qt) return;
        const prevId = idx === 0 ? S.research : q[idx - 1];
        const canUp = idx === 0 ? !qt[4] || has(qt[4]) : qt[4] !== prevId;
        const nextId = q[idx + 1],
          nt = nextId ? TECHS.find((x) => x[0] === nextId) : null;
        const canDown = idx < q.length - 1 && (!nt || nt[4] !== qid);
        html += `<div class="tq-item"><span class="tq-num">${idx + 1}</span><span class="tq-name">${qt[1]}</span><span class="mono hint">📚 ${fmt(qt[3])}</span>
     <span class="tq-btns"><button class="tq-btn" data-a="moveQueueTech" data-id="${qid}" data-dir="-1" ${canUp ? "" : "disabled"} title="Выше в очереди">▲</button><button class="tq-btn" data-a="moveQueueTech" data-id="${qid}" data-dir="1" ${canDown ? "" : "disabled"} title="Ниже в очереди">▼</button><button class="tq-btn" data-a="unqueueTech" data-id="${qid}" title="Убрать из очереди">✕</button></span></div>`;
      });
      html += `</div>`;
    }
    html += `</div>`;
  } else
    html += `<p class="hint" style="margin-top:8px">Исследование не выбрано — накоплено ${fmt(S.knowledge)} 📚. Выберите одну технологию или сразу цепочку.</p>`;
  for (let e = 0; e <= Math.min(11, S.era + 1); e++) {
    html += `<div class="sect">${ERAS[e][1]} ${ERAS[e][0]} ${e > S.era ? "<span class='hint'>(впереди)</span>" : ""}</div><div class="grid-cards">`;
    TECHS.filter((t) => t[2] === e).forEach((t) => {
      const [id, n, era, cost, req, desc] = t,
        known = has(id),
        active = S.research === id,
        qIdx = q.indexOf(id),
        queued = qIdx >= 0;
      const reqOk = !req || has(req) || inChain(req),
        prog = S.resProg[id] || 0;
      const chain = techPrereqChain(id).filter(
        (cid) => !has(cid) && !inChain(cid),
      );
      const reqTech = req ? TECHS.find((x) => x[0] === req) : null;
      html += `<div class="tech-card ${known ? "known" : ""} ${active ? "active" : ""} ${queued ? "queued" : ""} ${!known && !reqOk ? "locked" : ""}" data-tip="<b>${n}</b><br>${desc}" data-wiki="techs:${id}"><b style="font-size:13px">${n}</b><div class="hint" style="margin:3px 0 6px">${desc}</div>`;
      if (known)
        html += `<span class="tag" style="color:var(--ok)">изучено</span>`;
      else if (cost === 0) html += `<span class="tag">дар предков</span>`;
      else if (active)
        html += `<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap"><span class="tech-cost">📚 ${fmt(Math.round(prog))}/${fmt(cost)}</span><span class="tag">изучается…</span><button class="btn btn-s" data-a="unqueueTech" data-id="${id}" title="Отменить">✕</button></div>`;
      else if (queued)
        html += `<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap"><span class="tech-cost">📚 ${fmt(cost)}${prog > 0 ? " (" + fmt(Math.round(prog)) + ")" : ""}</span><span class="tag">в очереди #${qIdx + 1}</span><button class="btn btn-s" data-a="unqueueTech" data-id="${id}" title="Убрать из очереди">✕</button></div>`;
      else if (reqOk)
        html += `<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap"><span class="tech-cost">📚 ${fmt(cost)}${prog > 0 ? " (" + fmt(Math.round(prog)) + ")" : ""}</span><button class="btn btn-s ${S.research ? "" : "btn-p"}" data-a="research" data-id="${id}">${S.research ? "+ В цепочку" : "Изучать"}</button></div>`;
      else
        html += `<div class="lockline" style="margin-bottom:6px">🔒 ${reqTech ? reqTech[1] : ""}</div><div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap"><span class="tech-cost">📚 ${fmt(cost)}</span>${chain.length > 1 ? `<button class="btn btn-s" data-a="researchChain" data-id="${id}" title="Поставить в очередь всю цепочку: ${esc(chain.map((c) => (TECHS.find((x) => x[0] === c) || [, c])[1]).join(" → "))}">🔗 Цепочкой (${chain.length})</button>` : ""}</div>`;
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

function dynCard(d) {
  const mem = alive().filter((p) => p.dyn === d.id),
    rd = rulingDyn();
  const spec =
    d.spec && JOBS[d.spec] ? `${JOBS[d.spec].i} ${JOBS[d.spec].n}` : "—";
  const parent = d.parent ? S.dyn.find((x) => x.id === d.parent) : null;
  return `<div class="dyn-card" style="border-color:${d.color}55"><b style="color:${d.color}">${d.name}</b>${rd && rd.id === d.id ? " 👑" : ""}${d.cadet ? ` <span class="tag">отделившийся</span>` : ""}
 <div class="hint">${d.motto}</div><div class="hint">Основатель ${esc(d.founder)} · год ${d.born}${parent ? " · от " + parent.name : ""}</div>
 <div class="hint">Склонность: <b>${spec}</b> (${Math.round((d.specWeight || 0.5) * 100)}%) · добыча пищи ~20%</div>
 <div class="hint">Живых: ${mem.length}${
   mem.length
     ? " — " +
       mem
         .slice(0, 4)
         .map((p) => esc(p.name))
         .join(", ") +
       (mem.length > 4 ? "…" : "")
     : ""
 }</div>
 <div class="dyn-rep"><span class="hint">Репутация</span><span class="meter"><i style="width:${clamp(d.rep, 0, 100)}%;background:${d.color}"></i></span><b class="mono">${Math.round(d.rep)}</b></div></div>`;
}
function viewRod() {
  const r = ruler(),
    rd = rulingDyn();
  let html = `<div class="sect" style="margin-top:0">🏛️ Род и память <button class="wiki-q" data-wl="mechanics:dynasty" title="О родах и престолонаследии">?</button></div>`;
  html += rd
    ? dynCard(rd)
    : `<div class="card"><b>Безымянный род</b><p class="hint">Род возникает, когда кто-либо из жителей достигает 10-го уровня мастерства.</p></div>`;
  html += `<div class="sect">⚖️ Закон престола</div><p class="hint">Наследник избирается среди всех членов рода; отделившиеся в собственную ветвь не учитываются.</p>`;
  if (r) {
    const kids = kidsOf(r.id);
    html += `<div class="sect">👶 Кровь правителя</div>`;
    if (kids.length)
      html +=
        `<div class="grid-cards">` +
        kids
          .map((k) => {
            const top = Object.keys(k.sk).sort((a, b) => k.sk[b] - k.sk[a])[0];
            return `<div class="person-card"><b>${k.sex === "m" ? "👦" : "👧"} ${esc(k.name)}</b><div class="hint">${age(k)} лет · наследие ${k.inheritShare != null ? Math.round(k.inheritShare * 100) : "—"}%${top ? " · " + SKILLS[top][1] + " ур. " + lvl(k, top) : ""}</div></div>`;
          })
          .join("") +
        `</div>`;
    else html += `<p class="hint warn">Колыбель пуста.</p>`;
  }
  html += `<div class="sect">🏛️ Все рода (${S.dyn.length})</div>`;
  html += S.dyn.length
    ? `<div class="grid-cards">` +
      S.dyn
        .slice()
        .sort((a, b) => b.rep - a.rep)
        .map(dynCard)
        .join("") +
      `</div>`
    : `<p class="hint">Пока ни один мастер не стяжал имени.</p>`;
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
let modalDismissable = true;
function openModal(html, dismissable = true) {
  modalDismissable = dismissable;
  $("modalBox").innerHTML = html;
  $("modalRoot").classList.add("on");
}
function closeModal() {
  $("modalRoot").classList.remove("on");
  if (typeof S !== "undefined" && S && !S.gameOver) {
    if (S.succession) {
      openSuccession(S.succession.cause);
      return;
    }
    if (S.pendingProclaim) {
      openProclaim();
      return;
    }
  }
}
function openSuccession(cause) {
  const deadR = byId(S.rulerId),
    heirs = heirCandidates(),
    r = byId(S.rulerId);
  let html = `<h2 class="bad">⚱️ Трон осиротел</h2><p class="lede">${esc(deadR ? deadR.name : "Правитель")} ${esc(cause)}.</p>`;
  if (heirs.length) {
    html += `<div class="sect">${r && r.dyn != null ? "Наследники из всего рода" : "Наследники крови"}</div><div class="heir-grid">`;
    const rightfulId = heirs[0].id;
    const hasDes = !!(S.flags && S.flags.designatedHeir === rightfulId);
    heirs.slice(0, 8).forEach((h) => {
      const a = age(h),
        top = Object.keys(h.sk).sort((x, y) => h.sk[y] - h.sk[x])[0];
      const isRightful = h.id === rightfulId;
      const badge = isRightful
        ? `<div class="hint ok">👑 ${hasDes ? "Названый преемник" : "Законный преемник"} (${a < 16 ? "⚠ регентство" : "+5 ⚖️"})</div>`
        : `<div class="hint bad">⚠ В обход преемника: −${hasDes ? 25 : 20} ⚖️ · смута 4 г. (−15% добычи)</div>`;
      html += `<button class="heir-card" style="${isRightful ? "border-color:var(--gold)" : ""}" data-a="heir" data-id="${h.id}"><b class="serif" style="font-size:17px">${h.sex === "m" ? "👦" : "👧"} ${esc(h.name)}</b><div class="hint">${a} лет · ${h.traits.map((t) => TRAITS[t][0]).join(", ") || "без черт"}</div>${top ? `<div class="hint">${SKILLS[top][1]} ${SKILLS[top][0]} — ур. ${lvl(h, top)}</div>` : ""}${badge}</button>`;
    });
    html += `</div>`;
  } else {
    const dyns = S.dyn
      .map((d) => ({
        d,
        mem: alive().filter((p) => p.dyn === d.id),
      }))
      .filter((x) => x.mem.length > 0)
      .sort((a, b) => b.d.rep - a.d.rep);
    if (dyns.length) {
      html += `<p class="lede bad">Род прервался. Трон предлагается другим родам по репутации.</p><div class="heir-grid">`;
      dyns.forEach(({ d, mem }) => {
        const best = mem.sort((a, b) => {
          const aa = age(a) >= 16 ? 1 : 0,
            bb = age(b) >= 16 ? 1 : 0;
          if (aa !== bb) return bb - aa;
          return (
            lvl(b, "rule") * 3 +
            Object.values(b.sk).reduce((s, v) => s + v, 0) -
            (lvl(a, "rule") * 3 +
              Object.values(a.sk).reduce((s, v) => s + v, 0))
          );
        })[0];
        const isChild = age(best) < 16;
        html += `<button class="heir-card" data-a="dyn" data-id="${d.id}"><b class="serif" style="font-size:17px;color:${d.color}">🏛️ ${d.name}</b><div class="dyn-rep"><span class="hint">Репутация</span><span class="meter"><i style="width:${clamp(d.rep, 0, 100)}%"></i></span><b class="mono">${Math.round(d.rep)}</b></div><div class="hint" style="margin-top:6px">Кандидат: <b>${esc(best.name)}</b>, ${age(best)} лет${isChild ? " <span class='warn'>(регентство)</span>" : ""}</div></button>`;
      });
      html += `</div>`;
    } else {
      gameOverFn("Род прервался, и никто не оказался достоин костра власти.");
      return;
    }
  }
  html += `<div style="text-align:center;margin-top:12px"><button class="btn btn-s" data-wl="mechanics:dynasty">📖 О наследовании и регентстве</button></div>`;
  openModal(html, false);
}
function openProclaim() {
  openModal(
    `<div class="stage-rays"><div class="hint" style="letter-spacing:3px">РЕГИОН ОБЪЕДИНЁН</div>
 <div style="font-size:44px;margin:10px 0">${STAGES[Math.min(S.stage + 1, 10)][2]}</div>
 <div class="big">${esc(S.setName)} —<br>${nextStageName()}</div>
 <p class="lede" style="margin-top:12px">Вся прежняя земля станет зоной добычи (деревьев: ${fmt(T ? T.trees : 0)}, зверя: ${fmt(T ? T.animalTotal : 0)}, рыбы: ${T && T.water ? fmt(T.fishTotal) : 0}). Карта отдалится — откроются новый масштаб и новые народы.</p>
 <button class="btn btn-p" data-a="proclaim" style="font-size:16px;padding:13px 30px">👑 ПРОВОЗГЛАСИТЬ</button>
 <div style="margin-top:10px"><button class="btn btn-s" data-wl="world:proclaim">📖 Что изменится при провозглашении?</button></div></div>`,
    false,
  );
}
function showGameOver() {
  const st = S.stats;
  openModal(
    `<h2 class="bad">Летопись завершена</h2><p class="lede">${esc(S.gameOver.reason)}</p>
 <div class="statgrid"><div class="statbox"><b>${Math.floor(S.tick / 4) + 1}</b><span>лет</span></div><div class="statbox"><b>${st.generations}</b><span>поколений</span></div><div class="statbox"><b>${fmt(st.peakPop || popTotal())}</b><span>пик народа</span></div><div class="statbox"><b>${S.stage < STAGES.length ? STAGES[S.stage][0] : "Предел"}</b><span>строй</span></div><div class="statbox"><b>${Object.keys(S.tech).length}</b><span>знаний</span></div><div class="statbox"><b>${S.lands.length}</b><span>земель</span></div></div>
 <div style="text-align:center;margin-top:18px"><button class="btn btn-p" data-a="goTitle">🔥 Разжечь новый костёр</button></div>`,
    false,
  );
}
function showVictory() {
  SFX.stage();
  if (typeof pauseGame === "function") {
    pauseGame("Победа: Ковчег поколений достиг чужой звезды!");
  }
  log("sys", "🌌", "<b class='gold'>КОЛОНИЯ У ПРОКСИМЫ ОСНОВАНА.</b>");
  openModal(
    `<div class="stage-rays"><div style="font-size:52px;margin:12px 0">🛸✨</div><div class="big">РОД СРЕДИ ЗВЁЗ</div>
 <p class="lede" style="margin-top:12px">От двоих у костра — до семени рода у чужой звезды. Летопись не заканчивается.</p>
 <div style="text-align:center;margin-top:18px;display:flex;gap:10px;justify-content:center;flex-wrap:wrap"><button class="btn btn-p" data-a="endless">🌌 Править дальше</button><button class="btn" data-a="goTitle">🔥 Новая летопись</button></div></div>`,
    false,
  );
}

function openSettingsModal() {
  const p = typeof loadPrefs === "function" ? loadPrefs() : {};
  const adv =
    typeof loadAdvisorState === "function"
      ? loadAdvisorState()
      : { off: false };
  openModal(`<h2>🎛️ Настройки</h2>
 <p class="lede">Параметры автопаузы и уведомлений сохраняются в браузере и действуют во всех летописях.</p>
 <div class="set-list">
  <div class="set-row">
   <div><b>📚 Автопауза по науке</b><div class="hint">Останавливать время при завершении исследования</div></div>
   <select data-ch="pref" data-pref="pauseTech">
    <option value="off" ${p.pauseTech === "off" ? "selected" : ""}>Не ставить</option>
    <option value="chain" ${p.pauseTech === "chain" ? "selected" : ""}>В конце цепочки</option>
    <option value="each" ${p.pauseTech === "each" ? "selected" : ""}>После каждой техи</option>
   </select>
  </div>
  <div class="set-row">
   <div><b>🏗️ Автопауза по стройке</b><div class="hint">Останавливать время при завершении построек</div></div>
   <select data-ch="pref" data-pref="pauseBuild">
    <option value="off" ${p.pauseBuild === "off" ? "selected" : ""}>Не ставить</option>
    <option value="chain" ${p.pauseBuild === "chain" ? "selected" : ""}>Когда очередь пуста</option>
    <option value="each" ${p.pauseBuild === "each" ? "selected" : ""}>После каждой постройки</option>
   </select>
  </div>
  <label class="set-row set-chk">
   <div><b>🌅 Новая эпоха</b><div class="hint">Пауза при переходе в следующую эпоху</div></div>
   <input type="checkbox" data-ch="pref" data-pref="pauseEra" ${p.pauseEra ? "checked" : ""}>
  </label>
  <label class="set-row set-chk">
   <div><b>⚔️ Война и набеги</b><div class="hint">Пауза, если сосед напал или объявил войну</div></div>
   <input type="checkbox" data-ch="pref" data-pref="pauseWar" ${p.pauseWar ? "checked" : ""}>
  </label>
  <label class="set-row set-chk">
   <div><b>🍽️ Кризис (голод / риск бунта)</b><div class="hint">Пауза при начале голода или согласии ниже 30</div></div>
   <input type="checkbox" data-ch="pref" data-pref="pauseCrisis" ${p.pauseCrisis ? "checked" : ""}>
  </label>
  <label class="set-row set-chk">
   <div><b>🔊 Звук в игре</b><div class="hint">Костёр, ветер и звуковые эффекты</div></div>
   <input type="checkbox" data-ch="pref" data-pref="sfx" ${p.sfx !== false ? "checked" : ""}>
  </label>
  <label class="set-row set-chk">
   <div><b>🎵 Фоновая музыка</b><div class="hint">Мягкие генеративные мелодии эпох</div></div>
   <input type="checkbox" data-ch="pref" data-pref="music" ${p.music !== false ? "checked" : ""}>
  </label>
  <div class="set-row">
   <div><b>💬 Всплывающие подсказки</b><div class="hint">Подсказки при наведении на показатели, карточки и кнопки</div></div>
   <select data-ch="pref" data-pref="tipMode">
    <option value="off" ${p.tipMode === "off" ? "selected" : ""}>Откл</option>
    <option value="important" ${p.tipMode === "important" ? "selected" : ""}>Самые важные</option>
    <option value="all" ${!p.tipMode || p.tipMode === "all" ? "selected" : ""}>Вкл все</option>
   </select>
  </div>
  <label class="set-row set-chk">
   <div><b>💡 Советы Хранителя</b><div class="hint">Контекстные подсказки по ходу развития</div></div>
   <input type="checkbox" data-ch="prefAdv" ${!adv.off ? "checked" : ""}>
  </label>
 </div>
 <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin-top:16px">
  <button class="btn" data-a="autoMenu">🤖 Автоматизация</button>
  <button class="btn" data-a="resetPrefs">🔄 Сбросить по умолчанию</button>
  <button class="btn btn-p" data-a="modalClose">Готово</button>
 </div>`);
}

function openAutoModal() {
  if (!S) return;
  if (typeof ensureAutoCfg === "function") ensureAutoCfg(S);
  const c = S.autoCfg;
  const masterOff = !c.master;
  const jobOpts = Object.keys(JOBS)
    .filter((j) => jobUnlocked(j))
    .map(
      (j) =>
        `<option value="${j}" ${c.idleAssign === j ? "selected" : ""}>${JOBS[j].i} Назначать: ${JOBS[j].n}</option>`,
    )
    .join("");

  const chkRow = (key, icon, title, desc, rerender = false) => {
    const un = autoUnlocked(key);
    const val = !!c[key];
    return `<label class="set-row set-chk" style="${!un.ok || masterOff ? "opacity:.62" : ""}">
      <div><b>${icon} ${title}</b><div class="hint">${desc}${!un.ok ? ` · <span class="warn">🔒 ${un.why}${val ? " (отмечено)" : ""}</span>` : ""}</div></div>
      <input type="checkbox" data-ch="autoCfg" data-k="${key}" ${val ? "checked" : ""} ${!un.ok || masterOff ? "disabled" : ""} ${rerender ? 'data-rerender="1"' : ""}>
    </label>`;
  };

  // Рецепты, для которых можно задать лимит / авто-переключение
  const craftRecs = RECIPES.filter(
    (r) =>
      recUnlocked(r) &&
      ((r.auto && bcount(r.auto) > 0) ||
        ["flour", "bread", "cheese"].includes(r.o)),
  );
  const craftLimitsHtml = craftRecs.length
    ? `<div class="grid-cards" style="margin-top:8px">${craftRecs
        .map((r) => {
          const out = RES[r.o];
          const lim = getAutoLimit(r.o);
          const isToggle = !!r.auto;
          return `<div class="card" style="padding:8px 10px;display:flex;align-items:center;gap:8px;justify-content:space-between">
            <span>${out[1]} <b>${out[0]}</b> <span class="hint mono">(есть ${fmt(stock(r.o))})</span></span>
            <span style="display:flex;align-items:center;gap:6px">
              ${isToggle ? `<input type="checkbox" data-ch="auto" data-id="${r.o}" ${S.auto[r.o] ? "checked" : ""} ${masterOff ? "disabled" : ""} title="Включить авто-производство">` : ""}
              <input type="number" min="0" max="9999" value="${lim}" data-ch="autoLim" data-id="${r.o}" ${masterOff || !c.craftLimits ? "disabled" : ""} style="width:68px;padding:3px 6px" title="Держать до N шт.">
            </span>
          </div>`;
        })
        .join("")}</div>`
    : `<p class="hint">Индивидуальные лимиты появятся после открытия Кузницы, Фабрики или пищевых ремёсел.</p>`;

  const ambList = (S.world && Array.isArray(S.world.ents) ? S.world.ents : [])
    .filter(
      (e) =>
        e.status !== "wild" &&
        e.status !== "war" &&
        !["conquered", "assimilated", "vassal"].includes(e.status),
    )
    .map((e) => {
      const active = c.ambassadors.includes(e.id);
      return `<button class="btn btn-s ${active ? "btn-p" : ""}" data-a="toggleAmb" data-id="${e.id}" data-modal="1" ${masterOff || !autoUnlocked("autoDiplomacy").ok ? "disabled" : ""}>${active ? "🕊️ " : ""}${esc(e.name)} (${Math.round(e.rel)})</button>`;
    })
    .join("");

  openModal(`<h2>🤖 Автоматизация</h2>
    <p class="lede">Настройте, какую рутину берёт на себя аппарат управления, а что вы делаете сами.</p>
    <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap;margin-bottom:12px">
      <button class="btn btn-s" data-a="autoPreset" data-id="manual">🖐️ Всё вручную</button>
      <button class="btn btn-s btn-p" data-a="autoPreset" data-id="balanced">⚖️ Сбалансировано</button>
      <button class="btn btn-s" data-a="autoPreset" data-id="full">🤖 Всё на автомат</button>
    </div>

    <div class="set-list">
      <label class="set-row set-chk" style="border-color:var(--acc1)">
        <div><b>⚡ Главный рубильник автоматизации</b><div class="hint">Если выключено — вся автоматика спит, включая авто-крафт</div></div>
        <input type="checkbox" data-ch="autoCfg" data-k="master" data-rerender="1" ${c.master ? "checked" : ""}>
      </label>

      <div class="sect" style="margin:10px 0 4px">👥 Народ, угодья и наука</div>
      <div class="set-row" style="${masterOff ? "opacity:.62" : ""}">
        <div><b>💤 Свободные руки</b><div class="hint">Куда направлять новых взрослых работников без дела</div></div>
        <select data-ch="autoCfg" data-k="idleAssign" ${masterOff ? "disabled" : ""}>
          <option value="off" ${c.idleAssign === "off" ? "selected" : ""}>Не трогать</option>
          <option value="food" ${c.idleAssign === "food" ? "selected" : ""}>🍖 На добычу пищи</option>
          <option value="balanced" ${c.idleAssign === "balanced" ? "selected" : ""}>⚖️ Сбалансировано</option>
          ${jobOpts}
        </select>
      </div>
      ${chkRow("builderReserve", "🏗️", "Резерв строителей", "Переводить до 2 рабочих на активную стройку и возвращать после")}
      ${chkRow("winterFood", "❄️", "Зимняя страховка по еде", "Зимой при нехватке пищи временно усиливать её добычу")}
      ${chkRow("ecoGuard", "🌲", "Бережный промысел", "Не выбивать лес (<15), зверя и рыбу (<2 в клетке) в ноль")}
      ${chkRow("autoPourKn", "📚", "Авто-вливание знаний", "Направлять свободные знания в текущее исследование")}
      ${chkRow("autoChildJob", "🎓", "Автовыбор дела подросшим детям", "Не показывать событие в 12 лет — автоматически назначать наиболее подходящую профессию")}

      <div class="sect" style="margin:10px 0 4px">⚒️ Мастерская и лимиты</div>
      ${chkRow("craftLimits", "⚖️", "Лимиты запасов и защита сырья", "Не производить сверх цели и беречь минимальный запас сырья", true)}
      <div class="set-row" style="${masterOff || !c.craftLimits ? "opacity:.62" : ""}">
        <div><b>📦 Лимит по умолчанию / НЗ сырья</b><div class="hint">Целевой запас (шт.) и неприкосновенный минимум базового сырья</div></div>
        <span style="display:flex;gap:6px;align-items:center">
          <input type="number" min="0" max="9999" value="${c.craftLimitDef}" data-ch="autoCfg" data-k="craftLimitDef" data-rerender="1" ${masterOff || !c.craftLimits ? "disabled" : ""} style="width:68px;padding:4px 6px" title="Лимит по умолчанию">
          <input type="number" min="0" max="500" value="${c.craftRawMin}" data-ch="autoCfg" data-k="craftRawMin" ${masterOff || !c.craftLimits ? "disabled" : ""} style="width:60px;padding:4px 6px" title="Минимум сырья">
        </span>
      </div>
      ${chkRow("autoFoodCraft", "🍞", "Авто-переработка пищи", "Перемалывать зерно в муку, печь хлеб у очага и делать сыр из молока")}
      ${chkRow("autoToolsCraft", "🔨", "Авто-поддержка инструментов", "Поддерживать корзины, горшки, ловушки, топоры, копья, сети и одежду")}
    </div>

    ${craftLimitsHtml}

    <div class="set-list" style="margin-top:10px">
      <div class="sect" style="margin:10px 0 4px">🏛️ Делегирование по мере роста</div>
      ${chkRow("autoHousing", "🏠", "Авто-постройка хижин", "Закладывать хижину, когда жильцов становится >= мест")}
      ${chkRow("autoEvolve", "🧬", "Авто-эволюция навыков", `Переводить навык на следующую ступень на ${EVOLVE_LVL}-м уровне`)}
      ${chkRow("autoWarReinforce", "⚔️", "Мобилизация во время войны", "Добирать воинов из свободных рук и распускать после мира")}
      ${chkRow("autoScout", "🧭", "Служба разведки (❔)", "Открывать по 1 неизвестному соседу в год при запасе еды")}
      ${chkRow("autoDiplomacy", "🕊️", "Послы (сближение с соседями)", "Раз в год укреплять отношения дарами до 65 и открывать торговлю")}
      ${chkRow("autoPacify", "🎁", "Авто-умиротворение подчинённых", "Шлёт дары вассалам и покорённым при отношениях ниже 30", true)}
      <div class="set-row" style="${masterOff || !c.autoPacify ? "opacity:.62" : ""}">
        <div>
          <b>🍖 Мин. запас пищи для умиротворения</b>
          <div class="hint">Дары не тратят еду ниже этого порога (сейчас дар стоит ${10 + S.stage * 5} 🍖)</div>
        </div>
        <span style="display:flex;align-items:center;gap:8px;flex-shrink:0">
          ${(() => {
            const pVal = Math.max(0, Number(c.autoPacifyMinFood) || 0);
            const pMax = Math.max(500, (S.stage + 1) * 400, pVal);
            const pStep = S.stage >= 3 ? 25 : 10;
            return `<input type="range" min="0" max="${pMax}" step="${pStep}" value="${pVal}" data-ch="autoCfg" data-k="autoPacifyMinFood" ${masterOff || !c.autoPacify ? "disabled" : ""} oninput="this.nextElementSibling.textContent=this.value+' 🍖'" style="width:130px;padding:0;accent-color:var(--acc1)"><b class="mono" style="min-width:64px;text-align:right">${pVal} 🍖</b>`;
          })()}
        </span>
      </div>
    </div>

    ${
      autoUnlocked("autoDiplomacy").ok
        ? `<div style="margin-top:10px"><div class="hint" style="margin-bottom:6px">Отмеченные послы (если никто не выбран — послы работают с самым дружелюбным соседом):</div><div style="display:flex;gap:6px;flex-wrap:wrap">${ambList || '<span class="hint">Нет доступных разведанных соседей</span>'}</div></div>`
        : ""
    }

    <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin-top:16px">
      <button class="btn" data-a="settingsMenu">🎛️ К настройкам</button>
      <button class="btn btn-p" data-a="modalClose">Готово</button>
    </div>`);
}

function openBonusesModal() {
  if (!S) return;
  const house = popTotal();
  const cap = housingCap();
  const wc = workersOf("warrior").count;
  const hunters = workersOf("hunt").count;
  const fishers = workersOf("fish").count;
  const woodAndStone = workersOf("wood").count + workersOf("knap").count;
  const farmers = workersOf("farmer").count;
  const sailors = workersOf("sailor").count;
  const r = ruler();
  const regent =
    S.flags && S.flags.regent && S.regentId != null ? byId(S.regentId) : null;
  const leader = regent && regent.alive ? regent : r;
  const dipLvl = leader && leader.alive ? lvl(leader, "dip") : 0;
  const ruleLvl = leader && leader.alive ? lvl(leader, "rule") : 0;

  // Расчёт порчи
  const storeDiscount = bcount("store") * 10;
  const hearthDiscount = bcount("hearth") * 5;
  const basketCount = Math.min(4, stock("basket"));
  const basketDiscount = basketCount * 2;
  const potCount = Math.min(4, stock("pot"));
  const potDiscount = potCount * 3;
  const dryingDiscount = has("drying") ? 10 : 0;
  const totalSpoilProtection = Math.min(
    85,
    storeDiscount +
      hearthDiscount +
      basketDiscount +
      potDiscount +
      dryingDiscount,
  );

  // Одежда
  const clothesNeeded = Math.ceil(house * 0.3);
  const clothed = stock("clothes") >= clothesNeeded;

  // Оружие
  let weaponText = "Без оружия (база)";
  let weaponBonus = "+0%";
  if (stock("musket") > 0) {
    weaponText = `Мушкеты (${stock("musket")} шт.)`;
    weaponBonus = `+${Math.round(220 * Math.min(1, stock("musket") / Math.max(1, wc)))}%`;
  } else if (stock("steelsword") > 0) {
    weaponText = `Стальные мечи (${stock("steelsword")} шт.)`;
    weaponBonus = `+${Math.round(140 * Math.min(1, stock("steelsword") / Math.max(1, wc)))}%`;
  } else if (stock("bronzesword") > 0) {
    weaponText = `Бронзовые мечи (${stock("bronzesword")} шт.)`;
    weaponBonus = `+${Math.round(70 * Math.min(1, stock("bronzesword") / Math.max(1, wc)))}%`;
  } else if (stock("spear") > 0) {
    weaponText = `Копья (${stock("spear")} шт.)`;
    weaponBonus = `+${Math.round(25 * Math.min(1, stock("spear") / Math.max(1, wc)))}%`;
  }

  const row = (name, icon, have, max, effect, active, note = "") => `
    <div class="bon-row ${active ? "active" : ""}">
      <div class="bon-name"><span class="ri">${icon}</span><b>${name}</b> ${have != null ? `<span class="mono hint">(${have}${max ? `/${max}` : ""})</span>` : ""}</div>
      <div class="bon-val ${active ? "ok" : "dim"}">${effect}</div>
      ${note ? `<div class="bon-note">${note}</div>` : ""}
    </div>`;

  openModal(`<h2>⚡ Сводка бонусов державы</h2>
    <p class="lede">В игре действует <b>общественный инвентарь</b>: предметы лежат на складе и автоматически усиливают поселение, производство и армию без ручной экипировки.</p>

    <div class="sect" style="margin-top:0">📦 Складское оснащение и утварь</div>
    <div class="bon-list">
      ${row("Корзины", "🧺", stock("basket"), 4, `−${basketDiscount}% порчи`, basketCount > 0, "Каждая корзина снижает порчу еды на −2% (до 4 шт.)")}
      ${row("Горшки", "🥘", stock("pot"), 4, `−${potDiscount}% порчи`, potCount > 0, "Каждый горшок снижает порчу еды на −3% (до 4 шт.)")}
      ${row("Ловушки", "🕸️", stock("trap"), 6, `+${(Math.min(6, stock("trap")) * 0.4).toFixed(1)} 🍖/сез.`, stock("trap") > 0, "Пассивная добыча мяса: +0.4/сез. за штуку (до 6 шт.)")}
      ${row("Одежда", "🧥", stock("clothes"), clothesNeeded, clothed ? "Зима: ×1.1 еды (комфорт)" : "Зима: ×1.3 еды (холод)", clothed, `Нужно одеть от 30% народа (${clothesNeeded} шт.)`)}
      ${row("Топоры / орудия", "🔨", stock("axe") + stock("bronzetool") * 2, woodAndStone * 2, `+${Math.round((toolMult("wood") - (DIFF[S.diff].food !== 1 ? 0 : 0)) * 100 - 100)}% добычи`, stock("axe") + stock("bronzetool") > 0, "Ускоряют лесорубов и камнетёсов до +40%")}
      ${row("Копья охотников", "🔱", stock("spear"), hunters, `+${Math.round(25 * Math.min(1, stock("spear") / Math.max(1, hunters)))}% к охоте`, stock("spear") > 0 && hunters > 0, "Оснащение до 1 копья на охотника")}
      ${row("Рыбацкие сети", "🕸️", stock("net"), fishers * 4, `+${Math.round(20 * Math.min(4, stock("net") / Math.max(1, fishers)))}% к лову`, stock("net") > 0 && fishers > 0, "До 4 сетей на одного рыбака (+20% за сеть)")}
      ${row("Плуги", "🐂", stock("plow"), 3, `+${Math.round(30 * Math.min(3, stock("plow")))}% к урожаю`, stock("plow") > 0, "До 3 плугов (+30% к зерну за каждый)")}
      ${row("Колёса", "☸️", stock("wheel"), 3, `+${Math.round(15 * Math.min(3, stock("wheel")))}% скорости`, stock("wheel") > 0, "Ускоряют стройку до +45% (по +15% за колесо)")}
      ${row("Паруса", "⛵", stock("sail"), 3, `+${Math.round(20 * Math.min(3, stock("sail")))}% выгоды`, stock("sail") > 0, "Усиливают торговлю и мореходов (до 3 парусов)")}
      ${row("Книги", "📖", stock("book"), 10, `+${Math.round(5 * Math.min(10, stock("book")))}% к науке`, stock("book") > 0, "Каждая книга ускоряет прирост знаний на +5% (до 10 шт.)")}
      ${row("Доспехи", "🛡️", stock("armor"), 10, `+${Math.min(10, stock("armor")) * 4} к обороне`, stock("armor") > 0, "По +4 к обороне поселения за комплект (до 10 шт.)")}
      ${row("Оружие воинов", "🗡️", null, null, `${weaponText} → ${weaponBonus}`, stock("musket") + stock("steelsword") + stock("bronzesword") + stock("spear") > 0 && wc > 0, "Воины берут лучшее доступное оружие со склада")}
    </div>

    <div class="sect">🦠 Защита припасов от порчи: <b>${totalSpoilProtection}%</b> (макс. 85%)</div>
    <div class="meter m-ok" style="margin-bottom:12px"><i style="width:${(totalSpoilProtection / 85) * 100}%"></i></div>

    <div class="sect">🏗️ Эффекты строений</div>
    <div class="bon-list">
      ${row("Очаг", "🔥", bcount("hearth"), 1, "+0.5 📚/сез. · −5% порчи", bcount("hearth") > 0)}
      ${row("Хранилища", "📦", bcount("store"), 5, `−${storeDiscount}% порчи еды`, bcount("store") > 0, "По −10% порчи за каждое здание")}
      ${row("Шахты", "⛏️", bcount("mine"), 5, `+${bcount("mine") * 50}% к добыче руд`, bcount("mine") > 0, "По +50% к выработке шахтёров")}
      ${row("Стены", "🧱", bcount("walls"), 3, `+${bcount("walls") * 8} к обороне`, bcount("walls") > 0, "По +8 к защите от набегов")}
      ${row("Порты", "⚓", bcount("port"), 2, `+${bcount("port") * 50}% к торговле`, bcount("port") > 0, "По +50% к прибыли со сделок")}
      ${row("Библиотеки", "📚", bcount("library"), 3, `+${(bcount("library") * 1.5).toFixed(1)} 📚/сез.`, bcount("library") > 0)}
      ${row("Университеты", "🎓", bcount("uni"), 3, `+${bcount("uni") * 4} 📚/сез.`, bcount("uni") > 0, "Также дают +30% к выработке учёных")}
      ${row("Электростанции", "⚡", bcount("power"), 2, `+${bcount("power") * 15}% к производству`, bcount("power") > 0, "Общий множитель ко всем профессиям")}
      ${row("Дворцы и храмы", "🏛️", bcount("palace") + bcount("temple"), null, `+${bcount("palace") * 3 + bcount("temple") * 5} к согласию`, bcount("palace") + bcount("temple") > 0, "Поддерживают порядок и приносят престиж")}
    </div>

    <div class="sect">📚 Наука, технологии и культура</div>
    <div class="bon-list">
      ${row("Множитель от населения", "👥", null, null, `×${knMult().toFixed(2)} к знаниям`, knMult() > 1, `Растёт от душ в державе: ${fmt(realmPop())}`)}
      ${row("Научные технологии", "💡", null, null, `+${(has("math") ? 15 : 0) + (has("printing") ? 20 : 0) + (has("internet") ? 30 : 0)}% к знаниям`, has("math") || has("printing") || has("internet"), "Математика (+15%), Печатный станок (+20%), Сеть (+30%)")}
      ${row("Скорость стройки", "🏗️", null, null, `×${constructCoeff().toFixed(2)} (макс. ×6.0)`, constructCoeff() > 1, "Каменное дело строителей + технологии стройки")}
      ${row("Робототехника", "🤖", null, null, has("robotics") ? "+20% ко всему" : "Не изучено", has("robotics"), "Глобальный бонус выработки")}
      ${row("Охотничья собака", "🐕", null, null, has("dog") ? "+15% к охоте" : "Не приручена", has("dog"))}
      ${row("Военные техи", "⚔️", null, null, `×${((has("chariot") ? 1.2 : 1) * (has("siege") ? 1.2 : 1) * (has("aviation") ? 1.3 : 1)).toFixed(2)} к мощи`, has("chariot") || has("siege") || has("aviation"), "Колесницы, осадное дело, авиация")}
    </div>

    <div class="sect">👑 Правитель, дипломатия и мир</div>
    <div class="bon-list">
      ${row("Правление и дипломатия", "👑", null, null, `+${((ruleLvl + dipLvl) * 0.4).toFixed(1)} к согласию`, ruleLvl + dipLvl > 0, `Правление ур. ${ruleLvl}, Дипломатия ур. ${dipLvl}`)}
      ${row("Дипломатия правителя", "🤝", null, null, `+${dipLvl * 2}% к торговле / дарам`, dipLvl > 0, "Снижает риск мятежей вассалов")}
      ${row("Черты лидера", "🎭", null, null, leader && leader.traits.length ? leader.traits.map((t) => (TRAITS[t] ? TRAITS[t][0] : t)).join(", ") : "Без черт", leader && leader.traits.length > 0)}
      ${row("Сложность мира", "⚖️", null, null, DIFF[S.diff].food !== 1 ? `Еда ×${DIFF[S.diff].food}, Наука ×${DIFF[S.diff].kn}` : "1.0 (честный баланс)", true, `Смертность ×${DIFF[S.diff].mort}, агрессия ×${DIFF[S.diff].aggr}`)}
      ${row("Престиж державы", "⚜️", null, null, `${Math.round(prestige())} ед.`, prestige() > 0, "От строя, прежних земель, дворцов/храмов/университетов, техов и репутации рода")}
    </div>

    <div style="text-align:center;margin-top:16px">
      <button class="btn btn-p" data-a="modalClose">Закрыть</button>
    </div>`);
}

let whFilter = "all";
let whSearch = "";

function openWarehouseModal(filter, search) {
  if (!S) return;
  if (filter) whFilter = filter;
  if (search != null) whSearch = search;
  if (!Array.isArray(S.pinnedRes)) S.pinnedRes = [];

  const cats = {
    all: "Все",
    food: "🍖 Пища",
    mat: "🌲 Материалы",
    tool: "🔨 Орудия",
    weapon: "⚔️ Оружие",
    mach: "⚙️ Машины/Космос",
  };

  const q = whSearch.trim().toLowerCase();
  const knownKeys = Object.keys(S.seen)
    .filter((k) => RES[k])
    .sort(
      (a, b) =>
        (S.pinnedRes.includes(b) ? 1 : 0) - (S.pinnedRes.includes(a) ? 1 : 0) ||
        stock(b) - stock(a),
    );

  const filtered = knownKeys.filter((k) => {
    const r = RES[k];
    if (whFilter !== "all" && r[2] !== whFilter) return false;
    if (q) {
      const matchName = r[0].toLowerCase().includes(q);
      const matchDesc = r[5].toLowerCase().includes(q);
      if (!matchName && !matchDesc) return false;
    }
    return true;
  });

  const catBtns = Object.entries(cats)
    .map(
      ([catId, label]) =>
        `<button class="fchip ${whFilter === catId ? "sel" : ""}" data-a="whFilter" data-id="${catId}">${label}</button>`,
    )
    .join("");

  const listHtml = filtered.length
    ? filtered
        .map((k) => {
          const r = RES[k];
          const isPinned = S.pinnedRes.includes(k);
          const pinFull = S.pinnedRes.length >= 8;
          const rec = RECIPES.find((x) => x.o === k && recUnlocked(x));
          const canCraft = rec && canPay(rec.in);
          const cap = typeof ITEM_CAPS !== "undefined" ? ITEM_CAPS[k] : null;
          const isMaxed = cap != null && stock(k) >= cap;
          const isFood = r[2] === "food";
          const spoilNote =
            isFood && r[3] > 0
              ? `· <span class="bad">портится ${r[3]}/год</span>`
              : "";
          const nutNote =
            isFood && r[4] > 0
              ? `· <span class="inf">сытность ${r[4]}</span>`
              : "";

          return `<div class="card wh-card ${isPinned ? "pinned" : ""}">
            <div class="wh-top">
              <span class="ri" style="font-size:24px">${r[1]}</span>
              <div style="flex:1;min-width:120px">
                <b>${r[0]}</b> <span class="tag">${cats[r[2]] || r[2]}</span>
                <div class="hint">${r[5]}</div>
                <div class="hint" style="margin-top:2px">${nutNote} ${spoilNote}</div>
              </div>
              <div class="wh-stock">
                <span class="mono" style="font-size:18px;font-weight:700">${fmt(stock(k))}${cap != null ? `<span style="font-size:12px;opacity:.65">/${cap}</span>` : ""}</span>
                ${isMaxed ? `<div class="tag ok" style="margin-top:2px;font-size:10px">предел</div>` : ""}
              </div>
            </div>
            <div class="wh-actions">
              <button class="btn btn-s ${isPinned ? "btn-p" : ""}" data-a="togglePin" data-id="${k}" ${!isPinned && pinFull ? "disabled" : ""} data-tip="${isPinned ? "Снять с верхней планели" : pinFull ? "Лимит 8/8 достигнут" : "Закрепить на верхней панели"}">${isPinned ? "📌 В шапке" : "📌 Закрепить"}</button>
              ${rec ? (isMaxed ? `<button class="btn btn-s" disabled title="Достигнут предел бонуса">Предел (${cap})</button>` : `<button class="btn btn-s ${canCraft ? "btn-g" : ""}" data-a="craft" data-id="${k}" data-n="1" ${canCraft ? "" : "disabled"} data-tip="Создать 1 шт.">⚒️ Скрафтить</button>`) : ""}
            </div>
          </div>`;
        })
        .join("")
    : `<p class="hint" style="grid-column:1/-1;text-align:center;padding:20px 0">Ресурсов по выбранному фильтру не найдено.</p>`;

  openModal(`<h2>📦 Склад и казна</h2>
    <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:12px">
      <div class="hint">📌 Закреплено в шапке: <b class="${S.pinnedRes.length >= 8 ? "warn" : "ok"}">${S.pinnedRes.length} / 8</b></div>
      <div style="display:flex;gap:6px">
        ${S.pinnedRes.length ? `<button class="btn btn-s" data-a="clearPins">Очистить закрепленное</button>` : ""}
        <input id="whSearchIn" placeholder="🔍 Поиск ресурса…" value="${esc(whSearch)}" style="width:160px;padding:4px 8px;font-size:12px">
      </div>
    </div>
    <div class="ch-filters" style="margin-bottom:12px">${catBtns}</div>
    <div class="wh-grid">${listHtml}</div>
    <div style="display:flex;gap:10px;justify-content:center;margin-top:16px">
      <button class="btn" data-a="bonusesMenu">⚡ Эффекты утвари</button>
      <button class="btn btn-p" data-a="modalClose">Закрыть</button>
    </div>`);

  const si = $("whSearchIn");
  if (si) {
    si.addEventListener("input", (e) => {
      whSearch = e.target.value;
      openWarehouseModal(whFilter, whSearch);
    });
  }
}

function showHelp() {
  // Кодекс мира — теперь это полноценная вики. См. js/wiki.js → openWiki().
  if (typeof openWiki === "function") {
    openWiki();
    return;
  }
  // Fallback (если wiki.js не подгрузился)
  openModal(`<h2>📖 Кодекс мира</h2>
 <div class="help-sec"><h4>🗺️ I. Карта и масштаб</h4><p>Земля генерируется случайно: реки, озёра, леса, холмы, топи и породы. С каждым новым строем карта отдаляется (9×9 → 33×33), а <b>вся прежняя территория целиком становится зоной добычи</b> — её леса, дичь, рыба и ископаемые продолжают снабжать державу. Покорённые и присоединённые соседи отдают свои участки.</p></div>
 <div class="help-sec"><h4>🦌 II. Конечность и возобновление</h4><p>Деревья вырубаются, дичь выбивается, рыба вылавливается. Естественный прирост невелик: лес +1.5%/год, зверь и рыба восстанавливаются постепенно и вымирают при популяции ниже 1. Возобновление дают <b>Лесопосадки</b> (лесничий + питомник), <b>Одомашнивание</b> (загон возвращает зверя), <b>Разведение рыбы</b> (рыбовод + пруды).</p></div>
 <div class="help-sec"><h4>🎮 Управление</h4><p>Пробел — пауза · 1–4 — скорость · M — звук. Карта: колесо — масштаб, перетаскивание — обзор, щелчок — сведения об участке.</p></div>
 <div style="text-align:center"><button class="btn btn-p" data-a="modalClose">Вернуться к костру</button></div>`);
}
function renderFilters() {
  $("chFilters").innerHTML = Object.keys(LOGCATS)
    .map(
      (k) =>
        `<button class="fchip ${S && S.ui.logFilter === k ? "sel" : ""}" data-a="logFilter" data-id="${k}">${LOGCATS[k][1]} ${LOGCATS[k][0]}</button>`,
    )
    .join("");
}
const tip = $("tip");
let tipShowTimer = null;
let tipLockTimer = null;
let tipLocked = false;
let tipPendingEl = null;
let tipSourceEl = null;

const TIP_SHOW_DELAY = 250;
const TIP_LOCK_DELAY = 220;

const SCROLL_KEYS = new Set([
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "PageUp",
  "PageDown",
  "Home",
  "End",
]);

function cancelShowTip() {
  if (tipShowTimer) {
    clearTimeout(tipShowTimer);
    tipShowTimer = null;
  }
  tipPendingEl = null;
}

function resetTipLock() {
  if (tipLockTimer) {
    clearTimeout(tipLockTimer);
    tipLockTimer = null;
  }
  tipLocked = false;
  tip.classList.remove("tip-locking", "tip-locked");
}

function hideTip() {
  cancelShowTip();
  resetTipLock();
  tip.style.display = "none";
  tip.classList.remove("has-wiki");
  tipSourceEl = null;
}

function isImportantTip(el) {
  if (!el) return false;
  if (el.dataset.tipImp === "1") return true;
  if (el.closest("#status") || el.closest("header")) return true;
  if (
    el.classList.contains("stat-alert") ||
    el.classList.contains("stat-inf") ||
    el.classList.contains("lack") ||
    el.classList.contains("blocked") ||
    el.classList.contains("locked") ||
    el.classList.contains("warn") ||
    el.classList.contains("bad")
  ) {
    return true;
  }
  if (el.matches('[data-a="ent"], [data-a="toggleAmb"], .diff')) return true;
  return false;
}

function canShowTipFor(el) {
  if (!el || !el.isConnected) return false;
  const mode = typeof getPref === "function" ? getPref("tipMode") : "all";
  if (mode === "off") return false;
  if (mode === "important" && !isImportantTip(el)) return false;
  const inTut = typeof tutActive !== "undefined" && tutActive;
  if (inTut) {
    const step = typeof TUT_STEPS !== "undefined" && TUT_STEPS[tutIndex];
    const targ = step && step.target;
    if (!targ || !el.closest(targ)) return false;
  }
  return true;
}

function showTipFor(el) {
  if (!canShowTipFor(el)) {
    hideTip();
    return;
  }
  if (el === tipSourceEl && tip.style.display === "block") return;

  resetTipLock();
  tipSourceEl = el;
  const inTut = typeof tutActive !== "undefined" && tutActive;
  let html = el.dataset.tip || "";
  const wk = el.dataset.wiki;
  let hasWikiLink = false;
  if (wk && !inTut && typeof WIKI !== "undefined") {
    const [c, k] = wk.split(":");
    const C = WIKI[c],
      A = C && C.articles[k];
    if (A) {
      html += `<div class="tip-wiki"><a data-wl="${wk}" title="Открыть в Кодексе">📖 ${esc(A.title)} →</a></div>`;
      hasWikiLink = true;
    }
  }
  const cRes = el.dataset.craftRes,
    cNeed = Number(el.dataset.craftNeed || 0);
  if (cRes && cNeed > 0 && !inTut && RES[cRes]) {
    const out = el.dataset.craftOut || cNeed;
    html += `<div class="tip-craft"><button type="button" class="btn btn-g btn-s" data-tip-craft="${cRes}:${cNeed}">⚒️ Создать +${out} ${RES[cRes][1]}</button></div>`;
  }
  html += `<div class="tip-lockbar"><i></i></div>`;

  tip.innerHTML = html;
  tip.style.display = "block";
  tip.classList.toggle("has-wiki", hasWikiLink || !!(cRes && cNeed > 0));

  const r = el.getBoundingClientRect();
  const tipW = tip.offsetWidth || 290;
  let x = clamp(
    r.left + r.width / 2 - tipW / 2,
    8,
    window.innerWidth - tipW - 12,
  );
  let y = r.bottom + 8;
  let pos = "below";
  if (y + (tip.offsetHeight || 80) + 12 > window.innerHeight) {
    y = r.top - (tip.offsetHeight || 80) - 8;
    pos = "above";
  }
  if (y < 8) y = 8;
  tip.dataset.pos = pos;
  tip.style.left = x + "px";
  tip.style.top = y + "px";

  // Появляется полупрозрачной (.tip-locking), через 220мс становится чёткой (.tip-locked)
  void tip.offsetWidth;
  tip.classList.add("tip-locking");
  tipLockTimer = setTimeout(() => {
    tipLockTimer = null;
    if (tip.style.display === "block" && tipSourceEl === el) {
      tipLocked = true;
      tip.classList.remove("tip-locking");
      tip.classList.add("tip-locked");
    }
  }, TIP_LOCK_DELAY);

  tip.querySelectorAll("[data-wl]").forEach((a) => {
    a.onclick = (ev) => {
      ev.preventDefault();
      const [cc, kk] = a.dataset.wl.split(":");
      if (typeof openWiki === "function") {
        openWiki(cc, kk);
        hideTip();
      }
    };
  });
  tip.querySelectorAll("[data-tip-craft]").forEach((b) => {
    b.onclick = (ev) => {
      ev.preventDefault();
      const [id, need] = b.dataset.tipCraft.split(":");
      const srcEl = tipSourceEl || b;
      hideTip();
      if (typeof runQuickCraft === "function")
        runQuickCraft(id, Number(need), srcEl);
    };
  });
}

function scheduleShowTip(el) {
  if (!canShowTipFor(el)) return;
  if (el === tipSourceEl && tip.style.display === "block") return;
  if (el === tipPendingEl && tipShowTimer) return;

  // Если перешли на другой элемент — старую подсказку и прошлый таймер сразу сбрасываем
  hideTip();
  tipPendingEl = el;
  tipShowTimer = setTimeout(() => {
    tipShowTimer = null;
    const target = tipPendingEl;
    tipPendingEl = null;
    if (!target || !target.isConnected) return;
    if (typeof pointerHeld !== "undefined" && pointerHeld) return;
    showTipFor(target);
  }, TIP_SHOW_DELAY);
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

function dismissTipOnScroll() {
  hideTip();
  document.body.classList.add("is-scrolling");
}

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
