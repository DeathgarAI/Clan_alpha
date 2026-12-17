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
  const ev = EVENTS.find((e) => e.id === eid);
  if (ev && typeof ev.prep === "function") ev.prep(vars);
  return vars;
}

function addEventPressure(eid, opts = {}) {
  if (!S || !eid) return;
  if (!S.flags) S.flags = {};
  if (!S.flags.evPress || typeof S.flags.evPress !== "object") {
    S.flags.evPress = {};
  }
  const mult = Math.max(0.2, Number(opts.mult) || 1);
  const add = Math.max(0, Number(opts.add) || 0);
  const ticks = Math.max(4, Math.round(Number(opts.ticks) || 36));
  const until = S.tick + ticks;
  const prev = S.flags.evPress[eid];
  if (prev && prev.until > S.tick) {
    prev.mult = mult >= 1 ? Math.min(5, Math.max(prev.mult || 1, mult)) : mult;
    prev.add = Math.min(14, (prev.add || 0) + add);
    prev.until = Math.max(prev.until, until);
    prev.relaxCond = !!(prev.relaxCond || opts.relaxCond);
    if (opts.src) prev.src = opts.src;
  } else {
    S.flags.evPress[eid] = {
      mult: Math.min(5, mult),
      add: Math.min(14, add),
      until,
      relaxCond: !!opts.relaxCond,
      src: opts.src || null,
    };
  }
}

function hasEventPressure(eid) {
  if (!S || !S.flags || !S.flags.evPress) return false;
  const pr = S.flags.evPress[eid];
  if (!pr) return false;
  if (pr.until <= S.tick) {
    delete S.flags.evPress[eid];
    return false;
  }
  return true;
}

function consumeEventPressure(eid) {
  if (!S || !S.flags || !S.flags.evPress) return null;
  const pr = S.flags.evPress[eid];
  if (!pr) return null;
  delete S.flags.evPress[eid];
  return pr.until > S.tick ? pr : null;
}

function clearEventPressure(eid) {
  if (S && S.flags && S.flags.evPress) delete S.flags.evPress[eid];
}

