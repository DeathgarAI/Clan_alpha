"use strict";
/* ============================ ДОБЫЧА И СТРОЙКА ============================ */
function craftSupportStats() {
  if (!S) return { count: 0, ops: 0, wearSave: 0, toolBoost: 1 };
  const w = workersOf("craft");
  if (w.count <= 0) return { count: 0, ops: 0, wearSave: 0, toolBoost: 1 };
  const eff = w.count * skillMult(w.avg);
  const ws =
    typeof effBcount === "function"
      ? effBcount("workshop")
      : bcount("workshop");
  const ops = Math.max(
    1,
    Math.min(16, Math.round(eff * 1.5 + ws * 1.5) * (has("conveyor") ? 2 : 1)),
  );
  const wearSave = clamp(1 - 1 / (1 + 0.35 * eff), 0, 0.65);
  const toolBoost = 1 + Math.min(0.5, 0.25 * eff);
  return { count: w.count, ops, wearSave, toolBoost };
}

function leatherScraperChance() {
  if (!S || stock("scraper") < 1) return 0;
  const craftCnt = Math.max(1, workersOf("craft").count);
  const ratio = Math.min(1, stock("scraper") / craftCnt);
  const cs = craftSupportStats();
  const baseFull = 0.5 * cs.toolBoost + Math.max(0, (cs.toolBoost - 1) * 0.2);
  return clamp(baseFull * ratio, 0, 0.85);
}

function craftLeatherBatch(batches = 1) {
  if (!S || batches <= 0) return 0;
  let bonus = 0;
  const before = stock("scraper");
  const cs = craftSupportStats();
  const wearMult = 1 - cs.wearSave;
  const craftCnt = Math.max(1, cs.count);
  for (let i = 0; i < batches; i++) {
    if (stock("scraper") < 1) break;
    if (chance(leatherScraperChance())) bonus++;
    const ratio = Math.min(1, stock("scraper") / craftCnt);
    const wearProb = clamp(0.055 * ratio * wearMult, 0, 0.9);
    if (chance(wearProb)) addRes("scraper", -1);
  }
  if (before >= 1 && stock("scraper") < 1 && typeof log === "function") {
    log(
      "people",
      "🔪",
      "Последний скребок затупился и сломался при выделке шкур.",
    );
  }
  return bonus;
}

function farmerFertilizerReq(count, s = S ? S.tick % 4 : 0) {
  if (count <= 0) return 0;
  return count * (s === 3 ? 0.125 : 0.25);
}

function farmerFertilizerShare(s = S ? S.tick % 4 : 0) {
  if (!S || !has("farming") || stock("bonemeal") <= 0) return 0;
  const fc = workersOf("farmer").count;
  if (fc <= 0) return stock("bonemeal") >= 0.25 ? 1 : 0;
  const req = farmerFertilizerReq(fc, s);
  return req > 0 ? clamp(stock("bonemeal") / req, 0, 1) : 0;
}

