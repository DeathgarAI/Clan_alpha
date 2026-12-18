"use strict";
import {
  EVOLVE_LVL, JOBS, JOB_TREE, SKILLS,
} from "./data.js";
import {
  S, age, alive, lvl,
} from "./state.js";
import {
  esc,
} from "./core/format.js";
import {
  dynById, has, isPlayerControlled, jobCapPlaces, log, workersOf,
} from "./util.js";
import {
  evolvePersonJob, getAvailableEvolutions, isJobUnlockedForSettlement, secEvolveLvl,
} from "./professions.js";
import {
  isAutoOn,
} from "./automation.js";
import {
  enqueueDecision,
} from "./events.js";
import {
  D,
} from "./ui.js";


/* ============================ ЭВОЛЮЦИЯ НАВЫКОВ (перенесено из economy.js) ============================ */
function autoEvolveTick() {
  const playerAuto = typeof isAutoOn === "function" && isAutoOn("autoEvolve");
  alive().forEach((p) => {
    const isRuler = p.id === S.rulerId;
    const controlled =
      isRuler ||
      typeof isPlayerControlled !== "function" ||
      isPlayerControlled(p);
    if (!isRuler && (age(p) < 12 || age(p) >= 70 || !p.job)) return;

    if (!isRuler && (!controlled || playerAuto)) {
      if (
        !(controlled && p.evolveDeclinedJob && p.evolveDeclinedJob === p.job)
      ) {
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
          const maxPlaces =
            typeof jobCapPlaces === "function"
              ? jobCapPlaces(picked.job)
              : Infinity;
          if (
            Number.isFinite(maxPlaces) &&
            typeof isJobUnlockedForSettlement === "function" &&
            isJobUnlockedForSettlement(picked.job) &&
            workersOf(picked.job).count >= maxPlaces
          ) {
            return;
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
    }

    // Вторичные навыки без смены профессии открываются всем (правитель rule→dip, целитель→med, воин→strat, металлург→chem, builder→mason→arch)
    const node =
      p.job && typeof JOB_TREE !== "undefined" ? JOB_TREE[p.job] : null;
    if (isRuler || (node && (!node.evolvesTo || node.evolvesTo.length === 0))) {
      let sk = isRuler ? "rule" : p.job && JOBS[p.job] ? JOBS[p.job].sk : null;
      let guard = 0;
      while (sk && SKILLS[sk] && guard++ < 4) {
        const ev = SKILLS[sk][2];
        const et = SKILLS[sk][3];
        if (!ev) break;
        if (p.sk[ev] != null) {
          sk = ev;
          continue;
        }
        if (et && !has(et)) break;
        const req =
          typeof secEvolveLvl === "function" ? secEvolveLvl(sk) : EVOLVE_LVL;
        if (lvl(p, sk) < req) break;
        p.sk[ev] = 0;
        if (typeof log === "function") {
          log(
            "people",
            "🧬",
            `<b>${esc(p.name)}</b> постигает новую глубину ремесла: «${SKILLS[sk][0]}» → <b>«${SKILLS[ev][0]}»</b>.`,
          );
        }
        if (typeof D !== "undefined") D.people = 1;
        break;
      }
    }
  });
}

export {
  autoEvolveTick,
};
