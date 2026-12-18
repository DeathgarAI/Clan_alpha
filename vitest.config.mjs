// vitest.config.mjs — ESM-конфиг для Vitest 5.
//
// После этапа 1 (переход на ES-модули) тесты импортируют игровые модули
// напрямую; эта конфигурация только готовит окружение:
//   1) jsdom environment (document, window, localStorage);
//   2) test/setup.js — моки окружения (AudioContext, requestAnimationFrame,
//      фиксация Date.now) и минимальные DOM-элементы; игровые модули он
//      больше не грузит (мосты globalThis и require-загрузчик удалены);
//   3) DOM-зависимые модули (ui.js/main.js/modals.js/mapView.js и паки
//      событий) в тестах заменены стабами через vi.mock в каждом тестовом
//      файле (см. test/stubs/), хелперы состояний — в test/helpers.js.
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
