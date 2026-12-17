"use strict";
/* ============================ КАРТА: ГЕНЕРАЦИЯ, УГОДЬЯ, ЗАПАСЫ ============================ */
let T = null;
function mulberry(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function noiseGrid(size, rng, sc) {
  const g = [];
  const n = Math.ceil(size / sc) + 2;
  for (let y = 0; y < n; y++) {
    g[y] = [];
    for (let x = 0; x < n; x++) g[y][x] = rng();
  }
  return (x, y) => {
    const fx = x / sc,
      fy = y / sc,
      x0 = Math.floor(fx),
      y0 = Math.floor(fy),
      tx = fx - x0,
      ty = fy - y0;
    const s = (t) => t * t * (3 - 2 * t),
      u = s(tx),
      v = s(ty);
    const a = g[y0][x0],
      b = g[y0][x0 + 1],
      c = g[y0 + 1][x0],
      d = g[y0 + 1][x0 + 1];
    return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
  };
}
const mapSize = (stage) => Math.min(33, 9 + stage * 3);
const mapScaleLabel = (stage) =>
  MAP_SCALE[Math.min(stage, MAP_SCALE.length - 1)];
const fishTable = () =>
  S.stage >= 8 ? Object.assign({}, FISH, XENOFISH) : FISH;
function emptyCell() {
  return {
    trees: 0,
    treesMax: 0,
    animals: {},
    animalCap: {},
    fish: {},
    fishCap: {},
    min: {},
    berry: 0,
    berryCap: 0,
    fiber: 0,
    fiberCap: 0,
    herb: 0,
    herbCap: 0,
    water: false,
    river: false,
    lake: false,
  };
}
function makeTile(x, y, terr, rng, stage) {
  const t = emptyCell();
  t.x = x;
  t.y = y;
  t.terr = terr;
  t.owned = false;
  t.rng = Math.floor(rng() * 1e6);
  const space = stage >= 8;
  const scaleMult = stage <= 0 ? 1 : Math.pow(1.45, Math.min(stage, 8));
  if (space) {
    if (terr === "planet") {
      t.treesMax = t.trees = Math.round((60 + rng() * 160) * scaleMult);
      t.berryCap = 6 + rng() * 5;
      t.fiberCap = 4 + rng() * 4;
      t.herbCap = 2 + rng() * 2;
      for (const k in ANIMALS) {
        if (rng() < 0.5) {
          const c = Math.round(ANIMALS[k].cap * scaleMult);
          t.animalCap[k] = c;
          t.animals[k] = Math.round(c * (0.7 + rng() * 0.2));
        }
      }
      t.min = {
        stone: 400 + rng() * 400,
        flint: 120 + rng() * 120,
        clay: 100 + rng() * 100,
        sand: 200 + rng() * 200,
      };
    } else if (terr === "water") {
      t.water = true;
      t.lake = true;
      const ft = fishTable();
      for (const k in ft) {
        const c = Math.round(ft[k].cap * scaleMult);
        t.fishCap[k] = c;
        t.fish[k] = Math.round(c * (0.7 + rng() * 0.2));
      }
      t.min = { sand: 150 + rng() * 150 };
    } else if (terr === "asteroid") {
      t.min = {
        stone: 600 + rng() * 600,
        ironOre: 300 + rng() * 300,
        copperOre: 200 + rng() * 200,
        tinOre: 120 + rng() * 120,
        bauxite: 200 + rng() * 200,
        uranium: 80 + rng() * 80,
      };
    } else if (terr === "gas") {
      t.min = {
        oil: 500 + rng() * 500,
        saltpeter: 200 + rng() * 200,
        sulfur: 150 + rng() * 150,
      };
    } else if (terr === "star") {
      t.min = { uranium: 200 + rng() * 200, sulfur: 200 + rng() * 200 };
    }
    t.berry = t.berryCap;
    t.fiber = t.fiberCap;
    t.herb = t.herbCap;
    return t;
  }
  if (terr === "water") {
    t.water = true;
    const ft = fishTable();
    for (const k in ft) {
      const f = ft[k];
      if (f.water === "any" || rng() < 0.7) {
        const c = Math.round(f.cap * scaleMult);
        t.fishCap[k] = c;
        t.fish[k] = Math.round(c * (0.7 + rng() * 0.2));
      }
    }
    t.min = { clay: 180 + rng() * 160, sand: 220 + rng() * 200 };
  } else {
    const forest = terr === "forest",
      marsh = terr === "marsh";
    const baseTrees = forest
      ? 70 + rng() * 90
      : marsh
        ? 14 + rng() * 22
        : terr === "grass"
          ? rng() * 12
          : terr === "hill"
            ? 8 + rng() * 20
            : terr === "mount"
              ? rng() * 8
              : 0;
    t.treesMax = t.trees = Math.round(baseTrees * scaleMult);
    t.berryCap = forest
      ? 5 + rng() * 4
      : marsh
        ? 4 + rng() * 4
        : terr === "grass"
          ? 6 + rng() * 5
          : terr === "hill"
            ? 3 + rng() * 3
            : terr === "sand"
              ? 1 + rng()
              : 1 + rng() * 2;
    t.fiberCap = marsh
      ? 5 + rng() * 4
      : forest
        ? 3 + rng() * 3
        : terr === "grass"
          ? 3 + rng() * 3
          : 1 + rng() * 2;
    t.herbCap = forest
      ? 2.4 + rng() * 2
      : marsh
        ? 2.6 + rng() * 2
        : terr === "grass"
          ? 1.8 + rng() * 1.6
          : terr === "hill"
            ? 1.2 + rng()
            : 0.4 + rng();
    t.berry = t.berryCap;
    t.fiber = t.fiberCap;
    t.herb = t.herbCap;
    for (const k in ANIMALS) {
      const a = ANIMALS[k];
      if (a.terr.includes(terr) && rng() < 0.72) {
        const c = Math.round(a.cap * scaleMult);
        t.animalCap[k] = c;
        t.animals[k] = Math.round(c * (0.7 + rng() * 0.2));
      }
    }
    t.min = {
      stone:
        terr === "mount"
          ? 700 + rng() * 700
          : terr === "hill"
            ? 420 + rng() * 380
            : 120 + rng() * 160,
      flint:
        terr === "hill"
          ? 240 + rng() * 220
          : terr === "mount"
            ? 180 + rng() * 160
            : 60 + rng() * 90,
      clay: marsh
        ? 300 + rng() * 260
        : terr === "grass"
          ? 140 + rng() * 140
          : 60 + rng() * 80,
      sand: terr === "sand" ? 420 + rng() * 380 : 60 + rng() * 80,
    };
    if (terr === "hill" || terr === "mount") {
      t.min.copperOre = 180 + rng() * 200;
      t.min.tinOre = 70 + rng() * 90;
      t.min.ironOre = 200 + rng() * 260;
    }
    if (terr === "mount") {
      t.min.saltpeter = 90 + rng() * 110;
      t.min.sulfur = 80 + rng() * 100;
      t.min.uranium = 30 + rng() * 50;
      t.min.bauxite = 90 + rng() * 120;
    }
    if (terr === "marsh" || terr === "grass") {
      t.min.oil = 60 + rng() * 140;
    }
  }
  return t;
}
function genMap(stage) {
  const size = mapSize(stage),
    seed = (Date.now() ^ irnd(1e9)) >>> 0,
    rng = mulberry(seed);
  const elev = noiseGrid(size, rng, Math.max(3, size / 4)),
    moist = noiseGrid(size, rng, Math.max(3, size / 3));
  const space = stage >= 8;
  const tiles = [];
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const e = elev(x, y),
        m = moist(x, y);
      let terr;
      if (space) {
        if (e < 0.3) terr = "void";
        else if (e > 0.86) terr = "star";
        else if (e > 0.74) terr = "gas";
        else if (e > 0.62) terr = "asteroid";
        else if (m > 0.5) terr = "planet";
        else terr = "water";
      } else {
        if (e < 0.28) terr = "water";
        else if (e > 0.82) terr = "mount";
        else if (e > 0.66) terr = "hill";
        else if (m > 0.7 && e < 0.45) terr = "marsh";
        else if (m > 0.5) terr = "forest";
        else if (m < 0.28) terr = "sand";
        else terr = "grass";
      }
      tiles.push(makeTile(x, y, terr, rng, stage));
    }
  const at = (x, y) => tiles[y * size + x];
  /* Река: извилистый путь через карту */
  if (!space || chance(0.6)) {
    let rx = irnd(size),
      ry = 0,
      drift = rng() < 0.5 ? -1 : 1;
    for (let i = 0; i < size * 1.4; i++) {
      if (rx < 0 || rx >= size || ry >= size) break;
      const t = at(rx, ry);
      const nt = makeTile(rx, ry, "water", rng, stage);
      nt.river = true;
      Object.assign(t, nt);
      t.x = rx;
      t.y = ry;
      if (chance(0.35)) drift = rng() < 0.5 ? -1 : 1;
      if (chance(0.55)) rx += drift;
      else ry++;
      if (chance(0.2) && rx + 1 < size && ry >= 0 && ry < size) {
        const w = at(rx + 1, ry);
        Object.assign(w, makeTile(rx + 1, ry, "water", rng, stage));
        w.x = rx + 1;
        w.y = ry;
        w.river = true;
      }
    }
  }
  /* Озеро */
  const lx = 2 + irnd(Math.max(1, size - 4)),
    ly = 2 + irnd(Math.max(1, size - 4)),
    lr = 1 + irnd(2);
  for (let y = ly - lr; y <= ly + lr; y++)
    for (let x = lx - lr; x <= lx + lr; x++) {
      if (x < 0 || y < 0 || x >= size || y >= size) continue;
      if (Math.hypot(x - lx, y - ly) <= lr + 0.3) {
        const t = at(x, y);
        Object.assign(t, makeTile(x, y, "water", rng, stage));
        t.x = x;
        t.y = y;
        t.lake = true;
      }
    }
  /* Центр — суша, стартовые угодья богаты */
  const c = Math.floor(size / 2);
  const centerTile = at(c, c);
  if (centerTile.water || (space && centerTile.terr !== "planet")) {
    Object.assign(
      centerTile,
      makeTile(c, c, space ? "planet" : "forest", rng, stage),
    );
  }
  let landCount = 0;
  for (let y = c - 1; y <= c + 1; y++)
    for (let x = c - 1; x <= c + 1; x++) {
      const t = at(x, y);
      if (!t.water && (!space || t.terr === "planet")) landCount++;
    }
  if (landCount < 4) {
    for (let y = c - 1; y <= c + 1 && landCount < 4; y++)
      for (let x = c - 1; x <= c + 1 && landCount < 4; x++) {
        if (x === c + 1 && y === c) continue;
        const t = at(x, y);
        if (t.water || (space && t.terr !== "planet")) {
          Object.assign(
            t,
            makeTile(x, y, space ? "planet" : "forest", rng, stage),
          );
          landCount++;
        }
      }
  }
  for (let y = c - 1; y <= c + 1; y++)
    for (let x = c - 1; x <= c + 1; x++) {
      const t = at(x, y);
      if (t.water) continue;
      if (t.terr === "sand" || t.terr === "mount") {
        Object.assign(t, makeTile(x, y, "forest", rng, stage));
        t.x = x;
        t.y = y;
      }
      t.treesMax = t.trees = Math.max(t.trees, 60 + irnd(50));
      t.berryCap = Math.max(t.berryCap, 6);
      t.berry = t.berryCap;
      t.fiberCap = Math.max(t.fiberCap, 4);
      t.fiber = t.fiberCap;
      t.herbCap = Math.max(t.herbCap, 2);
      t.herb = t.herbCap;
      if (!t.animals.deer) {
        t.animalCap.deer = ANIMALS.deer.cap;
        t.animals.deer = 9;
      }
      if (!t.animals.hare) {
        t.animalCap.hare = ANIMALS.hare.cap;
        t.animals.hare = 16;
      }
      t.min.flint = Math.max(t.min.flint || 0, 160);
      t.min.stone = Math.max(t.min.stone || 0, 300);
      t.min.clay = Math.max(t.min.clay || 0, 140);
    }
  /* Водоём рядом, но не обязательно во владении */
  const startWater = chance(0.5);
  if (startWater) {
    const t = at(c + 1, c);
    Object.assign(t, makeTile(c + 1, c, "water", rng, stage));
    t.x = c + 1;
    t.y = c;
    t.lake = true;
  } else {
    const wx = clamp(c + 3, 0, size - 1);
    for (let y = c - 1; y <= c + 1; y++) {
      const t = at(wx, y);
      Object.assign(t, makeTile(wx, y, "water", rng, stage));
      t.x = wx;
      t.y = y;
      t.river = true;
    }
  }
  S.map = { size, stage, seed, space, tiles, cx: c, cy: c, ownedR: 1 };
  claimRadius(c, c, 1);
  rebuildTerritory();
}
function claimRadius(cx, cy, r) {
  const m = S.map;
  let gainedWater = false;
  for (let y = cy - r; y <= cy + r; y++)
    for (let x = cx - r; x <= cx + r; x++) {
      if (x < 0 || y < 0 || x >= m.size || y >= m.size) continue;
      const t = m.tiles[y * m.size + x];
      if (!t.owned) {
        t.owned = true;
        if (t.water) gainedWater = true;
      }
    }
  return gainedWater;
}
function claimTerritory(e) {
  const before = T ? T.water : false;
  let gained = claimRadius(e.mx, e.my, entClaimRadius(e));
  if (
    S &&
    S.world &&
    Array.isArray(S.world.ents) &&
    S.world.ents.length > 0 &&
    typeof submitted === "function" &&
    submitted().length === S.world.ents.length
  ) {
    S.map.tiles.forEach((t) => {
      if (!t.owned) {
        t.owned = true;
        if (t.water) gained = true;
      }
    });
  }
  rebuildTerritory();
  if (!before && T.water) {
    log(
      "world",
      "💧",
      `<b class="inf">Вода пришла во владения!</b> Земли державы ${esc(e.name)} открыли выход к берегу — теперь доступно рыболовство.`,
    );
    toast("Рыболовство открыто: есть водоём", "ok", "🎣");
    SFX.splash();
  } else if (gained)
    log(
      "world",
      "🗺️",
      `Земли державы ${esc(e.name)} вошли в вашу зону добычи.`,
    );
  D.map = 1;
  D.settle = 1;
}
function absorbMap() {
  const m = S.map;
  if (!m) return;
  const land = emptyCell();
  land.name =
    REGIONS[Math.min(m.stage, REGIONS.length - 1)] || "Предел-" + m.stage;
  land.stage = m.stage;
  land.area = m.size * m.size;
  land.owned = true;
  land.x = -1;
  land.y = -1;
  land.terr = "land";
  m.tiles.forEach((t) => {
    land.trees += t.trees;
    land.treesMax += t.treesMax;
    for (const k in t.animals) {
      land.animals[k] = (land.animals[k] || 0) + t.animals[k];
      land.animalCap[k] = (land.animalCap[k] || 0) + (t.animalCap[k] || 0);
    }
    for (const k in t.fish) {
      land.fish[k] = (land.fish[k] || 0) + t.fish[k];
      land.fishCap[k] = (land.fishCap[k] || 0) + (t.fishCap[k] || 0);
    }
    for (const k in t.min) land.min[k] = (land.min[k] || 0) + t.min[k];
    land.berryCap += t.berryCap;
    land.fiberCap += t.fiberCap;
    land.herbCap += t.herbCap;
    if (t.water) land.water = true;
    if (t.river) land.river = true;
    if (t.lake) land.lake = true;
  });
  land.berry = land.berryCap;
  land.fiber = land.fiberCap;
  land.herb = land.herbCap;
  S.lands.push(land);
  if (S.lands.length > 14) {
    const old = S.lands.shift();
    const dst = S.lands[0];
    dst.area = (dst.area || 0) + (old.area || 0);
    dst.trees += old.trees;
    dst.treesMax += old.treesMax;
    for (const k in old.animals) {
      dst.animals[k] = (dst.animals[k] || 0) + old.animals[k];
      dst.animalCap[k] = (dst.animalCap[k] || 0) + (old.animalCap[k] || 0);
    }
    for (const k in old.fish) {
      dst.fish[k] = (dst.fish[k] || 0) + old.fish[k];
      dst.fishCap[k] = (dst.fishCap[k] || 0) + (old.fishCap[k] || 0);
    }
    for (const k in old.min) dst.min[k] = (dst.min[k] || 0) + old.min[k];
    dst.berry =
      (dst.berry != null ? dst.berry : dst.berryCap) +
      (old.berry != null ? old.berry : old.berryCap);
    dst.berryCap += old.berryCap;
    dst.fiber =
      (dst.fiber != null ? dst.fiber : dst.fiberCap) +
      (old.fiber != null ? old.fiber : old.fiberCap);
    dst.fiberCap += old.fiberCap;
    dst.herb =
      (dst.herb != null ? dst.herb : dst.herbCap) +
      (old.herb != null ? old.herb : old.herbCap);
    dst.herbCap += old.herbCap;
    if (old.water) dst.water = true;
    if (old.river) dst.river = true;
    if (old.lake) dst.lake = true;
    dst.mergedCount = (dst.mergedCount || 1) + (old.mergedCount || 1);
    dst.name = `Древние владения (${dst.mergedCount})`;
    log(
      "sys",
      "🗺️",
      `Старейшие угодья (<b>${esc(old.name)}</b>) объединены в «${esc(dst.name)}» — запасы полностью сохранены.`,
    );
  }
  log(
    "sys",
    "🗺️",
    `<b class="gold">Вся прежняя земля стала зоной добычи:</b> ${land.name} (деревьев: ${fmt(land.trees)}, дичи: ${fmt(animalSum(land))}, рыбы: ${fmt(fishSum(land))}). Карта отдаляется.`,
  );
}
const animalSum = (c) => Object.values(c.animals).reduce((s, v) => s + v, 0);
const fishSum = (c) => Object.values(c.fish).reduce((s, v) => s + v, 0);
function territoryCells() {
  const cells = S.map.tiles.filter((t) => t.owned);
  S.lands.forEach((l) => cells.push(l));
  return cells;
}
function rebuildTerritory() {
  const cells = territoryCells();
  T = {
    cells,
    idx: {},
    trees: 0,
    animalTotal: 0,
    fishTotal: 0,
    water: false,
    berry: 0,
    fiber: 0,
    herb: 0,
    berryCap: 0,
    fiberCap: 0,
    herbCap: 0,
    animals: {},
    fish: {},
    min: {},
    area: S.map.size * S.map.size,
    owned: cells.length,
  };
  const add = (k, c) => {
    (T.idx[k] || (T.idx[k] = [])).push(c);
  };
  cells.forEach((c) => {
    if (c.trees >= 1) {
      T.trees += c.trees;
      add("trees", c);
    }
    if (c.water) T.water = true;
    T.berry += c.berry != null ? c.berry : c.berryCap;
    T.fiber += c.fiber != null ? c.fiber : c.fiberCap;
    T.herb += c.herb != null ? c.herb : c.herbCap;
    T.berryCap += c.berryCap;
    T.fiberCap += c.fiberCap;
    T.herbCap += c.herbCap;
    const ft = fishTable();
    for (const k in c.animals) {
      const v = c.animals[k];
      if (ANIMALS[k] && v >= 1) {
        T.animals[k] = (T.animals[k] || 0) + v;
        T.animalTotal += v;
        add("a:" + k, c);
      }
    }
    for (const k in c.fish) {
      const v = c.fish[k];
      if ((ft[k] || FISH[k]) && v >= 1) {
        T.fish[k] = (T.fish[k] || 0) + v;
        T.fishTotal += v;
        add("f:" + k, c);
      }
    }
    for (const k in c.min) {
      const v = c.min[k];
      if (v >= 1) {
        T.min[k] = (T.min[k] || 0) + v;
        add("m:" + k, c);
      }
    }
  });
  rebuildReachability();
}

