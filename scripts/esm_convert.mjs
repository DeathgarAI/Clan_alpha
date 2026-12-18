/* esm_convert.mjs — конвертер Clan_alpha из классических скриптов в ES-модули.
 *
 * Реализация пункта 7.2 плана «План переезда на ES.md». Правила:
 *  - граф имён строится по фактическому использованию (AST, acorn),
 *    shim-списки — только подсказка (раздел 16.3 плана);
 *  - не переименовывает функции и не переносит код между файлами;
 *  - удаляет shim-блоки (if (typeof module…) { Object.assign(globalThis…) … });
 *  - присвоения S/T/tutIndex вне владельца перевозит на setS/setT/setTutIndex;
 *  - тесты: прямые импорты, vi.mock для модулей, которые в тестах не грузятся.
 *
 * Запуск (по порядку):
 *   node scripts/esm_convert.mjs --analyze   // напечатать граф, ничего не менять
 *   node scripts/esm_convert.mjs --game     // конвертировать js/*.js
 *   node scripts/esm_convert.mjs --tests    // тесты + стабы (нужен test/helpers.js)
 */
import * as acorn from "acorn";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const JS = path.join(ROOT, "js");
const TEST = path.join(ROOT, "test");
const MODE = process.argv[2] || "--analyze";
const read = (p) => fs.readFileSync(p, "utf8");

/* ---------- 0. Константы ---------- */

/* Модули, которые test/setup.js исторически НЕ грузит: в тестах заменяются
 * стабами через vi.mock (см. раздел 16.6 плана). */
const NOT_LOADED_IN_TESTS = new Set(
  [
    "main.js", "ui.js", "wiki.js", "mapView.js", "modals.js", "tooltip.js",
    "tutorial.js", "market.js", "ai_diplomacy.js", "events_era2.js",
    "events_era3.js", "events_era4.js", "events_era5.js", "events_surplus.js",
  ],
);
const MUTABLE = { S: "setS", T: "setT", tutIndex: "setTutIndex" };
const HELPERS = ["__makeS", "__setS", "newGameForTests", "tickLogicOnly"];
/* Тесты с собственной JSDOM-механикой — переписываются вручную. */
const MANUAL = new Set(["main.test.mjs", "wiki.test.mjs"]);

/* ---------- 1. Разбор ---------- */

function parse(src, sourceType) {
  return acorn.parse(src, { ecmaVersion: "latest", sourceType, locations: true });
}
/* Файл конвертирован в ESM, если в шапке есть import/export */
function looksModule(src) {
  try {
    parse(src, "script");
    return false;
  } catch {
    return true;
  }
}
/* Shim-блок: if (typeof module !== "undefined" && module.exports) { … }.
 * typeof module может быть вложен в условии на любом уровне — ищем по поддереву. */
const isIfModule = (n) => {
  if (n.type !== "IfStatement") return false;
  let found = false;
  (function walk(x) {
    if (!x || typeof x !== "object" || found) return;
    if (Array.isArray(x)) { x.forEach(walk); return; }
    if (typeof x.type !== "string") return;
    if (
      x.type === "UnaryExpression" &&
      x.operator === "typeof" &&
      x.argument.type === "Identifier" &&
      x.argument.name === "module"
    ) {
      found = true;
      return;
    }
    for (const k in x) walk(x[k]);
  })(n.test);
  return found;
};

/* Banner-комментарии над shim-блоком */
const BANNER = /ЭКСПОРТ|НЕ УДАЛЯТЬ|ТЕСТИРОВАНИ|shim|vitest/i;
function cutShimBlocks(src, shimNodes) {
  if (!shimNodes.length) return src.replace(/\s+$/, "") + "\n";
  const spans = shimNodes.map((n) => [n.start, n.end]).sort((a, b) => b[0] - a[0]);
  let out = src;
  for (const [start, end] of spans) {
    let cutStart = start;
    const lines = out.slice(0, cutStart).split("\n");
    while (lines.length && lines[lines.length - 1].trim() === "") lines.pop();
    while (lines.length) {
      const last = lines[lines.length - 1].trim();
      const isComment = last.startsWith("//") || last.startsWith("/*");
      if (isComment && BANNER.test(last)) lines.pop();
      else break;
    }
    cutStart = lines.length ? lines.join("\n").length + 1 : cutStart;
    out = out.slice(0, cutStart) + out.slice(end);
  }
  return out.replace(/\s+$/, "") + "\n";
}

