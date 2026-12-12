"use strict";
/* ============================ ДОБЫЧА И СТРОЙКА ============================ */
function toolMult(job) {
  const w = Math.max(1, workersOf(job).count);
  const axes = stock("axe") + stock("bronzetool") * 2;
  let m = 1;
  if (job === "wood" || job === "knap") m = 1 + 0.2 * Math.min(2, axes / w);
  if (job === "hunt") {
    m *= 1 + 0.25 * Math.min(1, stock("spear") / w);
    if (has("dog")) m *= 1.15;
  }
  if (job === "fish") m *= 1 + 0.2 * Math.min(4, stock("net") / w);
  if (job === "farmer") {
    m *= 1 + 0.25 * Math.min(3, bcount("field"));
    m *= 1 + 0.3 * Math.min(3, stock("plow"));
    if (has("aqueduct")) m *= 1.1;
  }
  if (job === "herder") m *= 1 + 0.3 * Math.min(2, bcount("pen"));
  if (job === "miner" && bcount("mine") > 0)
    m *= 1 + 0.5 * Math.min(5, bcount("mine"));
  if (job === "sailor") {
    m *= 1 + 0.2 * Math.min(3, stock("sail"));
    if (bcount("port") > 0) m *= 1 + 0.5 * Math.min(2, bcount("port"));
  }
  m *= 1 + 0.15 * Math.min(2, bcount("power"));
  if (has("robotics")) m *= 1.2;
  if (FOOD_JOBS.includes(job)) m *= DIFF[S.diff].food;
  if (S.flags.regent) m *= 0.85;
  if (S.flags.usurpUntil && S.tick < S.flags.usurpUntil) m *= 0.85;
  return m;
}
/* Каменное дело ускоряет стройку: +2%/ур. обработки камня, +5%/ур. каменного дела, +8%/ур. зодчества. */
function constructCoeff() {
  let knap = 0,
    mason = 0,
    arch = 0;
  alive()
    .filter((p) => p.job === "builder" || p.job === "knap")
    .forEach((p) => {
      knap = Math.max(knap, lvl(p, "knap"));
      mason = Math.max(mason, lvl(p, "mason"));
      arch = Math.max(arch, lvl(p, "arch"));
    });
  let c = 1 + knap * 0.02 + mason * 0.05 + arch * 0.08;
  if (has("construction")) c *= 1.25;
  if (has("concrete")) c *= 1.4;
  if (has("gothic")) c *= 1.15;
  if (has("railway")) c *= 1.4;
  return Math.min(6, c);
}
function minerYields() {
  const y = { stone: 0.5, sand: 1 };
  if (has("mining")) {
    y.copperOre = 1.2;
    y.tinOre = 0.7;
    y.coal = 0.4;
  }
  if (has("iron_t")) y.ironOre = 1.2;
  if (has("gunpowder")) {
    y.saltpeter = 0.7;
    y.sulfur = 0.4;
  }
  if (has("petrochem")) y.oil = 1.4;
  if (has("electricity")) y.bauxite = 1;
  if (has("atom_t")) y.uranium = 0.6;
  return y;
}
function produce(s) {
  let foodIn = 0,
    knIn = 0;
  const heat = warHeat();
  S.trend.huntMeat = 0;
  S.trend.fishMeat = 0;
  S.trend.felled = 0;
  S.trend.planted = 0;
  S.trend.caught = 0;
  S.trend.killed = 0;
  for (const j in JOBS) {
    const ready = jobReady(j);
    if (!ready.ok) continue;
    const w = workersOf(j);
    if (w.count === 0) continue;
    const def = JOBS[j],
      tm = toolMult(j),
      sm = skillMult(w.avg);
    const power = w.count * sm * tm;
    if (j === "hunt") {
      const eco = typeof isAutoOn === "function" && isAutoOn("ecoGuard");
      const attempts = Math.max(1, Math.round(w.count * sm));
      for (let i = 0; i < attempts; i++) {
        if (eco && T.animalTotal <= 6) break;
        const r = huntOnce(tm * sm, eco ? 2 : 0);
        if (r && !r.miss) {
          const a = ANIMALS[r.sp];
          addRes("meat", a.meat);
          addRes("hides", a.hide);
          addRes("bone", a.bone);
          foodIn += a.meat;
          S.trend.huntMeat += a.meat;
          S.trend.killed++;
          if (
            chance(
              (a.danger * 0.12) /
                (1 + Math.min(3, stock("spear") / Math.max(1, w.count))),
            )
          ) {
            const aliveHunters = w.named.filter((p) => p.alive);
            if (
              aliveHunters.length &&
              chance(aliveHunters.length / Math.max(1, w.count))
            ) {
              const hunter = pick(aliveHunters);
              hunter.health -= 18 + irnd(18);
              log(
                "people",
                "🤕",
                `${esc(hunter.name)} ${hunter.sex === "f" ? "ранена" : "ранен"} зверем (${a.n}).`,
              );
              if (hunter.health <= 0)
                killPerson(
                  hunter,
                  hunter.sex === "f" ? "погибла на охоте" : "погиб на охоте",
                );
            } else if (S.demo.a > 0 && chance(0.25)) {
              S.demo.a--;
              if ((S.jobs.hunt || 0) > 0) S.jobs.hunt--;
              S.stats.deaths++;
              log("people", "💀", `Охотник погиб на охоте (${a.n}).`);
              D.people = 1;
              D.status = 1;
            }
          }
        }
      }
    } else if (j === "fish") {
      const eco = typeof isAutoOn === "function" && isAutoOn("ecoGuard");
      const attempts = Math.max(1, Math.round(w.count * 3 * sm));
      for (let i = 0; i < attempts; i++) {
        if (eco && T.fishTotal <= 12) break;
        const r = fishOnce(tm * sm, eco ? 2 : 0);
        if (r && !r.miss) {
          const ft = fishTable(),
            f = ft[r.sp] || FISH[r.sp];
          if (f) {
            addRes("fish", f.meat);
            foodIn += f.meat;
            S.trend.fishMeat += f.meat;
            S.trend.caught++;
          }
        }
      }
    } else if (j === "wood") {
      const eco = typeof isAutoOn === "function" && isAutoOn("ecoGuard");
      const maxCut = eco ? Math.max(0, T.trees - 15) : Infinity;
      const fell = takeTrees(Math.min(power * 1.0, maxCut));
      addRes("wood", fell * 3);
      addRes("sticks", fell * 2);
      S.trend.felled += fell;
    } else if (j === "knap" || j === "miner") {
      const y = j === "miner" ? minerYields() : def.y(s);
      for (const r in y) {
        const got = takeMin(r, y[r] * power);
        addRes(r, got);
      }
    } else if (j === "gather") {
      const y = def.y(s);
      const b =
        typeof takeFlora === "function"
          ? takeFlora("berry", "berryCap", y.berries * power)
          : Math.min(y.berries * power, T.berryCap * sm * tm);
      const f =
        typeof takeFlora === "function"
          ? takeFlora("fiber", "fiberCap", y.fiber * power)
          : Math.min(y.fiber * power, T.fiberCap * sm * tm);
      const h =
        typeof takeFlora === "function"
          ? takeFlora("herb", "herbCap", y.herbs * power)
          : Math.min(y.herbs * power, T.herbCap * sm * tm);
      addRes("berries", b);
      addRes("fiber", f);
      addRes("herbs", h);
      foodIn += b;
    } else if (j === "forester") {
      const n = plantTrees(power * 3 * (1 + bcount("nursery")));
      S.trend.planted += n;
    } else if (j === "fishfarmer") {
      stockFish(power * 4 * (1 + bcount("fishpond")));
    } else if (j === "herder") {
      const y = def.y(s);
      for (const r in y) {
        const amt = y[r] * power;
        addRes(r, amt);
        if (RES[r][2] === "food") foodIn += amt * RES[r][4];
      }
      if (bcount("pen") > 0) stockAnimals(power * 0.6);
    } else {
      const y = def.y(s);
      for (const r in y) {
        const amt = y[r] * power;
        addRes(r, amt);
        if (RES[r][2] === "food") foodIn += amt * RES[r][4];
      }
    }
    if (def.kn) {
      let k = def.kn * power;
      const curN = w.named.filter(
        (p) => p.traits && p.traits.includes("curious"),
      ).length;
      if (curN > 0 && w.count > 0) k *= 1 + (0.2 * curN) / w.count;
      if (j === "scientist") k *= 1 + 0.3 * Math.min(3, bcount("uni"));
      knIn += k;
    }
    w.named.forEach((p) => {
      let sk = def.sk;
      while (SKILLS[sk] && SKILLS[sk][2] && p.sk[SKILLS[sk][2]] != null)
        sk = SKILLS[sk][2];
      let g = 3 + rnd() * 3;
      if (j === "warrior") g *= heat;
      if (j === "healer") g = 2 + rnd() * 1.5;
      if (p.traits && p.traits.includes("diligent")) g *= 1.2;
      if (p.traits && p.traits.includes("lazy")) g *= 0.85;
      if (j === "warrior" && p.traits && p.traits.includes("brave")) g *= 1.25;
      const ch = p.childApprentice != null ? byId(p.childApprentice) : null;
      if (ch && ch.alive && age(ch) < 16) {
        let csk = JOBS[j].sk;
        while (SKILLS[csk] && SKILLS[csk][2] && ch.sk[SKILLS[csk][2]] != null)
          csk = SKILLS[csk][2];
        ch.sk[csk] = (ch.sk[csk] || 0) + g * 0.3;
        g *= 0.7;
      }
      p.sk[sk] = (p.sk[sk] || 0) + g;
    });
  }
  if (heat > 1 && !S.flags.heatLogged) {
    S.flags.heatLogged = true;
    log("war", "⚔️", "<b>Война куёт воинов:</b> опыт воинского дела ×2.5.");
  }
  if (heat === 1) S.flags.heatLogged = false;
  addRes("meat", Math.min(6, stock("trap")) * 0.4);
  foodIn += Math.min(6, stock("trap")) * 0.4;
  knIn += bcount("hearth") * 0.5 + bcount("library") * 1.5 + bcount("uni") * 4;
  const r = ruler();
  const regent =
    S.flags && S.flags.regent && S.regentId != null ? byId(S.regentId) : null;
  const effLeader = regent && regent.alive ? regent : r;
  if (effLeader && effLeader.alive) {
    knIn +=
      0.2 +
      (effLeader.traits.includes("wise") ? 0.4 : 0) +
      (effLeader.traits.includes("curious") ? 0.2 : 0);
    let rsk = "rule";
    while (
      SKILLS[rsk] &&
      SKILLS[rsk][2] &&
      effLeader.sk[SKILLS[rsk][2]] != null
    )
      rsk = SKILLS[rsk][2];
    effLeader.sk[rsk] = (effLeader.sk[rsk] || 0) + 2.5;
  }
  knIn += 0.1 + Math.min(2, popTotal() * 0.008);
  knIn *= knMult() * DIFF[S.diff].kn;
  if (r && r.alive && r.traits.includes("farsight")) knIn *= 1.15;
  knIn *= 1 + 0.05 * Math.min(10, stock("book"));
  if (has("math")) knIn *= 1.15;
  if (has("printing")) knIn *= 1.2;
  if (has("internet")) knIn *= 1.3;
  let tributeFood = 0,
    tributeKn = 0;
  const leaderDip = effLeader && effLeader.alive ? lvl(effLeader, "dip") : 0;
  const tradeMult =
    1 +
    leaderDip * 0.02 +
    (has("coin") ? 0.25 : 0) +
    (has("banking") ? 0.5 : 0) +
    (has("trireme") ? 0.3 : 0) +
    (has("ocean") ? 0.3 : 0) +
    (has("roads") ? 0.1 : 0) +
    0.2 * Math.min(3, stock("sail")) +
    0.5 * Math.min(2, bcount("port"));
  let tradeN = 0,
    subN = 0,
    holdN = 0;
  const specGain = {};
  const addSpec = (id, amt) => {
    if (id && RES[id]) specGain[id] = (specGain[id] || 0) + amt;
  };
  S.world.ents.forEach((e) => {
    if (e.status === "trade") {
      const dim = 1 / (1 + 0.2 * tradeN++);
      addSpec(e.spec, 0.5 * tradeMult * dim);
      tributeFood += 0.4 * tradeMult * dim;
      tributeKn += 0.15 * dim;
      e.rel = clamp(e.rel + 0.3, -100, 100);
    }
    if (["vassal", "conquered", "assimilated"].includes(e.status)) {
      const dim = 1 / (1 + 0.2 * subN++);
      const m =
        (has("feudalism") ? 1.3 : 1) *
        (has("railway") ? 1.3 : 1) *
        (has("moon") ? 1.5 : 1);
      tributeFood += (e.stage + 1) * 0.6 * m * dim;
      addSpec(e.spec, 0.35 * m * dim);
      tributeKn += (e.stage + 1) * 0.12 * m * dim;
    }
  });
  S.holdings.forEach((h) => {
    const dim = 1 / (1 + 0.15 * holdN++);
    tributeFood += (h.stage + 1) * 0.5 * dim;
    tributeKn += (h.stage + 1) * 0.1 * dim;
    addSpec(h.spec, 0.3 * dim);
  });
  tributeFood = Math.min(50, tributeFood);
  tributeKn = Math.min(12, tributeKn);
  for (const k in specGain) addRes(k, Math.min(6, specGain[k]));
  foodIn += tributeFood;
  knIn += tributeKn;
  if (tributeFood > 0) {
    addRes("meat", (tributeFood * 0.5) / RES.meat[4]);
    addRes("grain", (tributeFood * 0.5) / RES.grain[4]);
  }
  const healers = workersOf("healer");
  alive().forEach((p) => {
    p.health = clamp(p.health + 1, 0, 100);
  });
  if (healers.count > 0) {
    const wounded = alive()
      .filter((p) => p.health < 100)
      .sort((a, b) => a.health - b.health)
      .slice(0, Math.round(healers.count * 2));
    const baseBonus = has("medicine") ? 4 : 2;
    const maxBonus = Math.min(8, baseBonus * skillMult(healers.avg));
    let patientsTreated = 0;
    wounded.forEach((p) => {
      let healAmt = 0.5;
      if (stock("herbs") >= 0.5) {
        addRes("herbs", -0.5);
        healAmt = maxBonus;
        patientsTreated++;
      }
      p.health = clamp(p.health + healAmt, 0, 100);
    });
    if (patientsTreated > 0) {
      const burst = Math.min(6, patientsTreated * 1.5);
      namedWorkers("healer").forEach((hl) => {
        let sk = "heal";
        while (SKILLS[sk] && SKILLS[sk][2] && hl.sk[SKILLS[sk][2]] != null)
          sk = SKILLS[sk][2];
        hl.sk[sk] = (hl.sk[sk] || 0) + burst;
      });
    }
  }
  toolWearTick(s, heat);
  if (typeof floraSeasonTick === "function") floraSeasonTick(s);
  S.trend.food = foodIn;
  S.trend.kn = knIn;
  S.trend.foodIn = foodIn;
  S.trend.spoil = 0;
}