let R_CACHE = null;

function rebuildReachability() {
  if (
    !S ||
    !S.map ||
    !Array.isArray(S.map.tiles) ||
    !S.map.size ||
    S.map.tiles.length !== S.map.size * S.map.size
  ) {
    R_CACHE = null;
    return null;
  }
  const m = S.map;
  const sz = m.size;
  const total = sz * sz;
  if (m.space) {
    R_CACHE = { space: true, size: sz, seed: m.seed, stage: m.stage };
    return R_CACHE;
  }

  const tiles = m.tiles;
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  const runBfs = (passFn) => {
    const dist = new Int32Array(total);
    const prev = new Int32Array(total);
    dist.fill(-1);
    prev.fill(-1);
    const q = [];
    for (let i = 0; i < total; i++) {
      const t = tiles[i];
      if (t.owned && !t.water) {
        dist[i] = 0;
        q.push(i);
      }
    }
    if (!q.length) {
      const ci = m.cy * sz + m.cx;
      if (ci >= 0 && ci < total) {
        dist[ci] = 0;
        q.push(ci);
      }
    }
    let head = 0;
    while (head < q.length) {
      const u = q[head++];
      const ux = u % sz;
      const uy = (u / sz) | 0;
      const nd = dist[u] + 1;
      for (let d = 0; d < 4; d++) {
        const nx = ux + dirs[d][0];
        const ny = uy + dirs[d][1];
        if (nx < 0 || ny < 0 || nx >= sz || ny >= sz) continue;
        const v = ny * sz + nx;
        if (dist[v] !== -1) continue;
        if (!passFn(tiles[v])) continue;
        dist[v] = nd;
        prev[v] = u;
        q.push(v);
      }
    }
    return { dist, prev };
  };

  // 1. Чистая суша (без мостов)
  const land = runBfs((t) => !t.water);
  // 2. Суша + построенные мосты
  const bridge = runBfs((t) => !t.water || !!t.bridge);
  // 2b. Кратчайший путь от самой столицы (для отрисовки маршрутов на карте)
  const capDist = new Int32Array(total);
  const capPrev = new Int32Array(total);
  capDist.fill(-1);
  capPrev.fill(-1);
  const capIdx = m.cy * sz + m.cx;
  if (capIdx >= 0 && capIdx < total) {
    capDist[capIdx] = 0;
    const cq = [capIdx];
    let ch = 0;
    while (ch < cq.length) {
      const u = cq[ch++];
      const ux = u % sz;
      const uy = (u / sz) | 0;
      const nd = capDist[u] + 1;
      for (let d = 0; d < 4; d++) {
        const nx = ux + dirs[d][0];
        const ny = uy + dirs[d][1];
        if (nx < 0 || ny < 0 || nx >= sz || ny >= sz) continue;
        const v = ny * sz + nx;
        if (capDist[v] !== -1) continue;
        const nt = tiles[v];
        if (nt.water && !nt.bridge) continue;
        capDist[v] = nd;
        capPrev[v] = u;
        cq.push(v);
      }
    }
  }

  // 3. Многослойный BFS по числу водных клеток без моста (waterLayer = 0, 1, 2...)
  const waterLayer = new Int32Array(total);
  const crossPrev = new Int32Array(total);
  waterLayer.fill(-1);
  crossPrev.fill(-1);
  let curLayer = [];
  for (let i = 0; i < total; i++) {
    if (bridge.dist[i] !== -1) {
      waterLayer[i] = 0;
      crossPrev[i] = bridge.prev[i];
      curLayer.push(i);
    }
  }
  let layerIdx = 1;
  while (curLayer.length && layerIdx < 64) {
    const nextLandQueue = [];
    for (let j = 0; j < curLayer.length; j++) {
      const u = curLayer[j];
      const ux = u % sz;
      const uy = (u / sz) | 0;
      for (let d = 0; d < 4; d++) {
        const nx = ux + dirs[d][0];
        const ny = uy + dirs[d][1];
        if (nx < 0 || ny < 0 || nx >= sz || ny >= sz) continue;
        const v = ny * sz + nx;
        if (waterLayer[v] !== -1) continue;
        waterLayer[v] = layerIdx;
        crossPrev[v] = u;
        nextLandQueue.push(v);
      }
    }
    if (!nextLandQueue.length) break;
    let h = 0;
    const expanded = nextLandQueue.slice();
    while (h < nextLandQueue.length) {
      const u = nextLandQueue[h++];
      const ux = u % sz;
      const uy = (u / sz) | 0;
      for (let d = 0; d < 4; d++) {
        const nx = ux + dirs[d][0];
        const ny = uy + dirs[d][1];
        if (nx < 0 || ny < 0 || nx >= sz || ny >= sz) continue;
        const v = ny * sz + nx;
        if (waterLayer[v] !== -1) continue;
        const nt = tiles[v];
        if (nt.water && !nt.bridge) continue;
        waterLayer[v] = layerIdx;
        crossPrev[v] = u;
        nextLandQueue.push(v);
        expanded.push(v);
      }
    }
    curLayer = expanded;
    layerIdx++;
  }

  R_CACHE = {
    space: false,
    map: m,
    seed: m.seed,
    size: sz,
    landDist: land.dist,
    landPrev: land.prev,
    bridgeDist: bridge.dist,
    bridgePrev: bridge.prev,
    capDist,
    capPrev,
    waterLayer,
    crossPrev,
  };
  return R_CACHE;
}

