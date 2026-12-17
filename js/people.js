"use strict";
/* ============================ ЛЮДИ И РОДА ============================ */
function newPerson(o) {
  const p = {
    id: S.nextId++,
    name:
      typeof sanitizeName === "function"
        ? sanitizeName(o.name, 24) || "Путник"
        : o.name,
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
    fert:
      o.fert != null
        ? o.fert
        : S.tick === 0
          ? 1
          : chance(0.05)
            ? 0.4
            : +(0.8 + rnd() * 0.4).toFixed(2),
  };
  if (p.traits.length === 0) {
    p.traits.push(pick(Object.keys(TRAITS)));
    if (chance(0.3)) {
      const t = pick(Object.keys(TRAITS));
      if (!p.traits.includes(t)) p.traits.push(t);
    }
  }
  S.people.push(p);
  if (typeof invalidateDynIndex === "function") invalidateDynIndex();
  return p;
}
function inheritBirth(child, parents) {
  const base = has("genetics") ? 0.62 : 0.48,
    span = 0.12;
  const share = base + rnd() * span;
  child.inheritShare = share;
  child.apt = {};
  const validParents = (parents || []).filter(Boolean);
  if (!validParents.length) return share;

  const allSkills = new Set();
  validParents.forEach((par) => {
    if (par && par.sk) Object.keys(par.sk).forEach((sk) => allSkills.add(sk));
  });

  allSkills.forEach((sk) => {
    let maxVal = 0;
    validParents.forEach((par) => {
      if (par && par.sk && par.sk[sk] > maxVal) maxVal = par.sk[sk];
    });
    if (maxVal > 0) {
      child.apt[sk] = maxVal * share;
    }
  });
  return share;
}

function growChildAptitude() {
  alive().forEach((p) => {
    if (!p.apt) return;
    const a = age(p);
    if (a < 6) return;
    const keys = Object.keys(p.apt);
    if (!keys.length) {
      delete p.apt;
      return;
    }
    const remYears = Math.max(1, 16 - a);
    keys.forEach((sk) => {
      const rem = p.apt[sk] || 0;
      if (rem <= 0) {
        delete p.apt[sk];
        return;
      }
      const step = a >= 16 ? rem : rem / remYears;
      p.sk[sk] = (p.sk[sk] || 0) + step;
      p.apt[sk] = rem - step;
      if (p.apt[sk] <= 0.01) delete p.apt[sk];
    });
    if (!Object.keys(p.apt).length) delete p.apt;
  });
}
function foundDynasty(p, sk) {
  if (typeof livingDynasties === "function" && livingDynasties().length >= 40)
    return;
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
    alive: true,
    demo: { a: 0, c: 0, e: 0 },
    jobs: {},
    skillPool: {},
    relToRuler: 0,
    lent: { ruler: 0 },
    strategy: "balanced",
    taxRate: 0,
  };
  S.dyn.push(d);
  if (typeof invalidateDynIndex === "function") invalidateDynIndex();
  const mark = (q) => {
    q.dyn = d.id;
    kidsOf(q.id).forEach(mark);
  };
  mark(p);
  const sp = spouseOf(p);
  if (sp && sp.alive) sp.dyn = d.id;
  const rNow = ruler();
  if (rNow && rNow.dyn === d.id) {
    d.demo = {
      a: (S.demo && S.demo.a) || 0,
      c: (S.demo && S.demo.c) || 0,
      e: (S.demo && S.demo.e) || 0,
    };
    S.demo = d.demo;
  } else if (S.demo && S.demo.a >= 6) {
    S.demo.a -= 2;
    d.demo.a += 2;
    if (typeof capJobsToAdults === "function") capJobsToAdults();
  }
  log(
    "rod",
    "🏛️",
    `<b>${esc(p.name)}</b> достигает мастерства «${SKILLS[sk][0]}». Основан <b style="color:${d.color}">${esc(d.name)}</b>. ${esc(d.motto)}`,
  );
  toast(`Основан ${d.name}!`, "ok", "🏛️");
  SFX.win();
  D.rod = 1;
  D.people = 1;
}
function foundCadet(p, forcedSk = null) {
  const livingCnt =
    typeof livingDynasties === "function"
      ? livingDynasties().length
      : S.dyn.length;
  if (livingCnt >= 40) return;
  const parent = S.dyn.find((d) => d.id === p.dyn);
  if (!parent) return;
  const minSize = livingCnt < 4 ? 4 : 6;
  if (
    typeof namedByDyn === "function" &&
    namedByDyn(parent.id).length < minSize
  )
    return;
  const best =
    forcedSk ||
    Object.keys(p.sk).sort((a, b) => p.sk[b] - p.sk[a])[0] ||
    parent.sk ||
    "gather";
  const spec = p.job && JOBS[p.job] && !forcedSk ? p.job : jobForSkill(best);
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
    alive: true,
    demo: { a: 0, c: 0, e: 0 },
    jobs: {},
    skillPool: {},
    relToRuler: 0,
    lent: { ruler: 0 },
    strategy: "balanced",
    taxRate: 0,
  };
  S.dyn.push(d);
  if (typeof invalidateDynIndex === "function") invalidateDynIndex();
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
  if (parent.demo && parent.demo.a >= 4) {
    const takeA = Math.max(1, Math.floor(parent.demo.a * 0.15));
    const takeC = Math.floor((parent.demo.c || 0) * 0.15);
    parent.demo.a -= takeA;
    parent.demo.c = Math.max(0, (parent.demo.c || 0) - takeC);
    d.demo.a += takeA;
    d.demo.c += takeC;
    if (typeof capJobsToAdults === "function") capJobsToAdults();
  }
  log(
    "rod",
    "🌿",
    `<b>${esc(p.name)}</b> отделяется и основывает <b style="color:${d.color}">${esc(d.name)}</b>. Склонность: ${JOBS[spec].i} ${JOBS[spec].n} (${Math.round(d.specWeight * 100)}%), добыча пищи ~20%.`,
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
  const h = heirCandidates()[0];
  return h ? h.id : null;
}
function personFertility(p) {
  if (!p || !p.alive) return 0;
  const a = age(p);
  if (a < 16) return 0;
  const techBonusY = (has("medicine") ? 2 : 0) + (has("genetics") ? 4 : 0);

  let ageMult = 0;
  if (p.sex === "f") {
    const maxA = 45 + techBonusY;
    if (a > maxA) return 0;
    if (a < 18) ageMult = 0.75;
    else if (a <= 30) ageMult = 1;
    else if (a <= 38) ageMult = 1 - (a - 30) * 0.056;
    else
      ageMult = Math.max(
        0.08,
        0.52 - ((a - 38) / Math.max(1, maxA - 38)) * 0.44,
      );
  } else {
    const maxA = 62 + techBonusY;
    if (a > maxA) return 0;
    if (a < 18) ageMult = 0.85;
    else if (a <= 40) ageMult = 1;
    else if (a <= 55) ageMult = 1 - (a - 40) * 0.036;
    else
      ageMult = Math.max(
        0.06,
        0.44 - ((a - 55) / Math.max(1, maxA - 55)) * 0.38,
      );
  }

  let m = ageMult * (p.fert != null ? p.fert : 1);
  if (p.traits) {
    if (p.traits.includes("fertile")) m *= 1.4;
    if (p.traits.includes("tough")) m *= 1.1;
    if (p.traits.includes("frail")) m *= 0.8;
    if (p.traits.includes("ascetic")) m *= 0.85;
  }
  if (p.health < 60) m *= clamp(p.health / 60, 0.15, 1);
  if (has("medicine")) m *= 1.05;
  if (has("genetics")) m *= 1.1;
  return Math.max(0, m);
}