function toolMult(job) {
  const w = Math.max(1, workersOf(job).count);
  const axes = stock("axe") + stock("bronzetool") * 2;
  const tb = job !== "craft" ? craftSupportStats().toolBoost : 1;
  let m = 1;
  if (job === "wood" || job === "knap")
    m = 1 + 0.2 * Math.min(2, axes / w) * tb;
  if (job === "hunt") {
    m *= 1 + 0.25 * Math.min(1, stock("spear") / w) * tb;
    if (has("dog")) m *= 1.15;
  }
  if (job === "fish") m *= 1 + 0.2 * Math.min(4, stock("net") / w) * tb;
  if (job === "farmer") {
    m *= 1 + 0.25 * Math.min(3, effBcount("field"));
    m *= 1 + 0.3 * Math.min(3, stock("plow")) * tb;
    m *= 1 + 0.25 * farmerFertilizerShare();
    if (has("aqueduct")) m *= 1.1;
  }
  if (job === "herder" || job === "rancher")
    m *= 1 + 0.3 * Math.min(2, effBcount("pen"));
  if (job === "miner" && effBcount("mine") > 0)
    m *= 1 + 0.5 * Math.min(5, effBcount("mine"));
  if (job === "sailor") {
    m *= 1 + 0.2 * Math.min(3, stock("sail")) * tb;
    if (effBcount("port") > 0) m *= 1 + 0.5 * Math.min(2, effBcount("port"));
  }
  m *= 1 + 0.15 * Math.min(2, effBcount("power"));
  if (has("robotics")) m *= 1.2;
  if (FOOD_JOBS.includes(job)) m *= DIFF[S.diff].food;
  if (typeof stabilityState === "function") {
    const st = stabilityState();
    m *= FOOD_JOBS.includes(job) ? st.foodProd : st.prod;
  }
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
  if (has("roads")) c *= 1.2;
  if (has("concrete")) c *= 1.4;
  if (has("gothic")) c *= 1.15;
  if (has("railway")) c *= 1.4;
  return Math.min(6, c);
}
function minerYields() {
  const y = { stone: 0.5, sand: 1, flint: 0.4 };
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
function syncForeignDynJobs(s) {
  if (!S || !Array.isArray(S.dyn)) return;
  const rd = rulingDyn();
  const rdId = rd ? rd.id : null;
  const canDo = (j) =>
    JOBS[j] &&
    (typeof jobAssignable === "function" ? jobAssignable(j) : jobReady(j).ok);
  const needFood =
    S.hunger > 0 ||
    (S.trend && (S.trend.food || 0) < 0) ||
    foodUnits() < ((S.trend && S.trend.need) || popTotal()) * 3;
  const atWar =
    S.world &&
    Array.isArray(S.world.ents) &&
    S.world.ents.some((e) => e.status === "war");
  const foodPick = pickBestFoodJob(true, s);
  const trees = T ? T.trees : 0;
  const anim = T ? T.animalTotal : 0;
  const fish = T && T.water ? T.fishTotal : 0;

  const jobCapForDyn = (j, dynAvail) => {
    if (!canDo(j)) return 0;
    if (j === "hunt")
      return anim <= 10 ? 0 : Math.max(1, Math.floor(anim / 20));
    if (j === "fish")
      return fish <= 20 ? 0 : Math.max(1, Math.floor(fish / 35));
    if (j === "wood")
      return trees <= 20 ? 0 : Math.max(1, Math.floor(trees / 30));
    if (j === "builder") return S.queue.length > 0 ? Math.min(3, dynAvail) : 0;
    if (j === "forester")
      return trees < 120 ? Math.max(1, Math.ceil(dynAvail * 0.25)) : 0;
    if (j === "fishfarmer")
      return T && T.water && fish < 180
        ? Math.max(1, Math.ceil(dynAvail * 0.2))
        : 0;
    return dynAvail;
  };

  const suppPool = [
    "forester",
    "fishfarmer",
    "builder",
    "wood",
    "knap",
    "craft",
    "miner",
    "scientist",
    "keeper",
    "healer",
  ];

  for (let i = 0; i < S.dyn.length; i++) {
    const d = S.dyn[i];
    if (!d || d.alive === false || d.id === rdId) continue;
    if (typeof ensureDynFields === "function") ensureDynFields(d);
    const lentOut = (d.lent && d.lent.ruler) || 0;
    const avail = Math.max(0, (d.demo.a || 0) - lentOut);
    let rem = avail;
    d.jobs = {};
    if (rem <= 0) {
      d.strategy = "balanced";
      continue;
    }

    if (needFood) d.strategy = "food";
    else if (atWar && canDo("warrior")) d.strategy = "war";
    else if (["keeper", "scientist", "engineer"].includes(d.spec))
      d.strategy = "learn";
    else d.strategy = "spec";

    const addJ = (j, n) => {
      if (!j || !canDo(j) || rem <= 0) return 0;
      const cap = Math.max(0, jobCapForDyn(j, avail) - (d.jobs[j] || 0));
      const take = Math.min(rem, cap, Math.max(0, Math.floor(n)));
      if (take > 0) {
        d.jobs[j] = (d.jobs[j] || 0) + take;
        rem -= take;
      }
      return take;
    };

    if (d.strategy === "food" && foodPick) {
      addJ(foodPick, Math.max(1, Math.round(avail * 0.55)));
    }
    if (atWar && canDo("warrior")) {
      const wShare = d.spec === "warrior" ? d.specWeight || 0.5 : 0.15;
      addJ("warrior", Math.max(1, Math.round(avail * wShare)));
    }
    const specTarget = canDo(d.spec) ? d.spec : foodPick || "gather";
    addJ(specTarget, Math.max(1, Math.round(avail * (d.specWeight || 0.5))));
    if (d.strategy !== "food" && foodPick && rem > 0) {
      addJ(foodPick, Math.max(1, Math.round(avail * 0.2)));
    }
    let idx = 0,
      guard = 0;
    while (rem > 0 && guard++ < avail * 2) {
      const j = suppPool[idx % suppPool.length];
      addJ(j, 1);
      idx++;
    }
    if (rem > 0) {
      const fb = canDo("farmer")
        ? "farmer"
        : canDo("gather")
          ? "gather"
          : canDo("craft")
            ? "craft"
            : foodPick;
      if (fb && canDo(fb)) d.jobs[fb] = (d.jobs[fb] || 0) + rem;
    }
  }
}

function produce(s) {
  if (typeof reconcileJobsBySource === "function") reconcileJobsBySource();
  syncForeignDynJobs(s);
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
    const maxPlaces =
      typeof jobCapPlaces === "function" ? jobCapPlaces(j) : Infinity;
    const effectiveCount = Number.isFinite(maxPlaces)
      ? Math.min(w.count, maxPlaces)
      : w.count;
    if (effectiveCount <= 0) continue;
    const def = JOBS[j],
      tm = toolMult(j),
      sm = skillMult(w.avg);
    const power = effectiveCount * sm * tm;
    if (j === "hunt") {
      const eco = typeof isAutoOn === "function" && isAutoOn("ecoGuard");
      const spearDiv = 1 + Math.min(3, stock("spear") / Math.max(1, w.count));
      const runHunter = (lvlVal, person) => {
        const x = 0.5 + 0.05 * Math.max(0, lvlVal);
        const n = Math.floor(x) + 1;
        const x1 = x / n;
        const dangers = [];
        for (let i = 0; i < n; i++) {
          if (T.animalTotal < 1 || (eco && T.animalTotal <= 6)) break;
          const r = huntOnce(tm * x1, eco ? 2 : 0);
          if (!r) break;
          const a = ANIMALS[r.sp];
          if (a) {
            dangers.push({ a, d: (a.danger * 0.12) / spearDiv });
            if (!r.miss) {
              addRes("meat", a.meat);
              addRes("hides", a.hide);
              addRes("bone", a.bone);
              foodIn += a.meat;
              S.trend.huntMeat += a.meat;
              S.trend.killed++;
            }
          }
        }
        if (dangers.length > 0) {
          const actualN = dangers.length;
          const k =
            dangers.reduce((sum, item) => sum + item.d, 0) /
            (actualN * actualN);
          if (chance(k)) {
            const worst = dangers.reduce((a, b) => (b.d > a.d ? b : a));
            if (person && person.alive) {
              person.health -= 18 + irnd(18);
              log(
                "people",
                "🤕",
                `${esc(person.name)} ${person.sex === "f" ? "ранена" : "ранен"} зверем (${worst.a.n}).`,
              );
              if (person.health <= 0)
                killPerson(
                  person,
                  person.sex === "f" ? "погибла на охоте" : "погиб на охоте",
                );
            } else if (!person && S.demo.a > 0 && chance(0.25)) {
              S.demo.a--;
              if ((S.jobs.hunt || 0) > 0) S.jobs.hunt--;
              S.stats.deaths++;
              log("people", "💀", `Охотник погиб на охоте (${worst.a.n}).`);
              D.people = 1;
              D.status = 1;
            }
          }
        }
      };

      w.named.forEach((p) => {
        if (p.alive) runHunter(jlvl(p, "hunt"), p);
      });
      const totalAbHunt = w.ab + (w.foreignAb || 0);
      for (let i = 0; i < totalAbHunt; i++) {
        if (T.animalTotal < 1 || (eco && T.animalTotal <= 6)) break;
        runHunter(eraAvg(), null);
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
      const n = plantTrees(power * 3 * (1 + effBcount("nursery")));
      S.trend.planted += n;
    } else if (j === "fishfarmer") {
      stockFish(power * 4 * (1 + effBcount("fishpond")));
    } else if (j === "baker") {
      const flourAvail = Math.floor(stock("flour"));
      if (flourAvail >= 2) {
        const lim =
          typeof isAutoOn === "function" && isAutoOn("craftLimits")
            ? autoToolTarget("bread")
            : Infinity;
        const curBread = stock("bread");
        const room = Math.max(0, lim - curBread);
        if (room > 0) {
          const maxBatches = Math.floor(flourAvail / 2);
          const wantBatches = Math.min(
            maxBatches,
            Math.ceil(room / 3),
            Math.max(1, Math.round(power * 1.8)),
          );
          if (wantBatches > 0) {
            const spentFlour = wantBatches * 2;
            const gotBread = wantBatches * 3;
            addRes("flour", -spentFlour);
            addRes("bread", gotBread);
            foodIn += gotBread * RES.bread[4];
            S.stats.crafts.bread = (S.stats.crafts.bread || 0) + gotBread;
          }
        }
      }
    } else if (j === "herder" || j === "rancher") {
      const y = def.y(s);
      for (const r in y) {
        const amt = y[r] * power;
        addRes(r, amt);
        if (RES[r][2] === "food") foodIn += amt * RES[r][4];
      }
      if (effBcount("pen") > 0) {
        stockAnimals(power * (j === "rancher" ? 0.8 : 0.6));
      }
    } else {
      const y = def.y(s);
      for (const r in y) {
        const amt = y[r] * power;
        addRes(r, amt);
        if (RES[r][2] === "food") foodIn += amt * RES[r][4];
      }
      if (j === "farmer" && has("farming") && stock("bonemeal") > 0) {
        const req = farmerFertilizerReq(w.count, s);
        const spent = Math.min(stock("bonemeal"), req);
        if (spent > 0) addRes("bonemeal", -spent);
      }
    }
    if (def.kn) {
      let k = def.kn * power;
      const curN = w.named.filter(
        (p) => p.traits && p.traits.includes("curious"),
      ).length;
      if (curN > 0 && w.count > 0) k *= 1 + (0.2 * curN) / w.count;
      if (j === "scientist") {
        const libC =
          typeof effBcount === "function"
            ? effBcount("library")
            : bcount("library");
        const uniC =
          typeof effBcount === "function" ? effBcount("uni") : bcount("uni");
        k *= 1 + 0.15 * Math.min(3, libC) + 0.2 * Math.min(3, uniC);
      }
      if (
        (j === "scientist" || j === "engineer") &&
        S.flags &&
        S.flags.sciUnpaid
      ) {
        k *= 0.65;
      }
      knIn += k;
    }
    w.named.forEach((p) => {
      let sk = def.sk;
      while (SKILLS[sk] && SKILLS[sk][2] && p.sk[SKILLS[sk][2]] != null)
        sk = SKILLS[sk][2];
      let g = 5.2 + rnd() * 1.2;
      if (j === "warrior") g *= heat;
      if (j === "healer") g = 3.2 + rnd() * 1.0;
      if (p.traits && p.traits.includes("diligent")) g *= 1.2;
      if (p.traits && p.traits.includes("lazy")) g *= 0.85;
      if (j === "warrior" && p.traits && p.traits.includes("brave")) g *= 1.25;
      const ch = p.childApprentice != null ? byId(p.childApprentice) : null;
      if (ch && ch.alive && age(ch) >= 6 && age(ch) < 16) {
        let csk = JOBS[j].sk;
        while (SKILLS[csk] && SKILLS[csk][2] && ch.sk[SKILLS[csk][2]] != null)
          csk = SKILLS[csk][2];
        const mLevel = lvl(p, sk);
        const mentorMult = clamp(0.2 + mLevel * 0.006, 0.2, 0.85);
        ch.sk[csk] = (ch.sk[csk] || 0) + g * mentorMult;
        g *= 0.75;
      }
      p.sk[sk] = (p.sk[sk] || 0) + g;
    });
    if (Array.isArray(S.dyn)) {
      const rd = rulingDyn();
      const rdId = rd ? rd.id : null;
      S.dyn.forEach((d) => {
        if (!d || d.alive === false) return;
        const cnt = d.id === rdId ? S.jobs[j] || 0 : (d.jobs && d.jobs[j]) || 0;
        if (cnt > 0) {
          if (!d.skillPool) d.skillPool = {};
          const gain =
            (0.5 + (d.spec === j ? 0.35 : 0)) * Math.min(2, 1 + cnt * 0.05);
          d.skillPool[j] = Math.min(360, (d.skillPool[j] || 0) + gain);
        }
      });
    }
  }
  if (heat > 1 && !S.flags.heatLogged) {
    S.flags.heatLogged = true;
    log("war", "⚔️", "<b>Война куёт воинов:</b> опыт воинского дела ×2.5.");
  }
  if (heat === 1) S.flags.heatLogged = false;
  addRes("meat", Math.min(6, stock("trap")) * 0.4);
  foodIn += Math.min(6, stock("trap")) * 0.4;
  knIn +=
    effBcount("hearth") * 0.5 +
    effBcount("library") * 1.5 +
    effBcount("uni") * 4;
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
    effLeader.sk[rsk] = (effLeader.sk[rsk] || 0) + 4.5;
  }
  knIn += 0.1 + Math.min(2, popTotal() * 0.008);
  knIn *= knMult() * DIFF[S.diff].kn;
  if (r && r.alive && r.traits.includes("farsight")) knIn *= 1.15;
  knIn *= 1 + 0.02 * Math.min(10, stock("book"));
  knIn *= 1 + 0.02 * Math.min(3, stock("spyglass"));
  if (has("math")) knIn *= 1.15;
  if (has("printing")) knIn *= 1.2;
  if (has("internet")) knIn *= 1.3;
  if (typeof stabilityState === "function") knIn *= stabilityState().kn;
  let tributeFood = 0,
    tributeKn = 0,
    tributeCoins = 0;
  const leaderDip = effLeader && effLeader.alive ? lvl(effLeader, "dip") : 0;
  let tradeMult =
    1 +
    leaderDip * 0.02 +
    (has("coin") ? 0.25 : 0) +
    (has("banking") ? 0.5 : 0) +
    (has("trireme") ? 0.3 : 0) +
    (has("ocean") ? 0.3 : 0) +
    (has("roads") ? 0.1 : 0) +
    0.2 * Math.min(3, stock("sail")) +
    0.08 * Math.min(3, stock("spyglass")) +
    0.5 * Math.min(2, effBcount("port"));
  if (typeof stabilityState === "function") tradeMult *= stabilityState().trade;
  let tradeN = 0,
    subN = 0,
    holdN = 0;
  const specGain = {};
  const addSpec = (id, amt) => {
    if (id && RES[id]) specGain[id] = (specGain[id] || 0) + amt;
  };
  S.world.ents.forEach((e) => {
    if (e.status === "trade" || e.status === "union") {
      const dim = 1 / (1 + 0.2 * tradeN++);
      addSpec(e.spec, 0.5 * tradeMult * dim);
      tributeFood += 0.4 * tradeMult * dim;
      tributeKn += 0.15 * dim;
      if (has("coin")) tributeCoins += 1.5 * tradeMult * dim;
      if (e.rel < 65) e.rel = clamp(Math.min(65, e.rel + 0.3), -100, 100);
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
      if (has("law") || has("feudalism"))
        tributeCoins += (e.stage + 1) * 0.8 * m * dim;
    }
  });
  S.holdings.forEach((h) => {
    const dim = 1 / (1 + 0.15 * holdN++);
    tributeFood += (h.stage + 1) * 0.5 * dim;
    tributeKn += (h.stage + 1) * 0.1 * dim;
    addSpec(h.spec, 0.3 * dim);
    if (has("law") || has("feudalism"))
      tributeCoins += (h.stage + 1) * 0.6 * dim;
  });
  tributeFood = Math.min(50, tributeFood);
  tributeKn = Math.min(12, tributeKn);
  tributeCoins = Math.min(60, tributeCoins);
  for (const k in specGain) addRes(k, Math.min(6, specGain[k]));
  if (tributeCoins > 0) addRes("coins", tributeCoins);
  const coinOut = (S.trend && S.trend.upkeep && S.trend.upkeep.coins) || 0;
  S.trend.coins = tributeCoins - coinOut;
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
  const cs = craftSupportStats();
  const wearMult = 1 - cs.wearSave;
  let fieldFixes = cs.count;
  const wear = (id, prob) => {
    if (stock(id) >= 1 && prob > 0 && chance(Math.min(0.9, prob * wearMult))) {
      if (fieldFixes > 0 && (stock("bone") >= 1 || stock("sticks") >= 2)) {
        fieldFixes--;
        addRes(stock("bone") >= 1 ? "bone" : "sticks", -1);
        return;
      }
      addRes(id, -1);
    }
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
  const spyUsers =
    workersOf("scientist").count +
    sailors +
    (S.world && Array.isArray(S.world.ents)
      ? S.world.ents.filter((e) => e.status === "trade" || e.status === "union")
          .length
      : 0);
  if (spyUsers > 0 && stock("spyglass") >= 1) {
    wear("spyglass", 0.012 * Math.min(3, stock("spyglass")));
  }
  if (stock("trap") >= 1) wear("trap", 0.02 * Math.min(6, stock("trap")));
  if (
    stock("raft") >= 1 &&
    stock("sail") < 1 &&
    effBcount("port") < 1 &&
    S.world &&
    Array.isArray(S.world.ents) &&
    typeof entAccess === "function"
  ) {
    const waterRoutes = S.world.ents.filter((e) => {
      if (e.status !== "trade" && e.status !== "union") return false;
      const m = entAccess(e).mode;
      return m === "river" || m === "sea";
    }).length;
    if (waterRoutes > 0) wear("raft", 0.015 * Math.min(3, waterRoutes));
  }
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
      effBcount("store") * 0.1 +
        effBcount("hearth") * 0.05 +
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
  const td = typeof totalDemo === "function" ? totalDemo() : S.demo;
  need += td.a + td.e + td.c * 0.5;
  const clothed = stock("clothes") >= popTotal() * 0.3;
  const coldHearth = s === 3 && effBcount("hearth") === 0;
  if (s === 3) {
    need *= (clothed ? 1.1 : 1.3) + (coldHearth ? 0.1 : 0);
    if (stock("clothes") >= 1) {
      const w = Math.min(stock("clothes"), popTotal() * 0.01);
      const lost = Math.floor(w) + (chance(w % 1) ? 1 : 0);
      if (lost > 0) addRes("clothes", -lost);
    }
  }
  const activeWars =
    S.world && Array.isArray(S.world.ents)
      ? S.world.ents.filter((e) => e.status === "war").length
      : 0;
  if (activeWars > 0) {
    need += workersOf("warrior").count * 0.5 * Math.min(3, activeWars);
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
    return typeof toolDemand === "function"
      ? toolDemand("spear")
      : Math.max(1, workersOf("hunt").count + workersOf("warrior").count);
  if (id === "raft")
    return typeof toolDemand === "function" ? toolDemand("raft") : 2;
  if (id === "net") return T && T.water ? workersOf("fish").count * 4 : 0;
  if (id === "clothes") return Math.ceil(popTotal() * 0.35);
  if (id === "bread")
    return Math.max(getAutoLimit("bread"), Math.ceil(popTotal() * 1.5));
  if (id === "flour")
    return Math.max(getAutoLimit("flour"), Math.ceil(popTotal() * 1.0));
  if (id === "scraper") return has("sewing") ? toolDemand("scraper") : 0;
  if (id === "bonemeal")
    return Math.min(
      getAutoLimit("bonemeal"),
      Math.max(4, workersOf("farmer").count * 2),
    );
  if (id === "leather")
    return Math.min(
      getAutoLimit("leather"),
      Math.max(4, Math.ceil(popTotal() * 0.25)),
    );
  return getAutoLimit(id);
}

function runAutoRecipe(r, targetLim, rawMin, runsCap, job) {
  if (!r || !recUnlocked(r)) return 0;
  let runs = runsCap,
    done = 0;
  while (runs-- > 0) {
    if (targetLim != null && stock(r.o) >= targetLim) break;
    if (!canPayWithReserve(r.in, rawMin)) break;
    pay(r.in);
    addRes(r.o, r.q);
    if (r.o === "leather") {
      const extraL = craftLeatherBatch(1);
      if (extraL > 0) {
        addRes("leather", extraL);
        S.stats.crafts.leather = (S.stats.crafts.leather || 0) + extraL;
      }
    }
    done++;
    S.stats.crafts[r.o] = (S.stats.crafts[r.o] || 0) + r.q;
    namedWorkers(job).forEach((p) => {
      let sk = JOBS[job].sk;
      while (SKILLS[sk] && SKILLS[sk][2] && p.sk[SKILLS[sk][2]] != null)
        sk = SKILLS[sk][2];
      p.sk[sk] = (p.sk[sk] || 0) + 1.5;
    });
  }
  return done;
}

function jobForRecipe(r) {
  if (!r) return "craft";
  if (r.auto === "bakery" || r.o === "bread") return "baker";
  if (r.auto === "mill" || r.o === "flour") return "craft";
  if (
    r.auto === "forge" ||
    ["copper", "tin", "bronze", "iron", "steel", "glass"].includes(r.o)
  ) {
    return "smelter";
  }
  if (
    r.cat === "Машины" ||
    r.cat === "Космос" ||
    r.o === "chip" ||
    r.o === "ai"
  ) {
    return "engineer";
  }
  return "craft";
}

function autoCraftTick() {
  if (S.autoCfg && !S.autoCfg.master) return;
  const useLim = typeof isAutoOn === "function" && isAutoOn("craftLimits");
  const rawMin = useLim && S.autoCfg ? S.autoCfg.craftRawMin : 0;
  const cap =
    1 +
    Math.floor(
      effBcount("workshop") + effBcount("forge") + effBcount("factory"),
    );

  // 1. Авто-рецепты Кузницы, Мельницы, Пекарни и Фабрики
  const breadRecRef =
    RECIPES.find((x) => x.o === "bread" && !x.id) ||
    RECIPES.find((x) => x.o === "bread");

  RECIPES.forEach((r) => {
    const rk = typeof recId === "function" ? recId(r) : r.id || r.o;
    const autoOn =
      typeof isRecAutoOn === "function"
        ? isRecAutoOn(r)
        : !!(r.auto && S.auto[rk]);
    if (!r.auto || !autoOn || !recUnlocked(r) || effBcount(r.auto) <= 0) return;

    let lim = useLim
      ? r.o === "bread"
        ? autoToolTarget("bread")
        : getAutoLimit(r.o)
      : null;

    if (rk === "flour_mill") {
      const breadLim = useLim ? autoToolTarget("bread") : Infinity;
      const someoneBakes =
        workersOf("baker").count > 0 ||
        (effBcount("bakery") > 0 &&
          breadRecRef &&
          recUnlocked(breadRecRef) &&
          isRecAutoOn(breadRecRef)) ||
        (workersOf("craft").count > 0 && isAutoOn("autoFoodCraft"));
      const canBakeNow =
        breadRecRef &&
        recUnlocked(breadRecRef) &&
        someoneBakes &&
        stock("bread") < breadLim;
      if (!canBakeNow && !(S.auto && S.auto[rk] === true)) return;
      if (!canBakeNow && S.auto && S.auto[rk] === true) {
        lim = lim != null ? lim : getAutoLimit("flour");
      }
    }

    const baseRuns =
      r.auto === "mill"
        ? Math.max(1, Math.round(effBcount("mill") * 3))
        : r.auto === "bakery"
          ? Math.max(1, Math.round(effBcount("bakery") * 2))
          : Math.min(8, cap);
    const runs = baseRuns * (has("conveyor") ? 2 : 1);
    const job = jobForRecipe(r);
    runAutoRecipe(r, lim, rawMin, runs, job);
  });

  const cs = craftSupportStats();
  if (cs.count > 0) {
    let opsLeft = cs.ops;
    const giveCraftXp = () => {
      namedWorkers("craft").forEach((p) => {
        let sk = JOBS.craft.sk;
        while (SKILLS[sk] && SKILLS[sk][2] && p.sk[SKILLS[sk][2]] != null)
          sk = SKILLS[sk][2];
        p.sk[sk] = (p.sk[sk] || 0) + 1.5;
      });
    };

    // 2. Авто-переработка пищи (мука, хлеб, сыр) — руками ремесленников
    if (
      opsLeft > 0 &&
      typeof isAutoOn === "function" &&
      isAutoOn("autoFoodCraft")
    ) {
      const foodCap = Math.min(
        4,
        1 + effBcount("hearth") + effBcount("workshop"),
      );
      const breadLim = useLim ? autoToolTarget("bread") : Infinity;
      const canManualBake =
        breadRecRef &&
        recUnlocked(breadRecRef) &&
        !(S.auto && S.auto.bread === false) &&
        stock("bread") < breadLim;
      for (const id of ["flour", "bread", "cheese"]) {
        if (opsLeft <= 0) break;
        if (id === "flour" && (effBcount("mill") > 0 || !canManualBake))
          continue;
        if (id === "bread" && S.auto && S.auto.bread === false) continue;
        const r =
          RECIPES.filter(
            (x) =>
              x.o === id &&
              recUnlocked(x) &&
              (!x.need || effBcount(x.need) > 0),
          ).sort((a, b) => b.q - a.q)[0] ||
          RECIPES.find((x) => x.o === id && recUnlocked(x));
        const lim = useLim
          ? id === "bread"
            ? autoToolTarget("bread")
            : getAutoLimit(id)
          : null;
        opsLeft -= runAutoRecipe(
          r,
          lim,
          rawMin,
          Math.min(foodCap, opsLeft),
          "craft",
        );
      }
    }

    // 3. Авто-поддержание базовых инструментов и полуфабрикатов
    if (
      opsLeft > 0 &&
      typeof isAutoOn === "function" &&
      isAutoOn("autoToolsCraft")
    ) {
      const toolCap = Math.min(3, 1 + effBcount("workshop"));
      for (const id of [
        "sharp",
        "cord",
        "scraper",
        "basket",
        "pot",
        "trap",
        "net",
        "net_bone",
        "raft",
        "axe",
        "spear",
        "leather",
        "clothes",
        "clothes_bone",
      ]) {
        if (opsLeft <= 0) break;
        const r =
          typeof findRecipe === "function"
            ? findRecipe(id)
            : RECIPES.find((x) => (x.id || x.o) === id);
        const target = autoToolTarget(r ? r.o : id);
        if (target > 0) {
          opsLeft -= runAutoRecipe(
            r,
            target,
            rawMin,
            Math.min(toolCap, opsLeft),
            "craft",
          );
        }
      }
    }

    // 3.5. Авто-помол костяной муки (оставляем минимум 2 кости на шитьё и ремонт)
    if (
      opsLeft > 0 &&
      has("farming") &&
      workersOf("farmer").count > 0 &&
      (isAutoOn("autoFoodCraft") || isAutoOn("autoToolsCraft"))
    ) {
      const bmRec =
        typeof findRecipe === "function"
          ? findRecipe("bonemeal")
          : RECIPES.find((x) => x.o === "bonemeal");
      const bmTarget = autoToolTarget("bonemeal");
      let bmRuns = Math.min(3, opsLeft);
      while (
        bmRuns-- > 0 &&
        opsLeft > 0 &&
        bmRec &&
        recUnlocked(bmRec) &&
        stock("bonemeal") < bmTarget &&
        stock("bone") >= 3
      ) {
        addRes("bone", -1);
        addRes("bonemeal", bmRec.q);
        S.stats.crafts.bonemeal = (S.stats.crafts.bonemeal || 0) + bmRec.q;
        giveCraftXp();
        opsLeft--;
      }
    }

    // 4. Мелкий ремонт обветшавших зданий (за кость или лишние палки)
    if (opsLeft > 0) {
      if (!S.bldCond) S.bldCond = {};
      const damaged = Object.keys(BUILDINGS)
        .filter((id) => bcount(id) > 0 && !isBldPaused(id) && bldCond(id) < 100)
        .sort((a, b) => bldCond(a) - bldCond(b));
      for (const id of damaged) {
        while (opsLeft > 0 && bldCond(id) < 100) {
          const mat =
            stock("bone") >= 1
              ? "bone"
              : stock("sticks") > Math.max(1, rawMin)
                ? "sticks"
                : null;
          if (!mat) break;
          addRes(mat, -1);
          S.bldCond[id] = clamp(bldCond(id) + 5, 25, 100);
          opsLeft--;
          giveCraftXp();
        }
        if (opsLeft <= 0) break;
      }
    }

    // 5. Выточка острия из залежалой кости (2 кости -> 1 остриё)
    const sharpTarget = Math.max(4, autoToolTarget("sharp"));
    while (opsLeft > 0 && stock("bone") >= 2 && stock("sharp") < sharpTarget) {
      addRes("bone", -2);
      addRes("sharp", 1);
      S.stats.crafts.sharp = (S.stats.crafts.sharp || 0) + 1;
      opsLeft--;
      giveCraftXp();
    }
  }
}

function estHuntYield(w, tm) {
  const tMap = typeof T !== "undefined" && T && T.animals ? T.animals : null;
  let totW = 0;
  if (tMap) for (const k in tMap) if (ANIMALS[k]) totW += tMap[k];
  const entries =
    totW > 0
      ? Object.keys(tMap)
          .filter((k) => ANIMALS[k])
          .map((k) => [ANIMALS[k], tMap[k] / totW])
      : Object.values(ANIMALS).map((a) => [a, 1 / Object.keys(ANIMALS).length]);

  let att = 0,
    meat = 0;
  const addH = (lv) => {
    const x = 0.5 + 0.05 * Math.max(0, lv);
    const n = Math.floor(x) + 1;
    const x1 = x / n;
    att += n;
    for (let i = 0; i < entries.length; i++) {
      const [a, wt] = entries[i];
      meat += n * wt * a.meat * clamp(a.diff * tm * x1, 0.03, 0.95);
    }
  };
  if (w && Array.isArray(w.named)) {
    w.named.forEach((p) => addH(jlvl(p, "hunt")));
    const abTot = (w.ab || 0) + (w.foreignAb || 0);
    for (let i = 0; i < abTot; i++) addH(eraAvg());
  } else {
    const cnt = (w && w.count) || 0;
    const lv = w && w.avg != null ? w.avg : eraAvg();
    for (let i = 0; i < cnt; i++) addH(lv);
  }
  return { att, meat };
}

function estFishYield(count, avgSkill, tm) {
  if (!count || count <= 0) return { att: 0, meat: 0 };
  const sm = skillMult(avgSkill != null ? avgSkill : eraAvg());
  const att = Math.max(1, Math.round(count * 3 * sm));
  const ft = typeof fishTable === "function" ? fishTable() : FISH;
  const tMap = typeof T !== "undefined" && T && T.fish ? T.fish : null;
  let totW = 0;
  if (tMap) for (const k in tMap) if (ft[k] || FISH[k]) totW += tMap[k];
  const entries =
    totW > 0
      ? Object.keys(tMap)
          .filter((k) => ft[k] || FISH[k])
          .map((k) => [ft[k] || FISH[k], tMap[k] / totW])
      : Object.values(ft).map((f) => [f, 1 / Object.keys(ft).length]);

  let perCast = 0;
  for (let i = 0; i < entries.length; i++) {
    const [f, wt] = entries[i];
    perCast += wt * f.meat * clamp(f.diff * tm * sm, 0.05, 0.97);
  }
  return { att, meat: att * perCast };
}

function estJobFoodPerWorker(j, s = S ? S.tick % 4 : 0) {
  const sm = skillMult(eraAvg());
  const tm = toolMult(j);
  if (j === "fish") return estFishYield(1, eraAvg(), tm).meat;
  if (j === "hunt") return estHuntYield({ count: 1, avg: eraAvg() }, tm).meat;
  if (j === "baker") return 3.5 * tm * sm;
  if (j === "herder") return (1.8 + 0.5) * tm * sm;
  if (j === "rancher") return 2.2 * tm * sm;
  if (j === "farmer") {
    const y = JOBS.farmer.y(s);
    return ((y.grain || 0) * 0.8 + (y.berries || 0)) * tm * sm;
  }
  if (j === "gather") return (JOBS.gather.y(s).berries || 0) * tm * sm;
  return 0;
}

function planNeedJobs(poolCount, opts = {}) {
  const pool = Math.max(0, Math.floor(Number(poolCount) || 0));
  const out = {};
  if (!S || pool <= 0) return out;

  const s = opts.season != null ? opts.season : S.tick % 4;
  const eco = opts.eco != null ? !!opts.eco : false;
  const canDo = (j) =>
    typeof jobAssignable === "function" ? jobAssignable(j) : jobReady(j).ok;
  const namedCnt = (j) => (JOBS[j] ? workersOf(j).named.length : 0);

  const millFlourRec = RECIPES.find((x) => x.id === "flour_mill");
  const canMillFlour =
    effBcount("mill") > 0 &&
    stock("grain") >= 3 &&
    millFlourRec &&
    recUnlocked(millFlourRec) &&
    typeof isRecAutoOn === "function" &&
    isRecAutoOn(millFlourRec);
  const bakeableFlour =
    stock("flour") +
    (canMillFlour
      ? Math.min(stock("grain"), Math.round(effBcount("mill") * 3) * 3)
      : 0);
  const breadNeedRoom =
    !(typeof isAutoOn === "function" && isAutoOn("craftLimits")) ||
    stock("bread") < autoToolTarget("bread");

  let rem = pool;
  const addJob = (j, n) => {
    const take = Math.min(rem, Math.max(0, Math.floor(n)));
    if (take <= 0) return 0;
    out[j] = (out[j] || 0) + take;
    rem -= take;
    return take;
  };
  const totalIn = (j) => namedCnt(j) + (out[j] || 0);

  // 0. Закреплённые игроком минимумы (замки) — резервируем в первую очередь
  if (S.jobLocks && typeof S.jobLocks === "object") {
    for (const j in S.jobLocks) {
      if (rem <= 0) break;
      const lk = Math.floor(Number(S.jobLocks[j]) || 0);
      if (lk > 0 && canDo(j)) addJob(j, lk);
    }
  }

  // 1. Потолки по ресурсам и состоянию поселения
  const trees = T ? T.trees : 0;
  const treesMax =
    T && Array.isArray(T.cells)
      ? T.cells.reduce((a, c) => a + (c.treesMax || 0), 0)
      : trees;
  const anim = T ? T.animalTotal : 0;
  const fish = T && T.water ? T.fishTotal : 0;
  const berryCap = T ? T.berryCap || 0 : 0;

  const capOf = (j) => {
    if (!canDo(j)) return 0;
    if (j === "hunt") {
      if (eco && anim <= 10) return 0;
      return Math.floor(anim / (eco ? 20 : 15));
    }
    if (j === "fish") {
      if (!T || !T.water || (eco && fish <= 20)) return 0;
      return Math.floor(fish / (eco ? 35 : 30));
    }
    if (j === "wood") {
      if (eco && trees <= 20) return 0;
      return Math.floor(trees / (eco ? 30 : 25));
    }
    if (j === "gather") {
      const yB = Math.max(
        0.5,
        JOBS.gather.y(s).berries * toolMult("gather") * skillMult(eraAvg()),
      );
      const maxForBerry = Math.max(
        1,
        Math.ceil((berryCap * (eco ? 1.0 : 1.25)) / yB),
      );
      return maxForBerry;
    }
    if (j === "builder") {
      if (!S.queue || S.queue.length === 0) return 0;
      const qLeft = S.queue.reduce((a, q) => a + Math.max(0, q.left || 0), 0);
      return clamp(Math.ceil(qLeft / 5), 1, Math.max(2, Math.ceil(pool * 0.3)));
    }
    if (j === "healer") {
      const wounded = alive().filter((p) => p.health < 90).length;
      if (stock("herbs") < 1 && wounded === 0) return pool >= 12 ? 1 : 0;
      return clamp(Math.ceil(Math.max(1, wounded) / 2), 1, 3);
    }
    if (j === "smelter") {
      const fc = effBcount("forge");
      if (fc <= 0) return 0;
      const hasRaw =
        (stock("copperOre") >= 2 ||
          stock("tinOre") >= 2 ||
          stock("ironOre") >= 2 ||
          stock("sand") >= 2) &&
        (stock("coal") >= 1 || stock("wood") >= 4);
      return hasRaw ? Math.min(3, Math.ceil(fc) + 1) : 0;
    }
    if (j === "forester") {
      if (trees >= Math.max(120, Math.round(treesMax * 0.85))) return 0;
      return Math.max(1, Math.ceil(pool * 0.15));
    }
    if (j === "fishfarmer") {
      if (!T || !T.water) return 0;
      if (fish >= 220) return 0;
      return Math.max(1, Math.ceil(pool * 0.12));
    }
    if (j === "craft") {
      return Math.max(1, Math.min(3, Math.ceil(pool * 0.12)));
    }
    if (j === "scientist") {
      return typeof jobCapPlaces === "function"
        ? jobCapPlaces("scientist")
        : 14;
    }
    if (j === "keeper") {
      return typeof jobCapPlaces === "function" ? jobCapPlaces("keeper") : 2;
    }
    if (j === "baker") {
      const maxP =
        typeof jobCapPlaces === "function" ? jobCapPlaces("baker") : 1;
      if (maxP <= 0 || !breadNeedRoom || bakeableFlour < 2) return 0;
      return Math.min(maxP, Math.max(1, Math.ceil(bakeableFlour / 4)));
    }
    return pool;
  };
  const roomFor = (j) => Math.max(0, capOf(j) - totalIn(j));

  // 2. Воины (мир / угроза / война)
  const atWar =
    S.world &&
    Array.isArray(S.world.ents) &&
    S.world.ents.some((e) => e.status === "war");
  const threat =
    !atWar &&
    S.world &&
    Array.isArray(S.world.ents) &&
    S.world.ents.some(
      (e) =>
        e.status === "scouted" && e.rel < -25 && e.mil > defensePower() * 0.7,
    );
  const warShare = atWar ? 0.22 : threat ? 0.14 : pool <= 4 ? 0 : 0.08;
  const warTarget = canDo("warrior")
    ? Math.max(atWar ? 2 : 0, Math.round(popTotal() * warShare))
    : 0;

  // 3. Адаптивный бюджет еды с учётом сезона и текущего запаса
  const need = Math.max(1, S.trend && S.trend.need ? S.trend.need : popTotal());
  const foodSeasons = foodUnits() / need;
  const winterSoon = s === 2;
  const foodMult =
    foodSeasons < 3
      ? 1.65
      : foodSeasons < 6 || (winterSoon && foodSeasons < 8)
        ? 1.35
        : foodSeasons < 12
          ? 1.15
          : 0.85;
  const targetFoodIn = need * foodMult;

  const estFoodYield = (j) => {
    if (j === "baker") {
      if (!breadNeedRoom || bakeableFlour < 2) return 0;
      const denom = Math.max(1, namedCnt("baker"));
      return Math.min(
        estJobFoodPerWorker("baker", s),
        ((bakeableFlour / 2) * 2.0) / denom,
      );
    }
    return estJobFoodPerWorker(j, s);
  };

  let curFoodEst = 0;
  let foodAssigned = 0;
  FOOD_JOBS.forEach((j) => {
    curFoodEst += totalIn(j) * estFoodYield(j);
    foodAssigned += out[j] || 0;
  });

  const foodRanked = FOOD_JOBS.filter(
    (j) => roomFor(j) > 0 && estFoodYield(j) > 0,
  ).sort((a, b) => estFoodYield(b) - estFoodYield(a));

  const maxFoodPool =
    foodSeasons < 3
      ? Math.ceil(pool * 0.85)
      : foodSeasons < 6
        ? Math.ceil(pool * 0.65)
        : Math.ceil(pool * 0.55);

  for (const j of foodRanked) {
    if (curFoodEst >= targetFoodIn || foodAssigned >= maxFoodPool || rem <= 0)
      break;
    const perW = estFoodYield(j);
    const needW = Math.ceil((targetFoodIn - curFoodEst) / perW);
    const take = addJob(
      j,
      Math.min(needW, roomFor(j), maxFoodPool - foodAssigned),
    );
    curFoodEst += take * perW;
    foodAssigned += take;
  }

  // 4. Обязательные службы: стройка, лечение, оборона, восстановление угодий
  if (rem > 0 && roomFor("builder") > 0) {
    addJob("builder", roomFor("builder"));
  }
  if (rem > 0 && roomFor("healer") > 0) {
    addJob("healer", roomFor("healer"));
  }
  if (
    rem > 0 &&
    warTarget > totalIn("warrior") &&
    !(foodSeasons < 2 && !atWar)
  ) {
    addJob("warrior", warTarget - totalIn("warrior"));
  }
  if (rem > 0 && roomFor("forester") > 0 && totalIn("wood") > 0) {
    const needF = Math.max(
      1,
      Math.ceil((totalIn("wood") * 1.1) / (3 * (1 + effBcount("nursery")))),
    );
    addJob("forester", Math.min(needF, roomFor("forester")));
  }
  if (rem > 0 && roomFor("fishfarmer") > 0 && totalIn("fish") > 0) {
    addJob("fishfarmer", Math.min(2, roomFor("fishfarmer")));
  }
  // 4b. Ремесленник обязателен, если включён авто-крафт пищи или инструментов —
  // иначе пресет "full" включает autoFoodCraft/autoToolsCraft, но planNeedJobs
  // может не выдать ни одного craft-рабочего (низкий вес в секции 5), и
  // автоматизация простаивает без исполнителя.
  if (
    rem > 0 &&
    roomFor("craft") > 0 &&
    typeof isAutoOn === "function" &&
    (isAutoOn("autoFoodCraft") || isAutoOn("autoToolsCraft"))
  ) {
    addJob("craft", Math.min(1, roomFor("craft")));
  }
  if (rem > 0 && roomFor("baker") > 0 && bakeableFlour >= 2 && breadNeedRoom) {
    addJob("baker", roomFor("baker"));
  }

  // 5. Материалы, наука, ремёсла — по текущему дефициту и весам
  if (rem > 0) {
    const qNeed = { wood: 0, stone: 0, clay: 0 };
    if (Array.isArray(S.queue)) {
      S.queue.forEach((q) => {
        const c = BUILDINGS[q.id] && BUILDINGS[q.id].cost;
        if (!c) return;
        for (const k in qNeed) qNeed[k] += c[k] || 0;
      });
    }
    const upkWood = (S.trend && S.trend.upkeep && S.trend.upkeep.wood) || 0;
    const upkStone = (S.trend && S.trend.upkeep && S.trend.upkeep.stone) || 0;
    const needWood = stock("wood") < 35 + qNeed.wood + upkWood * 4;
    const needStone =
      stock("stone") < 20 + qNeed.stone + upkStone * 4 ||
      stock("flint") < 12 ||
      stock("clay") < 10 + qNeed.clay;

    const weights = [
      ["wood", needWood ? 26 : 12],
      ["knap", needStone ? 24 : canDo("miner") ? 6 : 12],
      ["miner", canDo("miner") ? 26 : 0],
      ["smelter", roomFor("smelter") > 0 ? 14 : 0],
      ["scientist", canDo("scientist") ? 32 : 0],
      ["engineer", canDo("engineer") ? 20 : 0],
      ["keeper", canDo("scientist") ? 6 : 20],
      ["craft", roomFor("craft") > 0 ? 8 : 0],
      ["forester", roomFor("forester") > 0 ? 10 : 0],
      ["fishfarmer", roomFor("fishfarmer") > 0 ? 8 : 0],
    ].filter(([j, w]) => w > 0 && roomFor(j) > 0);

    const wSum = weights.reduce((a, x) => a + x[1], 0);
    if (wSum > 0) {
      const remStart = rem;
      for (const [j, w] of weights) {
        if (rem <= 0) break;
        const share = Math.round((remStart * w) / wSum);
        addJob(j, Math.min(share, roomFor(j)));
      }
      // Добираем остаток округления по убыванию веса
      for (const [j] of weights.slice().sort((a, b) => b[1] - a[1])) {
        if (rem <= 0) break;
        addJob(j, roomFor(j));
      }
    }
  }

  // 6. Если в редком случае все приоритеты забиты под потолок — пристраиваем остаток
  if (rem > 0) {
    const fallback = [
      "scientist",
      "keeper",
      "farmer",
      "gather",
      "miner",
      "knap",
      "craft",
      "engineer",
      "herder",
      "rancher",
      "warrior",
    ].filter((j) => canDo(j));
    if (fallback.length) {
      let idx = 0;
      let guard = 0;
      while (rem > 0 && guard++ < pool * 2) {
        const j = fallback[idx % fallback.length];
        if (roomFor(j) > 0) addJob(j, 1);
        else if (fallback.every((x) => roomFor(x) <= 0)) {
          addJob(j, rem);
          break;
        }
        idx++;
      }
    }
  }

  return out;
}

function pickBestFoodJob(eco, s) {
  const canDo = (j) =>
    typeof jobAssignable === "function" ? jobAssignable(j) : jobReady(j).ok;
  const order =
    s === 3
      ? ["fish", "herder", "gather", "hunt", "farmer"]
      : ["fish", "herder", "farmer", "gather", "hunt"];
  for (const j of order) {
    if (!canDo(j)) continue;
    if (eco && j === "hunt" && T && T.animalTotal <= 10) continue;
    if (eco && j === "fish" && T && T.fishTotal <= 20) continue;
    return j;
  }
  return canDo("gather") ? "gather" : canDo("farmer") ? "farmer" : null;
}

function enforceJobLocks(allowReassign = false) {
  if (!S || !S.jobLocks || typeof S.jobLocks !== "object") return false;
  if (!S.jobs) S.jobs = {};
  const canDo = (j) =>
    typeof jobAssignable === "function" ? jobAssignable(j) : jobReady(j).ok;
  let changed = false;

  for (const j in S.jobLocks) {
    const lk = Math.floor(Number(S.jobLocks[j]) || 0);
    if (lk <= 0 || !JOBS[j] || !canDo(j)) continue;
    const cur = S.jobs[j] || 0;
    if (cur >= lk) continue;
    let need = lk - cur;

    const free = assigned().abstractFree;
    if (free > 0) {
      const take = Math.min(need, free);
      S.jobs[j] = (S.jobs[j] || 0) + take;
      need -= take;
      changed = true;
    }

    if (need > 0 && allowReassign) {
      while (need > 0) {
        let bestDonor = null;
        let bestSurplus = 0;
        for (const other in S.jobs) {
          if (other === j) continue;
          const otherLk = typeof jobLock === "function" ? jobLock(other) : 0;
          const surplus = (S.jobs[other] || 0) - otherLk;
          if (surplus > bestSurplus) {
            bestSurplus = surplus;
            bestDonor = other;
          }
        }
        if (!bestDonor || bestSurplus <= 0) break;
        const take = Math.min(need, bestSurplus);
        S.jobs[bestDonor] -= take;
        S.jobs[j] = (S.jobs[j] || 0) + take;
        need -= take;
        changed = true;
      }
    }
  }
  return changed;
}

function autoWorkersTick(s) {
  if (!S) return;
  alive().forEach((p) => {
    if (
      p.id === S.rulerId ||
      age(p) < 12 ||
      age(p) >= 70 ||
      p.job ||
      (typeof isPlayerControlled === "function" && isPlayerControlled(p)) ||
      /* Дети семьи игрока 12-15 (в т.ч. из смешанных браков) ждут
       * окна выбора дела. */
      (typeof awaitsChildWindow === "function" && awaitsChildWindow(p))
    )
      return;
    p.pendingJobPick = false;
    p.job =
      typeof autoJobFor === "function"
        ? autoJobFor(p)
        : pickBestFoodJob(false, s);
    const d = p.dyn != null ? S.dyn.find((x) => x.id === p.dyn) : null;
    if (JOBS[p.job] && typeof log === "function")
      log(
        "people",
        JOBS[p.job].i,
        `<b>${esc(p.name)}</b>${d ? ` (${esc(d.name)})` : ""} — род направляет на дело: <b>${JOBS[p.job].n}</b>.`,
      );
  });
  /* --- Рефлекс выживания: голод поднимает свободные руки на добычу пищи ---
   * Если поселение ГОЛОДАЕТ, безымянные взрослые без работы не ждут
   * распоряжений игрока: голодные люди сами идут за едой.
   * Ставим их на «всегда productive» пищевые профессии (собирательство,
   * при его устаревании — земледелие/скотоводство). Охоту и рыбалку
   * рефлекторно НЕ назначаем: попытки ограничены конечной природой,
   * а «бережный промысел» — осознанная политика игрока.
   * jobLock здесь не мешает: замок защищает работника от снятия,
   * а не запрет на назначение.
   * Это НЕ автоматизация: рефлекс работает при любом autoCfg.master/
   * idleAssign и трогает только СВОБОДНЫЕ руки. После голода назначение
   * не откатывается — перекроить руки обратно игрок может сам. */
  if (S.hunger > 0 && S.jobs && typeof assigned === "function") {
    const idle = assigned().abstractFree;
    const can = (j) =>
      typeof jobAssignable === "function"
        ? jobAssignable(j)
        : typeof jobReady === "function"
          ? jobReady(j).ok
          : true;
    const famineJobs = ["gather", "farmer", "herder", "rancher"].filter(can);
    if (idle > 0 && famineJobs.length) {
      const j = famineJobs[0];
      S.jobs[j] = (S.jobs[j] || 0) + idle;
      if (typeof reconcileJobsBySource === "function") reconcileJobsBySource();
      if (S.flags && !S.flags.famineReliefLogged) {
        S.flags.famineReliefLogged = true;
        log(
          "people",
          "🍽️",
          `Голод поднимает народ: <b>${idle}</b> свободных рук сами встали на «${JOBS[j].n}».`,
        );
      }
      if (typeof D !== "undefined") {
        D.people = 1;
        D.status = 1;
      }
    }
  } else if (S.hunger <= 0 && S.flags && S.flags.famineReliefLogged) {
    S.flags.famineReliefLogged = false;
  }
  if (!S.autoCfg || !S.autoCfg.master) return;
  if (!S.autoMem) S.autoMem = {};
  const eco = isAutoOn("ecoGuard");

  // Режим «Умное автораспределение»: ИИ сам адаптивно управляет безымянным штатом
  if (isAutoOn("idleAssign") && S.autoCfg.idleAssign === "balanced") {
    const prevJobs = JSON.stringify(S.jobs || {});
    S.autoMem.borrowedBuildersList = [];
    S.autoMem.winterShifts = [];
    S.autoMem.warRecruited = 0;
    S.jobs = planNeedJobs(
      typeof playerDemoAdults === "function" ? playerDemoAdults() : S.demo.a,
      { season: s, eco },
    );
    if (typeof reconcileJobsBySource === "function") reconcileJobsBySource();
    alive().forEach((p) => {
      if (
        p.id === S.rulerId ||
        age(p) < 12 ||
        age(p) >= 70 ||
        p.job ||
        p.pendingJobPick ||
        (typeof isPlayerControlled === "function" && !isPlayerControlled(p))
      )
        return;
      p.job =
        typeof autoJobFor === "function"
          ? autoJobFor(p)
          : pickBestFoodJob(eco, s);
    });
    if (typeof D !== "undefined" && JSON.stringify(S.jobs) !== prevJobs) {
      D.people = 1;
      D.status = 1;
    }
    return;
  }

  if (enforceJobLocks(isAutoOn("idleAssign")) && typeof D !== "undefined") {
    D.people = 1;
    D.status = 1;
  }

  const lockOf = (j) => (typeof jobLock === "function" ? jobLock(j) : 0);

  // 1. При истощении леса/рыбы переводим лишних (сверх замка) в восстановление
  if (eco) {
    if (
      T &&
      T.trees <= 20 &&
      (S.jobs.wood || 0) > lockOf("wood") &&
      (typeof jobAssignable === "function"
        ? jobAssignable("forester")
        : jobReady("forester").ok)
    ) {
      const move = Math.max(0, (S.jobs.wood || 0) - lockOf("wood"));
      S.jobs.wood -= move;
      S.jobs.forester = (S.jobs.forester || 0) + move;
    }
    if (
      T &&
      T.water &&
      T.fishTotal <= 25 &&
      (S.jobs.fish || 0) > lockOf("fish") &&
      (typeof jobAssignable === "function"
        ? jobAssignable("fishfarmer")
        : jobReady("fishfarmer").ok)
    ) {
      const move = Math.max(0, (S.jobs.fish || 0) - lockOf("fish"));
      S.jobs.fish -= move;
      S.jobs.fishfarmer = (S.jobs.fishfarmer || 0) + move;
    }
  }

  // 2. Временный резерв строителей на время активной стройки
  if (
    isAutoOn("builderReserve") &&
    (typeof jobAssignable === "function"
      ? jobAssignable("builder")
      : jobReady("builder").ok)
  ) {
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
          const keep = Math.max(d === "gather" ? 1 : 0, lockOf(d));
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
        const fromBld = Math.min(
          item.n,
          Math.max(0, (S.jobs.builder || 0) - lockOf("builder")),
        );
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
        const poolA =
          typeof playerDemoAdults === "function"
            ? playerDemoAdults()
            : S.demo.a;
        let shiftNeed = Math.max(1, Math.ceil(poolA * 0.25));
        const shifts = [];
        for (const d of ["wood", "knap", "craft", "miner", "keeper"]) {
          if (shiftNeed <= 0) break;
          const avail = Math.max(0, (S.jobs[d] || 0) - lockOf(d));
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
        const fromJob = Math.min(
          item.n,
          Math.max(0, (S.jobs[item.to] || 0) - lockOf(item.to)),
        );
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
      const back = Math.min(
        S.autoMem.warRecruited,
        Math.max(0, (S.jobs.warrior || 0) - lockOf("warrior")),
      );
      if (back > 0) S.jobs.warrior -= back;
      S.autoMem.warRecruited = 0;
    }
  }

  // 4. Занять свободные руки работой
  if (isAutoOn("idleAssign")) {
    const mode = S.autoCfg.idleAssign;
    let ab = assigned().abstractFree;
    if (ab > 0 && typeof D !== "undefined") {
      D.people = 1;
      D.status = 1;
    }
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
        ].filter((j) =>
          typeof jobAssignable === "function"
            ? jobAssignable(j)
            : jobReady(j).ok,
        );
        if (!rot.length) return null;
        return rot.sort((a, b) => (S.jobs[a] || 0) - (S.jobs[b] || 0))[0];
      }
      return JOBS[mode] &&
        (typeof jobAssignable === "function"
          ? jobAssignable(mode)
          : jobReady(mode).ok)
        ? mode
        : null;
    };

    if (ab > 0) {
      const sNeed = Math.max(
        1,
        S.trend && S.trend.need ? S.trend.need : popTotal(),
      );
      const needFoodNow =
        mode === "balanced" &&
        ((S.trend.food || 0) < 0 || foodUnits() / (sNeed * 4) < 2.0);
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
          .filter((j) =>
            typeof jobAssignable === "function"
              ? jobAssignable(j)
              : jobReady(j).ok,
          )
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

    // Именованные свободные взрослые правящего рода (кроме правителя)
    alive().forEach((p) => {
      if (
        p.id === S.rulerId ||
        age(p) < 12 ||
        age(p) >= 70 ||
        p.job ||
        p.pendingJobPick ||
        (typeof isPlayerControlled === "function" && !isPlayerControlled(p))
      )
        return;
      if (mode === "food") p.job = pickBestFoodJob(eco, s);
      else if (mode === "balanced")
        p.job =
          typeof autoJobFor === "function"
            ? autoJobFor(p)
            : pickBestFoodJob(eco, s);
      else if (
        JOBS[mode] &&
        (typeof jobAssignable === "function"
          ? jobAssignable(mode)
          : jobReady(mode).ok)
      )
        p.job = mode;
    });
  }
  if (typeof reconcileJobsBySource === "function") reconcileJobsBySource();
}
function buildSpeedNow() {
  const b = workersOf("builder");
  const knapHelp = Math.min(4, workersOf("knap").count) * 0.08;
  const base = b.count > 0 ? b.count * skillMult(b.avg) : 0.35 + knapHelp;
  if (base <= 0) return 0;
  let speed = base * constructCoeff();
  speed *= 1 + 0.15 * Math.min(3, stock("wheel"));
  if (typeof stabilityState === "function") speed *= stabilityState().build;
  return speed;
}