function evalEventWeight(e) {
  let w = typeof e.w === "function" ? e.w() : e.w;
  if (!(w > 0)) return 0;
  if (S && S.flags && S.flags.evPress && S.flags.evPress[e.id]) {
    const pr = S.flags.evPress[e.id];
    if (pr.until > S.tick) w = w * (pr.mult || 1) + (pr.add || 0);
    else delete S.flags.evPress[e.id];
  }
  return Math.max(0, w);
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

  const pr = consumeEventPressure(eid);
  if (pr && pr.src) {
    vars = Object.assign({ fromPressure: pr.src }, vars || {});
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

  // Опрос подростков, ожидающих выбора профессии (любого рода)
  const pendingKids = alive().filter((p) => p.pendingJobPick && !p.job);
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
  const pool = EVENTS.map((e) => ({ e, w: evalEventWeight(e) })).filter(
    ({ e, w }) =>
      w > 0 &&
      e.cond() &&
      (e.era == null || eraMatches(e.era, S.era)) &&
      !(S.regenUsed[e.id] && S.tick - S.regenUsed[e.id] < e.cd),
  );
  const surplusSlot =
    typeof evalSurplusSlot === "function" ? evalSurplusSlot() : null;
  let tot = surplusSlot ? surplusSlot.w : 0;
  pool.forEach((x) => (tot += x.w));
  if (tot <= 0) return;
  let roll = rnd() * tot;
  if (surplusSlot) {
    roll -= surplusSlot.w;
    if (roll <= 0) {
      const picked = surplusSlot.pick();
      if (picked) {
        if (!S.flags) S.flags = {};
        S.flags.lastSurplusTick = S.tick;
        enqueueDecision(picked.id, {});
        return;
      }
    }
  }
  for (const x of pool) {
    roll -= x.w;
    if (roll <= 0) {
      enqueueDecision(x.e.id, {});
      return;
    }
  }
}

function advanceDecisionQueue() {
  if (!S) return;
  if (!Array.isArray(S.decisionQueue)) S.decisionQueue = [];
  if (S.decisionQueue.length > 0) {
    if (!S.pendingDecision || S.decisionQueue[0] === S.pendingDecision) {
      S.decisionQueue.shift();
    } else {
      const idx = S.decisionQueue.indexOf(S.pendingDecision);
      if (idx >= 0) S.decisionQueue.splice(idx, 1);
      else S.decisionQueue.shift();
    }
  }
  S.decisionBatchDone = (S.decisionBatchDone || 0) + 1;

  if (S.decisionQueue.length > 0) {
    S.pendingDecision = S.decisionQueue[0];
  } else {
    S.pendingDecision = null;
    S.decisionBatchDone = 0;
    S.decisionBatchTotal = 0;
    const decEl = typeof $ === "function" ? $("decision") : null;
    if (decEl) decEl.innerHTML = "";
  }
}

function skipBrokenDecision(eid, phase, err) {
  console.error(`Ошибка события (${phase}):`, eid, err);
  advanceDecisionQueue();
  if (typeof toast === "function") {
    toast("Событие пропущено из-за ошибки", "bad", "⚠️");
  }
}

function resolveChoice(i) {
  if (!S) return;
  if (!Array.isArray(S.decisionQueue)) S.decisionQueue = [];
  const current = S.pendingDecision || S.decisionQueue[0];
  if (!current) return;
  const ev = EVENTS.find((e) => e.id === current.eid);
  const vars = current.vars || {};
  if (!ev) {
    skipBrokenDecision(
      current.eid,
      "resolve:missing",
      new Error("Event not found"),
    );
    if (typeof rebuildTerritory === "function") rebuildTerritory();
    if (typeof markAll === "function") markAll();
    if (typeof renderAll === "function") renderAll();
    if (typeof save === "function") save(true);
    return;
  }
  if (!Array.isArray(ev.ch) || !ev.ch[i]) return;
  try {
    if (ev.ch[i].cond && !ev.ch[i].cond(vars)) return;
    if (ev.ch[i].disabled && ev.ch[i].disabled(vars)) return;
  } catch (err) {
    skipBrokenDecision(current.eid, "resolve:cond", err);
    if (typeof rebuildTerritory === "function") rebuildTerritory();
    if (typeof markAll === "function") markAll();
    if (typeof renderAll === "function") renderAll();
    if (typeof save === "function") save(true);
    return;
  }

  const sel = typeof $ === "function" ? $("decJobSel") : null;
  const hSel = typeof $ === "function" ? $("decHeirSel") : null;
  if (hSel) vars.pickedHeir = +hSel.value;
  if (sel) vars.pickedJob = sel.value;

  // Выполняем выбор
  try {
    ev.ch[i].fx(vars);
    advanceDecisionQueue();
  } catch (err) {
    skipBrokenDecision(current.eid, "resolve:fx", err);
  }

  if (typeof rebuildTerritory === "function") rebuildTerritory();
  if (typeof markAll === "function") markAll();
  if (typeof renderAll === "function") renderAll();
  if (typeof save === "function") save(true);
}

/* === БЕЗОПАСНЫЙ ЭКСПОРТ ДЛЯ VITEST === */
if (typeof module !== "undefined" && module.exports) {
  Object.assign(globalThis, {
    prepareEventVars,
    addEventPressure,
    hasEventPressure,
    consumeEventPressure,
    clearEventPressure,
    evalEventWeight,
    enqueueDecision,
    triggerEventById,
    maybeEvent,
    advanceDecisionQueue,
    skipBrokenDecision,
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
    addEventPressure,
    hasEventPressure,
    consumeEventPressure,
    clearEventPressure,
    evalEventWeight,
    enqueueDecision,
    triggerEventById,
    maybeEvent,
    advanceDecisionQueue,
    skipBrokenDecision,
    resolveChoice,
    eraMatches,
    registerEvents,
    eraMetalOffer,
    eraScale,
    eraFoodCost,
    eraXpGain,
  };
}
