"use strict";

/* ============================ ХРАНЕНИЕ: настройки игрока (prefs), prefs игры, сериализация и миграция сохранений (перенесено из util.js) ============================ */
const PREFS_KEY = "rod_prefs_v1";

const DEFAULT_PREFS = {
  pauseTech: "chain",
  pauseBuild: "off",
  pauseEra: true,
  pauseWar: true,
  pauseCrisis: false,
  pauseDeath: "family", // "off" | "family" | "all"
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
  const subMax = typeof SUB_TICKS === "number" && SUB_TICKS > 1 ? SUB_TICKS : 1;
  if (!Number.isFinite(d.sub) || d.sub < 0 || d.sub >= subMax) d.sub = 0;
  else d.sub = Math.floor(d.sub);
  // Суб-тик аккумуляторы (buildSubTick / researchSubTick)
  if (!Number.isFinite(d.subAccBuild) || d.subAccBuild < 0) d.subAccBuild = 0;
  if (!Number.isFinite(d.subAccKn) || d.subAccKn < 0) d.subAccKn = 0;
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
  if (!Number.isFinite(d.marketUsed) || d.marketUsed < 0) d.marketUsed = 0;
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
  if (
    !d.jobLocks ||
    typeof d.jobLocks !== "object" ||
    Array.isArray(d.jobLocks)
  )
    d.jobLocks = {};
  for (const k in d.jobLocks) {
    if (typeof JOBS !== "undefined" && !JOBS[k]) delete d.jobLocks[k];
    else {
      const v = Math.floor(Number(d.jobLocks[k]) || 0);
      if (v > 0) d.jobLocks[k] = v;
      else delete d.jobLocks[k];
    }
  }
  if (!d.bld || typeof d.bld !== "object" || Array.isArray(d.bld)) d.bld = {};
  for (const k in d.bld) {
    if (typeof BUILDINGS !== "undefined" && !BUILDINGS[k]) delete d.bld[k];
    else if (!Number.isFinite(d.bld[k]) || d.bld[k] < 0) d.bld[k] = 0;
    else d.bld[k] = Math.floor(d.bld[k]);
  }
  if (!d.bldCond || typeof d.bldCond !== "object" || Array.isArray(d.bldCond))
    d.bldCond = {};
  for (const k in d.bldCond) {
    if (typeof BUILDINGS !== "undefined" && !BUILDINGS[k]) delete d.bldCond[k];
    else {
      const raw = d.bldCond[k];
      const num =
        typeof raw === "number"
          ? raw
          : typeof raw === "string" && raw.trim() !== ""
            ? Number(raw)
            : NaN;
      d.bldCond[k] = clamp(Number.isFinite(num) ? num : 100, 25, 100);
    }
  }
  if (
    !d.bldPaused ||
    typeof d.bldPaused !== "object" ||
    Array.isArray(d.bldPaused)
  )
    d.bldPaused = {};
  if (
    !d.bldActive ||
    typeof d.bldActive !== "object" ||
    Array.isArray(d.bldActive)
  )
    d.bldActive = {};
  if (!Array.isArray(d.queue)) d.queue = [];
  if (!d.trend || typeof d.trend !== "object") d.trend = {};
  if (!d.flags || typeof d.flags !== "object") d.flags = {};
  if (
    d.flags.succLaw &&
    d.flags.succLaw !== "seniority" &&
    d.flags.succLaw !== "primogeniture"
  ) {
    d.flags.succLaw = "seniority";
  }
  if (!Array.isArray(d.dyn)) d.dyn = [];
  if (!Number.isFinite(d.nextDyn) || d.nextDyn < 1) {
    const maxDynId = d.dyn.reduce((m, x) => Math.max(m, (x && x.id) || 0), 0);
    d.nextDyn = maxDynId + 1;
  }
  for (let i = 0; i < d.dyn.length; i++) {
    const dyn = d.dyn[i];
    if (!dyn || typeof dyn !== "object") continue;
    if (typeof ensureDynFields === "function") ensureDynFields(dyn);
    else {
      if (dyn.alive == null) dyn.alive = true;
      if (!dyn.demo || typeof dyn.demo !== "object")
        dyn.demo = { a: 0, c: 0, e: 0 };
      if (!dyn.jobs || typeof dyn.jobs !== "object" || Array.isArray(dyn.jobs))
        dyn.jobs = {};
      if (
        !dyn.skillPool ||
        typeof dyn.skillPool !== "object" ||
        Array.isArray(dyn.skillPool)
      )
        dyn.skillPool = {};
      if (!Number.isFinite(dyn.relToRuler)) dyn.relToRuler = 0;
      if (!dyn.lent || typeof dyn.lent !== "object") dyn.lent = { ruler: 0 };
      if (!Number.isFinite(dyn.lent.ruler) || dyn.lent.ruler < 0)
        dyn.lent.ruler = 0;
      if (typeof dyn.strategy !== "string") dyn.strategy = "balanced";
      if (!Number.isFinite(dyn.taxRate)) dyn.taxRate = 0;
    }
  }
  if (
    !d.jobsBySource ||
    typeof d.jobsBySource !== "object" ||
    Array.isArray(d.jobsBySource) ||
    !d.flags.dynWorkforceV1
  ) {
    d.jobsBySource = { own: Object.assign({}, d.jobs) };
    d.flags.dynWorkforceV1 = true;
  }
  const rObj =
    d.rulerId != null ? d.people.find((p) => p && p.id === d.rulerId) : null;
  const rdObj =
    rObj && rObj.dyn != null ? d.dyn.find((x) => x && x.id === rObj.dyn) : null;
  if (!d.flags.dynDemoV1) {
    d.flags.dynDemoV1 = true;
    if (rdObj) {
      rdObj.demo = {
        a: Math.max(0, (rdObj.demo.a || 0) + (d.demo.a || 0)),
        c: Math.max(0, (rdObj.demo.c || 0) + (d.demo.c || 0)),
        e: Math.max(0, (rdObj.demo.e || 0) + (d.demo.e || 0)),
      };
      d.demo = rdObj.demo;
    }
  } else if (rdObj) {
    d.demo = rdObj.demo;
  }
  if (typeof invalidateDynIndex === "function") invalidateDynIndex();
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
  const hadUnlockedJobs = !!(
    d.unlockedJobs &&
    typeof d.unlockedJobs === "object" &&
    !Array.isArray(d.unlockedJobs)
  );
  if (!hadUnlockedJobs) d.unlockedJobs = {};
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
  // Старые сейвы (до введения unlockedJobs): открываем профессии, чьи техи уже изучены
  if (!hadUnlockedJobs && typeof JOBS !== "undefined") {
    for (const j in JOBS) {
      if (!JOBS[j].t || (d.tech && d.tech[JOBS[j].t])) {
        d.unlockedJobs[j] = true;
      }
    }
  }
  // Восстановление по фактическому состоянию сейва (даже если сейв уже успели перезаписать)
  d.people.forEach((p) => {
    if (p && p.job && typeof JOBS !== "undefined" && JOBS[p.job]) {
      d.unlockedJobs[p.job] = true;
    }
    if (p && p.sk) {
      if (p.sk.farm != null) d.unlockedJobs.farmer = true;
      if (p.sk.bake != null) d.unlockedJobs.baker = true;
      if (p.sk.herd != null) {
        d.unlockedJobs.herder = true;
        d.unlockedJobs.rancher = true;
      }
      if (p.sk.mason != null) d.unlockedJobs.builder = true;
      if (p.sk.forestry != null) d.unlockedJobs.forester = true;
      if (p.sk.sail != null) d.unlockedJobs.sailor = true;
      if (p.sk.sci != null) d.unlockedJobs.scientist = true;
      if (p.sk.engineering != null) d.unlockedJobs.engineer = true;
    }
  });
  for (const j in d.jobs) {
    if (d.jobs[j] > 0) d.unlockedJobs[j] = true;
  }
  if ((d.bld.workshop || 0) > 0 || (d.bld.walls || 0) > 0)
    d.unlockedJobs.builder = true;
  if ((d.bld.mine || 0) > 0) d.unlockedJobs.miner = true;
  if ((d.bld.field || 0) > 0) d.unlockedJobs.farmer = true;
  if ((d.bld.bakery || 0) > 0) d.unlockedJobs.baker = true;
  if ((d.bld.pen || 0) > 0) d.unlockedJobs.herder = true;
  if ((d.bld.nursery || 0) > 0) d.unlockedJobs.forester = true;
  if ((d.bld.fishpond || 0) > 0) d.unlockedJobs.fishfarmer = true;
  if ((d.bld.port || 0) > 0) d.unlockedJobs.sailor = true;
  if ((d.bld.library || 0) > 0 || (d.bld.uni || 0) > 0)
    d.unlockedJobs.scientist = true;
  if ((d.bld.factory || 0) > 0) d.unlockedJobs.engineer = true;

  if (d.era >= 2) {
    d.unlockedJobs.farmer = true;
    delete d.unlockedJobs.gather;
  }
  if (!Array.isArray(d.decisionQueue)) d.decisionQueue = [];
  if (
    d.pendingDecision &&
    typeof d.pendingDecision === "object" &&
    d.pendingDecision.eid
  ) {
    const pv = JSON.stringify(d.pendingDecision.vars || {});
    const idx = d.decisionQueue.findIndex(
      (item) =>
        item &&
        item.eid === d.pendingDecision.eid &&
        JSON.stringify(item.vars || {}) === pv,
    );
    if (idx === -1) {
      d.decisionQueue.unshift(d.pendingDecision);
    } else if (idx > 0) {
      d.decisionQueue.unshift(d.decisionQueue.splice(idx, 1)[0]);
    }
    d.pendingDecision = d.decisionQueue[0] || null;
  } else {
    d.pendingDecision = d.decisionQueue[0] || null;
  }
  if (!Number.isFinite(d.decisionBatchTotal))
    d.decisionBatchTotal = d.decisionQueue.length;
  if (!Number.isFinite(d.decisionBatchDone)) d.decisionBatchDone = 0;
  if (Array.isArray(d.map.tiles)) {
    d.map.tiles.forEach((t) => {
      if (!t || typeof t !== "object") return;
      if (t.bridge) {
        if (!t.water || d.map.space) {
          t.bridge = null;
          delete t.bridgeOwner;
        } else if (t.bridge !== "wood" && t.bridge !== "stone") {
          t.bridge = "wood";
        }
      }
    });
  }
  if (d.world && Array.isArray(d.world.ents)) {
    d.world.ents.forEach((e) => {
      if (!e) return;
      if (!e.spec || (typeof RES !== "undefined" && !RES[e.spec]))
        e.spec = "flint";
      if (!Number.isFinite(e.bridgeProg) || e.bridgeProg < 0) e.bridgeProg = 0;
      if (e.status !== "war") {
        e.riverStandoff = false;
        e.standoffLogged = false;
      }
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
  if (!d.ui.logHidden || typeof d.ui.logHidden !== "object")
    d.ui.logHidden = {};
  if (!d.ui.mv || typeof d.ui.mv !== "object") d.ui.mv = { z: 1, ox: 0, oy: 0 };
  d.ui.unread = 0;
  if (typeof sanitizeName === "function") {
    d.setName = sanitizeName(d.setName, 22) || "Очаг";
    d.people.forEach((p) => {
      if (!p || typeof p !== "object") return;
      p.name = sanitizeName(p.name, 24) || "Путник";
      if (p.deathCause) p.deathCause = sanitizeName(p.deathCause, 64);
      if (p.mentorName) p.mentorName = sanitizeName(p.mentorName, 24);
      if (p.apprenticeName)
        p.apprenticeName = sanitizeName(p.apprenticeName, 24);
    });
    d.dyn.forEach((dyn, idx) => {
      if (!dyn || typeof dyn !== "object") return;
      dyn.name = sanitizeName(dyn.name, 40) || "Род";
      if (dyn.epi) dyn.epi = sanitizeName(dyn.epi, 32);
      if (dyn.founder) dyn.founder = sanitizeName(dyn.founder, 24);
      if (dyn.motto) dyn.motto = sanitizeName(dyn.motto, 64);
      if (!/^#[0-9a-fA-F]{3,8}$/.test(String(dyn.color || ""))) {
        dyn.color =
          typeof DYN_COLORS !== "undefined"
            ? DYN_COLORS[idx % DYN_COLORS.length]
            : "#e8b64c";
      }
    });
    d.world.ents.forEach((e) => {
      if (!e || typeof e !== "object") return;
      e.name = sanitizeName(e.name, 40) || "Племя";
      if (e.rulerName) e.rulerName = sanitizeName(e.rulerName, 24);
      if (e.race) e.race = sanitizeName(e.race, 24);
    });
    d.holdings.forEach((h) => {
      if (h && typeof h === "object")
        h.name = sanitizeName(h.name, 40) || "Земли";
    });
    d.lands.forEach((l) => {
      if (l && typeof l === "object")
        l.name = sanitizeName(l.name, 40) || "Прежний край";
    });
    if (Array.isArray(d.reigns)) {
      d.reigns.forEach((r) => {
        if (!r || typeof r !== "object") return;
        r.name = sanitizeName(r.name, 24) || "Правитель";
        if (r.cause) r.cause = sanitizeName(r.cause, 64);
      });
    }
    if (d.gameOver && typeof d.gameOver === "object" && d.gameOver.reason) {
      d.gameOver.reason = sanitizeName(d.gameOver.reason, 120);
    }
    if (
      d.succession &&
      typeof d.succession === "object" &&
      d.succession.cause
    ) {
      d.succession.cause = sanitizeName(d.succession.cause, 64);
    }
  }
  if (!Array.isArray(d.log)) d.log = [];
  d.log = d.log
    .filter((e) => e && typeof e === "object")
    .map((e) => ({
      y: Number.isFinite(Number(e.y))
        ? Math.max(1, Math.floor(Number(e.y)))
        : 1,
      s: Number.isFinite(Number(e.s))
        ? clamp(Math.floor(Number(e.s)), 0, 3)
        : 0,
      cat: typeof LOGCATS !== "undefined" && LOGCATS[e.cat] ? e.cat : "sys",
      icon: String(e.icon || "🕯️")
        .replace(/[<>&'"`\u0000-\u001f\u007f]/g, "")
        .slice(0, 8),
      html:
        typeof sanitizeLogHtml === "function"
          ? sanitizeLogHtml(e.html)
          : String(e.html || ""),
    }));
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
