"use strict";
import {
  DIFF, ERAS, FOOD_JOBS, JOBS, SKILLS, STAGES,
  SUB_TICKS,
} from "./data.js";
import {
  S, addRes, age, alive, byId, foodUnits, lvl, ruler,
} from "./state.js";
import {
  clamp,
} from "./core/calc.js";
import {
  $,
} from "./core/dom.js";
import {
  esc, fmt,
} from "./core/format.js";
import {
  chance,
} from "./core/rng.js";
import {
  bcount, bldCond, effBcount, has, isPlayerControlled, jobReady, livingDynasties, log, maybeAutoPause, namedByDyn, overcrowdPenalty, playerDemoAdults, popTotal, prestige, realmPop, reconcileJobsBySource, rulingDyn, stabilityState, stageBasePop, submitted, toast, workersOf,
} from "./util.js";
import {
  SFX,
} from "./audio.js";
import {
  T, absorbMap, genMap, mapSeason, mapWarnings, rebuildTerritory,
} from "./map.js";
import {
  autoResolveSuccession, foundCadet, foundDynasty, heirCandidates, heirPresumptive, killPerson,
  yearlyPeople,
} from "./people.js";
import {
  autoJobFor, jobAssignable, jobForSkill, mentorPass,
} from "./professions.js";
import {
  planNeedJobs, runSeasonTicks, runSubTicks,
} from "./economy/index.js";
import {
  autoEvolveTick,
} from "./evolution.js";
import {
  researchSubTick, researchTick,
} from "./research.js";
import {
  autoWorldTick, genRegion, warsTick, worldTick,
} from "./world.js";
import {
  isAutoOn,
} from "./automation.js";
import {
  maybeEvent,
} from "./events.js";
import {
  closeModal, openProclaim, showVictory,
} from "./modals.js";
import {
  D, markAll, renderAll,
} from "./ui.js";
import {
  save,
} from "./app/saveflow.js";


/* ============================ СИМУЛЯЦИЯ: чистый игровой цикл (tick без рендера/аудио/сохранения), цели, провозглашение, распределение рабочих (перенесено из main.js) ============================ */

/* === БАЗА ПОД-ТИКОВ (S.sub = 0..SUB_TICKS-1 внутри одного сезона) ===
 * Сейчас старые системы (produce, consume, buildTick, researchTick, warsTick,
 * worldTick, maybeEvent) оставлены на границе сезона ради 100% совместимости.
 * Когда решим дробить конкретную систему:
 *   1. Переносим её шаг в subTickStep(dt) с множителем dt = 1 / SUB_TICKS.
 *   2. Убираем дубль из tickSimulation() — при прямом вызове tickSimulation()
 *      (например, из тестов) он сам докрутит оставшиеся subTickStep(dt) за сезон.
 */
function subTickStep(dt) {
  if (!S || S.gameOver) return false;
  /* Дробные механики (первая партия): стройка и исследование текут
   * под-тиками (buildSubTick / researchSubTick), а buildTick и
   * researchTick на границе сезона довносят остаток — итоги сезона
   * не меняются, меняется только плавность накопления. */
  if (dt > 0) {
    /* Тики экономики (сейчас только buildSubTick) идут через реестр
     * (раздел 4.2 плана); исследование пока прямым импортом. */
    runSubTicks(dt);
    if (typeof researchSubTick === "function") researchSubTick(dt);
  }
  return true;
}

function subTickSimulation() {
  if (!S || S.gameOver) return { seasonDone: false, ran: false };
  const subMax = typeof SUB_TICKS === "number" && SUB_TICKS > 1 ? SUB_TICKS : 1;
  if (!subTickStep(1 / subMax)) return { seasonDone: false, ran: false };
  S.sub = (S.sub || 0) + 1;
  if (S.sub < subMax) return { seasonDone: false, ran: true };
  S.sub = 0;
  const ran = tickSimulation(true);
  return { seasonDone: true, ran };
}

