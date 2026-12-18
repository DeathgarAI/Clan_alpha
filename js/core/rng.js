"use strict";
/* core/rng.js — генератор случайных чисел (раздел 5.5 плана: выделено из util.js). */

/* --- Сидируемый ГПСЧ (mulberry32) -------------------------------------------
 * По умолчанию _rng = Math.random — поведение в браузере НЕ меняется.
 * setRng(fn) подменяет генератор: её вызывает newGame() с mulberry32(seed),
 * чтобы игра была воспроизводимой при сохранении/загрузке и в тестах.
 * getRng() — текущая функция (нужна для подмены в тестах).
 */
function mulberry32(seed, state) {
  let a = (state != null ? state : seed) >>> 0;
  const fn = function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  fn.getState = () => a >>> 0;
  fn.setState = (s) => {
    a = s >>> 0;
  };
  return fn;
}
let _rng = Math.random;
function setRng(rng) {
  _rng = rng;
}
function getRng() {
  return _rng;
}
const rnd = () => _rng();
const uiRnd = () => Math.random();
const irnd = (n) => (n > 0 ? Math.floor(_rng() * n) : 0);
const pick = (a) => (!a || !a.length ? undefined : a[irnd(a.length)]);
const chance = (p) => _rng() < p;

export {
  chance, getRng, irnd, mulberry32, pick, rnd, setRng, uiRnd,
};
