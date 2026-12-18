"use strict";
import {
  BUILDINGS, DIFF, ERAS, EVOLVE_LVL, ITEM_CAPS, JOBS,
  LOGCATS, NAMES_F, NAMES_M, RECIPES, RES, SAVE_KEY,
  SET_NAMES, SKILLS, SUB_TICKS, TECHS, TICK_MS,
} from "./data.js";
import {
  S, addRes, age, alive, byId, canPay, foodUnits, lvl, pay, ruler, setS, stock,
} from "./state.js";
import {
  clamp,
} from "./core/calc.js";
import {
  $,
} from "./core/dom.js";
import {
  esc, fmt1, sanitizeName,
} from "./core/format.js";
import {
  getRng, mulberry32, pick, setRng, uiRnd,
} from "./core/rng.js";
import {
  assigned, bcount, bldCond, buildQueueMax, findRecipe, floaty, has, invalidateDynIndex, isBldPaused, isPlayerControlled, jlvl, jobCapPlaces, jobLock, jobReady, log, militaryPower, namedWorkers, popTotal, recUnlocked, reconcileJobsBySource, setPausePrefs, submitted, toast, workersOf,
} from "./util.js";
import {
  loadGamePrefs, loadPrefs, migrateSave, resetPrefs, saveGamePrefs, setPref, validateSaveData,
} from "./storage.js";
import {
  AU, SFX, audioInit, droneEra, setMusicEnabled, setSfxEnabled,
} from "./audio.js";
import {
  T, buildTileBridge, destroyTileBridge, genMap, rebuildTerritory, setT,
} from "./map.js";
import {
  crown, getSuccLaw, marryWithLocal, marryWithOutside, newPerson, releaseDynWorkers,
  requestDynWorkers,
} from "./people.js";
import {
  autoJobFor, baseSkillFor, canPersonTakeJob, evolvePersonJob, getAvailableEvolutions, isEvolvedSkill,
  jobAssignable,
} from "./professions.js";
import {
  completeBuildHead, craftLeatherBatch, demolishBuilding, enforceJobLocks, execCraftPlan, jobForRecipe,
  moveBuildQueue, planCostCraft, planCraft, planMaxCraft, repairAllBuildings, salvageItem,
} from "./economy/index.js";
import {
  marketBuy, marketMaxBuy, marketMaxSell, marketSell, openMarketModal,
} from "./market.js";
import "./evolution.js";
import {
  clearTechQueue, moveQueueTech, queueTech, researchTick, unqueueTech,
} from "./research.js";
import {
  aiDefensePower, genRegion, setWarAllocation, warFrontShare,
} from "./world.js";
import {
  entAction, entMarryForPerson, toggleAmbassador,
} from "./diplomacy.js";
import "./ai_diplomacy.js";
import {
  AUTO_DEFAULTS, applyAutoPreset, ensureAutoCfg, setAutoLimit,
} from "./automation.js";
import "./events_data.js";
import {
  enqueueDecision, resolveChoice,
} from "./events.js";
import "./events_era2.js";
import "./events_era3.js";
import "./events_era4.js";
import "./events_era5.js";
import "./events_surplus.js";
import {
  checkObjectives, distribute, proclaim, subTickSimulation, tickSimulation,
} from "./simulation.js";
import "./tooltip.js";
import {
  animateMapTo, centerOffsetFor, drawMap, mapGeom, renderMapSubPanel, updateMapCenterBtn,
  zoomMap,
} from "./mapView.js";
import {
  closeModal, modalDismissable, openAutoModal, openBonusesModal, openBorrowModal, openMarriageModal,
  openModal, openProclaim, openSettingsModal, openSuccession, openWarehouseModal, showGameOver,
  showHelp,
} from "./modals.js";
import {
  D, layout, markAll, rebuildLog, renderAll, renderDecision,
  renderFilters, renderPanel, renderStatus, renderTabs, renderWarBanner, rescueNodes,
} from "./ui.js";
import {
  TUTORIALS, TUTORIAL_META, TUT_STEPS, activeTutSteps, endTutorial, isFirstTimePlayer,
  loadAdvisorState, markOnboarded, openAdvisorSettings, openWelcome, renderAdvisor, renderTutorialStep,
  saveAdvisorState, setTutIndex, startTutorial, tutActive, tutIndex,
} from "./tutorial.js";
import "./wiki.js";

let titleDiff = "normal",
  titleSex = "m";

/* Разрыв цикла storage ↔ util (раздел 6 плана, задача № 3): util.js
 * хранит снимок pause-настроек и получает свежие значения через
 * setPausePrefs. Снимок обновляется в рантайме, а НЕ при загрузке модуля:
 * вызов на верхнем уровне ломался TDZ при порядке загрузки, когда main.js
 * оценивается до завершения util.js (импорт графов из тестов). Точки
 * обновления: newGame()/resumeGame() и обработчики "pref"/"resetPrefs". */