function getReachability() {
  if (!S || !S.map) return null;
  if (
    !R_CACHE ||
    R_CACHE.map !== S.map ||
    R_CACHE.seed !== S.map.seed ||
    R_CACHE.size !== S.map.size
  )
    return rebuildReachability();
  return R_CACHE;
}

function entAccess(e) {
  if (!e || !S || !S.map) {
    return { mode: "land", waterCrossings: 0, bridgeSpot: null };
  }
  if (S.map.space) {
    return { mode: "space", waterCrossings: 0, bridgeSpot: null };
  }
  const rc = getReachability();
  if (!rc || rc.space) {
    return { mode: "land", waterCrossings: 0, bridgeSpot: null };
  }
  const sz = rc.size;
  const idx = e.my * sz + e.mx;
  if (idx < 0 || idx >= sz * sz) {
    return { mode: "sea", waterCrossings: 99, bridgeSpot: null };
  }
  if (rc.landDist[idx] !== -1) {
    return { mode: "land", waterCrossings: 0, bridgeSpot: null };
  }
  if (rc.bridgeDist[idx] !== -1) {
    return { mode: "bridge", waterCrossings: 0, bridgeSpot: null };
  }
  const wc = rc.waterLayer[idx];
  const spot = bestBridgeSpotFor(e);
  if (wc > 0 && wc <= 2) {
    return { mode: "river", waterCrossings: wc, bridgeSpot: spot };
  }
  return {
    mode: "sea",
    waterCrossings: wc > 0 ? wc : 99,
    bridgeSpot: spot,
  };
}

