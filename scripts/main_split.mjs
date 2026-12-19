/* main_split.mjs — распил js/main.js на js/app/* (план «Переезд на ES»,
 * раздел 5.3, задача № 5 очереди работ).
 *
 * Механика — та же философия, что у esm_convert.mjs и economy_split.mjs:
 *  - код переносится дословно (срезы по границам узлов AST, байт-в-байт),
 *    без переименований и правок логики;
 *  - единственные рукописные вставки — сеттеры по правилу 16.4 плана
 *    (присвоения из чужих модулей переведены на сеттеры владельца):
 *      title.js:   setTitleDiff/setTitleSex   (было: titleDiff = … в
 *                  диспетчере кликов и boot());
 *      loop.js:    resetLoopTimers/resetLoopAcc (было: last/acc/mapAcc = …
 *                  в newGame/goTitle/resumeGame);
 *  - побочные statement'ы уровня модуля едут по адресатам: boot() и
 *    слушатели resize/matchMedia/beforeunload — в app/boot.js («сборка
 *    приложения и подключение подсистем»), visibilitychange — в app/loop.js
 *    (он сбрасывает last — состояние цикла);
 *  - frame() перенесён в app/loop.js, а не в fx/embers.js (как в таблице
 *    5.3): frame — главный rAF-цикл игры, а не частицы; границы модулей
 *    уточняются по 5.2 («Границы модулей можно уточнять во время переноса»);
 *  - в js/main.js остаются диспетчеры ввода (click/change/input/keydown);
 *    main.js остаётся точкой входа index.html, блок export удаляется —
 *    внешние импортёры переводятся на js/app/* напрямую;
 *  - граф использования имён строится по AST (acorn) каждого перенесённого
 *    куска и оставшейся части main.js: импорты пересчитываются;
 *  - тесты: vi.mock("../js/main.js") в 34 файлах заменяется на моки
 *    app/boot.js и app/saveflow.js (стабы test/stubs/{boot,saveflow}.js),
 *    test/main.test.mjs деструктурирует имена из новых модулей.
 *
 * Запуск:
 *   node scripts/main_split.mjs --analyze   // только отчёт
 *   node scripts/main_split.mjs --write     // записать js/app/*, переписать
 *                                           // main.js/импортёров/тесты
 */
import * as acorn from "acorn";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const MODE = process.argv[2] || "--analyze";
const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");
const parse = (src) => acorn.parse(src, { ecmaVersion: "latest", sourceType: "module" });

/* ---------- 1. Распределение имён по модулям (план 5.3) ---------- */
const ASSIGN = {
  // app/title.js — экран старта (опция из 5.3): сложность, пол правителя
  titleDiff: "title", titleSex: "title",
  // app/saveflow.js — сохранения
  savesDirHandle: "saveflow", saveReplacer: "saveflow",
  buildSavePayload: "saveflow", saveFileName: "saveflow",
  writeSaveToDir: "saveflow", exportSaveFile: "saveflow",
  pickSavesFolder: "saveflow", loadSaveFromJsonText: "saveflow",
  openImportPicker: "saveflow", openSavesDirModal: "saveflow",
  isQuotaError: "saveflow", save: "saveflow", readStoredSave: "saveflow",
  loadSave: "saveflow", resumeGame: "saveflow",
  // app/loop.js — игровой цикл (frame перенесён сюда из строки fx/embers.js
  // таблицы 5.3 — см. шапку)
  afterSeasonTick: "loop", subTick: "loop", tick: "loop", frame: "loop",
  last: "loop", acc: "loop", mapAcc: "loop", lastVisSpeed: "loop",
  // app/fx/embers.js — частицы титульного экрана
  cv: "fx", ctx: "fx", parts: "fx", DPR: "fx",
  spawnPart: "fx", sizeCanvas: "fx", drawEmbers: "fx",
  // app/boot.js — точка сборки приложения
  requestStartGame: "boot", newGame: "boot", goTitle: "boot",
  gameOverFn: "boot", pauseGame: "boot", assignIdle: "boot",
  runQuickCraft: "boot",
};
/* Новые сеттеры (правило 16.4): владелец даёт сеттер, чужие присвоения
 * переписываются на его вызов. */
