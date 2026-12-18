"use strict";
/* economy/workers.js — автоматические назначения (план «Переезд на ES»,
 * 5.1, задача № 4): выделено из economy.js. Авторасстановка рабочих
 * (autoWorkersTick), блокировки профессий (enforceJobLocks), синхронизация
 * рабочих чужих родов (syncForeignDynJobs). */
import {
  S, age, alive, foodUnits,
} from "../state.js";
import {
  assigned, ensureDynFields, isPlayerControlled, jobLock, jobReady, log, playerDemoAdults, popTotal, reconcileJobsBySource, rulingDyn, workersOf,
} from "../util.js";
import {
  JOBS,
} from "../data.js";
import {
  autoJobFor, jobAssignable,
} from "../professions.js";
import {
  T,
} from "../map.js";
import {
  awaitsChildWindow,
} from "../people.js";
import {
  esc,
} from "../core/format.js";
import {
  D,
} from "../ui.js";
import {
  isAutoOn,
} from "../automation.js";

import {
  pickBestFoodJob, planNeedJobs,
} from "./food.js";

function syncForeignDynJobs(s) {
  if (!S || !Array.isArray(S.dyn)) return;
  const rd = rulingDyn();
  const rdId = rd ? rd.id : null;
  const canDo = (j) =>
    JOBS[j] &&
    (typeof jobAssignable === "function" ? jobAssignable(j) : jobReady(j).ok);
  const needFood =
    S.hunger > 0 ||
    (S.trend && (S.trend.food || 0) < 0) ||
    foodUnits() < ((S.trend && S.trend.need) || popTotal()) * 3;
  const atWar =
    S.world &&
    Array.isArray(S.world.ents) &&
    S.world.ents.some((e) => e.status === "war");
  const foodPick = pickBestFoodJob(true, s);
  const trees = T ? T.trees : 0;
  const anim = T ? T.animalTotal : 0;
  const fish = T && T.water ? T.fishTotal : 0;

  const jobCapForDyn = (j, dynAvail) => {
    if (!canDo(j)) return 0;
    if (j === "hunt")
      return anim <= 10 ? 0 : Math.max(1, Math.floor(anim / 20));
    if (j === "fish")
      return fish <= 20 ? 0 : Math.max(1, Math.floor(fish / 35));
    if (j === "wood")
      return trees <= 20 ? 0 : Math.max(1, Math.floor(trees / 30));
    if (j === "builder") return S.queue.length > 0 ? Math.min(3, dynAvail) : 0;
    if (j === "forester")
      return trees < 120 ? Math.max(1, Math.ceil(dynAvail * 0.25)) : 0;
    if (j === "fishfarmer")
      return T && T.water && fish < 180
        ? Math.max(1, Math.ceil(dynAvail * 0.2))
        : 0;
    return dynAvail;
  };

  const suppPool = [
    "forester",
    "fishfarmer",
    "builder",
    "wood",
    "knap",
    "craft",
    "miner",
    "scientist",
    "keeper",
    "healer",
  ];

  for (let i = 0; i < S.dyn.length; i++) {
    const d = S.dyn[i];
    if (!d || d.alive === false || d.id === rdId) continue;
    if (typeof ensureDynFields === "function") ensureDynFields(d);
    const lentOut = (d.lent && d.lent.ruler) || 0;
    const avail = Math.max(0, (d.demo.a || 0) - lentOut);
    let rem = avail;
    d.jobs = {};
    if (rem <= 0) {
      d.strategy = "balanced";
      continue;
    }

    if (needFood) d.strategy = "food";
    else if (atWar && canDo("warrior")) d.strategy = "war";
    else if (["keeper", "scientist", "engineer"].includes(d.spec))
      d.strategy = "learn";
    else d.strategy = "spec";

    const addJ = (j, n) => {
      if (!j || !canDo(j) || rem <= 0) return 0;
      const cap = Math.max(0, jobCapForDyn(j, avail) - (d.jobs[j] || 0));
      const take = Math.min(rem, cap, Math.max(0, Math.floor(n)));
      if (take > 0) {
        d.jobs[j] = (d.jobs[j] || 0) + take;
        rem -= take;
      }
      return take;
    };

    if (d.strategy === "food" && foodPick) {
      addJ(foodPick, Math.max(1, Math.round(avail * 0.55)));
    }
    if (atWar && canDo("warrior")) {
      const wShare = d.spec === "warrior" ? d.specWeight || 0.5 : 0.15;
      addJ("warrior", Math.max(1, Math.round(avail * wShare)));
    }
    const specTarget = canDo(d.spec) ? d.spec : foodPick || "gather";
    addJ(specTarget, Math.max(1, Math.round(avail * (d.specWeight || 0.5))));
    if (d.strategy !== "food" && foodPick && rem > 0) {
      addJ(foodPick, Math.max(1, Math.round(avail * 0.2)));
    }
    let idx = 0,
      guard = 0;
    while (rem > 0 && guard++ < avail * 2) {
      const j = suppPool[idx % suppPool.length];
      addJ(j, 1);
      idx++;
    }
    if (rem > 0) {
      const fb = canDo("farmer")
        ? "farmer"
        : canDo("gather")
          ? "gather"
          : canDo("craft")
            ? "craft"
            : foodPick;
      if (fb && canDo(fb)) d.jobs[fb] = (d.jobs[fb] || 0) + rem;
    }
  }
}

