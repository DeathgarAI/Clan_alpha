"use strict";
/* ============================ УТИЛИТЫ ============================ */
const $ = (id) => document.getElementById(id);

/* --- Сидируемый ГПСЧ (mulberry32) -------------------------------------------
 * По умолчанию _rng = Math.random — поведение в браузере НЕ меняется.
 * setRng(fn) подменяет генератор: её вызывает newGame() с mulberry32(seed),
 * чтобы игра была воспроизводимой при сохранении/загрузке и в тестах.
 * getRng() — текущая функция (нужна для подмены в тестах).
 */
function mulberry32(seed, state) {
  let a = (state != null ? state : seed) >>> 0;
  const fn = function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  fn.getState = () => a >>> 0;
  fn.setState = (s) => {
    a = s >>> 0;
  };
  return fn;
}
let _rng = Math.random;
function setRng(rng) {
  _rng = rng;
}
function getRng() {
  return _rng;
}
const rnd = () => _rng();
const uiRnd = () => Math.random();
const irnd = (n) => (n > 0 ? Math.floor(_rng() * n) : 0);
const pick = (a) => (!a || !a.length ? undefined : a[irnd(a.length)]);
const chance = (p) => _rng() < p;

const clamp = (v, a, b) => {
  const lo = Math.min(a, b),
    hi = Math.max(a, b);
  if (typeof v !== "number" || Number.isNaN(v)) return lo;
  return Math.max(lo, Math.min(hi, v));
};
const esc = (s) =>
  String(s == null ? "" : s).replace(
    /[&<>'"]/g,
    (c) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        "'": "&#39;",
        '"': "&quot;",
      })[c],
  );
