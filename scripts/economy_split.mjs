/* economy_split.mjs — распил js/economy.js на домены js/economy/* (план
 * «Переезд на ES», раздел 5.1, задача № 4 очереди работ).
 *
 * Механика (та же философия, что у esm_convert.mjs):
 *  - код переносится дословно (срезы по границам узлов AST, байт-в-байт),
 *    без переименований и правок логики;
 *  - комментарии/блочные баннеры между определениями едут вместе со
 *    следующим определением;
 *  - граф использования имён строится по AST (acorn) каждого блока:
 *    идентификаторы за вычетом локальных биндингов;
 *  - импорты внешних имён берутся из текущего import-блока economy.js,
 *    внутридоменные (имена из самого economy.js) — из карты ASSIGN;
 *  - наружу модуль экспортирует только имена, нужные другим доменам
 *    экономики или внешним импортёрам (js/, test/, scripts/, корень);
 *  - economy/index.js — сборка (re-export), пути импортёров переписываются
 *    с economy.js на economy/index.js.
 *
 * Запуск:
 *   node scripts/economy_split.mjs --analyze   // только отчёт
 *   node scripts/economy_split.mjs --write     // записать js/economy/*
 *                                             // + переписать импортёры,
 *                                             // УДАЛИТЬ js/economy.js
 */
import * as acorn from "acorn";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const MODE = process.argv[2] || "--analyze";
const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");

/* ---------- 1. Распределение функций по модулям (план 5.1) ---------- */
const ASSIGN = {
  // core.js — базовые операции и (позже) реестр тиков (раздел 4.2 плана)
  toolMult: "core", constructCoeff: "core", minerYields: "core",
  produce: "core", applySpoilage: "core", consume: "core",
  // craft.js
  craftSupportStats: "craft", leatherScraperChance: "craft", craftLeatherBatch: "craft",
  jobForRecipe: "craft", planCostCraft: "craft", planCraft: "craft", planMaxCraft: "craft",
  execCraftPlan: "craft", runAutoRecipe: "craft", autoCraftTick: "craft",
  autoToolTarget: "craft", canPayWithReserve: "craft", RAW_RESERVE_KEYS: "craft",
  // build.js
  buildSpeedNow: "build", applyBuildWork: "build", buildSubTick: "build",
  buildTick: "build", completeBuildHead: "build", moveBuildQueue: "build",
  autoHousingTick: "build",
  // upkeep.js
  getUpkeepYearRecipe: "upkeep", bldSeasonNeedActive: "upkeep", upkeepTick: "upkeep",
  repairAllBuildings: "upkeep", demolishRefund: "upkeep", maxDemolishCount: "upkeep",
  canDemolishBuilding: "upkeep", demolishBuilding: "upkeep", salvageExcessCount: "upkeep",
  canSalvageItem: "upkeep", salvageItem: "upkeep",
  // food.js
  estHuntYield: "food", estFishYield: "food", estJobFoodPerWorker: "food",
  pickBestFoodJob: "food", planNeedJobs: "food",
  farmerFertilizerReq: "food", farmerFertilizerShare: "food",
  // workers.js
  autoWorkersTick: "workers", enforceJobLocks: "workers", syncForeignDynJobs: "workers",
  // tools.js
  toolWearTick: "tools",
};
/* Тики экономики — в реестр (раздел 4.2 плана); их экспортируем всегда,
 * даже если прямой внешний импорт пропадёт после перевода симуляции
 * на реестр. */
const TICK_NAMES = new Set([
  "autoWorkersTick", "upkeepTick", "produce", "consume",
  "autoCraftTick", "buildTick", "autoHousingTick", "buildSubTick",
]);

/* ---------- 2. Разбор economy.js ---------- */
const SRC = read("js/economy.js");
const ast = acorn.parse(SRC, { ecmaVersion: "latest", sourceType: "module" });

const externalImports = new Map(); // имя -> спецификатор ("./data.js")
for (const n of ast.body) {
  if (n.type !== "ImportDeclaration") continue;
  for (const s of n.specifiers)
    if (s.type === "ImportSpecifier") externalImports.set(s.imported.name, n.source.value);
}

/* Чанки определений + межфайловый «интерстишл» (комментарии) едут с владельцем */
const chunks = [];
let prevEnd = 0;
for (const n of ast.body) {
  let name = null;
  if (n.type === "FunctionDeclaration" && n.id) name = n.id.name;
  else if (
    n.type === "VariableDeclaration" &&
    n.declarations.length === 1 &&
    n.declarations[0].id.type === "Identifier"
  ) name = n.declarations[0].id.name;
  if (!name || !ASSIGN[name]) continue;
  chunks.push({
    name,
    module: ASSIGN[name],
    node: n,
    prefix: SRC.slice(prevEnd, n.start), // комментарии над определением
    text: SRC.slice(n.start, n.end),
  });
  prevEnd = n.end;
}
const missing = Object.keys(ASSIGN).filter(
  (k) => !chunks.some((c) => c.name === k),
);
if (missing.length) throw new Error("Не найдены в AST: " + missing.join(", "));
const definedNames = new Set(chunks.map((c) => c.name));

