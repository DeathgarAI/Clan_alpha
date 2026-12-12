"use strict";

/* === ИНФРАСТРУКТУРА ПОДКЛЮЧАЕМЫХ ПО ЭПОХАМ ПАКОВ ИВЕНТОВ === */
/* Событие может (опционально) нести поле `era` — тогда оно работает только в указанных эпохах.
   События БЕЗ поля `era` работают как раньше (доступны во всех эпохах) — поведение 1:1.
   Поддерживаемые форматы era: число (одна эпоха) | массив [0,2,3] | {min,max} (диапазон).
   Паки ивентов будущих эпох подключаются через registerEvents(arr) — пушит в EVENTS с дедупом по id. */
function eraMatches(eraSpec, era) {
  if (eraSpec == null) return true;
  if (typeof eraSpec === "number") return era === eraSpec;
  if (Array.isArray(eraSpec)) return eraSpec.includes(era);
  if (typeof eraSpec === "object") {
    const min = eraSpec.min != null ? eraSpec.min : -Infinity;
    const max = eraSpec.max != null ? eraSpec.max : Infinity;
    return era >= min && era <= max;
  }
  return true;
}
function registerEvents(arr) {
  if (!Array.isArray(arr)) return;
  for (const e of arr) {
    if (e && e.id && !EVENTS.some((x) => x.id === e.id)) EVENTS.push(e);
  }
}
function triggerEventById(eid, vars) {
  const ev = EVENTS.find((e) => e.id === eid);
  if (!ev) return;
  vars = Object.assign({}, vars || {});
  if (eid === "defeat") {
    const minF = 20 + S.stage * 15;
    vars.minFood = minF;
    const reqFood = Math.max(minF, Math.round(foodUnits() * 0.2));
    vars.hasFood = foodUnits() + 1e-6 >= reqFood;
    vars.dueMats = {};
    let totalMats = 0;
    for (const k in S.res) {
      if (RES[k] && RES[k][2] !== "food" && stock(k) > 0) {
        totalMats += stock(k);
        const amt = Math.round(stock(k) * 0.15 * 10) / 10;
        if (amt > 0) vars.dueMats[k] = amt;
      }
    }
    const hasOuter = !!(
      S.map &&
      Array.isArray(S.map.tiles) &&
      S.map.tiles.some(
        (t) =>
          t.owned &&
          (Math.abs(t.x - S.map.cx) > 1 || Math.abs(t.y - S.map.cy) > 1),
      )
    );
    vars.takeLand = !vars.hasFood && hasOuter;
    vars.canTribute = vars.hasFood || vars.takeLand || totalMats >= 10;
    vars.dueFood = vars.hasFood
      ? reqFood
      : Math.round(foodUnits() * 0.5 * 10) / 10;
  } else if (eid === "fire") {
    vars.dueHides = Math.round(stock("hides") * 0.7 * 10) / 10;
    vars.dueWood = Math.round(stock("wood") * 0.35 * 10) / 10;
  } else if (eid === "grumble") {
    vars.minFood = Math.max(4, Math.round(popTotal() * 0.5));
    vars.dueFood = Math.max(vars.minFood, Math.round(foodUnits() * 0.25));
  } else if (eid === "refugees") {
    vars.minFood = 10 + S.stage * 3;
    vars.dueFood = Math.max(vars.minFood, Math.round(foodUnits() * 0.25));
  } else if (eid === "rebellion") {
    vars.minFood = Math.max(4, Math.round(popTotal() * 0.5));
    let mats = 0;
    for (const k in S.res) if (RES[k] && RES[k][2] !== "food") mats += stock(k);
    vars.canPay = foodUnits() >= vars.minFood || mats >= 8;
    vars.dueFood =
      foodUnits() >= vars.minFood
        ? Math.max(vars.minFood, Math.round(foodUnits() * 0.3))
        : Math.round(foodUnits() * 0.3 * 10) / 10;
    vars.dueMats = {};
    for (const k in S.res) {
      if (RES[k] && RES[k][2] !== "food" && stock(k) > 0) {
        const amt = Math.round(stock(k) * 0.15 * 10) / 10;
        if (amt > 0) vars.dueMats[k] = amt;
      }
    }
  }
  if (!S.regenUsed) S.regenUsed = {};
  S.regenUsed[eid] = S.tick;
  S.pendingDecision = { eid, vars };
  save(true);
  renderDecision();
  SFX.event();
}
function maybeEvent() {
  if (S.pendingDecision || S.gameOver || S.succession) return;
  const jobCand = alive().find((p) => p.pendingJobPick && !p.job);
  if (jobCand) {
    jobCand.pendingJobPick = false;
    triggerEventById("childGrown", { pid: jobCand.id });
    return;
  }
  S.eventCd--;
  if (S.eventCd > 0) return;
  S.eventCd = (S.diff === "soft" ? 10 : 7) + irnd(8);
  const pool = EVENTS.filter(
    (e) =>
      e.w > 0 &&
      e.cond() &&
      (e.era == null || eraMatches(e.era, S.era)) &&
      !(S.regenUsed[e.id] && S.tick - S.regenUsed[e.id] < e.cd),
  );
  if (!pool.length) return;
  let tot = 0;
  pool.forEach((e) => (tot += e.w));
  let roll = rnd() * tot;
  for (const e of pool) {
    roll -= e.w;
    if (roll <= 0) {
      S.regenUsed[e.id] = S.tick;
      triggerEventById(e.id, {});
      return;
    }
  }
}
function resolveChoice(i) {
  const pd = S.pendingDecision;
  if (!pd) return;
  const ev = EVENTS.find((e) => e.id === pd.eid);
  if (!ev || !ev.ch[i]) return;
  const vars = pd.vars || {};
  if (ev.ch[i].cond && !ev.ch[i].cond(vars)) return;
  if (ev.ch[i].disabled && ev.ch[i].disabled(vars)) return;
  const sel = typeof $ === "function" ? $("decJobSel") : null;
  const hSel = typeof $ === "function" ? $("decHeirSel") : null;
  if (hSel) vars.pickedHeir = +hSel.value;
  if (sel) vars.pickedJob = sel.value;
  S.pendingDecision = null;
  $("decision").innerHTML = "";
  ev.ch[i].fx(vars);
  rebuildTerritory();
  markAll();
  renderAll();
  save(true);
}
/* === БЕЗОПАСНЫЙ ЭКСПОРТ ДЛЯ VITEST (в браузере module не определён, блок пропускается) === */
/* === НЕ УДАЛЯТЬ, НУЖНО ДЛЯ ТЕСТИРОВАНИЯ === */
if (typeof module !== "undefined" && module.exports) {
  Object.assign(globalThis, {
    triggerEventById,
    maybeEvent,
    resolveChoice,
    eraMatches,
    registerEvents,
  });
  module.exports = {
    triggerEventById,
    maybeEvent,
    resolveChoice,
    eraMatches,
    registerEvents,
  };
}