function toolWearTick(s, heat) {
  const wear = (id, prob) => {
    if (stock(id) >= 1 && prob > 0 && chance(Math.min(0.9, prob)))
      addRes(id, -1);
  };
  const axeUsers = workersOf("wood").count + workersOf("knap").count;
  if (axeUsers > 0) {
    wear("axe", 0.02 * Math.min(axeUsers, stock("axe")));
    wear("bronzetool", 0.01 * Math.min(axeUsers, stock("bronzetool") * 2));
  }
  const hunters = workersOf("hunt").count;
  if (hunters > 0) wear("spear", 0.03 * Math.min(hunters, stock("spear")));
  const fishers = workersOf("fish").count;
  if (fishers > 0) wear("net", 0.03 * Math.min(fishers, stock("net")));
  const farmers = workersOf("farmer").count;
  if (farmers > 0) wear("plow", 0.015 * Math.min(farmers, stock("plow")));
  const sailors = workersOf("sailor").count;
  if (sailors > 0) wear("sail", 0.015 * Math.min(sailors, stock("sail")));
  if (stock("trap") >= 1) wear("trap", 0.02 * Math.min(6, stock("trap")));
  if (foodUnits() > 0) {
    wear("basket", 0.008 * Math.min(4, stock("basket")));
    wear("pot", 0.004 * Math.min(4, stock("pot")));
  }
  if (heat > 1 && workersOf("warrior").count > 0) {
    const wc = workersOf("warrior").count;
    for (const wId of ["musket", "steelsword", "bronzesword", "spear"]) {
      if (stock(wId) >= 1) {
        wear(wId, 0.03 * Math.min(wc, stock(wId)));
        break;
      }
    }
    wear("armor", 0.02 * Math.min(wc, stock("armor")));
  }
}
function applySpoilage() {
  let spoilMult =
    1 -
    Math.min(
      0.85,
      bcount("store") * 0.1 +
        bcount("hearth") * 0.05 +
        Math.min(4, stock("basket")) * 0.02 +
        Math.min(4, stock("pot")) * 0.03 +
        (has("drying") ? 0.1 : 0),
    );
  const rr = ruler();
  if (rr && rr.alive && rr.traits && rr.traits.includes("thrifty"))
    spoilMult *= 0.85;
  let spoil = 0;
  for (const f of FOOD_ORDER) {
    const loss = ((stock(f) * RES[f][3]) / 400) * spoilMult;
    addRes(f, -loss);
    spoil += loss * RES[f][4];
  }
  return spoil;
}
function consume(s) {
  let need = 0;
  alive().forEach(
    (p) =>
      (need +=
        (age(p) < 12 ? 0.5 : 1) *
        (p.traits && p.traits.includes("ascetic") ? 0.7 : 1)),
  );
  if (!S.demo || typeof S.demo !== "object") S.demo = { a: 0, c: 0, e: 0 };
  S.demo.a = Math.max(0, Number(S.demo.a) || 0);
  S.demo.c = Math.max(0, Number(S.demo.c) || 0);
  S.demo.e = Math.max(0, Number(S.demo.e) || 0);
  need += S.demo.a + S.demo.e + S.demo.c * 0.5;
  const clothed = stock("clothes") >= popTotal() * 0.3;
  if (s === 3) {
    need *= clothed ? 1.1 : 1.3;
    if (stock("clothes") >= 1) {
      const w = Math.min(stock("clothes"), popTotal() * 0.01);
      const lost = Math.floor(w) + (chance(w % 1) ? 1 : 0);
      if (lost > 0) addRes("clothes", -lost);
    }
  }
  if (!Number.isFinite(need) || need < 0) need = 0;
  S.trend.need = need;
  const beforeFood = foodUnits();
  const lacked = !removeFood(need);
  S.trend.food -= beforeFood - foodUnits();
  const spoil = applySpoilage();
  S.trend.spoil = spoil;
  S.trend.food -= spoil;
  if (lacked) {
    S.hunger++;
    S.stability = clamp(S.stability - 4, 0, 100);
    alive().forEach((p) => (p.health = clamp(p.health - 5, 0, 100)));
    if (S.hunger === 1)
      log(
        "people",
        "🍽️",
        "<b class='bad'>Голод.</b> Пищи не хватило — в народе растёт недовольство правителем.",
      );
    if (S.hunger === 1 && typeof maybeAutoPause === "function")
      maybeAutoPause("crisis", "Автопауза: в поселении начался голод!");
    const r = ruler();
    if (r && r.alive && r.health <= 0)
      killPerson(r, r.sex === "f" ? "угасла от голода" : "угас от голода");
  } else S.hunger = 0;
  if (popTotal() <= 0) {
    gameOverFn("Народ вымер. Последний костёр погас над пустой землёй.");
    return;
  }
  const curR = ruler();
  if (
    popTotal() === 1 &&
    curR &&
    curR.alive &&
    spouseOf(curR) == null &&
    age(curR) >= 50
  ) {
    gameOverFn(
      "Последний хранитель костра остался один на склоне лет. Род угас без потомков.",
    );
    return;
  }
  S.stats.peakPop = Math.max(S.stats.peakPop || 0, realmPop());
}
const RAW_RESERVE_KEYS = new Set([
  "wood",
  "sticks",
  "flint",
  "stone",
  "clay",
  "fiber",
  "hides",
  "coal",
  "sand",
  "copperOre",
  "tinOre",
  "ironOre",
  "oil",
  "grain",
]);