/* ---------- 2. Обход AST ---------- */

const FUNCTION_TYPES = new Set([
  "FunctionDeclaration", "FunctionExpression", "ArrowFunctionExpression",
]);

function collectPattern(pat, set) {
  if (!pat) return;
  switch (pat.type) {
    case "Identifier": set.add(pat.name); break;
    case "ObjectPattern":
      for (const p of pat.properties) collectPattern(p.value || p.argument, set);
      break;
    case "ArrayPattern":
      for (const el of pat.elements) collectPattern(el, set);
      break;
    case "AssignmentPattern": collectPattern(pat.left, set); break;
    case "RestElement": collectPattern(pat.argument, set); break;
  }
}
function collectDecls(node, set) {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) { for (const c of node) collectDecls(c, set); return; }
  if (typeof node.type !== "string") return;
  switch (node.type) {
    case "VariableDeclarator": collectPattern(node.id, set); break;
    case "FunctionDeclaration": if (node.id) set.add(node.id.name); break;
    case "ClassDeclaration": if (node.id) set.add(node.id.name); break;
    case "CatchClause": if (node.param) collectPattern(node.param, set); break;
    case "ImportSpecifier":
    case "ImportDefaultSpecifier":
    case "ImportNamespaceSpecifier": set.add(node.local.name); break;
    case "ExportSpecifier": if (node.local) set.add(node.local.name); break;
  }
  for (const k in node) {
    if (k === "type" || k === "start" || k === "end" || k === "loc") continue;
    collectDecls(node[k], set);
  }
}

function isRefPosition(node, parent, key) {
  if (!parent) return true;
  switch (parent.type) {
    case "MemberExpression":
      return key === "object" || (parent.computed && key === "property");
    case "Property": return key === "value" || parent.computed;
    case "PropertyDefinition":
    case "MethodDefinition": return key !== "key" || parent.computed;
    case "LabeledStatement":
    case "BreakStatement":
    case "ContinueStatement": return key !== "label";
    case "ExportSpecifier":
    case "ImportSpecifier": return false;
    default: return true;
  }
}

function analyze(code, sourceType = "script") {
  const ast = parse(code, sourceType);
  const freeRefs = new Map();
  const assigns = [];
  const globalThisRefs = []; // {node, parent}

  const programScope = new Set();
  for (const st of ast.body) collectDecls(st, programScope);
  /* Точные top-level ОБЪЯВЛЕНИЯ (для владения/экспортов): только прямые
   * дети Program.body — переменные, функции, классы; НЕ вложенные функции и
   * НЕ импорты (иначе main.js со 180 импортов «захватывал» чужие имена).
   * localNames = объявления + импорты — чтобы не импортировать уже импортированное. */
  const topDecls = new Set();
  const localNames = new Set();
  const collectTop = (st) => {
    if (st.type === "VariableDeclaration")
      for (const d of st.declarations) collectPattern(d.id, topDecls);
    else if (st.type === "FunctionDeclaration" && st.id) topDecls.add(st.id.name);
    else if (st.type === "ClassDeclaration" && st.id) topDecls.add(st.id.name);
    else if (st.type === "ImportDeclaration") {
      for (const spec of st.specifiers || []) localNames.add(spec.local.name);
    } else if (st.type === "ExportNamedDeclaration") {
      if (st.declaration) collectTop(st.declaration);
      for (const spec of st.specifiers || [])
        if (spec.local) localNames.add(spec.local.name);
    }
  };
  for (const st of ast.body) collectTop(st);
  for (const n of topDecls) localNames.add(n);

  function visit(node, parent, key, scopes) {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) { node.forEach((c) => visit(c, parent, key, scopes)); return; }
    if (typeof node.type !== "string") return;

    if (FUNCTION_TYPES.has(node.type)) {
      const scope = new Set();
      collectPattern(
        node.params ? { type: "ArrayPattern", elements: node.params } : null,
        scope,
      );
      for (const k in node) {
        if (k === "params" || k === "id") continue;
        collectDecls(node[k], scope);
      }
      scopes.push(scope);
      for (const k in node) visit(node[k], node, k, scopes);
      scopes.pop();
      return;
    }

    if (node.type === "Identifier" && isRefPosition(node, parent, key)) {
      if (!scopes.some((s) => s.has(node.name)))
        freeRefs.set(node.name, (freeRefs.get(node.name) || 0) + 1);
    }

    if (
      node.type === "MemberExpression" &&
      !node.computed &&
      node.object.type === "Identifier" &&
      node.object.name === "globalThis" &&
      node.property.type === "Identifier"
    ) {
      globalThisRefs.push({ node, parent });
    }

    if (node.type === "AssignmentExpression") {
      const l = node.left;
      if (l.type === "Identifier" && !scopes.some((s) => s.has(l.name))) {
        assigns.push({
          name: l.name, kind: "assign",
          rightStart: node.right.start, rightEnd: node.right.end,
          nodeStart: node.start, nodeEnd: node.end,
        });
      } else if (
        l.type === "MemberExpression" &&
        !l.computed &&
        l.object.type === "Identifier" &&
        l.object.name === "globalThis" &&
        l.property.type === "Identifier"
      ) {
        assigns.push({
          name: l.property.name, kind: "assign", leftIsGlobalThis: true,
          rightStart: node.right.start, rightEnd: node.right.end,
          nodeStart: node.start, nodeEnd: node.end,
        });
      }
    }
    if (node.type === "UpdateExpression" && node.argument.type === "Identifier") {
      const n = node.argument;
      if (!scopes.some((s) => s.has(n.name)))
        assigns.push({
          name: n.name, kind: "update", op: node.operator,
          nodeStart: node.start, nodeEnd: node.end,
        });
    }

    for (const k in node) visit(node[k], node, k, scopes);
  }

  visit(ast, null, null, [programScope]);
  return { ast, freeRefs, assigns, globalThisRefs, topDecls, localNames };
}

