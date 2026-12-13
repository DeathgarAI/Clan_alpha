"use strict";

/* ============================ ХРАНЕНИЕ: настройки игрока (prefs), prefs игры, сериализация и миграция сохранений (перенесено из util.js) ============================ */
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

// Миграция сохранений
const VALID_OVERLAYS = ["own", "diplomacy", "trees", "animals", "fish", "min"];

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
  if (!d.unlockedJobs || typeof d.unlockedJobs !== "object")
    d.unlockedJobs = {};
  [
    "gather",
    "hunt",
    "wood",
    "knap",
    "craft",
    "keeper",
    "healer",
    "warrior",
  ].forEach((j) => {
    if (d.unlockedJobs[j] == null) d.unlockedJobs[j] = true;
  });
  if (d.era >= 2) {
    d.unlockedJobs.farmer = true;
    delete d.unlockedJobs.gather;
  }
  if (!Array.isArray(d.decisionQueue)) d.decisionQueue = [];
  if (d.pendingDecision) {
    if (
      !d.decisionQueue.some(
        (item) =>
          item.eid === d.pendingDecision.eid &&
          JSON.stringify(item.vars || {}) ===
            JSON.stringify(d.pendingDecision.vars || {}),
      )
    ) {
      d.decisionQueue.unshift(d.pendingDecision);
    }
    d.pendingDecision = d.decisionQueue[0] || null;
  }
  if (!Number.isFinite(d.decisionBatchTotal))
    d.decisionBatchTotal = d.decisionQueue.length;
  if (!Number.isFinite(d.decisionBatchDone)) d.decisionBatchDone = 0;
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

/* === БЕЗОПАСНЫЙ ЭКСПОРТ ДЛЯ VITEST (в браузере module не определён, блок пропускается) === */
/* === НЕ УДАЛЯТЬ, НУЖНО ДЛЯ ТЕСТИРОВАНИЯ === */
if (typeof module !== "undefined" && module.exports) {
  Object.assign(globalThis, {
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
    VALID_OVERLAYS,
    validateSaveData,
    migrateSave,
  });
  module.exports = {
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
    VALID_OVERLAYS,
    validateSaveData,
    migrateSave,
  };
}