function canPayWithReserve(cost, minKeep) {
  if (!canPay(cost)) return false;
  if (!minKeep || minKeep <= 0) return true;
  for (const k in cost) {
    if (!RAW_RESERVE_KEYS.has(k)) continue;
    const keep =
      k === "coal" ? (stock("wood") > 10 ? 0 : Math.min(2, minKeep)) : minKeep;
    if (stock(k) - cost[k] < keep) return false;
  }
  return true;
}

function autoToolTarget(id) {
  if (S && S.autoLim && typeof S.autoLim[id] === "number") return S.autoLim[id];
  if (typeof ITEM_CAPS !== "undefined" && ITEM_CAPS[id] != null)
    return ITEM_CAPS[id];
  if (id === "sharp" || id === "cord") return 4;
  if (id === "axe")
    return Math.max(
      stock("bronzetool") > 0 ? 0 : 1,
      (workersOf("wood").count + workersOf("knap").count) * 2 -
        stock("bronzetool") * 2,
    );
  if (id === "spear")
    return Math.max(1, workersOf("hunt").count + workersOf("warrior").count);
  if (id === "net") return T && T.water ? workersOf("fish").count * 4 : 0;
  if (id === "clothes") return Math.ceil(popTotal() * 0.35);
  return getAutoLimit(id);
}