/* ---------- 3. Использование имён в чанке (AST, минус биндинги) ---------- */
function collectIdentifiers(node, out, bindings) {
  if (!node || typeof node.type !== "string") return;
  switch (node.type) {
    case "Identifier":
      out.add(node.name);
      return;
    case "MemberExpression":
      collectIdentifiers(node.object, out, bindings);
      if (node.computed) collectIdentifiers(node.property, out, bindings);
      return;
    case "Property": // ObjectProperty / Property
      if (!node.computed) {
        if (node.shorthand) {
          // { S } — в паттерне биндинг, в литерале — использование.
          // Паттерны ниже не посещаем отдельно: биндинг-контекст даёт
          // ObjectPattern/ArrayPattern.
          out.add(node.key.name);
        }
      } else collectIdentifiers(node.key, out, bindings);
      if (node.value) collectIdentifiers(node.value, out, bindings);
      return;
    case "VariableDeclarator":
      collectPattern(node.id, bindings);
      if (node.init) collectIdentifiers(node.init, out, bindings);
      return;
    case "FunctionDeclaration":
    case "FunctionExpression":
    case "ArrowFunctionExpression":
      if (node.id) bindings.add(node.id.name);
      for (const p of node.params) collectPattern(p, bindings);
      collectIdentifiers(node.body, out, bindings);
      return;
    case "CatchClause":
      if (node.param) collectPattern(node.param, bindings);
      collectIdentifiers(node.body, out, bindings);
      return;
    default: {
      for (const key in node) {
        if (key === "start" || key === "end" || key === "loc" || key === "type") continue;
        const v = node[key];
        if (Array.isArray(v)) v.forEach((x) => collectIdentifiers(x, out, bindings));
        else if (v && typeof v === "object") collectIdentifiers(v, out, bindings);
      }
    }
  }
}
function collectPattern(pat, bindings) {
  if (!pat || typeof pat.type !== "string") return;
  switch (pat.type) {
    case "Identifier": bindings.add(pat.name); return;
    case "ObjectPattern":
      for (const p of pat.properties) collectPattern(p, bindings);
      return;
    case "Property":
      collectPattern(pat.value, bindings);
      return;
    case "ArrayPattern":
      pat.elements.forEach((e) => collectPattern(e, bindings));
      return;
    case "AssignmentPattern": collectPattern(pat.left, bindings); return;
    case "RestElement": collectPattern(pat.argument, bindings); return;
  }
}

/* ---------- 4. Внешние потребности: все импортёры economy.js ---------- */
function listFiles(dirs) {
  const out = [];
  for (const d of dirs) {
    const abs = path.join(ROOT, d);
    if (!fs.existsSync(abs)) continue;
    for (const f of fs.readdirSync(abs)) {
      if (!/\.(js|mjs)$/.test(f) || f === "economy.js") continue;
      out.push(path.join(d, f));
    }
  }
  return out;
}
const importers = listFiles(["js", "test", "scripts"]).concat(
  fs.readdirSync(ROOT).filter((f) => f.endsWith(".mjs")).map((f) => f),
);
const externalNeeds = new Set();
const econRe = /economy(\.index)?\.js/;
const addImportsOf = (node) => {
  if (!node || typeof node.type !== "string") return;
  /* и статические ImportDeclaration, и динамические import(...) с
   * деструктуризацией — например, корневой diag_science.mjs */
  if (node.type === "ImportDeclaration" && econRe.test(node.source.value)) {
    for (const s of node.specifiers)
      if (s.type === "ImportSpecifier") externalNeeds.add(s.imported.name);
  }
  if (
    (node.type === "ImportExpression" || node.type === "CallExpression") &&
    node.source && econRe.test(String(node.source.value))
  ) {
    for (const s of node.specifiers || [])
      if (s.type === "ImportSpecifier") externalNeeds.add(s.imported.name);
  }
  for (const key in node) {
    if (key === "start" || key === "end" || key === "loc" || key === "type") continue;
    const v = node[key];
    if (Array.isArray(v)) v.forEach(addImportsOf);
    else if (v && typeof v === "object" && typeof v.type === "string") addImportsOf(v);
  }
};
for (const rel of importers) {
  const src = read(rel);
  const fast = acorn.parse(src, { ecmaVersion: "latest", sourceType: "module" });
  addImportsOf(fast);
}