function coupleFertility(a, b) {
  if (!a || !b || !a.alive || !b.alive) return 0;
  return personFertility(a) * personFertility(b);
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
  const cf = coupleFertility(r, sp);
  if (cf <= 0) return;
  let p = 0.34 * cf;
  if (foodUnits() > popTotal() * 3) p += 0.08;
  const youngKids = alive().filter((x) => age(x) < 12).length + S.demo.c;
  if (foodUnits() < popTotal() * 2.5) p *= 0.35;
  else if (youngKids >= 2 && foodUnits() < popTotal() * 4) p *= 0.5;
  if (S.diff === "hard") p -= 0.06;
  if (S.flags.heirAdvice) p += 0.06;
  if (has("colonies")) p += 0.05;
  if (typeof stabilityState === "function") p *= stabilityState().birth;
  if (chance(p)) {
    const sex = chance(0.5) ? "m" : "f",
      nm = pick(sex === "m" ? NAMES_M : NAMES_F);
    const rDynId = r.dyn != null ? r.dyn : null;
    const canNamed =
      typeof canAddNamedToDyn === "function"
        ? canAddNamedToDyn(rDynId, kidsOf(r.id).length < 3 ? 2 : 0) ||
          kidsOf(r.id).length < 3
        : alive().length < 26 || kidsOf(r.id).length < 3;
    if (canNamed) {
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
        `У <b>${esc(r.name)}</b> и <b>${esc(sp.name)}</b> ${sex === "f" ? "родилась дочь" : "родился сын"} <b>${esc(nm)}</b> (задаток <b>${Math.round(share * 100)}%</b>).`,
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
        p.sex === "f" && p.spouse != null && p.id !== S.rulerId && age(p) >= 18,
    )
    .forEach((m) => {
      if (popTotal() >= housingCap()) return;
      const f = spouseOf(m);
      if (!f || !f.alive || f.id === S.rulerId) return;
      const cf = coupleFertility(m, f);
      if (cf <= 0) return;
      const dynId = m.dyn != null ? m.dyn : f.dyn != null ? f.dyn : null;
      const smallDyn =
        dynId != null &&
        typeof namedByDyn === "function" &&
        namedByDyn(dynId).length < 4;
      const bChance = (smallDyn ? 0.28 : 0.16) * cf;
      if (foodUnits() < popTotal() * 1.5 || !chance(bChance)) return;
      const canNamed =
        typeof canAddNamedToDyn === "function"
          ? canAddNamedToDyn(dynId)
          : alive().length < 26;
      if (!canNamed) {
        const tgtDyn =
          dynId != null && typeof dynById === "function"
            ? dynById(dynId)
            : null;
        if (tgtDyn && tgtDyn.demo) tgtDyn.demo.c++;
        else S.demo.c++;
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
        `${d ? esc(d.name) : "Народ"}: у <b>${esc(m.name)}</b> и <b>${esc(f.name)}</b> ${c.sex === "f" ? "родилась дочь" : "родился сын"} <b>${esc(c.name)}</b> (задаток ${Math.round(share * 100)}%).`,
      );
      D.rod = 1;
      D.people = 1;
    });
}
function tryRescueLonelyRuler() {
  const r = ruler();
  if (!r || !r.alive || r.spouse != null || personFertility(r) <= 0) return;
  const rDyn = r.dyn != null ? r.dyn : null;
  const canNamed =
    typeof canAddNamedToDyn === "function"
      ? canAddNamedToDyn(rDyn, 2)
      : alive().length < 26;
  if (!canNamed) return;

  const dynMems = alive().filter((p) =>
    rDyn != null ? p.dyn === rDyn : p.dyn == null,
  );
  const hasFertilePair = dynMems.some((p) => {
    const sp = spouseOf(p);
    return sp && sp.alive && coupleFertility(p, sp) > 0;
  });
  const hasYoungHeir = dynMems.some((p) => p.id !== r.id && age(p) < 16);
  const a = age(r);
  const urgentBottom = popTotal() <= 3 && a >= 18;
  const lateCrisis = a >= 36 && !hasFertilePair && !hasYoungHeir;

  if (urgentBottom || lateCrisis) {
    const sp = newPerson({
      name: pick(r.sex === "m" ? NAMES_F : NAMES_M),
      sex: r.sex === "m" ? "f" : "m",
      age: Math.min(32, Math.max(18, a - 2)),
      sk: { gather: 20 },
      dyn: r.dyn,
    });
    r.spouse = sp.id;
    r.awaitingSpouse = false;
    sp.spouse = r.id;
    log(
      "rod",
      "💞",
      `К угасающему костру прибился путник: <b>${esc(sp.name)}</b> разделяет очаг с правителем — род ещё может возродиться.`,
    );
    D.rod = 1;
    D.people = 1;
  }
}

function completeAdultMarriage(p, sp, origin, heirId) {
  p.awaitingSpouse = false;
  sp.awaitingSpouse = false;
  p.spouse = sp.id;
  sp.spouse = p.id;
  if (sp.dyn == null) sp.dyn = p.dyn;
  const rdM = rulingDyn();
  if (rdM && p.dyn != null && sp.dyn != null && p.dyn !== sp.dyn) {
    const otherId =
      p.dyn === rdM.id ? sp.dyn : sp.dyn === rdM.id ? p.dyn : null;
    if (otherId != null) {
      const od = S.dyn.find((x) => x.id === otherId);
      if (od) od.relToRuler = clamp((od.relToRuler || 0) + 10, -100, 100);
    }
  }
  log(
    "rod",
    "💞",
    `<b>${esc(p.name)}</b> и <b>${esc(sp.name)}</b>${origin ? ` (из земель «${esc(origin.name)}»)` : ""} создали семью.`,
  );
  const dynCount =
    typeof namedByDyn === "function" ? namedByDyn(p.dyn).length : 0;
  const livingCnt =
    typeof livingDynasties === "function"
      ? livingDynasties().length
      : S.dyn.length;
  const minSize = livingCnt < 4 ? 4 : 6;
  const baseSplit = livingCnt < 4 ? 0.45 : 0.18;
  const ambSplit = livingCnt < 4 ? 0.65 : 0.35;
  if (
    p.id !== heirId &&
    p.dyn != null &&
    dynCount >= minSize &&
    chance(p.traits.includes("ambitious") ? ambSplit : baseSplit)
  )
    foundCadet(p);
}

function createOutsideSpouseFor(p) {
  const nbPool =
    S.world && Array.isArray(S.world.ents)
      ? S.world.ents.filter(
          (e) =>
            e.status !== "wild" &&
            e.status !== "war" &&
            e.rel >= -20 &&
            (e.race == null || e.race === "люди"),
        )
      : [];
  const origin = nbPool.length ? pick(nbPool) : null;
  const sp = newPerson({
    name: pick(p.sex === "m" ? NAMES_F : NAMES_M),
    sex: p.sex === "m" ? "f" : "m",
    age: 18 + irnd(8),
    sk: { [pick(["gather", "craft", "lore"])]: 20 + irnd(30) },
    dyn: null,
  });
  if (origin) origin.rel = clamp(origin.rel + 3, -100, 100);
  return { sp, origin };
}

function tryFormAdultMarriages(heirId) {
  alive()
    .slice()
    .forEach((p) => {
      if (p.id === S.rulerId || p.spouse != null) return;
      const a = age(p);
      if (a < 18 || a > 40 || !chance(0.55)) return;
      let sp = alive().find(
        (q) =>
          q.sex !== p.sex &&
          q.spouse == null &&
          q.id !== S.rulerId &&
          q.id !== heirId &&
          age(q) >= 18 &&
          age(q) <= 40 &&
          !isCloseKin(p, q),
      );
      let origin = null;
      if (!sp) {
        const dynId = p.dyn != null ? p.dyn : null;
        const canNamed =
          typeof canAddNamedToDyn === "function"
            ? canAddNamedToDyn(dynId)
            : alive().length < 26;
        if (!canNamed) return;
        if (popTotal() >= housingCap()) {
          p.awaitingSpouse = true;
          return;
        }
        ({ sp, origin } = createOutsideSpouseFor(p));
      }
      completeAdultMarriage(p, sp, origin, heirId);
    });
}

function marriageCandidatesFor(p) {
  if (!p || !p.alive || p.spouse != null) return [];
  return alive()
    .filter(
      (q) =>
        q.id !== p.id &&
        q.sex !== p.sex &&
        q.spouse == null &&
        age(q) >= 16 &&
        age(q) <= 55 &&
        !isCloseKin(p, q),
    )
    .sort((a, b) => Math.abs(age(a) - age(p)) - Math.abs(age(b) - age(p)));
}

function marryWithLocal(p, cand) {
  if (!p || !p.alive || !cand || !cand.alive)
    return { ok: false, why: "Житель не найден" };
  /* Сватать можно только «своих» (правящий род и безродные) — иначе
   * игрок устраивает браки чужих людей за свой счёт. */
  if (!isPlayerControlled(p))
    return { ok: false, why: "Сватовство доступно только для своего рода" };
  if (p.spouse != null) return { ok: false, why: `${p.name} уже в браке` };
  if (cand.spouse != null)
    return { ok: false, why: `${cand.name} уже в браке` };
  if (p.sex === cand.sex)
    return { ok: false, why: "Нужен партнёр противоположного пола" };
  if (age(p) < 16 || age(cand) < 16)
    return { ok: false, why: "Для брака нужно достичь 16 лет" };
  if (isCloseKin(p, cand)) return { ok: false, why: "Слишком близкое родство" };

  p.spouse = cand.id;
  cand.spouse = p.id;

  let note = "";
  if (p.dyn != null && cand.dyn == null) {
    cand.dyn = p.dyn;
    const d = S.dyn.find((x) => x.id === p.dyn);
    if (d) note = ` (${esc(cand.name)} входит в ${esc(d.name)})`;
  } else if (p.dyn == null && cand.dyn != null) {
    p.dyn = cand.dyn;
    const d = S.dyn.find((x) => x.id === cand.dyn);
    if (d) note = ` (${esc(p.name)} входит в ${esc(d.name)})`;
  } else if (p.dyn != null && cand.dyn != null && p.dyn !== cand.dyn) {
    const d1 = S.dyn.find((x) => x.id === p.dyn);
    const d2 = S.dyn.find((x) => x.id === cand.dyn);
    if (d1) d1.rep = clamp(d1.rep + 3, 0, 200);
    if (d2) d2.rep = clamp(d2.rep + 3, 0, 200);
    const rd = rulingDyn();
    if (rd && (rd.id === p.dyn || rd.id === cand.dyn)) {
      const other = rd.id === p.dyn ? d2 : d1;
      if (other) {
        other.relToRuler = clamp((other.relToRuler || 0) + 15, -100, 100);
        note = " (союз родов: +3 репутации, +15 к отношениям)";
      }
    } else {
      note = " (союз родов: +3 репутации)";
    }
  }

  log(
    "rod",
    "💞",
    `Свадьба в поселении: <b>${esc(p.name)}</b> и <b>${esc(cand.name)}</b> создали семью${note}.`,
  );
  SFX.birth();
  return { ok: true };
}

function marryWithOutside(p) {
  if (!p || !p.alive) return { ok: false, why: "Житель не найден" };
  if (!isPlayerControlled(p))
    return { ok: false, why: "Сватовство доступно только для своего рода" };
  if (p.spouse != null) return { ok: false, why: `${p.name} уже в браке` };
  if (age(p) < 16) return { ok: false, why: "Для брака нужно достичь 16 лет" };
  const pDyn = p.dyn != null ? p.dyn : null;
  const canNamed =
    typeof canAddNamedToDyn === "function"
      ? canAddNamedToDyn(pDyn, p.id === S.rulerId ? 2 : 0)
      : alive().length < (p.id === S.rulerId ? 28 : 26);
  if (!canNamed)
    return {
      ok: false,
      why: "В роду достигнут предел именных (26) — выберите пару среди своих",
    };
  if (
    S.flags &&
    S.flags.lastOutsideMarryTick != null &&
    S.tick - S.flags.lastOutsideMarryTick < 4
  ) {
    const left = 4 - (S.tick - S.flags.lastOutsideMarryTick);
    return {
      ok: false,
      why: `Дальних сватов можно звать раз в год (через ${left} сез.)`,
    };
  }
  const cost = 12 + S.stage * 5;
  if (foodUnits() + 1e-6 < cost)
    return { ok: false, why: `Для свадебного пира требуется ${cost} ед. пищи` };

  removeFood(cost);
  if (!S.flags) S.flags = {};
  S.flags.lastOutsideMarryTick = S.tick;

  const nm = pick(p.sex === "m" ? NAMES_F : NAMES_M);
  const sp = newPerson({
    name: nm,
    sex: p.sex === "m" ? "f" : "m",
    age: clamp(age(p) - 2 + irnd(5), 18, 36),
    sk: { [pick(["gather", "craft", "lore"])]: 24 + irnd(26) },
    dyn: p.dyn,
  });
  p.spouse = sp.id;
  sp.spouse = p.id;
  log(
    "rod",
    "💞",
    `На пир у костра прибыл(а) <b>${esc(nm)}</b> и вступил(а) в брак с <b>${esc(p.name)}</b> (−${cost} ед. пищи).`,
  );
  SFX.birth();
  return { ok: true };
}

/* Ждёт ли персонаж окна выбора дела «Время выбрать дело»:
 * подросток 12-15 лет без профессии, которого ещё не спрашивали, и
 * который «свой» по семье — из правящего рода/безродный, либо ребёнок
 * смешанной семьи (хотя бы один родитель — из рода игрока).
 * Чисто чужеродные подростки окном не заваливаем: их род решает сам
 * (но с записью в летопись — см. autoWorkersTick / assignMissingJobs). */
function awaitsChildWindow(p) {
  if (!p || !p.alive || p.job || p.jobAsked) return false;
  const a = age(p);
  if (a < 12 || a >= 16) return false;
  if (typeof isPlayerControlled === "function" && isPlayerControlled(p))
    return true;
  const rd = typeof rulingDyn === "function" ? rulingDyn() : null;
  const rdId = rd ? rd.id : null;
  return (p.parents || []).some((id) => {
    const q = typeof byId === "function" ? byId(id) : null;
    if (!q) return false;
    const qd = q.dyn != null ? q.dyn : null;
    return rdId == null ? qd == null : qd === rdId || qd == null;
  });
}

function assignMissingJobs() {
  alive().forEach((p) => {
    if (p.id === S.rulerId || age(p) < 12 || age(p) >= 70) return;
    /* Окно выбора дела (или автовыбор) получают подростки 12-15 лет
     * СЕМЬИ игрока: свой род, безродные и дети смешанных браков
     * (см. awaitsChildWindow). Раньше дети смешанных семей его не
     * видели и молча получали случайную профессию — так игрок
     * обнаруживал именных на никем не назначенных делах. Чисто
     * чужими (и подростками, и взрослыми) распоряжается их род. */
    const foreign =
      typeof isPlayerControlled === "function" && !isPlayerControlled(p);
    const canKeepCur =
      p.job &&
      (typeof canPersonKeepJob === "function"
        ? canPersonKeepJob(p, p.job)
        : typeof canPersonTakeJob === "function"
          ? canPersonTakeJob(p, p.job)
          : jobReady(p.job).ok);
    if (!p.job) {
      if (
        (typeof awaitsChildWindow === "function"
          ? awaitsChildWindow(p)
          : age(p) < 16 && !p.jobAsked) &&
        !p.jobAsked
      ) {
        p.jobAsked = true;
        if (typeof isAutoOn === "function" && isAutoOn("autoChildJob")) {
          const best = bestJobFor(p);
          p.job = best;
          p.mentorName = null;
          const d = p.dyn != null ? S.dyn.find((x) => x.id === p.dyn) : null;
          log(
            "people",
            JOBS[best].i,
            `<b>${esc(p.name)}</b>${d ? ` (${esc(d.name)})` : ""} ${p.sex === "f" ? "повзрослела" : "повзрослел"} и по склонностям ${p.sex === "f" ? "выбрала" : "выбрал"} дело: <b>${JOBS[best].n}</b>.`,
          );
        } else {
          p.pendingJobPick = false;
          if (typeof enqueueDecision === "function") {
            enqueueDecision("childGrown", { pid: p.id });
          } else {
            p.pendingJobPick = true;
          }
        }
      } else if (foreign) {
        /* Чисто чужой род (не смешанная семья игрока): подростка и
         взрослого направляет его род — молча больше не бывает. */
        const best = bestJobFor(p);
        p.job = best;
        p.jobAsked = true;
        p.mentorName = null;
        const d = p.dyn != null ? S.dyn.find((x) => x.id === p.dyn) : null;
        log(
          "people",
          JOBS[best].i,
          `<b>${esc(p.name)}</b>${d ? ` (${esc(d.name)})` : ""} — род направляет на дело: <b>${JOBS[best].n}</b>.`,
        );
      }
    } else if (!canKeepCur && p.job !== "warrior") {
      /* Профессия закрылась НАВСЕГДА (уход эпохи, потеря разблокировки;
       * временную нехватку леса/рыбы/дичи отсеял canPersonKeepJob).
       * Раньше всех молча перекидывало на bestJobFor — теперь чужих
       * перераспределяет их род, а свои получают сброс с уведомлением;
       * подростку окно выбора покажут снова. */
      if (foreign) {
        p.job = bestJobFor(p);
      } else {
        log(
          "people",
          "💤",
          `Дело «${JOBS[p.job].n}» закрыто: <b>${esc(p.name)}</b> ждёт нового назначения.`,
        );
        p.job = null;
        if (age(p) < 16) p.jobAsked = false;
      }
    }
  });
}

function familyYear() {
  const heirId = heirPresumptive();
  tryRescueLonelyRuler();
  tryFormAdultMarriages(heirId);
  cadetBirths();
  assignMissingJobs();
  assignApprentices();
}
function detachMentorshipOnDeath(p) {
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
}

function killPerson(p, cause) {
  if (!p.alive) return;
  const spBefore = spouseOf(p);
  const rBefore = ruler();
  const wasRulerSpouse = !!(spBefore && rBefore && spBefore.id === rBefore.id);
  const wasRulerKid = !!(
    rBefore &&
    p.parents &&
    p.parents.includes(rBefore.id)
  );
  const wasRegent = !!(S.flags && S.flags.regent && p.id === S.regentId);
  const curHeir =
    typeof heirCandidates === "function" ? heirCandidates()[0] : null;
  const wasHeir = !!(curHeir && curHeir.id === p.id);

  p.alive = false;
  p.deathCause = cause;
  p.deathTick = S.tick;
  S.stats.deaths++;
  if (typeof invalidateDynIndex === "function") invalidateDynIndex();
  const a = age(p);
  const apprenticeId = p.childApprentice;
  const apprentice = apprenticeId ? byId(apprenticeId) : null;
  let h = apprentice && apprentice.alive ? apprentice : null;
  if (!h && p.job) {
    const colleagues = alive()
      .filter((q) => q.id !== p.id && q.job === p.job && age(q) >= 12)
      .sort((x, y) => jlvl(y, p.job) - jlvl(x, p.job));
    if (colleagues.length) h = colleagues[0];
  }
  if (h) {
    let got = false;
    for (const sk in p.sk) {
      if (p.sk[sk] >= 36) {
        h.sk[sk] = (h.sk[sk] || 0) + p.sk[sk] * 0.3;
        got = true;
      }
    }
    if (got) {
      const roleStr =
        h.id === apprenticeId ? "ученику" : "старшему подмастерью";
      log(
        "people",
        "🕯️",
        `Перед смертью <b>${esc(p.name)}</b> передаёт ${roleStr} <b>${esc(h.name)}</b> треть своего мастерства.`,
      );
    }
  }
  detachMentorshipOnDeath(p);
  if (spBefore && spBefore.alive) spBefore.spouse = null;
  p.spouse = null;
  if (wasRegent) {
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
    /* Престолонаследие без кандидатов — конец игры на уровне логики.
     * Раньше это решение жило только в modals.js (openSuccession),
     * и headless-прогоны (тесты, симуляции без UI) зависали в
     * S.succession навсегда. Теперь: наследников и живых родов нет —
     * игра завершается сразу же, как показал бы игроку модальный экран. */
    const heirs = typeof heirCandidates === "function" ? heirCandidates() : [];
    const dynHasAlive = Array.isArray(S.dyn)
      ? S.dyn.some(
          (d) => d && d.alive !== false && alive().some((q) => q.dyn === d.id),
        )
      : false;
    if (!heirs.length && !dynHasAlive) {
      gameOverFn("Род прервался, и никто не оказался достоин костра власти.");
      return;
    }
    S.succession = { cause };
    save(true);
    openSuccession(cause);
  } else {
    if (wasRulerSpouse) {
      log(
        "rod",
        "💔",
        `<b class="bad">Утрата в роду:</b> супруг(а) правителя <b>${esc(p.name)}</b> ${cause} на ${a}-м году жизни.`,
      );
    } else if (wasRulerKid || wasHeir) {
      log(
        "rod",
        "⚱️",
        `<b>${wasRulerKid ? "Дитя правителя" : "Наследник рода"} ${esc(p.name)}</b> ${cause} на ${a}-м году жизни.`,
      );
    } else {
      log(
        "people",
        "⚱️",
        `<b>${esc(p.name)}</b> ${cause} на ${a}-м году жизни.`,
      );
    }
    if (a < 16) S.stability = clamp(S.stability - 2, 0, 100);
    SFX.death();

    const pMode =
      typeof getPref === "function" ? getPref("pauseDeath") : "family";
    if (wasRulerSpouse || wasRulerKid || wasHeir || wasRegent) {
      const msg = wasRulerSpouse
        ? `умер(ла) супруг(а) правителя (${p.name})`
        : wasRegent
          ? `умер(ла) регент (${p.name})`
          : wasRulerKid
            ? `умер(ла) ребёнок правителя (${p.name})`
            : `умер(ла) наследник рода (${p.name})`;
      if (pMode === "off")
        toast(msg[0].toUpperCase() + msg.slice(1), "warn", "💔");
      if (typeof maybeAutoPause === "function")
        maybeAutoPause("family", `Автопауза: ${msg}`);
    } else if (typeof maybeAutoPause === "function") {
      maybeAutoPause("deathAll", `Автопауза: умер(ла) ${p.name} (${a} л.)`);
    }
  }
  D.rod = 1;
  D.people = 1;
  D.status = 1;
}
function tickNamedMortality() {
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
}

function stepAbstractDemographics() {
  const rd = rulingDyn();
  const useDyn = !!(rd && S.flags && S.flags.dynDemoV1);
  const pools = [];
  if (!useDyn) {
    pools.push({
      pool: S.demo,
      weight: Math.max(10, (rd ? rd.rep : 10) + 10),
    });
  }
  if (Array.isArray(S.dyn)) {
    S.dyn.forEach((d) => {
      if (!d || d.alive === false) return;
      if (!useDyn && rd && d.id === rd.id) return;
      if (typeof ensureDynFields === "function") ensureDynFields(d);
      pools.push({
        pool: d.demo,
        weight: Math.max(5, (d.rep || 10) + 10),
      });
    });
  }
  if (!pools.length) return;

  const probRound = (x) => Math.floor(x) + (chance(x % 1) ? 1 : 0);
  let totalElderDead = 0;
  pools.forEach(({ pool }) => {
    const prevC = Math.max(0, Math.floor(pool.c || 0));
    const prevA = Math.max(0, Math.floor(pool.a || 0));
    const prevE = Math.max(0, Math.floor(pool.e || 0));
    const up = Math.min(prevC, probRound(prevC / 14));
    const old = Math.min(prevA, probRound(prevA / 48));
    const elderDead = Math.min(prevE, probRound(prevE / 13));
    pool.c = Math.max(0, prevC - up);
    pool.a = Math.max(0, prevA + up - old);
    pool.e = Math.max(0, prevE + old - elderDead);
    totalElderDead += elderDead;
  });

  const secure = foodUnits() > popTotal() * 2;
  const stBirth =
    typeof stabilityState === "function" ? stabilityState().birth : 1;
  const growth =
    ((secure ? 0.036 : 0.006) + (has("colonies") ? 0.012 : 0)) * stBirth;
  let freeRooms = Math.max(0, housingCap() - popTotal());

  if (freeRooms > 0) {
    const scoreSum = pools.reduce((s, x) => s + (x.pool.a || 0) * x.weight, 0);
    pools.forEach(({ pool, weight }) => {
      if (freeRooms <= 0 || (pool.a || 0) <= 0) return;
      const shareCap =
        scoreSum > 0
          ? Math.max(1, Math.round((freeRooms * (pool.a * weight)) / scoreSum))
          : freeRooms;
      const born = Math.min(freeRooms, shareCap, probRound(pool.a * growth));
      if (born > 0) {
        pool.c += born;
        freeRooms -= born;
        S.stats.births += born;
      }
    });
  }

  let starve = 0;
  if (S.hunger > 1) {
    let want = 1 + irnd(2);
    const byAdults = pools
      .slice()
      .sort((x, y) => (y.pool.a || 0) - (x.pool.a || 0));
    for (let i = 0; i < byAdults.length && want > 0; i++) {
      const take = Math.min(byAdults[i].pool.a || 0, want);
      if (take > 0) {
        byAdults[i].pool.a -= take;
        starve += take;
        want -= take;
      }
    }
  }
  const dead = totalElderDead + starve;
  if (dead > 0) {
    S.stats.deaths += dead;
    if (starve > 0)
      log("people", "💀", `Голод унёс жизни людей (${starve} чел.).`);
  }
  capJobsToAdults();
}

function processMigrantQueues() {
  if (!S) return;
  const freeRooms = Math.max(0, housingCap() - popTotal());
  if (freeRooms <= 0) return;

  let roomLeft = freeRooms;
  const heirId = heirPresumptive();
  alive()
    .filter((p) => p.awaitingSpouse)
    .forEach((p) => {
      if (p.id === S.rulerId || p.spouse != null || personFertility(p) <= 0) {
        p.awaitingSpouse = false;
        return;
      }
      const local = alive().find(
        (q) =>
          q.sex !== p.sex &&
          q.spouse == null &&
          q.id !== S.rulerId &&
          q.id !== heirId &&
          age(q) >= 18 &&
          age(q) <= 40 &&
          !isCloseKin(p, q),
      );
      if (local) {
        completeAdultMarriage(p, local, null, heirId);
        D.people = 1;
        D.rod = 1;
        return;
      }
      if (roomLeft <= 0) return;
      const dynId = p.dyn != null ? p.dyn : null;
      const canNamed =
        typeof canAddNamedToDyn === "function"
          ? canAddNamedToDyn(dynId)
          : alive().length < 26;
      if (!canNamed) {
        p.awaitingSpouse = false;
        return;
      }
      const { sp, origin } = createOutsideSpouseFor(p);
      roomLeft--;
      completeAdultMarriage(p, sp, origin, heirId);
      D.people = 1;
      D.rod = 1;
    });

  if (!S.world || !Array.isArray(S.world.ents)) return;
  S.world.ents.forEach((e) => {
    if (roomLeft <= 0 || !e.migrantsQueue || e.migrantsQueue <= 0) return;
    const waveCap = Math.min(roomLeft, 6 + S.stage * 2);
    const batch = Math.min(e.migrantsQueue, waveCap);
    if (batch <= 0) return;

    e.migrantsQueue -= batch;
    roomLeft -= batch;

    const migKids = batch >= 4 ? Math.floor(batch * 0.25) : 0;
    S.demo.a += batch - migKids;
    S.demo.c += migKids;

    const shock = Math.max(1, Math.round(Math.log2(1 + batch)));
    S.stability = clamp(S.stability - shock, 0, 100);

    log(
      "people",
      "👣",
      `В новые дома прибыл караван переселенцев из земель <b>${esc(e.name)}</b> (+${batch} чел., −${shock} ⚖️ адаптация).${e.migrantsQueue > 0 ? ` Ждут жилья ещё ${e.migrantsQueue} чел.` : " Все переселенцы устроены."}`,
    );
    D.people = 1;
    D.status = 1;
  });
}

function cleanupExtinctDynasties() {
  if (!S || !Array.isArray(S.dyn)) return;
  S.dyn.forEach((d) => {
    if (!d || d.alive === false) return;
    const mem =
      typeof namedByDyn === "function"
        ? namedByDyn(d.id)
        : alive().filter((p) => p.dyn === d.id);
    const dm = d.demo || { a: 0, c: 0, e: 0 };
    const dmSum = (dm.a || 0) + (dm.c || 0) + (dm.e || 0);
    if (mem.length === 0) {
      const rd = rulingDyn();
      if (dmSum > 0 && (!rd || rd.id !== d.id) && S.demo) {
        S.demo.a += dm.a || 0;
        S.demo.c += dm.c || 0;
        S.demo.e += dm.e || 0;
        dm.a = dm.c = dm.e = 0;
      }
      if ((dm.a || 0) + (dm.c || 0) + (dm.e || 0) === 0) {
        d.alive = false;
        if (d.lent) d.lent.ruler = 0;
        if (typeof reconcileJobsBySource === "function")
          reconcileJobsBySource();
        if (S.ui && S.ui.selDyn === d.id) S.ui.selDyn = null;
        log(
          "rod",
          "🕯️",
          `<b style="color:${d.color}">${esc(d.name)}</b> угас — не осталось ни одного наследника.${dmSum > 0 ? ` Сторонники (${dmSum}) примкнули к правящему очагу.` : ""}`,
        );
        D.rod = 1;
      }
    }
  });
}

function dynMaxLendable(d) {
  if (!d || d.alive === false || !d.demo) return 0;
  const maxCap = Math.floor((d.demo.a || 0) * 0.5);
  const curLent = Math.max(0, Math.floor((d.lent && d.lent.ruler) || 0));
  return Math.max(0, maxCap - curLent);
}

function dynBorrowEval(d) {
  const rd = rulingDyn();
  const maxLend = dynMaxLendable(d);
  if (!rd || !d || d.id === rd.id || d.alive === false) {
    return {
      maxLend: 0,
      canGrant: 0,
      blockedWhy: "Недоступно",
      costFood: 0,
      costCoins: 0,
    };
  }
  const myRep = Math.max(1, rd.rep || 1);
  const theirRep = Math.max(1, d.rep || 1);
  const rel = d.relToRuler || 0;
  const curLent = Math.max(0, Math.floor((d.lent && d.lent.ruler) || 0));
  const maxCap = Math.floor((d.demo.a || 0) * 0.5);

  const hasMarriage = alive().some(
    (p) =>
      p.dyn === d.id &&
      p.spouse != null &&
      byId(p.spouse) &&
      byId(p.spouse).dyn === rd.id,
  );
  const repRatio = Math.log2((myRep + 10) / (theirRep + 10));
  const noise = d._laborRoll != null ? d._laborRoll : 1;
  const rawScore =
    (0.45 + repRatio * 0.35 + rel * 0.005 + (hasMarriage ? 0.25 : 0)) * noise;
  const acceptShare = clamp(rawScore, 0, 1);

  let willingTotal = 0;
  let blockedWhy = "";
  if (rel < -25) {
    blockedWhy = "Враждебные отношения (< −25)";
  } else if (myRep < theirRep * 0.65 && rel < 20) {
    blockedWhy = "Репутация правящего рода слишком низка";
  } else {
    willingTotal = Math.min(maxCap, Math.floor(maxCap * acceptShare));
  }
  const canGrant = Math.max(0, willingTotal - curLent);
  const costFood = 5 + (S.stage || 0) * 2;
  const costCoins = 3 + (S.stage || 0);
  return {
    maxLend,
    maxCap,
    curLent,
    canGrant,
    blockedWhy,
    costFood,
    costCoins,
    acceptShare,
  };
}

function requestDynWorkers(dynId, count, paySweetener = false) {
  if (!S) return { ok: false, why: "Нет игры" };
  const rd = rulingDyn();
  if (!rd) return { ok: false, why: "Правящий род ещё не основан" };
  const d =
    typeof dynById === "function"
      ? dynById(dynId)
      : S.dyn.find((x) => x.id === dynId);
  if (!d || d.alive === false || d.id === rd.id)
    return { ok: false, why: "Род недоступен" };
  const n = Math.floor(Number(count) || 0);
  if (n <= 0) return { ok: false, why: "Укажите количество ≥ 1" };

  const ev = dynBorrowEval(d);
  if (n > ev.maxLend) {
    return {
      ok: false,
      why: `Лимит предоставления — до 50% взрослых (${ev.maxLend} доступно)`,
    };
  }
  if (n > ev.canGrant) {
    if (!paySweetener) {
      return {
        ok: false,
        why:
          ev.blockedWhy ||
          `Без уступки род готов выделить не более ${ev.canGrant} чел.`,
      };
    }
    if ((d.relToRuler || 0) < -25) {
      return {
        ok: false,
        why: "Род отказывается от сделок при вражде (< −25)",
      };
    }
    const extra = n - ev.canGrant;
    const useCoins =
      has("coin") && stock("coins") + 1e-6 >= extra * ev.costCoins;
    const coinNeed = extra * ev.costCoins;
    const foodNeed = extra * ev.costFood;
    if (useCoins) {
      addRes("coins", -coinNeed);
    } else if (foodUnits() + 1e-6 >= foodNeed) {
      removeFood(foodNeed);
    } else {
      return {
        ok: false,
        why: `Нужно ${foodNeed} 🍖 пищи${has("coin") ? ` или ${coinNeed} 🪙 монет` : ""} за наём сверх доверия`,
      };
    }
    d.relToRuler = clamp(
      (d.relToRuler || 0) + Math.min(10, 2 + extra),
      -100,
      100,
    );
  }

  if (!d.lent) d.lent = { ruler: 0 };
  d.lent.ruler = (d.lent.ruler || 0) + n;
  d.recallWarn = false;
  if (typeof reconcileJobsBySource === "function") reconcileJobsBySource();
  log(
    "rod",
    "👷",
    `<b style="color:${d.color}">${esc(d.name)}</b> выделил <b>${n}</b> работников в распоряжение правителя (всего от рода: ${d.lent.ruler}).`,
  );
  D.people = 1;
  D.rod = 1;
  D.status = 1;
  return { ok: true, count: n };
}

function releaseDynWorkers(dynId, count) {
  if (!S) return { ok: false, why: "Нет игры" };
  const d =
    typeof dynById === "function"
      ? dynById(dynId)
      : S.dyn.find((x) => x.id === dynId);
  if (!d || !d.lent || (d.lent.ruler || 0) <= 0)
    return { ok: false, why: "У этого рода нет заёмных работников" };
  const n = Math.min(d.lent.ruler, Math.max(1, Math.floor(Number(count) || 0)));
  d.lent.ruler -= n;
  if (typeof trimSourceToCap === "function")
    trimSourceToCap("dyn_" + d.id, d.lent.ruler);
  if (typeof reconcileJobsBySource === "function") reconcileJobsBySource();
  log(
    "rod",
    "↩️",
    `Правитель вернул <b>${n}</b> работников роду <b style="color:${d.color}">${esc(d.name)}</b>.`,
  );
  D.people = 1;
  D.rod = 1;
  D.status = 1;
  return { ok: true, count: n };
}

function revokeDynWorkers(d, count, reason) {
  if (!S || !d || !d.lent || (d.lent.ruler || 0) <= 0) return 0;
  const take = Math.min(d.lent.ruler, Math.max(1, Math.floor(count || 0)));
  d.lent.ruler -= take;
  if (typeof trimSourceToCap === "function")
    trimSourceToCap("dyn_" + d.id, d.lent.ruler);
  if (typeof reconcileJobsBySource === "function") reconcileJobsBySource();
  log(
    "rod",
    "↩️",
    `<b class="warn">Отзыв работников!</b> <b style="color:${d.color}">${esc(d.name)}</b> отзывает ${take} чел. (${reason}).`,
  );
  toast(`${d.name} отозвал ${take} работников`, "warn", "↩️");
  D.people = 1;
  D.rod = 1;
  D.status = 1;
  return take;
}

function yearlyDynLaborCheck() {
  if (!S || !Array.isArray(S.dyn)) return;
  const rd = rulingDyn();
  const rdId = rd ? rd.id : null;
  const myRep = rd ? rd.rep || 1 : 1;

  S.dyn.forEach((d) => {
    if (!d || d.alive === false || d.id === rdId) return;
    d._laborRoll = 0.8 + rnd() * 0.4;
    const lent = (d.lent && d.lent.ruler) || 0;
    if (lent <= 0) {
      d.recallWarn = false;
      return;
    }

    const maxCap = Math.floor(((d.demo && d.demo.a) || 0) * 0.5);
    if (lent > maxCap) {
      revokeDynWorkers(d, lent - maxCap, "численность рода сократилась");
      if ((d.lent.ruler || 0) <= 0) return;
    }

    const rel = d.relToRuler || 0;
    const theirRep = Math.max(1, d.rep || 1);
    const lowStatus = myRep < theirRep * 0.65 && rel < 25;
    const crisis = S.hunger > 1 || rel < -15 || lowStatus;

    if (S.hunger > 2 || rel < -35) {
      revokeDynWorkers(
        d,
        d.lent.ruler,
        rel < -35 ? "разрыв отношений" : "тяжёлый голод в роду",
      );
      d.recallWarn = false;
      return;
    }

    if (crisis) {
      if (d.recallWarn) {
        const take = Math.max(1, Math.ceil(d.lent.ruler * 0.5));
        revokeDynWorkers(
          d,
          take,
          rel < -15
            ? "охлаждение отношений"
            : S.hunger > 1
              ? "нехватка рук из-за голода"
              : "падение авторитета правителя",
        );
        d.recallWarn = (d.lent.ruler || 0) > 0;
      } else {
        d.recallWarn = true;
        log(
          "rod",
          "⚠️",
          `<b class="warn">Угроза отзыва:</b> <b style="color:${d.color}">${esc(d.name)}</b> недоволен — через год часть работников (${d.lent.ruler} чел.) может быть отозвана.`,
        );
        D.rod = 1;
      }
    } else {
      d.recallWarn = false;
    }
  });
}

function evolveDynastySpecs() {
  if (!S || !Array.isArray(S.dyn)) return;
  const living = S.dyn.filter((d) => d && d.alive !== false);
  const specCounts = {};
  living.forEach((d) => {
    if (d.spec) specCounts[d.spec] = (specCounts[d.spec] || 0) + 1;
  });

  const canUse = (j) =>
    JOBS[j] &&
    (typeof jobAssignable === "function" ? jobAssignable(j) : jobReady(j).ok) &&
    (typeof isJobObsolete !== "function" || !isJobObsolete(j));

  living.forEach((d) => {
    if (!d.spec) return;
    const oldSpec = d.spec;
    let nextSpec = null;

    if (typeof isJobObsolete === "function" && isJobObsolete(oldSpec)) {
      const node = typeof JOB_TREE !== "undefined" ? JOB_TREE[oldSpec] : null;
      const mig = node && node.sunsetMigrateTo;
      if (mig && canUse(mig)) nextSpec = mig;
    } else if (
      oldSpec === "hunt" &&
      T &&
      T.animalTotal < 5 &&
      canUse("rancher")
    ) {
      nextSpec = "rancher";
    } else if (oldSpec === "wood" && T && T.trees < 15 && canUse("forester")) {
      nextSpec = "forester";
    } else if (
      (specCounts[oldSpec] || 0) >= 3 &&
      typeof JOB_TREE !== "undefined" &&
      JOB_TREE[oldSpec] &&
      Array.isArray(JOB_TREE[oldSpec].evolvesTo)
    ) {
      const alt = JOB_TREE[oldSpec].evolvesTo.find(
        (b) => canUse(b.job) && (specCounts[b.job] || 0) < 2,
      );
      if (alt) nextSpec = alt.job;
    }

    if (nextSpec && nextSpec !== oldSpec) {
      specCounts[oldSpec] = Math.max(0, (specCounts[oldSpec] || 1) - 1);
      specCounts[nextSpec] = (specCounts[nextSpec] || 0) + 1;
      d.spec = nextSpec;
      if (!d.skillPool) d.skillPool = {};
      if ((d.skillPool[oldSpec] || 0) > 0) {
        d.skillPool[nextSpec] = Math.max(
          d.skillPool[nextSpec] || 0,
          Math.round(d.skillPool[oldSpec] * 0.4),
        );
      }
      const rd = rulingDyn();
      if (!rd || rd.id !== d.id) {
        alive()
          .filter(
            (p) =>
              p.dyn === d.id &&
              p.job === oldSpec &&
              age(p) >= 12 &&
              age(p) < 70,
          )
          .forEach((p) => {
            if (
              typeof canPersonTakeJob !== "function" ||
              canPersonTakeJob(p, nextSpec)
            )
              p.job = nextSpec;
          });
      }
      log(
        "rod",
        JOBS[nextSpec] ? JOBS[nextSpec].i : "🧬",
        `<b style="color:${d.color}">${esc(d.name)}</b> меняет уклад: вместо «${JOBS[oldSpec] ? JOBS[oldSpec].n : oldSpec}» главной стезею рода становится <b>«${JOBS[nextSpec] ? JOBS[nextSpec].n : nextSpec}»</b>.`,
      );
      D.rod = 1;
    }
  });
}

function dynastyPoliticsYear() {
  if (!S || !Array.isArray(S.dyn)) return;
  const rd = rulingDyn();
  const rdId = rd ? rd.id : null;
  const living = S.dyn.filter((d) => d && d.alive !== false);
  const bySpec = {};
  living.forEach((d) => {
    if (d.spec) (bySpec[d.spec] || (bySpec[d.spec] = [])).push(d);
  });

  living.forEach((d) => {
    const activeInSpec =
      d.id === rdId
        ? (S.jobs[d.spec] || 0) +
          namedByDyn(d.id).filter((p) => p.job === d.spec).length
        : ((d.jobs && d.jobs[d.spec]) || 0) +
          namedByDyn(d.id).filter((p) => p.job === d.spec).length;
    if (activeInSpec > 0 && S.hunger === 0) {
      d.rep = clamp(d.rep + 0.6, 0, 200);
    } else if (S.hunger > 1) {
      d.rep = Math.max(1, d.rep - 0.8);
    }

    if (d.id !== rdId) {
      let relD = 0;
      if (S.hunger > 0) relD -= 2.5;
      else if (S.stability >= 70) relD += 1.0;
      else if (S.stability < 35) relD -= 2.0;

      if (rd && rd.spec && d.spec === rd.spec) relD -= 1.5;
      const targetRel = S.stability >= 55 ? 10 : -10;
      relD += (targetRel - (d.relToRuler || 0)) * 0.04;
      d.relToRuler = clamp((d.relToRuler || 0) + relD, -100, 100);
    }
  });

  for (const sp in bySpec) {
    const arr = bySpec[sp].filter((x) => x.id !== rdId);
    if (arr.length >= 2) {
      arr.sort((a, b) => b.rep - a.rep);
      arr[0].rep = clamp(arr[0].rep + 0.4, 0, 200);
      arr[arr.length - 1].rep = Math.max(1, arr[arr.length - 1].rep - 0.4);
    }
  }
}

function tryRiseUnnamedMaster() {
  if (!S || !rulingDyn()) return;
  if (alive().length >= 950) return;
  const livingCnt =
    typeof livingDynasties === "function"
      ? livingDynasties().length
      : S.dyn.length;
  const softCap = Math.min(40, 2 + Math.floor(popTotal() / 8));
  if (livingCnt >= softCap) return;
  /* Порог взрослого штата масштабируется от размера народа:
   * здоровое поселение требует 8 взрослых, но голодающее или малое
   * (демографический минимум) не должно НАВСЕГДА блокировать
   * образование новых родов — род выделяется уже от 3 взрослых. */
  const minAdults = Math.max(3, Math.min(8, Math.floor(popTotal() / 3)));
  if (!S.demo || (S.demo.a || 0) < minAdults) return;
  /* Шанс возвышения растёт при застое: если новый род не основывался
   * уже много лет, народ чаще выделяет мастеров (максимум 0.35/год). */
  const yearNow = Math.floor(S.tick / 4);
  const lastBorn = Array.isArray(S.dyn)
    ? S.dyn.reduce((m, d) => Math.max(m, (d && d.born) || 0), 0)
    : 0;
  const stagnation = Math.max(0, yearNow - lastBorn);
  const riseP = Math.min(0.35, 0.08 + 0.02 * stagnation);
  if (!chance(riseP)) return;

  const activeJobs = Object.keys(S.jobs || {}).filter(
    (j) => (S.jobs[j] || 0) > 0 && JOBS[j] && j !== "warrior",
  );
  const pickedJob = activeJobs.length ? pick(activeJobs) : "gather";
  const sk = JOBS[pickedJob].sk;
  const sex = chance(0.5) ? "m" : "f";
  S.demo.a--;
  if ((S.jobs[pickedJob] || 0) > 0) S.jobs[pickedJob]--;
  const m = newPerson({
    name: pick(sex === "m" ? NAMES_M : NAMES_F),
    sex,
    age: 20 + irnd(12),
    sk: { [sk]: 120 },
    job: pickedJob,
    dyn: null,
  });
  m.mastered[sk] = 1;
  foundDynasty(m, sk);
  if (typeof capJobsToAdults === "function") capJobsToAdults();
}

function yearlyPeople() {
  tickNamedMortality();
  growChildAptitude();
  birthRoll();
  familyYear();
  tryRiseUnnamedMaster();
  cleanupExtinctDynasties();
  evolveDynastySpecs();
  dynastyPoliticsYear();
  yearlyDynLaborCheck();
  stepAbstractDemographics();
  processMigrantQueues();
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

function getSuccLaw() {
  return S && S.flags && S.flags.succLaw === "primogeniture"
    ? "primogeniture"
    : "seniority";
}

function heirRelationLabel(r, h) {
  if (!r || !h) return "Сородич";
  if (h.parents && h.parents.includes(r.id))
    return h.sex === "f" ? "Дочь правителя" : "Сын правителя";
  if (
    r.parents &&
    h.parents &&
    h.parents.some((pid) => r.parents.includes(pid))
  ) {
    return h.sex === "f" ? "Сестра правителя" : "Брат правителя";
  }
  if (r.parents && r.parents.includes(h.id))
    return h.sex === "f" ? "Мать правителя" : "Отец правителя";
  return h.sex === "f" ? "Родственница" : "Родственник";
}

function heirReasonTip(r, h) {
  if (!r || !h) return "";
  const law = getSuccLaw();
  const isDes = !!(S && S.flags && S.flags.designatedHeir === h.id);
  const rel = heirRelationLabel(r, h);
  const score = lvl(h, "rule") * 2 + age(h);
  const reason = isDes
    ? "Назван(а) преемником при жизни правителя"
    : law === "primogeniture"
      ? h.parents && h.parents.includes(r.id)
        ? "Закон «Прямая кровь»: старший ребёнок правителя в роду"
        : "Закон «Прямая кровь»: прямых детей в роду нет, взят старший сородич"
      : `Закон «Родовое старшинство»: вес ${score} (Правление ${lvl(h, "rule")}×2 + возраст ${age(h)})`;

  let kidNote = "";
  const kids = kidsOf(r.id).sort((a, b) => age(b) - age(a));
  if (kids.length && !kids.some((k) => k.id === h.id)) {
    const k0 = kids[0];
    if (r.dyn != null && k0.dyn !== r.dyn) {
      kidNote = `<br><span class='warn'>Старший ребёнок (${esc(k0.name)}, ${age(k0)} л.) в другом роду — он не наследует правящий род.</span>`;
    } else {
      const kScore = lvl(k0, "rule") * 2 + age(k0);
      kidNote = `<br><span class='dim'>Ребёнок ${esc(k0.name)} (${age(k0)} л., правл. ${lvl(k0, "rule")}, вес ${kScore}) сейчас ниже в очереди.</span>`;
    }
  }
  return `<b>👑 ${esc(h.name)}</b> (${rel}, ${age(h)} л., правление ур. ${lvl(h, "rule")})<br>${reason}${kidNote}`.replace(
    /"/g,
    "&quot;",
  );
}

function heirCandidates() {
  const r = byId(S.rulerId);
  if (!r) return [];
  const pool =
    r.dyn != null
      ? alive().filter((p) => p.dyn === r.dyn && p.id !== r.id)
      : kidsOf(r.id);
  const des = S.flags && S.flags.designatedHeir;
  const primo = getSuccLaw() === "primogeniture";
  return pool.sort((a, b) => {
    if (des != null) {
      if (a.id === des) return -1;
      if (b.id === des) return 1;
    }
    const aa = age(a) >= 16 ? 1 : 0,
      bb = age(b) >= 16 ? 1 : 0;
    if (aa !== bb) return bb - aa;
    if (primo) {
      const ka = a.parents && a.parents.includes(r.id) ? 1 : 0;
      const kb = b.parents && b.parents.includes(r.id) ? 1 : 0;
      if (ka !== kb) return kb - ka;
      if (ka && kb) return age(b) - age(a);
    }
    return lvl(b, "rule") * 2 + age(b) - (lvl(a, "rule") * 2 + age(a));
  });
}
/* Автозавершение престолонаследия для headless-прогонов: повторяет
 * логику выбора openSuccession (modals.js), но без участия игрока —
 * законный наследник крови, иначе лучший член самого авторитетного
 * живого рода, иначе конец игры. В браузере не вызывается: пока открыто
 * окно наследования, игровой цикл остановлен (main.js). */
function autoResolveSuccession() {
  if (!S || !S.succession) return;
  const heirs = typeof heirCandidates === "function" ? heirCandidates() : [];
  if (heirs.length) {
    const heir = heirs[0];
    log(
      "rod",
      "👑",
      `Совет старейшин возводит на трон законного преемника — <b>${esc(heir.name)}</b>${age(heir) < 16 ? " (регентство)" : ""}.`,
    );
    crown(heir, false);
    return;
  }
  const dyns = Array.isArray(S.dyn)
    ? S.dyn
        .map((d) => ({
          d,
          mem: alive().filter((p) => p.dyn === d.id),
        }))
        .filter((x) => x.d && x.d.alive !== false && x.mem.length > 0)
        .sort((a, b) => b.d.rep - a.d.rep)
    : [];
  if (dyns.length) {
    const best = dyns[0].mem.sort((a, b) => {
      const aa = age(a) >= 16 ? 1 : 0,
        bb = age(b) >= 16 ? 1 : 0;
      if (aa !== bb) return bb - aa;
      return (
        lvl(b, "rule") * 3 +
        Object.values(b.sk).reduce((s, v) => s + v, 0) -
        (lvl(a, "rule") * 3 + Object.values(a.sk).reduce((s, v) => s + v, 0))
      );
    })[0];
    log(
      "rod",
      "👑",
      `Трон крови пуст — совет передает власть <b style="color:${dyns[0].d.color}">${esc(dyns[0].d.name)}</b>: правит <b>${esc(best.name)}</b>.`,
    );
    crown(best, true);
    return;
  }
  gameOverFn("Род прервался, и никто не оказался достоин костра власти.");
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
  if (typeof invalidateDynIndex === "function") invalidateDynIndex();
  if (typeof syncRulerDemo === "function") syncRulerDemo();
  const newRd = rulingDyn();
  if (newRd && newRd.lent && newRd.lent.ruler > 0) {
    newRd.lent.ruler = 0;
  }
  if (bypassed && Array.isArray(S.dyn)) {
    S.dyn.forEach((d) => {
      if (
        d &&
        d.alive !== false &&
        (!newRd || d.id !== newRd.id) &&
        d.lent &&
        d.lent.ruler > 0
      ) {
        revokeDynWorkers(d, Math.ceil(d.lent.ruler * 0.5), "смута престола");
      }
    });
  }
  if (S.world && Array.isArray(S.world.ents)) {
    let droppedSubs = 0;
    S.world.ents.forEach((e) => {
      if (e && ["vassal", "conquered"].includes(e.status)) {
        e.rel = clamp(e.rel - 15, -100, 100);
        droppedSubs++;
      }
    });
    if (droppedSubs > 0) {
      log(
        "world",
        "⚠️",
        "Смена правителя всколыхнула подчинённые земли: лояльность вассалов и покорённых упала (−15 отн.).",
      );
      D.world = 1;
    }
  }
  if (typeof capJobsToAdults === "function") capJobsToAdults();
  if (p.childApprentice != null) {
    const ch = byId(p.childApprentice);
    if (ch && ch.apprenticeOf === p.id) {
      ch.apprenticeOf = null;
      ch.mentorName = null;
    }
    p.childApprentice = null;
  }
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
    if (Array.isArray(S.dyn)) {
      S.dyn.forEach((d) => {
        if (d && d.alive !== false && (!rd || d.id !== rd.id)) {
          d.relToRuler = clamp((d.relToRuler || 0) - 15, -100, 100);
        }
      });
    }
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
    autoResolveSuccession,
    inheritBirth,
    foundDynasty,
    foundCadet,
    isCloseKin,
    getSuccLaw,
    heirRelationLabel,
    heirReasonTip,
    heirPresumptive,
    personFertility,
    coupleFertility,
    birthRoll,
    cadetBirths,
    familyYear,
    killPerson,
    yearlyPeople,
    heirCandidates,
    crown,
    tickNamedMortality,
    stepAbstractDemographics,
    tryRescueLonelyRuler,
    tryFormAdultMarriages,
    assignMissingJobs,
    awaitsChildWindow,
    detachMentorshipOnDeath,
    growChildAptitude,
    marriageCandidatesFor,
    marryWithLocal,
    marryWithOutside,
    processMigrantQueues,
    cleanupExtinctDynasties,
    evolveDynastySpecs,
    dynastyPoliticsYear,
    tryRiseUnnamedMaster,
    dynMaxLendable,
    dynBorrowEval,
    requestDynWorkers,
    releaseDynWorkers,
    revokeDynWorkers,
    yearlyDynLaborCheck,
  });
  module.exports = {
    newPerson,
    inheritBirth,
    isCloseKin,
    getSuccLaw,
    heirRelationLabel,
    heirReasonTip,
    heirPresumptive,
    personFertility,
    coupleFertility,
    birthRoll,
    heirCandidates,
    tickNamedMortality,
    stepAbstractDemographics,
    tryRescueLonelyRuler,
    tryFormAdultMarriages,
    assignMissingJobs,
    awaitsChildWindow,
    detachMentorshipOnDeath,
    growChildAptitude,
    marriageCandidatesFor,
    marryWithLocal,
    marryWithOutside,
    processMigrantQueues,
    cleanupExtinctDynasties,
    evolveDynastySpecs,
    dynastyPoliticsYear,
    tryRiseUnnamedMaster,
    dynMaxLendable,
    dynBorrowEval,
    requestDynWorkers,
    releaseDynWorkers,
    revokeDynWorkers,
    yearlyDynLaborCheck,
  };
}