const NEW_NAMES = {
  setTitleDiff: "title", setTitleSex: "title",
  resetLoopTimers: "loop", resetLoopAcc: "loop",
  setLastVisSpeed: "loop",
};
const MODULES = ["boot", "saveflow", "loop", "fx", "title"];
const FILE_OF = {
  boot: "app/boot.js", saveflow: "app/saveflow.js", loop: "app/loop.js",
  fx: "app/fx/embers.js", title: "app/title.js",
};

/* Побочные statement'ы уровня модуля → адресат (текстовая сигнатура).
 * ВАЖНО (правило 11.2 плана): стартовый IIFE boot() остаётся в main.js —
 * в теле app/boot.js он выполнялся бы в середине цикла загрузки
 * (util.js → app/boot.js → ui.js → util.js) и ловил TDZ на ещё не
 * инициализированных импортах (как в задаче № 3). Вызов из тела main.js —
 * корня графа — сохраняет исходный порядок исполнения. */
const SIDE_EFFECT = [
  [/^document\.addEventListener\("visibilitychange"/, "loop"],
  [/^window\.addEventListener\("resize"/, "boot"],
  [/^window\.matchMedia\(/, "boot"],
  [/^window\.addEventListener\("beforeunload"/, "boot"],
];

/* Текстовые правки переносимых кусков: сбросы таймеров цикла — сеттерами.
 * Порядок в паре: [до, после]; применяются к тексту chunk'а ровно 1 раз. */
const CHUNK_FIXES = {
  newGame: [
    ["  last = performance.now();\n  acc = 0;\n  mapAcc = 0;\n", "  resetLoopTimers();\n"],
  ],
  resumeGame: [
    ["  last = performance.now();\n  acc = 0;\n  mapAcc = 0;\n", "  resetLoopTimers();\n"],
  ],
  goTitle: [
    ["  acc = 0;\n  mapAcc = 0;\n", "  resetLoopAcc();\n"],
  ],
};
/* Правки оставшейся части main.js: диспетчер кликов + boot()-IIFE.
 * boot() остаётся в main.js (см. примечание у SIDE_EFFECT). */
const MAIN_FIXES = [
  ["      titleDiff = el.dataset.id;", "      setTitleDiff(el.dataset.id);"],
  ["      titleSex = el.dataset.id;", "      setTitleSex(el.dataset.id);"],
  ["      lastVisSpeed = v;", "      setLastVisSpeed(v);"],
  ["    titleDiff = gp.diff;", "    setTitleDiff(gp.diff);"],
  ["    titleSex = gp.sex;", "    setTitleSex(gp.sex);"],
];

/* ---------- 2. Разбор main.js ---------- */
const SRC = read("js/main.js");
const ast = parse(SRC);
const externalImports = new Map(); // имя -> спецификатор исходного import
const EXT_ORDER = []; // порядок спецификаторов (первое появление)
const chunks = []; // перенесённые куски
const cutRanges = []; // что вырезать из main.js (импорты, куски, export)
let lastEnd = 0;
for (const n of ast.body) {
  if (n.type === "ImportDeclaration") {
    for (const s of n.specifiers) {
      externalImports.set(s.imported.name, n.source.value);
      if (!EXT_ORDER.includes(n.source.value)) EXT_ORDER.push(n.source.value);
    }
    cutRanges.push([n.start, n.end]);
    lastEnd = n.end;
    continue;
  }
  if (n.type === "ExportNamedDeclaration") {
    cutRanges.push([n.start, n.end]); // блок export уходит: main.js больше не хаб
    lastEnd = n.end;
    continue;
  }
  let mod = null, names = null;
  if (n.type === "FunctionDeclaration" && n.id) {
    names = [n.id.name];
    mod = ASSIGN[n.id.name] || null;
  } else if (n.type === "VariableDeclaration") {
    names = n.declarations.map((d) =>
      d.id.type === "Identifier" ? d.id.name : null,
    );
    const mods = [...new Set(names.map((x) => ASSIGN[x] || null))];
    if (!(names.every(Boolean) && mods.length === 1 && mods[0])) {
      names = null;
      mod = null;
    } else mod = mods[0];
  }
  if (mod) {
    /* межстрочный диапазон (комментарии/пустые строки перед куском) —
     * вырезается из main.js: смежные комментарии едут с куском (cleanPrefix) */
    cutRanges.push([lastEnd, n.start]);
    chunks.push({
      module: mod, name: names[0], names,
      prefix: SRC.slice(lastEnd, n.start),
      text: SRC.slice(n.start, n.end),
    });
    cutRanges.push([n.start, n.end]);
    lastEnd = n.end;
    continue;
  }
  if (n.type === "ExpressionStatement") {
    const t = SRC.slice(n.start, n.start + 60);
    for (const [re, m] of SIDE_EFFECT) {
      if (re.test(t)) {
        cutRanges.push([lastEnd, n.start]);
        chunks.push({
          module: m, name: "__side__" + chunks.length, names: [],
          prefix: SRC.slice(lastEnd, n.start),
          text: SRC.slice(n.start, n.end),
        });
        cutRanges.push([n.start, n.end]);
        break;
      }
    }
  }
  lastEnd = n.end;
}
const missing = Object.keys(ASSIGN).filter(
  (k) => !chunks.some((c) => c.names.includes(k)),
);;
if (missing.length) throw new Error("Не найдены в AST: " + missing.join(", "));
const definedNames = new Set([...Object.keys(ASSIGN), ...Object.keys(NEW_NAMES)]);

/* Правки текста кусков (сеттеры) — до подсчёта потребностей */
for (const c of chunks) {
  const fixes = CHUNK_FIXES[c.name] || null;
  if (!fixes) continue;
  for (const [from, to] of fixes) {
    if (!c.text.includes(from))
      throw new Error(`Правка не найдена в ${c.module}/${c.name}: ${JSON.stringify(from)}`);
    if (c.text.split(from).length > 2)
      throw new Error(`Правка дважды в ${c.module}/${c.name}: ${JSON.stringify(from)}`);
    c.text = c.text.replace(from, to);
  }
}

/* ---------- 3. Имена из куска (AST, минус биндинги) ---------- */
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
    case "Property":
      if (!node.computed) {
        if (node.shorthand) out.add(node.key.name);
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
    case "Property": collectPattern(pat.value, bindings); return;
    case "ArrayPattern":
      pat.elements.forEach((e) => collectPattern(e, bindings));
      return;
    case "AssignmentPattern": collectPattern(pat.left, bindings); return;
    case "RestElement": collectPattern(pat.argument, bindings); return;
  }
}
function needsOf(text) {
  const out = new Set(), bindings = new Set();
  collectIdentifiers(parse(text), out, bindings);
  const ext = new Set(), sib = new Set();
  for (const id of out) {
    if (bindings.has(id)) continue;
    if (externalImports.has(id)) ext.add(id);
    else if (definedNames.has(id)) sib.add(id);
  }
  return { ext, sib };
}

/* ---------- 4. Внешние потребности: импортёры main.js ---------- */
function listFiles(dirs) {
  const out = [];
  const walk = (d) => {
    for (const f of fs.readdirSync(path.join(ROOT, d))) {
      const rel = path.join(d, f);
      const abs = path.join(ROOT, rel);
      if (fs.statSync(abs).isDirectory()) walk(rel);
      else if (/\.(js|mjs)$/.test(f) && f !== "main.js") out.push(rel);
    }
  };
  for (const d of dirs) if (fs.existsSync(path.join(ROOT, d))) walk(d);
  return out;
}
const importers = listFiles(["js", "test", "scripts"]).concat(
  fs.readdirSync(ROOT).filter((f) => f.endsWith(".mjs")).map((f) => f),
);
const externalNeeds = new Set();
const mainRe = /(^|\/)main\.js$/;
for (const rel of importers) {
  const src = read(rel);
  /* статические import { … } from "…main.js" */
  for (const m of src.matchAll(
    /import\s*\{([^}]*)\}\s*from\s*["'][^"']*main\.js["']/g,
  ))
    for (const n of m[1].split(","))
      if (n.trim()) externalNeeds.add(n.trim());
  /* динамические const { … } = await import("…main.js") (main.test.mjs) */
  for (const m of src.matchAll(
    /const\s*\{([^}]*)\}\s*=\s*(?:\n\s*)?await\s*import\(["'][^"']*main\.js["']\)/g,
  ))
    for (const n of m[1].split(","))
      if (n.trim()) externalNeeds.add(n.trim());
}

/* ---------- 5. Оставшаяся часть main.js (диспетчеры) ---------- */
let leftover = SRC;
for (const [s, e] of cutRanges.slice().sort((a, b) => b[0] - a[0]))
  leftover = leftover.slice(0, s) + leftover.slice(e);
leftover = leftover
  .replace(/^"use strict";\s*/, "")
  .replace(/\n{3,}/g, "\n\n")
  .replace(/^\n+/, "");
for (const [from, to] of MAIN_FIXES) {
  if (!leftover.includes(from))
    throw new Error("Правка main.js не найдена: " + JSON.stringify(from));
  leftover = leftover.replace(from, to);
}
const mainNeeds = needsOf(leftover);
for (const bad of ["titleDiff", "titleSex", "lastVisSpeed"])
  if (new RegExp(`\\b${bad}\\s*=[^=]`).test(leftover))
    throw new Error("Осталось присвоение в main.js: " + bad);

/* ---------- 6. Сводка по модулям ---------- */
const modules = {};
for (const m of MODULES) modules[m] = { name: m, chunks: [], extUse: new Set(), sibUse: new Set(), defined: [] };
for (const c of chunks) {
  modules[c.module].chunks.push(c);
  for (const nm of c.names) modules[c.module].defined.push(nm);
  const { ext, sib } = needsOf(c.text);
  for (const n of ext) modules[c.module].extUse.add(n);
  for (const n of sib) modules[c.module].sibUse.add(n);
}
/* main.js (остаток) — тоже потребитель: имена, уехавшие в app/* */
const mainSibUse = new Set(mainNeeds.sib);

/* Экспорт модуля: нужен снаружи (импортёры), соседям или main.js */
const exportsOf = (m) => {
  const need = new Set(m.defined.filter((n) => externalNeeds.has(n)));
  for (const n of m.defined) if (mainSibUse.has(n)) need.add(n);
  for (const other of Object.values(modules))
    if (other !== m)
      for (const n of other.sibUse) if (m.defined.includes(n)) need.add(n);
  /* сеттеры NEW_NAMES всегда наружу (их зовут из чужих модулей) */
  for (const [n, mod] of Object.entries(NEW_NAMES)) if (mod === m.name) need.add(n);
  return [...need].sort();
};

/* ---------- 7. Отчёт ---------- */
if (MODE === "--analyze") {
  console.log("Внешние импортёры main.js — имён:", externalNeeds.size);
  for (const m of Object.values(modules)) {
    console.log(`\n=== js/${FILE_OF[m.name]}: ${m.defined.length} определений, ${m.chunks.length} кусков ===`);
    console.log("  определены:", m.defined.join(", "));
    console.log("  внешние импорты:", [...m.extUse].sort().join(", "));
    console.log("  из соседей + сеттеры:", [...m.sibUse].sort().join(", ") || "—");
    console.log("  экспорт:", exportsOf(m).join(", "));
  }
  console.log("\nmain.js (остаток):");
  console.log("  внешние импорты:", [...mainNeeds.ext].sort().join(", "));
  console.log("  из app/*:", [...mainNeeds.sib].sort().join(", "));
  console.log("  строк после распила:", leftover.split("\n").length);
  process.exit(0);
}

/* ---------- 8. Генерация модулей ---------- */
const HEADER = {
  title: `/* js/app/title.js — экран старта (план «Переезд на ES», 5.3, задача № 5
 * очереди): выделено из main.js. Сложность партии и пол правителя
 * (titleDiff/titleSex); присвоения из диспетчера кликов и boot() идут
 * сеттерами владельца (правило 16.4 плана). */`,
  saveflow: `/* js/app/saveflow.js — сохранения (план «Переезд на ES», 5.3, задача № 5
 * очереди): выделено из main.js. Сериализация (saveReplacer/
 * buildSavePayload), автосейв (save), чтение и загрузка (readStoredSave/
 * loadSave/loadSaveFromJsonText/resumeGame), обмен файлами (exportSaveFile/
 * openImportPicker) и каталог сохранений (pickSavesFolder/
 * openSavesDirModal, savesDirHandle). */`,
  loop: `/* js/app/loop.js — игровой цикл (план «Переезд на ES», 5.3, задача № 5
 * очереди): выделено из main.js. Тонкая связка приложения и
 * simulation.js: подтики subTick/tick, сезонный итог afterSeasonTick и
 * главный rAF-цикл frame() с накопителями времени (last/acc/mapAcc/
 * lastVisSpeed). frame() по таблице 5.3 числился в fx/embers.js, но
 * перенесён сюда: это игровой цикл, а не частицы (границы уточнены
 * по правилу 5.2). Сброс накопителей извне — сеттерами resetLoop*
 * (правило 16.4). */`,
  fx: `/* js/app/fx/embers.js — частицы-искры титульного экрана (план «Переезд
 * на ES», 5.3, задача № 5 очереди): выделено из main.js. Холст и
 * частицы (cv/ctx/parts/DPR), их создание и отрисовка (spawnPart/
 * sizeCanvas/drawEmbers). */`,
  boot: `/* js/app/boot.js — точка сборки приложения (план «Переезд на ES»,
 * 5.3, задача № 5 очереди): выделено из main.js. Новая игра и её
 * стартовый запрос (requestStartGame/newGame), выход на титульный экран
 * (goTitle), финиш партии (gameOverFn), пауза (pauseGame),
 * авторасстановка свободных жителей (assignIdle), быстрый крафт
 * (runQuickCraft), слушатели resize/matchMedia/beforeunload.
 * Стартовая последовательность boot() осталась в main.js: вызов из
 * тела модуля в середине цикла загрузки ловил TDZ (правило 11.2 плана),
 * из корня графа она выполняется после инициализации всех модулей. */`,
};

/* Вставки нового кода (сеттеры, правило 16.4) */
const APPEND = {
  title: `
function setTitleDiff(v) {
  titleDiff = v;
}
function setTitleSex(v) {
  titleSex = v;
}
`,
  loop: `
/* Сброс накопителей цикла из чужих модулей — сеттерами (16.4):
 * newGame/resumeGame зовут resetLoopTimers, goTitle — resetLoopAcc,
 * диспетчер скорости в main.js — setLastVisSpeed. */
function resetLoopTimers() {
  last = performance.now();
  acc = 0;
  mapAcc = 0;
}
function resetLoopAcc() {
  acc = 0;
  mapAcc = 0;
}
function setLastVisSpeed(v) {
  lastVisSpeed = v;
}
`,
};

const depth = { boot: 1, saveflow: 1, loop: 1, title: 1, fx: 2 };
const fixSpec = (spec, m) => {
  const back = "../".repeat(depth[m]);
  return spec.replace(/^\.\//, back);
};
const sibSpec = (m, from) => {
  const target = FILE_OF[m];
  const rel = path
    .relative(path.dirname(path.join(ROOT, "js", FILE_OF[from])), path.join(ROOT, "js", target))
    .split(path.sep)
    .join("/");
  return "./" + rel;
};
const fmtImport = (names, spec) =>
  `import {\n  ${[...names].sort().join(", ")},\n} from "${spec}";\n`;

for (const m of Object.values(modules)) {
  /* внешние импорты — как в исходном main.js (порядок первого появления) */
  const groups = new Map();
  for (const n of m.extUse) {
    const spec = fixSpec(externalImports.get(n), m.name);
    if (!groups.has(spec)) groups.set(spec, new Set());
    groups.get(spec).add(n);
  }
  /* импортёры из соседних app/*-модулей */
  const sib = new Map();
  for (const n of m.sibUse) {
    const owner = ASSIGN[n] || NEW_NAMES[n];
    if (owner === m.name) continue;
    const spec = sibSpec(owner, m.name);
    if (!sib.has(spec)) sib.set(spec, new Set());
    sib.get(spec).add(n);
  }
  const extList = [...groups.entries()].sort(
    (a, b) => EXT_ORDER.indexOf(a[0].replace(/^(\.\.\/)+/, "./")) -
      EXT_ORDER.indexOf(b[0].replace(/^(\.\.\/)+/, "./")),
  );
  const body = m.chunks.map((c) => cleanPrefix(c.prefix) + c.text).join("\n\n");
  const out =
    `"use strict";\n` +
    HEADER[m.name] + "\n" +
    extList.map(([spec, names]) => fmtImport(names, spec)).join("") +
    (sib.size ? "\n" : "") +
    [...sib.entries()].map(([spec, names]) => fmtImport(names, spec)).join("") +
    `\n${body}\n` +
    (APPEND[m.name] ? APPEND[m.name] : "") +
    (exportsOf(m).length ? `export {\n  ${exportsOf(m).join(", ")},\n};\n` : "");
  const p = path.join(ROOT, "js", FILE_OF[m.name]);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, out);
  parse(out); // синтаксическая проверка
  console.log(
    `js/${FILE_OF[m.name]}: ${m.chunks.length} кусков, ${exportsOf(m).length} экспортов, ${out.split("\n").length} строк`,
  );
}

function cleanPrefix(prefix) {
  const lines = prefix.split("\n");
  const isComment = (l) =>
    l.trim() === "" || /^(\/\/|\/\*|\*)/.test(l.trim());
  let last = -1;
  for (let i = 0; i < lines.length; i++) if (!isComment(lines[i])) last = i;
  const kept = lines.slice(last + 1);
  while (kept.length && kept[0].trim() === "") kept.shift();
  const cleaned = kept.join("\n");
  return cleaned ? cleaned + "\n" : "";
}

/* ---------- 9. Новый js/main.js ---------- */
{
  const groups = new Map();
  for (const n of mainNeeds.ext) {
    const spec = externalImports.get(n);
    if (!groups.has(spec)) groups.set(spec, new Set());
    groups.get(spec).add(n);
  }
  const sib = new Map();
  for (const n of mainNeeds.sib) {
    const owner = ASSIGN[n] || NEW_NAMES[n];
    const spec = "./" + FILE_OF[owner];
    if (!sib.has(spec)) sib.set(spec, new Set());
    sib.get(spec).add(n);
  }
  const imports =
    [...groups.entries()]
      .sort((a, b) => EXT_ORDER.indexOf(a[0]) - EXT_ORDER.indexOf(b[0]))
      .map(([spec, names]) => fmtImport(names, spec)).join("") +
    "\n" +
    [...sib.entries()].map(([spec, names]) => fmtImport(names, spec)).join("");
  const header = `/* js/main.js — точка входа (план «Переезд на ES», разделы 4 и 5.3,
 * задача № 5): диспетчеры ввода (click/change/input/keydown) и подключение
 * app/*. Игровая логика разложена по модулям: app/boot.js (сборка
 * приложения), app/saveflow.js (сохранения), app/loop.js (цикл),
 * app/fx/embers.js (частицы), app/title.js (экран старта). */\n`;
  const out = `"use strict";\n` + header + imports + `\n${leftover}\n`;
  fs.writeFileSync(path.join(ROOT, "js/main.js"), out);
  parse(out);
  console.log("js/main.js переписан:", out.split("\n").length, "строк");
}

/* ---------- 10. Переписать импортёры js/* ---------- */
const OWNER_OF = (n) => ASSIGN[n];
let rewritten = 0;
for (const rel of importers) {
  if (!rel.startsWith("js/")) continue;
  const p = path.join(ROOT, rel);
  let src = fs.readFileSync(p, "utf8");
  const imps = [];
  for (const n of parse(src).body)
    if (n.type === "ImportDeclaration" && mainRe.test(n.source.value))
      imps.push(n);
  if (!imps.length) continue;
  if (imps.length > 1) throw new Error(rel + ": несколько import из main.js");
  const n = imps[0];
  const names = n.specifiers.map((s) => s.imported.name);
  for (const x of names)
    if (!OWNER_OF(x)) throw new Error(rel + ": имя без владельца: " + x);
  const byMod = new Map();
  for (const x of names) {
    if (!byMod.has(OWNER_OF(x))) byMod.set(OWNER_OF(x), []);
    byMod.get(OWNER_OF(x)).push(x);
  }
  const repl = [...byMod.entries()]
    .sort((a, b) => MODULES.indexOf(a[0]) - MODULES.indexOf(b[0]))
    .map(([mod, ns]) => {
      /* относительный путь от каталога импортёра к js/app/* */
      let relSpec = path
        .relative(path.dirname(rel), path.join("js", FILE_OF[mod]))
        .split(path.sep)
        .join("/");
      if (!relSpec.startsWith(".")) relSpec = "./" + relSpec;
      return `import {\n  ${[...ns].sort().join(", ")},\n} from "${relSpec}";`;
    })
    .join("\n");
  src = src.slice(0, n.start) + repl + src.slice(n.end);
  fs.writeFileSync(p, src);
  parse(src);
  rewritten++;
  console.log("импортёр переписан:", rel, "->", names.join(", "));
}
if (rewritten !== 8) throw new Error("Ожидалось 8 импортёров, переписано " + rewritten);

/* ---------- 11. Тесты: vi.mock и стабы ---------- */
const MOCK_OLD = `vi.mock("../js/main.js", () => import("./stubs/main.js"));`;
const MOCK_NEW =
  `vi.mock("../js/app/boot.js", () => import("./stubs/boot.js"));\n` +
  `vi.mock("../js/app/saveflow.js", () => import("./stubs/saveflow.js"));`;
let mocked = 0;
for (const rel of importers) {
  if (!rel.startsWith("test/")) continue;
  const p = path.join(ROOT, rel);
  const src = fs.readFileSync(p, "utf8");
  if (!src.includes(MOCK_OLD)) continue;
  if (src.split(MOCK_OLD).length > 2)
    throw new Error(rel + ": строка мока встречается дважды");
  fs.writeFileSync(p, src.replace(MOCK_OLD, MOCK_NEW));
  mocked++;
}
console.log("Файлов с vi.mock обновлено:", mocked, "(ожидалось 34)");
if (mocked !== 34) throw new Error("Ожидалось 34 мока, обновлено " + mocked);

fs.writeFileSync(
  path.join(ROOT, "test/stubs/boot.js"),
  `/* Автогенерированный стаб js/app/boot.js для тестов (был стабом main.js,
 * см. раздел 16.6 плана): реальный модуль не грузится. */
import {
  S,
} from "../../js/state.js";

/* Повторяет заглушку из старого test/stubs/main.js: помечает S.gameOver,
 * не трогая DOM. */
export function gameOverFn(reason) {
  if (S) {
    S.gameOver = { reason };
    S.succession = null;
    S.pendingDecision = null;
  }
}
export const pauseGame = () => {};
export const runQuickCraft = () => {};
`,
);
fs.writeFileSync(
  path.join(ROOT, "test/stubs/saveflow.js"),
  `/* Автогенерированный стаб js/app/saveflow.js для тестов (был стабом
 * main.js, см. раздел 16.6 плана): реальный модуль не грузится. */
export const save = () => {};
`,
);
fs.unlinkSync(path.join(ROOT, "test/stubs/main.js"));
console.log("test/stubs/{boot,saveflow}.js записаны, stubs/main.js удалён");

/* test/main.test.mjs: деструктуризация из новых модулей */
{
  const p = path.join(ROOT, "test/main.test.mjs");
  const src = fs.readFileSync(p, "utf8");
  const OLD =
    `const { newGame, tick, subTick, buildSavePayload, loadSaveFromJsonText } =\n  await import("../js/main.js");`;
  const NEW =
    `const { newGame } = await import("../js/app/boot.js");\n` +
    `const { tick, subTick } = await import("../js/app/loop.js");\n` +
    `const { buildSavePayload, loadSaveFromJsonText } = await import("../js/app/saveflow.js");`;
  if (!src.includes(OLD)) throw new Error("main.test.mjs: паттерн не найден");
  fs.writeFileSync(p, src.replace(OLD, NEW));
  console.log("test/main.test.mjs обновлён");
}
console.log("Готово.");
