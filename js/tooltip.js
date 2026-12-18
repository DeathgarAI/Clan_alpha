"use strict";

/* ============================ ТУЛТИПЫ: элемент #tip, таймеры показа/блокировки, показ/скрытие/планирование подсказок (перенесено из ui.js) ============================ */
/* TDZ-фикс этапа ESM (7.2, п. 8): берём элемент напрямую, а не через $ из util.js —
 * при цикле ui.js ↔ tooltip.js тело tooltip.js исполняется раньше тела util.js. */
const tip = document.getElementById("tip");

let tipShowTimer = null;

let tipLockTimer = null;

let tipLocked = false;

let tipPendingEl = null;

let tipSourceEl = null;

let tipContainer = null;

let tipMatchKey = null;

const TIP_SHOW_DELAY = 250;

const TIP_LOCK_DELAY = 220;

const SCROLL_KEYS = new Set([
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "PageUp",
  "PageDown",
  "Home",
  "End",
]);

function cancelShowTip() {
  if (tipShowTimer) {
    clearTimeout(tipShowTimer);
    tipShowTimer = null;
  }
  tipPendingEl = null;
}

function resetTipLock() {
  if (tipLockTimer) {
    clearTimeout(tipLockTimer);
    tipLockTimer = null;
  }
  tipLocked = false;
  tip.classList.remove("tip-locking", "tip-locked");
}

function hideTip() {
  cancelShowTip();
  resetTipLock();
  tip.style.display = "none";
  tip.classList.remove("has-wiki");
  tipSourceEl = null;
  tipContainer = null;
  tipMatchKey = null;
}

function isImportantTip(el) {
  if (!el) return false;
  if (el.dataset.tipImp === "1") return true;
  if (el.closest("#status") || el.closest("header")) return true;
  if (
    el.classList.contains("stat-alert") ||
    el.classList.contains("stat-inf") ||
    el.classList.contains("lack") ||
    el.classList.contains("blocked") ||
    el.classList.contains("locked") ||
    el.classList.contains("warn") ||
    el.classList.contains("bad")
  ) {
    return true;
  }
  if (el.matches('[data-a="ent"], [data-a="toggleAmb"], .diff')) return true;
  return false;
}

function canShowTipFor(el) {
  if (!el || !el.isConnected) return false;
  const mode = typeof getPref === "function" ? getPref("tipMode") : "all";
  if (mode === "off") return false;
  if (mode === "important" && !isImportantTip(el)) return false;
  const inTut = typeof tutActive !== "undefined" && tutActive;
  if (inTut) {
    const step =
      typeof currentTutStep === "function"
        ? currentTutStep()
        : typeof TUT_STEPS !== "undefined" && TUT_STEPS[tutIndex];
    const targ = step && step.target;
    if (!targ || !el.closest(targ)) return false;
  }
  return true;
}

function showTipFor(el) {
  if (!canShowTipFor(el)) {
    hideTip();
    return;
  }
  if (el === tipSourceEl && tip.style.display === "block") return;

  resetTipLock();
  tipSourceEl = el;
  tipContainer = el.closest(
    "#status, #rulerCard, #objCard, #tabs, #panel, #warBanner, #decision, header",
  );
  tipMatchKey = {
    id: el.id || "",
    wiki: el.dataset.wiki || "",
    a: el.dataset.a || "",
    did: el.dataset.id || "",
    head: (el.textContent || "").trim().split(/\s+/)[0] || "",
  };
  const inTut = typeof tutActive !== "undefined" && tutActive;
  let html = el.dataset.tip || "";
  const wk = el.dataset.wiki;
  let hasWikiLink = false;
  if (wk && !inTut && typeof WIKI !== "undefined") {
    const [c, k] = wk.split(":");
    const C = WIKI[c],
      A = C && C.articles[k];
    if (A) {
      html += `<div class="tip-wiki"><a data-wl="${wk}" title="Открыть в Кодексе">📖 ${esc(A.title)} →</a></div>`;
      hasWikiLink = true;
    }
  }
  const cRes = el.dataset.craftRes,
    cNeed = Number(el.dataset.craftNeed || 0);
  if (cRes && cNeed > 0 && !inTut && RES[cRes]) {
    const out = el.dataset.craftOut || cNeed;
    html += `<div class="tip-craft"><button type="button" class="btn btn-g btn-s" data-tip-craft="${cRes}:${cNeed}">⚒️ Создать +${out} ${RES[cRes][1]}</button></div>`;
  }
  html += `<div class="tip-lockbar"><i></i></div>`;

  tip.innerHTML = html;
  tip.style.display = "block";
  tip.classList.toggle("has-wiki", hasWikiLink || !!(cRes && cNeed > 0));

  const r = el.getBoundingClientRect();
  const tipW = tip.offsetWidth || 290;
  let x = Math.round(
    clamp(r.left + r.width / 2 - tipW / 2, 8, window.innerWidth - tipW - 12),
  );
  let y = Math.round(r.bottom + 8);
  let pos = "below";
  if (y + (tip.offsetHeight || 80) + 12 > window.innerHeight) {
    y = Math.round(r.top - (tip.offsetHeight || 80) - 8);
    pos = "above";
  }
  if (y < 8) y = 8;
  tip.dataset.pos = pos;
  tip.style.left = x + "px";
  tip.style.top = y + "px";

  // Появляется полупрозрачной (.tip-locking), через 220мс становится чёткой (.tip-locked)
  void tip.offsetWidth;
  tip.classList.add("tip-locking");
  tipLockTimer = setTimeout(() => {
    tipLockTimer = null;
    if (tip.style.display === "block" && tipSourceEl === el) {
      tipLocked = true;
      tip.classList.remove("tip-locking");
      tip.classList.add("tip-locked");
    }
  }, TIP_LOCK_DELAY);

  tip.querySelectorAll("[data-wl]").forEach((a) => {
    a.onclick = (ev) => {
      ev.preventDefault();
      const [cc, kk] = a.dataset.wl.split(":");
      if (typeof openWiki === "function") {
        openWiki(cc, kk);
        hideTip();
      }
    };
  });
  tip.querySelectorAll("[data-tip-craft]").forEach((b) => {
    b.onclick = (ev) => {
      ev.preventDefault();
      const [id, need] = b.dataset.tipCraft.split(":");
      const srcEl = tipSourceEl || b;
      hideTip();
      if (typeof runQuickCraft === "function")
        runQuickCraft(id, Number(need), srcEl);
    };
  });
}

