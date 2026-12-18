"use strict";
/* core/calc.js — математика вне игровых доменов (раздел 5.5 плана:
 * выделено из util.js). */

const clamp = (v, a, b) => {
  const lo = Math.min(a, b),
    hi = Math.max(a, b);
  if (typeof v !== "number" || Number.isNaN(v)) return lo;
  return Math.max(lo, Math.min(hi, v));
};

/* Навык: база 100%, +5% за уровень. */
const skillMult = (l) => 1 + l * 0.05;

export {
  clamp, skillMult,
};