function calcStabilityTarget() {
  const rNow = ruler();
  const regent =
    S.flags && S.flags.regent && S.regentId != null ? byId(S.regentId) : null;
  const effectiveLeader = regent && regent.alive ? regent : rNow;
  const effectiveRuleLvl =
    effectiveLeader && effectiveLeader.alive
      ? lvl(effectiveLeader, "rule") + lvl(effectiveLeader, "dip")
      : 0;
  const regentPenalty =
    S.flags && S.flags.regent
      ? regent && regent.alive
        ? Math.max(2, 6 - effectiveRuleLvl)
        : 8
      : 0;
  const housePenalty = overcrowdPenalty();
  const activeWars =
    S.world && Array.isArray(S.world.ents)
      ? S.world.ents.filter((e) => e.status === "war").length
      : 0;
  const templeB =
    typeof effBcount === "function" ? effBcount("temple") : bcount("temple");
  const palaceB =
    typeof effBcount === "function" ? effBcount("palace") : bcount("palace");
  const hutWorn =
    bcount("hut") > 0 && typeof bldCond === "function" && bldCond("hut") < 60
      ? Math.min(8, Math.ceil((bcount("hut") * (60 - bldCond("hut"))) / 40))
      : 0;

  const factors = [];
  let target = 54;
  if (S.hunger === 0 && foodUnits() > popTotal() * 3) {
    target += 8;
    factors.push("+8 сытость");
  }
  if (S.hunger > 0) {
    target -= 18;
    factors.push("−18 голод");
  }
  if (housePenalty > 0) {
    target -= housePenalty;
    factors.push(`−${housePenalty} теснота`);
  }
  if (hutWorn > 0) {
    target -= hutWorn;
    factors.push(`−${hutWorn} ветхие хижины`);
  }
  if (templeB > 0) {
    const v = templeB * 5;
    target += v;
    factors.push(`+${v.toFixed(0)} храмы`);
  }
  if (palaceB > 0) {
    const v = palaceB * 3;
    target += v;
    factors.push(`+${v.toFixed(0)} дворец`);
  }
  if (effectiveRuleLvl > 0) {
    const v = effectiveRuleLvl * 0.4;
    target += v;
    factors.push(`+${v.toFixed(1)} правление`);
  }
  if (effectiveLeader && effectiveLeader.traits.includes("kind")) {
    target += 3;
    factors.push("+3 добрый");
  }
  if (effectiveLeader && effectiveLeader.traits.includes("wrath")) {
    target -= 4;
    factors.push("−4 гневливый");
  }
  if (regentPenalty > 0) {
    target -= regentPenalty;
    factors.push(`−${regentPenalty} регентство`);
  }
  if (S.flags && S.flags.usurpUntil && S.tick < S.flags.usurpUntil) {
    target -= 6;
    factors.push("−6 смута престола");
  }
  if (activeWars > 0) {
    const v = Math.min(12, activeWars * 3);
    target -= v;
    factors.push(`−${v} война`);
  }
  if (S.flags && S.flags.armyUnpaid) {
    target -= 3;
    factors.push("−3 долг войску");
  }
  return { target: clamp(target, 0, 100), factors };
}
function tickSimulation(fromSubTick) {
  if (!S || S.gameOver) return false;
  const subMax = typeof SUB_TICKS === "number" && SUB_TICKS > 1 ? SUB_TICKS : 1;
  if (!fromSubTick) {
    const rem = Math.max(0, subMax - (S.sub || 0));
    for (let i = 0; i < rem; i++) {
      if (!subTickStep(1 / subMax)) return false;
    }
    S.sub = 0;
  }
  S.tick++;
  const s = S.tick % 4,
    newYear = s === 0;
  rebuildTerritory();
  const prevPrestige = prestige();

  if (newYear) {
    S.marketUsed = 0;
    const r = ruler();
    if (r && r.alive) {
      if (S.flags.regent && age(r) >= 16) {
        S.flags.regent = false;
        const oldRegent = S.regentId != null ? byId(S.regentId) : null;
        S.regentId = null;
        log(
          "rod",
          "👑",
          `${esc(r.name)} ${r.sex === "f" ? "достигла" : "достиг"} совершеннолетия — регентство ${oldRegent ? `(<b>${esc(oldRegent.name)}</b>)` : "совета"} окончено.`,
        );
      }
      const a = age(r);
      let m = 0.0012 * DIFF[S.diff].mort;
      if (a > 48)
        m +=
          (a - 48) *
          0.0042 *
          DIFF[S.diff].mort *
          Math.max(0.3, 1 - S.era * 0.06);
      if (r.traits.includes("tough")) m *= 0.7;
      if (r.traits.includes("frail")) m *= 1.4;
      if (has("medicine")) m *= 0.85;
      if (has("genetics")) m *= 0.8;
      if (chance(m))
        killPerson(
          r,
          r.sex === "f"
            ? a > 58
              ? "ушла к предкам от старости"
              : "скончалась от болезни"
            : a > 58
              ? "ушёл к предкам от старости"
              : "скончался от болезни",
        );
    }
    /* Престолонаследие без кровных наследников не может висеть вечно:
     * в браузере время стоит, пока открыто окно (main.js блокирует цикл),
     * но в headless-прогонах некому выбрать род. Если наследников крови
     * нет, а живые роды есть — спустя ~4 года совет старейшин сам передаёт
     * трон достойнейшему (autoResolveSuccession). Если кровный наследник
     * есть — мир терпеливо ждёт игрока (смок-тесты полагаются на это). */
    if (S.succession && !S.gameOver) {
      const heirs =
        typeof heirCandidates === "function" ? heirCandidates() : [];
      if (!heirs.length) {
        if (!S.flags) S.flags = {};
        S.flags.succPending = (S.flags.succPending || 0) + 1;
        if (S.flags.succPending >= 4) {
          S.flags.succPending = 0;
          autoResolveSuccession();
        }
      }
    }
    if (S.succession || S.gameOver) return false;
    yearlyPeople();
    if (typeof mapWarnings === "function") mapWarnings();
    mentorPass();
    if (S.prestigeSpent > 0) {
      const rPre = ruler();
      const dipL = rPre && rPre.alive ? lvl(rPre, "dip") : 0;
      const recov = 2 + S.stage + Math.floor(dipL * 0.5);
      S.prestigeSpent = Math.max(0, S.prestigeSpent - recov);
    }
  }

  /* Сезонные тики экономики — через реестр (план 4.2): фаза "production"
   * (авторасстановка, содержание, производство, потребление), затем
   * ДОСРОЧНЫЙ ВЫХОД при game over, «mapSeason», фаза "build" (автокрафт,
   * стройка, автострой хижин). Порядок фиксирует тест порядка
   * test/economy_tick_order.test.mjs. */
  runSeasonTicks("production", s, newYear);
  if (S.gameOver) return false;
  if (typeof mapSeason === "function") mapSeason(s);
  runSeasonTicks("build", s, newYear);
  researchTick();
  if (typeof autoEvolveTick === "function") autoEvolveTick();
  const curHeirId =
    typeof heirPresumptive === "function" ? heirPresumptive() : null;
  alive().forEach((p) => {
    if (age(p) < 12) return;
    for (const sk in p.sk) {
      if (lvl(p, sk) >= 10 && !p.mastered[sk]) {
        p.mastered[sk] = 1;
        if (p.dyn == null) foundDynasty(p, sk);
        else {
          const d = S.dyn.find((x) => x.id === p.dyn);
          if (d) {
            const newSpec = p.job && JOBS[p.job] ? p.job : jobForSkill(sk);
            const livingCnt =
              typeof livingDynasties === "function"
                ? livingDynasties().length
                : S.dyn.length;
            const dCnt =
              typeof namedByDyn === "function" ? namedByDyn(d.id).length : 0;
            const minSize = livingCnt < 4 ? 4 : 6;
            const canBranch =
              p.id !== S.rulerId &&
              p.id !== curHeirId &&
              age(p) >= 20 &&
              newSpec !== d.spec &&
              dCnt >= minSize &&
              livingCnt < 40 &&
              chance(p.traits && p.traits.includes("ambitious") ? 0.75 : 0.5);
            if (canBranch) {
              foundCadet(p, sk);
            } else {
              d.rep = clamp(d.rep + 5, 0, 200);
              log(
                "rod",
                "🏛️",
                `${esc(p.name)} прославляет ${esc(d.name)} мастерством «${SKILLS[sk][0]}».`,
              );
            }
          }
        }
      }
    }
  });
  const stCalc = calcStabilityTarget();
  S.trend.stabTarget = stCalc.target;
  S.trend.stabFactors = stCalc.factors;
  S.stability = clamp(
    S.stability + (stCalc.target - S.stability) * 0.08,
    0,
    100,
  );
  if (
    newYear &&
    typeof stabilityState === "function" &&
    stabilityState().tier === 4
  ) {
    const rd = rulingDyn();
    if (rd) rd.rep = clamp(rd.rep + 1, 0, 200);
  }
  if (S.stability < 30) {
    if (!S.flags.lowStabWarned) {
      S.flags.lowStabWarned = true;
      if (typeof maybeAutoPause === "function")
        maybeAutoPause("crisis", "Автопауза: согласие ниже 30 — риск бунта!");
    }
  } else if (S.stability >= 35) S.flags.lowStabWarned = false;
  if (S.stability >= 55) {
    S.unrest = 0;
  } else if (newYear && S.stability > 40) {
    S.unrest = Math.max(0, (S.unrest || 0) - 1);
  }
  if (S.succession || S.gameOver) return false;
  worldTick(newYear);
  if (typeof autoWorldTick === "function") autoWorldTick(newYear);
  warsTick();
  if (S.voyage > 0) {
    S.voyage--;
    const msgs = [
      "Ковчег набирает скорость.",
      "Поколение родилось на борту.",
      "Торможение у Проксимы.",
      "Ковчег вышел на орбиту чужой звезды.",
    ];
    log("sys", "🛸", msgs[3 - S.voyage] || "Ковчег летит.");
    if (S.voyage === 0) {
      S.launched = true;
      if (!S.victoryShown) {
        S.victoryShown = true;
        showVictory();
      }
    }
  }
  checkObjectives();
  maybeEvent();
  rebuildTerritory();
  S.trend.prestige = prestige() - prevPrestige;
  return true;
}

