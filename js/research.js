"use strict";

/* ============================ ИССЛЕДОВАНИЯ И ОЧЕРЕДЬ ТЕХНОЛОГИЙ (перенесено из economy.js) ============================ */
const ERA_GATE_SHARE = 0.7;

function eraProgressInfo(era, plannedIds = null) {
  const list = TECHS.filter((t) => t[2] === era);
  const done = list.filter(
    (t) => has(t[0]) || (plannedIds && plannedIds.has(t[0])),
  ).length;
  const need = Math.ceil(list.length * ERA_GATE_SHARE);
  return { done, total: list.length, need, ok: done >= need };
}

function techGateStatus(id, plannedIds = null) {
  const gi = typeof ERA_GATES !== "undefined" ? ERA_GATES.indexOf(id) : -1;
  if (gi <= 0) return { ok: true, era: -1, done: 0, need: 0, total: 0 };
  const prevEra = gi - 1;
  const info = eraProgressInfo(prevEra, plannedIds);
  return Object.assign({ era: prevEra }, info);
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

function techSeqValid(head, queue) {
  const planned = new Set();
  const list = head ? [head, ...queue] : queue.slice();
  for (const qid of list) {
    const qt = TECHS.find((x) => x[0] === qid);
    if (!qt || has(qid)) return false;
    if (qt[4] && !has(qt[4]) && !planned.has(qt[4])) return false;
    if (!techGateStatus(qid, planned).ok) return false;
    planned.add(qid);
  }
  return true;
}

function pruneTechQueue() {
  if (!Array.isArray(S.resQueue)) S.resQueue = [];
  const valid = [];
  const planned = new Set();
  if (S.research) planned.add(S.research);
  for (const id of S.resQueue) {
    const t = TECHS.find((x) => x[0] === id);
    if (!t || has(id) || S.research === id || valid.includes(id)) continue;
    const req = t[4];
    if (
      (!req || has(req) || planned.has(req)) &&
      techGateStatus(id, planned).ok
    ) {
      valid.push(id);
      planned.add(id);
    }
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
  const planned = new Set();
  if (S.research) planned.add(S.research);
  S.resQueue.forEach((qid) => planned.add(qid));
  let added = 0;
  for (const cid of chain) {
    const ct = TECHS.find((x) => x[0] === cid);
    if (!ct || has(cid) || planned.has(cid)) continue;
    const req = ct[4];
    if (req && !has(req) && !planned.has(req)) return false;
    const gs = techGateStatus(cid, planned);
    if (!gs.ok) {
      if (typeof toast === "function") {
        toast(
          `Для «${ct[1]}» нужно изучить 70% эпохи «${ERAS[gs.era][0]}» (${gs.done}/${gs.need})`,
          "warn",
          "📚",
        );
      }
      return false;
    }
    if (!S.research) {
      S.research = cid;
      planned.add(cid);
      added++;
    } else if (S.resQueue.length < 20) {
      S.resQueue.push(cid);
      planned.add(cid);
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
      return qt && (!qt[4] || has(qt[4])) && techGateStatus(qid).ok;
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
    if (!t || (t[4] && !has(t[4])) || !techGateStatus(id).ok) return false;
    const prev = S.research;
    const nextQ = prev ? [prev, ...S.resQueue.slice(1)] : S.resQueue.slice(1);
    if (!techSeqValid(id, nextQ)) return false;
    S.research = id;
    S.resQueue = nextQ;
    return true;
  }
  const j = i + dir;
  if (j < 0 || j >= S.resQueue.length) return false;
  const nextQ = S.resQueue.slice();
  const tmp = nextQ[i];
  nextQ[i] = nextQ[j];
  nextQ[j] = tmp;
  if (!techSeqValid(S.research, nextQ)) return false;
  S.resQueue = nextQ;
  return true;
}

function clearTechQueue() {
  S.resQueue = [];
}

function techDomain(techId) {
  if (!techId) return null;
  if (
    [
      "drying",
      "traps",
      "dog",
      "pottery",
      "farming",
      "domestication",
      "fishfarm_t",
      "aqueduct",
      "genetics",
    ].includes(techId)
  )
    return "food";
  if (
    [
      "construction",
      "forestry_t",
      "loom",
      "sewing",
      "wheel_t",
      "mining",
      "copper_t",
      "bronze_t",
      "iron_t",
      "steel_t",
      "roads",
      "glass_t",
      "concrete",
      "gothic",
      "steam_t",
      "factories",
      "railway",
      "petrochem",
      "electricity",
      "combustion",
      "conveyor",
      "plastics",
      "robotics",
    ].includes(techId)
  )
    return "craft";
  if (
    [
      "writing",
      "coin",
      "math",
      "philosophy",
      "medicine",
      "law",
      "feudalism",
      "paper_t",
      "university",
      "printing",
      "scientific",
      "banking",
      "radio",
      "atom_t",
      "computing",
      "microchip",
      "internet",
      "ai_t",
      "fusion",
    ].includes(techId)
  )
    return "lore";
  if (
    [
      "sail_t",
      "chariot",
      "trireme",
      "siege",
      "gunpowder",
      "ocean",
      "musket_t",
      "aviation",
      "rockets",
      "satellite_t",
      "moon",
      "colonies",
      "ark_t",
      "warp_t",
    ].includes(techId)
  )
    return "war";
  return null;
}

function jobDomain(j) {
  if (
    [
      "gather",
      "hunt",
      "fish",
      "farmer",
      "herder",
      "rancher",
      "fishfarmer",
    ].includes(j)
  )
    return "food";
  if (
    [
      "wood",
      "forester",
      "knap",
      "craft",
      "builder",
      "miner",
      "smelter",
      "engineer",
    ].includes(j)
  )
    return "craft";
  if (["keeper", "healer", "scientist"].includes(j)) return "lore";
  if (["warrior", "sailor"].includes(j)) return "war";
  return null;
}

function dynTechBonus(techId) {
  if (!S || !Array.isArray(S.dyn) || !techId) return 1;
  const dom = techDomain(techId);
  if (!dom) return 1;
  let helpers = 0;
  for (let i = 0; i < S.dyn.length; i++) {
    const d = S.dyn[i];
    if (!d || d.alive === false || !d.spec) continue;
    if (
      jobDomain(d.spec) === dom &&
      ((d.skillPool && d.skillPool[d.spec]) || 0) >= 24
    ) {
      helpers++;
    }
  }
  if (helpers <= 0) return 1;
  return Math.min(1.35, 1 + helpers * 0.12);
}

/* Под-тик науки: знание капает ВНУТРИ сезона (вызывается из
 * subTickStep). researchTick на границе сезона довносит остаток
 * (S.subAccKn), поэтому итоги сезона не меняются. */
function researchSubTick(dt) {
  if (!S || S.gameOver) return;
  /* Темп считаем один раз на сезон (первый под-тик): researchTick на
   * границе довносит разницу, итог сезона остаётся точным. */
  if (S._subKnTick !== S.tick) {
    const baseInc = Number.isFinite(S.trend && S.trend.kn) ? S.trend.kn : 0;
    S._subKnRate = baseInc * (S.research ? dynTechBonus(S.research) : 1);
    S._subKnTick = S.tick;
  }
  const step = (S._subKnRate || 0) * dt;
  if (!(step > 0)) return;
  if (S.research) {
    if (!S.resProg || typeof S.resProg !== "object") S.resProg = {};
    S.resProg[S.research] = (S.resProg[S.research] || 0) + step;
  } else {
    S.knowledge = (S.knowledge || 0) + step;
  }
  S.subAccKn = (S.subAccKn || 0) + step;
}

function researchTick(applySeasonal = true) {
  if (!Number.isFinite(S.knowledge) || S.knowledge < 0) S.knowledge = 0;
  if (!S.resProg || typeof S.resProg !== "object") S.resProg = {};
  let inc = 0;
  if (applySeasonal) {
    const baseInc = Number.isFinite(S.trend && S.trend.kn) ? S.trend.kn : 0;
    const fullInc = S.research ? baseInc * dynTechBonus(S.research) : baseInc;
    /* Под-тики уже начислили часть знания внутри сезона (researchSubTick):
     * довносим остаток, чтобы итог сезона не менялся. */
    inc = Math.max(0, fullInc - (S.subAccKn || 0));
    S.subAccKn = 0;
  }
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
      S.resProg[S.research] = (S.resProg[S.research] || 0) + overflow;
      overflow = 0;
      if (
        S.knowledge > 0 &&
        S.resProg[S.research] < t[3] &&
        typeof isAutoOn === "function" &&
        isAutoOn("autoPourKn")
      ) {
        const need = Math.max(0, t[3] - S.resProg[S.research]);
        const pour = Math.min(S.knowledge, need);
        S.knowledge -= pour;
        S.resProg[S.research] += pour;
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
        S._subKnTick = -1;
        updateEra();
        if (Array.isArray(S.resQueue)) {
          S.resQueue = S.resQueue.filter((qid) => !has(qid));
          const idx = S.resQueue.findIndex((qid) => {
            const qt = TECHS.find((x) => x[0] === qid);
            return qt && (!qt[4] || has(qt[4])) && techGateStatus(qid).ok;
          });
          if (idx >= 0) S.research = S.resQueue.splice(idx, 1)[0];
        }
        markAll();
      } else break;
    }
    if (overflow > 0) {
      if (S.research) {
        S.resProg[S.research] = (S.resProg[S.research] || 0) + overflow;
      } else {
        S.knowledge += overflow;
      }
      overflow = 0;
    }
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
    if (typeof migrateObsoleteJobs === "function") {
      migrateObsoleteJobs(e);
    }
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
    ERA_GATE_SHARE,
    eraProgressInfo,
    techGateStatus,
    techPrereqChain,
    pruneTechQueue,
    queueTech,
    unqueueTech,
    moveQueueTech,
    clearTechQueue,
    researchTick,
    researchSubTick,
    updateEra,
    dynTechBonus,
  });
  module.exports = {
    ERA_GATE_SHARE,
    eraProgressInfo,
    techGateStatus,
    techPrereqChain,
    pruneTechQueue,
    queueTech,
    unqueueTech,
    moveQueueTech,
    clearTechQueue,
    researchTick,
    researchSubTick,
    updateEra,
    dynTechBonus,
  };
}
