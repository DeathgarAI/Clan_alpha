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
  if (job === "miner" && bcount("mine") > 0) m *= 1.5;
  if (job === "sailor") {
    m *= 1 + 0.2 * Math.min(3, stock("sail"));
    if (bcount("port")) m *= 1.5;
  }
  m *= 1 + 0.15 * Math.min(2, bcount("power"));
  if (has("robotics")) m *= 1.2;
  m *= DIFF[S.diff].food;
  if (S.flags.regent) m *= 0.85;
  return m;
}
/* Каменное дело ускоряет стройку: +2%/ур. обработки камня, +5%/ур. каменного дела, +8%/ур. зодчества. */
function constructCoeff() {
  let knap = 0,
    mason = 0,
    arch = 0;
  alive().forEach((p) => {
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
      const attempts = Math.max(1, Math.round(w.count * sm));
      for (let i = 0; i < attempts; i++) {
        const r = huntOnce(tm * sm);
        if (r && !r.miss) {
          const a = ANIMALS[r.sp];
          addRes("meat", a.meat);
          addRes("hides", a.hide);
          addRes("bone", a.bone);
          foodIn += a.meat;
          S.trend.huntMeat += a.meat;
          S.trend.killed++;
          if (chance((a.danger * 0.12) / Math.max(1, stock("spear")))) {
            const hunter = pick(
              w.named.length ? w.named : alive().filter((p) => age(p) >= 12),
            );
            if (hunter) {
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
            }
          }
        }
      }
    } else if (j === "fish") {
      const attempts = Math.max(1, Math.round(w.count * 3 * sm));
      for (let i = 0; i < attempts; i++) {
        const r = fishOnce(tm * sm);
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
      const fell = takeTrees(power * 1.0);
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
      const capB = T.berryCap * sm * tm,
        capF = T.fiberCap * sm * tm,
        capH = T.herbCap * sm * tm;
      const b = Math.min(y.berries * power, capB),
        f = Math.min(y.fiber * power, capF),
        h = Math.min(y.herbs * power, capH);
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
      if (j === "scientist") k *= 1 + 0.3 * Math.min(3, bcount("uni"));
      knIn += k;
    }
    w.named.forEach((p) => {
      const ev = SKILLS[def.sk][2],
        sk = ev && lvl(p, ev) > 0 ? ev : def.sk;
      let g = 3 + rnd() * 3;
      if (j === "warrior") g *= heat;
      const ch = p.childApprentice != null ? byId(p.childApprentice) : null;
      if (ch && ch.alive && age(ch) < 16) {
        const cev = SKILLS[JOBS[j].sk][2];
        const csk = cev && lvl(ch, cev) > 0 ? cev : JOBS[j].sk;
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
  if (r && r.alive) {
    knIn += 0.2 + (r.traits.includes("wise") ? 0.4 : 0);
    r.sk.rule = (r.sk.rule || 0) + 1.5;
  }
  knIn += 0.1 + popTotal() * 0.008;
  knIn *= knMult() * DIFF[S.diff].kn;
  if (r && r.alive && r.traits.includes("farsight")) knIn *= 1.15;
  knIn *= 1 + 0.05 * Math.min(10, stock("book"));
  if (has("math")) knIn *= 1.15;
  if (has("printing")) knIn *= 1.2;
  if (has("internet")) knIn *= 1.3;
  let tributeFood = 0,
    tributeKn = 0;
  const tradeMult =
    (has("coin") ? 1.25 : 1) *
    (has("banking") ? 1.5 : 1) *
    (has("trireme") ? 1.3 : 1) *
    (has("ocean") ? 1.3 : 1) *
    (has("roads") ? 1.1 : 1) *
    (1 + 0.2 * Math.min(3, stock("sail"))) *
    (bcount("port") ? 1.5 : 1);
  S.world.ents.forEach((e) => {
    if (e.status === "trade") {
      addRes(e.spec, 0.5 * tradeMult);
      tributeFood += 0.4 * tradeMult;
      tributeKn += 0.15;
      e.rel = clamp(e.rel + 0.3, -100, 100);
    }
    if (["vassal", "conquered", "assimilated"].includes(e.status)) {
      const m =
        (has("feudalism") ? 1.3 : 1) *
        (has("railway") ? 1.3 : 1) *
        (has("moon") ? 1.5 : 1);
      tributeFood += (e.stage + 1) * 0.6 * m;
      addRes(e.spec, 0.35 * m);
      tributeKn += (e.stage + 1) * 0.12 * m;
    }
  });
  S.holdings.forEach((h) => {
    tributeFood += (h.stage + 1) * 0.5;
    tributeKn += (h.stage + 1) * 0.1;
    addRes(h.spec, 0.3);
  });
  foodIn += tributeFood;
  knIn += tributeKn;
  addRes("meat", tributeFood);
  const spoilMult =
    1 -
    Math.min(
      0.6,
      bcount("store") * 0.1 +
        bcount("hearth") * 0.05 +
        Math.min(4, stock("basket")) * 0.02 +
        Math.min(4, stock("pot")) * 0.03 +
        (has("drying") ? 0.1 : 0),
    );
  let spoil = 0;
  for (const f of FOOD_ORDER) {
    const loss = ((stock(f) * RES[f][3]) / 100) * spoilMult;
    addRes(f, -loss);
    spoil += loss * RES[f][4];
  }
  const healers = workersOf("healer");
  alive().forEach((p) => {
    p.health = clamp(
      p.health +
        (healers.count > 0 ? healers.count * (has("medicine") ? 2 : 1) : 1),
      0,
      100,
    );
  });
  S.trend.food = foodIn - spoil;
  S.trend.kn = knIn;
  S.trend.foodIn = foodIn;
  S.trend.spoil = spoil;
}
function consume(s) {
  let need = 0;
  alive().forEach((p) => (need += age(p) < 12 ? 0.5 : 1));
  need += S.demo.a + S.demo.e + S.demo.c * 0.5;
  const clothed = stock("clothes") >= popTotal() * 0.3;
  if (s === 3) need *= clothed ? 1.1 : 1.3;
  S.trend.need = need;
  const lacked = !removeFood(need);
  S.trend.food -= need;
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
  S.stats.peakPop = Math.max(S.stats.peakPop || 0, realmPop());
}
function autoCraftTick() {
  const cap = 1 + bcount("workshop") + bcount("forge") + bcount("factory");
  RECIPES.forEach((r) => {
    if (!r.auto || !S.auto[r.o] || !recUnlocked(r) || bcount(r.auto) === 0)
      return;
    let runs = Math.min(cap, has("conveyor") ? 4 : 2);
    const job =
      r.auto === "forge"
        ? "smelter"
        : r.cat === "Машины" || r.o === "chip" || r.o === "ai"
          ? "engineer"
          : "craft";
    while (runs-- > 0 && canPay(r.in)) {
      pay(r.in);
      addRes(r.o, r.q);
      S.stats.crafts[r.o] = (S.stats.crafts[r.o] || 0) + r.q;
      namedWorkers(job).forEach((p) => {
        const sk = JOBS[job].sk;
        p.sk[sk] = (p.sk[sk] || 0) + 1.5;
      });
    }
  });
}
function buildTick() {
  if (!S.queue.length) return;
  const b = workersOf("builder");
  let speed =
    (b.count > 0 ? b.count * skillMult(b.avg) : 0.35) * constructCoeff();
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
  const inc = S.trend.kn || 0;
  if (S.research) {
    const hadQueue = Array.isArray(S.resQueue) && S.resQueue.length > 0;
    let overflow = inc,
      guard = 0;
    const finished = [];
    while (S.research && guard++ < 8) {
      S.resProg[S.research] = (S.resProg[S.research] || 0) + overflow;
      overflow = 0;
      const t = TECHS.find((x) => x[0] === S.research);
      if (!t) {
        S.research = null;
        break;
      }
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
/* === БЕЗОПАСНЫЙ ЭКСПОРТ ДЛЯ VITEST (в браузере module не определён, блок пропускается) === */
/* === НЕ УДАЛЯТЬ, НУЖНО ДЛЯ ТЕСТИРОВАНИЯ === */
if (typeof module !== "undefined" && module.exports) {
  Object.assign(globalThis, {
    toolMult,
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
  });
  module.exports = {
    toolMult,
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
  };
}