function requestStartGame() {
  if ($("modalRoot").classList.contains("on")) return;
  let hs = false;
  try {
    hs = !!localStorage.getItem(SAVE_KEY);
  } catch (x) {}
  if (hs) {
    openModal(
      `<h2>Начать заново?</h2><p class="lede">Старая летопись будет утрачена.</p><div style="display:flex;gap:10px;justify-content:center"><button class="btn btn-d" data-a="startYes">Да, разжечь новый костёр</button><button class="btn" data-a="modalClose">Отмена</button></div>`,
    );
  } else {
    newGame();
  }
}
function newGame() {
  setPausePrefs(loadPrefs());
  try {
    const prevSave = localStorage.getItem(SAVE_KEY);
    if (prevSave) localStorage.setItem("rod_chronicle_backup_last", prevSave);
  } catch (x) {}
  const nm = sanitizeName($("inName").value, 18) || pick(NAMES_M);
  const st = sanitizeName($("inSet").value, 22) || pick(SET_NAMES);
  const gp = typeof loadGamePrefs === "function" ? loadGamePrefs() : {};
  setS({
    v: 4,
    diff: titleDiff,
    speed: 0,
    prevSpeed: 1,
    muted: !!gp.muted,
    tick: 0,
    sub: 0,
    era: 0,
    stage: 0,
    setName: st,
    res: {
      berries: 10,
      meat: 4,
      sticks: 6,
      flint: 5,
      stone: 2,
      fiber: 8,
      hides: 1,
    },
    seen: {
      berries: 1,
      meat: 1,
      sticks: 1,
      flint: 1,
      stone: 1,
      fiber: 1,
      hides: 1,
    },
    knowledge: 0,
    prestigeSpent: 0,
    marketUsed: 0,
    research: null,
    resQueue: [],
    resProg: {},
    pinnedRes: ["wood", "flint"],
    tech: { fire: 1, knapping: 1, weaving: 1 },
    unlockedJobs: {
      gather: true,
      hunt: true,
      wood: true,
      knap: true,
      craft: true,
      keeper: true,
      healer: true,
      warrior: true,
    },
    jobs: {},
    jobsBySource: { own: {} },
    jobLocks: {},
    demo: { a: 0, c: 0, e: 0 },
    people: [],
    nextId: 1,
    rulerId: null,
    dyn: [],
    nextDyn: 1,
    bld: { hearth: 1, hut: 1 },
    bldCond: { hearth: 100, hut: 100 },
    bldPaused: {},
    bldActive: { hearth: 1, hut: 1 },
    queue: [],
    auto: Object.assign({}, gp.auto || {}),
    autoLim: Object.assign({}, gp.autoLim || {}),
    autoCfg: Object.assign({}, AUTO_DEFAULTS, gp.autoCfg || {}, {
      ambassadors: [],
    }),
    autoMem: {},
    map: null,
    lands: [],
    world: { region: 0, ents: [] },
    warScore: {},
    holdings: [],
    stability: 62,
    hunger: 0,
    unrest: 0,
    objIndex: 0,
    proclaimReady: false,
    pendingProclaim: false,
    pendingDecision: null,
    decisionQueue: [],
    decisionBatchTotal: 0,
    decisionBatchDone: 0,
    succession: null,
    gameOver: null,
    victoryShown: false,
    launched: false,
    voyage: 0,
    eventCd: 9,
    regenUsed: {},
    trend: {
      food: 0,
      kn: 0,
      need: 0,
      foodIn: 0,
      spoil: 0,
      huntMeat: 0,
      fishMeat: 0,
      felled: 0,
      planted: 0,
      caught: 0,
      killed: 0,
      buildSpeed: 0,
      upkeep: {},
      upkeepYear: {},
      upkeepLack: [],
      prestige: 0,
    },
    stats: {
      births: 0,
      deaths: 0,
      crafts: {},
      warsWon: 0,
      generations: 1,
      raidsRepelled: 0,
      peakPop: 2,
    },
    reigns: [],
    reignStart: 0,
    log: [],
    ui: {
      tab: "settle",
      logFilter: "all",
      logHidden: {},
      selEnt: null,
      selDyn: null,
      selTile: null,
      unread: 0,
      overlay: "own",
      mv: { z: 1, ox: 0, oy: 0 },
    },
    flags: { lastCombat: -99, heatLogged: false, dynDemoV1: true },
    rngSeed: (Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0,
    __testMode: false,
  });
  setRng(mulberry32(S.rngSeed));
  const r = newPerson({
    name: nm,
    sex: titleSex,
    age: 20,
    sk: { gather: 60, rule: 24, wood: 12 },
    job: null,
    traits: [
      pick([
        "tough",
        "wise",
        "farsight",
        "kind",
        "lucky",
        "diligent",
        "thrifty",
        "charming",
        "brave",
        "curious",
      ]),
    ],
  });
  const sp = newPerson({
    name: pick(titleSex === "m" ? NAMES_F : NAMES_M),
    sex: titleSex === "m" ? "f" : "m",
    age: 18,
    sk: { craft: 48, gather: 20 },
    job: "gather",
  });
  r.spouse = sp.id;
  sp.spouse = r.id;
  S.rulerId = r.id;
  if (typeof invalidateDynIndex === "function") invalidateDynIndex();
  const initRng = typeof getRng === "function" ? getRng() : null;
  if (initRng && typeof initRng.getState === "function") {
    S.rngState = initRng.getState();
  }
  genMap(0);
  genRegion(0);
  rebuildTerritory();
  log(
    "sys",
    "🔥",
    `<b>Двое у костра.</b> ${esc(r.name)} и ${esc(sp.name)} — весь ваш народ.`,
  );
  log(
    "world",
    "🗺️",
    `Земля вокруг: деревьев — ${T.trees.toFixed(0)}, дичи — ${T.animalTotal.toFixed(0)}. ${T.water ? "<b class='inf'>Есть водоём — рыбалка возможна.</b>" : "<b class='warn'>Водоёма во владениях нет — рыбы не будет, пока не займёте чужой берег.</b>"}`,
  );
  log(
    "sys",
    "🌍",
    "За холмами сидят у огня такие же первопроходцы. Как и вы, они будут расти, терпеть голод и истощать свои угодья.",
  );
  $("title").classList.add("hidden");
  $("app").classList.add("on");
  document.body.dataset.era = "0";
  audioInit();
  if (AU.ctx && AU.ctx.state === "suspended") AU.ctx.resume();
  droneEra(0);
  if (AU.master) AU.master.gain.value = S.muted ? 0 : 0.5;
  $("muteBtn").textContent = S.muted ? "🔇" : "🔊";

  // === СТАРТ НА ПАУЗЕ ДЛЯ НОВИЧКОВ + WELCOME ============================
  // см. js/tutorial.js: isFirstTimePlayer() смотрит отдельный флаг в
  // localStorage (rod_onboarded_v1), а не сам сейв — так welcome покажется
  // ровно один раз, даже если игрок потом удалит сохранение.
  last = performance.now();
  acc = 0;
  mapAcc = 0;
  const firstTime = isFirstTimePlayer();
  S.speed = 0;
  S.prevSpeed = 1;
  document
    .querySelectorAll(".spd")
    .forEach((b) => b.classList.toggle("sel", +b.dataset.id === 0));
  markAll();
  renderFilters();
  layout();
  renderAll();
  save(true);

  if (firstTime) {
    setTimeout(openWelcome, 120);
  } else {
    toast(
      "Игра на паузе — осмотритесь. «Пробел» или 1–4 запустят время",
      "info",
      "⏸",
    );
  }
}
let savesDirHandle = null;
function saveReplacer(key, val) {
  if (key && key[0] === "_") return undefined;
  return val;
}
function buildSavePayload() {
  if (!S) return null;
  const curRng = typeof getRng === "function" ? getRng() : null;
  if (curRng && typeof curRng.getState === "function") {
    S.rngState = curRng.getState();
  }
  return JSON.stringify(S, saveReplacer);
}
function saveFileName() {
  const base =
    (S && S.setName ? S.setName : "rod")
      .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "_")
      .trim() || "rod";
  const y = S ? Math.floor(S.tick / 4) + 1 : 1;
  return `rod_${base}_y${y}.json`;
}
async function writeSaveToDir(json, filename) {
  if (!savesDirHandle) return false;
  try {
    const perm = await savesDirHandle.queryPermission({ mode: "readwrite" });
    if (perm !== "granted") {
      const req = await savesDirHandle.requestPermission({ mode: "readwrite" });
      if (req !== "granted") return false;
    }
    const fh = await savesDirHandle.getFileHandle(filename, { create: true });
    const w = await fh.createWritable();
    await w.write(json);
    await w.close();
    return true;
  } catch (e) {
    return false;
  }
}
async function exportSaveFile() {
  const json = buildSavePayload();
  if (!json) return;
  const fname = saveFileName();
  if (savesDirHandle && (await writeSaveToDir(json, fname))) {
    toast(`Сохранено в папку: ${fname}`, "ok", "📁");
    return;
  }
  const blob = new Blob([json], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fname;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast(`Файл скачан: ${fname}`, "ok", "📤");
}
async function pickSavesFolder() {
  if (
    typeof window.showDirectoryPicker !== "function" ||
    location.protocol === "file:"
  ) {
    toast(
      "Выбор папки напрямую работает через http://localhost (не file://)",
      "warn",
    );
    return;
  }
  try {
    savesDirHandle = await window.showDirectoryPicker({
      id: "rod_saves",
      mode: "readwrite",
    });
    const btn = $("btnPickSavesDir");
    if (btn) btn.textContent = `📁 Папка: ${savesDirHandle.name}`;
    toast(`Папка подключена: ${savesDirHandle.name}`, "ok", "📁");
    if (S) await exportSaveFile();
  } catch (e) {
    if (e && e.name !== "AbortError")
      toast("Не удалось подключить папку", "warn");
  }
}
function loadSaveFromJsonText(text) {
  try {
    const parsed = JSON.parse(String(text || ""));
    if (typeof validateSaveData === "function" && !validateSaveData(parsed)) {
      toast("Этот JSON не является сохранением игры РОД", "bad");
      return false;
    }
    const d = migrateSave(parsed);
    if (!d) {
      toast("Повреждённое или неподходящее сохранение", "bad");
      return false;
    }
    setS(d);
    rebuildTerritory();
    save(true);
    closeModal();
    resumeGame();
    toast("Летопись загружена из файла", "ok", "📂");
    return true;
  } catch (err) {
    toast("Не удалось прочитать JSON-файл сохранения", "bad");
    return false;
  }
}

async function openImportPicker() {
  if (
    typeof window.showOpenFilePicker === "function" &&
    location.protocol !== "file:"
  ) {
    try {
      const [fh] = await window.showOpenFilePicker({
        id: "rod_saves",
        startIn: savesDirHandle || undefined,
        types: [
          {
            description: "Сохранения РОД (*.json)",
            accept: { "application/json": [".json"] },
          },
        ],
        multiple: false,
      });
      if (!fh) return;
      const f = await fh.getFile();
      if (f.size <= 0 || f.size > 10 * 1024 * 1024) {
        toast("Недопустимый размер файла сохранения", "bad");
        return;
      }
      loadSaveFromJsonText(await f.text());
      return;
    } catch (e) {
      if (e && e.name === "AbortError") return;
    }
  }
  const inp = $("inSaveFile");
  if (inp) {
    inp.value = "";
    inp.click();
  }
}

async function openSavesDirModal() {
  if (!savesDirHandle) {
    await openImportPicker();
    return;
  }
  try {
    const perm = await savesDirHandle.queryPermission({ mode: "read" });
    if (perm !== "granted") {
      const req = await savesDirHandle.requestPermission({ mode: "read" });
      if (req !== "granted") return;
    }
    const files = [];
    for await (const [name, handle] of savesDirHandle.entries()) {
      if (handle.kind === "file" && /\.json$/i.test(name)) files.push(name);
    }
    files.sort().reverse();
    const listHtml = files.length
      ? files
          .map(
            (n) =>
              `<button class="btn" style="justify-content:flex-start;width:100%;text-align:left" data-a="loadDirSave" data-name="${esc(n)}">📜 ${esc(n)}</button>`,
          )
          .join("")
      : `<p class="hint">В папке ${esc(savesDirHandle.name)} пока нет .json сохранений.</p>`;
    openModal(
      `<h2>📂 Сохранения (${esc(savesDirHandle.name)})</h2>
       <div style="display:flex;flex-direction:column;gap:8px;max-height:300px;overflow:auto;margin:12px 0">${listHtml}</div>
       <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap">
         <button class="btn" data-a="importSavePicker">Выбрать другой файл…</button>
         <button class="btn btn-p" data-a="modalClose">Отмена</button>
       </div>`,
      true,
    );
  } catch (e) {
    await openImportPicker();
  }
}
function isQuotaError(e) {
  return !!(
    e &&
    (e.name === "QuotaExceededError" ||
      e.name === "NS_ERROR_DOM_QUOTA_REACHED" ||
      e.code === 22 ||
      e.code === 1014)
  );
}
function save(silent) {
  if (!S) return false;
  const tmpKey = SAVE_KEY + "_tmp";
  let tmpWritten = false;
  try {
    const json = buildSavePayload();
    if (!json) return false;
    localStorage.setItem(tmpKey, json);
    tmpWritten = true;
    localStorage.removeItem(SAVE_KEY);
    localStorage.setItem(SAVE_KEY, json);
    localStorage.removeItem(tmpKey);
    if (savesDirHandle) {
      writeSaveToDir(json, silent ? "autosave.json" : saveFileName());
    }
    if (!silent) toast("Летопись сохранена", "ok", "💾");
    const dot = $("saveDot");
    if (dot) {
      dot.classList.add("flash");
      setTimeout(() => dot.classList.remove("flash"), 900);
    }
    return true;
  } catch (e) {
    if (tmpWritten) {
      try {
        if (localStorage.getItem(SAVE_KEY)) localStorage.removeItem(tmpKey);
      } catch (_) {}
    }
    if (isQuotaError(e)) {
      console.error("Ошибка сохранения (квота localStorage):", e);
      toast("Хранилище переполнено — экспортируйте сейв в файл", "bad", "💾");
    } else {
      console.error("Ошибка сохранения:", e);
      if (!silent) toast("Не удалось сохранить летопись", "bad", "💾");
    }
    return false;
  }
}
function readStoredSave() {
  const keys = [
    SAVE_KEY,
    SAVE_KEY + "_tmp",
    "rod_chronicle_v3",
    "rod_chronicle_v2",
    "rod_chronicle",
  ];
  for (const k of keys) {
    try {
      const raw = localStorage.getItem(k);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      if (typeof validateSaveData === "function" && !validateSaveData(parsed))
        continue;
      const d = migrateSave(parsed);
      if (d) return d;
    } catch (_) {}
  }
  return null;
}
function loadSave() {
  const d = readStoredSave();
  if (!d) return false;
  setS(d);
  rebuildTerritory();
  return true;
}
function resumeGame() {
  setPausePrefs(loadPrefs());
  last = performance.now();
  acc = 0;
  mapAcc = 0;
  $("title").classList.add("hidden");
  $("app").classList.add("on");
  document.body.dataset.era = String(S.era);
  if (typeof invalidateDynIndex === "function") invalidateDynIndex();
  if (S.rngSeed != null) setRng(mulberry32(S.rngSeed, S.rngState));
  audioInit();
  if (AU.ctx && AU.ctx.state === "suspended") AU.ctx.resume();
  droneEra(S.era);
  if (AU.master) AU.master.gain.value = S.muted ? 0 : 0.5;
  $("muteBtn").textContent = S.muted ? "🔇" : "🔊";
  if (
    (!S.decisionQueue || !S.decisionQueue.length) &&
    !S.pendingDecision &&
    $("decision")
  )
    $("decision").innerHTML = "";
  if (!S.gameOver && !S.succession && !S.pendingProclaim) closeModal();
  if (
    S.world &&
    Array.isArray(S.world.ents) &&
    S.world.ents.length > 0 &&
    submitted().length === S.world.ents.length
  ) {
    S.map.tiles.forEach((t) => (t.owned = true));
    rebuildTerritory();
  }
  document
    .querySelectorAll(".spd")
    .forEach((b) => b.classList.toggle("sel", +b.dataset.id === S.speed));
  markAll();
  renderFilters();
  layout();
  renderAll();
  rebuildLog();
  if (S.gameOver) showGameOver();
  else if (S.succession) openSuccession(S.succession.cause);
  else if (S.pendingProclaim) openProclaim();
  else if (S.pendingDecision) renderDecision();
}
function goTitle() {
  setS(null);
  setT(null);
  acc = 0;
  mapAcc = 0;
  $("app").classList.remove("on");
  $("title").classList.remove("hidden");
  $("contWrap").style.display = "none";
  document.body.dataset.era = "0";
  $("inName").value = pick(titleSex === "m" ? NAMES_M : NAMES_F);
  $("inSet").value = pick(SET_NAMES);
  closeModal();
}
function gameOverFn(reason) {
  S.gameOver = { reason };
  S.succession = null;
  S.pendingDecision = null;
  S.pendingProclaim = false;
  save(true);
  showGameOver();
}
function pauseGame(reason) {
  if (!S || S.__testMode || S.speed === 0) return;
  S.prevSpeed = S.speed;
  S.speed = 0;
  document
    .querySelectorAll(".spd")
    .forEach((b) => b.classList.toggle("sel", +b.dataset.id === 0));
  if (reason) toast(reason, "info", "⏸");
}

function afterSeasonTick() {
  if (!S || S.__testMode) return; // тестовый режим: только симуляция, без save/renderAll/D.*
  const newYear = S.tick % 4 === 0;
  if (newYear) {
    save(true);
    D.people = 1;
    D.world = 1;
    D.rod = 1;
  }
  D.status = 1;
  D.obj = 1;
  D.ruler = 1;
  D.map = 1;
  if (S.ui.tab === "craft") D.craft = 1;
  if (S.ui.tab === "settle") D.settle = 1;
  if (S.ui.tab === "build") D.build = 1;
  if (S.ui.tab === "tech") D.tech = 1;
  if (S.ui.tab === "people" && newYear) D.people = 1;
  renderAll();
}

function subTick() {
  const res = subTickSimulation();
  if (res.seasonDone && res.ran) {
    afterSeasonTick();
  } else if (res.ran) {
    // Под-тик: шапка (ход сезона, стройка, наука) оживает внутри сезона.
    D.status = 1;
    if (D.build || D.settle) renderAll();
    else if (typeof renderStatus === "function") renderStatus();
  }
}

function tick() {
  const done = tickSimulation();
  if (!done) return;
  afterSeasonTick();
}

function assignIdle() {
  alive().forEach((p) => {
    if (
      p.id !== S.rulerId &&
      age(p) >= 12 &&
      age(p) < 70 &&
      !p.job &&
      (typeof isPlayerControlled !== "function" || isPlayerControlled(p))
    )
      p.job = autoJobFor(p);
  });
  if (typeof enforceJobLocks === "function") enforceJobLocks(false);
  let ab = assigned().abstractFree;
  if (ab <= 0) return;
  const maxHunt = T ? Math.floor(T.animalTotal / 15) : 0;
  const maxFish = T && T.water ? Math.floor(T.fishTotal / 30) : 0;
  const maxWood = T ? Math.floor(T.trees / 25) : 0;
  const jobAtCap = (j) => {
    const cur = workersOf(j).count;
    if (j === "hunt") return cur >= maxHunt;
    if (j === "fish") return cur >= maxFish;
    if (j === "wood") return cur >= maxWood;
    return false;
  };

  const seasonalNeed = Math.max(
    1,
    S.trend && S.trend.need ? S.trend.need : popTotal(),
  );
  const foodYears = foodUnits() / (seasonalNeed * 4);
  const needFood = (S.trend.food || 0) < 0 || foodYears < 2.0;

  const canDo = (j) =>
    typeof jobAssignable === "function" ? jobAssignable(j) : jobReady(j).ok;

  if (needFood) {
    for (const j of ["fish", "herder", "farmer", "gather", "hunt"]) {
      if (!canDo(j)) continue;
      while (ab > 0 && !jobAtCap(j)) {
        S.jobs[j] = (S.jobs[j] || 0) + 1;
        ab--;
        // На собирательство не тратим весь пул сразу, даём шанс распределиться
        if (
          j === "gather" &&
          ab > 0 &&
          ["fish", "herder", "farmer", "hunt"].some(
            (x) => canDo(x) && !jobAtCap(x),
          )
        ) {
          break;
        }
      }
    }
  }

  // При запасе пищи >= 2 лет свободные руки направляются в стройку и добычу
  const rot = (
    foodYears >= 2.0
      ? [
          "builder",
          "wood",
          "knap",
          "miner",
          "craft",
          "smelter",
          "scientist",
          "keeper",
        ]
      : [
          "gather",
          "wood",
          "knap",
          "craft",
          "farmer",
          "herder",
          "miner",
          "scientist",
          "keeper",
        ]
  ).filter(
    (j) => canDo(j) && !jobAtCap(j) && (j !== "builder" || S.queue.length > 0),
  );

  let i = 0;
  while (ab > 0) {
    const avail = rot.filter((j) => !jobAtCap(j));
    const j = avail.length
      ? avail[i % avail.length]
      : canDo("gather")
        ? "gather"
        : canDo("farmer")
          ? "farmer"
          : "craft";
    S.jobs[j] = (S.jobs[j] || 0) + 1;
    ab--;
    i++;
  }
  if (typeof reconcileJobsBySource === "function") reconcileJobsBySource();
}
function runQuickCraft(resId, needAmt, anchorEl) {
  if (!S) return;
  if (S.pendingDecision) {
    toast("Сначала примите решение по текущему событию!", "warn", "⏸");
    SFX.error();
    return;
  }
  const plan =
    typeof planCraft === "function" ? planCraft(resId, needAmt) : null;
  const made =
    plan && typeof execCraftPlan === "function" ? execCraftPlan(plan) : null;
  if (made && made[resId]) {
    if (anchorEl && anchorEl.isConnected)
      floaty(anchorEl, "+" + made[resId] + " " + RES[resId][1]);
    SFX.craft();
    const extra = Object.entries(made)
      .map(([k, v]) => `<b>${RES[k][0]}</b> ×${v}`)
      .join(", ");
    log("people", RES[resId][1], `Создано: ${extra}.`);
    checkObjectives();
    markAll();
    renderAll();
  } else SFX.error();
}
document.addEventListener("click", (e) => {
  const el = e.target.closest("[data-a]");
  if (!el) {
    $("menuDrop").classList.remove("on");
    return;
  }
  const a = el.dataset.a;
  if (a !== "menu") $("menuDrop").classList.remove("on");
  switch (a) {
    case "diff":
      titleDiff = el.dataset.id;
      document
        .querySelectorAll(".diff")
        .forEach((d) => d.classList.toggle("sel", d === el));
      if (typeof saveGamePrefs === "function")
        saveGamePrefs({ diff: titleDiff });
      SFX.click();
      break;
    case "sex":
      titleSex = el.dataset.id;
      document
        .querySelectorAll("#sexSeg button")
        .forEach((b) => b.classList.toggle("sel", b === el));
      if (typeof saveGamePrefs === "function") saveGamePrefs({ sex: titleSex });
      break;
    case "diceRuler":
      $("inName").value = pick(titleSex === "m" ? NAMES_M : NAMES_F);
      break;
    case "diceSet":
      $("inSet").value = pick(SET_NAMES);
      break;
    case "start":
      requestStartGame();
      break;
    case "startYes":
      closeModal();
      newGame();
      break;
    case "cont":
      if (loadSave()) resumeGame();
      else toast("Летопись не найдена", "warn");
      break;
    case "tab": {
      if (el.dataset.id === "world") {
        S.ui.tab = "map";
        S.ui.overlay = "diplomacy";
      } else {
        S.ui.tab = el.dataset.id;
        if (el.dataset.overlay) S.ui.overlay = el.dataset.overlay;
      }
      if (S.ui.tab === "log") S.ui.unread = 0;
      D.tabs = 1;
      renderTabs();
      renderPanel(true);
      SFX.click();
      break;
    }
    case "overlay":
      S.ui.overlay = el.dataset.id;
      if (S.ui.overlay === "diplomacy" && S.ui.selEnt == null)
        S.ui.selTile = null;
      D.map = 1;
      renderPanel(true);
      SFX.click();
      break;
    case "toggleWarBanner": {
      if (!S || !S.world) break;
      const multi = S.world.ents.filter((e) => e.status === "war").length > 1;
      const cur = multi ? S.ui.warOpen === true : S.ui.warOpen !== false;
      S.ui.warOpen = !cur;
      if (typeof renderWarBanner === "function") renderWarBanner();
      SFX.click();
      break;
    }
    case "equalizeWarFronts": {
      if (!S) break;
      S.warAlloc = {};
      if (typeof renderWarBanner === "function") renderWarBanner();
      if (S.ui && S.ui.tab === "map" && typeof renderMapSubPanel === "function")
        renderMapSubPanel();
      toast("Армия разделена поровну между фронтами", "info", "⚖️");
      SFX.click();
      break;
    }
    case "openEntDip": {
      const ent = S.world && S.world.ents.find((x) => x.id === +el.dataset.id);
      S.ui.tab = "map";
      S.ui.overlay = "diplomacy";
      S.ui.dipGuide = false;
      S.ui.selEnt = +el.dataset.id;
      if (ent) S.ui.selTile = { x: ent.mx, y: ent.my };
      markAll();
      renderTabs();
      renderPanel(true);
      SFX.click();
      break;
    }
    case "zoom": {
      const g = mapGeom();
      if (el.dataset.id === "fit") {
        S.ui.mv.center = true;
        const co = centerOffsetFor(1);
        animateMapTo(1, co.ox, co.oy);
        if (typeof updateMapCenterBtn === "function") updateMapCenterBtn();
      } else
        zoomMap(
          el.dataset.id === "in" ? 1.22 : 1 / 1.22,
          g ? g.w / 2 : null,
          g ? g.h / 2 : null,
        );
      SFX.click();
      break;
    }
    case "mapCenter": {
      const on = S.ui.mv.center === false;
      S.ui.mv.center = on;
      if (on) {
        const co = centerOffsetFor(S.ui.mv.z || 1);
        animateMapTo(S.ui.mv.z || 1, co.ox, co.oy);
      }
      if (typeof updateMapCenterBtn === "function") updateMapCenterBtn();
      SFX.click();
      break;
    }
    case "speed": {
      if (!S) break;
      if (S.pendingDecision) {
        toast("Сначала примите решение по событию!", "warn", "⏸");
        SFX.error();
        break;
      }
      const v = +el.dataset.id;
      if (v > 0) S.prevSpeed = v;
      S.speed = v;
      lastVisSpeed = v;
      document
        .querySelectorAll(".spd")
        .forEach((b) => b.classList.toggle("sel", +b.dataset.id === v));
      SFX.click();
      break;
    }
    case "mute": {
      if (!S) break;
      S.muted = !S.muted;
      if (AU.master) AU.master.gain.value = S.muted ? 0 : 0.5;
      $("muteBtn").textContent = S.muted ? "🔇" : "🔊";
      if (typeof saveGamePrefs === "function")
        saveGamePrefs({ muted: S.muted });
      toast(
        S.muted ? "Звук выключен" : "Звук включён",
        "info",
        S.muted ? "🔇" : "🔊",
      );
      break;
    }
    case "menu": {
      const md = $("menuDrop");
      if (md && !md.querySelector('[data-a="autoMenu"]')) {
        const bAuto = document.createElement("button");
        bAuto.dataset.a = "autoMenu";
        bAuto.textContent = "🤖 Автоматизация";
        const bBon = document.createElement("button");
        bBon.dataset.a = "bonusesMenu";
        bBon.textContent = "⚡ Бонусы державы";
        const bWh = document.createElement("button");
        bWh.dataset.a = "openWarehouse";
        bWh.textContent = "📦 Склад и казна";
        const ref = md.querySelector('[data-a="settingsMenu"]');
        if (ref) {
          md.insertBefore(bAuto, ref);
          md.insertBefore(bWh, ref);
          md.insertBefore(bBon, ref);
        } else {
          md.append(bAuto, bWh, bBon);
        }
      }
      if (md) md.classList.toggle("on");
      break;
    }
    case "bonusesMenu":
      if (typeof openBonusesModal === "function") openBonusesModal();
      break;
    case "openWarehouse":
      if (typeof openWarehouseModal === "function") openWarehouseModal();
      break;
    case "openMarket":
      if (typeof openMarketModal === "function") openMarketModal();
      break;
    case "marketFilter":
      if (typeof openMarketModal === "function") openMarketModal(el.dataset.id);
      break;
    case "marketBuy": {
      if (typeof marketBuy !== "function") break;
      const res = marketBuy(el.dataset.id, +el.dataset.n);
      if (res.ok) {
        SFX.craft();
        markAll();
        renderAll();
        openMarketModal();
        save(true);
      } else {
        toast(res.why, "warn", "🪙");
        SFX.error();
      }
      break;
    }
    case "marketSell": {
      if (typeof marketSell !== "function") break;
      const res = marketSell(el.dataset.id, +el.dataset.n);
      if (res.ok) {
        SFX.craft();
        markAll();
        renderAll();
        openMarketModal();
        save(true);
      } else {
        toast(res.why, "warn", "🪙");
        SFX.error();
      }
      break;
    }
    case "marketBuyCustom":
    case "marketSellCustom": {
      const isBuy = a === "marketBuyCustom";
      const fn = isBuy ? marketBuy : marketSell;
      if (typeof fn !== "function") break;
      const inp = el.parentElement && el.parentElement.querySelector(".mkt-in");
      const maxFn = isBuy ? marketMaxBuy : marketMaxSell;
      const lim = typeof maxFn === "function" ? maxFn(el.dataset.id) : Infinity;
      const qty = Math.min(
        lim,
        Math.max(0, Math.floor(Number(inp ? inp.value : 0) || 0)),
      );
      const res = fn(el.dataset.id, qty);
      if (res.ok) {
        SFX.craft();
        markAll();
        renderAll();
        openMarketModal();
        save(true);
      } else {
        toast(res.why, "warn", "🪙");
        SFX.error();
      }
      break;
    }
    case "whFilter":
      if (typeof openWarehouseModal === "function")
        openWarehouseModal(el.dataset.id);
      break;
    case "togglePin": {
      if (!S) break;
      if (!Array.isArray(S.pinnedRes)) S.pinnedRes = [];
      const id = el.dataset.id;
      const idx = S.pinnedRes.indexOf(id);
      if (idx >= 0) S.pinnedRes.splice(idx, 1);
      else if (S.pinnedRes.length < 8) S.pinnedRes.push(id);
      else toast("Максимум 8 отслеживаемых ресурсов", "warn", "📌");
      save(true);
      SFX.click();
      markAll();
      renderStatus();
      if (typeof openWarehouseModal === "function") openWarehouseModal();
      break;
    }
    case "clearPins": {
      if (!S) break;
      S.pinnedRes = [];
      save(true);
      SFX.click();
      markAll();
      renderStatus();
      if (typeof openWarehouseModal === "function") openWarehouseModal();
      break;
    }
    case "autoMenu":
      if (typeof openAutoModal === "function") openAutoModal();
      break;
    case "autoPreset": {
      if (!S || typeof applyAutoPreset !== "function") break;
      applyAutoPreset(el.dataset.id);
      if (typeof saveGamePrefs === "function") saveGamePrefs();
      const names = {
        manual: "Всё вручную",
        balanced: "Сбалансировано",
        full: "Всё на автомат",
      };
      toast(
        `Автоматизация: ${names[el.dataset.id] || el.dataset.id}`,
        "info",
        "🤖",
      );
      SFX.click();
      markAll();
      renderAll();
      if (typeof openAutoModal === "function") openAutoModal();
      break;
    }
    case "toggleAmb": {
      if (typeof toggleAmbassador === "function") {
        const on = toggleAmbassador(+el.dataset.id);
        SFX.click();
        toast(on ? "Посол направлен" : "Посол отозван", "info", "🕊️");
        markAll();
        renderAll();
        if (el.dataset.modal && typeof openAutoModal === "function")
          openAutoModal();
      }
      break;
    }
    case "togglePacify": {
      if (!S) break;
      if (typeof ensureAutoCfg === "function") ensureAutoCfg(S);
      if (!S.autoCfg.master) {
        S.autoCfg.master = true;
        S.autoCfg.autoPacify = true;
      } else {
        S.autoCfg.autoPacify = !S.autoCfg.autoPacify;
      }
      if (typeof saveGamePrefs === "function") saveGamePrefs();
      SFX.click();
      toast(
        S.autoCfg.autoPacify
          ? "Авто-умиротворение включено"
          : "Авто-умиротворение выключено",
        "info",
        "🎁",
      );
      markAll();
      renderAll();
      break;
    }
    case "save":
      save();
      break;
    case "exportSave":
      exportSaveFile();
      break;
    case "pickSavesDir":
      pickSavesFolder();
      break;
    case "importSave":
      if (savesDirHandle) openSavesDirModal();
      else openImportPicker();
      break;
    case "importSavePicker":
      openImportPicker();
      break;
    case "loadDirSave": {
      const fname = el.dataset.name;
      if (!savesDirHandle || !fname) break;
      (async () => {
        try {
          const fh = await savesDirHandle.getFileHandle(fname);
          const f = await fh.getFile();
          if (f.size <= 0 || f.size > 10 * 1024 * 1024) {
            toast("Недопустимый размер файла сохранения", "bad");
            return;
          }
          loadSaveFromJsonText(await f.text());
        } catch (err) {
          toast("Не удалось открыть файл сохранения", "bad");
        }
      })();
      break;
    }
    case "help":
      showHelp();
      break;
    case "tutorialMenu": {
      if (!S) break;
      $("menuDrop").classList.remove("on");
      const meta =
        typeof TUTORIAL_META !== "undefined"
          ? TUTORIAL_META
          : { start: { title: "Старт", icon: "🔥" } };
      const advSt =
        typeof loadAdvisorState === "function"
          ? loadAdvisorState()
          : { toursDone: {} };
      const rows = Object.keys(meta)
        .map((tid) => {
          const m = meta[tid];
          const len =
            typeof TUTORIALS !== "undefined" && TUTORIALS[tid]
              ? TUTORIALS[tid].length
              : 0;
          const done = !!(advSt.toursDone && advSt.toursDone[tid]);
          return `<div class="dip-row">
            <div class="dip-meta">
              <b>${m.icon} ${m.title}</b> <span class="hint">(${len} ш.)</span>
              ${done ? `<span class="tag ok" style="margin-left:6px">✓ пройдено</span>` : ""}
            </div>
            <button class="btn btn-s ${tid === "start" ? "btn-p" : ""}" data-a="tutorialStart" data-id="${tid}">▶ Показать</button>
          </div>`;
        })
        .join("");
      openModal(
        `<h2>🎓 Обучение и мини-туры</h2><p class="lede">Выберите стартовый тур или разбор конкретной механики. На время показа игра ставится на паузу.</p><div class="dip-list" style="margin-bottom:14px">${rows}</div><div style="display:flex;gap:10px;justify-content:center"><button class="btn" data-a="modalClose">Закрыть</button></div>`,
      );
      break;
    }
    case "tutorialStart":
      closeModal();
      startTutorial(el.dataset.id || "start");
      break;
    case "tutorialMenuYes":
      closeModal();
      startTutorial("start");
      break;
    case "advisorMenu":
      if (typeof openAdvisorSettings === "function") openAdvisorSettings();
      break;
    case "settingsMenu":
      if (typeof openSettingsModal === "function") openSettingsModal();
      break;
    case "resetPrefs":
      if (typeof resetPrefs === "function") {
        setPausePrefs(resetPrefs());
        if (typeof setMusicEnabled === "function") setMusicEnabled(true);
        if (typeof setSfxEnabled === "function") setSfxEnabled(true);
        if (typeof openSettingsModal === "function") openSettingsModal();
        toast("Настройки сброшены", "info", "🎛️");
      }
      break;
    case "welcomeTutorial":
      closeModal();
      startTutorial();
      break;
    case "welcomeSkip":
      closeModal();
      markOnboarded();
      toast("Пробел — снять паузу · 1–4 — скорость · M — звук", "info", "⏸");
      break;
    case "tutorialNext": {
      if (!tutActive) break;
      setTutIndex(tutIndex + 1);
      const totalLen =
        typeof activeTutSteps !== "undefined" && activeTutSteps
          ? activeTutSteps.length
          : TUT_STEPS.length;
      if (tutIndex >= totalLen) {
        endTutorial(false);
      } else renderTutorialStep();
      break;
    }
    case "tutorialPrev": {
      if (!tutActive) break;
      if (tutIndex > 0) {
        setTutIndex(tutIndex - 1);
        renderTutorialStep();
      }
      break;
    }
    case "tutorialSkip":
      endTutorial(true);
      break;
    case "restart":
      openModal(
        `<h2>Начать заново?</h2><p class="lede">Текущая летопись будет стёрта.</p><div style="display:flex;gap:10px;justify-content:center"><button class="btn btn-d" data-a="restartYes">Погасить и начать</button><button class="btn" data-a="modalClose">Отмена</button></div>`,
      );
      break;
    case "restartYes":
      try {
        localStorage.removeItem(SAVE_KEY);
        localStorage.removeItem(SAVE_KEY + "_tmp");
      } catch (x) {}
      goTitle();
      break;
    case "goTitle":
      try {
        localStorage.removeItem(SAVE_KEY);
        localStorage.removeItem(SAVE_KEY + "_tmp");
      } catch (x) {}
      goTitle();
      break;
    case "endless":
      closeModal();
      toast("Путь бесконечен.", "ok", "🌌");
      break;
    case "modalClose":
      if (modalDismissable) closeModal();
      break;
    case "choice":
      resolveChoice(+el.dataset.i);
      SFX.click();
      break;
    case "heir": {
      const p = byId(+el.dataset.id);
      if (p && p.alive) crown(p, false);
      else if (S.succession) openSuccession(S.succession.cause || "трон пуст");
      break;
    }
    case "dyn": {
      const d = S.dyn.find((x) => x.id === +el.dataset.id);
      if (d) {
        const mem = alive()
          .filter((p) => p.dyn === d.id)
          .sort((a, b) => {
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
        if (mem && mem.alive) crown(mem, true);
        else if (S.succession)
          openSuccession(S.succession.cause || "трон пуст");
      }
      break;
    }
    case "proclaimOpen":
      openProclaim();
      break;
    case "proclaim":
      proclaim();
      break;
    case "craft": {
      if (S && S.pendingDecision) {
        toast("Сначала примите решение по текущему событию!", "warn", "⏸");
        SFX.error();
        break;
      }
      const r =
        typeof findRecipe === "function"
          ? findRecipe(el.dataset.id)
          : RECIPES.find((x) => (x.id || x.o) === el.dataset.id);
      if (!r || !recUnlocked(r)) break;
      const cap = typeof ITEM_CAPS !== "undefined" ? ITEM_CAPS[r.o] : null;
      const curStock = stock(r.o);
      if (cap != null && curStock >= cap) {
        toast(
          `Достигнут предел бонуса для «${RES[r.o][0]}» (${cap} шт.)`,
          "warn",
          "⚠️",
        );
        SFX.error();
        break;
      }
      let n = +el.dataset.n,
        made = 0;
      if (cap != null)
        n = Math.min(n, Math.max(1, Math.ceil((cap - curStock) / r.q)));
      while (n-- > 0 && canPay(r.in)) {
        if (cap != null && stock(r.o) >= cap) break;
        pay(r.in);
        addRes(r.o, r.q);
        made += r.q;
        S.stats.crafts[r.o] = (S.stats.crafts[r.o] || 0) + r.q;
        if (r.o === "leather" && typeof craftLeatherBatch === "function") {
          const extraL = craftLeatherBatch(1);
          if (extraL > 0) {
            addRes("leather", extraL);
            made += extraL;
            S.stats.crafts.leather = (S.stats.crafts.leather || 0) + extraL;
          }
        }
        const job =
          typeof jobForRecipe === "function" ? jobForRecipe(r) : "craft";
        const p =
          namedWorkers(job).sort((x, y) => jlvl(y, job) - jlvl(x, job))[0] ||
          alive().find((x) => x.id !== S.rulerId && age(x) >= 12);
        if (p) {
          let sk = JOBS[job].sk;
          while (SKILLS[sk] && SKILLS[sk][2] && p.sk[SKILLS[sk][2]] != null)
            sk = SKILLS[sk][2];
          p.sk[sk] = (p.sk[sk] || 0) + 6;
        }
      }
      if (made > 0) {
        floaty(el, "+" + made + " " + RES[r.o][1]);
        SFX.craft();
        log("people", RES[r.o][1], `Создано: <b>${RES[r.o][0]}</b> ×${made}.`);
        checkObjectives();
        markAll();
        renderAll();
      } else SFX.error();
      break;
    }
    case "quickCraft": {
      if (typeof runQuickCraft === "function")
        runQuickCraft(el.dataset.id, Number(el.dataset.need || 0), el);
      break;
    }
    case "quickCraftCost": {
      if (S && S.pendingDecision) {
        toast("Сначала примите решение по текущему событию!", "warn", "⏸");
        SFX.error();
        break;
      }
      const cost =
        el.dataset.kind === "bld"
          ? BUILDINGS[el.dataset.id] && BUILDINGS[el.dataset.id].cost
          : (
              (typeof findRecipe === "function"
                ? findRecipe(el.dataset.id)
                : RECIPES.find((x) => (x.id || x.o) === el.dataset.id)) || {}
            ).in;
      const plan =
        cost && typeof planCostCraft === "function"
          ? planCostCraft(cost)
          : null;
      const made =
        plan && typeof execCraftPlan === "function"
          ? execCraftPlan(plan)
          : null;
      if (made) {
        const msg = Object.entries(made)
          .map(([k, v]) => `${RES[k][0]} ×${v}`)
          .join(", ");
        floaty(el, "⚒️ Готово");
        SFX.craft();
        log("people", "⚒️", `Докрафчено для задачи: <b>${msg}</b>.`);
        checkObjectives();
        markAll();
        renderAll();
      } else SFX.error();
      break;
    }
    case "quickCraftMax": {
      if (S && S.pendingDecision) {
        toast("Сначала примите решение по текущему событию!", "warn", "⏸");
        SFX.error();
        break;
      }
      const id = el.dataset.id;
      const rRef =
        typeof findRecipe === "function"
          ? findRecipe(id)
          : RECIPES.find((x) => (x.id || x.o) === id);
      const outId = rRef ? rRef.o : id;
      const limit = Number(el.dataset.n || 0);
      const res =
        typeof planMaxCraft === "function"
          ? planMaxCraft(id, limit > 0 ? limit : Infinity)
          : null;
      const made =
        res && res.plan && typeof execCraftPlan === "function"
          ? execCraftPlan(res.plan)
          : null;
      if (made && made[outId]) {
        const msg = Object.entries(made)
          .map(([k, v]) => `<b>${RES[k][0]}</b> ×${v}`)
          .join(", ");
        floaty(el, "+" + made[outId] + " " + RES[outId][1]);
        SFX.craft();
        log("people", RES[outId][1], `Создано: ${msg}.`);
        checkObjectives();
        markAll();
        renderAll();
      } else SFX.error();
      break;
    }
    case "research": {
      if (queueTech(el.dataset.id, false)) {
        SFX.click();
        markAll();
        renderAll();
      } else SFX.error();
      break;
    }
    case "researchChain": {
      if (queueTech(el.dataset.id, true)) {
        SFX.click();
        markAll();
        renderAll();
      } else SFX.error();
      break;
    }
    case "unqueueTech": {
      const dropped = unqueueTech(el.dataset.id);
      if (dropped > 0)
        toast("Снято вместе с зависимыми в очереди", "info", "🔗");
      SFX.click();
      markAll();
      renderAll();
      break;
    }
    case "moveQueueTech": {
      if (moveQueueTech(el.dataset.id, +el.dataset.dir)) {
        SFX.click();
        markAll();
        renderAll();
      } else SFX.error();
      break;
    }
    case "clearTechQueue": {
      clearTechQueue();
      SFX.click();
      markAll();
      renderAll();
      break;
    }
    case "pour": {
      if (S && S.pendingDecision) {
        toast("Сначала примите решение по текущему событию!", "warn", "⏸");
        SFX.error();
        break;
      }
      if (!S.research || S.knowledge < 1) break;
      const t = TECHS.find((x) => x[0] === S.research);
      if (!t) break;
      const need = t[3] - (S.resProg[S.research] || 0);
      const pour = Math.min(S.knowledge, Math.max(0, need));
      S.knowledge -= pour;
      S.resProg[S.research] = (S.resProg[S.research] || 0) + pour;
      floaty(el, "⚡+" + Math.round(pour));
      researchTick(false);
      markAll();
      renderAll();
      break;
    }
    case "build": {
      if (S && S.pendingDecision) {
        toast("Сначала примите решение по текущему событию!", "warn", "⏸");
        SFX.error();
        break;
      }
      const b = BUILDINGS[el.dataset.id];
      const qMax = typeof buildQueueMax === "function" ? buildQueueMax() : 3;
      const queued = S.queue.filter((q) => q.id === el.dataset.id).length;
      if (
        !b ||
        (b.t && !has(b.t)) ||
        (b.stage && S.stage < b.stage) ||
        S.queue.length >= qMax ||
        bcount(el.dataset.id) + queued >= b.max
      )
        break;
      if (pay(b.cost)) {
        S.queue.push({ id: el.dataset.id, left: b.time });
        log(
          "people",
          "🏗️",
          `Заложено строительство: ${b.n} (примерно ${b.time} сез.).`,
        );
        SFX.craft();
        markAll();
        renderAll();
      } else SFX.error();
      break;
    }
    case "moveBuild": {
      if (
        typeof moveBuildQueue === "function" &&
        moveBuildQueue(+el.dataset.i, +el.dataset.dir)
      ) {
        SFX.click();
        markAll();
        renderAll();
      } else SFX.error();
      break;
    }
    case "toggleBldPause": {
      if (!S) break;
      const bid = el.dataset.id;
      if (!S.bldPaused) S.bldPaused = {};
      if (!S.bldActive) S.bldActive = {};
      S.bldPaused[bid] = !S.bldPaused[bid];
      S.bldActive[bid] = S.bldPaused[bid] ? 0 : bldCond(bid) / 100;
      SFX.click();
      markAll();
      renderAll();
      break;
    }
    case "repairAllBld": {
      if (!S || typeof repairAllBuildings !== "function") break;
      const n = repairAllBuildings();
      if (n > 0) {
        SFX.craft();
        toast(`Отремонтировано типов построек: ${n}`, "ok", "🔧");
        markAll();
        renderAll();
      } else {
        SFX.error();
        toast("Не хватает материалов для ремонта", "warn", "⚠️");
      }
      break;
    }
    case "demolish": {
      if (!S) break;
      if (S.pendingDecision) {
        toast("Сначала примите решение по текущему событию!", "warn", "⏸");
        SFX.error();
        break;
      }
      const id = el.dataset.id;
      const n = Math.max(1, Math.floor(Number(el.dataset.n || 1) || 1));
      const res =
        typeof demolishBuilding === "function"
          ? demolishBuilding(id, n)
          : { ok: false, why: "Недоступно" };
      if (res.ok) {
        const b = BUILDINGS[id];
        SFX.chop();
        toast(
          `${b && b.seats ? "Расселено" : "Разобрано"}: ${b ? b.n : id}${res.count > 1 ? ` ×${res.count}` : ""}`,
          "info",
          "🧹",
        );
        markAll();
        renderAll();
        save(true);
      } else {
        toast(res.why, "warn", "⚠️");
        SFX.error();
      }
      break;
    }
    case "salvage": {
      if (!S) break;
      if (S.pendingDecision) {
        toast("Сначала примите решение по текущему событию!", "warn", "⏸");
        SFX.error();
        break;
      }
      const id = el.dataset.id;
      const n = Math.max(1, Math.floor(Number(el.dataset.n || 1) || 1));
      const res =
        typeof salvageItem === "function"
          ? salvageItem(id, n)
          : { ok: false, why: "Недоступно" };
      if (res.ok) {
        SFX.craft();
        toast(
          `${res.forge ? "Переплавлено" : "Разобрано"}: ${RES[id] ? RES[id][0] : id} ×${res.count}`,
          "info",
          res.forge ? "🔥" : "♻️",
        );
        markAll();
        renderAll();
        if ($("whGrid") && typeof openWarehouseModal === "function")
          openWarehouseModal();
        save(true);
      } else {
        toast(res.why, "warn", "⚠️");
        SFX.error();
      }
      break;
    }
    case "hireGuild": {
      if (!S || !S.queue || !S.queue.length || !has("coin")) break;
      if (S.pendingDecision) {
        toast("Сначала примите решение по текущему событию!", "warn", "⏸");
        SFX.error();
        break;
      }
      const gCost = 12 + S.stage * 6;
      if (stock("coins") + 1e-6 < gCost) {
        toast(`Не хватает монет (нужно ${gCost} 🪙)`, "warn", "🪙");
        SFX.error();
        break;
      }
      addRes("coins", -gCost);
      const q0 = S.queue[0];
      const b0 = BUILDINGS[q0.id];
      q0.left -= 2.5;
      log(
        "people",
        "🪙",
        `Нанята строительная артель для «${b0 ? b0.n : q0.id}» (−${gCost} 🪙, −2.5 сез.).`,
      );
      if (q0.left <= 0 && typeof completeBuildHead === "function") {
        completeBuildHead();
      } else {
        SFX.craft();
      }
      markAll();
      renderAll();
      save(true);
      break;
    }
    case "cancelBuild": {
      if (S && S.pendingDecision) {
        toast("Сначала примите решение по текущему событию!", "warn", "⏸");
        SFX.error();
        break;
      }
      const idx = Number(el.dataset.i);
      if (!Number.isInteger(idx) || idx < 0 || idx >= S.queue.length) break;
      const q = S.queue[idx],
        b = q && BUILDINGS[q.id];
      if (q && b) {
        const refund = q.left < b.time ? 0.5 : 1;
        for (const k in b.cost) addRes(k, b.cost[k] * refund);
        S.queue.splice(idx, 1);
        toast(
          refund < 1
            ? "Стройка отменена (возврат 50%)"
            : "Убрано из очереди (возврат 100%)",
          "info",
        );
        markAll();
        renderAll();
      }
      break;
    }
    case "jobPlus": {
      const j = el.dataset.id;
      const free = assigned().abstractFree;
      const step = Math.max(1, Number(el.dataset.step || S.ui.jobStep || 1));
      const cur = workersOf(j).count;
      const maxPlaces =
        typeof jobCapPlaces === "function" ? jobCapPlaces(j) : Infinity;
      const room = Number.isFinite(maxPlaces)
        ? Math.max(0, maxPlaces - cur)
        : Infinity;
      const add = Math.min(step, free, room);
      const ok =
        typeof jobAssignable === "function" ? jobAssignable(j) : jobReady(j).ok;
      if (add > 0 && ok) {
        S.jobs[j] = (S.jobs[j] || 0) + add;
        if (typeof reconcileJobsBySource === "function")
          reconcileJobsBySource();
        SFX.click();
        markAll();
        renderAll();
      } else {
        if (room <= 0 && Number.isFinite(maxPlaces)) {
          toast(`Нет свободных мест (${cur}/${maxPlaces})`, "warn");
        }
        SFX.error();
      }
      break;
    }
    case "jobMinus": {
      const j = el.dataset.id;
      const cur = S.jobs[j] || 0;
      const lk = typeof jobLock === "function" ? jobLock(j) : 0;
      const step = Math.max(1, Number(el.dataset.step || S.ui.jobStep || 1));
      const sub = Math.min(step, Math.max(0, cur - lk));
      if (sub > 0) {
        S.jobs[j] = cur - sub;
        if (typeof reconcileJobsBySource === "function")
          reconcileJobsBySource();
        SFX.click();
        markAll();
        renderAll();
      } else if (lk > 0 && cur <= lk) {
        toast(`Закреплено замком (мин. ${lk})`, "warn", "🔒");
        SFX.error();
      }
      break;
    }
    case "toggleJobLock": {
      if (!S) break;
      const j = el.dataset.id;
      if (!S.jobLocks) S.jobLocks = {};
      if (S.jobLocks[j] > 0) {
        delete S.jobLocks[j];
        toast(`Замок снят: ${JOBS[j] ? JOBS[j].n : j}`, "info", "🔓");
      } else {
        const inp =
          el.parentElement && el.parentElement.querySelector(".lock-in");
        const rawVal = inp ? Math.floor(Number(inp.value) || 0) : 0;
        const val = rawVal > 0 ? rawVal : Math.max(1, S.jobs[j] || 0);
        S.jobLocks[j] = val;
        if (typeof enforceJobLocks === "function") enforceJobLocks(true);
        const cur = S.jobs[j] || 0;
        toast(
          cur < val
            ? `Закреплено ≥ ${val} (пока доступно ${cur} без снятия других замков)`
            : `Закреплено: ${JOBS[j] ? JOBS[j].n : j} ≥ ${val}`,
          cur < val ? "warn" : "ok",
          "🔒",
        );
      }
      SFX.click();
      markAll();
      renderAll();
      break;
    }
    case "jobStep":
      S.ui.jobStep = Math.max(1, +el.dataset.id || 1);
      D.people = 1;
      renderPanel(true);
      SFX.click();
      break;
    case "distribute":
      distribute();
      toast("Работники распределены", "ok", "🧭");
      markAll();
      renderAll();
      break;
    case "assignIdle":
      assignIdle();
      toast("Свободные руки направлены в дело", "ok", "⚡");
      SFX.click();
      markAll();
      renderAll();
      break;
    case "clearJobs": {
      const kept = {};
      for (const j in S.jobs) {
        const lk = typeof jobLock === "function" ? jobLock(j) : 0;
        if (lk > 0 && S.jobs[j] > 0) kept[j] = Math.min(S.jobs[j], lk);
      }
      S.jobs = kept;
      if (typeof reconcileJobsBySource === "function") reconcileJobsBySource();
      const hasKept = Object.values(kept).some((v) => v > 0);
      toast(
        hasKept
          ? "Свободные работники освобождены"
          : "Безымянные работники освобождены",
        "info",
        "↩️",
      );
      SFX.click();
      markAll();
      renderAll();
      break;
    }
    case "evolve": {
      const p = byId(+el.dataset.id);
      if (p && typeof getAvailableEvolutions === "function") {
        delete p.evolveDeclinedJob;
        const branches = getAvailableEvolutions(p);
        if (branches.length === 1) {
          if (typeof evolvePersonJob === "function") {
            evolvePersonJob(p, branches[0].job);
          }
          SFX.tech();
        } else if (branches.length > 1) {
          if (typeof enqueueDecision === "function") {
            enqueueDecision("evolveChoice", {
              pid: p.id,
              opt1Job: branches[0].job,
              opt1Title: `${JOBS[branches[0].job].i} ${JOBS[branches[0].job].n}`,
              opt2Job: branches[1].job,
              opt2Title: `${JOBS[branches[1].job].i} ${JOBS[branches[1].job].n}`,
            });
          }
          SFX.click();
        }
        markAll();
        renderAll();
      }
      break;
    }
    case "selEnt": {
      const id = +el.dataset.id;
      S.ui.dipGuide = false;
      if (S.ui.selEnt === id) {
        S.ui.selEnt = null;
        S.ui.selTile = null;
      } else {
        const ent = S.world.ents.find((x) => x.id === id);
        S.ui.selEnt = id;
        if (ent) S.ui.selTile = { x: ent.mx, y: ent.my };
      }
      markAll();
      renderPanel(true);
      SFX.click();
      break;
    }
    case "clearEnt":
      S.ui.dipGuide = false;
      S.ui.selEnt = null;
      S.ui.selTile = null;
      markAll();
      renderPanel(true);
      SFX.click();
      break;
    case "focusTile":
      S.ui.tab = "map";
      S.ui.overlay = "own";
      S.ui.dipGuide = false;
      S.ui.selEnt = null;
      S.ui.selTile = { x: +el.dataset.x, y: +el.dataset.y };
      markAll();
      renderPanel(true);
      SFX.click();
      break;
    case "buildBridge": {
      if (!S || S.pendingDecision) {
        toast("Сначала примите решение по текущему событию!", "warn", "⏸");
        SFX.error();
        break;
      }
      const res =
        typeof buildTileBridge === "function"
          ? buildTileBridge(+el.dataset.x, +el.dataset.y, el.dataset.kind)
          : { ok: false, why: "Недоступно" };
      if (res.ok) {
        SFX.craft();
        toast("Мост построен!", "ok", "🌉");
        markAll();
        renderAll();
        save(true);
      } else {
        toast(res.why, "warn");
        SFX.error();
      }
      break;
    }
    case "destroyBridge": {
      if (!S || S.pendingDecision) {
        toast("Сначала примите решение по текущему событию!", "warn", "⏸");
        SFX.error();
        break;
      }
      const res =
        typeof destroyTileBridge === "function"
          ? destroyTileBridge(+el.dataset.x, +el.dataset.y)
          : { ok: false, why: "Недоступно" };
      if (res.ok) {
        SFX.chop();
        toast("Мост разрушен", "info", "🔥");
        markAll();
        renderAll();
        save(true);
      } else {
        toast(res.why, "warn");
        SFX.error();
      }
      break;
    }
    case "dipGuide":
      S.ui.dipGuide = !S.ui.dipGuide;
      if (S.ui.dipGuide) S.ui.selEnt = null;
      markAll();
      renderPanel(true);
      SFX.click();
      break;
    case "selDyn":
      S.ui.selDyn = +el.dataset.id;
      D.rod = 1;
      renderPanel(true);
      if (el.dataset.top && $("panel")) $("panel").scrollTop = 0;
      SFX.click();
      break;
    case "dynFilter":
      S.ui.dynFilter = el.dataset.id;
      S.ui.dynShowAll = false;
      D.rod = 1;
      renderPanel(true);
      SFX.click();
      break;
    case "toggleDynAll":
      S.ui.dynShowAll = !S.ui.dynShowAll;
      D.rod = 1;
      renderPanel(true);
      SFX.click();
      break;
    case "setSuccLaw": {
      if (!S || S.pendingDecision) break;
      const target =
        el.dataset.id === "primogeniture" ? "primogeniture" : "seniority";
      const cur = typeof getSuccLaw === "function" ? getSuccLaw() : "seniority";
      if (target === cur) break;
      if (S.flags && S.flags.regent) {
        toast("При регентстве закон престола менять нельзя", "warn");
        SFX.error();
        break;
      }
      if (S.flags && S.flags.succLawRulerId === S.rulerId) {
        toast("Закон уже менялся в этом правлении", "warn");
        SFX.error();
        break;
      }
      const costStab = 50;
      if (S.stability < costStab) {
        toast(`Нужно согласие не ниже ${costStab}`, "warn");
        SFX.error();
        break;
      }
      if (!S.flags) S.flags = {};
      S.flags.succLaw = target;
      S.flags.succLawRulerId = S.rulerId;
      S.flags.designatedHeir = null;
      S.stability = clamp(S.stability - costStab, 0, 100);
      const lbl =
        target === "primogeniture"
          ? "Прямая кровь (первородство)"
          : "Родовое старшинство";
      log(
        "rod",
        "⚖️",
        `Утверждён новый закон престола: <b>${lbl}</b> (−${costStab} ⚖️).`,
      );
      toast(`Закон престола: ${lbl}`, "ok", "⚖️");
      SFX.win();
      markAll();
      renderAll();
      save(true);
      break;
    }
    case "ent":
      if (S && S.pendingDecision) {
        toast("Сначала примите решение по текущему событию!", "warn", "⏸");
        SFX.error();
        break;
      }
      entAction(+el.dataset.id, el.dataset.do);
      break;
    case "openMarry":
      if (typeof openMarriageModal === "function")
        openMarriageModal(+el.dataset.id);
      break;
    case "openBorrow":
      if (typeof openBorrowModal === "function")
        openBorrowModal(+el.dataset.id);
      break;
    case "borrowWorkers": {
      if (typeof requestDynWorkers !== "function") break;
      const res = requestDynWorkers(
        +el.dataset.id,
        +el.dataset.n,
        el.dataset.pay === "1",
      );
      if (res.ok) {
        SFX.click();
        markAll();
        renderAll();
        if (typeof openBorrowModal === "function")
          openBorrowModal(+el.dataset.id);
        save(true);
      } else {
        toast(res.why, "warn");
        SFX.error();
      }
      break;
    }
    case "borrowCustom": {
      if (typeof requestDynWorkers !== "function") break;
      const inp = $("borrowQtyIn");
      const qty = inp ? Math.floor(Number(inp.value) || 0) : 0;
      const res = requestDynWorkers(
        +el.dataset.id,
        qty,
        el.dataset.pay === "1",
      );
      if (res.ok) {
        SFX.click();
        markAll();
        renderAll();
        if (typeof openBorrowModal === "function")
          openBorrowModal(+el.dataset.id);
        save(true);
      } else {
        toast(res.why, "warn");
        SFX.error();
      }
      break;
    }
    case "releaseWorkers": {
      if (typeof releaseDynWorkers !== "function") break;
      const res = releaseDynWorkers(+el.dataset.id, +el.dataset.n);
      if (res.ok) {
        SFX.click();
        markAll();
        renderAll();
        if (typeof openBorrowModal === "function")
          openBorrowModal(+el.dataset.id);
        save(true);
      } else {
        toast(res.why, "warn");
        SFX.error();
      }
      break;
    }
    case "marryLocal": {
      const p = byId(+el.dataset.pid);
      const c = byId(+el.dataset.cid);
      if (typeof marryWithLocal === "function") {
        const res = marryWithLocal(p, c);
        if (res.ok) {
          closeModal();
          markAll();
          renderAll();
          save(true);
        } else {
          toast(res.why, "warn");
          SFX.error();
        }
      }
      break;
    }
    case "marryEnt": {
      const p = byId(+el.dataset.pid);
      const ent = S.world && S.world.ents.find((x) => x.id === +el.dataset.eid);
      if (ent && typeof entMarryForPerson === "function") {
        const ok = entMarryForPerson(ent, p, (m) => {
          toast(m, "warn");
          SFX.error();
          return false;
        });
        if (ok) {
          closeModal();
          markAll();
          renderAll();
          save(true);
        }
      }
      break;
    }
    case "marryOutside": {
      const p = byId(+el.dataset.pid);
      if (typeof marryWithOutside === "function") {
        const res = marryWithOutside(p);
        if (res.ok) {
          closeModal();
          markAll();
          renderAll();
          save(true);
        } else {
          toast(res.why, "warn");
          SFX.error();
        }
      }
      break;
    }
    case "launch": {
      if (stock("ark") < 1 || S.voyage > 0 || S.launched) break;
      if (bldCond("launchpad") < 100 || isBldPaused("launchpad")) {
        toast("Космодром требует ремонта или приостановлен!", "warn", "🔧");
        SFX.error();
        break;
      }
      addRes("ark", -1);
      S.voyage = 4;
      SFX.launch();
      log("sys", "🛸", "<b class='gold'>КОВЧЕГ СТАРТОВАЛ.</b>");
      toast("Ковчег запущен!", "ok", "🛸");
      markAll();
      renderAll();
      break;
    }
    case "logFilter": {
      if (!S || !S.ui) break;
      const id = el.dataset.id;
      if (!S.ui.logHidden) S.ui.logHidden = {};
      const realCats = Object.keys(LOGCATS).filter((k) => k !== "all");

      if (id === "all") {
        S.ui.logHidden = {};
      } else if (e.shiftKey || e.altKey) {
        // Shift+клик / Alt+клик: оставить только выбранную категорию
        S.ui.logHidden = {};
        for (const c of realCats) {
          if (c !== id) S.ui.logHidden[c] = true;
        }
      } else {
        // Обычный клик: переключить вкл/выкл
        S.ui.logHidden[id] = !S.ui.logHidden[id];
        const hiddenCount = realCats.filter((c) => S.ui.logHidden[c]).length;
        if (hiddenCount === 0) S.ui.logHidden = {};
      }

      save(true);
      renderFilters();
      rebuildLog();
      SFX.click();
      break;
    }
  }
});
document.addEventListener("change", (e) => {
  const el = e.target.closest("[data-ch]");
  if (!el || !S) return;
  switch (el.dataset.ch) {
    case "jobLockVal": {
      const j = el.dataset.id;
      if (!S.jobLocks) S.jobLocks = {};
      const val = Math.max(
        0,
        Math.min(9999, Math.floor(Number(el.value) || 0)),
      );
      el.value = String(val);
      if (S.jobLocks[j] > 0) {
        if (val <= 0) {
          delete S.jobLocks[j];
          toast(`Замок снят: ${JOBS[j] ? JOBS[j].n : j}`, "info", "🔓");
        } else {
          S.jobLocks[j] = val;
          if (typeof enforceJobLocks === "function") enforceJobLocks(true);
        }
        el.blur();
        SFX.click();
        markAll();
        renderAll();
      }
      break;
    }
    case "job": {
      const p = byId(+el.dataset.id);
      if (p) {
        if (
          typeof isPlayerControlled === "function" &&
          !isPlayerControlled(p)
        ) {
          toast("Нельзя управлять именными других родов", "warn");
          SFX.error();
          el.value = p.job || "";
          break;
        }
        if (el.value) {
          const canTake =
            typeof canPersonTakeJob === "function"
              ? canPersonTakeJob(p, el.value)
              : jobReady(el.value).ok;
          if (!canTake) {
            const reqSk = JOBS[el.value] && JOBS[el.value].sk;
            const isEv =
              typeof isEvolvedSkill === "function" && isEvolvedSkill(reqSk);
            const baseSk =
              typeof baseSkillFor === "function" ? baseSkillFor(reqSk) : reqSk;
            const msg = isEv
              ? `Для «${JOBS[el.value].n}» требуется эволюция навыка «${SKILLS[baseSk] ? SKILLS[baseSk][0] : baseSk}» (ур. ${EVOLVE_LVL})`
              : jobReady(el.value).why || "Эта работа сейчас недоступна";
            toast(msg, "warn");
            SFX.error();
            el.value = p.job || "";
            break;
          }
        }
        p.job = el.value || null;
        p.mentorName = null;
        if (!p.job && p.childApprentice != null) {
          const ch = byId(p.childApprentice);
          if (ch && ch.apprenticeOf === p.id) {
            ch.apprenticeOf = null;
            ch.mentorName = null;
          }
          p.childApprentice = null;
        }
        delete p.evolveDeclinedJob;
        markAll();
        renderAll();
      }
      break;
    }
    case "autoCfg": {
      if (typeof ensureAutoCfg === "function") ensureAutoCfg(S);
      const k = el.dataset.k;
      if (el.type === "checkbox") S.autoCfg[k] = el.checked;
      else if (el.type === "number" || el.type === "range")
        S.autoCfg[k] = Math.max(0, Math.round(Number(el.value) || 0));
      else S.autoCfg[k] = el.value;
      if (typeof saveGamePrefs === "function") saveGamePrefs();
      SFX.click();
      markAll();
      renderAll();
      if (el.dataset.rerender && typeof openAutoModal === "function")
        openAutoModal();
      break;
    }
    case "autoLim": {
      if (typeof setAutoLimit === "function")
        setAutoLimit(el.dataset.id, el.value);
      if (typeof saveGamePrefs === "function") saveGamePrefs();
      markAll();
      renderAll();
      break;
    }
    case "auto": {
      S.auto[el.dataset.id] = el.checked;
      if (typeof saveGamePrefs === "function") saveGamePrefs();
      SFX.click();
      markAll();
      break;
    }
    case "pref": {
      if (typeof setPref !== "function") break;
      const val = el.type === "checkbox" ? el.checked : el.value;
      setPausePrefs(setPref(el.dataset.pref, val));
      if (el.dataset.pref === "music" && typeof setMusicEnabled === "function")
        setMusicEnabled(val);
      if (el.dataset.pref === "sfx" && typeof setSfxEnabled === "function")
        setSfxEnabled(val);
      SFX.click();
      break;
    }
    case "prefAdv": {
      if (typeof loadAdvisorState !== "function") break;
      const st = loadAdvisorState();
      st.off = !el.checked;
      saveAdvisorState(st);
      if (typeof renderAdvisor === "function") renderAdvisor();
      SFX.click();
      break;
    }
  }
});
document.addEventListener("input", (e) => {
  if (
    e.target &&
    e.target.classList &&
    e.target.classList.contains("lock-in")
  ) {
    e.target.dataset.typing = String(Date.now());
  }
  const slider = e.target.closest && e.target.closest(".war-alloc-slider");
  if (slider && S && S.world && Array.isArray(S.world.ents)) {
    const targetId = +slider.dataset.id;
    if (typeof setWarAllocation === "function") {
      setWarAllocation(targetId, slider.value);
    }

    const wars = S.world.ents.filter((x) => x.status === "war");
    const totalMil = typeof militaryPower === "function" ? militaryPower() : 0;
    const totalW =
      typeof workersOf === "function" ? workersOf("warrior").count : 0;
    const rNow = ruler(),
      regNow =
        S.flags && S.flags.regent && S.regentId != null
          ? byId(S.regentId)
          : null;
    const ldr = S.flags && S.flags.regent ? regNow : rNow;
    const braveB =
      ldr && ldr.alive && ldr.traits && ldr.traits.includes("brave") ? 1.5 : 0;

    wars.forEach((w) => {
      const sh = typeof warFrontShare === "function" ? warFrontShare(w) : 1;
      const pct = Math.round(sh * 100);
      const fMil = totalMil * sh;
      const fW = Math.round(totalW * sh);
      const their =
        typeof aiDefensePower === "function" ? aiDefensePower(w) : w.mil || 0;
      const avgD =
        ((fMil - their) / (fMil + their + 1)) * 10 + (w.leads ? 3 + braveB : 0);

      // Синхронизируем положение всех остальных ползунков на экране
      document
        .querySelectorAll(`.war-alloc-slider[data-id="${w.id}"]`)
        .forEach((s) => {
          if (s !== slider) s.value = String(pct);
        });

      // Обновляем бейдж процентов и мощи
      document
        .querySelectorAll(`.alloc-val[data-id="${w.id}"]`)
        .forEach((b) => {
          b.textContent = `${pct}% (${fMil.toFixed(1)} ⚔️)`;
        });

      // Обновляем строку статуса и прогноз
      document
        .querySelectorAll(`.war-subline[data-id="${w.id}"]`)
        .forEach((s) => {
          s.innerHTML = `Ваша мощь: <b>${fMil.toFixed(1)}</b> (воинов: ${fW}, ${pct}%) vs Враг: <b>${their.toFixed(1)}</b> · прогноз: <b class="${avgD >= 0 ? "ok" : "bad"}">${fmt1(avgD)}/сез.</b> · автобой каждый сезон`;
        });
    });
  }
});
document.addEventListener("change", (e) => {
  const slider = e.target.closest && e.target.closest(".war-alloc-slider");
  if (slider && S) {
    if (typeof renderWarBanner === "function") renderWarBanner();
    if (S.ui && S.ui.tab === "map" && typeof renderMapSubPanel === "function")
      renderMapSubPanel();
  }
});
document.addEventListener("keydown", (e) => {
  if (
    e.target.tagName === "INPUT" ||
    e.target.tagName === "SELECT" ||
    e.target.tagName === "TEXTAREA"
  ) {
    if (e.key === "Enter" && !$("title").classList.contains("hidden")) {
      e.preventDefault();
      if (e.target.blur) e.target.blur();
      requestStartGame();
    } else if (
      e.key === "Enter" &&
      S &&
      e.target.classList &&
      e.target.classList.contains("lock-in")
    ) {
      const j = e.target.dataset.id;
      const val = Math.max(
        0,
        Math.min(9999, Math.floor(Number(e.target.value) || 0)),
      );
      if (!S.jobLocks) S.jobLocks = {};
      if (val <= 0) {
        delete S.jobLocks[j];
        toast(`Замок снят: ${JOBS[j] ? JOBS[j].n : j}`, "info", "🔓");
      } else {
        S.jobLocks[j] = val;
        if (typeof enforceJobLocks === "function") enforceJobLocks(true);
        toast(`Закреплено: ${JOBS[j] ? JOBS[j].n : j} ≥ ${val}`, "ok", "🔒");
      }
      delete e.target.dataset.typing;
      e.target.blur();
      SFX.click();
      markAll();
      renderAll();
    }
    return;
  }
  if (
    e.key === "Escape" &&
    modalDismissable &&
    $("modalRoot").classList.contains("on")
  ) {
    closeModal();
    return;
  }
  if (!$("title").classList.contains("hidden")) {
    if (
      e.key === "Enter" &&
      !$("modalRoot").classList.contains("on") &&
      !(e.target && e.target.closest && e.target.closest("button, a"))
    ) {
      e.preventDefault();
      requestStartGame();
    }
    return;
  }
  if (!S) return;
  if ($("modalRoot").classList.contains("on")) return;
  if (e.code === "Space") {
    e.preventDefault();
    const v = S.speed === 0 ? S.prevSpeed || 1 : 0;
    S.speed = v;
    document
      .querySelectorAll(".spd")
      .forEach((b) => b.classList.toggle("sel", +b.dataset.id === v));
  }
  if (["1", "2", "3", "4"].includes(e.key)) {
    const v = [1, 2, 4, 8][+e.key - 1];
    S.speed = v;
    S.prevSpeed = v;
    document
      .querySelectorAll(".spd")
      .forEach((b) => b.classList.toggle("sel", +b.dataset.id === v));
  }
  if (e.key.toLowerCase() === "m" || e.key === "ь") {
    S.muted = !S.muted;
    if (AU.master) AU.master.gain.value = S.muted ? 0 : 0.5;
    $("muteBtn").textContent = S.muted ? "🔇" : "🔊";
    if (typeof saveGamePrefs === "function") saveGamePrefs({ muted: S.muted });
  }
});
const cv = $("embers"),
  ctx = cv.getContext("2d");
let parts = [],
  DPR = Math.min(1.75, window.devicePixelRatio || 1);
function spawnPart(any) {
  return {
    x: uiRnd() * innerWidth,
    y: any ? uiRnd() * innerHeight : innerHeight + 10,
    vy: 0.25 + uiRnd() * 0.7,
    vx: (uiRnd() - 0.5) * 0.3,
    r: 0.8 + uiRnd() * 2.2,
    a: uiRnd() * Math.PI * 2,
    tw: 0.5 + uiRnd() * 2,
    c: uiRnd(),
  };
}
function sizeCanvas() {
  cv.width = innerWidth * DPR;
  cv.height = innerHeight * DPR;
  cv.style.width = innerWidth + "px";
  cv.style.height = innerHeight + "px";
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  const n = clamp(Math.round((innerWidth * innerHeight) / 26000), 22, 70);
  parts = [];
  for (let i = 0; i < n; i++) parts.push(spawnPart(true));
}
function drawEmbers(dt) {
  ctx.clearRect(0, 0, innerWidth, innerHeight);
  const era = S ? S.era : 0,
    cs = getComputedStyle(document.body);
  const c1 = cs.getPropertyValue("--acc1").trim() || "#ff9d45",
    c2 = cs.getPropertyValue("--acc2").trim() || "#ff5c33";
  ctx.globalCompositeOperation = "lighter";
  const space = era >= 11;
  parts.forEach((p) => {
    p.a += dt * 0.003 * p.tw;
    if (space) {
      p.x += p.vx * dt * 0.02;
      p.y += Math.sin(p.a) * 0.05;
      ctx.fillStyle = p.c > 0.5 ? c1 : c2;
      ctx.globalAlpha = (0.25 + Math.abs(Math.sin(p.a)) * 0.55) * 0.7;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * 0.8, 0, 7);
      ctx.fill();
      if (p.x < -10) p.x = innerWidth + 10;
      if (p.x > innerWidth + 10) p.x = -10;
    } else {
      p.y -= p.vy * dt * 0.06;
      p.x += p.vx * dt * 0.05 + Math.sin(p.a) * 0.2;
      ctx.fillStyle = p.c > 0.6 ? c1 : c2;
      ctx.globalAlpha =
        clamp(0.15 + Math.sin(p.a) * 0.25, 0, 0.6) *
        clamp(p.y / innerHeight + 0.3, 0, 1);
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, 7);
      ctx.fill();
      if (p.y < -12) Object.assign(p, spawnPart(false));
    }
  });
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
}
window.addEventListener("resize", () => {
  sizeCanvas();
  if (S) {
    rescueNodes();
    D.tabs = 1;
    renderTabs();
    renderPanel(true);
    drawMap();
  }
});
let last = performance.now(),
  acc = 0,
  mapAcc = 0,
  lastVisSpeed = -1;
function frame(now) {
  const dt = Math.min(250, now - last);
  last = now;
  try {
    if (S && !S.gameOver) {
      const blocked =
        S.pendingDecision ||
        (Array.isArray(S.decisionQueue) && S.decisionQueue.length > 0) ||
        S.succession ||
        S.pendingProclaim ||
        $("modalRoot").classList.contains("on") ||
        document.hidden;
      const visSpeed = blocked ? 0 : S.speed;
      if (visSpeed !== lastVisSpeed) {
        lastVisSpeed = visSpeed;
        document
          .querySelectorAll(".spd")
          .forEach((b) =>
            b.classList.toggle("sel", +b.dataset.id === visSpeed),
          );
        if (blocked) {
          const subMax =
            typeof SUB_TICKS === "number" && SUB_TICKS > 1 ? SUB_TICKS : 1;
          const bar = $("seasonBar").firstElementChild;
          if (bar)
            bar.style.width = clamp((S.sub || 0) / subMax, 0, 1) * 100 + "%";
        }
      }
      if (!blocked && S.speed > 0) {
        const subMax =
          typeof SUB_TICKS === "number" && SUB_TICKS > 1 ? SUB_TICKS : 1;
        const subMs = TICK_MS / subMax;
        acc += dt * S.speed;
        let guard = 0;
        while (acc >= subMs && guard++ < 16) {
          acc -= subMs;
          subTick();
          if (
            !S ||
            S.speed === 0 ||
            S.pendingDecision ||
            (Array.isArray(S.decisionQueue) && S.decisionQueue.length > 0) ||
            S.succession ||
            S.gameOver ||
            S.pendingProclaim
          ) {
            acc = 0;
            break;
          }
        }
        const bar = $("seasonBar").firstElementChild;
        if (bar) {
          const frac = ((S ? S.sub || 0 : 0) + acc / subMs) / subMax;
          bar.style.width = clamp(frac, 0, 1) * 100 + "%";
        }
        if (S && S.ui.tab === "map") {
          mapAcc += dt;
          if (mapAcc > 110) {
            mapAcc = 0;
            drawMap();
          }
        }
      }
    }
    drawEmbers(dt);
  } catch (err) {
    console.error("Ошибка в игровом цикле:", err);
    if (S && S.speed > 0) {
      S.speed = 0;
      document
        .querySelectorAll(".spd")
        .forEach((b) => b.classList.toggle("sel", +b.dataset.id === 0));
      toast("Сбой в ходе сезона — игра поставлена на паузу", "bad", "⚠️");
    }
  }
  requestAnimationFrame(frame);
}

window.matchMedia("(max-width:1280px)").addEventListener("change", () => {
  if (S) {
    rescueNodes();
    D.tabs = 1;
    renderTabs();
    renderPanel(true);
  }
});
window.matchMedia("(max-width:920px)").addEventListener("change", () => {
  if (S) {
    rescueNodes();
    D.tabs = 1;
    renderTabs();
    renderPanel(true);
  }
});
document.addEventListener("visibilitychange", () => {
  last = performance.now();
});
window.addEventListener("beforeunload", () => {
  if (S && !S.gameOver) save(true);
});

(function boot() {
  const gp = typeof loadGamePrefs === "function" ? loadGamePrefs() : {};
  if (gp.diff && DIFF[gp.diff]) {
    titleDiff = gp.diff;
    document
      .querySelectorAll(".diff")
      .forEach((d) => d.classList.toggle("sel", d.dataset.id === titleDiff));
  }
  if (gp.sex === "m" || gp.sex === "f") {
    titleSex = gp.sex;
    document
      .querySelectorAll("#sexSeg button")
      .forEach((b) => b.classList.toggle("sel", b.dataset.id === titleSex));
  }
  if (
    typeof window.showDirectoryPicker === "function" &&
    location.protocol !== "file:"
  ) {
    const pb = $("btnPickSavesDir");
    if (pb) pb.style.display = "";
  }
  const saveFileInput = $("inSaveFile");
  if (saveFileInput) {
    saveFileInput.addEventListener("change", () => {
      const f = saveFileInput.files && saveFileInput.files[0];
      if (!f) return;
      if (f.size <= 0 || f.size > 10 * 1024 * 1024) {
        toast("Недопустимый размер файла сохранения", "bad");
        return;
      }
      if (!/\.json$/i.test(f.name) && f.type && f.type !== "application/json") {
        toast("Выберите файл сохранения в формате .json", "warn");
        return;
      }
      const rd = new FileReader();
      rd.onload = () => loadSaveFromJsonText(rd.result);
      rd.readAsText(f);
    });
  }
  $("inName").value = pick(titleSex === "m" ? NAMES_M : NAMES_F);
  $("inSet").value = pick(SET_NAMES);
  try {
    const d = readStoredSave();
    if (d && d.map) {
      $("contWrap").style.display = "block";
      $("btnCont").innerHTML =
        `📜 Продолжить: год ${Math.floor(d.tick / 4) + 1} · ${ERAS[d.era || 0][0]} · ${esc(d.setName || "Народ")}`;
    }
  } catch (e) {}
  renderFilters();
  sizeCanvas();
  requestAnimationFrame(frame);
})();

export {
  buildSavePayload, gameOverFn, loadSaveFromJsonText, newGame, pauseGame, runQuickCraft,
  save, subTick, tick,
};
