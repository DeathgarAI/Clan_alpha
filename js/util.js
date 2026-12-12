"use strict";
/* ============================ УТИЛИТЫ ============================ */
const $ = (id) => document.getElementById(id);

/* --- Сидируемый ГПСЧ (mulberry32) -------------------------------------------
 * По умолчанию _rng = Math.random — поведение в браузере НЕ меняется.
 * setRng(fn) подменяет генератор: её вызывает newGame() с mulberry32(seed),
 * чтобы игра была воспроизводимой при сохранении/загрузке и в тестах.
 * getRng() — текущая функция (нужна для подмены в тестах).
 */
function mulberry32(seed, state) {
  let a = (state != null ? state : seed) >>> 0;
  const fn = function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  fn.getState = () => a >>> 0;
  fn.setState = (s) => {
    a = s >>> 0;
  };
  return fn;
}
let _rng = Math.random;
function setRng(rng) {
  _rng = rng;
}
function getRng() {
  return _rng;
}
const rnd = () => _rng();
const uiRnd = () => Math.random();
const irnd = (n) => (n > 0 ? Math.floor(_rng() * n) : 0);
const pick = (a) => (!a || !a.length ? undefined : a[irnd(a.length)]);
const chance = (p) => _rng() < p;

const clamp = (v, a, b) => {
  const lo = Math.min(a, b),
    hi = Math.max(a, b);
  if (typeof v !== "number" || Number.isNaN(v)) return lo;
  return Math.max(lo, Math.min(hi, v));
};
const esc = (s) =>
  String(s).replace(
    /[&<>"]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c],
  );
function fmt(n) {
  if (typeof n !== "number" || !Number.isFinite(n)) return "—";
  if (Math.abs(n) < 1e4) return String(Math.floor(n));
  const sign = n < 0 ? "-" : "";
  const a = Math.floor(Math.abs(n));
  const tiers = [
    [1e18, "Квнт"],
    [1e15, "Квдр"],
    [1e12, "Трлн"],
    [1e9, "Млрд"],
    [1e6, "М"],
    [1e3, "к"],
  ];
  for (const [lim, suf] of tiers) {
    if (a >= lim) return sign + (a / lim).toFixed(1) + suf;
  }
  return sign + String(a);
}
function fmt1(n) {
  return (n >= 0 ? "+" : "−") + Math.abs(n).toFixed(1);
}
let S = null;
/* Навык: база 100%, +5% за уровень. */
const skillMult = (l) => 1 + l * 0.05;
const stock = (id) => (S ? S.res[id] || 0 : 0);
function addRes(id, n) {
  if (!id || (typeof RES !== "undefined" && !RES[id])) return;
  if (!Number.isFinite(n)) return;
  if (!Number.isFinite(S.res[id])) S.res[id] = 0;
  S.res[id] += n;
  if (S.res[id] > 0.05) S.seen[id] = 1;
  if (S.res[id] < 0) S.res[id] = 0;
}
function canPay(cost) {
  for (const k in cost) if (stock(k) + 1e-6 < cost[k]) return false;
  return true;
}
function pay(cost) {
  if (!canPay(cost)) return false;
  for (const k in cost) addRes(k, -cost[k]);
  return true;
}
function foodUnits() {
  let u = 0;
  FOOD_ORDER.forEach((f) => (u += stock(f) * RES[f][4]));
  return u;
}
function removeFood(units) {
  let rem = units;
  for (const f of FOOD_ORDER) {
    const nut = RES[f][4];
    const take = Math.min(stock(f), rem / nut);
    addRes(f, -take);
    rem -= take * nut;
    if (rem <= 0.001) break;
  }
  return rem <= 0.05;
}
const byId = (id) =>
  typeof S !== "undefined" && S && S.people
    ? S.people.find((p) => p.id === id)
    : undefined;
const alive = () => S.people.filter((p) => p.alive);
const ruler = () => (S.rulerId != null ? byId(S.rulerId) : null);
const age = (p) => Math.floor((S.tick - p.birth) / 4);
const lvl = (p, sk) => Math.floor((p.sk[sk] || 0) / 12);
function jlvl(p, j) {
  let sk = JOBS[j].sk;
  let l = lvl(p, sk);
  while (SKILLS[sk] && SKILLS[sk][2]) {
    sk = SKILLS[sk][2];
    l = Math.max(l, lvl(p, sk));
  }
  return l;
}
const kidsOf = (id) =>
  alive().filter((p) => p.parents && p.parents.includes(id));
const spouseOf = (p) =>
  p && p.alive && p.spouse != null ? byId(p.spouse) : null;
const popTotal = () => S.demo.a + S.demo.c + S.demo.e + alive().length;
function submittedPop() {
  return S.world.ents.reduce(
    (s, e) =>
      s +
      (["conquered", "assimilated", "vassal"].includes(e.status) ? e.pop : 0),
    0,
  );
}
const realmPop = () =>
  popTotal() + S.holdings.reduce((s, h) => s + h.pop, 0) + submittedPop();
const eraAvg = () => 2 + S.era * 2;
const bcount = (id) => S.bld[id] || 0;
const has = (id) => !!S.tech[id];
const jobUnlocked = (j) => !JOBS[j].t || has(JOBS[j].t);
/* Ресурсная доступность профессии (вода, лес, зверь). */
function jobReady(j) {
  if (!jobUnlocked(j))
    return {
      ok: false,
      why: "🔒 " + (TECHS.find((t) => t[0] === JOBS[j].t) || [, "знание"])[1],
    };
  if (j === "fish") {
    if (!T || !T.water)
      return { ok: false, why: "🚫 нет водоёма во владениях" };
    if (T.fishTotal < 1)
      return { ok: false, why: "🚫 рыба выловлена — нужен рыбовод" };
  }
  if (j === "wood" && T && T.trees < 1)
    return { ok: false, why: "🚫 лес вырублен — нужен лесничий" };
  if (j === "hunt" && T && T.animalTotal < 1)
    return { ok: false, why: "🚫 дичь выбита — нужен загон" };
  if (j === "fishfarmer" && (!T || !T.water))
    return { ok: false, why: "🚫 нет водоёма" };
  return { ok: true, why: "" };
}
const recUnlocked = (r) =>
  (!r.t || has(r.t)) && (!r.need || bcount(r.need) > 0);
const namedWorkers = (j) =>
  alive().filter(
    (p) => p.job === j && p.id !== S.rulerId && age(p) >= 12 && age(p) < 70,
  );
function workersOf(j) {
  const nw = namedWorkers(j);
  const ab = S.jobs[j] || 0;
  let sum = 0;
  nw.forEach((p) => (sum += jlvl(p, j)));
  return {
    named: nw,
    ab,
    count: nw.length + ab,
    avg: (sum + ab * eraAvg()) / Math.max(1, nw.length + ab),
  };
}
function assigned() {
  const abstractFree = Math.max(
    0,
    S.demo.a - Object.values(S.jobs).reduce((s, v) => s + v, 0),
  );
  let namedIdle = 0;
  alive().forEach((p) => {
    if (p.id !== S.rulerId && age(p) >= 12 && age(p) < 70 && !p.job)
      namedIdle++;
  });
  return { abstractFree, namedIdle };
}
const housingCap = () => 2 + bcount("hut") * 4 + S.stage * 10;
const buildQueueMax = () => 3 + (S ? S.stage || 0 : 0);
const scoutCost = () =>
  Math.round((5 + S.stage * 4) * (has("ocean") ? 0.6 : 1));
function rulingDyn() {
  const r = ruler();
  return r && r.dyn != null ? S.dyn.find((d) => d.id === r.dyn) : null;
}
const submitted = () =>
  S.world.ents.filter((e) =>
    ["conquered", "assimilated", "vassal"].includes(e.status),
  );
const knMult = () => 1 + Math.min(2, realmPop() * 0.008);
const stageBasePop = (s) =>
  s <= 0 ? 2 : Math.round(25 * Math.pow(3.1, s - 1));
function warHeat() {
  if (!S) return 1;
  const w = S.world.ents.some((e) => e.status === "war");
  const r = S.flags.lastCombat != null && S.tick - S.flags.lastCombat < 6;
  return w || r ? 2.5 : 1;
}
function prestige() {
  const nonVassalSub = S.world.ents.filter(
    (e) => e.status === "conquered" || e.status === "assimilated",
  ).length;
  let p =
    S.stage * 25 +
    (rulingDyn() ? rulingDyn().rep : 0) * 0.4 +
    bcount("palace") * 15 +
    bcount("temple") * 5 +
    bcount("library") * 2 +
    bcount("walls") * 2 +
    bcount("uni") * 4 +
    bcount("factory") * 3 +
    bcount("power") * 5 +
    bcount("launchpad") * 15 +
    (Array.isArray(S.lands) ? S.lands.length : 0) * 8 +
    Math.log10(Math.max(1, realmPop())) * 6 +
    Object.keys(S.tech).length * 0.6 +
    nonVassalSub * 5;
  if (has("fusion")) p += 20;
  if (stock("warp") >= 1) p += 50;
  return Math.max(0, p - (S.prestigeSpent || 0));
}

function toolDemand(id) {
  if (!S) return 0;
  const wc = workersOf("warrior").count;
  const woodKnap = workersOf("wood").count + workersOf("knap").count;
  const hunters = workersOf("hunt").count;
  const fishers = workersOf("fish").count;
  const farmers = workersOf("farmer").count;
  const sailors = workersOf("sailor").count;
  const pop = popTotal();
  switch (id) {
    case "axe":
      return Math.max(0, woodKnap * 2 - stock("bronzetool") * 2);
    case "bronzetool":
      return woodKnap;
    case "spear": {
      const betterWeapons =
        stock("bronzesword") + stock("steelsword") + stock("musket");
      const warNeed = Math.max(0, wc - betterWeapons);
      return hunters + warNeed;
    }
    case "net":
      return fishers * 4;
    case "plow":
      return Math.min(3, Math.max(farmers > 0 ? 1 : 0, farmers));
    case "sail":
      return Math.min(3, Math.max(sailors > 0 ? 1 : 0, sailors));
    case "clothes":
      return Math.ceil(pop * 0.3);
    case "bronzesword":
    case "steelsword":
    case "musket":
      return wc;
    case "armor":
      return Math.min(10, Math.max(wc > 0 ? 1 : 0, wc));
    case "trap":
      return 6;
    case "basket":
    case "pot":
      return 4;
    case "book":
      return 10;
    default:
      if (typeof ITEM_CAPS !== "undefined" && ITEM_CAPS[id] != null)
        return ITEM_CAPS[id];
      return 0;
  }
}
function vassalReq(e) {
  const amb =
    e && e.personality && e.personality.ambition != null
      ? e.personality.ambition
      : 0.5;
  const need =
    e.stage * 25 +
    Math.round(Math.log10(Math.max(10, e.pop)) * 8) +
    Math.round(Math.log10(1 + Math.max(0, e.mil)) * 12 + amb * 6);
  const cost = Math.max(4, Math.round(need * 0.25));
  const minMil = e.mil * 1.25;
  const minPresForForce = e.stage * 22;
  return { need, cost, minMil, minPresForForce };
}
function militaryPower() {
  const w = workersOf("warrior");
  if (w.count === 0) return 0;
  let p = w.count * skillMult(w.avg);
  const tiers = [
    ["musket", 2.2],
    ["steelsword", 1.4],
    ["bronzesword", 0.7],
    ["spear", 0.25],
  ];
  for (const [t, b] of tiers) {
    const st = stock(t);
    if (st > 0) {
      p *= 1 + b * Math.min(1, st / w.count);
      break;
    }
  }
  if (has("chariot")) p *= 1.2;
  if (has("siege")) p *= 1.2;
  if (has("aviation")) p *= 1.3;
  p *= 0.7 + (S.stability / 100) * 0.5;
  const r = ruler();
  if (r && r.traits.includes("wrath")) p *= 1.1;
  S.world.ents.forEach((e) => {
    if (e.status === "vassal") p += e.mil * 0.25;
  });
  return p;
}
const defensePower = () =>
  militaryPower() +
  bcount("walls") * 8 +
  Math.min(10, stock("armor")) * 4 +
  S.stage * 3 +
  2;
function log(cat, icon, html) {
  if (S && S.__testMode) {
    S.log.push({
      y: Math.floor(S.tick / 4) + 1,
      s: S.tick % 4,
      cat,
      icon,
      html,
    });
    if (S.log.length > 160) S.log.shift();
    return;
  }
  const y = Math.floor(S.tick / 4) + 1,
    s = S.tick % 4;
  const e = { y, s, cat, icon, html };
  S.log.push(e);
  if (S.log.length > 160) S.log.shift();
  appendLogNode(e);
  if (!chronVisible()) {
    S.ui.unread = (S.ui.unread || 0) + 1;
    D.tabs = 1;
  }
}
function toast(msg, type = "info", icon) {
  if (S && S.__testMode) return;
  const t = document.createElement("div");
  t.className = "toast t-" + type;
  const iEl = document.createElement("span");
  iEl.textContent =
    icon || { ok: "✅", bad: "⚠️", warn: "🔶", info: "✦" }[type] || "✦";
  const mEl = document.createElement("span");
  mEl.textContent = String(msg);
  t.append(iEl, mEl);
  $("toasts").append(t);
  while ($("toasts").children.length > 4) $("toasts").firstChild.remove();
  setTimeout(() => {
    t.classList.add("out");
    setTimeout(() => t.remove(), 320);
  }, 4200);
}
function floaty(el, txt) {
  if (S && S.__testMode) return;
  const r = el.getBoundingClientRect();
  const f = document.createElement("div");
  f.className = "floaty";
  f.textContent = txt;
  f.style.left = r.left + r.width / 2 - 14 + "px";
  f.style.top = r.top - 6 + "px";
  document.body.append(f);
  setTimeout(() => f.remove(), 1000);
}

const PREFS_KEY = "rod_prefs_v1";
const DEFAULT_PREFS = {
  pauseTech: "chain",
  pauseBuild: "off",
  pauseEra: true,
  pauseWar: true,
  pauseCrisis: false,
  sfx: true,
  music: true,
  tipMode: "all", // "off" | "important" | "all"
};
function loadPrefs() {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (raw) {
      const d = JSON.parse(raw);
      if (d && typeof d === "object")
        return Object.assign({}, DEFAULT_PREFS, d);
    }
  } catch (e) {}
  return Object.assign({}, DEFAULT_PREFS);
}
function savePrefs(p) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(p));
  } catch (e) {}
}
function getPref(k) {
  return loadPrefs()[k];
}
function setPref(k, v) {
  const p = loadPrefs();
  p[k] = v;
  savePrefs(p);
  return p;
}
function resetPrefs() {
  const p = Object.assign({}, DEFAULT_PREFS);
  savePrefs(p);
  return p;
}
const GAME_PREFS_KEY = "rod_game_prefs_v1";
function loadGamePrefs() {
  try {
    const raw = localStorage.getItem(GAME_PREFS_KEY);
    if (raw) {
      const d = JSON.parse(raw);
      if (d && typeof d === "object") return d;
    }
  } catch (e) {}
  return {};
}
function saveGamePrefs(patch) {
  try {
    const cur = loadGamePrefs();
    if (patch && typeof patch === "object") Object.assign(cur, patch);
    else if (typeof S !== "undefined" && S) {
      cur.muted = !!S.muted;
      cur.diff = S.diff || cur.diff || "normal";
      if (S.autoCfg && typeof S.autoCfg === "object") {
        const cfg = Object.assign({}, S.autoCfg);
        delete cfg.ambassadors;
        cur.autoCfg = cfg;
      }
      if (S.autoLim && typeof S.autoLim === "object")
        cur.autoLim = Object.assign({}, S.autoLim);
      if (S.auto && typeof S.auto === "object")
        cur.auto = Object.assign({}, S.auto);
    }
    localStorage.setItem(GAME_PREFS_KEY, JSON.stringify(cur));
    return cur;
  } catch (e) {
    return {};
  }
}
function maybeAutoPause(kind, msg) {
  if (!S || S.__testMode || S.speed === 0) return;
  if (typeof tutActive !== "undefined" && tutActive) return;
  const p = loadPrefs();
  let hit = false;
  if (kind === "techEach") hit = p.pauseTech === "each";
  else if (kind === "techChain") hit = p.pauseTech === "chain";
  else if (kind === "buildEach") hit = p.pauseBuild === "each";
  else if (kind === "buildChain") hit = p.pauseBuild === "chain";
  else if (kind === "era") hit = !!p.pauseEra;
  else if (kind === "war") hit = !!p.pauseWar;
  else if (kind === "crisis") hit = !!p.pauseCrisis;
  if (hit && typeof pauseGame === "function") pauseGame(msg);
}

