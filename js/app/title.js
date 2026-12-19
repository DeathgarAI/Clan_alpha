"use strict";
/* js/app/title.js — экран старта (план «Переезд на ES», 5.3, задача № 5
 * очереди): выделено из main.js. Сложность партии и пол правителя
 * (titleDiff/titleSex); присвоения из диспетчера кликов и boot() идут
 * сеттерами владельца (правило 16.4 плана). */

let titleDiff = "normal",
  titleSex = "m";

function setTitleDiff(v) {
  titleDiff = v;
}
function setTitleSex(v) {
  titleSex = v;
}
export {
  setTitleDiff, setTitleSex, titleDiff, titleSex,
};
