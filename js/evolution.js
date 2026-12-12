"use strict";

/* ============================ ЭВОЛЮЦИЯ НАВЫКОВ (перенесено из economy.js) ============================ */
function autoEvolveTick() {
  if (typeof isAutoOn !== "function" || !isAutoOn("autoEvolve")) return;
  alive().forEach((p) => {
    for (const sk in SKILLS) {
      const ev = SKILLS[sk][2],
        et = SKILLS[sk][3];
      if (ev && et && has(et) && p.sk[ev] == null && lvl(p, sk) >= EVOLVE_LVL) {
        p.sk[ev] = 0;
        log(
          "people",
          "🧬",
          `<b>${esc(p.name)}</b>: «${SKILLS[sk][0]}» → «${SKILLS[ev][0]}» с нуля.`,
        );
        D.people = 1;
        break;
      }
    }
  });
}


/* === БЕЗОПАСНЫЙ ЭКСПОРТ ДЛЯ VITEST (в браузере module не определён, блок пропускается) === */
/* === НЕ УДАЛЯТЬ, НУЖНО ДЛЯ ТЕСТИРОВАНИЯ === */
if (typeof module !== "undefined" && module.exports) {
  Object.assign(globalThis, {
    autoEvolveTick,
  });
  module.exports = {
    autoEvolveTick,
  };
}