// Миграция сохранений

const VALID_OVERLAYS = ["own", "diplomacy", "trees", "animals", "fish", "min"];

/* === ОСНОВА СИСТЕМЫ АВТОМАТИЗАЦИИ === */
const AUTO_DEFAULTS = {
  master: true, // Главный рубильник (false = всё строго вручную)
  // Этап 2: базовая рутина
  idleAssign: "off", // Куда девать свободные руки (💤): "off" | "food" | "balanced" | "<jobId>"
  builderReserve: false, // Временно переводить 1–2 рабочих на активную стройку
  winterFood: false, // Зимой при минусе еды временно усиливать добычу пищи
  ecoGuard: false, // «Бережный промысел»: не добивать лес, дичь и рыбу в ноль
  craftLimits: true, // Лимиты в авто-крафте и защита минимального сырья
  craftLimitDef: 20, // Целевой запас по умолчанию для авто-крафта
  craftRawMin: 6, // Сколько базового сырья оставлять нетронутым
  autoFoodCraft: false, // Авто-переработка пищи (мука, хлеб, сыр)
  autoToolsCraft: false, // Авто-поддержание базовых инструментов (топоры/копья/сети/горшки)
  autoPourKn: false, // Автоматически вливать свободные знания (📚) в исследование
  autoChildJob: false, // Автоматически назначать самую подходящую профессию в 12 лет без ивента
  // Этап 3: делегирование по мере роста державы
  autoHousing: false, // Авто-постройка хижин при нехватке мест
  autoEvolve: false, // Авто-эволюция навыков на предельном уровне
  autoWarReinforce: false, // Во время войны автоматически добирать воинов из свободных рук
  autoScout: false, // Служба разведки (по 1 неизвестному ❔ за сезон при запасе еды)
  autoDiplomacy: false, // Послы: постепенное сближение с отмеченными соседями
  autoPacify: false, // Авто-умиротворение вассалов и покорённых дарами
  autoPacifyMinFood: 50, // Сколько пищи минимум оставлять на складе
  ambassadors: [], // ID соседей, с которыми работают послы
};