function objDesc(i) {
  if (S && S.launched && S.stage >= STAGES.length - 1) {
    return {
      t: "Звёздная вечность",
      d: "Ковчег достиг чужих звёзд — победа достигнута! Держава перешла в режим свободной песочницы.",
      p: () => [1, 1],
      rw: {},
      icon: "🛸",
      tip: "Основная цель летописи выполнена. Вы можете открывать варп-технологии и развивать миры дальше.",
      wiki: "world:victory",
    };
  }
  const base = [
    {
      t: "Костёр должен гореть",
      d: "Запасите 15 единиц пищи",
      p: () => [Math.min(15, foodUnits()), 15],
      rw: { kn: 5 },
      icon: "🍖",
      tip: "Ягоды во вкладке «Народ» собираются круглый год. Если во владениях есть водоём — поставьте рыбаков.",
      tab: "people",
      tabLabel: "👥 В «Народ»",
      wiki: "mechanics:food",
    },
    {
      t: "Первый инструмент",
      d: "Создайте каменный топор: остриё + палка + верёвка",
      p: () => [Math.min(1, S.stats.crafts.axe || 0), 1],
      rw: { kn: 5, res: { flint: 3 } },
      icon: "🔨",
      tip: "Цепочка: Кремень → Остриё, Волокно → Верёвка, затем Палки + Остриё + Верёвка → Топор.",
      tab: "craft",
      tabLabel: "⚒️ В «Мастерскую»",
      wiki: "resources:axe",
    },
    {
      t: "Шесть душ",
      d: "Народ должен вырасти до 6 человек",
      p: () => [Math.min(6, popTotal()), 6],
      rw: { res: { meat: 15 } },
      icon: "👥",
      tip: "Для роста населения нужен стабильный запас еды и свободные места — постройте новую хижину.",
      tab: "build",
      tabLabel: "🏗️ В «Стройку»",
      wiki: "buildings:hut",
    },
    {
      t: "Имя в веках",
      d: "Пусть кто-то достигнет мастерства (ур. 10) и оснуёт род",
      p: () => [Math.min(1, S.dyn.length), 1],
      rw: { kn: 10 },
      icon: "🏛️",
      tip: "Не меняйте жителям работу без нужды: пусть развивают один навык до 10-го уровня.",
      tab: "people",
      tabLabel: "👥 В «Народ»",
      wiki: "mechanics:dynasty",
    },
    {
      t: "Соседи и вода",
      d: "Разведайте все племена Колыбели",
      p: () => [
        S.world.ents.filter((e) => e.status !== "wild").length,
        S.world.ents.length,
      ],
      rw: { kn: 10 },
      icon: "🧭",
      tip: "Откройте «Карту мира» → «Дипломатия», выбирайте неизвестные участки (❔) и отправляйте разведку.",
      tab: "map",
      tabOverlay: "diplomacy",
      tabLabel: "🕊️ В «Дипломатию»",
      wiki: "mechanics:exploration",
    },
    {
      t: "Колыбель объединена",
      d: "Покорите, ассимилируйте или подчините все племена региона",
      p: () => [submitted().length, S.world.ents.length],
      rw: {},
      icon: "⛺",
      proclaim: true,
      tip: "Соседей можно покорить войной, сделать вассалами или мирно ассимилировать при хороших отношениях.",
      tab: "map",
      tabOverlay: "diplomacy",
      tabLabel: "🕊️ В «Дипломатию»",
      wiki: "world:proclaim",
    },
  ];
  if (i < 6) return base[i];
  const s = 1 + Math.floor((i - 6) / 3),
    j = (i - 6) % 3;
  const stName =
    STAGES[Math.min(s + 1, 10)][0] || "Держава Предела-" + (s + 1 - 10);
  if (j === 0) {
    const target = Math.round(25 * Math.pow(3.1, s - 1));
    return {
      t: "Народ державы",
      d: `Под вашей властью — не менее ${fmt(target)} душ`,
      p: () => [Math.min(target, realmPop()), target],
      rw: { kn: 15 * s },
      icon: "👥",
      tip: "Стройте жильё и присоединяйте соседние земли через войну, вассалитет или ассимиляцию.",
      wiki: "world:proclaim",
    };
  }
  if (j === 1) {
    const e = Math.min(s + 1, 11);
    return {
      t: "Век не ждёт",
      d: `Достигните эпохи: ${ERAS[e][0]}`,
      p: () => [Math.min(e, S.era), e],
      rw: { kn: 10 * s },
      icon: ERAS[e][1],
      tip: "Откройте ключевую технологию этой эпохи во вкладке «Знания».",
      tab: "tech",
      tabLabel: "📚 В «Знания»",
      wiki: "eras:" + e,
    };
  }
  const extra = s + 1 === 8;
  const reqEra = Math.min(s + 1, 11);
  return {
    t: "Провозгласить: " + stName,
    d: `Объедините регион, достигните эпохи «${ERAS[reqEra][0]}»${extra ? " и запустите Ковчег" : ""}`,
    p: () => {
      const sub = submitted().length,
        tot = S.world.ents.length,
        eraOk = S.era >= reqEra ? 1 : 0,
        ok = extra ? (S.launched ? 1 : 0) : 1;
      return [sub + eraOk + (extra ? ok : 0), tot + 1 + (extra ? 1 : 0)];
    },
    rw: {},
    icon: STAGES[Math.min(s + 1, 10)][2],
    proclaim: true,
    tip: extra
      ? "Объедините всех соседей, постройте Космодром и запустите Ковчег."
      : "Объедините все земли региона (покорение, вассалитет или ассимиляция).",
    tab: "map",
    tabOverlay: "diplomacy",
    tabLabel: "🕊️ В «Дипломатию»",
    wiki: extra ? "world:victory" : "world:proclaim",
  };
}

