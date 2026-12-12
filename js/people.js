"use strict";
/* ============================ ЛЮДИ И РОДА ============================ */
function newPerson(o) {
  const p = {
    id: S.nextId++,
    name: o.name,
    sex: o.sex,
    birth: S.tick - o.age * 4,
    sk: o.sk || {},
    job: o.job || null,
    traits: o.traits || [],
    health: o.health != null ? o.health : 88 + irnd(12),
    dyn: o.dyn != null ? o.dyn : null,
    parents: o.parents || null,
    spouse: o.spouse != null ? o.spouse : null,
    alive: true,
    mastered: {},
    deathCause: null,
    mentorName: null,
    apprenticeName: null,
    apprenticeOf: null,
    childApprentice: null,
    inheritShare: null,
    leftRod: false,
  };
  if (p.traits.length === 0) {
    p.traits.push(pick(Object.keys(TRAITS)));
    if (chance(0.3)) {
      const t = pick(Object.keys(TRAITS));
      if (!p.traits.includes(t)) p.traits.push(t);
    }
  }
  S.people.push(p);
  return p;
}
function inheritBirth(child, parents) {
  const base = has("genetics") ? 0.25 : 0.1,
    span = has("genetics") ? 0.35 : 0.4;
  const share = base + rnd() * span;
  child.inheritShare = share;
  parents.forEach((par) => {
    if (!par) return;
    for (const sk in par.sk)
      child.sk[sk] =
        (child.sk[sk] || 0) + (par.sk[sk] * share) / parents.length;
  });
  return share;
}
function jobForSkill(sk) {
  return (
    Object.keys(JOBS).find((j) => JOBS[j].sk === sk) ||
    Object.keys(JOBS).find((j) => SKILLS[JOBS[j].sk][2] === sk) ||
    "gather"
  );
}
function foundDynasty(p, sk) {
  let epi = EPITHETS[sk] || "Мастеров";
  if (S.dyn.some((d) => d.epi === epi)) epi = epi + " " + p.name;
  const base = Object.keys(SKILLS).find((k) => SKILLS[k][2] === sk) || sk;
  const spec = p.job || jobForSkill(sk);
  const d = {
    id: S.nextDyn++,
    name: "Род " + epi,
    epi,
    founder: p.name,
    sk,
    spec,
    specWeight: 0.4 + rnd() * 0.2,
    rep: 12,
    color: DYN_COLORS[(S.nextDyn - 2) % DYN_COLORS.length],
    motto: MOTTOS[base] || "«Дело живёт в потомках»",
    born: Math.floor(S.tick / 4) + 1,
    cadet: false,
    parent: null,
  };
  S.dyn.push(d);
  const mark = (q) => {
    q.dyn = d.id;
    kidsOf(q.id).forEach(mark);
  };
  mark(p);
  const sp = spouseOf(p);
  if (sp && sp.alive) sp.dyn = d.id;
  log(
    "rod",
    "🏛️",
    `<b>${esc(p.name)}</b> достигает мастерства «${SKILLS[sk][0]}». Основан <b style="color:${d.color}">${d.name}</b>. ${d.motto}`,
  );
  toast(`Основан ${d.name}!`, "ok", "🏛️");
  SFX.win();
  D.rod = 1;
  D.people = 1;
}
function foundCadet(p) {
  const parent = S.dyn.find((d) => d.id === p.dyn);
  if (!parent) return;
  const best =
    Object.keys(p.sk).sort((a, b) => p.sk[b] - p.sk[a])[0] ||
    parent.sk ||
    "gather";
  const spec = jobForSkill(best);
  const d = {
    id: S.nextDyn++,
    name: "Род " + p.name + "а",
    epi: p.name + "а",
    founder: p.name,
    sk: best,
    spec,
    specWeight: 0.4 + rnd() * 0.2,
    rep: Math.round(parent.rep * 0.25) + 8,
    color: DYN_COLORS[(S.nextDyn - 2) % DYN_COLORS.length],
    motto: "«Свой очаг, свой путь»",
    born: Math.floor(S.tick / 4) + 1,
    cadet: true,
    parent: parent.id,
  };
  S.dyn.push(d);
  const move = (q) => {
    q.dyn = d.id;
    q.leftRod = true;
    kidsOf(q.id).forEach(move);
  };
  move(p);
  const sp = spouseOf(p);
  if (sp && sp.alive) {
    sp.dyn = d.id;
    sp.leftRod = true;
  }
  log(
    "rod",
    "🌿",
    `<b>${esc(p.name)}</b> отделяется и основывает <b style="color:${d.color}">${d.name}</b>. Склонность: ${JOBS[spec].i} ${JOBS[spec].n} (${Math.round(d.specWeight * 100)}%), добыча пищи ~20%.`,
  );
  toast(
    `${p.name} ${p.sex === "f" ? "основала" : "основал"} свой род`,
    "ok",
    "🌿",
  );
  SFX.birth();
  D.rod = 1;
  D.people = 1;
}
function getFamilyLineage(person) {
  const parents = person && person.parents ? person.parents : [];
  const grandparents = [];
  for (const pid of parents) {
    const p = byId(pid);
    if (p && p.parents) grandparents.push(...p.parents);
  }
  return { parents, grandparents };
}