// TODO: для баланса можно перевести условия открытия (S.stage >= ...) на конкретные технологии (has("...")).
const AUTO_RULES = {
  idleAssign: {
    label: "Занять свободные руки работой",
    cat: "people",
    unlock: () => true,
    why: "",
  },
  builderReserve: {
    label: "Резерв строителей на стройку",
    cat: "people",
    unlock: () => true,
    why: "",
  },
  winterFood: {
    label: "Зимняя страховка по еде",
    cat: "people",
    unlock: () => true,
    why: "",
  },
  ecoGuard: {
    label: "Бережный промысел",
    cat: "people",
    unlock: () => true,
    why: "",
  },
  craftLimits: {
    label: "Лимиты и защита сырья",
    cat: "craft",
    unlock: () => true,
    why: "",
  },
  autoFoodCraft: {
    label: "Авто-переработка пищи",
    cat: "craft",
    unlock: () => true,
    why: "",
  },
  autoToolsCraft: {
    label: "Авто-поддержание инструментов",
    cat: "craft",
    unlock: () => true,
    why: "",
  },
  autoPourKn: {
    label: "Авто-вливание знаний в науку",
    cat: "tech",
    unlock: () => true,
    why: "",
  },
  autoChildJob: {
    label: "Автовыбор дела подросшим детям",
    cat: "people",
    unlock: () => true,
    why: "",
  },
  // TODO: возможно сделать открываемыми техами (construction, law, siege, writing, ocean)
  autoHousing: {
    label: "Авто-постройка хижин",
    cat: "settle",
    unlock: () => !S || S.stage >= 1,
    why: "Откроется со строя «Поселение»",
  },
  autoEvolve: {
    label: "Авто-эволюция навыков",
    cat: "people",
    unlock: () => !S || S.stage >= 1,
    why: "Откроется со строя «Поселение»",
  },
  autoWarReinforce: {
    label: "Авто-пополнение воинов на войне",
    cat: "war",
    unlock: () => !S || S.stage >= 1,
    why: "Откроется со строя «Поселение»",
  },
  autoScout: {
    label: "Авто разведка (❔)",
    cat: "world",
    unlock: () => !S || S.stage >= 2,
    why: "Откроется со строя «Город»",
  },
  autoDiplomacy: {
    label: "Послы (сближение с соседями)",
    cat: "world",
    unlock: () => !S || S.stage >= 2,
    why: "Откроется со строя «Город»",
  },
  autoPacify: {
    label: "Авто-умиротворение вассалов",
    cat: "world",
    unlock: () => true,
    why: "",
  },
};

