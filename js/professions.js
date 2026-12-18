"use strict";

function baseSkillFor(sk) {
  for (const parent in SKILLS) {
    if (SKILLS[parent][2] === sk) return parent;
  }
  return sk;
}

function isEvolvedSkill(sk) {
  return baseSkillFor(sk) !== sk;
}

function isJobObsolete(j, era) {
  const curEra = era != null ? era : typeof S !== "undefined" && S ? S.era : 0;
  const def = typeof JOB_TREE !== "undefined" ? JOB_TREE[j] : null;
  if (!def || def.sunsetEra == null || curEra < def.sunsetEra) return false;
  if (
    def.sunsetMigrateTo &&
    JOBS[def.sunsetMigrateTo] &&
    JOBS[def.sunsetMigrateTo].t
  ) {
    if (typeof has === "function" && !has(JOBS[def.sunsetMigrateTo].t)) {
      return false;
    }
  }
  return true;
}

const STARTER_JOBS = new Set([
  "gather",
  "hunt",
  "wood",
  "knap",
  "craft",
  "keeper",
  "healer",
  "warrior",
]);

function isJobUnlockedForSettlement(j) {
  if (isJobObsolete(j)) return false;
  if (STARTER_JOBS.has(j)) return true;
  if (j === "fish" && typeof has === "function" && has("traps")) return true;
  if (j === "smelter" && typeof has === "function" && has("copper_t"))
    return true;
  if (typeof S !== "undefined" && S && S.unlockedJobs) {
    return !!S.unlockedJobs[j];
  }
  return typeof jobUnlocked === "function" ? jobUnlocked(j) : false;
}

function jobAssignable(j) {
  if (typeof jobReady === "function" && !jobReady(j).ok) return false;
  if (isJobObsolete(j)) return false;
  if (!isJobUnlockedForSettlement(j)) return false;
  return true;
}

function jobUnlockHint(j) {
  if (j === "smelter") return "Изучите технологию «Плавка меди»";
  if (j === "fish") return "Изучите технологию «Ловушки и сети»";
  if (typeof JOB_TREE === "undefined") return "Требуется эволюция жителя";

  const sources = [];
  for (const src in JOB_TREE) {
    const node = JOB_TREE[src];
    if (!node || !Array.isArray(node.evolvesTo)) continue;
    for (const br of node.evolvesTo) {
      if (br.job === j) sources.push({ src, br });
    }
  }
  if (!sources.length) return "Не открыто поселением";

  const { src, br } = sources[0];
  const srcDef = JOBS[src];
  const reqLvl = br.reqLvl != null ? br.reqLvl : EVOLVE_LVL;
  const reqSk = br.reqSkill || (srcDef && srcDef.sk);
  const reqTech = br.reqTech || (JOBS[j] && JOBS[j].t);

  if (reqTech && typeof has === "function" && !has(reqTech)) {
    const t = TECHS.find((x) => x[0] === reqTech);
    return `Нужна теха «${t ? t[1] : reqTech}», затем именной ${srcDef ? srcDef.i + " " + srcDef.n : src} ${reqLvl} ур.`;
  }

  const eligible =
    typeof alive === "function"
      ? alive().filter(
          (p) =>
            p.id !== S.rulerId &&
            age(p) >= 12 &&
            age(p) < 70 &&
            (typeof isPlayerControlled !== "function" || isPlayerControlled(p)),
        )
      : [];
  const onSrc = eligible
    .filter((p) => p.job === src)
    .sort((a, b) => lvl(b, reqSk) - lvl(a, reqSk));
  if (onSrc.length) {
    const best = onSrc[0];
    const lv = lvl(best, reqSk);
    if (lv >= reqLvl) {
      return `Готово к открытию! Откройте карточку ${esc(best.name)} ниже и нажмите эволюцию`;
    }
    return `Откроет именной ${srcDef.i} ${srcDef.n} на ${reqLvl} ур. (${esc(best.name)}: ${lv}/${reqLvl})`;
  }
  const bestAny = eligible.sort((a, b) => lvl(b, reqSk) - lvl(a, reqSk))[0];
  return `Назначьте именного жителя ${srcDef.i} ${srcDef.n} до ${reqLvl} ур.${bestAny ? ` (ближе всех: ${esc(bestAny.name)}, ур. ${lvl(bestAny, reqSk)})` : ""}`;
}