function runAutoRecipe(r, targetLim, rawMin, runsCap, job) {
  if (!r || !recUnlocked(r)) return;
  let runs = runsCap;
  while (runs-- > 0) {
    if (targetLim != null && stock(r.o) >= targetLim) break;
    if (!canPayWithReserve(r.in, rawMin)) break;
    pay(r.in);
    addRes(r.o, r.q);
    S.stats.crafts[r.o] = (S.stats.crafts[r.o] || 0) + r.q;
    namedWorkers(job).forEach((p) => {
      let sk = JOBS[job].sk;
      while (SKILLS[sk] && SKILLS[sk][2] && p.sk[SKILLS[sk][2]] != null)
        sk = SKILLS[sk][2];
      p.sk[sk] = (p.sk[sk] || 0) + 1.5;
    });
  }
}

function autoCraftTick() {
  if (S.autoCfg && !S.autoCfg.master) return;
  const useLim = typeof isAutoOn === "function" && isAutoOn("craftLimits");
  const rawMin = useLim && S.autoCfg ? S.autoCfg.craftRawMin : 0;
  const cap = 1 + bcount("workshop") + bcount("forge") + bcount("factory");

  // 1. Обычные авто-рецепты Кузницы и Фабрики (S.auto[r.o])
  RECIPES.forEach((r) => {
    if (!r.auto || !S.auto[r.o] || !recUnlocked(r) || bcount(r.auto) === 0)
      return;
    const runs = Math.min(8, cap * (has("conveyor") ? 2 : 1));
    const job =
      r.auto === "forge"
        ? "smelter"
        : r.cat === "Машины" || r.o === "chip" || r.o === "ai"
          ? "engineer"
          : "craft";
    const lim = useLim ? getAutoLimit(r.o) : null;
    runAutoRecipe(r, lim, rawMin, runs, job);
  });

  // 2. Авто-переработка пищи (мука, хлеб, сыр)
  if (typeof isAutoOn === "function" && isAutoOn("autoFoodCraft")) {
    const foodCap = Math.min(4, 1 + bcount("hearth") + bcount("workshop"));
    ["flour", "bread", "cheese"].forEach((id) => {
      const r = RECIPES.find((x) => x.o === id);
      const lim = useLim ? getAutoLimit(id) : null;
      runAutoRecipe(r, lim, rawMin, foodCap, "craft");
    });
  }

  // 3. Авто-поддержание базовых инструментов и полуфабрикатов
  if (typeof isAutoOn === "function" && isAutoOn("autoToolsCraft")) {
    const toolCap = Math.min(3, 1 + bcount("workshop"));
    [
      "sharp",
      "cord",
      "basket",
      "pot",
      "trap",
      "net",
      "axe",
      "spear",
      "clothes",
    ].forEach((id) => {
      const r = RECIPES.find((x) => x.o === id);
      const target = autoToolTarget(id);
      if (target > 0) runAutoRecipe(r, target, rawMin, toolCap, "craft");
    });
  }
}