function ensureAutoCfg(s) {
  if (!s || typeof s !== "object") return;
  if (!s.auto || typeof s.auto !== "object") s.auto = {};
  if (!s.autoLim || typeof s.autoLim !== "object") s.autoLim = {};
  if (!s.autoMem || typeof s.autoMem !== "object") s.autoMem = {};
  s.autoCfg = Object.assign({}, AUTO_DEFAULTS, s.autoCfg || {});
  if (!Array.isArray(s.autoCfg.ambassadors)) s.autoCfg.ambassadors = [];
}

function autoUnlocked(key) {
  const rule = AUTO_RULES[key];
  if (!rule) return { ok: false, why: "Неизвестная опция" };
  const ok = !!rule.unlock();
  return { ok, why: ok ? "" : rule.why };
}

function isAutoOn(key) {
  if (!S || !S.autoCfg || !S.autoCfg.master) return false;
  if (!autoUnlocked(key).ok) return false;
  const v = S.autoCfg[key];
  return typeof v === "string" ? v !== "off" && v !== "" : !!v;
}

function getAutoLimit(resId) {
  if (!S || !S.autoCfg) return AUTO_DEFAULTS.craftLimitDef;
  const v = S.autoLim && S.autoLim[resId];
  return typeof v === "number" && v >= 0 ? v : S.autoCfg.craftLimitDef;
}