const reqEraForStage = (s) => (s <= 0 ? 0 : Math.min(s + 1, 11));

function checkObjectives() {
  if (!S) return;
  const atFinalStage = S.stage >= STAGES.length - 1 && S.launched;
  let guard = 0;
  while (!atFinalStage && !S.gameOver && !S.pendingProclaim && guard++ < 3) {
    const o = objDesc(S.objIndex);
    const [cur, max] = o.p();
    if (cur >= max && max > 0) {
      if (o.rw.kn) S.knowledge += o.rw.kn;
      if (o.rw.res) for (const k in o.rw.res) addRes(k, o.rw.res[k]);
      log("sys", "🎯", `<b class="ok">Путь пройден: ${o.t}.</b>`);
      toast(`Цель выполнена: ${o.t}`, "ok", "🎯");
      SFX.win();
      S.objIndex++;
      D.obj = 1;
      if (o.proclaim) {
        if (S.stage < STAGES.length - 1) {
          S.pendingProclaim = true;
          S.proclaimReady = true;
          if (!$("modalRoot").classList.contains("on")) openProclaim();
        }
        break;
      }
    } else break;
  }
  const canProclaim =
    S.stage < STAGES.length - 1 &&
    S.world &&
    Array.isArray(S.world.ents) &&
    S.world.ents.length > 0 &&
    submitted().length === S.world.ents.length &&
    S.era >= reqEraForStage(S.stage) &&
    (S.stage !== 7 || S.launched);
  if (canProclaim && !S.proclaimReady) {
    S.proclaimReady = true;
    S.pendingProclaim = true;
    D.settle = 1;
    D.map = 1;
    D.tabs = 1;
    if (!$("modalRoot").classList.contains("on")) openProclaim();
  }
}