/* ---------- 5. Сводка по модулям ---------- */
const modules = {};
for (const c of chunks) {
  const m = (modules[c.module] = modules[c.module] || {
    name: c.module,
    chunks: [],
    extUse: new Set(),   // внешние имена (из import-блока economy.js)
    siblingUse: new Set(), // имена из самой экономики
    defined: [],
  });
  m.chunks.push(c);
  m.defined.push(c.name);
}
for (const m of Object.values(modules)) {
  for (const c of m.chunks) {
    const out = new Set();
    const bindings = new Set();
    const mini = acorn.parse(c.text, {
      ecmaVersion: "latest", sourceType: "module", allowReturnOutsideFunction: true,
    });
    collectIdentifiers(mini, out, bindings);
    for (const id of out) {
      if (bindings.has(id)) continue;
      if (definedNames.has(id) && !m.defined.includes(id)) m.siblingUse.add(id);
      else if (externalImports.has(id)) m.extUse.add(id);
    }
  }
}

/* Экспорт модуля: нужно снаружи (внешним импортёрам) или соседям; тики — всегда */
const exportsOf = (m) => {
  const need = new Set(m.defined.filter((n) => externalNeeds.has(n) || TICK_NAMES.has(n)));
  for (const other of Object.values(modules))
    if (other !== m)
      for (const n of other.siblingUse)
        if (m.defined.includes(n)) need.add(n);
  return [...need].sort();
};

/* ---------- 6. Отчёт ---------- */
if (MODE === "--analyze") {
  console.log("Внешние импортёры economy.js — имён:", externalNeeds.size);
  for (const m of Object.values(modules)) {
    console.log(`\n=== economy/${m.name}.js: ${m.defined.length} определений ===`);
    console.log("  определены:", m.defined.join(", "));
    console.log("  внешние импорты:", [...m.extUse].sort().join(", "));
    console.log("  из соседей:", [...m.siblingUse].sort().join(", ") || "—");
    console.log("  экспорт:", exportsOf(m).join(", "));
  }
  const allExports = Object.values(modules).flatMap((m) => exportsOf(m));
  const dup = allExports.filter((n, i) => allExports.indexOf(n) !== i);
  if (dup.length) throw new Error("Дубликат экспорта: " + dup.join(", "));
  process.exit(0);
}

/* ---------- 7. Генерация файлов ---------- */
const HEADER = {
  core: `/* economy/core.js — базовые операции экономики (план «Переезд на ES»,
 * 5.1, задача № 4): выделено из economy.js. Производство и потребление
 * (produce/consume/applySpoilage), общие коэффициенты (toolMult,
 * constructCoeff, minerYields). Сюда же планируется реестр сезонных
 * тиков (раздел 4.2 плана). */`,
  craft: `/* economy/craft.js — крафт (план «Переезд на ES», 5.1, задача № 4):
 * выделено из economy.js. Автокрафт (autoCraftTick, runAutoRecipe),
 * планирование партий (planCraft/planMaxCraft/execCraftPlan), резервы
 * сырья (RAW_RESERVE_KEYS, canPayWithReserve) и поддержка мастерской
 * (craftSupportStats). */`,
  build: `/* economy/build.js — стройка (план «Переезд на ES», 5.1, задача № 4):
 * выделено из economy.js. Скорость и работа (buildSpeedNow/
 * applyBuildWork), сезонный итог и подтики (buildTick/buildSubTick),
 * очередь (completeBuildHead/moveBuildQueue), автострой хижин
 * (autoHousingTick). */`,
  upkeep: `/* economy/upkeep.js — содержание построек (план «Переезд на ES», 5.1,
 * задача № 4): выделено из economy.js. Сезонное содержание
 * (upkeepTick/getUpkeepYearRecipe/bldSeasonNeedActive), ремонт
 * (repairAllBuildings), снос (demolish*) и утилизация излишков
 * (salvage*). */`,
  food: `/* economy/food.js — продовольствие (план «Переезд на ES», 5.1, задача № 4):
 * выделено из economy.js. Оценки добычи (estHuntYield/estFishYield/
 * estJobFoodPerWorker), выбор пищевых профессий (pickBestFoodJob,
 * planNeedJobs), удобрения (farmerFertilizer*). */`,
  workers: `/* economy/workers.js — автоматические назначения (план «Переезд на ES»,
 * 5.1, задача № 4): выделено из economy.js. Авторасстановка рабочих
 * (autoWorkersTick), блокировки профессий (enforceJobLocks), синхронизация
 * рабочих чужих родов (syncForeignDynJobs). */`,
  tools: `/* economy/tools.js — износ инструментов (план «Переезд на ES», 5.1,
 * задача № 4): выделено из economy.js. toolWearTick вызывается из
 * produce() при каждом сезоне добычи. */`,
};