function setAutoLimit(resId, val) {
  if (!S) return;
  ensureAutoCfg(S);
  const n = Math.max(0, Math.round(Number(val) || 0));
  S.autoLim[resId] = n;
}

function applyAutoPreset(mode) {
  if (!S) return;
  ensureAutoCfg(S);
  if (mode === "manual") {
    Object.assign(S.autoCfg, AUTO_DEFAULTS, {
      master: false,
      craftLimits: false,
    });
    S.autoCfg.ambassadors = [];
  } else if (mode === "balanced") {
    Object.assign(S.autoCfg, AUTO_DEFAULTS, {
      master: true,
      idleAssign: "food",
      builderReserve: true,
      winterFood: true,
      ecoGuard: true,
      craftLimits: true,
      autoFoodCraft: true,
      autoPourKn: true,
      autoChildJob: true,
      autoHousing: true,
    });
  } else if (mode === "full") {
    Object.assign(S.autoCfg, AUTO_DEFAULTS, {
      master: true,
      idleAssign: "balanced",
      builderReserve: true,
      winterFood: true,
      ecoGuard: true,
      craftLimits: true,
      autoFoodCraft: true,
      autoToolsCraft: true,
      autoPourKn: true,
      autoChildJob: true,
      autoHousing: true,
      autoEvolve: true,
      autoWarReinforce: true,
      autoScout: true,
      autoDiplomacy: true,
      autoPacify: true,
    });
  }
}