/* ---------- 3. Анализ игровых файлов ---------- */

const jsFiles = fs.readdirSync(JS).filter((f) => f.endsWith(".js")).sort();
/* Порядок <script> из index.html ДО перехода на ESM — захардкожен, потому что
 * сам index.html уже конвертирован (один module-тег). Это порядок загрузки,
 * который воспроизводят импорты main.js и порядок импортов в тестах. */
const scriptOrder = [
  "data.js", "util.js", "storage.js", "audio.js", "map.js", "people.js",
  "professions.js", "economy.js", "market.js", "evolution.js", "research.js",
  "world.js", "diplomacy.js", "ai_diplomacy.js", "automation.js",
  "events_data.js", "events.js", "events_era2.js", "events_era3.js",
  "events_era4.js", "events_era5.js", "events_surplus.js", "simulation.js",
  "tooltip.js", "mapView.js", "modals.js", "ui.js", "tutorial.js", "wiki.js",
  "main.js",
];

const info = {};
for (const f of jsFiles) {
  const src = read(path.join(JS, f));
  const st = looksModule(src) ? "module" : "script";
  const full = parse(src, st);
  const shimNodes = st === "script" ? full.body.filter(isIfModule) : [];
  const code = cutShimBlocks(src, shimNodes);
  const shimNames = new Set();
  for (const n of shimNodes) {
    (function walk(node, parent, key) {
      if (!node || typeof node !== "object") return;
      if (Array.isArray(node)) { node.forEach((c) => walk(c, node, key)); return; }
      if (typeof node.type !== "string") return;
      /* цель — только ключи объектов Object.assign(globalThis, {…})
       * и module.exports = {…}; defineProperty-мост (get/set/configurable)
       * пропускаем */
      let isTarget = false;
      if (node.type === "ObjectExpression" && parent) {
        if (
          parent.type === "CallExpression" && key === "arguments" &&
          parent.callee.type === "MemberExpression" &&
          parent.callee.property.name === "assign" &&
          parent.arguments[0] &&
          parent.arguments[0].type === "Identifier" &&
          parent.arguments[0].name === "globalThis" &&
          parent.arguments.indexOf(node) > 0
        ) isTarget = true;
        if (
          parent.type === "AssignmentExpression" && key === "right" &&
          parent.left.type === "MemberExpression" &&
          parent.left.object.type === "Identifier" &&
          parent.left.object.name === "module"
        ) isTarget = true;
      }
      if (isTarget) {
        for (const p of node.properties)
          if (p.type === "Property" && p.key.type === "Identifier")
            shimNames.add(p.key.name);
        return;
      }
      for (const k in node) walk(node[k], node, k);
    })(n, null, null);
  }
  const a = analyze(code, st === "script" ? "script" : "module");
  info[f] = {
    code, srcType: st, shimNames: [...shimNames],
    topDecls: a.topDecls, localNames: a.localNames,
    freeRefs: a.freeRefs, assigns: a.assigns,
  };
}