function bestBridgeSpotFor(e) {
  const rc = getReachability();
  if (!rc || rc.space || !e || !S || !S.map) return null;
  const sz = rc.size;
  let cur = e.my * sz + e.mx;
  if (cur < 0 || cur >= sz * sz || rc.waterLayer[cur] <= 0) return null;
  let guard = 0;
  let firstWaterFromShore = null;
  while (cur !== -1 && guard++ < sz * sz) {
    const t = S.map.tiles[cur];
    const prev = rc.crossPrev[cur];
    if (t && t.water && !t.bridge && prev !== -1 && rc.waterLayer[prev] === 0) {
      firstWaterFromShore = { x: t.x, y: t.y };
      break;
    }
    cur = prev;
  }
  return firstWaterFromShore;
}

function pathToEnt(e) {
  const rc = getReachability();
  if (!rc || rc.space || !e || !S || !S.map) return null;
  const sz = rc.size;
  const endIdx = e.my * sz + e.mx;
  if (endIdx < 0 || endIdx >= sz * sz) return null;

  let prevArr = null;
  let distArr = null;
  if (rc.capDist && rc.capDist[endIdx] !== -1) {
    prevArr = rc.capPrev;
    distArr = rc.capDist;
  } else if (rc.bridgeDist[endIdx] !== -1) {
    prevArr = rc.bridgePrev;
    distArr = rc.bridgeDist;
  } else if (rc.waterLayer[endIdx] !== -1) {
    prevArr = rc.crossPrev;
  }
  if (!prevArr) return null;

  const pts = [];
  let cur = endIdx;
  let guard = 0;
  while (cur !== -1 && guard++ < sz * sz) {
    pts.push({ x: cur % sz, y: (cur / sz) | 0 });
    if (
      distArr
        ? distArr[cur] === 0
        : rc.waterLayer[cur] === 0 && rc.bridgeDist[cur] === 0
    ) {
      break;
    }
    cur = prevArr[cur];
  }
  pts.reverse();
  return pts;
}