/* Порядок внешних импортов — как в исходном economy.js (порядок первого
 * появления спецификатора) */
const EXT_ORDER = [...new Set(externalImports.values())];
const fmtImport = (names, spec) =>
  `import {\n  ${names.sort().join(", ")},\n} from "${spec}";\n`;

for (const m of Object.values(modules)) {
  const groups = new Map(); // спецификатор -> имена
  for (const n of m.extUse) {
    const spec = externalImports.get(n);
    const fixed = spec.replace(/^\.\//, "../"); // углубились на уровень
    if (!groups.has(fixed)) groups.set(fixed, []);
    groups.get(fixed).push(n);
  }
  const sib = new Map();
  for (const n of m.siblingUse) {
    const spec = `./${modules[ASSIGN[n]].name}.js`;
    if (!sib.has(spec)) sib.set(spec, []);
    sib.get(spec).push(n);
  }
  const sortedGroups = [...groups.entries()].sort(
    (a, b) => EXT_ORDER.indexOf(a[0]) - EXT_ORDER.indexOf(b[0]),
  );
  const body = m.chunks.map((c) => cleanPrefix(c.prefix) + c.text).join("\n\n");
  const out =
    `"use strict";\n` +
    HEADER[m.name] + "\n" +
    sortedGroups.map(([spec, names]) => fmtImport(names, spec)).join("") +
    (sib.size ? "\n" : "") +
    [...sib.entries()].map(([spec, names]) => fmtImport(names, spec)).join("") +
    `\n${body}\nexport {\n  ${exportsOf(m).join(", ")},\n};\n`;
  fs.writeFileSync(path.join(ROOT, "js/economy", m.name + ".js"), out);
  console.log(
    `economy/${m.name}.js: ${m.chunks.length} определений, ` +
      `${exportsOf(m).length} экспортов, ${out.split("\n").length} строк`,
  );
}

function cleanPrefix(prefix) {
  /* С чанком едут ТОЛЬКО смежные комментарии (док-блоки/баннеры) — всё,
   * что стоит выше последней некомментарной строки (в т.ч. шапка
   * "use strict" и import-блок первого чанка), остаётся в источнике. */
  const lines = prefix.split("\n");
  const isComment = (l) =>
    l.trim() === "" ||
    l.trim().startsWith("//") ||
    l.trim().startsWith("/*") ||
    l.trim().startsWith("*");
  let last = -1;
  for (let i = 0; i < lines.length; i++)
    if (!isComment(lines[i])) last = i;
  const kept = lines.slice(last + 1);
  while (kept.length && kept[0].trim() === "") kept.shift();
  const cleaned = kept.join("\n");
  return cleaned ? cleaned + "\n" : "";
}

/* ---------- 8. economy/index.js — сборка ---------- */
const indexOut = Object.values(modules)
  .map((m) => {
    const names = exportsOf(m).filter((n) => externalNeeds.has(n) || TICK_NAMES.has(n));
    return names.length
      ? `export {\n  ${names.join(", ")},\n} from "./${m.name}.js";\n`
      : "";
  })
  .filter(Boolean)
  .join("");
const indexHeader = `/* economy/index.js — сборка экономики (план «Переезд на ES», раздел 3):
 * единая точка импорта для остальных модулей игры. Домены описаны в 5.1.
 * Порядок сезонных тиков регистрируется здесь же (раздел 4.2 плана,
 * реестр в economy/core.js). */
`;
fs.writeFileSync(
  path.join(ROOT, "js/economy/index.js"),
  indexHeader + indexOut,
);
console.log("economy/index.js записан");

/* ---------- 9. Переписать пути у импортёров ---------- */
let rewritten = 0;
for (const rel of importers) {
  const p = path.join(ROOT, rel);
  const src = fs.readFileSync(p, "utf8");
  const next = src
    .replace(/from "(\.\.?\/(?:js\/)?economy)\.js"/g, 'from "$1/index.js"')
    .replace(/import\("(\.\.?\/(?:js\/)?economy)\.js"\)/g, 'import("$1/index.js")');
  if (next !== src) {
    fs.writeFileSync(p, next);
    rewritten++;
    console.log("переписан:", rel);
  }
}
console.log("Импортёров переписано:", rewritten);

/* ---------- 10. Удалить старый файл ---------- */
fs.unlinkSync(path.join(ROOT, "js/economy.js"));
console.log("js/economy.js удалён");