function pickBestFoodJob(eco, s) {
  const order =
    s === 3
      ? ["fish", "herder", "gather", "hunt", "farmer"]
      : ["fish", "herder", "farmer", "gather", "hunt"];
  for (const j of order) {
    if (!jobReady(j).ok) continue;
    if (eco && j === "hunt" && T && T.animalTotal <= 10) continue;
    if (eco && j === "fish" && T && T.fishTotal <= 20) continue;
    return j;
  }
  return jobReady("gather").ok ? "gather" : null;
}

function autoWorkersTick(s) {
  if (!S || !S.autoCfg || !S.autoCfg.master) return;
  if (!S.autoMem) S.autoMem = {};
  const eco = isAutoOn("ecoGuard");

  // 1. При истощении леса/рыбы переводим лишних добытчиков в восстановление
  if (eco) {
    if (
      T &&
      T.trees <= 20 &&
      (S.jobs.wood || 0) > 0 &&
      jobReady("forester").ok
    ) {
      const move = S.jobs.wood;
      S.jobs.wood = 0;
      S.jobs.forester = (S.jobs.forester || 0) + move;
    }
    if (
      T &&
      T.water &&
      T.fishTotal <= 25 &&
      (S.jobs.fish || 0) > 0 &&
      jobReady("fishfarmer").ok
    ) {
      const move = S.jobs.fish;
      S.jobs.fish = 0;
      S.jobs.fishfarmer = (S.jobs.fishfarmer || 0) + move;
    }
  }

  // 2. Временный резерв строителей на время активной стройки
  if (isAutoOn("builderReserve") && jobReady("builder").ok) {
    if (S.queue.length > 0) {
      const list = S.autoMem.borrowedBuildersList || [];
      const curBuilders = workersOf("builder").count;
      let need = Math.max(0, 2 - curBuilders);
      if (need > 0 && list.length === 0) {
        const borrowed = [];
        const free = assigned().abstractFree;
        if (free > 0) {
          const take = Math.min(need, free);
          S.jobs.builder = (S.jobs.builder || 0) + take;
          borrowed.push({ from: "_free", n: take });
          need -= take;
        }
        const donors = ["gather", "wood", "knap", "craft"];
        for (const d of donors) {
          if (need <= 0) break;
          const keep = d === "gather" ? 1 : 0;
          const avail = Math.max(0, (S.jobs[d] || 0) - keep);
          if (avail > 0) {
            const take = Math.min(need, avail);
            S.jobs[d] -= take;
            S.jobs.builder = (S.jobs.builder || 0) + take;
            borrowed.push({ from: d, n: take });
            need -= take;
          }
        }
        if (borrowed.length) S.autoMem.borrowedBuildersList = borrowed;
      }
    } else if (
      Array.isArray(S.autoMem.borrowedBuildersList) &&
      S.autoMem.borrowedBuildersList.length > 0
    ) {
      S.autoMem.borrowedBuildersList.forEach((item) => {
        const fromBld = Math.min(item.n, S.jobs.builder || 0);
        if (fromBld > 0) S.jobs.builder -= fromBld;
        if (item.from !== "_free") {
          const fromFree = Math.min(item.n - fromBld, assigned().abstractFree);
          const totalBack = fromBld + fromFree;
          if (totalBack > 0)
            S.jobs[item.from] = (S.jobs[item.from] || 0) + totalBack;
        }
      });
      S.autoMem.borrowedBuildersList = [];
    }
  }

  // 3. Зимняя страховка по еде
  if (isAutoOn("winterFood")) {
    const needWinter =
      s === 3 &&
      ((S.trend.food || 0) < 0 ||
        foodUnits() < (S.trend.need || popTotal()) * 5);
    if (
      needWinter &&
      (!S.autoMem.winterShifts || !S.autoMem.winterShifts.length)
    ) {
      const foodJob = pickBestFoodJob(eco, s);
      if (foodJob) {
        let shiftNeed = Math.max(1, Math.ceil(S.demo.a * 0.25));
        const shifts = [];
        for (const d of ["wood", "knap", "craft", "miner", "keeper"]) {
          if (shiftNeed <= 0) break;
          const avail = S.jobs[d] || 0;
          if (avail > 0) {
            const take = Math.min(shiftNeed, avail);
            S.jobs[d] -= take;
            S.jobs[foodJob] = (S.jobs[foodJob] || 0) + take;
            shifts.push({ from: d, to: foodJob, n: take });
            shiftNeed -= take;
          }
        }
        if (shifts.length) S.autoMem.winterShifts = shifts;
      }
    } else if (
      s !== 3 &&
      Array.isArray(S.autoMem.winterShifts) &&
      S.autoMem.winterShifts.length > 0
    ) {
      S.autoMem.winterShifts.forEach((item) => {
        const fromJob = Math.min(item.n, S.jobs[item.to] || 0);
        if (fromJob > 0) S.jobs[item.to] -= fromJob;
        const fromFree = Math.min(item.n - fromJob, assigned().abstractFree);
        const totalBack = fromJob + fromFree;
        if (totalBack > 0)
          S.jobs[item.from] = (S.jobs[item.from] || 0) + totalBack;
      });
      S.autoMem.winterShifts = [];
    }
  }

  // 3.5. Мобилизация во время войны
  if (typeof isAutoOn === "function" && isAutoOn("autoWarReinforce")) {
    const atWar =
      S.world &&
      Array.isArray(S.world.ents) &&
      S.world.ents.some((e) => e.status === "war");
    if (atWar && jobReady("warrior").ok) {
      const targetWar = Math.max(2, Math.ceil(popTotal() * 0.15));
      const curWar = workersOf("warrior").count;
      const free = assigned().abstractFree;
      if (curWar < targetWar && free > 0) {
        const take = Math.min(targetWar - curWar, free);
        S.jobs.warrior = (S.jobs.warrior || 0) + take;
        S.autoMem.warRecruited = (S.autoMem.warRecruited || 0) + take;
      }
    } else if (!atWar && (S.autoMem.warRecruited || 0) > 0) {
      const back = Math.min(S.autoMem.warRecruited, S.jobs.warrior || 0);
      if (back > 0) S.jobs.warrior -= back;
      S.autoMem.warRecruited = 0;
    }
  }

  // 4. Занять свободные руки работой
  if (isAutoOn("idleAssign")) {
    const mode = S.autoCfg.idleAssign;
    let ab = assigned().abstractFree;
    const pickJob = () => {
      if (mode === "food") return pickBestFoodJob(eco, s);
      if (mode === "balanced") {
        if (
          (S.trend.food || 0) < 0 ||
          foodUnits() < (S.trend.need || popTotal()) * 4
        )
          return pickBestFoodJob(eco, s);
        const rot = [
          "gather",
          "wood",
          "knap",
          "craft",
          "farmer",
          "miner",
          "scientist",
          "keeper",
        ].filter((j) => jobReady(j).ok);
        if (!rot.length) return null;
        return rot.sort((a, b) => (S.jobs[a] || 0) - (S.jobs[b] || 0))[0];
      }
      return JOBS[mode] && jobReady(mode).ok ? mode : null;
    };

    if (ab > 0) {
      const needFoodNow =
        mode === "balanced" &&
        ((S.trend.food || 0) < 0 ||
          foodUnits() < (S.trend.need || popTotal()) * 4);
      if (mode !== "balanced" || needFoodNow) {
        const j = pickJob();
        if (j) S.jobs[j] = (S.jobs[j] || 0) + ab;
      } else {
        const rot = [
          "gather",
          "wood",
          "knap",
          "craft",
          "farmer",
          "miner",
          "scientist",
          "keeper",
        ]
          .filter((j) => jobReady(j).ok)
          .sort((a, b) => (S.jobs[a] || 0) - (S.jobs[b] || 0));
        if (rot.length) {
          for (let i = 0; i < rot.length && ab > 0; i++) {
            const cur = S.jobs[rot[i]] || 0;
            const nxt = i + 1 < rot.length ? S.jobs[rot[i + 1]] || 0 : Infinity;
            const diff = nxt - cur;
            if (diff === 0) continue;
            const width = i + 1;
            const needAll = diff * width;
            if (ab >= needAll) {
              for (let k = 0; k <= i; k++)
                S.jobs[rot[k]] = (S.jobs[rot[k]] || 0) + diff;
              ab -= needAll;
            } else {
              const q = Math.floor(ab / width),
                r = ab % width;
              for (let k = 0; k <= i; k++)
                S.jobs[rot[k]] = (S.jobs[rot[k]] || 0) + q + (k < r ? 1 : 0);
              ab = 0;
            }
          }
        }
      }
    }

    // Именованные свободные взрослые (кроме правителя)
    alive().forEach((p) => {
      if (
        p.id === S.rulerId ||
        age(p) < 12 ||
        age(p) >= 70 ||
        p.job ||
        p.pendingJobPick
      )
        return;
      if (mode === "food") p.job = pickBestFoodJob(eco, s);
      else if (mode === "balanced")
        p.job =
          typeof autoJobFor === "function"
            ? autoJobFor(p)
            : pickBestFoodJob(eco, s);
      else if (JOBS[mode] && jobReady(mode).ok) p.job = mode;
    });
  }
}
function buildTick() {
  if (!S.queue.length) {
    S.trend.buildSpeed = 0;
    return;
  }
  const b = workersOf("builder");
  const base =
    b.count > 0 ? b.count * skillMult(b.avg) : has("construction") ? 0 : 0.35;
  if (base <= 0) {
    S.trend.buildSpeed = 0;
    return;
  }
  let speed = base * constructCoeff();
  speed *= 1 + 0.15 * Math.min(3, stock("wheel"));
  const q = S.queue[0];
  q.left -= speed;
  S.trend.buildSpeed = speed;
  if (q.left <= 0) {
    S.bld[q.id] = (S.bld[q.id] || 0) + 1;
    S.queue.shift();
    const def = BUILDINGS[q.id];
    log("people", def.i, `Построено: <b>${def.n}</b>. ${def.d}.`);
    toast(`Построено: ${def.n}`, "ok", def.i);
    SFX.craft();
    D.settle = 1;
    D.build = 1;
    if (typeof maybeAutoPause === "function") {
      maybeAutoPause("buildEach", `Автопауза: построено «${def.n}»`);
      if (S.queue.length === 0)
        maybeAutoPause(
          "buildChain",
          `Автопауза: очередь стройки завершена (${def.n})`,
        );
    }
  }
}