const BRIDGE_COSTS = {
  wood: { wood: 10, sticks: 8, cord: 4 },
  stone: { stone: 14, wood: 6, flint: 4 },
};

function canBuildBridgeAt(x, y) {
  if (!S || !S.map || S.map.space) {
    return { ok: false, why: "В космосе мосты не строятся" };
  }
  const t = tileAt(x, y);
  if (!t || !t.water) return { ok: false, why: "Мост строится только на воде" };
  if (t.bridge) return { ok: false, why: "Здесь уже стоит мост" };
  const rc = getReachability();
  if (!rc || rc.space) return { ok: false, why: "Карта недоступна" };
  const sz = rc.size;
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  const adjReach = dirs.some(([dx, dy]) => {
    const nx = x + dx,
      ny = y + dy;
    if (nx < 0 || ny < 0 || nx >= sz || ny >= sz) return false;
    return rc.bridgeDist[ny * sz + nx] !== -1;
  });
  if (!adjReach) {
    return {
      ok: false,
      why: "Участок должен примыкать к достижимому берегу или другому мосту",
    };
  }
  return { ok: true, why: "" };
}

function buildTileBridge(x, y, kind = "wood") {
  const chk = canBuildBridgeAt(x, y);
  if (!chk.ok) return chk;
  const k = kind === "stone" && has("construction") ? "stone" : "wood";
  const cost = BRIDGE_COSTS[k];
  if (!canPay(cost))
    return { ok: false, why: "Не хватает материалов для моста" };
  pay(cost);
  const t = tileAt(x, y);
  t.bridge = k;
  t.bridgeOwner = "player";
  rebuildReachability();
  if (typeof log === "function") {
    log(
      "people",
      "🌉",
      `Построен ${k === "stone" ? "каменный" : "деревянный"} мост на участке ${x}:${y}.`,
    );
  }
  return { ok: true, kind: k };
}

