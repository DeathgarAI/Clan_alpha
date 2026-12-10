// vitest.config.mjs — ESM-конфиг для Vitest 5.
//
// Игра написана классическими <script>-тегами (без ES-модулей), поэтому
// все функции и данные живут в глобальной области. Чтобы Vitest мог их
// тестировать, мы:
//   1) используем jsdom environment (есть document, window, localStorage);
//   2) в test/setup.js (CommonJS) по порядку загружаем те же скрипты,
//      что и index.html, через require();
//   3) внизу каждого js-файла стоит безопасный экспорт вида
//        if (typeof module !== 'undefined') module.exports = { ... }
//      который копирует имена в globalThis (для соседних require) и в
//      module.exports (для прямого импорта в тестах).
//      В браузере module не определён, блок пропускается — игра не ломается.
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "jsdom",
    root: import.meta.dirname,
    include: ["**/test/**/*.test.{js,mjs}"],
    setupFiles: ["./test/setup.js"],
    globals: false,
    environmentOptions: {
      jsdom: {
        url: "http://localhost/",
        pretendToBeVisual: true,
      },
    },
  },
});