function unlockJobForSettlement(j, reason) {
  if (typeof S === "undefined" || !S) return false;
  if (!S.unlockedJobs) S.unlockedJobs = {};
  if (S.unlockedJobs[j]) return false;

  S.unlockedJobs[j] = true;
  const def = JOBS[j];
  if (def && typeof log === "function") {
    log(
      "people",
      def.i,
      `🎉 <b>Новое ремесло:</b> профессия «${def.n}» теперь доступна всему поселению${reason ? ` (${reason})` : ""}!`,
    );
    if (typeof toast === "function") {
      toast(`Открыто ремесло: ${def.n}!`, "ok", def.i);
    }
  }
  if (typeof D !== "undefined") D.people = 1;
  return true;
}

function getAvailableEvolutions(p) {
  if (!p || !p.job || typeof JOB_TREE === "undefined") return [];
  const treeNode = JOB_TREE[p.job];
  if (
    !treeNode ||
    !Array.isArray(treeNode.evolvesTo) ||
    !treeNode.evolvesTo.length
  )
    return [];

  return treeNode.evolvesTo.filter((branch) => {
    if (isJobObsolete(branch.job)) return false;
    if (branch.reqTech && typeof has === "function" && !has(branch.reqTech))
      return false;
    const reqSk = branch.reqSkill || JOBS[p.job].sk;
    const curLvl =
      typeof lvl === "function"
        ? lvl(p, reqSk)
        : Math.floor((p.sk[reqSk] || 0) / 12);
    const req = branch.reqLvl != null ? branch.reqLvl : EVOLVE_LVL;
    return curLvl >= req;
  });
}

function secEvolveLvl(sk) {
  if (typeof SEC_EVOLVE_LVL !== "undefined" && SEC_EVOLVE_LVL[sk] != null)
    return SEC_EVOLVE_LVL[sk];
  return EVOLVE_LVL;
}

function evolvePersonJob(p, targetJobId, reason) {
  if (!p || !targetJobId || !JOBS[targetJobId]) return;
  const oldJob = p.job;
  const oldJobName = JOBS[oldJob] ? JOBS[oldJob].n : "без дела";
  p.job = targetJobId;
  delete p.evolveDeclinedJob;

  // Инициализируем связанный навык персонажа (и вторичный навык прежней профессии, если есть)
  const newSk = JOBS[targetJobId].sk;
  if (p.sk && p.sk[newSk] == null) {
    p.sk[newSk] = 0;
  }
  if (oldJob && JOBS[oldJob] && p.sk) {
    const oldSk = JOBS[oldJob].sk;
    const evSk = oldSk && SKILLS[oldSk] && SKILLS[oldSk][2];
    const evTech = oldSk && SKILLS[oldSk] && SKILLS[oldSk][3];
    if (
      evSk &&
      (!evTech || (typeof has === "function" && has(evTech))) &&
      p.sk[evSk] == null
    ) {
      p.sk[evSk] = 0;
    }
  }

  // Разблокируем профессию для всего поселения
  unlockJobForSettlement(
    targetJobId,
    reason || `благодаря мастерству жителя ${p.name}`,
  );

  if (typeof log === "function") {
    log(
      "people",
      "🧬",
      `<b>${esc(p.name)}</b> осваивает новое призвание: «${oldJobName}» → <b>«${JOBS[targetJobId].n}»</b>.`,
    );
  }
  if (typeof D !== "undefined") D.people = 1;
}