function destroyTileBridge(x, y) {
  if (!S || !S.map) return { ok: false, why: "Нет карты" };
  const t = tileAt(x, y);
  if (!t || !t.bridge) return { ok: false, why: "Здесь нет моста" };
  const wasKind = t.bridge;
  const wasOwner = t.bridgeOwner;

  const beforeModes = new Map();
  if (S.world && Array.isArray(S.world.ents)) {
    S.world.ents.forEach((e) => {
      beforeModes.set(e.id, entAccess(e).mode);
    });
  }

  t.bridge = null;
  delete t.bridgeOwner;
  rebuildReachability();

  if (wasKind === "stone") addRes("stone", 4);
  else addRes("wood", 3);

  const affected = [];
  if (S.world && Array.isArray(S.world.ents)) {
    S.world.ents.forEach((e) => {
      const prev = beforeModes.get(e.id);
      const cur = entAccess(e).mode;
      const cutOff = prev === "bridge" && (cur === "river" || cur === "sea");
      const isBridgeOwner = wasOwner != null && wasOwner === e.id;
      if (!cutOff && !isBridgeOwner) return;
      if (e.status === "wild" || e.status === "war") return;

      const pen = isBridgeOwner ? 25 : 15;
      e.rel = clamp(e.rel - pen, -100, 100);
      affected.push(`${esc(e.name)} (−${pen})`);

      if (
        e.status === "trade" &&
        typeof hasWaterCraft === "function" &&
        !hasWaterCraft()
      ) {
        e.status = "scouted";
        if (typeof log === "function") {
          log(
            "world",
            "🚫",
            `Торговля с народом <b>${esc(e.name)}</b> прервана из-за сноса моста (нет плотов или судов).`,
          );
        }
      }
    });
  }

  if (typeof log === "function") {
    log(
      "world",
      "🔥",
      `Мост на участке ${x}:${y} разрушен.${affected.length ? ` Отношения с соседями упали: ${affected.join(", ")}.` : ""}`,
    );
  }
  return { ok: true, affected };
}

function aiFindBridgeSpot(e) {
  const rc = getReachability();
  if (!rc || rc.space || !e || !S || !S.map) return null;
  const m = S.map;
  const sz = m.size;
  const total = sz * sz;
  const start = e.my * sz + e.mx;
  if (start < 0 || start >= total) return null;

  const vis = new Uint8Array(total);
  const q = [start];
  vis[start] = 1;
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  let best = null;
  let bestLayer = Infinity;
  let head = 0;

  while (head < q.length) {
    const u = q[head++];
    const ux = u % sz;
    const uy = (u / sz) | 0;
    for (let d = 0; d < 4; d++) {
      const nx = ux + dirs[d][0];
      const ny = uy + dirs[d][1];
      if (nx < 0 || ny < 0 || nx >= sz || ny >= sz) continue;
      const v = ny * sz + nx;
      const nt = m.tiles[v];
      if (nt.water && !nt.bridge) {
        const wl = rc.waterLayer[v];
        if (wl >= 1 && wl < bestLayer) {
          bestLayer = wl;
          best = { x: nt.x, y: nt.y };
        }
        continue;
      }
      if (vis[v]) continue;
      vis[v] = 1;
      q.push(v);
    }
  }
  return best;
}

function takeTrees(n) {
  let left = n,
    got = 0;
  const arr = T.idx.trees;
  if (!arr) return 0;
  for (let i = 0; i < arr.length && left > 0; i++) {
    const c = arr[i];
    const take = Math.min(c.trees, left);
    c.trees -= take;
    left -= take;
    got += take;
  }
  T.trees = Math.max(0, T.trees - got);
  return got;
}
function takeMin(res, n) {
  const arr = T.idx["m:" + res];
  if (!arr) return 0;
  let left = n,
    got = 0;
  for (let i = 0; i < arr.length && left > 0; i++) {
    const c = arr[i];
    const have = c.min[res] || 0;
    const take = Math.min(have, left);
    c.min[res] = have - take;
    left -= take;
    got += take;
  }
  T.min[res] = Math.max(0, (T.min[res] || 0) - got);
  return got;
}

function takeFlora(field, capField, n) {
  let left = n,
    got = 0;
  for (let i = 0; i < T.cells.length && left > 0; i++) {
    const c = T.cells[i];
    if (c[field] == null) c[field] = c[capField] || 0;
    const have = c[field];
    if (have <= 0) continue;
    const take = Math.min(have, left);
    c[field] = have - take;
    left -= take;
    got += take;
  }
  T[field] = Math.max(0, (T[field] || 0) - got);
  return got;
}
function floraSeasonTick(s) {
  const rate = [0.35, 0.45, 0.3, 0.05][s] || 0.2;
  const grow = (c) => {
    const step = (field, capField) => {
      const cap = c[capField] || 0;
      if (cap <= 0) return;
      const cur = c[field] != null ? c[field] : cap;
      c[field] = Math.min(cap, cur + cap * rate);
    };
    step("berry", "berryCap");
    step("fiber", "fiberCap");
    step("herb", "herbCap");
  };
  if (S && S.map && Array.isArray(S.map.tiles)) {
    S.map.tiles.forEach(grow);
    if (Array.isArray(S.lands)) S.lands.forEach(grow);
    rebuildTerritory();
  }
}
function pickWeighted(map) {
  let tot = 0;
  for (const k in map) tot += map[k];
  if (tot <= 0) return null;
  let r = rnd() * tot;
  for (const k in map) {
    r -= map[k];
    if (r <= 0) return k;
  }
  return null;
}
function huntOnce(successMult, minKeep = 0) {
  const req = 1 + minKeep;
  let elig = T.animals;
  if (minKeep > 0) {
    elig = {};
    for (const k in T.animals) {
      const cells = T.idx["a:" + k];
      if (cells && cells.some((c) => (c.animals[k] || 0) >= req)) {
        elig[k] = T.animals[k];
      }
    }
  }
  const sp = pickWeighted(elig);
  if (!sp) return null;
  const a = ANIMALS[sp];
  const p = clamp(a.diff * successMult, 0.03, 0.95);
  if (!chance(p)) return { miss: true, sp };
  const arr = T.idx["a:" + sp];
  if (!arr || !arr.length) return null;
  const pool = arr
    .filter((c) => (c.animals[sp] || 0) >= req)
    .sort((x, y) => (y.animals[sp] || 0) - (x.animals[sp] || 0));
  if (!pool.length) return null;
  const c = pool[0];
  c.animals[sp] -= 1;
  T.animals[sp] -= 1;
  T.animalTotal -= 1;
  if (T.animals[sp] < 1) delete T.animals[sp];
  return { sp, cell: c };
}

