"use strict";

/* ============================ ЭВОЛЮЦИЯ НАВЫКОВ (перенесено из economy.js) ============================ */
function autoEvolveTick() {
  if (typeof isAutoOn !== "function" || !isAutoOn("autoEvolve")) return;
  alive().forEach((p) => {
    if (p.id === S.rulerId || age(p) < 12 || age(p) >= 70 || !p.job) return;
    const branches =
      typeof getAvailableEvolutions === "function"
        ? getAvailableEvolutions(p)
        : [];
    if (!branches.length) return;

    if (branches.length === 1) {
      if (typeof evolvePersonJob === "function") {
        evolvePersonJob(p, branches[0].job);
      }
    } else if (branches.length > 1) {
      // При наличии выбора ветки решение помещается в очередь игрока
      if (typeof enqueueDecision === "function") {
        enqueueDecision("evolveChoice", {
          pid: p.id,
          opt1Job: branches[0].job,
          opt1Title: `${JOBS[branches[0].job].i} ${JOBS[branches[0].job].n}`,
          opt2Job: branches[1].job,
          opt2Title: `${JOBS[branches[1].job].i} ${JOBS[branches[1].job].n}`,
        });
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