const nextStageName = () =>
  S.stage + 1 < STAGES.length
    ? STAGES[S.stage + 1][0]
    : "Держава Предела-" + (S.stage + 1 - 10);

function proclaim() {
  if (!S || S.stage >= STAGES.length - 1) {
    if (S) {
      S.pendingProclaim = false;
      S.proclaimReady = false;
    }
    return;
  }
  S.stage++;
  S.objIndex = Math.max(S.objIndex, 6 + (S.stage - 1) * 3);
  S.pendingProclaim = false;
  S.proclaimReady = false;
  S.prestigeSpent = 0;
  if (S.flags) S.flags.infamy = 0;
  submitted().forEach((e) =>
    S.holdings.push({ name: e.name, pop: e.pop, stage: e.stage, spec: e.spec }),
  );
  S.holdings = S.holdings.slice(-40);
  absorbMap();
  genMap(S.stage);
  genRegion(S.stage);
  rebuildTerritory();
  const stageAdd = 15 * S.stage;
  const stageKids = Math.floor(stageAdd * 0.25);
  S.demo.a += stageAdd - stageKids;
  S.demo.c += stageKids;
  const minCore = Math.round(stageBasePop(S.stage) * 0.25);
  if (popTotal() < minCore) {
    const extra = minCore - popTotal();
    const extraKids = Math.floor(extra * 0.25);
    S.demo.a += extra - extraKids;
    S.demo.c += extraKids;
  }
  const minRealm = stageBasePop(S.stage);
  if (realmPop() < minRealm) {
    if (S.holdings.length)
      S.holdings[S.holdings.length - 1].pop += minRealm - realmPop();
    else S.demo.a += minRealm - realmPop();
  }
  S.stability = clamp(S.stability + 15, 0, 100);
  S.knowledge += 20 * S.stage;
  const rd = rulingDyn();
  if (rd) rd.rep = clamp(rd.rep + 20, 0, 200);
  S.ui.selTile = null;
  S.ui.mv = { z: 1, ox: 0, oy: 0 };
  const nm =
    S.stage < STAGES.length
      ? STAGES[S.stage][0]
      : "Держава Предела-" + (S.stage - 10);
  log(
    "sys",
    "👑",
    `<b class="gold">${esc(S.setName)} отныне — ${nm}.</b> Карта отдалилась до ${S.map.size}×${S.map.size}. Под вашей властью — ${fmt(realmPop())} душ.`,
  );
  toast(`${S.setName} — ${nm}!`, "ok", "👑");
  SFX.stage();
  closeModal();
  markAll();
  renderAll();
  save(true);
}

