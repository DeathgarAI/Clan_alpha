/* esm_metrics.mjs — съём актуальных метрик кодовой базы Clan_alpha
 * для оценки переезда на ES-модули (раздел 2.1 и очередь работ плана).
 *
 * Что считает:
 *  - LOC и список файлов js/;
 *  - имена из shim-блоков (module.exports / Object.assign(globalThis,…));
 *  - граф «файл → какие чужие экспорты использует» (будущие import);
 *  - циклы (Tarjan SCC) и двусторонние циклы;
 *  - typeof X === "function", вызовы stock(), голые присвоения S/T;
 *  - порядок <script> в index.html и require в test/setup.js;
 *  - масштаб переработки тестов (число внешних имён на файл);
 *  - Node-скрипты с CommonJS и использование zod.
 *
 * Выход: JSON в esm_metrics.json + человекочитаемая сводка в stdout.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Корень репозитория — родитель каталога scripts/
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const JS = path.join(ROOT, "js");
const OUT = path.join(ROOT, "scripts", "esm_metrics.json");

const read = (p) => fs.readFileSync(p, "utf8");

/* ---------- 1. Файлы ---------- */
const jsFiles = fs.readdirSync(JS).filter((f) => f.endsWith(".js")).sort();

/* ---------- 2. Разделение кода и shim-блока ---------- */
function splitShim(src) {
  // Shim-блок начинается с `if (typeof module` и идёт до конца файла.
  const idx = src.indexOf("if (typeof module");
  if (idx === -1) return { code: src, shim: "" };
  return { code: src.slice(0, idx), shim: src.slice(idx) };
}

/* Извлечение имён из shim: плоские списки { a, b, c } (иногда с комментариями) */
function extractExportNames(shim) {
  const names = new Set();
  const re = /\{([^{}]*)\}/g;
  let m;
  while ((m = re.exec(shim))) {
    for (const part of m[1].split(",")) {
      let t = part.split(":")[0].trim().split("//")[0].trim();
      if (/^[A-Za-z_$][\w$]*$/.test(t)) names.add(t);
    }
  }
  return [...names];
}

/* ---------- 3. Чистка комментариев и строк ---------- */
function stripCode(src) {
  let out = "";
  let i = 0;
  const n = src.length;
  let state = "code";
  while (i < n) {
    const c = src[i];
    const d = src[i + 1];
    if (state === "code") {
      if (c === "/" && d === "/") { state = "line"; out += "  "; i += 2; continue; }
      if (c === "/" && d === "*") { state = "block"; out += "  "; i += 2; continue; }
      if (c === "'") { state = "s1"; out += " "; i++; continue; }
      if (c === '"') { state = "s2"; out += " "; i++; continue; }
      if (c === "`") { state = "bt"; out += " "; i++; continue; }
      out += c; i++; continue;
    }
    if (state === "line") {
      if (c === "\n") { state = "code"; out += "\n"; } else out += " ";
      i++; continue;
    }
    if (state === "block") {
      if (c === "*" && d === "/") { state = "code"; out += "  "; i += 2; continue; }
      if (c === "\n") out += "\n"; else out += " ";
      i++; continue;
    }
    // строки
    const q = state === "s1" ? "'" : state === "s2" ? '"' : "`";
    if (c === "\\") { out += "  "; i += 2; continue; }
    if (c === q) { state = "code"; out += " "; i++; continue; }
    if (state !== "bt" && c === "\n") { state = "code"; out += "\n"; i++; continue; } // незакрытая строка-кавычка из регекса — восстанавливаемся
    out += c === "\n" ? "\n" : " ";
    i++;
  }
  return out;
}

/* ---------- 4. Определённые в файле имена (СТРОГО верхний уровень, колоночный якорь) ---------- */
function topLevelNames(code) {
  const names = new Set();
  // верхний уровень классических скриптов = колонка 0 (вложенный код с отступом)
  const reFn = /^(?:export\s+)?(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)/gm;
  const reVar = /^(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)/gm;
  let m;
  while ((m = reFn.exec(code))) names.add(m[1]);
  while ((m = reVar.exec(code))) names.add(m[1]);
  return names;
}