/* Под-тик стройки: прогресс течёт ВНУТРИ сезона (вызывается из
 * subTickStep). Сколько уже «предоплачено» под-тиками, помнит
 * S.subAccBuild; buildTick на границе сезона довносит только остаток,
 * поэтому итог сезона не меняется — меняется лишь плавность. */
function applyBuildWork(work) {
  if (!S || !Array.isArray(S.queue) || !S.queue.length) return;
  let budget = Number(work) || 0;
  let guard = 0;
  while (S.queue.length > 0 && guard++ < 32) {
    const q = S.queue[0];
    if (budget > 0) {
      q.left -= budget;
      budget = 0;
    }
    if (q.left <= 0) {
      const carry = -q.left;
      q.left = 0;
      if (!completeBuildHead()) break;
      budget += carry;
    } else {
      break;
    }
  }
}

function buildSubTick(dt) {
  if (!S || !Array.isArray(S.queue) || !S.queue.length) return;
  /* Скорость считаем один раз на сезон (первый под-тик): buildTick на
   * границе всё равно довносит разницу, итог сезона остаётся точным. */
  if (S._subBSTick !== S.tick) {
    S._subBS = buildSpeedNow();
    S._subBSTick = S.tick;
  }
  const speed = S._subBS || 0;
  if (!(speed > 0)) return;
  const step = speed * dt;
  S.subAccBuild = (S.subAccBuild || 0) + step;
  applyBuildWork(step);
}

