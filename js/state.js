"use strict";
/* state.js — состояние игры и доступ к нему (план «Переезд на ES», раздел 5.5:
 * выделено из util.js). Единственный владелец состояния игры: чтение — импорт
 * live-binding S, запись нового объекта — только через setS(v): импортированный
 * let переприсвоить нельзя (раздел 16.4 плана). Здесь же операции над ресурсами
 * (stock/addRes/canPay/pay) и простейшие доступы к населению и времени,
 * которые нужны почти каждому модулю.
 */
import {
  FOOD_ORDER, RES, SUB_TICKS,
} from "./data.js";

let S = null;

/* setS — сеттер состояния: заменяет мост globalThis.S для присвоений из main.js.
 * Импортированный let переприсвоить нельзя, поэтому записи состояния вне
 * state.js идут через setS (раздел 16.4 плана). */
function setS(v) {
  S = v;
}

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

// Дробное время в сезонах с учётом скрытых под-тиков (S.sub / SUB_TICKS).
// Удобно для кулдаунов и таймеров при постепенном переносе систем на под-тики.
function nowTick() {
  if (!S) return 0;
  const sub = typeof SUB_TICKS === "number" && SUB_TICKS > 1 ? SUB_TICKS : 1;
  return (S.tick || 0) + (S.sub || 0) / sub;
}

const lvl = (p, sk) => Math.floor((p.sk[sk] || 0) / 12);

export {
  S, addRes, age, alive, byId, canPay, foodUnits, lvl, nowTick, pay, removeFood, ruler, setS, stock,
};