/* ---------- 5. Сбор данных по файлам ---------- */
const perFile = {};
const exportsMap = {}; // file -> [names]
const defsMap = {};    // file -> Set(имена, определённые локально)
for (const f of jsFiles) {
  const src = read(path.join(JS, f));
  const { code, shim } = splitShim(src);
  const stripped = stripCode(code);
  const names = extractExportNames(shim);
  exportsMap[f] = names;
  defsMap[f] = topLevelNames(code);
  perFile[f] = {
    loc: src.split("\n").length,
    codeLoc: stripped.split("\n").filter((l) => l.trim()).length,
    exported: names.length,
    definedLocally: defsMap[f].size,
    hasShim: shim.length > 0,
  };
}

/* Владелец имени (без дубликатов) */
const owner = {};
const dupes = {};
for (const f of jsFiles)
  for (const n of exportsMap[f]) {
    if (owner[n] && owner[n] !== f) (dupes[n] ??= new Set([owner[n]])).add(f);
    else if (!owner[n]) owner[n] = f;
  }
for (const n in dupes) dupes[n] = [...dupes[n], owner[n]]; // все владельцы
const uniqueExports = Object.keys(owner).length;

/* ---------- 6. Граф зависимостей ---------- */
/* Токенизация: слово -> число вхождений (без обращений через точку) */
function wordCounts(stripped) {
  const m = new Map();
  const re = /[A-Za-z_$][\w$]*/g;
  let mm;
  while ((mm = re.exec(stripped))) {
    const before = stripped[mm.index - 1];
    if (before === ".") continue; // свойство объекта — не ссылка на глобал
    m.set(mm[0], (m.get(mm[0]) || 0) + 1);
  }
  return m;
}
const graph = {}; // file -> { depFile: { names, refs } }
let totalImportNames = 0;
for (const f of jsFiles) {
  const src = read(path.join(JS, f));
  const { code } = splitShim(src);
  const words = wordCounts(stripCode(code));
  graph[f] = {};
  for (const n in owner) {
    const g = owner[n];
    if (g === f) continue;
    if (defsMap[f].has(n)) continue; // локально переопределено
    const c = words.get(n) || 0;
    if (c > 0) {
      (graph[f][g] ??= { names: [], refs: 0 });
      graph[f][g].names.push(n);
      graph[f][g].refs += c;
    }
  }
  for (const g in graph[f]) totalImportNames += graph[f][g].names.length;
}

/* ---------- 6b. Имена, используемые межфайлами, но НЕ в shim-списках ----------
 * При конверсии в ESM таким именам понадобятся НОВЫЕ экспорты — это
 * скрытые рёбра графа (могут добавлять циклы). */
const newExportNeeds = {}; // "file-owner" -> [names]
const hiddenNameConsumers = {}; // "owner/name" -> число файлов-потребителей
const graphFull = {}; // расширенный граф: shim-экспорты + скрытые имена
for (const f of jsFiles) graphFull[f] = {};
for (const f of jsFiles) {
  const src = read(path.join(JS, f));
  const { code } = splitShim(src);
  const words = wordCounts(stripCode(code));
  for (const g of jsFiles) {
    if (g === f) continue;
    for (const n of defsMap[g]) {
      if (exportsMap[g].includes(n)) continue; // уже в shim — учтено в graph
      if (defsMap[f].has(n)) continue;         // локально переопределено
      if ((words.get(n) || 0) > 0) {
        (newExportNeeds[g] ??= []).push(n);
        (graphFull[f][g] ??= new Set()).add(n);
        hiddenNameConsumers[`${g.replace(/\.js$/, "")}/${n}`] =
          (hiddenNameConsumers[`${g.replace(/\.js$/, "")}/${n}`] || 0) + 1;
      }
    }
  }
}
for (const g in newExportNeeds) newExportNeeds[g] = [...new Set(newExportNeeds[g])].sort();
const hiddenEdges = {};
for (const f in graphFull) {
  for (const g in graphFull[f]) hiddenEdges[`${f}→${g}`] = graphFull[f][g].size;
}