function buildTick() {
  const acc = S.subAccBuild || 0;
  S.subAccBuild = 0;
  if (!S.queue.length) {
    S.trend.buildSpeed = 0;
    return;
  }
  const speed = buildSpeedNow();
  if (!(speed > 0)) {
    S.trend.buildSpeed = 0;
    return;
  }
  /* Под-тики уже продвинули стройку внутри сезона (buildSubTick) —
   * довносим остаток, чтобы итог сезона совпадал с прежним. */
  const rem = Math.max(0, speed - acc);
  S.trend.buildSpeed = speed;
  applyBuildWork(rem);
}

function completeBuildHead() {
  if (!S || !Array.isArray(S.queue) || !S.queue.length) return false;
  const q = S.queue[0];
  if (!q || q.left > 0) return false;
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
  return true;
}

function moveBuildQueue(idx, dir) {
  if (!S || !Array.isArray(S.queue)) return false;
  const i = Number(idx);
  const d = Number(dir);
  if (!Number.isInteger(i) || !Number.isInteger(d) || d === 0) return false;
  const j = i + d;
  if (i < 0 || i >= S.queue.length || j < 0 || j >= S.queue.length)
    return false;
  const tmp = S.queue[i];
  S.queue[i] = S.queue[j];
  S.queue[j] = tmp;
  return true;
}