function isCloseKin(a, b) {
  if (!a || !b) return false;
  if (a.id === b.id) return true;

  const linA = getFamilyLineage(a);
  const linB = getFamilyLineage(b);

  // 1. АБСОЛЮТНЫЙ ЗАПРЕТ ДЛЯ ВСЕХ ЭПОХ:
  // Прямая линия (родитель-ребёнок, дедушка/бабушка-внук)
  if (linA.parents.includes(b.id) || linB.parents.includes(a.id)) return true;
  if (linA.grandparents.includes(b.id) || linB.grandparents.includes(a.id))
    return true;
  // Родные братья и сёстры (общий родитель)
  if (linA.parents.some((id) => linB.parents.includes(id))) return true;

  const era = typeof S !== "undefined" && S ? S.era || 0 : 0;

  // В Каменном веке, Неолите и Бронзе (эпохи 0–2) племя выживает за счёт кузенов и боковых ветвей
  if (era < 3) return false;

  // 2. АНТИЧНОСТЬ, СРЕДНЕВЕКОВЬЕ И ДАЛЕЕ (эпоха 3+):
  // Табу на брак с дядями и тётями (родитель одного — брат/сестра другого)
  if (linA.parents.some((id) => linB.grandparents.includes(id))) return true;
  if (linB.parents.some((id) => linA.grandparents.includes(id))) return true;

  // 3. ЭРА ГЕНЕТИКИ (эпоха 9+):
  // Осознание вреда инбридинга: кузены избегают брака, если в племени есть не-родственники
  const hasGenetics = typeof has === "function" && has("genetics");
  if (hasGenetics && linA.grandparents.length && linB.grandparents.length) {
    if (linA.grandparents.some((id) => linB.grandparents.includes(id))) {
      // Запрещаем только если есть хоть один альтернативный не-родственный партнёр
      const hasAlternative = alive().some(
        (q) =>
          q.id !== a.id &&
          q.id !== b.id &&
          q.sex !== a.sex &&
          q.spouse == null &&
          age(q) >= 18 &&
          age(q) <= 35 &&
          !linA.grandparents.some((gid) =>
            getFamilyLineage(q).grandparents.includes(gid),
          ),
      );
      if (hasAlternative) return true;
    }
  }

  return false;
}
function heirPresumptive() {
  const r = ruler();
  if (!r) return null;
  const k = kidsOf(r.id).sort((a, b) => age(b) - age(a))[0];
  return k ? k.id : null;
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
  const unlocked = Object.keys(JOBS).filter((j) => jobReady(j).ok);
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
function birthRoll() {
  const r = ruler();
  const needRulerHeir =
    r && r.alive && S.hunger === 0 && kidsOf(r.id).length < 2;
  if (popTotal() >= housingCap() && !needRulerHeir) {
    if (!S.flags.noHouseBirthWarn) {
      S.flags.noHouseBirthWarn = 1;
      log(
        "people",
        "🏠",
        "В поселении нет свободного жилья — дети пока не рождаются.",
      );
    }
    return;
  }
  if (popTotal() < housingCap()) S.flags.noHouseBirthWarn = 0;
  if (!r || !r.alive) return;
  const sp = spouseOf(r);
  if (!sp || !sp.alive) return;
  const mother = r.sex === "f" ? r : sp;
  const ma = age(mother);
  if (ma < 16 || ma > 44) return;
  let p = 0.34;
  if (mother.traits.includes("fertile") || r.traits.includes("fertile"))
    p += 0.15;
  if (foodUnits() > popTotal() * 3) p += 0.08;
  const youngKids = alive().filter((x) => age(x) < 12).length + S.demo.c;
  if (foodUnits() < popTotal() * 2.5) p *= 0.35;
  else if (youngKids >= 2 && foodUnits() < popTotal() * 4) p *= 0.5;
  if (S.diff === "hard") p -= 0.06;
  if (S.flags.heirAdvice) p += 0.06;
  if (has("colonies")) p += 0.05;
  if (chance(p)) {
    const sex = chance(0.5) ? "m" : "f",
      nm = pick(sex === "m" ? NAMES_M : NAMES_F);
    if (alive().length < 26 || kidsOf(r.id).length < 3) {
      const c = newPerson({
        name: nm,
        sex,
        age: 0,
        sk: {},
        parents: [r.id, sp.id],
        dyn: r.dyn != null ? r.dyn : sp.dyn,
      });
      const share = inheritBirth(c, [r, sp]);
      if (chance(0.5) && r.traits.length) c.traits = [pick(r.traits)];
      S.stats.births++;
      log(
        "rod",
        "👶",
        `В роду пополнение: <b>${esc(nm)}</b> (перенято <b>${Math.round(share * 100)}%</b> опыта родителей).`,
      );
      SFX.birth();
      toast(`${nm} — пополнение в роду`, "ok", "👶");
    } else {
      S.demo.c++;
      S.stats.births++;
      log("people", "👶", "В поселении родился ещё один ребёнок.");
    }
    D.rod = 1;
    D.people = 1;
  }
}
function cadetBirths() {
  alive()
    .filter(
      (p) =>
        p.sex === "f" &&
        p.spouse != null &&
        p.id !== S.rulerId &&
        age(p) >= 18 &&
        age(p) <= 42,
    )
    .forEach((m) => {
      if (popTotal() >= housingCap()) return;
      const f = spouseOf(m);
      if (!f || !f.alive || f.id === S.rulerId) return;
      if (foodUnits() < popTotal() * 1.5 || !chance(0.16)) return;
      if (alive().length >= 26) {
        S.demo.c++;
        S.stats.births++;
        return;
      }
      const sex = chance(0.5) ? "m" : "f";
      const c = newPerson({
        name: pick(sex === "m" ? NAMES_M : NAMES_F),
        sex,
        age: 0,
        sk: {},
        parents: [m.id, f.id],
        dyn: m.dyn != null ? m.dyn : f.dyn,
      });
      const share = inheritBirth(c, [m, f]);
      S.stats.births++;
      const d = S.dyn.find((x) => x.id === c.dyn);
      log(
        "rod",
        "👶",
        `${d ? d.name : "Народ"}: ${c.sex === "f" ? "родилась" : "родился"} <b>${esc(c.name)}</b> (наследие ${Math.round(share * 100)}%).`,
      );
      D.rod = 1;
      D.people = 1;
    });
}
function familyYear() {
  const heirId = heirPresumptive();
  const r = ruler();
  if (
    r &&
    r.alive &&
    r.spouse == null &&
    age(r) < 48 &&
    popTotal() <= 3 &&
    alive().length < 26
  ) {
    const sp = newPerson({
      name: pick(r.sex === "m" ? NAMES_F : NAMES_M),
      sex: r.sex === "m" ? "f" : "m",
      age: Math.min(32, Math.max(18, age(r) - 2)),
      sk: { gather: 20 },
      dyn: r.dyn,
    });
    r.spouse = sp.id;
    sp.spouse = r.id;
    log(
      "rod",
      "💞",
      `К угасающему костру прибился путник: <b>${esc(sp.name)}</b> разделяет очаг с правителем — род ещё может возродиться.`,
    );
    D.rod = 1;
    D.people = 1;
  }
  alive()
    .slice()
    .forEach((p) => {
      if (p.id === S.rulerId || p.spouse != null || p.id === heirId) return;
      const a = age(p);
      if (a < 20 || a > 27 || !chance(0.5)) return;
      let sp = alive().find(
        (q) =>
          q.sex !== p.sex &&
          q.spouse == null &&
          q.id !== S.rulerId &&
          q.id !== heirId &&
          age(q) >= 18 &&
          age(q) <= 32 &&
          !isCloseKin(p, q),
      );
      if (!sp) {
        if (alive().length >= 26) return;
        sp = newPerson({
          name: pick(p.sex === "m" ? NAMES_F : NAMES_M),
          sex: p.sex === "m" ? "f" : "m",
          age: 18 + irnd(8),
          sk: { [pick(["gather", "craft", "lore"])]: 20 + irnd(30) },
          dyn: null,
        });
        const nb = S.world.ents.find((e) => e.status !== "wild");
        if (nb) nb.rel = clamp(nb.rel + 3, -100, 100);
      }
      p.spouse = sp.id;
      sp.spouse = p.id;
      if (sp.dyn == null) sp.dyn = p.dyn;
      log(
        "rod",
        "💞",
        `<b>${esc(p.name)}</b> и <b>${esc(sp.name)}</b> создали семью.`,
      );
      if (p.dyn != null && chance(p.traits.includes("ambitious") ? 0.55 : 0.35))
        foundCadet(p);
    });
  cadetBirths();
  alive().forEach((p) => {
    if (p.id === S.rulerId || age(p) < 12 || age(p) >= 70) return;
    if (!p.job) {
      if (age(p) < 16 && !p.jobAsked) {
        p.jobAsked = true;
        if (typeof isAutoOn === "function" && isAutoOn("autoChildJob")) {
          const best = bestJobFor(p);
          p.job = best;
          p.mentorName = null;
          log(
            "people",
            JOBS[best].i,
            `<b>${esc(p.name)}</b> ${p.sex === "f" ? "повзрослела" : "повзрослел"} и по склонностям ${p.sex === "f" ? "выбрала" : "выбрал"} дело: <b>${JOBS[best].n}</b>.`,
          );
        } else {
          p.pendingJobPick = true;
        }
      }
    } else if (!jobReady(p.job).ok && p.job !== "warrior") {
      p.job = bestJobFor(p);
    }
  });
  assignApprentices();
}
function killPerson(p, cause) {
  if (!p.alive) return;
  p.alive = false;
  p.deathCause = cause;
  p.deathTick = S.tick;
  S.stats.deaths++;
  const a = age(p);
  if (p.childApprentice != null) {
    const c = byId(p.childApprentice);
    if (c) {
      c.apprenticeOf = null;
      c.mentorName = null;
    }
    p.childApprentice = null;
  }
  if (p.apprenticeOf != null) {
    const m = byId(p.apprenticeOf);
    if (m && m.childApprentice === p.id) {
      m.childApprentice = null;
      m.apprenticeName = null;
    }
    p.apprenticeOf = null;
    p.mentorName = null;
  }
  if (p.job) {
    const heirs = alive()
      .filter((q) => q.job === p.job && age(q) >= 12)
      .sort((x, y) => jlvl(x, p.job) - jlvl(y, p.job));
    if (heirs.length) {
      const h = heirs[0];
      let got = false;
      for (const sk in p.sk) {
        if (p.sk[sk] >= 36) {
          h.sk[sk] = (h.sk[sk] || 0) + p.sk[sk] * 0.3;
          got = true;
        }
      }
      if (got)
        log(
          "people",
          "🕯️",
          `Перед смертью <b>${esc(p.name)}</b> передаёт ученику <b>${esc(h.name)}</b> треть своего мастерства.`,
        );
    }
  }
  const sp = spouseOf(p);
  if (sp && sp.alive) sp.spouse = null;
  p.spouse = null;
  if (S.flags && S.flags.regent && p.id === S.regentId) {
    log(
      "rod",
      "⚱️",
      `Регент <b>${esc(p.name)}</b> ${cause}. Власть при малолетнем правителе пошатнулась!`,
    );
    const curR = ruler();
    const newRegent = curR ? findBestRegent(curR) : null;
    S.regentId = newRegent ? newRegent.id : null;
    if (newRegent) {
      S.stability = clamp(S.stability - 6, 0, 100);
      log(
        "rod",
        "👑",
        `Новым регентом назначен(а) <b>${esc(newRegent.name)}</b> (${age(newRegent)} лет, ур. ${lvl(newRegent, "rule")}).`,
      );
    } else {
      S.stability = clamp(S.stability - 12, 0, 100);
      log(
        "rod",
        "🔥",
        "Взрослых защитников не осталось — делами заправляет растерянный совет.",
      );
    }
  }
  if (p.dyn != null) {
    const d = S.dyn.find((x) => x.id === p.dyn);
    if (d) d.rep = Math.max(1, d.rep - 2);
  }
  if (p.id === S.rulerId) {
    S.reigns.push({
      name: p.name,
      from: S.reignStart + 1,
      to: Math.floor(S.tick / 4) + 1,
      cause,
    });
    log(
      "rod",
      "⚱️",
      `<b class="bad">${esc(p.name)}</b> ${cause}. Правление (${Math.floor(S.tick / 4) - S.reignStart + 1} г.) завершено.`,
    );
    SFX.death();
    S.succession = { cause };
    save(true);
    openSuccession(cause);
  } else {
    log("people", "⚱️", `<b>${esc(p.name)}</b> ${cause} на ${a}-м году жизни.`);
    if (a < 16) S.stability = clamp(S.stability - 2, 0, 100);
    SFX.death();
  }
  D.rod = 1;
  D.people = 1;
  D.status = 1;
}
function yearlyPeople() {
  alive().forEach((p) => {
    if (p.id === S.rulerId) return;
    const a = age(p);
    let mort = 0.001 * DIFF[S.diff].mort;
    if (a > 48)
      mort +=
        (a - 48) * 0.004 * DIFF[S.diff].mort * Math.max(0.3, 1 - S.era * 0.06);
    if (p.traits.includes("tough")) mort *= 0.7;
    if (p.traits.includes("frail")) mort *= 1.4;
    if (has("genetics")) mort *= 0.8;
    if (has("medicine")) mort *= 0.85;
    if (p.health <= 0) {
      killPerson(p, p.sex === "f" ? "умерла от болезни" : "умер от болезни");
      return;
    }
    if (chance(mort)) {
      killPerson(
        p,
        p.sex === "f"
          ? a > 58
            ? "ушла к предкам от старости"
            : "скончалась от болезни"
          : a > 58
            ? "ушёл к предкам от старости"
            : "скончался от болезни",
      );
      return;
    }
    if (
      a < 5 &&
      S.era < 2 &&
      chance(0.05 * DIFF[S.diff].mort * Math.max(0.2, 1 - S.era * 0.4))
    )
      killPerson(
        p,
        p.sex === "f"
          ? "не пережила детской хвори"
          : "не пережил детской хвори",
      );
  });
  const prevC = S.demo.c,
    prevA = S.demo.a,
    prevE = S.demo.e;
  birthRoll();
  familyYear();
  const secure = foodUnits() > popTotal() * 2;
  const growth = (secure ? 0.036 : 0.006) + (has("colonies") ? 0.012 : 0);
  const probRound = (x) => Math.floor(x) + (chance(x % 1) ? 1 : 0);
  const up = Math.min(prevC, probRound(prevC / 14));
  const old = Math.min(prevA, probRound(prevA / 48));
  const elderDead = Math.min(prevE, probRound(prevE / 13));
  const freeRooms = Math.max(0, housingCap() - (popTotal() - elderDead));
  const bornDemo = Math.min(freeRooms, probRound(prevA * growth));
  if (bornDemo > 0) {
    S.demo.c += bornDemo;
    S.stats.births += bornDemo;
  }
  S.demo.c = Math.max(0, S.demo.c - up);
  S.demo.a = Math.max(0, S.demo.a + up - old);
  S.demo.e = Math.max(0, S.demo.e + old - elderDead);
  let starve = 0;
  if (S.hunger > 1) {
    starve = Math.min(S.demo.a, 1 + irnd(2));
    S.demo.a -= starve;
  }
  const dead = elderDead + starve;
  if (dead > 0) {
    S.stats.deaths += dead;
    if (starve > 0)
      log("people", "💀", `Голод унёс жизни людей (${starve} чел.).`);
  }
  let ab = S.demo.a;
  for (const j in S.jobs) {
    const take = Math.min(S.jobs[j], ab);
    S.jobs[j] = take;
    ab -= take;
  }
}

function findBestRegent(child) {
  const adults = alive().filter((p) => p.id !== child.id && age(p) >= 16);
  if (!adults.length) return null;
  if (child.parents && child.parents.length) {
    const parent = adults.find((p) => child.parents.includes(p.id));
    if (parent) return parent;
  }
  if (child.dyn != null) {
    const dynAdults = adults.filter((p) => p.dyn === child.dyn);
    if (dynAdults.length) {
      return dynAdults.sort(
        (a, b) => lvl(b, "rule") * 2 + age(b) - (lvl(a, "rule") * 2 + age(a)),
      )[0];
    }
  }
  return adults.sort(
    (a, b) => lvl(b, "rule") * 2 + age(b) - (lvl(a, "rule") * 2 + age(a)),
  )[0];
}

function heirCandidates() {
  const r = byId(S.rulerId);
  if (!r) return [];
  const pool =
    r.dyn != null
      ? alive().filter((p) => p.dyn === r.dyn && p.id !== r.id)
      : kidsOf(r.id);
  const des = S.flags && S.flags.designatedHeir;
  return pool.sort((a, b) => {
    if (des != null) {
      if (a.id === des) return -1;
      if (b.id === des) return 1;
    }
    const aa = age(a) >= 16 ? 1 : 0,
      bb = age(b) >= 16 ? 1 : 0;
    if (aa !== bb) return bb - aa;
    return lvl(b, "rule") * 2 + age(b) - (lvl(a, "rule") * 2 + age(a));
  });
}
function crown(p, fromDyn) {
  if (!p || !p.alive) {
    if (S && S.succession) openSuccession(S.succession.cause || "трон пуст");
    return;
  }
  const rightful = !fromDyn ? heirCandidates()[0] : null;
  const desId = S.flags && S.flags.designatedHeir;
  const bypassed = !!(rightful && p.id !== rightful.id);
  const desBypass = !!(bypassed && desId != null && rightful.id === desId);

  S.rulerId = p.id;
  p.job = null;
  p.mentorName = null;
  S.reignStart = Math.floor(S.tick / 4);
  S.succession = null;
  if (!S.flags) S.flags = {};
  S.flags.designatedHeir = null;
  if (fromDyn) S.stats.generations++;
  const a = age(p);
  S.flags.regent = a < 16;

  if (a < 16) {
    const regent = findBestRegent(p);
    S.regentId = regent ? regent.id : null;
    S.stability = clamp(S.stability + (regent ? -5 : -10), 0, 100);
    log(
      "rod",
      "👑",
      `<b>${esc(p.name)}</b> принимает костёр власти в возрасте ${a} лет. Регентом ${regent ? `становится <b>${esc(regent.name)}</b> (${age(regent)} лет, правление ур. ${lvl(regent, "rule")})` : "выступает совет старейшин"}.`,
    );
  } else {
    S.regentId = null;
    if (!bypassed) S.stability = clamp(S.stability + 5, 0, 100);
    log(
      "rod",
      "👑",
      `<b>${esc(p.name)}</b> принимает костёр власти. ${fromDyn ? "На трон восходит представитель другого рода." : bypassed ? "Трон занят в обход законного преемника." : "Род избирает законного преемника."}`,
    );
  }

  if (bypassed) {
    const stabLoss = desBypass ? 25 : 20;
    const repLoss = desBypass ? 20 : 15;
    S.stability = clamp(S.stability - stabLoss, 0, 100);
    S.unrest = Math.min(3, (S.unrest || 0) + 1);
    S.flags.usurpUntil = S.tick + 16;
    const rd = rulingDyn();
    if (rd) rd.rep = Math.max(0, rd.rep - repLoss);
    if (rightful.traits && !rightful.traits.includes("wrath"))
      rightful.traits.push("wrath");
    if (S.world && Array.isArray(S.world.ents)) {
      S.world.ents.forEach((e) => {
        if (["vassal", "conquered"].includes(e.status))
          e.rel = clamp(e.rel - 8, -100, 100);
      });
    }
    log(
      "rod",
      "⚔️",
      `<b class="bad">Смута престола!</b> Выбор в обход <b>${esc(rightful.name)}</b>: −${stabLoss} ⚖️, −${repLoss} репутации, −15% добычи на 4 года.`,
    );
  } else {
    S.flags.usurpUntil = 0;
  }

  toast(
    `Правит ${p.name}${bypassed ? " (смута!)" : a < 16 ? " (регентство)" : ""}`,
    bypassed ? "warn" : "ok",
    "👑",
  );
  SFX.win();
  closeModal();
  markAll();
  renderAll();
  save(true);
}
/* === БЕЗОПАСНЫЙ ЭКСПОРТ ДЛЯ VITEST (в браузере module не определён, блок пропускается) === */
/* === НЕ УДАЛЯТЬ, НУЖНО ДЛЯ ТЕСТИРОВАНИЯ === */
if (typeof module !== "undefined" && module.exports) {
  Object.assign(globalThis, {
    newPerson,
    inheritBirth,
    jobForSkill,
    foundDynasty,
    foundCadet,
    isCloseKin,
    heirPresumptive,
    autoJobFor,
    assignApprentices,
    mentorPass,
    birthRoll,
    cadetBirths,
    familyYear,
    killPerson,
    yearlyPeople,
    heirCandidates,
    crown,
    jobExp,
    rankJobsFor,
    bestJobFor,
  });
  module.exports = {
    newPerson,
    inheritBirth,
    jobForSkill,
    isCloseKin,
    heirPresumptive,
    autoJobFor,
    heirCandidates,
    jobExp,
    rankJobsFor,
    bestJobFor,
  };
}