function migrateObsoleteJobs(newEra) {
  if (typeof S === "undefined" || !S || typeof JOB_TREE === "undefined") return;
  for (const j in JOB_TREE) {
    const node = JOB_TREE[j];
    if (isJobObsolete(j, newEra)) {
      if (node.sunsetBehavior === "migrate" && node.sunsetMigrateTo) {
        const tgt = node.sunsetMigrateTo;
        const hadWorkers =
          alive().some((p) => p.job === j) || (S.jobs && S.jobs[j] > 0);
        const wasLocked = !S.unlockedJobs || !S.unlockedJobs[tgt];

        unlockJobForSettlement(tgt, "наступление новой эпохи");

        alive().forEach((p) => {
          if (p.job === j) {
            evolvePersonJob(p, tgt, "требование новой эпохи");
          }
        });

        if (S.jobs && S.jobs[j] > 0) {
          S.jobs[tgt] = (S.jobs[tgt] || 0) + S.jobs[j];
          S.jobs[j] = 0;
        }
        if (S.jobLocks && S.jobLocks[j] > 0) {
          S.jobLocks[tgt] = Math.max(S.jobLocks[tgt] || 0, S.jobLocks[j]);
          delete S.jobLocks[j];
        }

        if ((hadWorkers || wasLocked) && typeof log === "function") {
          log(
            "world",
            "🌅",
            `Эпоха изменилась: ремесло «${JOBS[j].n}» ушло в прошлое. Все работники перешли на «${JOBS[tgt].n}».`,
          );
        }
      }
    }
  }
  if (typeof D !== "undefined") D.people = 1;
}

function canPersonTakeJob(p, j) {
  if (!p || !j || !JOBS[j]) return false;
  if (p.id === S.rulerId) return false;
  if (age(p) < 12 || age(p) >= 70) return false;
  if (isJobObsolete(j)) return false;
  if (!jobReady(j).ok) return false;
  if (!isJobUnlockedForSettlement(j)) return false;
  if (typeof jobCapPlaces === "function") {
    const maxPlaces = jobCapPlaces(j);
    if (Number.isFinite(maxPlaces) && p.job !== j) {
      const cur = typeof workersOf === "function" ? workersOf(j).count : 0;
      if (cur >= maxPlaces) return false;
    }
  }
  return true;
}

/* Может ли персонаж ОСТАВАТЬСЯ на профессии j. В отличие от
 * canPersonTakeJob, НЕ учитывает сезонную доступность ресурсов: лес,
 * рыба и дичь могут временно кончиться — с работы за это не снимают
 * (механика «вырублено — жди лесничего»). Проверяются только
 * постоянные причины: уход эпохи и потеря разблокировки поселением. */
function canPersonKeepJob(p, j) {
  if (!p || !j || !JOBS[j]) return false;
  if (p.id === S.rulerId) return false;
  if (age(p) < 12 || age(p) >= 70) return false;
  if (isJobObsolete(j)) return false;
  if (!isJobUnlockedForSettlement(j)) return false;
  return true;
}

function jobForSkill(sk) {
  return (
    Object.keys(JOBS).find((j) => JOBS[j].sk === sk) ||
    Object.keys(JOBS).find((j) => SKILLS[JOBS[j].sk][2] === sk) ||
    "gather"
  );
}

function jobExp(p, j) {
  let sk = JOBS[j].sk,
    exp = p.sk ? p.sk[sk] || 0 : 0;
  while (SKILLS[sk] && SKILLS[sk][2]) {
    sk = SKILLS[sk][2];
    exp = Math.max(exp, p.sk ? p.sk[sk] || 0 : 0);
  }
  return exp;
}