/* ---------- 6c. Побочные эффекты уровня модуля (код при import) ---------- */
const moduleSideEffects = {};
const KW = new Set(["function", "if", "for", "while", "switch", "return", "typeof", "await", "else", "do", "try", "catch"]);
for (const f of jsFiles) {
  const src = read(path.join(JS, f));
  const { code } = splitShim(src);
  const stripped = stripCode(code);
  const calls = [];
  for (const line of stripped.split("\n")) {
    if (!/^[A-Za-z_$]/.test(line)) continue; // только колонка 0 = верхний уровень
    const t = line.trim();
    const m = t.match(/^([A-Za-z_$][\w$.]*)\s*\(/);
    if (m && !KW.has(m[1].split(".")[0]) && !/^(?:const|let|var|class|function)\b/.test(t)) calls.push(m[1]);
  }
  if (calls.length) moduleSideEffects[f] = [...new Set(calls)].sort();
}

/* Циклы по РАСШИРЕННОМУ графу (shim + скрытые имена) */
const idxF = {}, lowF = {}, onStkF = {}, stkF = [];
let counterF = 0;
const sccsFull = [];
function strongFull(v) {
  idxF[v] = lowF[v] = counterF++;
  stkF.push(v); onStkF[v] = true;
  for (const w in graphFull[v]) {
    if (!(w in idxF)) { strongFull(w); lowF[v] = Math.min(lowF[v], lowF[w]); }
    else if (onStkF[w]) lowF[v] = Math.min(lowF[v], idxF[w]);
  }
  if (lowF[v] === idxF[v]) {
    const comp = [];
    let w;
    do { w = stkF.pop(); onStkF[w] = false; comp.push(w); } while (w !== v);
    if (comp.length > 1) sccsFull.push(comp.sort());
  }
}
for (const v of jsFiles) if (!(v in idxF)) strongFull(v);

/* ---------- 7. Циклы: Tarjan SCC (по shim-экспортам) ---------- */
const idx = {}, low = {}, onStk = {}, stk = [];
let counter = 0;
const sccs = [];
function strong(v) {
  const nodes = jsFiles;
  idx[v] = low[v] = counter++;
  stk.push(v); onStk[v] = true;
  for (const w in graph[v]) {
    if (!(w in idx)) { strong(w); low[v] = Math.min(low[v], low[w]); }
    else if (onStk[w]) low[v] = Math.min(low[v], idx[w]);
  }
  if (low[v] === idx[v]) {
    const comp = [];
    let w;
    do { w = stk.pop(); onStk[w] = false; comp.push(w); } while (w !== v);
    if (comp.length > 1) sccs.push(comp.sort());
  }
}
for (const v of jsFiles) if (!(v in idx)) strong(v);
const twoCycles = [];
for (const f of jsFiles)
  for (const g in graph[f])
    if (graph[g] && graph[g][f] && f < g) twoCycles.push([f, g]);

/* ---------- 8. Прочие метрики по коду ---------- */
let typeofFn = 0, stockCalls = 0;
const sAssigns = {}, tAssigns = {}, globalThisRefs = {};
for (const f of jsFiles) {
  const src = read(path.join(JS, f));
  const { code } = splitShim(src);
  const stripped = stripCode(code);
  // typeof-проверки считаем по сырому коду: литерал "function" — это строка
  typeofFn += (code.match(/typeof\s+[\w$]+\s*===?\s*["']function["']/g) || []).length;
  stockCalls += (stripped.match(/(?<![\w$.])stock\s*\(/g) || []).length;
  sAssigns[f] = (stripped.match(/(?<![\w$.])S\s*=(?!=)/g) || []).length;
  tAssigns[f] = (stripped.match(/(?<![\w$.])T\s*=(?!=)/g) || []).length;
  const gt = code.match(/globalThis\s*[.[]/g) || [];
  if (gt.length) globalThisRefs[f] = gt.length;
}

/* ---------- 9. index.html / test/setup.js порядок ---------- */
const html = read(path.join(ROOT, "index.html"));
const scriptOrder = [...html.matchAll(/<script[^>]*src="([^"]+)"/g)].map((m) => m[1]);
const setup = read(path.join(ROOT, "test", "setup.js"));
const setupRequires = [...setup.matchAll(/require\(["']([^"']+)["']\)/g)].map((m) => m[1]);

/* ---------- 10. Тесты: масштаб переработки ---------- */
const testDir = path.join(ROOT, "test");
const testFiles = fs.readdirSync(testDir).filter((f) => /\.(js|mjs)$/.test(f));
const testsInfo = [];
for (const f of testFiles) {
  const src = read(path.join(testDir, f));
  const stripped = stripCode(src);
  const words = wordCounts(stripped);
  const mods = new Set();
  let refs = 0;
  for (const n in owner) {
    const c = words.get(n) || 0;
    if (c > 0) { mods.add(owner[n]); refs += c; }
  }
  testsInfo.push({
    file: f,
    gameModules: mods.size,
    gameRefs: refs,
    globalThis: (stripped.match(/globalThis\s*\./g) || []).length,
    requires: (src.match(/require\(/g) || []).length,
    imports: (src.match(/^\s*import\s/m) ? 1 : 0),
  });
}
testsInfo.sort((a, b) => b.gameRefs - a.gameRefs);
const totalTestRefs = testsInfo.reduce((s, t) => s + t.gameRefs, 0);

/* ---------- 11. Node-скрипты и zod ---------- */
const rootScripts = ["browser_check.js", "debug_balance.js", "diag_science.cjs"];
const rootInfo = {};
for (const f of rootScripts) {
  try {
    const src = read(path.join(ROOT, f));
    rootInfo[f] = {
      loc: src.split("\n").length,
      require: /require\(/.test(src),
      moduleExports: /module\.exports/.test(src),
      dirname: /__dirname/.test(src),
    };
  } catch { rootInfo[f] = null; }
}
let zodUsage = [];
for (const dir of [JS, testDir]) {
  for (const f of fs.readdirSync(dir)) {
    if (!/\.(js|mjs|cjs)$/.test(f)) continue;
    if (/(["'])zod\1/.test(read(path.join(dir, f)))) zodUsage.push(path.basename(dir) + "/" + f);
  }
}
for (const f of ["browser_check.js", "debug_balance.js", "diag_science.cjs"]) {
  try { if (/(["'])zod\1/.test(read(path.join(ROOT, f)))) zodUsage.push(f); } catch {}
}

/* ---------- 12. desktop/ ---------- */
let desktop = [];
try {
  desktop = fs.readdirSync(path.join(ROOT, "desktop"));
} catch {}

/* ---------- 13. Сводка ---------- */
const totalLoc = jsFiles.reduce((s, f) => s + perFile[f].loc, 0);
const rankedLoc = jsFiles.map((f) => ({ f, loc: perFile[f].loc })).sort((a, b) => b.loc - a.loc);
const importers = jsFiles
  .map((f) => ({ f, imports: Object.values(graph[f]).reduce((s, d) => s + d.names.length, 0) }))
  .sort((a, b) => b.imports - a.imports);
const exporters = jsFiles
  .map((f) => ({ f, exported: exportsMap[f].length, usedBy: jsFiles.filter((g) => graph[g][f]).length }))
  .sort((a, b) => b.exported - a.exported);

const result = {
  date: new Date().toISOString().slice(0, 10),
  jsFiles: jsFiles.length,
  totalLoc,
  exportedNamesUnique: uniqueExports,
  exportedNamesTotal: jsFiles.reduce((s, f) => s + exportsMap[f].length, 0),
  duplicateExportNames: dupes,
  futureImportStatements: totalImportNames,
  newExportNeeds,
  hiddenEdgeCount: Object.keys(hiddenEdges).length,
  hiddenEdges,
  hiddenNameConsumers,
  moduleSideEffects,
  sccCyclesFull: sccsFull,
  typeofFunctionChecks: typeofFn,
  stockCalls,
  bareSAssignments: Object.fromEntries(Object.entries(sAssigns).filter(([, v]) => v > 0)),
  bareTAssignments: Object.fromEntries(Object.entries(tAssigns).filter(([, v]) => v > 0)),
  globalThisRefsInCode: globalThisRefs,
  sccCycles: sccs,
  twoCycles,
  graph,
  perFile,
  scriptOrder,
  setupRequires,
  tests: { files: testFiles.length, totalTestRefs, testsInfo },
  rootScripts: rootInfo,
  zodUsage,
  desktopFiles: desktop,
  rankedLoc,
  importers,
  exporters,
};

fs.writeFileSync(OUT, JSON.stringify(result, null, 1));

/* Печать краткой сводки */
console.log("=== СВОДКА METRICS ===");
console.log(`Файлов js/: ${jsFiles.length}, всего строк: ${totalLoc}`);
console.log(`Уникальных экспортируемых имён: ${uniqueExports} (всего в shim-списках: ${result.exportedNamesTotal})`);
console.log(`Дубликаты имён: ${Object.keys(dupes).length ? JSON.stringify(dupes) : "нет"}`);
console.log(`Будущих строк-имён в import: ${totalImportNames}`);
console.log(`typeof X === "function": ${typeofFn}; вызовов stock(): ${stockCalls}`);
console.log(`Голые присвоения S = …: ${JSON.stringify(result.bareSAssignments)}`);
console.log(`Голые присвоения T = …: ${JSON.stringify(result.bareTAssignments)}`);
console.log(`globalThis в коде (вне shim): ${JSON.stringify(globalThisRefs, null, 0)}`);
console.log(`\nSCC-циклы (size>1): ${sccs.length}`);
sccs.forEach((c) => console.log("  -", c.join(" ↔ ")));
console.log(`Двусторонние циклы: ${twoCycles.length}`);
twoCycles.forEach(([a, b]) => console.log("  -", a, "↔", b));
console.log(`\nСкрытые рёбра (имя вне shim, нужно НОВОЕ имя экспорта): ${Object.keys(hiddenEdges).length}`);
const hiddenByOwner = {};
for (const g in newExportNeeds) hiddenByOwner[g] = newExportNeeds[g].length;
console.log(`Новые экспорты по файлам-владельцам: ${JSON.stringify(hiddenByOwner)}`);
const topHidden = Object.entries(hiddenNameConsumers).sort((a, b) => b[1] - a[1]).slice(0, 25);
console.log(`Топ скрытых имён по числу файлов-потребителей:`);
topHidden.forEach(([k, v]) => console.log(`  ${String(v).padStart(2)} файлов  ${k}`));
console.log(`\nПобочные вызовы уровня модуля (исполняются при import):`);
for (const f in moduleSideEffects) console.log(`  ${f}: ${moduleSideEffects[f].join(", ")}`);
console.log(`\nSCC-циклы по РАСШИРЕННОМУ графу: ${sccsFull.length}`);
sccsFull.forEach((c) => console.log("  -", c.join(" ↔ ")));;
console.log(`\nТоп по LOC:`);
rankedLoc.slice(0, 12).forEach((x) => console.log(`  ${String(x.loc).padStart(5)}  ${x.f}`));
console.log(`\nТоп импортёров (сколько чужих имён придётся импортировать):`);
importers.slice(0, 12).forEach((x) => console.log(`  ${String(x.imports).padStart(4)}  ${x.f}`));
console.log(`\nТоп экспортёров (имён / потребителей):`);
exporters.slice(0, 12).forEach((x) => console.log(`  ${String(x.exported).padStart(4)} имён, ${String(x.usedBy).padStart(2)} потр.  ${x.f}`));
console.log(`\n<script> в index.html: ${scriptOrder.length}`);
console.log(scriptOrder.join("  →  "));
console.log(`\nrequire в test/setup.js (${setupRequires.length}):`);
console.log(setupRequires.join("  →  "));
console.log(`\nТесты: ${testFiles.length} файлов, суммарно ссылок на игровые имена: ${totalTestRefs}`);
console.log("Топ-8 по числу ссылок:");
testsInfo.slice(0, 8).forEach((t) => console.log(`  ${String(t.gameRefs).padStart(5)} ссылок, ${String(t.gameModules).padStart(2)} модулей  ${t.file}`));
console.log(`\nNode-скрипты: ${JSON.stringify(rootInfo)}`);
console.log(`zod используется в: ${JSON.stringify(zodUsage)}`);
console.log(`desktop/: ${JSON.stringify(desktop)}`);
console.log(`\nJSON: ${OUT}`);
