/* headless.mjs — безголовый загрузчик игры для отладочных скриптов.
 *
 * До перехода на ESM отладочные скрипты (debug_balance, diag_science) работали
 * так: classic-скрипты подключались через require() и раскладывали свои имена
 * в globalThis (мосты S/T в shim-блоках), а test/setup.js подставлял заглушки
 * DOM-функций. После ESM (shim-блоки удалены, правило 11.3 плана) этот способ
 * исчез — загрузчик ниже воссоздаёт ту же среду:
 *
 *   1) поднимает JSDOM с телом index.html (без <script>-тегов);
 *   2) ставит глобалы window/document/localStorage/navigator/location
 *      и заглушку canvas-context (jsdom без пакета canvas);
 *   3) импортирует test/setup.js (FakeAudioContext, фиксация Date.now);
 *   4) отключает кадровый цикл (requestAnimationFrame → no-op);
 *   5) импортирует js/main.js — вся игра, boot() отрабатывает на готовом DOM;
 *   6) раскладывает имена всех модулей в globalThis и ставит ЖИВЫЕ мосты
 *      S/T через accessor (аналог бывшего Object.defineProperty в util.js);
 *   7) добавляет тестовые хелперы (__makeS/__setS/newGameForTests/tickLogicOnly).
 *
 * Использование в отладочных скриптах (ESM, top-level await):
 *   await import("./scripts/headless.mjs");
 *   // дальше — как раньше: newGameForTests(), tickLogicOnly(), S.stats…
 *
 * ВНИМАНИЕ: в отличие от старой схемы здесь грузится вся игра целиком
 * (в ESM граф импортов неделим), поэтому markAll/renderAll — настоящие.
 */
import { JSDOM } from "jsdom";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/* ---------- 1–2. JSDOM с телом index.html ---------- */
const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
const bodyHtml = html
  .match(/<body[^>]*>([\s\S]*)<\/body>/)[1]
  .replace(/<script[\s\S]*?<\/script>/g, "");
const dom = new JSDOM(`<!DOCTYPE html><html><head></head><body>${bodyHtml}</body></html>`, {
  url: "http://localhost/",
  pretendToBeVisual: true,
});
const w = dom.window;
globalThis.window = w;
globalThis.document = w.document;
globalThis.localStorage = w.localStorage;
try {
  globalThis.navigator = w.navigator; // в Node это глобал только с геттером
} catch {
  /* navigator Node достаточен для отладочных прогонов */
}
globalThis.location = w.location;
globalThis.getComputedStyle = w.getComputedStyle.bind(w);
globalThis.HTMLCanvasElement = w.HTMLCanvasElement;
w.HTMLCanvasElement.prototype.getContext = () => ({
  clearRect() {}, fillRect() {}, strokeRect() {}, beginPath() {}, arc() {},
  fill() {}, stroke() {}, moveTo() {}, lineTo() {}, setLineDash() {},
  setTransform() {}, save() {}, restore() {}, fillText() {},
  createRadialGradient: () => ({ addColorStop() {} }),
});

/* ---------- 3. Общее тестовое окружение (AudioContext, Date.now, элементы) ---------- */
await import("../test/setup.js");

/* ---------- 4. Кадровый цикл отключаем: отладочные прогоны сами зовут tick-функции ---------- */
globalThis.requestAnimationFrame = () => 0;
globalThis.cancelAnimationFrame = () => {};
/* размеры окна как глобалы (в браузере это свойства window) — нужны sizeCanvas */
globalThis.innerWidth = w.innerWidth || 1280;
globalThis.innerHeight = w.innerHeight || 720;
globalThis.devicePixelRatio = w.devicePixelRatio || 1;

/* ---------- 5. Вся игра через входную точку (boot() на готовом DOM) ---------- */
await import("../js/main.js");

/* ---------- 6. Глобалы + живые мосты S/T ---------- */
const MODULES = [
  "data.js", "util.js", "storage.js", "audio.js", "map.js", "people.js",
  "professions.js", "economy.js", "market.js", "evolution.js", "research.js",
  "world.js", "diplomacy.js", "ai_diplomacy.js", "automation.js",
  "events_data.js", "events.js", "events_era2.js", "events_era3.js",
  "events_era4.js", "events_era5.js", "events_surplus.js", "simulation.js",
  "tooltip.js", "mapView.js", "modals.js", "ui.js", "tutorial.js", "wiki.js",
  "main.js",
];
const mods = {};
for (const f of MODULES) mods[f] = await import("../js/" + f);

/* живые мосты состояния — как бывший Object.defineProperty в shim util.js/map.js.
 * Запись — только через setS/setT: namespace-объекты модулей в ESM read-only. */
Object.defineProperty(globalThis, "S", {
  get: () => mods["util.js"].S,
  set: (v) => {
    mods["util.js"].setS(v);
  },
  configurable: true,
});
Object.defineProperty(globalThis, "T", {
  get: () => mods["map.js"].T,
  set: (v) => {
    mods["map.js"].setT(v);
  },
  configurable: true,
});
/* остальные имена — простыми глобалами (значения стабильны, состояние — только S/T) */
for (const f of MODULES)
  for (const k of Object.keys(mods[f]))
    if (!(k in globalThis) && k !== "S" && k !== "T")
      globalThis[k] = mods[f][k];

/* ---------- 7. Тестовые хелперы ---------- */
const helpers = await import("../test/helpers.js");
for (const k of ["__makeS", "__setS", "newGameForTests", "tickLogicOnly"])
  globalThis[k] = helpers[k];

export { mods };
