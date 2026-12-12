"use strict";
/* ============================ СОСЕДИ: РАВНЫЙ СТАРТ, СВОИ УГОДЬЯ ============================ */
function aiWeapon(era) {
  return era >= 6 ? 3.2 : era >= 3 ? 2.4 : era >= 2 ? 1.7 : 1.25;
}
function aiTechIdx(era) {
  let n = 0;
  for (const id of AI_PATH) {
    const t = TECHS.find((x) => x[0] === id);
    if (t[2] <= era) n++;
    else break;
  }
  return n;
}
// Множитель знаний ИИ: 1 + min(2, pop*0.008), лимит 3 при pop>=250.
function knMultAI(e) {
  return 1 + Math.min(2, ((e && e.pop) || 0) * 0.008);
}
function genEntity(stage, ring, i, total, laggard) {
  const st = Math.max(0, stage),
    era = Math.min(st, 11),
    basePop = stageBasePop(st),
    pop =
      st === 0
        ? basePop
        : Math.max(
            4,
            Math.round(
              Math.max(basePop * 0.4, realmPop() * (0.6 + rnd() * 0.5)),
            ),
          );
  const spot = pickTribeSpot(2 + Math.min(3, st));
  if (!spot) return null;
  const biome = biomeOf(spot.x, spot.y, 1);
  const pool = NAME_POOLS[Math.min(st, NAME_POOLS.length - 1)];
  let name =
    st >= NAME_POOLS.length
      ? "Предел-" + (st - NAME_POOLS.length + 2) + "-" + irnd(90)
      : pick(pool);
  if (S.world.ents.some((e) => e.name === name))
    name += " " + pick(["Меньший", "Дальний", "Верхний", "Нижний"]);
  let race = "люди";
  if (S.stage >= 8) race = chance(0.6) ? pick(ALIENS) : "люди";
  else if (S.stage >= 5 && chance(0.3))
    race = pick(["северяне", "степники", "горцы", "люди моря"]);
  const personality = {
    aggr:
      (0.2 + rnd() * 0.6) *
      DIFF[S.diff].aggr *
      (race !== "люди" && S.stage >= 8 ? 1.4 : 1),
    industry: 0.2 + rnd() * 0.7,
    curiosity: 0.2 + rnd() * 0.7,
    caution: 0.2 + rnd() * 0.7,
    ambition: 0.2 + rnd() * 0.7,
  };
  const warriors = Math.max(1, Math.round(pop * 0.12));
  const specs = [
    "flint",
    "hides",
    "herbs",
    "copperOre",
    "ironOre",
    "fiber",
    "clay",
    "saltpeter",
    "oil",
    "bauxite",
    "uranium",
  ];
  return {
    id: S.nextId++,
    name,
    race,
    stage: st,
    pop,
    food: pop * 7,
    knowledge: 0,
    techIdx: aiTechIdx(era),
    prog: 0,
    era,
    techCount: aiTechIdx(era),
    stability: 60,
    warriors,
    mil: warriors * (1 + era * 0.16) * aiWeapon(era),
    rel: -20 + irnd(30),
    status: "wild",
    personality,
    strategy: "grow",
    dist: ring,
    angle: (i / total) * Math.PI * 2 + rnd() * 0.4,
    spec: pick(specs.slice(0, Math.min(specs.length, 4 + S.era))),
    leads: false,
    rulerName: pick(NAMES_M),
    rulerAge: 20,
    laggard: !!laggard,
    hunger: 0,
    mx: spot.x,
    my: spot.y,
    biome,
  };
}
function genRegion(stage) {
  S.world.ents = [];
  S.world.region = stage;
  const n = 5 + Math.min(4, stage);
  for (let i = 0; i < n; i++) {
    const lag = stage > 0 && chance(0.4);
    const ent = genEntity(lag ? stage - 1 : stage, 1 + (i % 3), i, n, lag);
    if (ent) S.world.ents.push(ent);
  }
  S.ui.selEnt = null;
  S.warScore = {};
  D.world = 1;
  D.map = 1;
}
function aiTick(e, s, newYear) {
  // Сезоны игрока (собирательство, земледелие, зимний расход) — в data.js и economy.js
  const known = e.status !== "wild",
    wf = Math.max(1, e.pop * 0.6),
    need = e.pop * (s === 3 ? 1.25 : 1),
    b = e.biome;
  const threat =
    S.world.ents.some((o) => o !== e && o.status === "war") || e.rel < -30;
  if (e.food < need * 2.5) e.strategy = "food";
  else if (e.stability < 35) e.strategy = "calm";
  else if (threat && e.personality.caution < 0.6) e.strategy = "arm";
  else {
    const w = [
      ["learn", e.personality.curiosity],
      ["grow", e.personality.industry],
      ["arm", e.personality.aggr],
    ];
    let tot = w.reduce((a, x) => a + x[1], 0),
      roll = rnd() * tot;
    e.strategy = "grow";
    for (const [k, v] of w) {
      roll -= v;
      if (roll <= 0) {
        e.strategy = k;
        break;
      }
    }
  }
  const foodShare =
    e.strategy === "food" ? 0.75 : e.strategy === "calm" ? 0.6 : 0.45;
  const foodW = wf * foodShare,
    knW = wf * (e.strategy === "learn" ? 0.22 : 0.12);
  const canFish = b.water && b.fish > 4,
    canHunt = b.animals > 2;
  let gather =
    foodW *
    (canFish ? 0.35 : canHunt ? 0.5 : 0.8) *
    2.6 *
    smult(s, [1, 1.15, 1.25, 0.45]);
  let hunt = 0,
    fish = 0;
  if (canHunt) {
    const tries = foodW * 0.35;
    const kills = Math.min(b.animals, tries * 0.5);
    b.animals -= kills;
    hunt = kills * 9;
  }
  if (canFish) {
    const tries = foodW * 0.4 * 3;
    const catchN = Math.min(b.fish, tries * 0.75);
    b.fish -= catchN;
    fish = catchN * 2.3;
  }
  b.trees = Math.max(0, b.trees - foodW * 0.25);
  e.food += (gather + hunt + fish) * DIFF[S.diff].food - need;
  e.food *= 0.82;
  if (e.food < 0) {
    e.food = 0;
    e.hunger++;
    e.stability -= 4;
    if (e.hunger > 2 && chance(0.3)) {
      e.pop = Math.max(0, e.pop - 1);
      if (known && chance(0.25))
        log(
          "world",
          "💀",
          `<b>${esc(e.name)}</b>: голод — угодья истощены, как и у всех вокруг.`,
        );
    }
  } else e.hunger = 0;
  if (newYear) {
    b.trees = Math.min(
      400,
      b.trees * 1.015 + (e.techIdx > AI_PATH.indexOf("forestry_t") ? 40 : 0),
    );
    b.animals = Math.min(
      220,
      b.animals * (b.animals > 2 ? 1.14 : 0.6) +
        (e.techIdx > AI_PATH.indexOf("domestication") ? 8 : 0),
    );
    if (b.water)
      b.fish = Math.min(
        900,
        b.fish * (b.fish > 2 ? 1.3 : 0.6) +
          (e.techIdx > AI_PATH.indexOf("fishfarm_t") ? 30 : 0),
      );
  }
  // Базовый прирост (0.8 = очаг 0.5 + правитель 0.2 + род 0.1) зеркалит формулу в economy.js
  const kn =
    (knW * 0.8 * (1 + e.era * 0.12) + 0.8 + Math.min(2, e.pop * 0.008)) *
    knMultAI(e) *
    DIFF[S.diff].kn;
  const id = AI_PATH[e.techIdx];
  if (id) {
    const t = TECHS.find((x) => x[0] === id);
    e.prog += kn;
    if (e.prog >= t[3]) {
      e.prog = 0;
      e.techIdx++;
      e.techCount = e.techIdx;
      const gi = ERA_GATES.indexOf(id);
      if (gi > 0 && gi > e.era) {
        e.era = Math.min(e.era + 1, gi);
        if (known)
          log(
            "world",
            "🌅",
            `<b>${esc(e.name)}</b> — новая эпоха: ${ERAS[e.era][0]}.`,
          );
      } else if (known && chance(0.2))
        log("world", "📚", `${esc(e.name)}: освоено знание «${t[1]}».`);
    }
  } else e.knowledge += kn;
  const targetWar = Math.max(
    1,
    Math.round(e.pop * (e.strategy === "arm" ? 0.2 : 0.1)),
  );
  e.warriors += clamp(targetWar - e.warriors, -1, 1);
  e.mil =
    e.warriors *
    (1 + e.era * 0.16) *
    aiWeapon(e.era) *
    (0.7 + (e.stability / 100) * 0.5);
  if (newYear) {
    if (e.food > e.pop * 2) {
      if (e.pop < 8) {
        if (chance(0.34)) e.pop++;
      } else e.pop += Math.max(1, Math.round(e.pop * 0.022));
      if (e.era < 2 && chance(0.03)) e.pop = Math.max(0, e.pop - 1);
    }
    e.rulerAge++;
    let mort = 0.0012 * DIFF[S.diff].mort;
    if (e.rulerAge > 48) mort += (e.rulerAge - 48) * 0.0042 * DIFF[S.diff].mort;
    if (chance(mort)) {
      const old = e.rulerName;
      e.rulerName = pick(NAMES_M);
      e.rulerAge = 18 + irnd(12);
      e.stability -= 8;
      if (known)
        log(
          "world",
          "⚱️",
          `${esc(e.name)}: правитель ${esc(old)} ушёл из жизни; преемник — ${esc(e.rulerName)}.`,
        );
    }
    if (chance(0.3)) {
      let tot = AI_EVENTS.reduce((a, x) => a + x.w, 0),
        roll = rnd() * tot,
        ev = AI_EVENTS[0];
      for (const x of AI_EVENTS) {
        roll -= x.w;
        if (roll <= 0) {
          ev = x;
          break;
        }
      }
      const msg = ev.run(e);
      if (known && chance(0.3))
        log("world", "🔮", `Народ «${esc(e.name)}» ${msg}.`);
    }
  }
  const target =
    58 +
    (e.hunger === 0 && e.food > e.pop * 3 ? 8 : 0) -
    (e.hunger > 0 ? 18 : 0);
  e.stability = clamp(e.stability + (target - e.stability) * 0.06, 0, 100);
  if (e.stability < 22 && chance(0.12)) {
    e.pop = Math.max(0, Math.floor(e.pop * 0.9));
    e.stability = 40;
    if (known)
      log("world", "🔥", `<b>${esc(e.name)}</b>: бунт! Население поредело.`);
  }
  if (
    e.pop >= stageBasePop(e.stage + 1) * 0.85 &&
    e.era >= Math.min(e.stage + 1, 11) &&
    e.stage < S.stage + 1
  ) {
    e.stage++;
    e.laggard = false;
    const labels = [
      "основано поселение",
      "вырос город",
      "образовано графство",
      "провозглашена страна",
      "рождена империя",
      "континент объединён",
      "планета под единой властью",
      "выход к звёздам",
    ];
    if (known) {
      log(
        "world",
        "🌍",
        `Вести: <b>${esc(e.name)}</b> — ${labels[Math.min(e.stage - 1, 7)]}.`,
      );
      D.world = 1;
      D.map = 1;
    }
  }
}
function worldTick(newYear) {
  const def = defensePower(),
    dead = [],
    rNow = ruler(),
    dipLvl = rNow && rNow.alive ? lvl(rNow, "dip") : 0;
  S.world.ents.forEach((e) => {
    if (["conquered", "assimilated", "vassal"].includes(e.status)) {
      const popCap = stageBasePop(e.stage + 1) * 1.5;
      if (e.pop < popCap) e.pop = Math.min(popCap, e.pop * 1.003);
      if (newYear) {
        const amb =
          e.personality && e.personality.ambition != null
            ? e.personality.ambition
            : 0.5;
        const dipSave = Math.min(1.5, dipLvl * 0.25);
        if (e.status === "conquered") {
          let drift = 1.5 + rnd() * 2.5 + amb * 1.0 - dipSave;
          if (S.stability < 45 || S.flags.regent || def < e.mil * 1.2)
            drift += S.flags.regent ? 3 : 1.5;
          else if (def >= e.mil * 2.5 && S.stability >= 75) drift *= 0.4;
          e.rel = clamp(e.rel - Math.max(0.5, drift), -100, 100);
        } else if (e.status === "vassal") {
          let drift =
            0.5 +
            rnd() * 1.5 +
            amb * 0.8 -
            dipSave -
            (has("feudalism") ? 0.4 : 0);
          if (S.stability < 45 || S.flags.regent || prestige() < e.stage * 20)
            drift += 2;
          if (drift > 0) e.rel = clamp(e.rel - drift, -100, 100);
          else if (dipLvl >= 5 && S.stability >= 70)
            e.rel = clamp(e.rel + 0.5, -100, 100);
        }
        const canRebel =
          (e.status !== "assimilated" || e.rel < 0) &&
          (!e.truceUntil || S.tick >= e.truceUntil);
        if (canRebel && (e.rel < 25 || S.stability < 35 || S.flags.regent)) {
          let rebP = 0;
          if (e.rel < 25) rebP += (25 - e.rel) * 0.0025;
          if (S.stability < 40) rebP += (40 - S.stability) * 0.003;
          if (S.flags.regent) rebP += 0.04;
          if (e.status === "conquered") rebP *= 1.3;
          if (e.status === "vassal" && has("feudalism")) rebP *= 0.7;
          if (def > e.mil * 2) rebP *= 0.35;
          if (dipLvl > 0) rebP *= Math.max(0.5, 1 - dipLvl * 0.02);
          if (chance(clamp(rebP, 0, 0.45))) {
            e.status = "war";
            e.defeatWarned = false;
            S.warScore[e.id] = 0;
            e.rel = clamp(e.rel - 25, -100, 100);
            e.warriors = Math.max(1, Math.round(e.pop * 0.14));
            e.mil = e.warriors * (1 + e.era * 0.16) * aiWeapon(e.era);
            if (S.map && Array.isArray(S.map.tiles)) {
              const rClaim = entClaimRadius(e);
              for (let yy = e.my - rClaim; yy <= e.my + rClaim; yy++) {
                for (let xx = e.mx - rClaim; xx <= e.mx + rClaim; xx++) {
                  if (
                    Math.abs(xx - S.map.cx) <= 1 &&
                    Math.abs(yy - S.map.cy) <= 1
                  )
                    continue;
                  const keptByOther = S.world.ents.some(
                    (o) =>
                      o !== e &&
                      ["conquered", "assimilated", "vassal"].includes(
                        o.status,
                      ) &&
                      Math.abs(xx - o.mx) <= entClaimRadius(o) &&
                      Math.abs(yy - o.my) <= entClaimRadius(o),
                  );
                  if (!keptByOther) {
                    const t = tileAt(xx, yy);
                    if (t) t.owned = false;
                  }
                }
              }
              rebuildTerritory();
            }
            if (S.proclaimReady && submitted().length < S.world.ents.length) {
              S.proclaimReady = false;
              S.pendingProclaim = false;
            }
            log(
              "war",
              "🔥",
              `<b class="bad">Мятеж!</b> Подчинённый народ <b>${esc(e.name)}</b> поднял восстание и объявил войну!`,
            );
            toast(`Восстание: ${e.name}!`, "bad", "🔥");
            SFX.war();
            D.world = 1;
            D.map = 1;
            if (typeof maybeAutoPause === "function")
              maybeAutoPause("war", `Автопауза: восстание в землях ${e.name}!`);
          }
        }
      }
      return;
    }
    aiTick(e, S.tick % 4, newYear);
    if (e.pop < 1) {
      dead.push(e);
      return;
    }
    if (e.status === "war") return;
    if (e.truceUntil && S.tick < e.truceUntil) return;
    const hungry = e.food < e.pop * 1.5;
    const raidCdOk = e.lastAiRaidTick == null || S.tick - e.lastAiRaidTick >= 8;
    const minRaidRatio =
      hungry && e.personality.caution < 0.45
        ? 0.55
        : 0.85 + e.personality.caution * 0.45;
    if (
      raidCdOk &&
      (e.rel < -25 || (hungry && e.personality.aggr > 0.5)) &&
      chance(0.025 * e.personality.aggr) &&
      e.mil > def * minRaidRatio
    ) {
      e.lastAiRaidTick = S.tick;
      const wasWild = e.status === "wild";
      if (wasWild) {
        e.status = "scouted";
        D.world = 1;
        D.map = 1;
      }
      const atk = e.mil * (hungry ? 0.75 : 0.65);
      const repelP = clamp(def / (def + atk + 1), 0.15, 0.92);
      if (chance(repelP)) {
        S.stats.raidsRepelled++;
        e.mil = Math.max(1, e.mil * 0.9);
        e.rel = clamp(e.rel - 5, -100, 100);
        namedWorkers("warrior").forEach((p) => {
          let sk = "war";
          while (SKILLS[sk] && SKILLS[sk][2] && p.sk[SKILLS[sk][2]] != null)
            sk = SKILLS[sk][2];
          p.sk[sk] = (p.sk[sk] || 0) + 3;
          if (repelP < 0.75 && chance(0.2))
            p.health = clamp(p.health - (5 + irnd(8)), 0, 100);
        });
        S.flags.lastCombat = S.tick;
        log(
          "war",
          "🛡️",
          `Набег соседа (<b>${esc(e.name)}</b>${wasWild ? ", ранее неизвестного" : ""}) отбит!`,
        );
        SFX.war();
      } else {
        FOOD_ORDER.forEach((f) => addRes(f, -stock(f) * 0.15));
        S.stability = clamp(S.stability - 6, 0, 100);
        e.rel = clamp(e.rel - 8, -100, 100);
        e.food += popTotal() * 0.5;
        namedWorkers("warrior").forEach((p) => {
          let sk = "war";
          while (SKILLS[sk] && SKILLS[sk][2] && p.sk[SKILLS[sk][2]] != null)
            sk = SKILLS[sk][2];
          p.sk[sk] = (p.sk[sk] || 0) + 5;
        });
        S.flags.lastCombat = S.tick;
        const victims = alive().filter(
          (p) => p.id !== S.rulerId && age(p) >= 12,
        );
        if (victims.length && chance(0.4)) {
          const v = pick(victims);
          v.health -= 35;
          if (v.health <= 0)
            killPerson(v, v.sex === "f" ? "пала при набеге" : "пал при набеге");
        }
        log(
          "war",
          "🔥",
          `<b class="bad">Набег!</b> Воины земли <b>${esc(e.name)}</b>${hungry ? " от голода" : ""} сожгли часть запасов.`,
        );
        toast(`Набег: ${e.name}`, "bad", "🔥");
        SFX.raid();
        D.world = 1;
        if (typeof maybeAutoPause === "function")
          maybeAutoPause("war", `Автопауза: набег соседа (${e.name})!`);
      }
    }
    if (
      e.status === "scouted" &&
      e.rel < -45 &&
      chance(0.01 * e.personality.aggr) &&
      e.mil > def * 0.8
    ) {
      e.status = "war";
      e.defeatWarned = false;
      S.warScore[e.id] = 0;
      log(
        "war",
        "⚔️",
        `<b class="bad">Война! Соседи (${esc(e.name)}) идут на вас походом!</b>`,
      );
      toast(`Война: ${e.name}`, "bad", "⚔️");
      SFX.war();
      D.world = 1;
      if (typeof maybeAutoPause === "function")
        maybeAutoPause("war", `Автопауза: ${e.name} объявляет войну!`);
    }
    if (newYear)
      e.rel = clamp(
        e.rel +
          (e.status === "ally" ? 0.5 : 0) +
          (ruler() && ruler().traits.includes("kind") ? 0.3 : 0) -
          (e.personality.aggr > 0.6 ? 0.5 : 0),
        -100,
        100,
      );
  });
  if (dead.length) {
    dead.forEach((e) => {
      delete S.warScore[e.id];
      if (S.ui && S.ui.selEnt === e.id) S.ui.selEnt = null;
      if (S.autoCfg && Array.isArray(S.autoCfg.ambassadors)) {
        S.autoCfg.ambassadors = S.autoCfg.ambassadors.filter(
          (aid) => aid !== e.id,
        );
      }
      if (e.status !== "wild")
        log(
          "world",
          "🕯️",
          `Земли <b>${esc(e.name)}</b> опустели — народ угас.`,
        );
    });
    S.world.ents = S.world.ents.filter((e) => !dead.includes(e));
    D.world = 1;
    D.map = 1;
  }
  if (newYear && chance(0.05)) {
    const free = S.world.ents.filter((e) =>
      ["wild", "scouted"].includes(e.status),
    );
    if (free.length >= 2) {
      const a = pick(free),
        b = pick(free);
      if (a !== b && a.stage === b.stage) {
        const knownA = a.status !== "wild",
          knownB = b.status !== "wild";
        if (a.mil > b.mil * 2.2) {
          a.pop += b.pop;
          a.food += b.food;
          a.warriors =
            (a.warriors || 1) +
            Math.max(1, Math.round((b.warriors || 1) * 0.5));
          a.mil += b.mil * 0.5;
          if (a.biome && b.biome) {
            a.biome.trees = Math.min(
              400,
              (a.biome.trees || 0) + (b.biome.trees || 0) * 0.5,
            );
            a.biome.animals = Math.min(
              220,
              (a.biome.animals || 0) + (b.biome.animals || 0) * 0.5,
            );
            if (b.biome.water) {
              a.biome.water = true;
              a.biome.fish = Math.min(
                900,
                (a.biome.fish || 0) + (b.biome.fish || 0) * 0.5,
              );
            }
          }
          if (knownB && !knownA) a.status = "scouted";
          const bLabel = knownB
            ? `<b>${esc(b.name)}</b>`
            : "неизвестного племени";
          a.name = a.name + " и " + b.name.split(" ")[0];
          S.world.ents = S.world.ents.filter((e) => e !== b);
          if (S.ui && S.ui.selEnt === b.id)
            S.ui.selEnt = a.status !== "wild" ? a.id : null;
          if (knownA || knownB) {
            log(
              "world",
              "🌍",
              `Народ ${bLabel} поглощён соседями (<b>${esc(a.name)}</b>).`,
            );
          }
          D.world = 1;
          D.map = 1;
        } else {
          const loot = Math.min(b.food * 0.2, b.pop * 0.5);
          b.food -= loot;
          a.food += loot;
          b.pop = Math.max(0, b.pop - 1);
          if (b.pop < 1) {
            delete S.warScore[b.id];
            if (S.ui && S.ui.selEnt === b.id) S.ui.selEnt = null;
            if (S.autoCfg && Array.isArray(S.autoCfg.ambassadors)) {
              S.autoCfg.ambassadors = S.autoCfg.ambassadors.filter(
                (aid) => aid !== b.id,
              );
            }
            S.world.ents = S.world.ents.filter((e) => e !== b);
            if (knownA || knownB) {
              log(
                "war",
                "🕯️",
                `Народ ${knownB ? `<b>${esc(b.name)}</b>` : "неизвестного племени"} уничтожен в стычке с ${knownA ? `соседями (<b>${esc(a.name)}</b>)` : "неизвестным племенем"}.`,
              );
            }
            D.world = 1;
            D.map = 1;
          } else if ((knownA || knownB) && chance(0.35)) {
            const na = knownA ? `<b>${esc(a.name)}</b>` : "неизвестное племя";
            const nb = knownB ? `<b>${esc(b.name)}</b>` : "неизвестное племя";
            log(
              "war",
              "🗡️",
              `Стычка у соседей: ${na} и ${nb} сошлись в бою. Войны идут и без вас.`,
            );
          }
        }
      }
    }
  }
  const activeEnts = S.world.ents.filter(
    (e) => !["conquered", "assimilated", "vassal"].includes(e.status),
  );
  const maxRegionEnts = 7 + Math.min(5, S.stage);
  const spawnCooldownOk =
    !S.world.lastSpawnTick || S.tick - S.world.lastSpawnTick >= 16;

  if (
    activeEnts.length < 3 &&
    S.world.ents.length < maxRegionEnts &&
    spawnCooldownOk &&
    newYear &&
    chance(0.35)
  ) {
    S.world.lastSpawnTick = S.tick;
    const frontierStage = Math.max(0, S.stage - 1);
    const ent = genEntity(frontierStage, 3, irnd(6), 6, true);
    if (ent) {
      ent.pop = Math.max(4, Math.round(stageBasePop(frontierStage) * 0.45));
      ent.food = ent.pop * 5;
      ent.warriors = Math.max(1, Math.round(ent.pop * 0.1));
      ent.mil = ent.warriors * (1 + ent.era * 0.16) * aiWeapon(ent.era);
      S.world.ents.push(ent);
      log(
        "world",
        "🌍",
        S.stage >= 8
          ? "На дальних рубежах замечены слабые сигналы нового мира (метка ❔)."
          : "Из-за дальних холмов доходят слухи о новом племени (метка ❔).",
      );
      D.world = 1;
      D.map = 1;
    }
  }
  S.holdings.forEach((h) => {
    const hCap = stageBasePop(h.stage + 1) * 1.5;
    if (h.pop < hCap) h.pop = Math.min(hCap, h.pop * 1.002);
  });
}
function warsTick() {
  S.world.ents.forEach((e) => {
    if (e.status !== "war") return;
    S.flags.lastCombat = S.tick;
    const our = militaryPower(),
      their = e.mil;
    let d = ((our - their) / (our + their + 1)) * 10 + (rnd() * 6 - 3);
    const r = ruler();
    const regent =
      S.flags && S.flags.regent && S.regentId != null ? byId(S.regentId) : null;
    const leader = S.flags && S.flags.regent ? regent : r;
    if (e.leads && leader && leader.alive) {
      d += 3 + (leader.traits && leader.traits.includes("brave") ? 1.5 : 0);
      leader.health -= 2 + rnd() * 3;
      if (leader.health <= 0) {
        e.leads = false;
        killPerson(
          leader,
          leader.sex === "f" ? "пала во главе войска" : "пал во главе войска",
        );
        return;
      }
    }
    S.warScore[e.id] = (S.warScore[e.id] || 0) + d;
    const rawLoss = Math.min(S.jobs.warrior || 0, (their / (our + 1)) * 0.4);
    const lost = Math.floor(rawLoss) + (chance(rawLoss % 1) ? 1 : 0);
    if (lost > 0) {
      const deadAb = Math.min(S.demo.a, lost);
      S.jobs.warrior = Math.max(0, (S.jobs.warrior || 0) - lost);
      S.demo.a -= deadAb;
      S.stats.deaths += deadAb;
      D.people = 1;
      D.status = 1;
    }
    namedWorkers("warrior").forEach((p) => {
      let wsk = "war";
      while (SKILLS[wsk] && SKILLS[wsk][2] && p.sk[SKILLS[wsk][2]] != null)
        wsk = SKILLS[wsk][2];
      p.sk[wsk] = (p.sk[wsk] || 0) + 4;
      if (chance(0.1)) {
        p.health -= 8 + irnd(10);
        if (p.health <= 0)
          killPerson(p, p.sex === "f" ? "пала в бою" : "пал в бою");
      }
    });
    e.mil = Math.max(1, e.mil - Math.max(0, (our / (their + 1)) * 0.5));
    e.warriors = Math.max(
      1,
      e.warriors - Math.max(0, (our / (their + 1)) * 0.3),
    );
    const sc = S.warScore[e.id];
    if (sc >= 100) {
      S.stats.warsWon++;
      S.stability = clamp(S.stability + 5, 0, 100);
      const rd = rulingDyn();
      if (rd) rd.rep = clamp(rd.rep + 10, 0, 200);
      if (e.rel > 20) {
        e.status = "assimilated";
        const mig = e.joinedOnce ? 0 : Math.round(e.pop * 0.1);
        if (mig > 0) {
          e.pop = Math.max(1, e.pop - mig);
          const migKids = mig >= 4 ? Math.floor(mig * 0.25) : 0;
          S.demo.a += mig - migKids;
          S.demo.c += migKids;
        }
        log(
          "war",
          "🤝",
          `Народ <b>${esc(e.name)}</b> принимает вашу власть${mig > 0 ? ` (переселенцев: ${fmt(mig)})` : ""}.`,
        );
      } else {
        e.status = "conquered";
        const mig = e.joinedOnce ? 0 : Math.round(e.pop * 0.15);
        if (mig > 0) {
          e.pop = Math.max(1, e.pop - mig);
          const migKids = mig >= 4 ? Math.floor(mig * 0.25) : 0;
          S.demo.a += mig - migKids;
          S.demo.c += migKids;
        }
        log(
          "war",
          "🏆",
          `<b class="gold">Победа!</b> Земля <b>${esc(e.name)}</b> признаёт вашу власть.`,
        );
      }
      e.joinedOnce = true;
      e.rel = clamp(e.rel + 30, -100, 100);
      e.leads = false;
      e.defeatWarned = false;
      claimTerritory(e);
      toast(`Победа: ${e.name}`, "ok", "🏆");
      SFX.win();
      D.world = 1;
    } else if (sc <= -100) {
      e.status = "scouted";
      e.truceUntil = S.tick + 24;
      e.leads = false;
      e.defeatWarned = false;
      S.warScore[e.id] = 0;
      e.rel = clamp(Math.max(-15, e.rel + 15), -100, 100);
      const beforeFood = foodUnits();
      FOOD_ORDER.forEach((f) => addRes(f, -stock(f) * 0.3));
      const lostFood = Math.max(0, beforeFood - foodUnits());
      for (const k in S.res)
        if (RES[k] && RES[k][2] !== "food") addRes(k, -stock(k) * 0.2);
      e.food += lostFood;
      const lostPop = Math.min(
        S.demo.a,
        Math.max(1, Math.round(popTotal() * 0.1)),
      );
      if (lostPop > 0) {
        S.demo.a -= lostPop;
        S.stats.deaths += lostPop;
        let ab = S.demo.a;
        for (const j in S.jobs) {
          const take = Math.min(S.jobs[j], ab);
          S.jobs[j] = take;
          ab -= take;
        }
      }
      S.stability = clamp(S.stability - 15, 0, 100);
      const rd = rulingDyn();
      if (rd) rd.rep = Math.max(0, rd.rep - 10);
      if (S.map && Array.isArray(S.map.tiles)) {
        const outer = S.map.tiles
          .filter(
            (t) =>
              t.owned &&
              (Math.abs(t.x - S.map.cx) > 1 || Math.abs(t.y - S.map.cy) > 1),
          )
          .sort(
            (a, b) =>
              Math.hypot(a.x - e.mx, a.y - e.my) -
              Math.hypot(b.x - e.mx, b.y - e.my),
          )
          .slice(0, 3);
        outer.forEach((t) => (t.owned = false));
        if (outer.length) rebuildTerritory();
      }
      log(
        "war",
        "💀",
        `<b class="bad">Разгром!</b> Держава <b>${esc(e.name)}</b> принудила вас к тяжёлому миру (дань, потери${lostPop ? `: ${lostPop} чел.` : ""} и уступка пограничных земель).`,
      );
      toast(`Поражение: ${e.name}`, "bad", "🏳️");
      SFX.raid();
      D.world = 1;
      D.map = 1;
      D.people = 1;
      if (typeof maybeAutoPause === "function")
        maybeAutoPause("war", `Автопауза: поражение в войне с ${e.name}!`);
    } else if (sc <= -60 && !e.defeatWarned) {
      e.defeatWarned = true;
      triggerEventById("defeat", { en: e.name, eid: e.id });
    }
  });
  const warIds = new Set(
    S.world.ents.filter((e) => e.status === "war").map((e) => String(e.id)),
  );
  for (const id in S.warScore) {
    if (!warIds.has(id)) delete S.warScore[id];
  }
}
function entAction(id, act) {
  const e = S.world.ents.find((x) => x.id === id);
  if (!e) return;
  const r = ruler(),
    fail = (m) => {
      toast(m, "warn");
      SFX.error();
    };
  switch (act) {
    case "scout": {
      const c = scoutCost();
      if (foodUnits() < c) return fail(`Разведчикам требуется ${c} ед. пищи`);
      removeFood(c);
      e.status = "scouted";
      S.knowledge += 2;
      log(
        "world",
        "🧭",
        `Разведка доносит: <b>${esc(e.name)}</b> (${STAGES[Math.min(e.stage, 10)][0].toLowerCase()}), жителей: ${fmt(e.pop)}, ${e.biome.water ? "есть водоём" : "без воды"}.`,
      );
      SFX.click();
      break;
    }
    case "gift": {
      const c = 10 + S.stage * 5;
      if (foodUnits() < c) return fail(`Для дара требуется ${c} ед. пищи`);
      removeFood(c);
      const dipB = r && r.alive ? Math.round(lvl(r, "dip") * 0.35) : 0;
      const charmB = r && r.alive && r.traits.includes("charming") ? 3 : 0;
      e.rel = clamp(e.rel + 8 + dipB + charmB, -100, 100);
      log("world", "🎁", `Дары отправлены соседям (${esc(e.name)}).`);
      break;
    }
    case "trade": {
      if (e.rel < 0) return fail("При плохих отношениях торговля невозможна");
      e.status = "trade";
      log("world", "🤝", `Открыт торговый путь: <b>${esc(e.name)}</b>.`);
      break;
    }
    case "untrade":
      e.status = "scouted";
      break;
    case "ally": {
      if (e.rel < 50) return fail("Для союза нужны отношения ≥ 50");
      e.status = "ally";
      log(
        "world",
        "🕊️",
        `Заключён союз: <b>${esc(e.name)}</b>. Но союз — ещё не объединение.`,
      );
      break;
    }
    case "vassal": {
      if (["assimilated", "conquered", "vassal"].includes(e.status))
        return fail("Этот народ уже находится под вашей властью");
      if (e.status === "war") return fail("Сначала необходимо заключить мир");
      if (e.status === "wild")
        return fail("Сначала необходимо разведать этот народ");
      if (e.rel < 20) return fail("Нужны отношения ≥ 20");
      const vr = vassalReq(e);
      const forceOk =
        prestige() >= vr.minPresForForce && militaryPower() >= vr.minMil;
      if (prestige() < vr.need && !forceOk)
        return fail(
          `Недостаточно престижа (${Math.round(prestige())} из ${vr.need}) или военной мощи (${militaryPower().toFixed(1)} из ${vr.minMil.toFixed(1)})`,
        );
      if (militaryPower() < e.mil * 0.5 && prestige() < vr.need * 1.2)
        return fail(
          `Сосед не признает власть беззащитного: нужна мощь ≥ ${(e.mil * 0.5).toFixed(1)} (у вас ${militaryPower().toFixed(1)}) или престиж ≥ ${Math.round(vr.need * 1.2)} (у вас ${Math.round(prestige())})`,
        );
      S.prestigeSpent = (S.prestigeSpent || 0) + vr.cost;
      e.status = "vassal";
      e.rel = clamp(e.rel - 30, -100, 100);
      S.world.ents.forEach((o) => {
        if (o !== e && ["conquered", "vassal"].includes(o.status)) {
          o.rel = clamp(o.rel - 10, -100, 100);
        }
      });
      claimTerritory(e);
      log(
        "world",
        "👑",
        `<b>${esc(e.name)}</b> признаёт ваше старшинство (−${vr.cost} ⚜️, −30 к отн.; прочие подчинённые недовольны: −10).`,
      );
      toast(`${e.name} — вассал (−${vr.cost} ⚜️)`, "ok", "👑");
      break;
    }
    case "raid": {
      if (workersOf("warrior").count === 0) return fail("Нужны воины");
      if (["conquered", "assimilated", "vassal"].includes(e.status))
        return fail("Нельзя совершать набеги на подчинённые земли");
      if (e.truceUntil && S.tick < e.truceUntil)
        return fail("Действует перемирие!");
      if (e.lastRaidTick != null && S.tick - e.lastRaidTick < 3)
        return fail(
          "Земли соседа настороже — повторный набег возможен через " +
            (3 - (S.tick - e.lastRaidTick)) +
            " сез.",
        );
      if (foodUnits() < 5)
        return fail("Для похода требуется 5 ед. пищи на припасы отряду");

      removeFood(5);
      e.lastRaidTick = S.tick;
      e.rel = clamp(e.rel - 25, -100, 100);
      S.flags.lastCombat = S.tick;

      const rp = militaryPower(),
        tp = e.mil * 0.65;
      const winProb = clamp(rp / (rp + tp + 1), 0.15, 0.92);

      if (chance(winProb)) {
        const loot = Math.min(
          Math.max(1, e.pop * 0.12),
          (e.food || 0) * 0.35 + 6,
        );
        addRes(e.spec, Math.max(0.5, loot * 0.3));
        addRes("meat", Math.max(1, loot * 0.5));
        const popLoss = Math.max(1, Math.round(e.pop * 0.08));
        e.pop = Math.max(0, e.pop - popLoss);
        namedWorkers("warrior").forEach((p) => {
          let sk = "war";
          while (SKILLS[sk] && SKILLS[sk][2] && p.sk[SKILLS[sk][2]] != null)
            sk = SKILLS[sk][2];
          p.sk[sk] = (p.sk[sk] || 0) + 4;
          if (chance(0.25)) p.health = clamp(p.health - (8 + irnd(10)), 0, 100);
        });
        if (e.pop < 1) {
          delete S.warScore[e.id];
          if (S.ui && S.ui.selEnt === e.id) S.ui.selEnt = null;
          if (S.autoCfg && Array.isArray(S.autoCfg.ambassadors)) {
            S.autoCfg.ambassadors = S.autoCfg.ambassadors.filter(
              (aid) => aid !== e.id,
            );
          }
          S.world.ents = S.world.ents.filter((x) => x !== e);
          log(
            "war",
            "🔥",
            `<b class="bad">Поселение уничтожено!</b> После вашего набега в землях <b>${esc(e.name)}</b> не осталось ни души.`,
          );
          toast(`Уничтожено: ${e.name}`, "info", "🔥");
          SFX.war();
        } else {
          e.mil = Math.max(1, e.mil * 0.9);
          e.food = Math.max(0, e.food - loot);
          log(
            "war",
            "🗡️",
            `Набег на земли «${esc(e.name)}» увенчался успехом.`,
          );
          SFX.war();
        }
      } else {
        if ((S.jobs.warrior || 0) > 0) {
          S.jobs.warrior--;
          if (S.demo.a > 0) {
            S.demo.a--;
            S.stats.deaths++;
          }
          D.people = 1;
          D.status = 1;
        }
        S.stability = clamp(S.stability - 3, 0, 100);
        namedWorkers("warrior").forEach((p) => {
          let sk = "war";
          while (SKILLS[sk] && SKILLS[sk][2] && p.sk[SKILLS[sk][2]] != null)
            sk = SKILLS[sk][2];
          p.sk[sk] = (p.sk[sk] || 0) + 2;
          p.health = clamp(p.health - (14 + irnd(16)), 0, 100);
        });
        log(
          "war",
          "💔",
          `Набег на земли «${esc(e.name)}» был отбит с потерями.`,
        );
        SFX.error();
      }
      break;
    }
    case "unally": {
      if (e.status !== "ally")
        return fail("Вы не состоите в союзе с этим народом");
      e.status = "trade";
      e.rel = clamp(e.rel - 20, -100, 100);
      log(
        "world",
        "🕊️",
        `Союз с народом <b>${esc(e.name)}</b> расторгнут. Отношения охладели (−20).`,
      );
      SFX.click();
      break;
    }
    case "war": {
      if (workersOf("warrior").count === 0) return fail("Нужны воины");
      if (e.status === "war") return fail("Вы уже ведёте войну с этим народом");
      if (e.status === "wild")
        return fail("Сначала необходимо разведать этот народ");
      if (["conquered", "assimilated", "vassal"].includes(e.status))
        return fail("Этот народ уже признал вашу власть");
      if (e.status === "ally")
        return fail(
          "Нельзя объявить войну союзнику — сначала расторгните союз",
        );
      if (e.truceUntil && S.tick < e.truceUntil)
        return fail(
          "Действует перемирие (осталось " + (e.truceUntil - S.tick) + " сез.)",
        );

      e.status = "war";
      e.defeatWarned = false;
      S.warScore[e.id] = 0;
      e.rel = clamp(e.rel - 40, -100, 100);
      log(
        "war",
        "⚔️",
        `<b>${esc(S.setName)} объявляет войну! Цель: ${esc(e.name)}.</b>`,
      );
      SFX.war();
      break;
    }
    case "peace": {
      if (e.status !== "war")
        return fail("Заключить мир можно только во время войны");
      const sc = S.warScore[e.id] || 0;
      if (sc < -20) {
        return fail(
          "Враг побеждает и отвергает белый мир! Отдайте дань или сражайтесь.",
        );
      }
      e.status = "scouted";
      e.truceUntil = S.tick + 20;
      e.rel = clamp(e.rel + 10, -100, 100);
      e.leads = false;
      e.defeatWarned = false;
      S.warScore[e.id] = 0;
      log(
        "war",
        "🕊️",
        `Заключён белый мир с народом <b>${esc(e.name)}</b>. Объявлено перемирие.`,
      );
      SFX.click();
      break;
    }
    case "assimilate": {
      if (["assimilated", "conquered", "vassal"].includes(e.status))
        return fail("Этот народ уже вошёл в состав вашей державы");
      if (e.status === "war")
        return fail("Нельзя ассимилировать врага во время войны");
      if (e.status === "wild")
        return fail("Сначала необходимо разведать этот народ");
      if (e.rel < 60) return fail("Нужны отношения ≥ 60");

      const fc = 30 + S.stage * 10;
      if (S.knowledge >= 15) S.knowledge -= 15;
      else if (foodUnits() >= fc) removeFood(fc);
      else return fail(`Требуется 15 ед. знаний или ${fc} ед. пищи`);

      e.status = "assimilated";
      e.rel = 100;
      const migrants = e.joinedOnce ? 0 : Math.max(1, Math.round(e.pop * 0.3));
      if (migrants > 0) {
        e.pop = Math.max(1, e.pop - migrants);
        const migKids = migrants >= 4 ? Math.floor(migrants * 0.25) : 0;
        S.demo.a += migrants - migKids;
        S.demo.c += migKids;
      }
      e.joinedOnce = true;
      claimTerritory(e);
      log(
        "world",
        "🤝",
        `Народ <b>${esc(e.name)}</b> вливается в вашу державу${migrants > 0 ? ` (переселенцев: ${migrants})` : ""}.`,
      );
      toast(`Соседи (${e.name}) присоединились`, "ok", "🤝");
      SFX.win();
      break;
    }
    case "marry": {
      if (!r || !r.alive || r.spouse != null)
        return fail("Правитель уже в браке");
      if (e.status === "wild")
        return fail("Сначала необходимо разведать этот народ");
      if (e.status === "war")
        return fail("Нельзя заключить брак во время войны");
      if (e.rel < 0)
        return fail("При плохих отношениях (ниже 0) брачный союз невозможен");
      const marryCost = 12 + S.stage * 5;
      if (foodUnits() < marryCost)
        return fail(`Для свадебного пира требуется ${marryCost} ед. пищи`);
      removeFood(marryCost);
      const nm = pick(r.sex === "m" ? NAMES_F : NAMES_M);
      const sp = newPerson({
        name: nm,
        sex: r.sex === "m" ? "f" : "m",
        age: 18 + irnd(8),
        sk: { lore: 30 + irnd(30) },
        traits: ["kind"],
        dyn: r.dyn,
      });
      sp.spouse = r.id;
      r.spouse = sp.id;
      e.rel = clamp(e.rel + 20, -100, 100);
      log(
        "rod",
        "💞",
        `Династический брак: ${esc(nm)} из земель «${esc(e.name)}» (+20 к отн.).`,
      );
      SFX.birth();
      break;
    }
    case "lead": {
      if (!r || !r.alive) return fail("Нет правителя, чтобы возглавить поход");
      if (age(r) < 16) {
        const regent = S.regentId != null ? byId(S.regentId) : null;
        if (!regent || !regent.alive)
          return fail("Малолетний правитель не может вести войско без регента");
        e.leads = true;
        log(
          "war",
          "👑",
          `Регент <b>${esc(regent.name)}</b> возглавляет поход от имени юного правителя.`,
        );
        break;
      }
      e.leads = true;
      log("war", "👑", `${esc(r ? r.name : "Правитель")} возглавляет поход.`);
      break;
    }
    case "unlead":
      e.leads = false;
      break;
  }
  markAll();
  renderAll();
}

/* === БЕЗОПАСНЫЙ ЭКСПОРТ ДЛЯ VITEST (в браузере module не определён, блок пропускается) === */
/* === НЕ УДАЛЯТЬ, НУЖНО ДЛЯ ТЕСТИРОВАНИЯ === */
if (typeof module !== "undefined" && module.exports) {
  Object.assign(globalThis, {
    aiWeapon,
    aiTechIdx,
    genEntity,
    genRegion,
    aiTick,
    knMultAI,
    worldTick,
    warsTick,
    entAction,
  });
  module.exports = { aiWeapon, aiTechIdx, knMultAI };
}