function distribute() {
  S.jobs = {};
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
  if (typeof planNeedJobs === "function") {
    const eco = typeof isAutoOn === "function" && isAutoOn("ecoGuard");
    S.jobs = planNeedJobs(
      typeof playerDemoAdults === "function" ? playerDemoAdults() : S.demo.a,
      { season: S.tick % 4, eco },
    );
    if (typeof reconcileJobsBySource === "function") reconcileJobsBySource();
    return;
  }

  const seasonalNeed = Math.max(
    1,
    S.trend && S.trend.need ? S.trend.need : popTotal(),
  );
  const yearlyNeed = seasonalNeed * 4;
  const foodYears = foodUnits() / yearlyNeed;
  const foodSurplus = foodYears >= 2.0; // Хватает на 2+ года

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

  let ab =
    typeof playerDemoAdults === "function" ? playerDemoAdults() : S.demo.a;

  const canDo = (j) =>
    typeof jobAssignable === "function" ? jobAssignable(j) : jobReady(j).ok;

  // 1. Если запасов меньше 2 лет, первоочерёдно закрываем потребность в пище
  if (!foodSurplus) {
    const targetFood = seasonalNeed * 1.35;
    let foodEst = 0;
    FOOD_JOBS.forEach((j) => {
      if (canDo(j)) foodEst += workersOf(j).count * 3.5;
    });
    for (const j of ["fish", "herder", "farmer", "gather", "hunt"].filter((x) =>
      canDo(x),
    )) {
      while (foodEst < targetFood && ab > 0 && !jobAtCap(j)) {
        S.jobs[j] = (S.jobs[j] || 0) + 1;
        ab--;
        foodEst += 3.5;
      }
    }
  }

  // 2. Обязательные базовые службы
  const prio = [
    ["keeper", 1],
    ["healer", 1],
    // Если есть запас еды >= 2 лет и есть стройка — даём до 4 строителей
    ["builder", S.queue.length ? (foodSurplus ? Math.min(ab, 4) : 2) : 0],
    ["warrior", Math.ceil(popTotal() * 0.12)],
    ["wood", foodSurplus ? Math.min(ab, 3) : 1],
    ["knap", foodSurplus ? Math.min(ab, 3) : 1],
    ["miner", has("mining") ? (foodSurplus ? Math.min(ab, 3) : 1) : 0],
    ["smelter", has("copper_t") ? 1 : 0],
    ["craft", 1],
    ["forester", has("forestry_t") ? 1 : 0],
    ["fishfarmer", has("fishfarm_t") && T && T.water ? 1 : 0],
    ["scientist", has("writing") ? 2 : 0],
    ["engineer", has("steam_t") ? 1 : 0],
  ];

  prio.forEach(([j, n]) => {
    if (!canDo(j)) return;
    while (n-- > 0 && ab > 0 && !jobAtCap(j)) {
      S.jobs[j] = (S.jobs[j] || 0) + 1;
      ab--;
    }
  });

  // 3. Распределение оставшихся свободных рук
  if (foodSurplus) {
    // При сытости избыточные руки идут в стройку, добычу, ремесло и науку
    const surplusRot = [
      "builder",
      "wood",
      "knap",
      "miner",
      "craft",
      "smelter",
      "scientist",
      "engineer",
      "keeper",
    ].filter((j) => canDo(j) && (j !== "builder" || S.queue.length > 0));

    let idx = 0;
    while (ab > 0 && surplusRot.length) {
      const avail = surplusRot.filter((x) => !jobAtCap(x));
      if (!avail.length) break;
      const j = avail[idx % avail.length];
      S.jobs[j] = (S.jobs[j] || 0) + 1;
      ab--;
      idx++;
    }
  }

  // Если руки ещё остались (или еды < 2 лет) — распределяем в балансный пул
  const spread = (
    foodSurplus
      ? ["wood", "knap", "miner", "craft", "scientist"]
      : ["gather", "farmer", "wood", "knap", "craft", "keeper"]
  ).filter((j) => canDo(j));

  let i = 0;
  while (ab > 0 && spread.length) {
    const availSpread = spread.filter((x) => !jobAtCap(x));
    const j = availSpread.length
      ? availSpread[i % availSpread.length]
      : canDo("gather")
        ? "gather"
        : spread[0];
    S.jobs[j] = (S.jobs[j] || 0) + 1;
    ab--;
    i++;
  }
  if (typeof reconcileJobsBySource === "function") reconcileJobsBySource();
}

export {
  calcStabilityTarget, checkObjectives, distribute, nextStageName, objDesc, proclaim,
  reqEraForStage, subTickSimulation, subTickStep, tickSimulation,
};
