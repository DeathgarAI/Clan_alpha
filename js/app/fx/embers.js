"use strict";
/* js/app/fx/embers.js — частицы-искры титульного экрана (план «Переезд
 * на ES», 5.3, задача № 5 очереди): выделено из main.js. Холст и
 * частицы (cv/ctx/parts/DPR), их создание и отрисовка (spawnPart/
 * sizeCanvas/drawEmbers). */
import {
  S,
} from "../../state.js";
import {
  clamp,
} from "../../core/calc.js";
import {
  $,
} from "../../core/dom.js";
import {
  uiRnd,
} from "../../core/rng.js";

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
export {
  drawEmbers, sizeCanvas,
};
