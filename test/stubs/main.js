/* Автогенерированный стаб js/main.js для тестов:
 * реальный модуль не грузится (см. раздел 16.6 плана). */
import {
  S,
} from "../../js/state.js";

/* Повторяет заглушку из старого test/setup.js: помечает S.gameOver, не трогая DOM. */
export function gameOverFn(reason) {
  if (S) {
    S.gameOver = { reason };
    S.succession = null;
    S.pendingDecision = null;
  }
}
export const pauseGame = () => {};
export const runQuickCraft = () => {};
export const save = () => {};