function autoHousingTick() {
  if (typeof isAutoOn !== "function" || !isAutoOn("autoHousing")) return;
  const hut = BUILDINGS.hut;
  if (!hut) return;
  const qMax = typeof buildQueueMax === "function" ? buildQueueMax() : 3;
  const queuedHuts = S.queue.filter((q) => q.id === "hut").length;
  const projectedCap = housingCap() + queuedHuts * 4;
  if (popTotal() < projectedCap) return;
  if (S.queue.length >= qMax || bcount("hut") + queuedHuts >= hut.max) return;
  if (!canPay(hut.cost) && typeof planCostCraft === "function") {
    const plan = planCostCraft(hut.cost);
    if (plan && typeof execCraftPlan === "function") execCraftPlan(plan);
  }
  if (pay(hut.cost)) {
    S.queue.push({ id: "hut", left: hut.time });
    log(
      "people",
      "🏠",
      `Авто-жильё: заложена новая хижина (мест: ${housingCap()}, жителей: ${popTotal()}).`,
    );
    D.settle = 1;
    D.build = 1;
  }
}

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

/* ---- ОЧЕРЕДЬ ИССЛЕДОВАНИЙ (ЦЕПОЧКА ТЕХНОЛОГИЙ) ---- */
function techPrereqChain(id) {
  const chain = [],
    seen = {};
  let cur = id;
  while (cur && !seen[cur]) {
    seen[cur] = 1;
    const t = TECHS.find((x) => x[0] === cur);
    if (!t) break;
    chain.unshift(cur);
    cur = t[4];
  }
  return chain;
}
function pruneTechQueue() {
  if (!Array.isArray(S.resQueue)) S.resQueue = [];
  const valid = [];
  for (const id of S.resQueue) {
    const t = TECHS.find((x) => x[0] === id);
    if (!t || has(id) || S.research === id || valid.includes(id)) continue;
    const req = t[4];
    if (!req || has(req) || S.research === req || valid.includes(req))
      valid.push(id);
  }
  const dropped = S.resQueue.length - valid.length;
  S.resQueue = valid;
  return dropped;
}
function queueTech(id, withChain) {
  if (!Array.isArray(S.resQueue)) S.resQueue = [];
  const t = TECHS.find((x) => x[0] === id);
  if (!t || has(id)) return false;
  if (S.research === id || S.resQueue.includes(id)) return false;
  const chain = withChain ? techPrereqChain(id) : [id];
  let added = 0;
  for (const cid of chain) {
    const ct = TECHS.find((x) => x[0] === cid);
    if (!ct || has(cid) || S.research === cid || S.resQueue.includes(cid))
      continue;
    const req = ct[4];
    if (req && !has(req) && S.research !== req && !S.resQueue.includes(req))
      return false;
    if (!S.research) {
      S.research = cid;
      added++;
    } else if (S.resQueue.length < 20) {
      S.resQueue.push(cid);
      added++;
    } else {
      toast("Очередь исследований заполнена (макс. 20)", "warn");
      break;
    }
  }
  return added > 0;
}
function unqueueTech(id) {
  if (!Array.isArray(S.resQueue)) S.resQueue = [];
  if (S.research === id) S.research = null;
  else {
    const idx = S.resQueue.indexOf(id);
    if (idx === -1) return 0;
    S.resQueue.splice(idx, 1);
  }
  const dropped = pruneTechQueue();
  if (!S.research && S.resQueue.length) {
    const idx = S.resQueue.findIndex((qid) => {
      const qt = TECHS.find((x) => x[0] === qid);
      return qt && (!qt[4] || has(qt[4]));
    });
    if (idx >= 0) S.research = S.resQueue.splice(idx, 1)[0];
  }
  return dropped;
}
function moveQueueTech(id, dir) {
  if (!Array.isArray(S.resQueue)) S.resQueue = [];
  const i = S.resQueue.indexOf(id);
  if (i === -1) return false;
  if (dir < 0 && i === 0) {
    const t = TECHS.find((x) => x[0] === id);
    if (!t || (t[4] && !has(t[4]))) return false;
    const prev = S.research;
    S.research = id;
    if (prev) S.resQueue[0] = prev;
    else S.resQueue.shift();
    return true;
  }
  const j = i + dir;
  if (j < 0 || j >= S.resQueue.length) return false;
  const a = S.resQueue[Math.min(i, j)],
    b = S.resQueue[Math.max(i, j)];
  const tb = TECHS.find((x) => x[0] === b);
  if (tb && tb[4] === a) return false;
  S.resQueue[i] = S.resQueue[j];
  S.resQueue[j] = id;
  return true;
}
function clearTechQueue() {
  S.resQueue = [];
}