function autoHousingTick() {
  if (typeof isAutoOn !== "function" || !isAutoOn("autoHousing")) return;
  const qMax = typeof buildQueueMax === "function" ? buildQueueMax() : 3;
  if (S.queue.length >= qMax) return;

  const queuedCap = S.queue.reduce(
    (sum, q) => sum + ((BUILDINGS[q.id] && BUILDINGS[q.id].seats) || 0),
    0,
  );
  const projectedCap = housingCap() + queuedCap;
  if (popTotal() < projectedCap) return;

  const canBld = (id) => {
    const b = BUILDINGS[id];
    const q = S.queue.filter((x) => x.id === id).length;
    return (
      b &&
      (!b.t || has(b.t)) &&
      (!b.stage || S.stage >= b.stage) &&
      bcount(id) + q < b.max
    );
  };

  let targetType = "hut";
  let bldDef = BUILDINGS.hut;

  if (canBld("quarter") && canPay(BUILDINGS.quarter.cost)) {
    targetType = "quarter";
    bldDef = BUILDINGS.quarter;
  } else if (canBld("house") && canPay(BUILDINGS.house.cost)) {
    targetType = "house";
    bldDef = BUILDINGS.house;
  } else if (
    !canPay(BUILDINGS.hut.cost) &&
    typeof planCostCraft === "function"
  ) {
    const plan = planCostCraft(BUILDINGS.hut.cost);
    if (plan && typeof execCraftPlan === "function") execCraftPlan(plan);
  }

  if (pay(bldDef.cost)) {
    S.queue.push({ id: targetType, left: bldDef.time });
    log(
      "people",
      bldDef.i,
      `Авто-жильё: заложен ${bldDef.n.toLowerCase()} (мест: ${housingCap()}, жителей: ${popTotal()}).`,
    );
    D.settle = 1;
    D.build = 1;
  }
}

