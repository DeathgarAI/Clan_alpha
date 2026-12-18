/* scan_top_tdz.mjs — поиск TDZ-рисков на верхнем уровне модулей:
 * выражения и инициализаторы верхнего уровня, ссылающиеся на ЧУЖИЕ
 * const/let/class (не функции). В цикле такой файл может выполниться
 * раньше инициализации цели.
 */
import * as acorn from "acorn";
import fs from "node:fs";
import path from "node:path";

const ROOT = new URL("..", import.meta.url).pathname.replace(/\/$/, "");
const JS = path.join(ROOT, "js");
const read = (p) => fs.readFileSync(p, "utf8");
const jsFiles = fs.readdirSync(JS).filter((f) => f.endsWith(".js")).sort();

const FUNCTION_TYPES = new Set(["FunctionDeclaration", "FunctionExpression", "ArrowFunctionExpression"]);
function collectPattern(pat, set) {
  if (!pat) return;
  switch (pat.type) {
    case "Identifier": set.add(pat.name); break;
    case "ObjectPattern": for (const p of pat.properties) collectPattern(p.value || p.argument, set); break;
    case "ArrayPattern": for (const el of pat.elements) collectPattern(el, set); break;
    case "AssignmentPattern": collectPattern(pat.left, set); break;
    case "RestElement": collectPattern(pat.argument, set); break;
  }
}
/* все объявления внутри поддерева (для локальности) */
function collectAllDecls(node, set) {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) { for (const c of node) collectAllDecls(c, set); return; }
  if (typeof node.type !== "string") return;
  switch (node.type) {
    case "VariableDeclarator": collectPattern(node.id, set); break;
    case "FunctionDeclaration": if (node.id) set.add(node.id.name); break;
    case "ClassDeclaration": if (node.id) set.add(node.id.name); break;
    case "CatchClause": if (node.param) collectPattern(node.param, set); break;
  }
  for (const k in node) {
    if (["type", "start", "end", "loc", "id"].includes(k)) continue;
    collectAllDecls(node[k], set);
  }
}
function isRef(node, parent, key) {
  if (!parent) return true;
  switch (parent.type) {
    case "MemberExpression": return key === "object" || (parent.computed && key === "property");
    case "Property": return key === "value" || parent.computed;
    case "LabeledStatement": case "BreakStatement": case "ContinueStatement": return key !== "label";
    default: return true;
  }
}
/* обход без входа в тела функций: находим свободные идентификаторы,
 * исполняемые в момент оценки модуля */
function freeTopRefs(node, parent, key, locals, out) {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) { node.forEach((c) => freeTopRefs(c, parent, key, locals, out)); return; }
  if (typeof node.type !== "string") return;
  if (FUNCTION_TYPES.has(node.type)) {
    // параметры и тело не исполняются на верхнем уровне — не входим
    return;
  }
  if (node.type === "Identifier" && isRef(node, parent, key)) {
    if (!locals.has(node.name)) out.push({ name: node.name, start: node.start });
  }
  for (const k in node) freeTopRefs(node[k], node, k, locals, out);
}

/* владелец + вид объявления */
const ownerOf = {};
const declKind = {};
for (const f of jsFiles) {
  const ast = acorn.parse(read(path.join(JS, f)), { ecmaVersion: "latest", sourceType: "script" });
  for (const st of ast.body) {
    if (st.type === "VariableDeclaration")
      for (const d of st.declarations) {
        collectPattern(d.id, new Set());
        for (const n of flatNames(d.id)) { ownerOf[n] = f; declKind[n] = st.kind; }
      }
    else if (st.type === "FunctionDeclaration" && st.id) { ownerOf[st.id.name] = f; declKind[st.id.name] = "function"; }
    else if (st.type === "ClassDeclaration" && st.id) { ownerOf[st.id.name] = f; declKind[st.id.name] = "class"; }
  }
}
function flatNames(pat, acc = []) {
  if (!pat) return acc;
  switch (pat.type) {
    case "Identifier": acc.push(pat.name); break;
    case "ObjectPattern": for (const p of pat.properties) flatNames(p.value || p.argument, acc); break;
    case "ArrayPattern": for (const el of pat.elements) flatNames(el, acc); break;
    case "AssignmentPattern": flatNames(pat.left, acc); break;
    case "RestElement": flatNames(pat.argument, acc); break;
  }
  return acc;
}

console.log("=== TDZ-риски на верхнем уровне (чужие const/let/class) ===");
let found = 0;
for (const f of jsFiles) {
  const src = read(path.join(JS, f));
  const ast = acorn.parse(src, { ecmaVersion: "latest", sourceType: "script" });
  const topLocals = new Set();
  for (const st of ast.body) {
    if (st.type === "VariableDeclaration") for (const d of st.declarations) for (const n of flatNames(d.id)) topLocals.add(n);
    else if ((st.type === "FunctionDeclaration" || st.type === "ClassDeclaration") && st.id) topLocals.add(st.id.name);
  }
  for (const st of ast.body) {
    let exprs = [];
    if (st.type === "VariableDeclaration") exprs = st.declarations.map((d) => d.init).filter(Boolean);
    else if (st.type === "ExpressionStatement") exprs = [st.expression];
    else continue;
    const refs = [];
    const locals = new Set(topLocals);
    collectAllDecls(st, locals); // локальные вспомогательные внутри выражения
    for (const e of exprs) freeTopRefs(e, null, null, locals, refs);
    const line0 = src.slice(0, st.start).split("\n").length;
    for (const r of refs) {
      const owner = ownerOf[r.name];
      if (!owner || owner === f) continue;
      const kind = declKind[r.name];
      if (kind === "function") continue; // объявления функций поднимаются
      if (topLocals.has(r.name)) continue;
      found++;
      const line = line0; // приблизительно
      console.log(`${f}:${line}  ${r.name} → ${owner} (${kind})`);
    }
  }
}
console.log(found === 0 ? "рисков не найдено" : `итого: ${found}`);
