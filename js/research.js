"use strict";

/* ============================ ИССЛЕДОВАНИЯ И ОЧЕРЕДЬ ТЕХНОЛОГИЙ (перенесено из economy.js) ============================ */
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
        updateEra();
        if (Array.isArray(S.resQueue)) {
          S.resQueue = S.resQueue.filter((qid) => !has(qid));
          const idx = S.resQueue.findIndex((qid) => {
            const qt = TECHS.find((x) => x[0] === qid);
            return qt && (!qt[4] || has(qt[4]));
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
