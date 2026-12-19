"use strict";
/* js/app/boot.js — точка сборки приложения (план «Переезд на ES»,
 * 5.3, задача № 5 очереди): выделено из main.js. Новая игра и её
 * стартовый запрос (requestStartGame/newGame), выход на титульный экран
 * (goTitle), финиш партии (gameOverFn), пауза (pauseGame),
 * авторасстановка свободных жителей (assignIdle), быстрый крафт
 * (runQuickCraft), слушатели resize/matchMedia/beforeunload.
 * Стартовая последовательность boot() осталась в main.js: вызов из
 * тела модуля в середине цикла загрузки ловил TDZ (правило 11.2 плана),
 * из корня графа она выполняется после инициализации всех модулей. */
import {
  NAMES_F, NAMES_M, RES, SAVE_KEY, SET_NAMES,
} from "../data.js";
import {
  S, age, alive, foodUnits, setS,
} from "../state.js";
import {
  $,
} from "../core/dom.js";
import {
  esc, sanitizeName,
} from "../core/format.js";
import {
  getRng, mulberry32, pick, setRng,
} from "../core/rng.js";
import {
  assigned, floaty, invalidateDynIndex, isPlayerControlled, jobReady, log, popTotal, reconcileJobsBySource, setPausePrefs, toast, workersOf,
} from "../util.js";
import {
  loadGamePrefs, loadPrefs,
} from "../storage.js";
import {
  AU, SFX, audioInit, droneEra,
} from "../audio.js";
import {
  T, genMap, rebuildTerritory, setT,
} from "../map.js";
import {
  newPerson,
} from "../people.js";
import {
  autoJobFor, jobAssignable,
} from "../professions.js";
import {
  enforceJobLocks, execCraftPlan, planCraft,
} from "../economy/index.js";
import {
  genRegion,
} from "../world.js";
import {
  AUTO_DEFAULTS,
} from "../automation.js";
import {
  checkObjectives,
} from "../simulation.js";
import {
  drawMap,
} from "../mapView.js";
import {
  closeModal, openModal, showGameOver,
} from "../modals.js";
import {
  D, layout, markAll, renderAll, renderFilters, renderPanel, renderTabs, rescueNodes,
} from "../ui.js";
import {
  isFirstTimePlayer, openWelcome,
} from "../tutorial.js";

import {
  titleDiff, titleSex,
} from "./title.js";
import {
  resetLoopAcc, resetLoopTimers,
} from "./loop.js";
import {
  save,
} from "./saveflow.js";
import {
  sizeCanvas,
} from "./fx/embers.js";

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
  resetLoopTimers();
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

function goTitle() {
  setS(null);
  setT(null);
  resetLoopAcc();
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

window.addEventListener("beforeunload", () => {
  if (S && !S.gameOver) save(true);
});
export {
  assignIdle, gameOverFn, goTitle, newGame, pauseGame, requestStartGame, runQuickCraft,
};