/* Владелец имени — файл с верхнеуровневым определением; shim — подсказка */
const ownerOf = {};
const conflicts = [];
for (const f of jsFiles)
  for (const n of info[f].shimNames) {
    if (ownerOf[n] && ownerOf[n] !== f) conflicts.push(`shim ${n}: ${ownerOf[n]}/${f}`);
    else ownerOf[n] = f;
  }
for (const f of jsFiles)
  for (const n of info[f].topDecls) {
    if (ownerOf[n] && ownerOf[n] !== f) {
      const usedElsewhere = jsFiles.some(
        (g) => g !== f && g !== ownerOf[n] && info[g].freeRefs.has(n),
      );
      if (usedElsewhere) conflicts.push(`decl ${n}: ${ownerOf[n]}/${f}`);
    } else if (!ownerOf[n]) ownerOf[n] = f;
  }

const badAssigns = [];
/* Проверка: shim-имя должно быть объявлено в своём файле (иначе это
 * ре-экспорт чужого имени — владелец определяется по объявлению). */
const shimNotDeclared = [];
for (const f of jsFiles)
  for (const n of info[f].shimNames)
    if (!info[f].topDecls.has(n)) shimNotDeclared.push(`${f}: ${n}`);
const foreignAssigns = [];
for (const f of jsFiles)
  for (const a of info[f].assigns) {
    const owner = ownerOf[a.name];
    if (!owner || owner === f) continue;
    if (info[f].localNames.has(a.name)) continue;
    if (MUTABLE[a.name]) foreignAssigns.push({ file: f, name: a.name });
    else badAssigns.push(`${f}: ${a.name} (владелец ${owner})`);
  }

const graph = {};
for (const f of jsFiles) {
  graph[f] = {};
  for (const [n] of info[f].freeRefs) {
    const g = ownerOf[n];
    if (!g || g === f) continue;
    if (info[f].localNames.has(n)) continue;
    (graph[f][g] ??= []).push(n);
  }
}

const testFiles = fs
  .readdirSync(TEST)
  .filter((f) => /\.test\.(js|mjs)$/.test(f) && !MANUAL.has(f));
/* Ссылки на игровые имена собираем из ВСЕХ тестов, включая «ручные»
 * main.test.mjs и wiki.test.mjs: их импорты тоже требуют экспортов.
 * freeRefs не видит импортированных имён (это объявления), поэтому собираем
 * импорты явно: статические import { X } from "../js/Y.js" и деструктуризацию
 * из await import("../js/Y.js"). */
const testRefs = {};
const forcedExports = {}; // ownerFile -> Set(names): что тесты импортируют напрямую
for (const f of fs.readdirSync(TEST).filter((f) => /\.test\.(js|mjs)$/.test(f))) {
  const src = read(path.join(TEST, f));
  testRefs[f] = analyze(src, "module").freeRefs;
  const ast = parse(src, "module");
  (function walk(n) {
    if (!n || typeof n !== "object") return;
    if (Array.isArray(n)) { n.forEach(walk); return; }
    if (typeof n.type !== "string") return;
    let mod = null;
    if (n.type === "ImportDeclaration") mod = n.source.value;
    if (
      n.type === "VariableDeclarator" && n.init &&
      n.init.type === "AwaitExpression" &&
      n.init.argument.type === "ImportExpression"
    ) {
      const mod = n.init.argument.source?.value || null;
      if (mod && n.id.type === "ObjectPattern") {
        const m = mod.match(/\.\.\/js\/([a-zA-Z0-9_.-]+\.js)$/);
        if (m)
          for (const p of n.id.properties)
            if (p.type === "Property" && p.key.type === "Identifier")
              (forcedExports[m[1]] ??= new Set()).add(p.key.name);
      }
    }
    if (mod) {
      const m = mod.match(/\.\.\/js\/([a-zA-Z0-9_.-]+\.js)$/);
      if (m)
        for (const spec of n.specifiers || [])
          if (spec.type === "ImportSpecifier" && spec.imported)
            (forcedExports[m[1]] ??= new Set()).add(spec.imported.name);
    }
    for (const k in n) walk(n[k]);
  })(ast);
}