function researchTick() {
  if (!Number.isFinite(S.knowledge) || S.knowledge < 0) S.knowledge = 0;
  if (!S.resProg || typeof S.resProg !== "object") S.resProg = {};
  const inc = Number.isFinite(S.trend && S.trend.kn) ? S.trend.kn : 0;
  if (S.research) {
    const hadQueue = Array.isArray(S.resQueue) && S.resQueue.length > 0;
    let overflow = inc,
      guard = 0;
    const finished = [];
    while (S.research && guard++ < 8) {
      const t = TECHS.find((x) => x[0] === S.research);
      if (!t) {
        S.research = null;
        break;
      }
      let pour = 0;
      if (
        S.knowledge > 0 &&
        typeof isAutoOn === "function" &&
        isAutoOn("autoPourKn")
      ) {
        const need = Math.max(0, t[3] - (S.resProg[S.research] || 0));
        pour = Math.min(S.knowledge, need);
        S.knowledge -= pour;
      }
      S.resProg[S.research] = (S.resProg[S.research] || 0) + overflow + pour;
      overflow = 0;
      if (S.resProg[S.research] >= t[3]) {
        overflow = S.resProg[S.research] - t[3];
        S.resProg[S.research] = t[3];
        S.tech[S.research] = 1;
        finished.push(t[1]);
        log("tech", "📚", `<b>Знание обретено: ${t[1]}.</b> ${t[5]}`);
        toast(`Открыто: ${t[1]}`, "ok", "📚");
        SFX.tech();
        S.research = null;
        updateEra();
        if (Array.isArray(S.resQueue)) {
          while (S.resQueue.length) {
            const nxt = S.resQueue.shift();
            const nt = TECHS.find((x) => x[0] === nxt);
            if (nt && !has(nxt) && (!nt[4] || has(nt[4]))) {
              S.research = nxt;
              break;
            }
          }
        }
        markAll();
      } else break;
    }
    if (overflow > 0 && !S.research) S.knowledge += overflow;
    if (finished.length && typeof maybeAutoPause === "function") {
      const lastTech = finished[finished.length - 1];
      maybeAutoPause("techEach", `Автопауза: изучено «${lastTech}»`);
      if (!S.research)
        maybeAutoPause(
          "techChain",
          hadQueue || finished.length > 1
            ? `Автопауза: цепочка исследований завершена (${lastTech})`
            : `Автопауза: изучено «${lastTech}»`,
        );
    }
  } else S.knowledge += inc;
}
function updateEra() {
  let e = 0;
  ERA_GATES.forEach((g, i) => {
    if (g && has(g)) e = Math.max(e, i);
  });
  if (e !== S.era) {
    S.era = e;
    document.body.dataset.era = String(e);
    droneEra(e);
    const f = $("eraFlash");
    f.classList.remove("go");
    void f.offsetWidth;
    f.classList.add("go");
    log(
      "sys",
      "🌅",
      `<b class="gold">ВЕКА ПЕРЕМЕНИЛИСЬ. Наступает ${ERAS[e][0]}.</b>`,
    );
    toast(`Новая эпоха: ${ERAS[e][0]} ${ERAS[e][1]}`, "ok", "🌅");
    SFX.stage();
    if (typeof maybeAutoPause === "function")
      maybeAutoPause("era", `Автопауза: наступила новая эпоха — ${ERAS[e][0]}`);
    if (has("satellite_t"))
      S.world.ents.forEach((x) => {
        if (x.status === "wild") x.status = "scouted";
      });
    markAll();
  }
}
function planCostCraft(cost) {
  if (!S || !cost) return null;
  const sim = {};
  const getSim = (k) => (sim[k] != null ? sim[k] : (sim[k] = stock(k)));
  const steps = [];
  const recMap = new Map();
  RECIPES.forEach((r) => {
    if (recUnlocked(r) && !recMap.has(r.o)) recMap.set(r.o, r);
  });
  const craftNeed = (id, amt, visiting) => {
    const r = recMap.get(id);
    if (!r || visiting.has(id)) return false;
    visiting.add(id);
    const batches = Math.ceil((amt - 1e-6) / r.q);
    if (batches <= 0) {
      visiting.delete(id);
      return true;
    }
    for (const inKey in r.in) {
      const req = r.in[inKey] * batches;
      const have = getSim(inKey);
      if (have + 1e-6 < req) {
        if (!craftNeed(inKey, req - have, visiting)) {
          visiting.delete(id);
          return false;
        }
        if (getSim(inKey) + 1e-6 < req) {
          visiting.delete(id);
          return false;
        }
      }
      sim[inKey] = getSim(inKey) - req;
    }
    sim[id] = getSim(id) + batches * r.q;
    steps.push({ r, batches });
    visiting.delete(id);
    return true;
  };
  let neededAny = false;
  for (const k in cost) {
    const have = getSim(k);
    if (have + 1e-6 < cost[k]) {
      neededAny = true;
      if (!craftNeed(k, cost[k] - have, new Set())) return null;
    }
  }
  if (!neededAny || !steps.length) return null;
  const netSpent = {};
  for (const k in sim) {
    const used = stock(k) - sim[k];
    if (used > 1e-6) netSpent[k] = Math.round(used * 100) / 100;
  }
  return { steps, netSpent };
}
function planCraft(resId, needAmt) {
  if (!S || !resId || needAmt <= 0) return null;
  if (typeof ITEM_CAPS !== "undefined" && ITEM_CAPS[resId] != null) {
    const cur = stock(resId);
    if (cur >= ITEM_CAPS[resId]) return null;
    needAmt = Math.min(needAmt, ITEM_CAPS[resId] - cur);
  }
  return planCostCraft({ [resId]: stock(resId) + needAmt });
}
function execCraftPlan(plan) {
  if (!S || !plan || !Array.isArray(plan.steps) || !plan.steps.length)
    return null;
  const made = {};
  for (const st of plan.steps) {
    const r = st.r;
    if (!r || !recUnlocked(r)) return null;
    const job = ["copper", "tin", "bronze", "iron", "steel", "glass"].includes(
      r.o,
    )
      ? "smelter"
      : "craft";
    const p =
      namedWorkers(job).sort((x, y) => jlvl(y, job) - jlvl(x, job))[0] ||
      alive().find((x) => x.id !== S.rulerId && age(x) >= 12);
    for (let i = 0; i < st.batches; i++) {
      if (!pay(r.in)) return null;
      addRes(r.o, r.q);
      made[r.o] = (made[r.o] || 0) + r.q;
      S.stats.crafts[r.o] = (S.stats.crafts[r.o] || 0) + r.q;
      if (p) {
        let sk = JOBS[job].sk;
        while (SKILLS[sk] && SKILLS[sk][2] && p.sk[SKILLS[sk][2]] != null)
          sk = SKILLS[sk][2];
        p.sk[sk] = (p.sk[sk] || 0) + 6;
      }
    }
  }
  return made;
}
/* === БЕЗОПАСНЫЙ ЭКСПОРТ ДЛЯ VITEST (в браузере module не определён, блок пропускается) === */
/* === НЕ УДАЛЯТЬ, НУЖНО ДЛЯ ТЕСТИРОВАНИЯ === */
if (typeof module !== "undefined" && module.exports) {
  Object.assign(globalThis, {
    toolMult,
    constructCoeff,
    applySpoilage,
    minerYields,
    produce,
    consume,
    autoCraftTick,
    buildTick,
    techPrereqChain,
    pruneTechQueue,
    queueTech,
    unqueueTech,
    moveQueueTech,
    clearTechQueue,
    researchTick,
    updateEra,
    RAW_RESERVE_KEYS,
    canPayWithReserve,
    autoToolTarget,
    autoWorkersTick,
    autoHousingTick,
    autoEvolveTick,
    toolWearTick,
    planCostCraft,
    planCraft,
    execCraftPlan,
  });
  module.exports = {
    toolMult,
    constructCoeff,
    applySpoilage,
    minerYields,
    produce,
    consume,
    autoCraftTick,
    buildTick,
    techPrereqChain,
    pruneTechQueue,
    queueTech,
    unqueueTech,
    moveQueueTech,
    clearTechQueue,
    researchTick,
    updateEra,
    RAW_RESERVE_KEYS,
    canPayWithReserve,
    autoToolTarget,
    autoWorkersTick,
    autoHousingTick,
    autoEvolveTick,
    toolWearTick,
    planCostCraft,
    planCraft,
    execCraftPlan,
  };
}