function enforceJobLocks(allowReassign = false) {
  if (!S || !S.jobLocks || typeof S.jobLocks !== "object") return false;
  if (!S.jobs) S.jobs = {};
  const canDo = (j) =>
    typeof jobAssignable === "function" ? jobAssignable(j) : jobReady(j).ok;
  let changed = false;

  for (const j in S.jobLocks) {
    const lk = Math.floor(Number(S.jobLocks[j]) || 0);
    if (lk <= 0 || !JOBS[j] || !canDo(j)) continue;
    const cur = S.jobs[j] || 0;
    if (cur >= lk) continue;
    let need = lk - cur;

    const free = assigned().abstractFree;
    if (free > 0) {
      const take = Math.min(need, free);
      S.jobs[j] = (S.jobs[j] || 0) + take;
      need -= take;
      changed = true;
    }

    if (need > 0 && allowReassign) {
      while (need > 0) {
        let bestDonor = null;
        let bestSurplus = 0;
        for (const other in S.jobs) {
          if (other === j) continue;
          const otherLk = typeof jobLock === "function" ? jobLock(other) : 0;
          const surplus = (S.jobs[other] || 0) - otherLk;
          if (surplus > bestSurplus) {
            bestSurplus = surplus;
            bestDonor = other;
          }
        }
        if (!bestDonor || bestSurplus <= 0) break;
        const take = Math.min(need, bestSurplus);
        S.jobs[bestDonor] -= take;
        S.jobs[j] = (S.jobs[j] || 0) + take;
        need -= take;
        changed = true;
      }
    }
  }
  return changed;
}