function exportsFor(f) {
  const names = new Set();
  for (const n of info[f].topDecls) {
    const usedInGame = jsFiles.some(
      (g) => g !== f && info[g].freeRefs.has(n) && !info[g].topDecls.has(n),
    );
    const usedInTests = Object.keys(testRefs).some((t) => testRefs[t].has(n));
    if (usedInGame || usedInTests || forcedExports[f]?.has(n)) names.add(n);
  }
  return [...names];
}

/* ---------- 4. Печать анализа ---------- */

if (MODE === "--analyze") {
  console.log(`Файлов js/: ${jsFiles.length}; имён-владельцев: ${Object.keys(ownerOf).length}`);
  console.log(`Конфликты владения: ${conflicts.length ? conflicts.join("; ") : "нет"}`);
  console.log(`Shim-имена без объявления в своём файле: ${shimNotDeclared.length ? shimNotDeclared.join("; ") : "нет"}`);
  console.log(`Присвоения чужих имён вне белого списка: ${badAssigns.length ? badAssigns.join("; ") : "нет"}`);
  console.log(`Присвоения на сеттеры: ${foreignAssigns.map((a) => `${a.file}:${a.name}`).join(", ") || "нет"}`);
  let total = 0;
  for (const f of jsFiles) for (const g in graph[f]) total += graph[f][g].length;
  console.log(`Импорт-имён суммарно: ${total}`);
  for (const f of jsFiles) {
    const names = Object.values(graph[f]).flat();
    if (!names.length) continue;
    console.log(`\n${f} ← ${names.length} имён:`);
    for (const g in graph[f]) console.log(`   ${g}: ${graph[f][g].join(", ")}`);
  }
  console.log("\nЭкспорты:");
  for (const f of jsFiles) console.log(`   ${f}: ${exportsFor(f).length}`);
  process.exit(0);
}

/* ---------- 5. Конвертация игровых файлов ---------- */

function wrapImport(names, from) {
  const chunks = [];
  for (let i = 0; i < names.length; i += 6)
    chunks.push("  " + names.slice(i, i + 6).join(", "));
  return `import {\n${chunks.join(",\n")},\n} from "${from}";`;
}

const SETTERS = {
  "util.js": `
/* setS — сеттер состояния: заменяет мост globalThis.S для присвоений из main.js.
 * Импортированный let переприсвоить нельзя, поэтому записи состояния вне
 * util.js идут через setS (раздел 16.4 плана). */
function setS(v) {
  S = v;
}
`,
  "map.js": `
/* setT — сеттер сводной территории: T переприсваивается только из main.js. */
function setT(v) {
  T = v;
}
`,
  "tutorial.js": `
/* setTutIndex — сеттер шага обучения: tutIndex меняется из main.js. */
function setTutIndex(v) {
  tutIndex = v;
}
`,
};