function fishOnce(successMult, minKeep = 0) {
  const req = 1 + minKeep;
  let elig = T.fish;
  if (minKeep > 0) {
    elig = {};
    for (const k in T.fish) {
      const cells = T.idx["f:" + k];
      if (cells && cells.some((c) => (c.fish[k] || 0) >= req)) {
        elig[k] = T.fish[k];
      }
    }
  }
  const sp = pickWeighted(elig);
  if (!sp) return null;
  const ft = fishTable(),
    f = ft[sp] || FISH[sp];
  if (!f) return null;
  const p = clamp(f.diff * successMult, 0.05, 0.97);
  if (!chance(p)) return { miss: true, sp };
  const arr = T.idx["f:" + sp];
  if (!arr || !arr.length) return null;
  const pool = arr
    .filter((c) => (c.fish[sp] || 0) >= req)
    .sort((x, y) => (y.fish[sp] || 0) - (x.fish[sp] || 0));
  if (!pool.length) return null;
  const c = pool[0];
  c.fish[sp] -= 1;
  T.fish[sp] -= 1;
  T.fishTotal -= 1;
  if (T.fish[sp] < 1) delete T.fish[sp];
  return { sp, cell: c };
}
function plantTrees(n) {
  const cells = T.cells.filter((c) => c.treesMax > 0);
  if (!cells.length) return 0;
  let left = n;
  const offset = irnd(cells.length);
  for (let i = 0; i < cells.length && left > 0; i++) {
    const c = cells[(i + offset) % cells.length];
    const room = c.treesMax - c.trees;
    const put = Math.min(room, left);
    c.trees += put;
    left -= put;
  }
  const done = n - left;
  T.trees += done;
  return done;
}
function stockFish(n) {
  const cells = T.cells.filter((c) => c.water);
  if (!cells.length) return 0;
  const ft = fishTable();
  let left = n;
  for (let i = 0; i < cells.length && left > 0; i++) {
    const c = pick(cells);
    const keys = Object.keys(c.fishCap);
    if (!keys.length) {
      const k = pick(Object.keys(ft));
      c.fishCap[k] = ft[k].cap;
      c.fish[k] = 0;
    }
    const k = pick(Object.keys(c.fishCap));
    const room = c.fishCap[k] - (c.fish[k] || 0);
    const put = Math.min(room, left);
    c.fish[k] = (c.fish[k] || 0) + put;
    left -= put;
  }
  const done = n - left;
  T.fishTotal += done;
  T.water = true;
  return done;
}
function stockAnimals(n) {
  const cells = T.cells.filter((c) => c.treesMax > 0 || c.berryCap > 2);
  if (!cells.length) return 0;
  let left = n;
  for (let i = 0; i < cells.length && left > 0; i++) {
    const c = pick(cells);
    const keys = Object.keys(c.animalCap);
    if (!keys.length) continue;
    const k = pick(keys);
    const room = c.animalCap[k] - (c.animals[k] || 0);
    const put = Math.min(room, left);
    c.animals[k] = (c.animals[k] || 0) + put;
    left -= put;
  }
  const done = n - left;
  T.animalTotal += done;
  return done;
}
function cellAnimalCap(c, k) {
  const baseCap =
    (c.animalCap && c.animalCap[k]) || (ANIMALS[k] ? ANIMALS[k].cap : 20);
  if (c.treesMax > 0) {
    const forestRatio = clamp((c.trees || 0) / c.treesMax, 0, 1.25);
    return baseCap * (0.25 + 0.75 * forestRatio);
  }
  return baseCap;
}

function regenCell(c, season) {
  const sMult = ([1.2, 1.3, 1.0, 0.5][season] || 1) / 4;
  if (c.treesMax > 0 && c.trees > 0)
    c.trees = Math.min(c.treesMax, c.trees + c.treesMax * 0.007 * sMult);
  for (const k in c.animals) {
    const a = ANIMALS[k];
    if (!a) {
      delete c.animals[k];
      continue;
    }
    const cap = cellAnimalCap(c, k);
    let v = c.animals[k];
    if (v >= 1) {
      if (v <= cap) {
        const repro = v >= 2 ? 0.9 : 1;
        v = Math.min(cap, v * (1 + a.regen * repro * sMult));
      } else {
        v = Math.max(cap, v - Math.max(0.25, (v - cap) * 0.25 * sMult));
      }
    } else if (v > 0) {
      v = Math.max(0, v - 0.25 * sMult);
    }
    c.animals[k] = v;
  }
  const ft = fishTable();
  for (const k in c.fish) {
    const cap = c.fishCap[k] || (ft[k] ? ft[k].cap : 100),
      f = ft[k] || FISH[k];
    if (!f) continue;
    let v = c.fish[k];
    if (v >= 1) {
      v = Math.min(cap, v * (1 + f.regen * sMult));
    } else if (v > 0) {
      v = Math.max(0, v - 0.2 * sMult);
    }
    c.fish[k] = v;
  }
}

function mapSeason(s) {
  S.map.tiles.forEach((c) => regenCell(c, s));
  S.lands.forEach((c) => regenCell(c, s));
  rebuildTerritory();
}

function mapWarnings() {
  if (T.trees < 40 && !S.flags.warnWood) {
    S.flags.warnWood = 1;
    log(
      "people",
      "🪓",
      "<b class='warn'>Лес редеет.</b> Без лесопосадок древесина закончится — сократите вырубку или высаживайте новые деревья.",
    );
  }
  if (T.trees > 200) S.flags.warnWood = 0;
  if (T.animalTotal < 12 && !S.flags.warnBeast) {
    S.flags.warnBeast = 1;
    log(
      "people",
      "🦌",
      "<b class='warn'>Дичи всё меньше.</b> Угодья пустеют — охота почти не кормит. Нужны загоны и разведение.",
    );
  }
  if (T.animalTotal > 45) S.flags.warnBeast = 0;
  if (T.water && T.fishTotal < 25 && !S.flags.warnFish) {
    S.flags.warnFish = 1;
    log(
      "people",
      "🐟",
      "<b class='warn'>Рыба на исходе.</b> Водоёмы пустеют — пора разводить рыбу в прудах.",
    );
  }
  if (T.fishTotal > 70) S.flags.warnFish = 0;
  D.map = 1;
  D.settle = 1;
}