function scheduleShowTip(el) {
  if (!canShowTipFor(el)) return;
  if (el === tipSourceEl && tip.style.display === "block") return;
  if (el === tipPendingEl && tipShowTimer) return;

  // Если перешли на другой элемент — старую подсказку и прошлый таймер сразу сбрасываем
  hideTip();
  tipPendingEl = el;
  tipShowTimer = setTimeout(() => {
    tipShowTimer = null;
    const target = tipPendingEl;
    tipPendingEl = null;
    if (!target || !target.isConnected) return;
    if (typeof pointerHeld !== "undefined" && pointerHeld) return;
    showTipFor(target);
  }, TIP_SHOW_DELAY);
}

function syncTip() {
  if (tip.style.display !== "block" || !tipSourceEl) return;
  if (tipSourceEl.isConnected) return;
  if (!tip.matches(":hover")) {
    hideTip();
    return;
  }
  let nextEl = null;
  if (tipContainer && tipContainer.isConnected && tipMatchKey) {
    if (tipMatchKey.id) {
      nextEl = document.getElementById(tipMatchKey.id);
    } else {
      const cands = tipContainer.querySelectorAll("[data-tip]");
      for (const c of cands) {
        if (
          (c.dataset.wiki || "") === tipMatchKey.wiki &&
          (c.dataset.a || "") === tipMatchKey.a &&
          (c.dataset.id || "") === tipMatchKey.did &&
          ((c.textContent || "").trim().split(/\s+/)[0] || "") ===
            tipMatchKey.head
        ) {
          nextEl = c;
          break;
        }
      }
    }
  }
  if (!nextEl) {
    hideTip();
    return;
  }
  const wasLocked = tipLocked;
  showTipFor(nextEl);
  if (wasLocked && tip.style.display === "block") {
    if (tipLockTimer) {
      clearTimeout(tipLockTimer);
      tipLockTimer = null;
    }
    tipLocked = true;
    tip.classList.remove("tip-locking");
    tip.classList.add("tip-locked");
  }
}

function dismissTipOnScroll() {
  hideTip();
  document.body.classList.add("is-scrolling");
}

function showTipAt(cx, cy, html) {
  if (typeof getPref === "function" && getPref("tipMode") === "off") {
    hideTip();
    return;
  }
  cancelShowTip();
  resetTipLock();
  const tip = $("tip");
  tip.classList.remove("has-wiki");
  tip.innerHTML = html;
  tip.style.display = "block";
  let x = clamp(cx + 14, 8, window.innerWidth - 300),
    y = cy + 16;
  if (y + 110 > window.innerHeight) y = cy - tip.offsetHeight - 10;
  tip.style.left = x + "px";
  tip.style.top = Math.max(8, y) + "px";
}

/* === БЕЗОПАСНЫЙ ЭКСПОРТ ДЛЯ VITEST (в браузере module не определён, блок пропускается) === */
/* === НЕ УДАЛЯТЬ, НУЖНО ДЛЯ ТЕСТИРОВАНИЯ === */
if (typeof module !== "undefined" && module.exports) {
  Object.assign(globalThis, {
    tip,
    tipShowTimer,
    tipLockTimer,
    tipLocked,
    tipPendingEl,
    tipSourceEl,
    TIP_SHOW_DELAY,
    TIP_LOCK_DELAY,
    SCROLL_KEYS,
    cancelShowTip,
    resetTipLock,
    hideTip,
    isImportantTip,
    canShowTipFor,
    showTipFor,
    scheduleShowTip,
    dismissTipOnScroll,
    showTipAt,
    syncTip,
  });
  module.exports = {
    tip,
    tipShowTimer,
    tipLockTimer,
    tipLocked,
    tipPendingEl,
    tipSourceEl,
    TIP_SHOW_DELAY,
    TIP_LOCK_DELAY,
    SCROLL_KEYS,
    cancelShowTip,
    resetTipLock,
    hideTip,
    isImportantTip,
    canShowTipFor,
    showTipFor,
    scheduleShowTip,
    dismissTipOnScroll,
    showTipAt,
    syncTip,
  };
}