function insertAfterHeader(code, block) {
  const lines = code.split("\n");
  let i = 0;
  while (i < lines.length) {
    const t = lines[i].trim();
    if (t === "" || t.startsWith("//") || t.startsWith("/*") || t.startsWith("*") || t.endsWith("*/")) i++;
    else break;
  }
  if (i < lines.length && /^["']use strict["'];?$/.test(lines[i].trim())) i++;
  lines.splice(i, 0, block + "\n");
  return lines.join("\n");
}

if (MODE === "--game") {
  for (const f of jsFiles) {
    if (info[f].srcType === "module") {
      console.log(`· ${f}: уже ESM, пропущен`);
      continue;
    }
    let code = info[f].code;
    const rewrites = [];
    const neededSetters = new Set();
    for (const a of info[f].assigns) {
      const owner = ownerOf[a.name];
      if (owner === f || !MUTABLE[a.name] || info[f].localNames.has(a.name)) continue;
      neededSetters.add(MUTABLE[a.name]);
      if (a.kind === "assign") {
        rewrites.push([
          a.nodeStart, a.nodeEnd,
          `${MUTABLE[a.name]}(${code.slice(a.rightStart, a.rightEnd)})`,
        ]);
      } else {
        const delta = a.op === "++" ? `${a.name} + 1` : `${a.name} - 1`;
        rewrites.push([a.nodeStart, a.nodeEnd, `${MUTABLE[a.name]}(${delta})`]);
      }
    }
    /* сеттеры, введённые перезаписью, тоже нужно импортировать */
    const SETTER_OWNER = { setS: "util.js", setT: "map.js", setTutIndex: "tutorial.js" };
    for (const s of neededSetters) (graph[f][SETTER_OWNER[s]] ??= []).push(s);
    rewrites.sort((x, y) => y[0] - x[0]);
    for (const [start, end, text] of rewrites)
      code = code.slice(0, start) + text + code.slice(end);

    if (SETTERS[f]) code = code.replace(/\s+$/, "\n") + SETTERS[f];

    const exp = new Set(exportsFor(f));
    if (f === "util.js") exp.add("setS");
    if (f === "map.js") exp.add("setT");
    if (f === "tutorial.js") exp.add("setTutIndex");
    const expNames = [...exp].sort();
    if (expNames.length) {
      const chunks = [];
      for (let i = 0; i < expNames.length; i += 6)
        chunks.push("  " + expNames.slice(i, i + 6).join(", "));
      code = code.replace(/\s+$/, "\n") + `\nexport {\n${chunks.join(",\n")},\n};\n`;
    }

    const importLines = [];
    const edges = graph[f];
    for (const g of scriptOrder) {
      if (g === f) continue;
      if (f === "main.js") {
        const names = (edges[g] || []).sort();
        importLines.push(names.length ? wrapImport(names, "./" + g) : `import "./${g}";`);
      } else if (edges[g]) {
        importLines.push(wrapImport([...edges[g]].sort(), "./" + g));
      }
    }
    if (importLines.length)
      code = insertAfterHeader(code, importLines.join("\n"));

    try {
      parse(code, "module");
    } catch (e) {
      console.error(`✗ ${f}: синтаксис после конвертации: ${e.message}`);
      process.exit(1);
    }
    fs.writeFileSync(path.join(JS, f), code);
    console.log(`✓ ${f}: imports=${importLines.length} exports=${expNames.length} rewrites=${rewrites.length}`);
  }
  console.log("Готово: js/ конвертированы.");
  process.exit(0);
}

/* ---------- 6. Тесты ---------- */

if (MODE === "--tests") {
  /* 6.0. Импорт-граф уже конвертированных игровых файлов */
  const gameImports = {}; // file -> Map(ownerFile -> Set(names))
  for (const f of jsFiles) {
    const ast = parse(read(path.join(JS, f)), "module");
    gameImports[f] = new Map();
    for (const st of ast.body) {
      if (st.type !== "ImportDeclaration" || !st.source.value.startsWith("./")) continue;
      const owner = st.source.value.slice(2);
      const names = new Set(
        st.specifiers.filter((s) => s.type === "ImportSpecifier").map((s) => s.imported.name),
      );
      if (!gameImports[f].has(owner)) gameImports[f].set(owner, new Set());
      for (const n of names) gameImports[f].get(owner).add(n);
    }
  }

  /* 6.1. Анализ всех тестов: перезаписи + потребности в импортах */
  const perTest = {};
  const stubNeeds = new Map(); // mockedFile -> Set(names)
  const addStubNeed = (m, name) => {
    if (!stubNeeds.has(m)) stubNeeds.set(m, new Set());
    stubNeeds.get(m).add(name);
  };
  const addNeedTo = (needs, name, owner) => {
    const key = owner === "__helpers__" ? "./helpers.js" : "../js/" + owner;
    if (!needs.has(key)) needs.set(key, new Set());
    needs.get(key).add(name);
    if (owner !== "__helpers__" && NOT_LOADED_IN_TESTS.has(owner))
      addStubNeed(owner, name);
  };
  for (const f of testFiles) {
    const p = path.join(TEST, f);
    const src = read(p);
    const a = analyze(src, "module");
    const rewrites = [];
    const consumed = []; // уже закрытые интервалы
    const overlaps = (s, e) => consumed.some(([cs, ce]) => s < ce && e > cs);

    /* прямые ссылки и globalThis.NAME → потребности в импортах */
    const importNeeds = new Map(); // key -> Set(names)
    for (const [n] of a.freeRefs) {
      if (a.localNames.has(n)) continue;
      const owner = ownerOf[n];
      if (owner) addNeedTo(importNeeds, n, owner);
      else if (HELPERS.includes(n)) addNeedTo(importNeeds, n, "__helpers__");
    }

    /* верхнеуровневые require() — удалить */
    for (const st of a.ast.body)
      if (
        st.type === "ExpressionStatement" &&
        st.expression.type === "CallExpression" &&
        st.expression.callee.type === "Identifier" &&
        st.expression.callee.name === "require"
      ) {
        rewrites.push([st.start, st.end, ""]);
        consumed.push([st.start, st.end]);
      }

    /* const NAME = globalThis.NAME — удалить целиком, имя закрыть импортом */
    for (const st of a.ast.body) {
      if (st.type !== "VariableDeclaration") continue;
      for (const d of st.declarations) {
        if (
          d.init &&
          d.init.type === "MemberExpression" &&
          d.init.object.type === "Identifier" &&
          d.init.object.name === "globalThis" &&
          d.init.property.type === "Identifier" &&
          d.init.property.name === d.id.name
        ) {
          rewrites.push([st.start, st.end, ""]);
          consumed.push([st.start, st.end]);
          const n = d.id.name;
          if (ownerOf[n]) addNeedTo(importNeeds, n, ownerOf[n]);
          else if (HELPERS.includes(n)) addNeedTo(importNeeds, n, "__helpers__");
        }
      }
    }

    /* S/T-присвоения → setS/setT (сеттер тоже импортируем) */
    for (const asg of a.assigns) {
      if (!["setS", "setT"].includes(MUTABLE[asg.name] || "")) continue;
      rewrites.push([
        asg.nodeStart, asg.nodeEnd,
        `${MUTABLE[asg.name]}(${src.slice(asg.rightStart, asg.rightEnd)})`,
      ]);
      consumed.push([asg.nodeStart, asg.nodeEnd]);
      addNeedTo(importNeeds, MUTABLE[asg.name], ownerOf[MUTABLE[asg.name]]);
    }

    /* globalThis.NAME → NAME (кроме уже закрытых интервалов) */
    for (const { node, parent } of a.globalThisRefs) {
      const name = node.property.name;
      const owner = ownerOf[name];
      const isHelper = HELPERS.includes(name);
      if (!owner && !isHelper) continue;
      if (parent && parent.type === "AssignmentExpression" && parent.left === node) continue;
      if (overlaps(node.start, node.end)) continue;
      rewrites.push([node.start, node.end, name]);
      if (isHelper) addNeedTo(importNeeds, name, "__helpers__");
      else addNeedTo(importNeeds, name, owner);
    }
    perTest[f] = { rewrites, importNeeds, src, p };
  }

  /* 6.2. Замыкание: какие модули реально исполняются в тестах */
  const closure = new Set();
  const queue = [];
  const addModule = (m) => {
    if (closure.has(m)) return;
    closure.add(m);
    queue.push(m);
  };
  for (const f of testFiles)
    for (const key of perTest[f].importNeeds.keys())
      if (key.startsWith("../js/")) addModule(key.slice(6));
  /* helpers.js — собственные импорты */
  const helpersPath = path.join(TEST, "helpers.js");
  if (fs.existsSync(helpersPath)) {
    const ha = parse(read(helpersPath), "module");
    for (const st of ha.body)
      if (st.type === "ImportDeclaration" && st.source.value.startsWith("../js/"))
        addModule(st.source.value.slice(6));
  }
  while (queue.length) {
    const m = queue.pop();
    for (const owner of gameImports[m]?.keys() || []) addModule(owner);
  }
  /* Мокаем только то, что нельзя исполнять в тестах в принципе:
   * DOM-зависимые ui/main/modals/mapView (старое правило test/setup.js —
   * «ui.js и main.js не грузим, они дёргают DOM и rAF») и паки событий,
   * которых в тестовом окружении исторически не было (лишние события
   * меняли бы реестр EVENTS). Остальные «незагружаемые» модули
   * (tutorial, wiki, market, tooltip, ai_diplomacy) при импорте
   * тестом или другим модулем исполняются НАСТОЯЩИМИ. */
  const MOCK_ALWAYS = new Set([
    "main.js", "ui.js", "modals.js", "mapView.js", "events_surplus.js",
    "events_era2.js", "events_era3.js", "events_era4.js", "events_era5.js",
    /* ai_diplomacy — undefined-стаб: typeof-гарды в diplomacy/world должны
     * работать как «ИИ-модуль не загружен», как в тестах до ESM */
    "ai_diplomacy.js",
  ]);
  const mockSet = new Set(MOCK_ALWAYS);
  /* имена, импортируемые из мокаемых модулей файлами замыкания */
  for (const m of closure)
    for (const [owner, names] of gameImports[m] || [])
      if (mockSet.has(owner)) for (const n of names) addStubNeed(owner, n);

  /* 6.3. Стабы */
  const stubDir = path.join(TEST, "stubs");
  fs.mkdirSync(stubDir, { recursive: true });
  const SPECIAL = {
    "ui.js": {
      D: `export const D = new Proxy({}, { get: () => 0, set: () => true });`,
    },
    "main.js": {
      gameOverFn: [
        `import { S } from "../../js/util.js";`,
        ``,
        `/* Повторяет заглушку из старого test/setup.js: помечает S.gameOver, не трогая DOM. */`,
        `export function gameOverFn(reason) {`,
        `  if (S) {`,
        `    S.gameOver = { reason };`,
        `    S.succession = null;`,
        `    S.pendingDecision = null;`,
        `  }`,
        `}`,
      ].join("\n"),
    },
    "tutorial.js": {
      tutActive: `export const tutActive = false;`,
    },
  };
  /* Модули, чьи стабы экспортируют undefined-значения: в diplomacy.js/world.js
   * стоят typeof-гарды вида `typeof aiDealEval === "function"` — в старом
   * тестовом окружении ai_diplomacy.js не загружался, гарды срабатывали как
   * «нет ИИ», и ожидания тестов записаны под эту ветку. undefined-стаб
   * сохраняет поведение миграции: «сначала организация кода, не логика». */
  const UNDEFINED_STUBS = new Set(["ai_diplomacy.js"]);
  for (const m of [...mockSet].sort()) {
    const names = [...(stubNeeds.get(m) || new Set())].sort();
    const overrides = SPECIAL[m] || {};
    const lines = [
      `/* Автогенерированный стаб js/${m.replace(/\.js$/, "")}.js для тестов:`,
      ` * реальный модуль не грузится (см. раздел 16.6 плана). */`,
    ];
    if (UNDEFINED_STUBS.has(m))
      lines.push(
        `/* Имена экспортируются как undefined: typeof-гарды в потребителях`,
        ` * (diplomacy.js/world.js) должны срабатывать как «модуль отсутствует» —`,
        ` * так тестовое окружение вело себя до ESM. */`,
      );
    const plain = names.filter((n) => !overrides[n]);
    for (const n of Object.keys(overrides))
      if (names.includes(n)) lines.push(overrides[n]);
    for (const n of plain)
      lines.push(
        UNDEFINED_STUBS.has(m)
          ? `export const ${n} = undefined;`
          : `export const ${n} = () => {};`,
      );
    fs.writeFileSync(path.join(stubDir, m), lines.join("\n") + "\n");
    console.log(`  стаб ${m}: ${names.join(", ") || "—"}`);
  }

  /* 6.4. Запись тестов */
  for (const f of testFiles) {
    const { rewrites, importNeeds, src, p } = perTest[f];
    let out = src;
    rewrites.sort((x, y) => y[0] - x[0]);
    for (const [start, end, text] of rewrites)
      out = out.slice(0, start) + text + out.slice(end);

    const head = [];
    const importLines = [];
    if (importNeeds.size || mockSet.size) {
      head.push(`import { vi } from "vitest";`);
      for (const m of [...mockSet].sort())
        head.push(
          `vi.mock("../js/${m}", () => import("./stubs/${m.replace(/\.js$/, "")}.js"));`,
        );
      head.push("");
    }
    if (importNeeds.has("./helpers.js"))
      importLines.push(wrapImport([...importNeeds.get("./helpers.js")].sort(), "./helpers.js"));
    for (const g of scriptOrder) {
      const key = "../js/" + g;
      if (importNeeds.has(key))
        importLines.push(wrapImport([...importNeeds.get(key)].sort(), key));
    }
    for (const [key, set] of importNeeds)
      if (key !== "./helpers.js" && !key.startsWith("../js/"))
        importLines.push(wrapImport([...set].sort(), key));

    if (head.length || importLines.length)
      out = insertAfterHeader(out, [...head, ...importLines].join("\n"));

    try {
      parse(out, "module");
    } catch (e) {
      console.error(`✗ ${f}: синтаксис после конвертации: ${e.message}`);
      process.exit(1);
    }
    fs.writeFileSync(p, out);
    console.log(
      `✓ ${f}: импортов=${importLines.length}, моков=${mockSet.size}, перезаписей=${rewrites.length}`,
    );
  }
  console.log(`Замыкание тестов: ${[...closure].sort().join(", ")}`);
  console.log(`Моки: ${[...mockSet].sort().join(", ")}`);
  process.exit(0);
}

console.error("Режим не распознан: --analyze | --game | --tests");
process.exit(1);