function autoWorkersTick(s) {
  if (!S) return;
  alive().forEach((p) => {
    if (
      p.id === S.rulerId ||
      age(p) < 12 ||
      age(p) >= 70 ||
      p.job ||
      (typeof isPlayerControlled === "function" && isPlayerControlled(p)) ||
      /* Дети семьи игрока 12-15 (в т.ч. из смешанных браков) ждут
       * окна выбора дела. */
      (typeof awaitsChildWindow === "function" && awaitsChildWindow(p))
    )
      return;
    p.pendingJobPick = false;
    p.job =
      typeof autoJobFor === "function"
        ? autoJobFor(p)
        : pickBestFoodJob(false, s);
    const d = p.dyn != null ? S.dyn.find((x) => x.id === p.dyn) : null;
    if (JOBS[p.job] && typeof log === "function")
      log(
        "people",
        JOBS[p.job].i,
        `<b>${esc(p.name)}</b>${d ? ` (${esc(d.name)})` : ""} — род направляет на дело: <b>${JOBS[p.job].n}</b>.`,
      );
  });
  /* --- Рефлекс выживания: голод поднимает свободные руки на добычу пищи ---
   * Если поселение ГОЛОДАЕТ, безымянные взрослые без работы не ждут
   * распоряжений игрока: голодные люди сами идут за едой.
   * Ставим их на «всегда productive» пищевые профессии (собирательство,
   * при его устаревании — земледелие/скотоводство). Охоту и рыбалку
   * рефлекторно НЕ назначаем: попытки ограничены конечной природой,
   * а «бережный промысел» — осознанная политика игрока.
   * jobLock здесь не мешает: замок защищает работника от снятия,
   * а не запрет на назначение.
   * Это НЕ автоматизация: рефлекс работает при любом autoCfg.master/
   * idleAssign и трогает только СВОБОДНЫЕ руки. После голода назначение
   * не откатывается — перекроить руки обратно игрок может сам. */
  if (S.hunger > 0 && S.jobs && typeof assigned === "function") {
    const idle = assigned().abstractFree;
    const can = (j) =>
      typeof jobAssignable === "function"
        ? jobAssignable(j)
        : typeof jobReady === "function"
          ? jobReady(j).ok
          : true;
    const famineJobs = ["gather", "farmer", "herder", "rancher"].filter(can);
    if (idle > 0 && famineJobs.length) {
      const j = famineJobs[0];
      S.jobs[j] = (S.jobs[j] || 0) + idle;
      if (typeof reconcileJobsBySource === "function") reconcileJobsBySource();
      if (S.flags && !S.flags.famineReliefLogged) {
        S.flags.famineReliefLogged = true;
        log(
          "people",
          "🍽️",
          `Голод поднимает народ: <b>${idle}</b> свободных рук сами встали на «${JOBS[j].n}».`,
        );
      }
      if (typeof D !== "undefined") {
        D.people = 1;
        D.status = 1;
      }
    }
  } else if (S.hunger <= 0 && S.flags && S.flags.famineReliefLogged) {
    S.flags.famineReliefLogged = false;
  }
  if (!S.autoCfg || !S.autoCfg.master) return;
  if (!S.autoMem) S.autoMem = {};
  const eco = isAutoOn("ecoGuard");

  // Режим «Умное автораспределение»: ИИ сам адаптивно управляет безымянным штатом
  if (isAutoOn("idleAssign") && S.autoCfg.idleAssign === "balanced") {
    const prevJobs = JSON.stringify(S.jobs || {});
    S.autoMem.borrowedBuildersList = [];
    S.autoMem.winterShifts = [];
    S.autoMem.warRecruited = 0;
    S.jobs = planNeedJobs(
      typeof playerDemoAdults === "function" ? playerDemoAdults() : S.demo.a,
      { season: s, eco },
    );
    if (typeof reconcileJobsBySource === "function") reconcileJobsBySource();
    alive().forEach((p) => {
      if (
        p.id === S.rulerId ||
        age(p) < 12 ||
        age(p) >= 70 ||
        p.job ||
        p.pendingJobPick ||
        (typeof isPlayerControlled === "function" && !isPlayerControlled(p))
      )
        return;
      p.job =
        typeof autoJobFor === "function"
          ? autoJobFor(p)
          : pickBestFoodJob(eco, s);
    });
    if (typeof D !== "undefined" && JSON.stringify(S.jobs) !== prevJobs) {
      D.people = 1;
      D.status = 1;
    }
    return;
  }

  if (enforceJobLocks(isAutoOn("idleAssign")) && typeof D !== "undefined") {
    D.people = 1;
    D.status = 1;
  }

  const lockOf = (j) => (typeof jobLock === "function" ? jobLock(j) : 0);

  // 1. При истощении леса/рыбы переводим лишних (сверх замка) в восстановление
  if (eco) {
    if (
      T &&
      T.trees <= 20 &&
      (S.jobs.wood || 0) > lockOf("wood") &&
      (typeof jobAssignable === "function"
        ? jobAssignable("forester")
        : jobReady("forester").ok)
    ) {
      const move = Math.max(0, (S.jobs.wood || 0) - lockOf("wood"));
      S.jobs.wood -= move;
      S.jobs.forester = (S.jobs.forester || 0) + move;
    }
    if (
      T &&
      T.water &&
      T.fishTotal <= 25 &&
      (S.jobs.fish || 0) > lockOf("fish") &&
      (typeof jobAssignable === "function"
        ? jobAssignable("fishfarmer")
        : jobReady("fishfarmer").ok)
    ) {
      const move = Math.max(0, (S.jobs.fish || 0) - lockOf("fish"));
      S.jobs.fish -= move;
      S.jobs.fishfarmer = (S.jobs.fishfarmer || 0) + move;
    }
  }

  // 2. Временный резерв строителей на время активной стройки
  if (
    isAutoOn("builderReserve") &&
    (typeof jobAssignable === "function"
      ? jobAssignable("builder")
      : jobReady("builder").ok)
  ) {
    if (S.queue.length > 0) {
      const list = S.autoMem.borrowedBuildersList || [];
      const curBuilders = workersOf("builder").count;
      let need = Math.max(0, 2 - curBuilders);
      if (need > 0 && list.length === 0) {
        const borrowed = [];
        const free = assigned().abstractFree;
        if (free > 0) {
          const take = Math.min(need, free);
          S.jobs.builder = (S.jobs.builder || 0) + take;
          borrowed.push({ from: "_free", n: take });
          need -= take;
        }
        const donors = ["gather", "wood", "knap", "craft"];
        for (const d of donors) {
          if (need <= 0) break;
          const keep = Math.max(d === "gather" ? 1 : 0, lockOf(d));
          const avail = Math.max(0, (S.jobs[d] || 0) - keep);
          if (avail > 0) {
            const take = Math.min(need, avail);
            S.jobs[d] -= take;
            S.jobs.builder = (S.jobs.builder || 0) + take;
            borrowed.push({ from: d, n: take });
            need -= take;
          }
        }
        if (borrowed.length) S.autoMem.borrowedBuildersList = borrowed;
      }
    } else if (
      Array.isArray(S.autoMem.borrowedBuildersList) &&
      S.autoMem.borrowedBuildersList.length > 0
    ) {
      S.autoMem.borrowedBuildersList.forEach((item) => {
        const fromBld = Math.min(
          item.n,
          Math.max(0, (S.jobs.builder || 0) - lockOf("builder")),
        );
        if (fromBld > 0) S.jobs.builder -= fromBld;
        if (item.from !== "_free") {
          const fromFree = Math.min(item.n - fromBld, assigned().abstractFree);
          const totalBack = fromBld + fromFree;
          if (totalBack > 0)
            S.jobs[item.from] = (S.jobs[item.from] || 0) + totalBack;
        }
      });
      S.autoMem.borrowedBuildersList = [];
    }
  }

  // 3. Зимняя страховка по еде
  if (isAutoOn("winterFood")) {
    const needWinter =
      s === 3 &&
      ((S.trend.food || 0) < 0 ||
        foodUnits() < (S.trend.need || popTotal()) * 5);
    if (
      needWinter &&
      (!S.autoMem.winterShifts || !S.autoMem.winterShifts.length)
    ) {
      const foodJob = pickBestFoodJob(eco, s);
      if (foodJob) {
        const poolA =
          typeof playerDemoAdults === "function"
            ? playerDemoAdults()
            : S.demo.a;
        let shiftNeed = Math.max(1, Math.ceil(poolA * 0.25));
        const shifts = [];
        for (const d of ["wood", "knap", "craft", "miner", "keeper"]) {
          if (shiftNeed <= 0) break;
          const avail = Math.max(0, (S.jobs[d] || 0) - lockOf(d));
          if (avail > 0) {
            const take = Math.min(shiftNeed, avail);
            S.jobs[d] -= take;
            S.jobs[foodJob] = (S.jobs[foodJob] || 0) + take;
            shifts.push({ from: d, to: foodJob, n: take });
            shiftNeed -= take;
          }
        }
        if (shifts.length) S.autoMem.winterShifts = shifts;
      }
    } else if (
      s !== 3 &&
      Array.isArray(S.autoMem.winterShifts) &&
      S.autoMem.winterShifts.length > 0
    ) {
      S.autoMem.winterShifts.forEach((item) => {
        const fromJob = Math.min(
          item.n,
          Math.max(0, (S.jobs[item.to] || 0) - lockOf(item.to)),
        );
        if (fromJob > 0) S.jobs[item.to] -= fromJob;
        const fromFree = Math.min(item.n - fromJob, assigned().abstractFree);
        const totalBack = fromJob + fromFree;
        if (totalBack > 0)
          S.jobs[item.from] = (S.jobs[item.from] || 0) + totalBack;
      });
      S.autoMem.winterShifts = [];
    }
  }

  // 3.5. Мобилизация во время войны
  if (typeof isAutoOn === "function" && isAutoOn("autoWarReinforce")) {
    const atWar =
      S.world &&
      Array.isArray(S.world.ents) &&
      S.world.ents.some((e) => e.status === "war");
    if (atWar && jobReady("warrior").ok) {
      const targetWar = Math.max(2, Math.ceil(popTotal() * 0.15));
      const curWar = workersOf("warrior").count;
      const free = assigned().abstractFree;
      if (curWar < targetWar && free > 0) {
        const take = Math.min(targetWar - curWar, free);
        S.jobs.warrior = (S.jobs.warrior || 0) + take;
        S.autoMem.warRecruited = (S.autoMem.warRecruited || 0) + take;
      }
    } else if (!atWar && (S.autoMem.warRecruited || 0) > 0) {
      const back = Math.min(
        S.autoMem.warRecruited,
        Math.max(0, (S.jobs.warrior || 0) - lockOf("warrior")),
      );
      if (back > 0) S.jobs.warrior -= back;
      S.autoMem.warRecruited = 0;
    }
  }

  // 4. Занять свободные руки работой
  if (isAutoOn("idleAssign")) {
    const mode = S.autoCfg.idleAssign;
    let ab = assigned().abstractFree;
    if (ab > 0 && typeof D !== "undefined") {
      D.people = 1;
      D.status = 1;
    }
    const pickJob = () => {
      if (mode === "food") return pickBestFoodJob(eco, s);
      if (mode === "balanced") {
        if (
          (S.trend.food || 0) < 0 ||
          foodUnits() < (S.trend.need || popTotal()) * 4
        )
          return pickBestFoodJob(eco, s);
        const rot = [
          "gather",
          "wood",
          "knap",
          "craft",
          "farmer",
          "miner",
          "scientist",
          "keeper",
        ].filter((j) =>
          typeof jobAssignable === "function"
            ? jobAssignable(j)
            : jobReady(j).ok,
        );
        if (!rot.length) return null;
        return rot.sort((a, b) => (S.jobs[a] || 0) - (S.jobs[b] || 0))[0];
      }
      return JOBS[mode] &&
        (typeof jobAssignable === "function"
          ? jobAssignable(mode)
          : jobReady(mode).ok)
        ? mode
        : null;
    };

    if (ab > 0) {
      const sNeed = Math.max(
        1,
        S.trend && S.trend.need ? S.trend.need : popTotal(),
      );
      const needFoodNow =
        mode === "balanced" &&
        ((S.trend.food || 0) < 0 || foodUnits() / (sNeed * 4) < 2.0);
      if (mode !== "balanced" || needFoodNow) {
        const j = pickJob();
        if (j) S.jobs[j] = (S.jobs[j] || 0) + ab;
      } else {
        const rot = [
          "gather",
          "wood",
          "knap",
          "craft",
          "farmer",
          "miner",
          "scientist",
          "keeper",
        ]
          .filter((j) =>
            typeof jobAssignable === "function"
              ? jobAssignable(j)
              : jobReady(j).ok,
          )
          .sort((a, b) => (S.jobs[a] || 0) - (S.jobs[b] || 0));
        if (rot.length) {
          for (let i = 0; i < rot.length && ab > 0; i++) {
            const cur = S.jobs[rot[i]] || 0;
            const nxt = i + 1 < rot.length ? S.jobs[rot[i + 1]] || 0 : Infinity;
            const diff = nxt - cur;
            if (diff === 0) continue;
            const width = i + 1;
            const needAll = diff * width;
            if (ab >= needAll) {
              for (let k = 0; k <= i; k++)
                S.jobs[rot[k]] = (S.jobs[rot[k]] || 0) + diff;
              ab -= needAll;
            } else {
              const q = Math.floor(ab / width),
                r = ab % width;
              for (let k = 0; k <= i; k++)
                S.jobs[rot[k]] = (S.jobs[rot[k]] || 0) + q + (k < r ? 1 : 0);
              ab = 0;
            }
          }
        }
      }
    }

    // Именованные свободные взрослые правящего рода (кроме правителя)
    alive().forEach((p) => {
      if (
        p.id === S.rulerId ||
        age(p) < 12 ||
        age(p) >= 70 ||
        p.job ||
        p.pendingJobPick ||
        (typeof isPlayerControlled === "function" && !isPlayerControlled(p))
      )
        return;
      if (mode === "food") p.job = pickBestFoodJob(eco, s);
      else if (mode === "balanced")
        p.job =
          typeof autoJobFor === "function"
            ? autoJobFor(p)
            : pickBestFoodJob(eco, s);
      else if (
        JOBS[mode] &&
        (typeof jobAssignable === "function"
          ? jobAssignable(mode)
          : jobReady(mode).ok)
      )
        p.job = mode;
    });
  }
  if (typeof reconcileJobsBySource === "function") reconcileJobsBySource();
}
export {
  autoWorkersTick, enforceJobLocks, syncForeignDynJobs,
};
