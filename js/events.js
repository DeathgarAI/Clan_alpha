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

function eraMetalOffer(amt) {
  for (const k of ["steel", "iron", "bronze", "copper"]) {
    if (stock(k) >= amt) return [k, amt];
  }
  return null;
}
function eraScale(base) {
  return Math.max(1, Math.round(base * (1 + S.era * 0.25 + S.stage * 0.35)));
}

function eraFoodCost(base) {
  return Math.max(
    eraScale(base),
    Math.round(popTotal() * (0.45 + S.era * 0.08)),
  );
}

function eraXpGain(base) {
  return Math.round(base * (1 + S.era * 0.15));
}
function prepareEventVars(eid, vars) {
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
  } else if (eid === "feast") {
    vars.minFood = Math.max(15, Math.round(popTotal() * 2));
    vars.dueFood = Math.max(vars.minFood, Math.round(foodUnits() * 0.15));
  } else if (eid === "comet") {
    vars.minFood = Math.max(10, Math.round(popTotal() * 1.0) + S.stage * 5);
    vars.dueFood = Math.max(vars.minFood, Math.round(foodUnits() * 0.08));
    vars.duePaper = 1 + Math.floor(S.stage / 2);
    vars.knGain = Math.round((6 + S.era * 4) * knMult());
  } else if (eid === "trader") {
    vars.minFood = Math.max(15, Math.round(popTotal() * 1.2) + S.stage * 8);
    vars.dueFoodBig = Math.max(vars.minFood, Math.round(foodUnits() * 0.1));
    vars.dueFoodSmall = Math.max(5, Math.round(vars.dueFoodBig * 0.35));
    vars.oreGain = 6 + S.stage * 4 + S.era * 2;
    vars.knBig = Math.round((4 + S.era * 3) * knMult());
    vars.knSmall = Math.round((3 + S.era * 2) * knMult());
    vars.knTiny = Math.max(1, Math.round(1 * knMult()));
  } else if (eid === "wolves") {
    vars.dueMeat = Math.max(8, Math.round(popTotal() * 0.8) + S.stage * 4);
  } else if (eid === "matchmake") {
    vars.dueFood = Math.max(12 + S.stage * 5, Math.round(popTotal() * 1.0));
  } else if (eid === "rulerSick") {
    vars.dueHerbs = 2 + S.stage;
  } else if (eid === "plague") {
    vars.dueHerbs = 4 + S.stage * 2;
  } else if (eid === "goldvein") {
    vars.dueWood = 6 + S.stage * 4;
  } else if (eid === "inspiration") {
    vars.dueFood = Math.max(2, Math.round(popTotal() * 0.25) + S.stage * 2);
    vars.duePaper = 1 + Math.floor(S.stage / 2);
    vars.dueFlint = 2 + S.stage * 2;
    vars.knGain = Math.round((5 + S.era * 4) * knMult());
    vars.knSmall = Math.max(2, Math.round(2 * knMult()));
  } else if (eid === "contact") {
    vars.knGain = Math.round((40 + S.era * 15) * knMult());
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
  return vars;
}

function enqueueDecision(eid, vars) {
  const ev = EVENTS.find((e) => e.id === eid);
  if (!ev) return;
  if (!Array.isArray(S.decisionQueue)) S.decisionQueue = [];

  // Защита от дублей выбора профессии/эволюции для одного и того же персонажа
  if (
    (eid === "childGrown" || eid === "evolveChoice") &&
    vars &&
    vars.pid != null
  ) {
    if (
      S.decisionQueue.some(
        (d) => d.eid === eid && d.vars && d.vars.pid === vars.pid,
      )
    ) {
      return;
    }
  }

  vars = prepareEventVars(eid, vars);

  if (!S.regenUsed) S.regenUsed = {};
  S.regenUsed[eid] = S.tick;

  S.decisionQueue.push({ eid, vars });

  if (S.decisionQueue.length === 1) {
    S.decisionBatchDone = 0;
    S.decisionBatchTotal = 1;
  } else {
    S.decisionBatchTotal = Math.max(
      S.decisionBatchTotal || 0,
      S.decisionBatchDone + S.decisionQueue.length,
    );
  }

  S.pendingDecision = S.decisionQueue[0];
  save(true);
  if (typeof renderDecision === "function") renderDecision();
  if (typeof SFX !== "undefined" && SFX.event) SFX.event();
}

function triggerEventById(eid, vars) {
  enqueueDecision(eid, vars);
}

function maybeEvent() {
  if (
    S.pendingDecision ||
    (Array.isArray(S.decisionQueue) && S.decisionQueue.length > 0) ||
    S.gameOver ||
    S.succession
  )
    return;

  // Опрос детей правящего рода, ожидающих выбора профессии
  const pendingKids = alive().filter(
    (p) =>
      p.pendingJobPick &&
      !p.job &&
      (typeof isPlayerControlled !== "function" || isPlayerControlled(p)),
  );
  if (pendingKids.length > 0) {
    pendingKids.forEach((k) => {
      k.pendingJobPick = false;
      enqueueDecision("childGrown", { pid: k.id });
    });
    return;
  }

  S.eventCd--;
  if (S.eventCd > 0) return;
  S.eventCd = (S.diff === "soft" ? 10 : 7) + irnd(8);
  if (!S.regenUsed || typeof S.regenUsed !== "object") S.regenUsed = {};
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
      enqueueDecision(e.id, {});
      return;
    }
  }
}

function resolveChoice(i) {
  if (!Array.isArray(S.decisionQueue)) S.decisionQueue = [];
  const current = S.pendingDecision || S.decisionQueue[0];
  if (!current) return;
  const ev = EVENTS.find((e) => e.id === current.eid);
  if (!ev || !ev.ch[i]) return;
  const vars = current.vars || {};
  if (ev.ch[i].cond && !ev.ch[i].cond(vars)) return;
  if (ev.ch[i].disabled && ev.ch[i].disabled(vars)) return;

  const sel = typeof $ === "function" ? $("decJobSel") : null;
  const hSel = typeof $ === "function" ? $("decHeirSel") : null;
  if (hSel) vars.pickedHeir = +hSel.value;
  if (sel) vars.pickedJob = sel.value;

  // Выполняем выбор
  ev.ch[i].fx(vars);

  // Снимаем решённое событие с очереди
  if (S.decisionQueue.length > 0) {
    S.decisionQueue.shift();
  }
  S.decisionBatchDone = (S.decisionBatchDone || 0) + 1;

  if (S.decisionQueue.length > 0) {
    // В очереди ещё есть события — переходим к следующему
    S.pendingDecision = S.decisionQueue[0];
  } else {
    // Все решения приняты
    S.pendingDecision = null;
    S.decisionBatchDone = 0;
    S.decisionBatchTotal = 0;
    if ($("decision")) $("decision").innerHTML = "";
  }

  rebuildTerritory();
  markAll();
  renderAll();
  save(true);
}

/* === БЕЗОПАСНЫЙ ЭКСПОРТ ДЛЯ VITEST === */
if (typeof module !== "undefined" && module.exports) {
  Object.assign(globalThis, {
    prepareEventVars,
    enqueueDecision,
    triggerEventById,
    maybeEvent,
    resolveChoice,
    eraMatches,
    registerEvents,
    eraMetalOffer,
    eraScale,
    eraFoodCost,
    eraXpGain,
  });
  module.exports = {
    prepareEventVars,
    enqueueDecision,
    triggerEventById,
    maybeEvent,
    resolveChoice,
    eraMatches,
    registerEvents,
    eraMetalOffer,
    eraScale,
    eraFoodCost,
    eraXpGain,
  };
}
