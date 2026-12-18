"use strict";
/* economy/build.js — стройка (план «Переезд на ES», 5.1, задача № 4):
 * выделено из economy.js. Скорость и работа (buildSpeedNow/
 * applyBuildWork), сезонный итог и подтики (buildTick/buildSubTick),
 * очередь (completeBuildHead/moveBuildQueue), автострой хижин
 * (autoHousingTick). */
import {
  bcount, buildQueueMax, has, housingCap, log, maybeAutoPause, popTotal, stabilityState, toast, workersOf,
} from "../util.js";
import {
  skillMult,
} from "../core/calc.js";
import {
  S, canPay, pay, stock,
} from "../state.js";
import {
  BUILDINGS,
} from "../data.js";
import {
  SFX,
} from "../audio.js";
import {
  D,
} from "../ui.js";
import {
  isAutoOn,
} from "../automation.js";

import {
  constructCoeff,
} from "./core.js";
import {
  execCraftPlan, planCostCraft,
} from "./craft.js";

function buildSpeedNow() {
  const b = workersOf("builder");
  const knapHelp = Math.min(4, workersOf("knap").count) * 0.08;
  const base = b.count > 0 ? b.count * skillMult(b.avg) : 0.35 + knapHelp;
  if (base <= 0) return 0;
  let speed = base * constructCoeff();
  speed *= 1 + 0.15 * Math.min(3, stock("wheel"));
  if (typeof stabilityState === "function") speed *= stabilityState().build;
  return speed;
}

/* Под-тик стройки: прогресс течёт ВНУТРИ сезона (вызывается из
 * subTickStep). Сколько уже «предоплачено» под-тиками, помнит
 * S.subAccBuild; buildTick на границе сезона довносит только остаток,
 * поэтому итог сезона не меняется — меняется лишь плавность. */

function applyBuildWork(work) {
  if (!S || !Array.isArray(S.queue) || !S.queue.length) return;
  let budget = Number(work) || 0;
  let guard = 0;
  while (S.queue.length > 0 && guard++ < 32) {
    const q = S.queue[0];
    if (budget > 0) {
      q.left -= budget;
      budget = 0;
    }
    if (q.left <= 0) {
      const carry = -q.left;
      q.left = 0;
      if (!completeBuildHead()) break;
      budget += carry;
    } else {
      break;
    }
  }
}

function buildSubTick(dt) {
  if (!S || !Array.isArray(S.queue) || !S.queue.length) return;
  /* Скорость считаем один раз на сезон (первый под-тик): buildTick на
   * границе всё равно довносит разницу, итог сезона остаётся точным. */
  if (S._subBSTick !== S.tick) {
    S._subBS = buildSpeedNow();
    S._subBSTick = S.tick;
  }
  const speed = S._subBS || 0;
  if (!(speed > 0)) return;
  const step = speed * dt;
  S.subAccBuild = (S.subAccBuild || 0) + step;
  applyBuildWork(step);
}

function buildTick() {
  const acc = S.subAccBuild || 0;
  S.subAccBuild = 0;
  if (!S.queue.length) {
    S.trend.buildSpeed = 0;
    return;
  }
  const speed = buildSpeedNow();
  if (!(speed > 0)) {
    S.trend.buildSpeed = 0;
    return;
  }
  /* Под-тики уже продвинули стройку внутри сезона (buildSubTick) —
   * довносим остаток, чтобы итог сезона совпадал с прежним. */
  const rem = Math.max(0, speed - acc);
  S.trend.buildSpeed = speed;
  applyBuildWork(rem);
}

function completeBuildHead() {
  if (!S || !Array.isArray(S.queue) || !S.queue.length) return false;
  const q = S.queue[0];
  if (!q || q.left > 0) return false;
  S.bld[q.id] = (S.bld[q.id] || 0) + 1;
  S.queue.shift();
  const def = BUILDINGS[q.id];
  log("people", def.i, `Построено: <b>${def.n}</b>. ${def.d}.`);
  toast(`Построено: ${def.n}`, "ok", def.i);
  SFX.craft();
  D.settle = 1;
  D.build = 1;
  if (typeof maybeAutoPause === "function") {
    maybeAutoPause("buildEach", `Автопауза: построено «${def.n}»`);
    if (S.queue.length === 0)
      maybeAutoPause(
        "buildChain",
        `Автопауза: очередь стройки завершена (${def.n})`,
      );
  }
  return true;
}

function moveBuildQueue(idx, dir) {
  if (!S || !Array.isArray(S.queue)) return false;
  const i = Number(idx);
  const d = Number(dir);
  if (!Number.isInteger(i) || !Number.isInteger(d) || d === 0) return false;
  const j = i + d;
  if (i < 0 || i >= S.queue.length || j < 0 || j >= S.queue.length)
    return false;
  const tmp = S.queue[i];
  S.queue[i] = S.queue[j];
  S.queue[j] = tmp;
  return true;
}

function autoHousingTick() {
  if (typeof isAutoOn !== "function" || !isAutoOn("autoHousing")) return;
  const qMax = typeof buildQueueMax === "function" ? buildQueueMax() : 3;
  if (S.queue.length >= qMax) return;

  const queuedCap = S.queue.reduce(
    (sum, q) => sum + ((BUILDINGS[q.id] && BUILDINGS[q.id].seats) || 0),
    0,
  );
  const projectedCap = housingCap() + queuedCap;
  if (popTotal() < projectedCap) return;

  const canBld = (id) => {
    const b = BUILDINGS[id];
    const q = S.queue.filter((x) => x.id === id).length;
    return (
      b &&
      (!b.t || has(b.t)) &&
      (!b.stage || S.stage >= b.stage) &&
      bcount(id) + q < b.max
    );
  };

  let targetType = "hut";
  let bldDef = BUILDINGS.hut;

  if (canBld("quarter") && canPay(BUILDINGS.quarter.cost)) {
    targetType = "quarter";
    bldDef = BUILDINGS.quarter;
  } else if (canBld("house") && canPay(BUILDINGS.house.cost)) {
    targetType = "house";
    bldDef = BUILDINGS.house;
  } else if (
    !canPay(BUILDINGS.hut.cost) &&
    typeof planCostCraft === "function"
  ) {
    const plan = planCostCraft(BUILDINGS.hut.cost);
    if (plan && typeof execCraftPlan === "function") execCraftPlan(plan);
  }

  if (pay(bldDef.cost)) {
    S.queue.push({ id: targetType, left: bldDef.time });
    log(
      "people",
      bldDef.i,
      `Авто-жильё: заложен ${bldDef.n.toLowerCase()} (мест: ${housingCap()}, жителей: ${popTotal()}).`,
    );
    D.settle = 1;
    D.build = 1;
  }
}
export {
  autoHousingTick, buildSpeedNow, buildSubTick, buildTick, completeBuildHead, moveBuildQueue,
};