function rankJobsFor(p) {
  const unlocked = Object.keys(JOBS).filter((j) => canPersonTakeJob(p, j));
  if (!unlocked.length) return ["gather"];
  const d = p.dyn != null ? S.dyn.find((x) => x.id === p.dyn) : null;
  const tr = p.traits || [];
  const needFood =
    (S.trend && (S.trend.food || 0) < 0) ||
    foodUnits() < ((S.trend && S.trend.need) || popTotal()) * 3;
  const needWood = typeof T !== "undefined" && T && T.trees < 40;
  const needFish = typeof T !== "undefined" && T && T.water && T.fishTotal < 50;
  const mental = new Set(["scientist", "keeper", "engineer", "healer"]);
  const toughJobs = new Set(["warrior", "hunt", "wood", "miner"]);
  const careJobs = new Set(["healer", "farmer", "herder", "gather"]);
  return unlocked
    .map((j) => {
      let sc = jobExp(p, j) * 1.5;
      if (d && d.spec === j) sc += 24 * (d.specWeight || 0.5) * 2;
      if (
        tr.includes("wise") ||
        tr.includes("farsight") ||
        tr.includes("curious")
      ) {
        if (mental.has(j)) sc += 14;
      }

      if (
        tr.includes("tough") ||
        tr.includes("wrath") ||
        tr.includes("brave")
      ) {
        if (toughJobs.has(j)) sc += 12;
      }
      if (
        tr.includes("diligent") &&
        ["craft", "smelt", "builder", "knap"].includes(j)
      )
        sc += 8;
      if (tr.includes("kind")) {
        if (careJobs.has(j)) sc += 12;
      }
      if (tr.includes("frail")) {
        if (toughJobs.has(j)) sc -= 18;
        if (mental.has(j)) sc += 8;
      }
      const canBake =
        stock("flour") >= 2 || (effBcount("mill") > 0 && stock("grain") >= 3);
      if (needFood && FOOD_JOBS.includes(j) && (j !== "baker" || canBake))
        sc += 18;
      if (needWood && j === "forester") sc += 20;
      if (needFish && j === "fishfarmer") sc += 20;
      if (j === "builder" && S.queue && S.queue.length > 0) sc += 10;
      if (j === "gather") sc += 1;
      return { j, sc };
    })
    .sort((a, b) => b.sc - a.sc)
    .map((x) => x.j);
}

function bestJobFor(p) {
  return rankJobsFor(p)[0] || "gather";
}

function autoJobFor(p) {
  const ranked = rankJobsFor(p);
  if (!ranked.length) return "gather";
  if (jobExp(p, ranked[0]) >= 6 || chance(0.8)) return ranked[0];
  const foods = ranked.filter((j) => FOOD_JOBS.includes(j));
  return chance(0.35) && foods.length ? pick(foods) : pick(ranked);
}

function assignApprentices() {
  alive().forEach((p) => {
    const a = age(p);
    if (p.apprenticeOf != null) {
      const t = byId(p.apprenticeOf);
      const invalidMentor =
        !t ||
        !t.alive ||
        !t.job ||
        t.id === S.rulerId ||
        age(t) >= 70 ||
        a >= 16;
      if (invalidMentor) {
        if (t && t.childApprentice === p.id) t.childApprentice = null;
        p.apprenticeOf = null;
        p.mentorName = null;
      }
    }
    if (a >= 6 && a < 16 && p.apprenticeOf == null) {
      const par = p.parents
        ? p.parents.map(byId).find((x) => x && x.alive && x.job)
        : null;
      const d = p.dyn != null ? S.dyn.find((x) => x.id === p.dyn) : null;
      const pref = par ? par.job : d ? d.spec : null;
      let pool = alive().filter(
        (q) =>
          q.job &&
          age(q) >= 16 &&
          age(q) < 70 &&
          q.childApprentice == null &&
          q.id !== S.rulerId,
      );
      if (pref) {
        const pj = pool.filter((q) => q.job === pref);
        if (pj.length) pool = pj;
      }
      if (pool.length) {
        const t = pool.sort((x, y) => jlvl(y, y.job) - jlvl(x, x.job))[0];
        p.apprenticeOf = t.id;
        t.childApprentice = p.id;
        p.mentorName = t.name;
      }
    }
  });
}