function sanitizeName(v, max = 32) {
  return String(v == null ? "" : v)
    .replace(/<[^>]*>?/g, "")
    .replace(/[^\p{L}\p{N} .,\-–—’«»():!?№]/gu, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}
function sanitizeLogHtml(html) {
  let s = String(html == null ? "" : html)
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .replace(/<script\b[\s\S]*?(?:<\/script>|$)/gi, "")
    .replace(/<style\b[\s\S]*?(?:<\/style>|$)/gi, "");
  const safeTagRe =
    /^<\/?(?:b|i|strong|em|span)>$|^<br\s*\/?>$|^<(?:b|span)\s+(?:class=(?:"[a-zA-Z0-9 _-]+"|'[a-zA-Z0-9 _-]+')|style=(?:"color:\s*(?:#[0-9a-fA-F]{3,8}|var\(--[a-zA-Z0-9-]+\));?"|'color:\s*(?:#[0-9a-fA-F]{3,8}|var\(--[a-zA-Z0-9-]+\));?'))>$/i;
  let prev;
  let guard = 0;
  do {
    prev = s;
    s = s.replace(/<\/?[a-zA-Z!][^<>]*(?:>|$)|</g, (tok) =>
      tok === "<" ? "&lt;" : safeTagRe.test(tok) ? tok : "",
    );
  } while (s !== prev && guard++ < 8);
  return s;
}
function fmt(n) {
  if (typeof n !== "number" || !Number.isFinite(n)) return "—";
  if (Math.abs(n) < 1e4) return String(Math.floor(n));
  const sign = n < 0 ? "-" : "";
  const a = Math.floor(Math.abs(n));
  const tiers = [
    [1e18, "Квнт"],
    [1e15, "Квдр"],
    [1e12, "Трлн"],
    [1e9, "Млрд"],
    [1e6, "М"],
    [1e3, "к"],
  ];
  for (const [lim, suf] of tiers) {
    if (a >= lim) return sign + (a / lim).toFixed(1) + suf;
  }
  return sign + String(a);
}
function fmt1(n) {
  return (n >= 0 ? "+" : "−") + Math.abs(n).toFixed(1);
}
let S = null;
/* Навык: база 100%, +5% за уровень. */
const skillMult = (l) => 1 + l * 0.05;
const stock = (id) => (S ? S.res[id] || 0 : 0);
function addRes(id, n) {
  if (!id || (typeof RES !== "undefined" && !RES[id])) return;
  if (!Number.isFinite(n)) return;
  if (!Number.isFinite(S.res[id])) S.res[id] = 0;
  S.res[id] += n;
  if (S.res[id] > 0.05) S.seen[id] = 1;
  if (S.res[id] < 0) S.res[id] = 0;
}
function canPay(cost) {
  for (const k in cost) if (stock(k) + 1e-6 < cost[k]) return false;
  return true;
}
function pay(cost) {
  if (!canPay(cost)) return false;
  for (const k in cost) addRes(k, -cost[k]);
  return true;
}
function foodUnits() {
  let u = 0;
  FOOD_ORDER.forEach((f) => (u += stock(f) * RES[f][4]));
  return u;
}
function removeFood(units) {
  let rem = units;
  for (const f of FOOD_ORDER) {
    const nut = RES[f][4];
    const take = Math.min(stock(f), rem / nut);
    addRes(f, -take);
    rem -= take * nut;
    if (rem <= 0.001) break;
  }
  return rem <= 0.05;
}
const byId = (id) =>
  typeof S !== "undefined" && S && S.people
    ? S.people.find((p) => p.id === id)
    : undefined;
const alive = () => S.people.filter((p) => p.alive);
const ruler = () => (S.rulerId != null ? byId(S.rulerId) : null);
const age = (p) => Math.floor((S.tick - p.birth) / 4);
// Дробное время в сезонах с учётом скрытых под-тиков (S.sub / SUB_TICKS).
// Удобно для кулдаунов и таймеров при постепенном переносе систем на под-тики.
function nowTick() {
  if (!S) return 0;
  const sub = typeof SUB_TICKS === "number" && SUB_TICKS > 1 ? SUB_TICKS : 1;
  return (S.tick || 0) + (S.sub || 0) / sub;
}
const lvl = (p, sk) => Math.floor((p.sk[sk] || 0) / 12);
function jlvl(p, j) {
  let sk = JOBS[j].sk;
  let l = lvl(p, sk);
  while (SKILLS[sk] && SKILLS[sk][2]) {
    sk = SKILLS[sk][2];
    l = Math.max(l, lvl(p, sk));
  }
  return l;
}
const kidsOf = (id) =>
  alive().filter((p) => p.parents && p.parents.includes(id));
const spouseOf = (p) =>
  p && p.alive && p.spouse != null ? byId(p.spouse) : null;
function popTotal() {
  const td =
    typeof totalDemo === "function"
      ? totalDemo()
      : {
          a: (S.demo && S.demo.a) || 0,
          c: (S.demo && S.demo.c) || 0,
          e: (S.demo && S.demo.e) || 0,
        };
  return td.a + td.c + td.e + alive().length;
}
function submittedPop() {
  return S.world.ents.reduce(
    (s, e) =>
      s +
      (["conquered", "assimilated", "vassal", "union"].includes(e.status)
        ? e.pop
        : 0),
    0,
  );
}
const realmPop = () =>
  popTotal() + S.holdings.reduce((s, h) => s + h.pop, 0) + submittedPop();
const eraAvg = () => 2 + S.era * 2;
const bcount = (id) => S.bld[id] || 0;
const bldCond = (id) =>
  S && S.bldCond && S.bldCond[id] != null ? S.bldCond[id] : 100;
const isBldPaused = (id) => !!(S && S.bldPaused && S.bldPaused[id]);
function effBcount(id) {
  const c = bcount(id);
  if (!c || isBldPaused(id)) return 0;
  const act = S && S.bldActive && S.bldActive[id] != null ? S.bldActive[id] : 1;
  return c * act;
}
const has = (id) => !!S.tech[id];
const jobUnlocked = (j) => !JOBS[j].t || has(JOBS[j].t);
const jobLock = (j) =>
  S && S.jobLocks && S.jobLocks[j] > 0 ? Math.floor(S.jobLocks[j]) : 0;
/* Ресурсная доступность профессии (вода, лес, зверь). */
function jobReady(j) {
  if (!jobUnlocked(j))
    return {
      ok: false,
      why: "🔒 " + (TECHS.find((t) => t[0] === JOBS[j].t) || [, "знание"])[1],
    };
  if (j === "fish") {
    if (!T || !T.water)
      return { ok: false, why: "🚫 нет водоёма во владениях" };
    if (T.fishTotal < 1)
      return { ok: false, why: "🚫 рыба выловлена — нужен рыбовод" };
  }
  if (j === "wood" && T && T.trees < 1)
    return { ok: false, why: "🚫 лес вырублен — нужен лесничий" };
  if (j === "hunt" && T && T.animalTotal < 1)
    return { ok: false, why: "🚫 дичь выбита — нужен загон" };
  if (j === "fishfarmer" && (!T || !T.water))
    return { ok: false, why: "🚫 нет водоёма" };
  if (j === "baker") {
    if (bcount("hearth") === 0 && bcount("bakery") === 0)
      return { ok: false, why: "🚫 нужен очаг или пекарня" };
  }
  return { ok: true, why: "" };
}

function jobCapPlaces(j) {
  if (j === "baker") {
    return (
      (effBcount("hearth") > 0 ? 1 : 0) + Math.round(effBcount("bakery") * 2)
    );
  }
  if (j === "scientist") {
    return (
      2 +
      Math.round(effBcount("library") * 2) +
      Math.round(effBcount("uni") * 4)
    );
  }
  if (j === "keeper") {
    if (S && S.era <= 1) {
      return Math.max(2, Math.min(8, Math.floor(popTotal() * 0.2)));
    }
    return 2 + Math.round(effBcount("temple") * 2);
  }
  return Infinity;
}
const recId = (r) => (r ? r.id || r.o : "");
const findRecipe = (idOrOut) => RECIPES.find((x) => (x.id || x.o) === idOrOut);
const recUnlocked = (r) =>
  (!r.t || has(r.t)) && (!r.need || bcount(r.need) > 0);
function isRecAutoOn(r) {
  if (!S || !r || !r.auto) return false;
  const rk = recId(r);
  if (S.auto && S.auto[rk] != null) return !!S.auto[rk];
  if (
    (rk === "flour_mill" ||
      rk === "bread" ||
      r.auto === "bakery" ||
      r.auto === "mill") &&
    S.autoCfg &&
    S.autoCfg.master &&
    (typeof isAutoOn === "function"
      ? isAutoOn("autoFoodCraft")
      : !!S.autoCfg.autoFoodCraft)
  ) {
    return true;
  }
  return false;
}
const namedWorkers = (j) =>
  alive().filter(
    (p) => p.job === j && p.id !== S.rulerId && age(p) >= 12 && age(p) < 70,
  );
function workersOf(j) {
  const nw = namedWorkers(j);
  const ab = (S.jobs && S.jobs[j]) || 0;
  const rd = rulingDyn();
  const rdId = rd ? rd.id : null;
  let sum = 0;
  nw.forEach((p) => (sum += jlvl(p, j)));
  const ownLvl = rd ? dynSkillLevel(rd, j) : eraAvg();
  if (ab > 0 && S.jobsBySource && S.flags && S.flags.dynWorkforceV1) {
    let accounted = 0;
    for (const src in S.jobsBySource) {
      const cnt = (S.jobsBySource[src] && S.jobsBySource[src][j]) || 0;
      if (cnt <= 0) continue;
      accounted += cnt;
      if (src === "own") {
        sum += cnt * ownLvl;
      } else if (src.startsWith("dyn_")) {
        const srcDyn = dynById(+src.slice(4));
        sum += cnt * (srcDyn ? dynSkillLevel(srcDyn, j) : ownLvl);
      } else {
        sum += cnt * ownLvl;
      }
    }
    if (ab > accounted) sum += (ab - accounted) * ownLvl;
  } else {
    sum += ab * ownLvl;
  }

  let foreignAb = 0;
  if (S && Array.isArray(S.dyn)) {
    for (let i = 0; i < S.dyn.length; i++) {
      const d = S.dyn[i];
      if (!d || d.alive === false || d.id === rdId || !d.jobs) continue;
      const cnt = d.jobs[j] || 0;
      if (cnt > 0) {
        foreignAb += cnt;
        sum += cnt * dynSkillLevel(d, j);
      }
    }
  }
  const total = nw.length + ab + foreignAb;
  return {
    named: nw,
    ab,
    foreignAb,
    count: total,
    avg: sum / Math.max(1, total),
  };
}

function totalLentAdults() {
  if (!S || !Array.isArray(S.dyn)) return 0;
  const rd = rulingDyn();
  const rdId = rd ? rd.id : null;
  let sum = 0;
  for (let i = 0; i < S.dyn.length; i++) {
    const d = S.dyn[i];
    if (!d || d.alive === false || d.id === rdId) continue;
    sum += Math.max(0, Math.floor((d.lent && d.lent.ruler) || 0));
  }
  return sum;
}
function playerDemoAdults() {
  return (
    Math.max(0, Math.floor((S && S.demo && S.demo.a) || 0)) + totalLentAdults()
  );
}

function trimSourceToCap(srcKey, cap) {
  if (!S || !S.jobsBySource || !S.jobsBySource[srcKey]) return;
  const bucket = S.jobsBySource[srcKey];
  const keys = Object.keys(bucket).filter((j) => (bucket[j] || 0) > 0);
  let curSum = keys.reduce((s, j) => s + bucket[j], 0);
  const target = Math.max(0, Math.floor(cap || 0));
  if (curSum <= target) return;
  let excess = curSum - target;
  // Сначала снимаем с непищевых профессий, чтобы отзыв не обрушил еду в первую очередь
  keys.sort(
    (a, b) =>
      (FOOD_JOBS.includes(a) ? 1 : 0) - (FOOD_JOBS.includes(b) ? 1 : 0) ||
      bucket[b] - bucket[a],
  );
  for (let i = 0; i < keys.length && excess > 0; i++) {
    const j = keys[i];
    const have = bucket[j] || 0;
    const take = Math.min(have, excess);
    if (take > 0) {
      bucket[j] = have - take;
      if (bucket[j] <= 0) delete bucket[j];
      if (S.jobs) S.jobs[j] = Math.max(0, (S.jobs[j] || 0) - take);
      excess -= take;
    }
  }
  if (target <= 0 && srcKey !== "own") delete S.jobsBySource[srcKey];
}

function reconcileJobsBySource() {
  if (!S || !S.jobs) return;
  if (
    !S.jobsBySource ||
    typeof S.jobsBySource !== "object" ||
    Array.isArray(S.jobsBySource)
  ) {
    S.jobsBySource = { own: Object.assign({}, S.jobs) };
  }
  if (!S.jobsBySource.own || typeof S.jobsBySource.own !== "object") {
    S.jobsBySource.own = {};
  }
  if (!S.flags) S.flags = {};
  S.flags.dynWorkforceV1 = true;

  const rd = rulingDyn();
  const rdId = rd ? rd.id : null;
  const caps = { own: Math.max(0, Math.floor((S.demo && S.demo.a) || 0)) };
  const dynRel = { own: 999 };

  if (Array.isArray(S.dyn)) {
    for (let i = 0; i < S.dyn.length; i++) {
      const d = S.dyn[i];
      if (!d || d.alive === false || d.id === rdId) continue;
      const lent = Math.max(0, Math.floor((d.lent && d.lent.ruler) || 0));
      if (lent > 0) {
        const k = "dyn_" + d.id;
        caps[k] = lent;
        dynRel[k] = d.relToRuler || 0;
      }
    }
  }

  Object.keys(S.jobsBySource).forEach((k) => {
    trimSourceToCap(k, caps[k] || 0);
  });

  const totalCap = Object.values(caps).reduce((s, v) => s + v, 0);
  const totalJobs = Object.values(S.jobs).reduce((s, v) => s + (v || 0), 0);
  if (totalJobs > totalCap) capJobsToAdults(true);

  const srcKeys = Object.keys(caps);
  const usedBySrc = {};
  srcKeys.forEach((k) => {
    const b = S.jobsBySource[k] || (S.jobsBySource[k] = {});
    usedBySrc[k] = Object.values(b).reduce((s, v) => s + (v || 0), 0);
  });

  const allJobs = Array.from(
    new Set([
      ...Object.keys(S.jobs),
      ...srcKeys.flatMap((k) => Object.keys(S.jobsBySource[k])),
    ]),
  ).sort(
    (a, b) => (FOOD_JOBS.includes(a) ? 0 : 1) - (FOOD_JOBS.includes(b) ? 0 : 1),
  );

  allJobs.forEach((j) => {
    const want = Math.max(0, Math.floor(S.jobs[j] || 0));
    let have = 0;
    srcKeys.forEach((k) => (have += S.jobsBySource[k][j] || 0));

    if (have > want) {
      let drop = have - want;
      // При снятии сначала освобождаем заёмные (сначала самых нелояльных), затем своих
      const dropOrder = srcKeys
        .slice()
        .sort((a, b) =>
          a === "own" ? 1 : b === "own" ? -1 : dynRel[a] - dynRel[b],
        );
      for (let i = 0; i < dropOrder.length && drop > 0; i++) {
        const k = dropOrder[i];
        const cur = S.jobsBySource[k][j] || 0;
        const take = Math.min(cur, drop);
        if (take > 0) {
          S.jobsBySource[k][j] = cur - take;
          if (S.jobsBySource[k][j] <= 0) delete S.jobsBySource[k][j];
          usedBySrc[k] -= take;
          drop -= take;
        }
      }
    } else if (have < want) {
      let add = want - have;
      // При назначении сначала ставим своих, затем заёмных (сначала самых надёжных)
      const addOrder = srcKeys
        .slice()
        .sort((a, b) =>
          a === "own" ? -1 : b === "own" ? 1 : dynRel[b] - dynRel[a],
        );
      for (let i = 0; i < addOrder.length && add > 0; i++) {
        const k = addOrder[i];
        const free = Math.max(0, caps[k] - usedBySrc[k]);
        const put = Math.min(free, add);
        if (put > 0) {
          S.jobsBySource[k][j] = (S.jobsBySource[k][j] || 0) + put;
          usedBySrc[k] += put;
          add -= put;
        }
      }
    }
  });
}

function capJobsToAdults(skipReconcile = false) {
  if (!S || !S.jobs || !S.demo) return;
  const target = playerDemoAdults();
  const keys = Object.keys(S.jobs).filter((j) => (S.jobs[j] || 0) > 0);
  const total = keys.reduce((s, j) => s + S.jobs[j], 0);
  if (total <= target) {
    if (!skipReconcile && typeof reconcileJobsBySource === "function")
      reconcileJobsBySource();
    return;
  }
  if (target === 0) {
    keys.forEach((j) => (S.jobs[j] = 0));
    return;
  }
  const lockedBase = {};
  let lockSum = 0;
  keys.forEach((j) => {
    const lk = Math.min(S.jobs[j], jobLock(j));
    lockedBase[j] = lk;
    lockSum += lk;
  });

  const scalePool = (poolMap, poolTotal, budget) => {
    const res = {};
    if (poolTotal <= 0 || budget <= 0) {
      for (const k in poolMap) res[k] = 0;
      return res;
    }
    let allocated = 0;
    const fractions = [];
    for (const k in poolMap) {
      const raw = (poolMap[k] * budget) / poolTotal;
      const base = Math.floor(raw);
      res[k] = base;
      allocated += base;
      fractions.push({ j: k, frac: raw - base });
    }
    const rem = budget - allocated;
    fractions.sort((a, b) => b.frac - a.frac);
    for (let i = 0; i < rem && i < fractions.length; i++) {
      res[fractions[i].j]++;
    }
    return res;
  };

  if (target >= lockSum) {
    const flexMap = {};
    let flexTotal = 0;
    keys.forEach((j) => {
      const f = Math.max(0, S.jobs[j] - lockedBase[j]);
      flexMap[j] = f;
      flexTotal += f;
    });
    const scaledFlex = scalePool(flexMap, flexTotal, target - lockSum);
    keys.forEach((j) => {
      S.jobs[j] = lockedBase[j] + (scaledFlex[j] || 0);
    });
  } else {
    const scaledLocks = scalePool(lockedBase, lockSum, target);
    keys.forEach((j) => {
      S.jobs[j] = scaledLocks[j] || 0;
    });
  }
  if (!skipReconcile && typeof reconcileJobsBySource === "function")
    reconcileJobsBySource();
}
function assigned() {
  const abstractFree = Math.max(
    0,
    playerDemoAdults() - Object.values(S.jobs).reduce((s, v) => s + v, 0),
  );
  let namedIdle = 0;
  alive().forEach((p) => {
    if (
      p.id !== S.rulerId &&
      age(p) >= 12 &&
      age(p) < 70 &&
      !p.job &&
      isPlayerControlled(p)
    )
      namedIdle++;
  });
  return { abstractFree, namedIdle };
}
const housingSeatsOf = (id) =>
  (typeof BUILDINGS !== "undefined" && BUILDINGS[id] && BUILDINGS[id].seats) ||
  0;
const housingCap = () => {
  let cap = 2 + (S ? S.stage || 0 : 0) * 10;
  if (typeof BUILDINGS !== "undefined" && S) {
    for (const id in BUILDINGS) {
      if (BUILDINGS[id].seats) cap += bcount(id) * BUILDINGS[id].seats;
    }
  }
  return cap;
};
function overcrowdPenalty(house = popTotal(), cap = housingCap()) {
  const over = Math.max(0, house - cap);
  return over > 0
    ? Math.min(32, 10 + Math.round((over / Math.max(1, cap)) * 20))
    : 0;
}
const buildQueueMax = () => 3 + (S ? S.stage || 0 : 0);
const scoutCost = () =>
  Math.max(
    1,
    Math.round(
      (5 + S.stage * 4) *
        (has("ocean") ? 0.6 : 1) *
        (1 - 0.08 * Math.min(3, stock("spyglass"))),
    ),
  );
const giftCostOf = (e) =>
  10 + S.stage * 5 + Math.round(((e && e.pop) || 0) * 0.15);
const tradeCostOf = (e) =>
  12 + S.stage * 8 + Math.round(((e && e.pop) || 0) * 0.1);
const maxTradeRoutes = () =>
  2 +
  S.stage +
  effBcount("port") * 2 +
  (has("coin") ? 1 : 0) +
  (has("roads") ? 1 : 0) +
  (has("banking") ? 2 : 0);
const hasWaterCraft = () =>
  !!(
    S &&
    (stock("raft") >= 1 ||
      stock("sail") >= 1 ||
      effBcount("port") >= 1 ||
      has("trireme") ||
      has("ocean") ||
      has("aviation"))
  );
const hasNavalWar = () =>
  !!(S && (has("trireme") || has("ocean") || has("aviation")));
function canReachPeace(e) {
  if (!e || !S || !S.map || S.map.space) return true;
  if (typeof entAccess !== "function") return true;
  const m = entAccess(e).mode;
  return m === "space" || m === "land" || m === "bridge" || hasWaterCraft();
}
function canReachWar(e) {
  if (!e || !S || !S.map || S.map.space) return true;
  if (typeof entAccess !== "function") return true;
  const m = entAccess(e).mode;
  return m === "space" || m === "land" || m === "bridge" || hasNavalWar();
}
function isWaterCrossExtraCost(e) {
  if (!e || !S || !S.map || S.map.space) return false;
  if (typeof entAccess !== "function") return false;
  const m = entAccess(e).mode;
  return (m === "river" || m === "sea") && !hasWaterCraft();
}
const scoutCostFor = (e) =>
  Math.round(scoutCost() * (isWaterCrossExtraCost(e) ? 1.5 : 1));
const giftCostFor = (e) =>
  Math.round(giftCostOf(e) * (isWaterCrossExtraCost(e) ? 1.5 : 1));
function ensureDynFields(d) {
  if (!d || typeof d !== "object") return d;
  if (d.alive == null) d.alive = true;
  if (!d.demo || typeof d.demo !== "object") d.demo = { a: 0, c: 0, e: 0 };
  d.demo.a = Math.max(0, Math.floor(Number(d.demo.a) || 0));
  d.demo.c = Math.max(0, Math.floor(Number(d.demo.c) || 0));
  d.demo.e = Math.max(0, Math.floor(Number(d.demo.e) || 0));
  if (!d.jobs || typeof d.jobs !== "object" || Array.isArray(d.jobs))
    d.jobs = {};
  if (
    !d.skillPool ||
    typeof d.skillPool !== "object" ||
    Array.isArray(d.skillPool)
  )
    d.skillPool = {};
  if (!Number.isFinite(d.relToRuler)) d.relToRuler = 0;
  d.relToRuler = clamp(d.relToRuler, -100, 100);
  if (!d.lent || typeof d.lent !== "object" || Array.isArray(d.lent))
    d.lent = { ruler: 0 };
  if (!Number.isFinite(d.lent.ruler) || d.lent.ruler < 0) d.lent.ruler = 0;
  if (typeof d.strategy !== "string") d.strategy = "balanced";
  if (!Number.isFinite(d.taxRate)) d.taxRate = 0;
  return d;
}

let _dynIdx = null;
function invalidateDynIndex() {
  _dynIdx = null;
}
function getDynIndex() {
  if (!S) return { alive: [], byDyn: new Map(), dynMap: new Map() };
  const pLen = Array.isArray(S.people) ? S.people.length : 0;
  const dLen = Array.isArray(S.dyn) ? S.dyn.length : 0;
  const sub = S.sub || 0;
  if (
    _dynIdx &&
    _dynIdx.s === S &&
    _dynIdx.tick === S.tick &&
    _dynIdx.sub === sub &&
    _dynIdx.pLen === pLen &&
    _dynIdx.dLen === dLen
  ) {
    return _dynIdx;
  }
  const aliveList = [];
  const byDyn = new Map();
  if (Array.isArray(S.people)) {
    for (let i = 0; i < S.people.length; i++) {
      const p = S.people[i];
      if (!p || !p.alive) continue;
      aliveList.push(p);
      const key = p.dyn != null ? p.dyn : null;
      let arr = byDyn.get(key);
      if (!arr) {
        arr = [];
        byDyn.set(key, arr);
      }
      arr.push(p);
    }
  }
  const dynMap = new Map();
  if (Array.isArray(S.dyn)) {
    for (let i = 0; i < S.dyn.length; i++) {
      const d = S.dyn[i];
      if (d) dynMap.set(d.id, d);
    }
  }
  _dynIdx = {
    s: S,
    tick: S.tick,
    sub,
    pLen,
    dLen,
    alive: aliveList,
    byDyn,
    dynMap,
  };
  return _dynIdx;
}
const dynById = (id) =>
  id != null ? getDynIndex().dynMap.get(id) || null : null;
const aliveByDyn = (dynId) =>
  getDynIndex().byDyn.get(dynId != null ? dynId : null) || [];
const namedByDyn = (dynId) => aliveByDyn(dynId);
function syncRulerDemo() {
  if (!S) return;
  const rd = rulingDyn();
  if (rd) {
    ensureDynFields(rd);
    S.demo = rd.demo;
  }
}
function ownDemo() {
  if (!S) return { a: 0, c: 0, e: 0 };
  const rd = rulingDyn();
  if (rd) {
    ensureDynFields(rd);
    return rd.demo;
  }
  return S.demo || (S.demo = { a: 0, c: 0, e: 0 });
}
function dynSkillLevel(d, job) {
  const base = eraAvg();
  if (!d || !job) return base;
  const poolLvl =
    d.skillPool && Number.isFinite(d.skillPool[job])
      ? Math.floor(d.skillPool[job] / 12)
      : 0;
  const specBonus = d.spec === job ? Math.round((d.specWeight || 0.5) * 4) : 0;
  return base + poolLvl + specBonus;
}
function totalDemo() {
  const rd = rulingDyn();
  const useDyn = !!(rd && S && S.flags && S.flags.dynDemoV1);
  let a = useDyn ? 0 : (S && S.demo && S.demo.a) || 0;
  let c = useDyn ? 0 : (S && S.demo && S.demo.c) || 0;
  let e = useDyn ? 0 : (S && S.demo && S.demo.e) || 0;
  if (S && Array.isArray(S.dyn)) {
    for (let i = 0; i < S.dyn.length; i++) {
      const d = S.dyn[i];
      if (!d || d.alive === false || !d.demo) continue;
      if (!useDyn && rd && d.id === rd.id) continue;
      a += d.demo.a || 0;
      c += d.demo.c || 0;
      e += d.demo.e || 0;
    }
  }
  return { a, c, e };
}
function rulingDyn() {
  const r = ruler();
  return r && r.dyn != null ? dynById(r.dyn) : null;
}
const livingDynasties = () =>
  S && Array.isArray(S.dyn) ? S.dyn.filter((d) => d && d.alive !== false) : [];
function isPlayerControlled(p) {
  if (!S || !p || !p.alive) return false;
  const r = ruler();
  const rDyn = r && r.dyn != null ? r.dyn : null;
  if (rDyn == null) return p.dyn == null;
  return p.dyn === rDyn || p.dyn == null;
}
function canAddNamedToDyn(dynId, extraSlots = 0) {
  if (!S) return false;
  if (alive().length >= 1000) return false;
  const cap = 26 + extraSlots;
  return namedByDyn(dynId != null ? dynId : null).length < cap;
}
const submitted = () =>
  S.world.ents.filter((e) =>
    ["conquered", "assimilated", "vassal", "union"].includes(e.status),
  );
const knMult = () => 1 + Math.min(4.5, Math.log10(1 + realmPop() / 35) * 1.85);
const stageBasePop = (s) =>
  s <= 0 ? 2 : Math.round(25 * Math.pow(3.1, s - 1));
function warHeat() {
  if (!S) return 1;
  const w = S.world.ents.some((e) => e.status === "war");
  const r = S.flags.lastCombat != null && S.tick - S.flags.lastCombat < 6;
  return w || r ? 2.5 : 1;
}
function prestige() {
  const nonVassalSub = S.world.ents.filter(
    (e) => e.status === "conquered" || e.status === "assimilated",
  ).length;
  let p =
    S.stage * 25 +
    (rulingDyn() ? rulingDyn().rep : 0) * 0.4 +
    effBcount("palace") * 15 +
    effBcount("temple") * 5 +
    effBcount("library") * 2 +
    effBcount("walls") * 2 +
    effBcount("uni") * 4 +
    effBcount("factory") * 3 +
    effBcount("power") * 5 +
    effBcount("launchpad") * 15 +
    (Array.isArray(S.lands) ? S.lands.length : 0) * 8 +
    Math.log10(Math.max(1, realmPop())) * 6 +
    Object.keys(S.tech).length * 0.6 +
    nonVassalSub * 5;
  if (has("fusion")) p += 20;
  if (stock("warp") >= 1) p += 50;
  return Math.max(0, p - (S.prestigeSpent || 0));
}

function toolDemand(id) {
  if (!S) return 0;
  const wc = workersOf("warrior").count;
  const woodKnap = workersOf("wood").count + workersOf("knap").count;
  const hunters = workersOf("hunt").count;
  const fishers = workersOf("fish").count;
  const farmers = workersOf("farmer").count;
  const sailors = workersOf("sailor").count;
  const pop = popTotal();
  switch (id) {
    case "axe":
      return Math.max(0, woodKnap * 2 - stock("bronzetool") * 2);
    case "bronzetool":
      return woodKnap;
    case "spear": {
      const betterWeapons =
        stock("bronzesword") + stock("steelsword") + stock("musket");
      const warNeed = Math.max(0, wc - betterWeapons);
      return hunters + warNeed;
    }
    case "net":
      return fishers * 4;
    case "plow":
      return Math.min(3, Math.max(farmers > 0 ? 1 : 0, farmers));
    case "raft": {
      if (
        stock("sail") >= 1 ||
        effBcount("port") >= 1 ||
        has("trireme") ||
        has("ocean") ||
        has("aviation")
      ) {
        return 0;
      }
      const hasWaterNb =
        S.world &&
        Array.isArray(S.world.ents) &&
        typeof entAccess === "function" &&
        S.world.ents.some((e) => {
          const m = entAccess(e).mode;
          return m === "river" || m === "sea";
        });
      return hasWaterNb ? 2 : 0;
    }
    case "sail":
      return Math.min(3, Math.max(sailors > 0 ? 1 : 0, sailors));
    case "clothes":
      return Math.ceil(pop * 0.3);
    case "scraper":
      return Math.max(has("sewing") ? 1 : 0, workersOf("craft").count);
    case "bronzesword":
      return Math.max(0, wc - (stock("steelsword") + stock("musket")));
    case "steelsword":
      return Math.max(0, wc - stock("musket"));
    case "musket":
      return wc;
    case "armor":
      return Math.min(10, Math.max(wc > 0 ? 1 : 0, wc));
    case "trap":
      return 6;
    case "basket":
    case "pot":
      return 4;
    case "book":
      return 10;
    default:
      if (typeof ITEM_CAPS !== "undefined" && ITEM_CAPS[id] != null)
        return ITEM_CAPS[id];
      return 0;
  }
}

function stabilityState(v = S ? S.stability : 60) {
  const s = clamp(Number(v) || 0, 0, 100);
  if (s >= 85) {
    return {
      tier: 4,
      name: "✨ Воодушевление",
      cls: "ok",
      prod: 1.1,
      foodProd: 1.1,
      build: 1.1,
      kn: 1.1,
      birth: 1.15,
      trade: 1.1,
    };
  }
  if (s >= 70) {
    return {
      tier: 3,
      name: "🙂 Благоденствие",
      cls: "ok",
      prod: 1.05,
      foodProd: 1.05,
      build: 1.05,
      kn: 1.05,
      birth: 1.08,
      trade: 1.05,
    };
  }
  if (s >= 45) {
    return {
      tier: 2,
      name: "⚖️ Спокойствие",
      cls: "",
      prod: 1,
      foodProd: 1,
      build: 1,
      kn: 1,
      birth: 1,
      trade: 1,
    };
  }
  if (s >= 30) {
    return {
      tier: 1,
      name: "😒 Брожение",
      cls: "warn",
      prod: 0.9,
      foodProd: 0.95,
      build: 0.85,
      kn: 0.9,
      birth: 0.75,
      trade: 0.9,
    };
  }
  return {
    tier: 0,
    name: "🔥 Смута",
    cls: "bad",
    prod: 0.8,
    foodProd: 0.9,
    build: 0.7,
    kn: 0.75,
    birth: 0.5,
    trade: 0.75,
  };
}

function militaryPower() {
  const w = workersOf("warrior");
  if (w.count === 0) return 0;
  let p = w.count * skillMult(w.avg);
  const tiers = [
    ["musket", 2.2],
    ["steelsword", 1.4],
    ["bronzesword", 0.7],
    ["spear", 0.25],
  ];
  for (const [t, b] of tiers) {
    const st = stock(t);
    if (st > 0) {
      p *= 1 + b * Math.min(1, st / w.count);
      break;
    }
  }
  if (has("chariot")) p *= 1.2;
  if (has("siege")) p *= 1.2;
  if (has("aviation")) p *= 1.3;
  p *= 0.7 + ((S.stability || 0) / 100) * 0.5;
  const r = ruler();
  if (r && r.traits.includes("wrath")) p *= 1.1;
  if (S.hunger > 0) p *= S.hunger > 1 ? 0.45 : 0.65;
  if (S.flags && S.flags.armyUnpaid) p *= 0.75;
  S.world.ents.forEach((e) => {
    if (e.status === "vassal") p += e.mil * 0.25;
  });
  return p;
}
const defensePower = () => {
  let unionDef = 0;
  if (S && S.world && Array.isArray(S.world.ents)) {
    S.world.ents.forEach((e) => {
      if (e.status === "union") unionDef += (e.mil || 0) * 0.15;
    });
  }
  return (
    militaryPower() +
    unionDef +
    effBcount("walls") * 8 +
    Math.min(10, stock("armor")) * 4 +
    S.stage * 3 +
    2
  );
};

function isLogCatVisible(cat) {
  if (!cat || cat === "all") return true;
  if (!S || !S.ui) return true;
  if (!S.ui.logHidden || typeof S.ui.logHidden !== "object") return true;
  return !S.ui.logHidden[cat];
}
function log(cat, icon, html) {
  if (S && S.__testMode) {
    S.log.push({
      y: Math.floor(S.tick / 4) + 1,
      s: S.tick % 4,
      cat,
      icon,
      html,
    });
    if (S.log.length > 160) S.log.shift();
    return;
  }
  const y = Math.floor(S.tick / 4) + 1,
    s = S.tick % 4;
  const e = { y, s, cat, icon, html };
  S.log.push(e);
  if (S.log.length > 160) S.log.shift();
  appendLogNode(e);
  if (!chronVisible() && isLogCatVisible(cat)) {
    S.ui.unread = (S.ui.unread || 0) + 1;
    D.tabs = 1;
  }
}
function toast(msg, type = "info", icon) {
  if (S && S.__testMode) return;
  const t = document.createElement("div");
  t.className = "toast t-" + type;
  const iEl = document.createElement("span");
  iEl.textContent =
    icon || { ok: "✅", bad: "⚠️", warn: "🔶", info: "✦" }[type] || "✦";
  const mEl = document.createElement("span");
  mEl.textContent = String(msg);
  t.append(iEl, mEl);
  $("toasts").append(t);
  while ($("toasts").children.length > 4) $("toasts").firstChild.remove();
  setTimeout(() => {
    t.classList.add("out");
    setTimeout(() => t.remove(), 320);
  }, 4200);
}
function floaty(el, txt) {
  if (S && S.__testMode) return;
  const r = el.getBoundingClientRect();
  const f = document.createElement("div");
  f.className = "floaty";
  f.textContent = txt;
  f.style.left = r.left + r.width / 2 - 14 + "px";
  f.style.top = r.top - 6 + "px";
  document.body.append(f);
  setTimeout(() => f.remove(), 1000);
}

function maybeAutoPause(kind, msg) {
  if (!S || S.__testMode || S.speed === 0) return;
  if (typeof tutActive !== "undefined" && tutActive) return;
  const p = loadPrefs();
  let hit = false;
  if (kind === "techEach") hit = p.pauseTech === "each";
  else if (kind === "techChain") hit = p.pauseTech === "chain";
  else if (kind === "buildEach") hit = p.pauseBuild === "each";
  else if (kind === "buildChain") hit = p.pauseBuild === "chain";
  else if (kind === "era") hit = !!p.pauseEra;
  else if (kind === "war") hit = !!p.pauseWar;
  else if (kind === "crisis") hit = !!p.pauseCrisis;
  else if (kind === "family")
    hit = p.pauseDeath === "family" || p.pauseDeath === "all";
  else if (kind === "deathAll") hit = p.pauseDeath === "all";
  if (hit && typeof pauseGame === "function") pauseGame(msg);
}

/* === БЕЗОПАСНЫЙ ЭКСПОРТ ДЛЯ VITEST (в браузере module не определён, блок пропускается) ===
 *
 * ВАЖНО про S: в начале файла стоит "let S=null". В браузере (через <script>)
 * это глобальная лексическая переменная — её видят все скрипты. В CommonJS
 * (vitest, require) let остаётся ЛОКАЛЬНОЙ переменной модуля, и через
 * globalThis.S её не поменять. Поэтому здесь мы связываем локальную S с
 * globalThis.S через accessor: когда тест делает globalThis.S = newObj,
 * локальная S в util.js обновляется через setter, и все функции её видят.
 * В браузере блок пропускается — let S остаётся как была.
 */
/* === НЕ УДАЛЯТЬ, НУЖНО ДЛЯ ТЕСТИРОВАНИЯ === */
if (typeof module !== "undefined" && module.exports) {
  Object.defineProperty(globalThis, "S", {
    get() {
      return S;
    },
    set(v) {
      S = v;
    },
    configurable: true,
    enumerable: true,
  });
  Object.assign(globalThis, {
    $,
    mulberry32,
    setRng,
    getRng,
    rnd,
    uiRnd,
    irnd,
    pick,
    chance,
    clamp,
    esc,
    sanitizeName,
    sanitizeLogHtml,
    fmt,
    fmt1,
    stock,
    addRes,
    canPay,
    pay,
    foodUnits,
    removeFood,
    byId,
    alive,
    ruler,
    age,
    nowTick,
    lvl,
    jlvl,
    capJobsToAdults,
    kidsOf,
    spouseOf,
    popTotal,
    realmPop,
    submittedPop,
    eraAvg,
    bcount,
    bldCond,
    isBldPaused,
    effBcount,
    has,
    skillMult,
    jobUnlocked,
    jobReady,
    jobCapPlaces,
    recId,
    findRecipe,
    recUnlocked,
    isRecAutoOn,
    namedWorkers,
    workersOf,
    assigned,
    housingSeatsOf,
    housingCap,
    overcrowdPenalty,
    rulingDyn,
    submitted,
    knMult,
    stageBasePop,
    warHeat,
    prestige,
    stabilityState,
    isLogCatVisible,
    militaryPower,
    defensePower,
    log,
    toast,
    floaty,
    maybeAutoPause,
    scoutCost,
    giftCostOf,
    toolDemand,
    jobLock,
    tradeCostOf,
    maxTradeRoutes,
    hasWaterCraft,
    hasNavalWar,
    canReachPeace,
    canReachWar,
    isWaterCrossExtraCost,
    scoutCostFor,
    giftCostFor,
    ensureDynFields,
    invalidateDynIndex,
    getDynIndex,
    dynById,
    aliveByDyn,
    namedByDyn,
    totalDemo,
    livingDynasties,
    isPlayerControlled,
    canAddNamedToDyn,
    syncRulerDemo,
    ownDemo,
    dynSkillLevel,
    totalLentAdults,
    playerDemoAdults,
    trimSourceToCap,
    reconcileJobsBySource,
  });
  module.exports = {
    $,
    mulberry32,
    jobReady,
    jobCapPlaces,
    setRng,
    getRng,
    capJobsToAdults,
    rnd,
    uiRnd,
    irnd,
    pick,
    chance,
    clamp,
    esc,
    sanitizeName,
    sanitizeLogHtml,
    fmt,
    fmt1,
    stock,
    addRes,
    canPay,
    pay,
    foodUnits,
    removeFood,
    byId,
    alive,
    ruler,
    age,
    nowTick,
    lvl,
    jlvl,
    kidsOf,
    spouseOf,
    popTotal,
    realmPop,
    submittedPop,
    eraAvg,
    bcount,
    bldCond,
    isBldPaused,
    effBcount,
    has,
    skillMult,
    jobUnlocked,
    recId,
    findRecipe,
    recUnlocked,
    isRecAutoOn,
    namedWorkers,
    workersOf,
    assigned,
    housingSeatsOf,
    housingCap,
    overcrowdPenalty,
    rulingDyn,
    submitted,
    knMult,
    stageBasePop,
    warHeat,
    prestige,
    stabilityState,
    isLogCatVisible,
    militaryPower,
    defensePower,
    maybeAutoPause,
    scoutCost,
    giftCostOf,
    toolDemand,
    jobLock,
    tradeCostOf,
    maxTradeRoutes,
    hasWaterCraft,
    hasNavalWar,
    canReachPeace,
    canReachWar,
    isWaterCrossExtraCost,
    scoutCostFor,
    giftCostFor,
    ensureDynFields,
    invalidateDynIndex,
    getDynIndex,
    dynById,
    aliveByDyn,
    namedByDyn,
    totalDemo,
    livingDynasties,
    isPlayerControlled,
    canAddNamedToDyn,
    syncRulerDemo,
    ownDemo,
    dynSkillLevel,
    totalLentAdults,
    playerDemoAdults,
    trimSourceToCap,
    reconcileJobsBySource,
    get S() {
      return S;
    },
    set S(v) {
      S = v;
    },
  };
}