function tileAt(x, y) {
  const m = S.map;
  if (x < 0 || y < 0 || x >= m.size || y >= m.size) return null;
  return m.tiles[y * m.size + x];
}
function pickTribeSpot(minDist) {
  const m = S.map,
    cands = [];
  const freeFromEnts = (x, y, gap) =>
    !S.world.ents.some(
      (e) => Math.abs(e.mx - x) < gap && Math.abs(e.my - y) < gap,
    );
  for (let i = 0; i < 400; i++) {
    const x = irnd(m.size),
      y = irnd(m.size),
      t = tileAt(x, y);
    if (!t || t.water || t.owned) continue;
    const d = Math.max(Math.abs(x - m.cx), Math.abs(y - m.cy));
    if (d < minDist) continue;
    if (!freeFromEnts(x, y, 2)) continue;
    cands.push({ x, y, t });
    if (cands.length > 40) break;
  }
  if (cands.length) return pick(cands);
  const scan = (reqDist, gap) => {
    const res = [];
    for (let i = 0; i < m.tiles.length; i++) {
      const t = m.tiles[i];
      if (!t || t.water || t.owned) continue;
      const d = Math.max(Math.abs(t.x - m.cx), Math.abs(t.y - m.cy));
      if (d < reqDist) continue;
      if (!freeFromEnts(t.x, t.y, gap)) continue;
      res.push({ x: t.x, y: t.y, t });
    }
    return res.length ? pick(res) : null;
  };
  return scan(minDist, 2) || scan(2, 2) || scan(1, 1);
}
function biomeOf(x, y, r) {
  const b = { trees: 0, animals: 0, fish: 0, water: false, berry: 0 };
  for (let yy = y - r; yy <= y + r; yy++)
    for (let xx = x - r; xx <= x + r; xx++) {
      const t = tileAt(xx, yy);
      if (!t) continue;
      b.trees += t.trees;
      b.animals += animalSum(t);
      b.fish += fishSum(t);
      b.berry += t.berryCap;
      if (t.water) b.water = true;
    }
  return b;
}

// Поиск племён и зон влияния по координатам карты

const entClaimRadius = (e) => 1 + Math.min(3, e ? e.stage : 0);

function entAtTile(x, y, includeInfluence = false) {
  if (!S || !S.world || !Array.isArray(S.world.ents)) return null;
  const exact = S.world.ents.find((e) => e.mx === x && e.my === y);
  if (exact) return exact;
  if (!includeInfluence) return null;
  let best = null,
    bestD = Infinity;
  S.world.ents.forEach((e) => {
    if (e.status === "wild") return; // неизвестные не раскрывают зону вокруг себя
    const dx = Math.abs(e.mx - x),
      dy = Math.abs(e.my - y);
    if (dx <= 1 && dy <= 1) {
      const d = dx * dx + dy * dy;
      if (d < bestD) {
        best = e;
        bestD = d;
      }
    }
  });
  return best;
}

function nearestEntToTile(x, y, onlyWild = false) {
  if (!S || !S.world || !Array.isArray(S.world.ents)) return null;
  let best = null,
    bestD = Infinity;
  S.world.ents.forEach((e) => {
    if (onlyWild && e.status !== "wild") return;
    const d = Math.hypot(e.mx - x, e.my - y);
    if (d < bestD) {
      best = e;
      bestD = d;
    }
  });
  return best;
}

/* === БЕЗОПАСНЫЙ ЭКСПОРТ ДЛЯ VITEST (в браузере module не определён, блок пропускается) === */
/* === НЕ УДАЛЯТЬ, НУЖНО ДЛЯ ТЕСТИРОВАНИЯ === */
if (typeof module !== "undefined" && module.exports) {
  // T — let в этом модуле; без accessor соседние require() её не видели бы.
  Object.defineProperty(globalThis, "T", {
    get() {
      return T;
    },
    set(v) {
      T = v;
    },
    configurable: true,
    enumerable: true,
  });
  Object.assign(globalThis, {
    mulberry,
    entClaimRadius,
    entAtTile,
    nearestEntToTile,
    noiseGrid,
    emptyCell,
    makeTile,
    genMap,
    claimRadius,
    claimTerritory,
    absorbMap,
    territoryCells,
    rebuildTerritory,
    rebuildReachability,
    getReachability,
    entAccess,
    bestBridgeSpotFor,
    pathToEnt,
    BRIDGE_COSTS,
    canBuildBridgeAt,
    buildTileBridge,
    destroyTileBridge,
    aiFindBridgeSpot,
    takeTrees,
    takeMin,
    takeFlora,
    floraSeasonTick,
    pickWeighted,
    huntOnce,
    fishOnce,
    plantTrees,
    stockFish,
    stockAnimals,
    regenCell,
    tileAt,
    pickTribeSpot,
    biomeOf,
    animalSum,
    fishSum,
    cellAnimalCap,
    mapSeason,
    mapWarnings,
    fishTable,
    mapSize,
    mapScaleLabel,
  });
  module.exports = {
    mulberry,
    entClaimRadius,
    entAtTile,
    nearestEntToTile,
    noiseGrid,
    emptyCell,
    makeTile,
    genMap,
    claimRadius,
    claimTerritory,
    absorbMap,
    territoryCells,
    rebuildTerritory,
    rebuildReachability,
    getReachability,
    entAccess,
    bestBridgeSpotFor,
    pathToEnt,
    BRIDGE_COSTS,
    canBuildBridgeAt,
    buildTileBridge,
    destroyTileBridge,
    aiFindBridgeSpot,
    takeTrees,
    takeMin,
    takeFlora,
    floraSeasonTick,
    pickWeighted,
    huntOnce,
    fishOnce,
    plantTrees,
    stockFish,
    stockAnimals,
    regenCell,
    tileAt,
    pickTribeSpot,
    biomeOf,
    animalSum,
    fishSum,
    cellAnimalCap,
    mapSeason,
    mapWarnings,
    fishTable,
    mapSize,
    mapScaleLabel,
    get T() {
      return T;
    },
    set T(v) {
      T = v;
    },
  };
}