function mentorPass() {
  for (const j in JOBS) {
    if (!jobUnlocked(j)) continue;
    const mentors = alive().filter((p) => p.job === j && age(p) >= 70);
    if (!mentors.length) continue;
    const candidates = namedWorkers(j)
      .filter((p) => age(p) < 70)
      .sort((a, b) => age(a) - age(b));
    const usedTargets = new Set();
    mentors.forEach((m) => {
      let msk = JOBS[j].sk;
      while (SKILLS[msk] && SKILLS[msk][2] && m.sk[SKILLS[msk][2]] != null)
        msk = SKILLS[msk][2];
      const mPool = m.sk[msk] || 0;
      if (mPool <= 0) return;

      if (m.dyn != null && typeof dynById === "function") {
        const md = dynById(m.dyn);
        if (md && md.alive !== false) {
          if (!md.skillPool) md.skillPool = {};
          const mLvPool = lvl(m, msk);
          md.skillPool[j] = Math.min(
            360,
            (md.skillPool[j] || 0) + Math.min(12, 2 + mLvPool * 0.2),
          );
        }
      }

      let target = m.childApprentice != null ? byId(m.childApprentice) : null;
      if (!target || !target.alive) {
        target =
          candidates.find((c) => c.dyn === m.dyn && !usedTargets.has(c.id)) ||
          candidates.find((c) => !usedTargets.has(c.id)) ||
          candidates[0];
      }
      if (target && target.alive && age(target) >= 6) {
        usedTargets.add(target.id);
        let tsk = JOBS[j].sk;
        while (
          SKILLS[tsk] &&
          SKILLS[tsk][2] &&
          target.sk[SKILLS[tsk][2]] != null
        )
          tsk = SKILLS[tsk][2];
        const mLv = lvl(m, msk);
        const g = Math.min(
          mPool * 0.15,
          5 +
            Math.round(mLv * 0.4) +
            (typeof irnd === "function" ? irnd(4) : Math.floor(rnd() * 4)),
        );
        target.sk[tsk] = (target.sk[tsk] || 0) + g;
        m.apprenticeName = target.name;
        if (target.apprenticeOf === m.id) target.mentorName = m.name;
      }
    });
  }
}

/* === БЕЗОПАСНЫЙ ЭКСПОРТ ДЛЯ VITEST (в браузере module не определён, блок пропускается) === */
/* === НЕ УДАЛЯТЬ, НУЖНО ДЛЯ ТЕСТИРОВАНИЯ === */
if (typeof module !== "undefined" && module.exports) {
  Object.assign(globalThis, {
    baseSkillFor,
    isEvolvedSkill,
    secEvolveLvl,
    isJobObsolete,
    isJobUnlockedForSettlement,
    unlockJobForSettlement,
    getAvailableEvolutions,
    evolvePersonJob,
    migrateObsoleteJobs,
    jobAssignable,
    jobUnlockHint,
    canPersonTakeJob,
    canPersonKeepJob,
    jobForSkill,
    jobExp,
    rankJobsFor,
    bestJobFor,
    autoJobFor,
    assignApprentices,
    mentorPass,
  });
  module.exports = {
    baseSkillFor,
    isEvolvedSkill,
    secEvolveLvl,
    isJobObsolete,
    isJobUnlockedForSettlement,
    unlockJobForSettlement,
    getAvailableEvolutions,
    evolvePersonJob,
    migrateObsoleteJobs,
    jobAssignable,
    jobUnlockHint,
    canPersonTakeJob,
    canPersonKeepJob,
    jobForSkill,
    jobExp,
    rankJobsFor,
    bestJobFor,
    autoJobFor,
    assignApprentices,
    mentorPass,
  };
}