function validateSaveData(d) {
  if (!d || typeof d !== "object" || Array.isArray(d)) return false;
  if (d.app != null && d.app !== "rod_chronicle") return false;
  if (typeof d.v !== "number" || !Number.isFinite(d.v) || d.v < 1 || d.v > 4)
    return false;
  if (typeof d.tick !== "number" || !Number.isFinite(d.tick) || d.tick < 0)
    return false;
  if (typeof d.setName !== "string" || !d.setName.trim()) return false;
  if (!d.map || typeof d.map !== "object" || Array.isArray(d.map)) return false;
  const sz = d.map.size;
  if (typeof sz !== "number" || !Number.isInteger(sz) || sz < 5 || sz > 64)
    return false;
  if (!Array.isArray(d.map.tiles) || d.map.tiles.length !== sz * sz)
    return false;
  const t0 = d.map.tiles[0];
  if (
    !t0 ||
    typeof t0 !== "object" ||
    typeof t0.x !== "number" ||
    typeof t0.y !== "number" ||
    typeof t0.terr !== "string"
  )
    return false;
  if (!Array.isArray(d.people)) return false;
  if (!d.world || typeof d.world !== "object" || !Array.isArray(d.world.ents))
    return false;
  if (!d.res || typeof d.res !== "object" || Array.isArray(d.res)) return false;
  if (!d.tech || typeof d.tech !== "object" || Array.isArray(d.tech))
    return false;
  if (!d.bld || typeof d.bld !== "object" || Array.isArray(d.bld)) return false;
  return true;
}

