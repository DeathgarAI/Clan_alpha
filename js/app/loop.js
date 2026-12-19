"use strict";
/* js/app/loop.js — игровой цикл (план «Переезд на ES», 5.3, задача № 5
 * очереди): выделено из main.js. Тонкая связка приложения и
 * simulation.js: подтики subTick/tick, сезонный итог afterSeasonTick и
 * главный rAF-цикл frame() с накопителями времени (last/acc/mapAcc/
 * lastVisSpeed). frame() по таблице 5.3 числился в fx/embers.js, но
 * перенесён сюда: это игровой цикл, а не частицы (границы уточнены
 * по правилу 5.2). Сброс накопителей извне — сеттерами resetLoop*
 * (правило 16.4). */
import {
  SUB_TICKS, TICK_MS,
} from "../data.js";
import {
  S,
} from "../state.js";
import {
  clamp,
} from "../core/calc.js";
import {
  $,
} from "../core/dom.js";
import {
  toast,
} from "../util.js";
import {
  subTickSimulation, tickSimulation,
} from "../simulation.js";
import {
  drawMap,
} from "../mapView.js";
import {
  D, renderAll, renderStatus,
} from "../ui.js";

import {
  save,
} from "./saveflow.js";
import {
  drawEmbers,
} from "./fx/embers.js";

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

document.addEventListener("visibilitychange", () => {
  last = performance.now();
});

/* Сброс накопителей цикла из чужих модулей — сеттерами (16.4):
 * newGame/resumeGame зовут resetLoopTimers, goTitle — resetLoopAcc,
 * диспетчер скорости в main.js — setLastVisSpeed. */
function resetLoopTimers() {
  last = performance.now();
  acc = 0;
  mapAcc = 0;
}
function resetLoopAcc() {
  acc = 0;
  mapAcc = 0;
}
function setLastVisSpeed(v) {
  lastVisSpeed = v;
}
export {
  frame, resetLoopAcc, resetLoopTimers, setLastVisSpeed, subTick, tick,
};
