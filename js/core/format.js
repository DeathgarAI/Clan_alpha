"use strict";
/* core/format.js — форматирование чисел и очистка текста (раздел 5.5 плана:
 * выделено из util.js). */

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

export {
  esc, fmt, fmt1, sanitizeLogHtml, sanitizeName,
};