function migrateSave(d) {
  if (!d || typeof d !== "object" || Array.isArray(d)) return null;
  if (!d.v || d.v < 4) {
    try {
      localStorage.setItem(
        "rod_chronicle_backup_v" + (d.v || "old"),
        JSON.stringify(d),
      );
    } catch (e) {}
    d.v = 4;
  }
  if (
    !d.map ||
    typeof d.map !== "object" ||
    Array.isArray(d.map) ||
    !Array.isArray(d.map.tiles)
  )
    return null;
  if (!Array.isArray(d.people)) d.people = [];
  if (!d.world || typeof d.world !== "object" || Array.isArray(d.world))
    d.world = { region: 0, ents: [] };
  if (!Array.isArray(d.world.ents)) d.world.ents = [];
  if (!d.demo || typeof d.demo !== "object") d.demo = { a: 0, c: 0, e: 0 };
  d.unrest = clamp(Number(d.unrest) || 0, 0, 3);
  d.demo.a = Math.max(0, Math.floor(Number(d.demo.a) || 0));
  d.demo.c = Math.max(0, Math.floor(Number(d.demo.c) || 0));
  d.demo.e = Math.max(0, Math.floor(Number(d.demo.e) || 0));
  if (!d.res || typeof d.res !== "object") d.res = {};
  for (const k in d.res) {
    if (typeof RES !== "undefined" && !RES[k]) delete d.res[k];
    else if (!Number.isFinite(d.res[k]) || d.res[k] < 0) d.res[k] = 0;
  }
  if (!Number.isFinite(d.knowledge) || d.knowledge < 0) d.knowledge = 0;
  if (!Number.isFinite(d.prestigeSpent) || d.prestigeSpent < 0)
    d.prestigeSpent = 0;
  if (!d.resProg || typeof d.resProg !== "object") d.resProg = {};
  if (!d.tech || typeof d.tech !== "object")
    d.tech = { fire: 1, knapping: 1, weaving: 1 };
  if (!d.seen || typeof d.seen !== "object") d.seen = {};
  if (!d.jobs || typeof d.jobs !== "object" || Array.isArray(d.jobs))
    d.jobs = {};
  for (const k in d.jobs) {
    if (typeof JOBS !== "undefined" && !JOBS[k]) delete d.jobs[k];
    else if (!Number.isFinite(d.jobs[k]) || d.jobs[k] < 0) d.jobs[k] = 0;
    else d.jobs[k] = Math.floor(d.jobs[k]);
  }
  if (!d.bld || typeof d.bld !== "object" || Array.isArray(d.bld)) d.bld = {};
  for (const k in d.bld) {
    if (typeof BUILDINGS !== "undefined" && !BUILDINGS[k]) delete d.bld[k];
    else if (!Number.isFinite(d.bld[k]) || d.bld[k] < 0) d.bld[k] = 0;
    else d.bld[k] = Math.floor(d.bld[k]);
  }
  if (!Array.isArray(d.queue)) d.queue = [];
  if (!d.trend || typeof d.trend !== "object") d.trend = {};
  if (!d.flags || typeof d.flags !== "object") d.flags = {};
  if (!Number.isFinite(d.eventCd) || d.eventCd < 0) d.eventCd = 7;
  if (!d.regenUsed || typeof d.regenUsed !== "object") d.regenUsed = {};
  if (!d.stats || typeof d.stats !== "object") d.stats = {};
  if (!d.stats.crafts || typeof d.stats.crafts !== "object")
    d.stats.crafts = {};
  if (!Number.isFinite(d.stats.births)) d.stats.births = 0;
  if (!Number.isFinite(d.stats.deaths)) d.stats.deaths = 0;
  if (!Number.isFinite(d.stats.warsWon)) d.stats.warsWon = 0;
  if (!Number.isFinite(d.stats.generations)) d.stats.generations = 1;
  if (!Number.isFinite(d.stats.raidsRepelled)) d.stats.raidsRepelled = 0;
  if (!Number.isFinite(d.stats.peakPop)) d.stats.peakPop = 0;
  if (d.rngState != null) d.rngState = d.rngState >>> 0;
  if (!Array.isArray(d.resQueue)) d.resQueue = [];
  if (!Array.isArray(d.pinnedRes)) d.pinnedRes = [];
  if (!Array.isArray(d.holdings)) d.holdings = [];
  if (!Array.isArray(d.lands)) d.lands = [];
  if (!d.warScore || typeof d.warScore !== "object") d.warScore = {};
  if (!d.ui || typeof d.ui !== "object") d.ui = {};
  if (d.world && Array.isArray(d.world.ents)) {
    d.world.ents.forEach((e) => {
      if (e && (!e.spec || (typeof RES !== "undefined" && !RES[e.spec])))
        e.spec = "flint";
    });
  }
  d.holdings.forEach((h) => {
    if (h && (!h.spec || (typeof RES !== "undefined" && !RES[h.spec])))
      h.spec = "flint";
  });

  if (d.ui.tab === "world") {
    d.ui.tab = "map";
    d.ui.overlay = "diplomacy";
  }
  if (!VALID_OVERLAYS.includes(d.ui.overlay)) d.ui.overlay = "own";
  if (!d.ui.mv || typeof d.ui.mv !== "object") d.ui.mv = { z: 1, ox: 0, oy: 0 };
  d.ui.unread = 0;
  ensureAutoCfg(d);
  return d;
}

