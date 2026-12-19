/* Автогенерированный стаб js/app/boot.js для тестов (был стабом main.js,
 * см. раздел 16.6 плана): реальный модуль не грузится. */
import {
  S,
} from "../../js/state.js";

/* Повторяет заглушку из старого test/stubs/main.js: помечает S.gameOver,
 * не трогая DOM. */
export function gameOverFn(reason) {
  if (S) {
    S.gameOver = { reason };
    S.succession = null;
    S.pendingDecision = null;
  }
}
export const pauseGame = () => {};
export const runQuickCraft = () => {};
