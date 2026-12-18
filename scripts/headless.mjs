/* headless.mjs — безголовый загрузчик игры для отладочных скриптов.
 *
 * До перехода на ESM отладочные скрипты (debug_balance, diag_science) работали
 * так: classic-скрипты подключались через require() и раскладывали свои имена
 * в globalThis (мосты S/T в shim-блоках), а test/setup.js подставлял заглушки
 * DOM-функций. После ESM (shim-блоки удалены, правило 11.3 плана) этот способ
 * исчез — загрузчик ниже воссоздаёт ТОЛЬКО окружение:
 *
 *   1) поднимает JSDOM с телом index.html (без <script>-тегов);
 *   2) ставит глобалы window/document/localStorage/navigator/location
 *      и заглушку canvas-context (jsdom без пакета canvas);
 *   3) импортирует test/setup.js (FakeAudioContext, фиксация Date.now);
 *   4) отключает кадровый цикл (requestAnimationFrame → no-op);
 *   5) импортирует js/main.js — вся игра, boot() отрабатывает на готовом DOM.
 *
 * Использование в отладочных скриптах (ESM, top-level await):
 *   await import("./scripts/headless.mjs");            // окружение + игра
 *   const util = await import("./js/util.js");         // уже в кэше — мгновенно
 *   const { newGameForTests } = await import("../test/helpers.js");
 *   // имена и хелперы — прямыми импортами: globalThis-раскладки и мосты
 *   // S/T больше нет (правило 11.3 плана).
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

/* ---------- 6. Глобалы и мосты S/T больше не раскладываются ----------
 * Отладочные скрипты (debug_balance.mjs, diag_science.mjs) берут игровые
 * имена и хелперы ПРЯМЫМИ импортами после загрузки этого модуля — раскладка
 * имён в globalThis и живые мосты S/T удалены (правило 11.3 плана: мост
 * нужен был только старой тестовой схеме). */
