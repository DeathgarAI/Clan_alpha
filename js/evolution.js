"use strict";

/* ============================ ЭВОЛЮЦИЯ НАВЫКОВ (перенесено из economy.js) ============================ */
function autoEvolveTick() {
  const playerAuto = typeof isAutoOn === "function" && isAutoOn("autoEvolve");
  alive().forEach((p) => {
    const isRuler = p.id === S.rulerId;
    const controlled =
      isRuler ||
      typeof isPlayerControlled !== "function" ||
      isPlayerControlled(p);
    if (controlled && !playerAuto) return;
    if (!isRuler && (age(p) < 12 || age(p) >= 70 || !p.job)) return;

    if (!isRuler) {
      if (controlled && p.evolveDeclinedJob && p.evolveDeclinedJob === p.job)
        return;
      const branches =
        typeof getAvailableEvolutions === "function"
          ? getAvailableEvolutions(p)
          : [];
      if (branches.length === 1 || (!controlled && branches.length > 1)) {
        let picked = branches[0];
        if (!controlled && branches.length > 1 && p.dyn != null) {
          const d =
            typeof dynById === "function"
              ? dynById(p.dyn)
              : S.dyn.find((x) => x.id === p.dyn);
          if (d && d.spec) {
            const pref = branches.find((b) => b.job === d.spec);
            if (pref) picked = pref;
          }
        }
        if (typeof evolvePersonJob === "function") {
          evolvePersonJob(p, picked.job);
        }
        return;
      }
      if (controlled && branches.length > 1) {
        if (typeof enqueueDecision === "function") {
          enqueueDecision("evolveChoice", {
            pid: p.id,
            opt1Job: branches[0].job,
            opt1Title: `${JOBS[branches[0].job].i} ${JOBS[branches[0].job].n}`,
            opt2Job: branches[1].job,
            opt2Title: `${JOBS[branches[1].job].i} ${JOBS[branches[1].job].n}`,
          });
        }
        return;
      }
    }

    // Вторичные навыки без смены профессии (правитель rule→dip, целитель→med, воин→strat, металлург→chem, builder→mason→arch)
    const node =
      p.job && typeof JOB_TREE !== "undefined" ? JOB_TREE[p.job] : null;
    if (isRuler || (node && (!node.evolvesTo || node.evolvesTo.length === 0))) {
      for (const sk in p.sk) {
        if (isRuler && sk !== "rule") continue;
        const ev = SKILLS[sk] && SKILLS[sk][2];
        const et = SKILLS[sk] && SKILLS[sk][3];
        if (!ev || (et && !has(et))) continue;
        if (p.sk[ev] != null || lvl(p, sk) < EVOLVE_LVL) continue;
        p.sk[ev] = 0;
        if (typeof log === "function") {
          log(
            "people",
            "🧬",
            `<b>${esc(p.name)}</b> постигает новую глубину ремесла: «${SKILLS[sk][0]}» → <b>«${SKILLS[ev][0]}»</b>.`,
          );
        }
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