/* === БЕЗОПАСНЫЙ ЭКСПОРТ ДЛЯ VITEST (в браузере module не определён, блок пропускается) ===
 *
 * ВАЖНО про S: в начале файла стоит "let S=null". В браузере (через <script>)
 * это глобальная лексическая переменная — её видят все скрипты. В CommonJS
 * (vitest, require) let остаётся ЛОКАЛЬНОЙ переменной модуля, и через
 * globalThis.S её не поменять. Поэтому здесь мы связываем локальную S с
 * globalThis.S через accessor: когда тест делает globalThis.S = newObj,
 * локальная S в util.js обновляется через setter, и все функции её видят.
 * В браузере блок пропускается — let S остаётся как была.
 */
/* === НЕ УДАЛЯТЬ, НУЖНО ДЛЯ ТЕСТИРОВАНИЯ === */
if (typeof module !== "undefined" && module.exports) {
  Object.defineProperty(globalThis, "S", {
    get() {
      return S;
    },
    set(v) {
      S = v;
    },
    configurable: true,
    enumerable: true,
  });
  Object.assign(globalThis, {
    $,
    mulberry32,
    setRng,
    getRng,
    rnd,
    uiRnd,
    irnd,
    pick,
    chance,
    clamp,
    esc,
    fmt,
    fmt1,
    stock,
    addRes,
    canPay,
    pay,
    foodUnits,
    removeFood,
    byId,
    alive,
    ruler,
    age,
    lvl,
    jlvl,
    kidsOf,
    spouseOf,
    popTotal,
    realmPop,
    submittedPop,
    eraAvg,
    bcount,
    has,
    skillMult,
    jobUnlocked,
    jobReady,
    recUnlocked,
    namedWorkers,
    workersOf,
    assigned,
    housingCap,
    rulingDyn,
    submitted,
    knMult,
    stageBasePop,
    warHeat,
    prestige,
    militaryPower,
    defensePower,
    log,
    toast,
    floaty,
    PREFS_KEY,
    DEFAULT_PREFS,
    loadPrefs,
    savePrefs,
    getPref,
    setPref,
    resetPrefs,
    GAME_PREFS_KEY,
    loadGamePrefs,
    saveGamePrefs,
    maybeAutoPause,
    migrateSave,
    AUTO_DEFAULTS,
    AUTO_RULES,
    ensureAutoCfg,
    autoUnlocked,
    isAutoOn,
    getAutoLimit,
    setAutoLimit,
    applyAutoPreset,
    validateSaveData,
    scoutCost,
    vassalReq,
    toolDemand,
    housingCap,
  });
  module.exports = {
    $,
    mulberry32,
    setRng,
    getRng,
    rnd,
    uiRnd,
    irnd,
    pick,
    chance,
    clamp,
    esc,
    fmt,
    fmt1,
    stock,
    addRes,
    canPay,
    pay,
    foodUnits,
    removeFood,
    byId,
    alive,
    ruler,
    age,
    lvl,
    jlvl,
    kidsOf,
    spouseOf,
    popTotal,
    realmPop,
    submittedPop,
    eraAvg,
    bcount,
    has,
    skillMult,
    jobUnlocked,
    jobReady,
    recUnlocked,
    namedWorkers,
    workersOf,
    assigned,
    housingCap,
    rulingDyn,
    submitted,
    knMult,
    stageBasePop,
    warHeat,
    prestige,
    militaryPower,
    defensePower,
    PREFS_KEY,
    DEFAULT_PREFS,
    loadPrefs,
    savePrefs,
    getPref,
    setPref,
    resetPrefs,
    GAME_PREFS_KEY,
    loadGamePrefs,
    saveGamePrefs,
    maybeAutoPause,
    migrateSave,
    AUTO_DEFAULTS,
    AUTO_RULES,
    ensureAutoCfg,
    autoUnlocked,
    isAutoOn,
    getAutoLimit,
    setAutoLimit,
    applyAutoPreset,
    validateSaveData,
    scoutCost,
    vassalReq,
    toolDemand,
    housingCap,
    get S() {
      return S;
    },
    set S(v) {
      S = v;
    },
  };
}
