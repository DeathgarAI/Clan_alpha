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

function canPersonTakeJob(p, j) {
  if (!p || !j || !JOBS[j]) return false;
  if (p.id === S.rulerId) return false;
  if (age(p) < 12 || age(p) >= 70) return false;
  if (!jobReady(j).ok) return false;

  const reqSk = JOBS[j].sk;
  // Если профессия требует эволюционировавшего навыка, персонаж обязан иметь его в p.sk
  if (isEvolvedSkill(reqSk)) {
    if (!p.sk || p.sk[reqSk] == null) return false;
  }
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
      if (needFood && FOOD_JOBS.includes(j)) sc += 18;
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
    if (a >= 16 && p.apprenticeOf != null) {
      const t = byId(p.apprenticeOf);
      if (t && t.childApprentice === p.id) t.childApprentice = null;
      p.apprenticeOf = null;
      p.mentorName = null;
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

      let target = m.childApprentice != null ? byId(m.childApprentice) : null;
      if (!target || !target.alive) {
        target =
          candidates.find((c) => !usedTargets.has(c.id)) || candidates[0];
      }
      if (target) {
        usedTargets.add(target.id);
        let tsk = JOBS[j].sk;
        while (
          SKILLS[tsk] &&
          SKILLS[tsk][2] &&
          target.sk[SKILLS[tsk][2]] != null
        )
          tsk = SKILLS[tsk][2];
        const g = Math.min(3 + rnd() * 3, mPool * 0.5);
        target.sk[tsk] = (target.sk[tsk] || 0) + g;
        m.apprenticeName = target.name;
        target.mentorName = m.name;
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
    canPersonTakeJob,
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
    canPersonTakeJob,
    jobForSkill,
    jobExp,
    rankJobsFor,
    bestJobFor,
    autoJobFor,
    assignApprentices,
    mentorPass,
  };
}