function planCostCraft(cost, preferRec = null) {
  if (!S || !cost) return null;
  const sim = {};
  const getSim = (k) => (sim[k] != null ? sim[k] : (sim[k] = stock(k)));
  const steps = [];
  const recListMap = new Map();
  RECIPES.forEach((r) => {
    if (!recUnlocked(r)) return;
    if (!recListMap.has(r.o)) recListMap.set(r.o, []);
    recListMap.get(r.o).push(r);
  });
  const flList = recListMap.get("flour");
  if (flList && flList.length > 1 && effBcount("mill") > 0) {
    flList.sort((a, b) => b.q - a.q);
  }
  const craftNeed = (id, amt, visiting) => {
    const cands =
      preferRec && preferRec.o === id ? [preferRec] : recListMap.get(id);
    if (!cands || !cands.length || visiting.has(id)) return false;
    visiting.add(id);
    for (const r of cands) {
      const batches = Math.ceil((amt - 1e-6) / r.q);
      if (batches <= 0) {
        visiting.delete(id);
        return true;
      }
      const simSnap = Object.assign({}, sim);
      const stepsLen = steps.length;
      let ok = true;
      for (const inKey in r.in) {
        const req = r.in[inKey] * batches;
        const have = getSim(inKey);
        if (have + 1e-6 < req) {
          if (
            !craftNeed(inKey, req - have, visiting) ||
            getSim(inKey) + 1e-6 < req
          ) {
            ok = false;
            break;
          }
        }
        sim[inKey] = getSim(inKey) - req;
      }
      if (ok) {
        sim[id] = getSim(id) + batches * r.q;
        steps.push({ r, batches });
        visiting.delete(id);
        return true;
      }
      for (const k in sim) delete sim[k];
      Object.assign(sim, simSnap);
      steps.length = stepsLen;
    }
    visiting.delete(id);
    return false;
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
function planMaxCraft(resId, maxBatches = Infinity) {
  if (!S || !resId || maxBatches <= 0) return null;
  const r = RECIPES.find((x) => (x.id || x.o) === resId && recUnlocked(x));
  if (!r) return null;
  const outId = r.o;
  const cap = typeof ITEM_CAPS !== "undefined" ? ITEM_CAPS[outId] : null;
  if (cap != null) {
    const room = cap - stock(outId);
    if (room <= 0) return null;
    maxBatches = Math.min(maxBatches, Math.ceil(room / r.q));
  }
  const hardCap = Math.min(maxBatches, 10000);
  if (hardCap <= 0) return null;

  const tryBatches = (b) =>
    b > 0 ? planCostCraft({ [outId]: stock(outId) + b * r.q }, r) : null;

  let loPlan = tryBatches(1);
  if (!loPlan) return null;
  let lo = 1;
  if (hardCap === 1) return { batches: 1, out: r.q, plan: loPlan };

  let hi = Math.min(hardCap, 2);
  while (true) {
    const p = tryBatches(hi);
    if (p) {
      lo = hi;
      loPlan = p;
      if (hi >= hardCap) break;
      hi = Math.min(hardCap, hi * 2);
    } else {
      break;
    }
  }
  if (lo < hi) {
    let l = lo + 1,
      rBound = hi - 1;
    while (l <= rBound) {
      const mid = Math.floor((l + rBound) / 2);
      const p = tryBatches(mid);
      if (p) {
        lo = mid;
        loPlan = p;
        l = mid + 1;
      } else {
        rBound = mid - 1;
      }
    }
  }
  return { batches: lo, out: lo * r.q, plan: loPlan };
}

function execCraftPlan(plan) {
  if (!S || !plan || !Array.isArray(plan.steps) || !plan.steps.length)
    return null;
  const made = {};
  for (const st of plan.steps) {
    const r = st.r;
    if (!r || !recUnlocked(r) || st.batches <= 0) return null;
    const job = jobForRecipe(r);
    const p =
      namedWorkers(job).sort((x, y) => jlvl(y, job) - jlvl(x, job))[0] ||
      alive().find((x) => x.id !== S.rulerId && age(x) >= 12);
    const needAll = {};
    for (const k in r.in) needAll[k] = r.in[k] * st.batches;
    if (!pay(needAll)) return null;
    const totalOut = r.q * st.batches;
    addRes(r.o, totalOut);
    made[r.o] = (made[r.o] || 0) + totalOut;
    S.stats.crafts[r.o] = (S.stats.crafts[r.o] || 0) + totalOut;
    if (r.o === "leather") {
      const extraL = craftLeatherBatch(st.batches);
      if (extraL > 0) {
        addRes("leather", extraL);
        made.leather = (made.leather || 0) + extraL;
        S.stats.crafts.leather = (S.stats.crafts.leather || 0) + extraL;
      }
    }
    if (p) {
      let sk = JOBS[job].sk;
      while (SKILLS[sk] && SKILLS[sk][2] && p.sk[SKILLS[sk][2]] != null)
        sk = SKILLS[sk][2];
      p.sk[sk] = (p.sk[sk] || 0) + 6 * st.batches;
    }
  }
  return made;
}
function getUpkeepYearRecipe(id) {
  const b = BUILDINGS[id];
  const u = b && b.upkeep;
  if (!u) return null;
  if (u.yearPrinting && has("printing")) return u.yearPrinting;
  if (u.yearRoads && (has("roads") || has("concrete"))) return u.yearRoads;
  if (u.yearEra2 && S.era >= 2) return u.yearEra2;
  return u.year || null;
}

function bldSeasonNeedActive(id, u, s) {
  if (!u) return false;
  if (u.needJob && workersOf(u.needJob).count === 0) return false;
  if (u.needAuto) {
    const hasAutoRec = RECIPES.some((r) => {
      const rk = typeof recId === "function" ? recId(r) : r.id || r.o;
      return r.auto === u.needAuto && S.auto && S.auto[rk] && recUnlocked(r);
    });
    if (!hasAutoRec) return false;
  }
  const hasSeason = !!u.season || !!u.seasonAlt || (s === 3 && !!u.winterAlt);
  return hasSeason;
}

function upkeepTick(s, newYear) {
  if (!S) return;
  if (!S.bldCond) S.bldCond = {};
  if (!S.bldPaused) S.bldPaused = {};
  if (!S.bldActive) S.bldActive = {};

  const sUpk = {};
  const yUpk = {};
  const lack = [];

  for (const id in BUILDINGS) {
    const b = BUILDINGS[id];
    const u = b && b.upkeep;
    const cnt = bcount(id);
    if (!cnt) {
      S.bldCond[id] = 100;
      S.bldActive[id] = 1;
      continue;
    }
    if (S.bldCond[id] == null) S.bldCond[id] = 100;
    if (isBldPaused(id)) {
      S.bldActive[id] = 0;
      continue;
    }

    let cond = S.bldCond[id];

    // 1. Годовой ремонт
    const yr = getUpkeepYearRecipe(id);
    const inGrace = u && u.graceYears && S.tick < u.graceYears * 4;
    const yearCnt = inGrace
      ? Math.max(0, cnt - (u.graceFreeCount || cnt))
      : cnt;

    if (yr && yearCnt > 0) {
      const yCost = {};
      for (const k in yr) {
        const amt = yr[k] * yearCnt;
        yCost[k] = amt;
        yUpk[k] = (yUpk[k] || 0) + amt;
      }
      if (newYear) {
        if (pay(yCost)) {
          cond = Math.min(100, cond + 25);
        } else {
          const prevCond = cond;
          cond = Math.max(25, cond - 15);
          lack.push(id);
          if (prevCond >= 85 && cond < 85 && typeof log === "function") {
            log(
              "people",
              b.i,
              `<b class="warn">${b.n}: не хватает материалов на ремонт</b> — состояние снизилось до ${Math.round(cond)}%.`,
            );
          }
        }
      }
    }
    S.bldCond[id] = cond;

    // 2. Сезонное снабжение (топливо / расходники)
    let seasonOk = true;
    if (bldSeasonNeedActive(id, u, s)) {
      const toPay = {};
      if (u.season) {
        for (const k in u.season) {
          toPay[k] = (toPay[k] || 0) + u.season[k] * cnt;
        }
      }
      const altList = s === 3 && u.winterAlt ? u.winterAlt : u.seasonAlt;
      let altPicked = null;
      if (altList) {
        for (const [ak, aAmt] of altList) {
          const needAmt = aAmt * cnt + (toPay[ak] || 0);
          if (stock(ak) + 1e-6 >= needAmt) {
            altPicked = [ak, aAmt * cnt];
            toPay[ak] = needAmt;
            break;
          }
        }
        if (!altPicked) seasonOk = false;
      }

      if (seasonOk && canPay(toPay)) {
        pay(toPay);
        for (const k in toPay) {
          sUpk[k] = (sUpk[k] || 0) + toPay[k];
        }
      } else {
        seasonOk = false;
        if (!lack.includes(id)) lack.push(id);
      }
    }

    const failMult = u && u.softFail != null ? u.softFail : 0;
    S.bldActive[id] = (seasonOk ? 1 : failMult) * (cond / 100);
  }

  // 3. Обязательное жалование монетами (при изученной технологии Монета)
  if (!S.flags) S.flags = {};
  const sciCnt = workersOf("scientist").count + workersOf("engineer").count;
  const sciWage = has("coin") && sciCnt > 0 ? sciCnt * 0.3 : 0;
  if (sciWage > 0) {
    if (stock("coins") + 1e-6 >= sciWage) {
      addRes("coins", -sciWage);
      sUpk.coins = (sUpk.coins || 0) + sciWage;
      S.flags.sciUnpaid = false;
    } else {
      S.flags.sciUnpaid = true;
      if (!lack.includes("sciWage")) lack.push("sciWage");
    }
  } else {
    S.flags.sciUnpaid = false;
  }

  const wc = workersOf("warrior").count;
  const atWar = !!(
    S.world &&
    Array.isArray(S.world.ents) &&
    S.world.ents.some((e) => e.status === "war")
  );
  let armyWage = 0;
  if (has("coin") && wc > 0) {
    if (stock("musket") > 0) armyWage = Math.min(wc, stock("musket")) * 0.4;
    else if (stock("steelsword") > 0)
      armyWage = Math.min(wc, stock("steelsword")) * 0.25;
    if (atWar) armyWage *= 1.5;
  }
  if (armyWage > 0) {
    if (stock("coins") + 1e-6 >= armyWage) {
      addRes("coins", -armyWage);
      sUpk.coins = (sUpk.coins || 0) + armyWage;
      S.flags.armyUnpaid = false;
    } else {
      S.flags.armyUnpaid = true;
      if (!lack.includes("army")) lack.push("army");
    }
  } else {
    S.flags.armyUnpaid = false;
  }

  S.trend.upkeep = sUpk;
  S.trend.upkeepYear = yUpk;
  S.trend.upkeepLack = lack;
}

function repairAllBuildings() {
  if (!S) return 0;
  if (!S.bldCond) S.bldCond = {};
  let fixed = 0;
  for (const id in BUILDINGS) {
    const cnt = bcount(id);
    if (!cnt || isBldPaused(id)) continue;
    const cond = bldCond(id);
    if (cond >= 100) continue;
    const yr = getUpkeepYearRecipe(id);
    if (!yr) {
      S.bldCond[id] = 100;
      fixed++;
      continue;
    }
    const mult = cnt * Math.max(0.25, (100 - cond) / 100);
    const cost = {};
    for (const k in yr) cost[k] = Math.round(yr[k] * mult * 100) / 100;
    if (pay(cost)) {
      S.bldCond[id] = 100;
      if (S.bldActive) S.bldActive[id] = 1;
      fixed++;
    }
  }
  return fixed;
}

function demolishRefund(id, count = 1) {
  const b = BUILDINGS[id];
  if (!b || !b.cost || count <= 0) return {};
  const condMult = (typeof bldCond === "function" ? bldCond(id) : 100) / 100;
  const rate = 0.35 * condMult;
  const out = {};
  for (const k in b.cost) {
    const perOne = Math.floor(b.cost[k] * rate);
    if (perOne > 0) out[k] = perOne * count;
  }
  return out;
}

function maxDemolishCount(id) {
  if (!S || !BUILDINGS[id]) return 0;
  const cnt = bcount(id);
  if (cnt <= 0 || id === "hearth") return 0;
  if (id === "launchpad" && S.voyage > 0) return 0;
  const seats = BUILDINGS[id].seats || 0;
  if (seats > 0) {
    const freeSeats = Math.max(0, housingCap() - popTotal());
    return Math.min(cnt, Math.floor(freeSeats / seats));
  }
  return cnt;
}

function canDemolishBuilding(id, count = 1) {
  if (!S) return { ok: false, why: "Нет активной игры" };
  const b = BUILDINGS[id];
  if (!b) return { ok: false, why: "Неизвестная постройка" };
  const n = Math.floor(Number(count) || 0);
  if (n <= 0) return { ok: false, why: "Некорректное количество" };
  if (id === "hearth") {
    return { ok: false, why: "Очаг нельзя разобрать — это сердце поселения" };
  }
  if (id === "launchpad" && S.voyage > 0) {
    return {
      ok: false,
      why: "Ковчег уже в пути — нельзя разбирать космодром",
    };
  }
  if (bcount(id) < n) return { ok: false, why: "Недостаточно построек" };
  const seats = b.seats || 0;
  if (seats > 0) {
    const free = housingCap() - popTotal();
    const need = seats * n;
    if (free < need) {
      return {
        ok: false,
        why: `Нужно ещё ${need - Math.max(0, free)} свободных мест для расселения`,
      };
    }
  }
  return { ok: true, why: "" };
}

function demolishBuilding(id, count = 1) {
  const chk = canDemolishBuilding(id, count);
  if (!chk.ok) return chk;
  const n = Math.floor(Number(count) || 0);
  const b = BUILDINGS[id];
  const refund = demolishRefund(id, n);
  S.bld[id] = Math.max(0, (S.bld[id] || 0) - n);
  for (const k in refund) addRes(k, refund[k]);
  if (S.bld[id] <= 0) {
    if (S.bldCond) S.bldCond[id] = 100;
    if (S.bldPaused) delete S.bldPaused[id];
    if (S.bldActive) S.bldActive[id] = 1;
  }
  const retStr = Object.entries(refund)
    .map(([k, v]) => `${v} ${RES[k][1]}`)
    .join(", ");
  if (typeof log === "function") {
    log(
      "people",
      "🧹",
      `${b.seats ? "Расселено и разобрано" : "Разобрано"}: <b>${b.n}</b>${n > 1 ? ` ×${n}` : ""}${retStr ? ` (возврат: ${retStr})` : ""}.`,
    );
  }
  return { ok: true, count: n, refund };
}

function salvageExcessCount(id) {
  if (!S || typeof SALVAGE === "undefined" || !SALVAGE[id]) return 0;
  const have = Math.floor(stock(id) + 1e-6);
  if (have <= 0) return 0;
  const dem =
    typeof toolDemand === "function"
      ? Math.max(0, Math.ceil(toolDemand(id)))
      : 0;
  return Math.max(0, have - dem);
}

function canSalvageItem(id, count = 1) {
  if (!S) return { ok: false, why: "Нет активной игры" };
  const sp = typeof SALVAGE !== "undefined" ? SALVAGE[id] : null;
  if (!sp) return { ok: false, why: "Этот предмет нельзя разобрать" };
  const n = Math.floor(Number(count) || 0);
  if (n <= 0) return { ok: false, why: "Некорректное количество" };
  if (sp.forge && bcount("forge") <= 0) {
    return { ok: false, why: "Для переплавки требуется Кузница" };
  }
  if (Math.floor(stock(id) + 1e-6) < n) {
    return { ok: false, why: "Недостаточно предметов на складе" };
  }
  return { ok: true, why: "" };
}

function salvageItem(id, count = 1) {
  const chk = canSalvageItem(id, count);
  if (!chk.ok) return chk;
  const n = Math.floor(Number(count) || 0);
  const sp = SALVAGE[id];
  addRes(id, -n);
  const got = {};
  for (const k in sp.out) {
    const amt = sp.out[k] * n;
    if (amt > 0) {
      addRes(k, amt);
      got[k] = amt;
    }
  }
  const outStr = Object.entries(got)
    .map(([k, v]) => `${v} ${RES[k][1]}`)
    .join(", ");
  if (typeof log === "function") {
    log(
      "people",
      sp.forge ? "🔥" : "♻️",
      `${sp.forge ? "Переплавлено" : "Разобрано"}: <b>${RES[id][1]} ${RES[id][0]}</b> ×${n} → ${outStr}.`,
    );
  }
  return { ok: true, count: n, got, forge: !!sp.forge };
}
/* === БЕЗОПАСНЫЙ ЭКСПОРТ ДЛЯ VITEST (в браузере module не определён, блок пропускается) === */
/* === НЕ УДАЛЯТЬ, НУЖНО ДЛЯ ТЕСТИРОВАНИЯ === */
if (typeof module !== "undefined" && module.exports) {
  Object.assign(globalThis, {
    toolMult,
    getUpkeepYearRecipe,
    upkeepTick,
    repairAllBuildings,
    demolishRefund,
    maxDemolishCount,
    canDemolishBuilding,
    demolishBuilding,
    salvageExcessCount,
    canSalvageItem,
    salvageItem,
    constructCoeff,
    applySpoilage,
    minerYields,
    produce,
    consume,
    autoCraftTick,
    applyBuildWork,
    buildTick,
    buildSubTick,
    buildSpeedNow,
    completeBuildHead,
    moveBuildQueue,
    RAW_RESERVE_KEYS,
    canPayWithReserve,
    autoToolTarget,
    estHuntYield,
    estFishYield,
    estJobFoodPerWorker,
    planNeedJobs,
    autoWorkersTick,
    autoHousingTick,
    toolWearTick,
    planCostCraft,
    planCraft,
    planMaxCraft,
    execCraftPlan,
    jobForRecipe,
    craftSupportStats,
    leatherScraperChance,
    craftLeatherBatch,
    farmerFertilizerReq,
    farmerFertilizerShare,
    enforceJobLocks,
    syncForeignDynJobs,
  });
  module.exports = {
    toolMult,
    getUpkeepYearRecipe,
    upkeepTick,
    repairAllBuildings,
    demolishRefund,
    maxDemolishCount,
    canDemolishBuilding,
    demolishBuilding,
    salvageExcessCount,
    canSalvageItem,
    salvageItem,
    constructCoeff,
    applySpoilage,
    minerYields,
    produce,
    consume,
    autoCraftTick,
    applyBuildWork,
    buildTick,
    buildSubTick,
    buildSpeedNow,
    completeBuildHead,
    moveBuildQueue,
    RAW_RESERVE_KEYS,
    canPayWithReserve,
    autoToolTarget,
    estHuntYield,
    estFishYield,
    estJobFoodPerWorker,
    planNeedJobs,
    autoWorkersTick,
    autoHousingTick,
    toolWearTick,
    planCostCraft,
    planCraft,
    planMaxCraft,
    execCraftPlan,
    jobForRecipe,
    craftSupportStats,
    leatherScraperChance,
    craftLeatherBatch,
    farmerFertilizerReq,
    farmerFertilizerShare,
    enforceJobLocks,
    syncForeignDynJobs,
  };
}
