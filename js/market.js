"use strict";
/* ============================ КУПЕЧЕСКАЯ ЛАВКА / РЫНОК ============================ */

const MARKET_GOODS = [
  { id: "grain", base: 1.5 },
  { id: "meat", base: 2.0 },
  { id: "berries", base: 1.6 },
  { id: "wood", base: 2.0 },
  { id: "stone", base: 2.0 },
  { id: "flint", base: 2.0 },
  { id: "clay", base: 2.5 },
  { id: "fiber", base: 2.0 },
  { id: "herbs", base: 3.5 },
  { id: "hides", base: 3.5 },
  { id: "cloth", base: 5.0, reqTech: "loom" },
  { id: "coal", base: 4.0, reqTech: "copper_t" },
  { id: "copperOre", base: 3.0, reqTech: "mining" },
  { id: "tinOre", base: 5.0, reqTech: "copper_t" },
  { id: "copper", base: 7.0, reqTech: "copper_t" },
  { id: "bronze", base: 12.0, reqTech: "bronze_t" },
  { id: "ironOre", base: 4.5, reqTech: "iron_t" },
  { id: "iron", base: 11.0, reqTech: "iron_t" },
  { id: "steel", base: 20.0, reqTech: "steel_t" },
  { id: "glass", base: 10.0, reqTech: "glass_t" },
  { id: "paper", base: 2.5, reqTech: "paper_t" },
  { id: "book", base: 14.0, reqTech: "paper_t" },
  { id: "saltpeter", base: 7.0, reqTech: "gunpowder" },
  { id: "sulfur", base: 7.0, reqTech: "gunpowder" },
  { id: "oil", base: 8.0, reqTech: "petrochem" },
];

const marketUnlocked = () => !!(S && has("coin"));

function marketGoodsList() {
  if (!S) return [];
  return MARKET_GOODS.filter((g) => {
    if (!RES[g.id]) return false;
    if (g.reqTech && !has(g.reqTech)) return false;
    if (g.minEra != null && S.era < g.minEra) return false;
    return true;
  });
}

function marketRates() {
  if (!S) return { buyMult: 1.35, sellMult: 0.65 };
  let spreadBonus = 0;
  if (has("coin")) spreadBonus += 0.05;
  if (has("banking")) spreadBonus += 0.12;
  spreadBonus += Math.min(0.08, effBcount("port") * 0.04);
  const buyMult = Math.max(1.15, 1.4 - spreadBonus);
  const sellMult = Math.min(0.8, 0.6 + spreadBonus);
  return { buyMult, sellMult };
}

function marketPrice(resId, side = "buy") {
  const g = MARKET_GOODS.find((x) => x.id === resId);
  if (!g) return 0;
  const { buyMult, sellMult } = marketRates();
  const raw = g.base * (side === "buy" ? buyMult : sellMult);
  return Math.max(0.5, Math.round(raw * 10) / 10);
}

function marketAnnualCap() {
  if (!S || !has("coin")) return 0;
  const routes =
    S.world && Array.isArray(S.world.ents)
      ? S.world.ents.filter((e) => e.status === "trade" || e.status === "union")
          .length
      : 0;
  const st = Math.min(12, S.stage || 0);
  const era = Math.max(0, S.era || 0);
  const stageBase = Math.round(80 * Math.pow(1.45, st));
  const eraBonus = era * 45 + Math.pow(Math.max(0, era - 2), 2) * 20;
  const infraMult =
    (has("banking") ? 1.5 : 1) *
    (has("railway") ? 1.25 : 1) *
    (has("ocean") ? 1.2 : 1);
  return Math.round(
    (stageBase + eraBonus + effBcount("port") * 80 + routes * 50) * infraMult,
  );
}

function marketRemaining() {
  if (!S) return 0;
  return Math.max(0, marketAnnualCap() - (S.marketUsed || 0));
}

function marketMaxBuy(resId) {
  if (!marketUnlocked()) return 0;
  const unit = marketPrice(resId, "buy");
  if (!(unit > 0)) return 0;
  const budget = Math.min(stock("coins"), marketRemaining());
  let n = Math.max(0, Math.floor((budget + 1e-6) / unit));
  while (n > 0 && Math.round(unit * n * 100) / 100 > budget + 1e-6) n--;
  return n;
}

function marketMaxSell(resId) {
  if (!marketUnlocked()) return 0;
  const unit = marketPrice(resId, "sell");
  if (!(unit > 0)) return 0;
  const byStock = Math.max(0, Math.floor(stock(resId) + 1e-6));
  const rem = marketRemaining();
  let n = Math.min(byStock, Math.max(0, Math.floor((rem + 1e-6) / unit)));
  while (n > 0 && Math.round(unit * n * 100) / 100 > rem + 1e-6) n--;
  return n;
}

function marketBuy(resId, qty) {
  if (!marketUnlocked())
    return { ok: false, why: "Требуется технология «Монета»" };
  const n = Math.floor(Number(qty) || 0);
  if (n <= 0) return { ok: false, why: "Некорректное количество" };
  const g = marketGoodsList().find((x) => x.id === resId);
  if (!g) return { ok: false, why: "Этот товар сейчас недоступен у купцов" };
  const unit = marketPrice(resId, "buy");
  const cost = Math.round(unit * n * 100) / 100;
  if (stock("coins") + 1e-6 < cost)
    return { ok: false, why: `Недостаточно монет (нужно ${cost} 🪙)` };
  if (marketRemaining() + 1e-6 < cost)
    return {
      ok: false,
      why: `Годовой лимит рынка исчерпан (осталось ${marketRemaining().toFixed(1)} 🪙)`,
    };
  addRes("coins", -cost);
  addRes(resId, n);
  S.marketUsed = (S.marketUsed || 0) + cost;
  if (typeof log === "function") {
    log(
      "world",
      "🪙",
      `Куплено на рынке: <b>${RES[resId][1]} ${RES[resId][0]}</b> ×${n} за ${cost.toFixed(1)} 🪙.`,
    );
  }
  return { ok: true, cost, qty: n };
}

function marketSell(resId, qty) {
  if (!marketUnlocked())
    return { ok: false, why: "Требуется технология «Монета»" };
  const n = Math.floor(Number(qty) || 0);
  if (n <= 0) return { ok: false, why: "Некорректное количество" };
  const g = marketGoodsList().find((x) => x.id === resId);
  if (!g) return { ok: false, why: "Купцы не скупают этот товар" };
  if (stock(resId) + 1e-6 < n)
    return {
      ok: false,
      why: `Недостаточно товара «${RES[resId][0]}» (нужно ${n})`,
    };
  const unit = marketPrice(resId, "sell");
  const gain = Math.round(unit * n * 100) / 100;
  if (marketRemaining() + 1e-6 < gain)
    return {
      ok: false,
      why: `Годовой лимит рынка исчерпан (осталось ${marketRemaining().toFixed(1)} 🪙)`,
    };
  addRes(resId, -n);
  addRes("coins", gain);
  S.marketUsed = (S.marketUsed || 0) + gain;
  if (typeof log === "function") {
    log(
      "world",
      "🪙",
      `Продано на рынке: <b>${RES[resId][1]} ${RES[resId][0]}</b> ×${n} за +${gain.toFixed(1)} 🪙.`,
    );
  }
  return { ok: true, gain, qty: n };
}

let mktFilter = "all";

function openMarketModal(filter) {
  if (!S) return;
  if (!marketUnlocked()) {
    if (typeof toast === "function")
      toast("Рынок откроется после изучения технологии «Монета»", "warn", "🪙");
    return;
  }
  if (filter) mktFilter = filter;
  const cap = marketAnnualCap();
  const rem = marketRemaining();
  const { buyMult, sellMult } = marketRates();
  const coins = stock("coins");
  const cats = {
    all: "Все",
    food: "🍖 Пища",
    mat: "🌲 Сырьё и металлы",
  };
  const list = marketGoodsList().filter((g) => {
    const r = RES[g.id];
    if (!r) return false;
    if (mktFilter === "food") return r[2] === "food";
    if (mktFilter === "mat") return r[2] !== "food";
    return true;
  });

  const rowsHtml = list
    .map((g) => {
      const r = RES[g.id];
      const have = stock(g.id);
      const bP = marketPrice(g.id, "buy");
      const sP = marketPrice(g.id, "sell");
      const maxB = marketMaxBuy(g.id);
      const maxS = marketMaxSell(g.id);
      const bBtns = [1, 10, 100]
        .map((q) => {
          const c = Math.round(bP * q * 100) / 100;
          const ok = q <= maxB;
          return `<button class="btn btn-s ${ok && q === 1 ? "btn-g" : ""}" data-a="marketBuy" data-id="${g.id}" data-n="${q}" ${ok ? "" : "disabled"} title="Купить ${q} за ${c.toFixed(1)} 🪙">+${q}</button>`;
        })
        .join("");
      const sBtns = [1, 10, 100]
        .map((q) => {
          const gain = Math.round(sP * q * 100) / 100;
          const ok = q <= maxS;
          return `<button class="btn btn-s" data-a="marketSell" data-id="${g.id}" data-n="${q}" ${ok ? "" : "disabled"} title="Продать ${q} за +${gain.toFixed(1)} 🪙">−${q}</button>`;
        })
        .join("");
      const bMaxCost = Math.round(bP * maxB * 100) / 100;
      const sMaxGain = Math.round(sP * maxS * 100) / 100;
      return `<div class="dip-row">
        <div class="dip-meta">
          <div><b>${r[1]} ${r[0]}</b> <span class="hint mono">(на складе: ${fmt(have)})</span></div>
          <div class="hint">Покупка: <b class="warn">${bP.toFixed(1)} 🪙</b> · Продажа: <b class="ok">${sP.toFixed(1)} 🪙</b></div>
        </div>
        <div class="dip-btns" style="flex-direction:column;align-items:flex-end;gap:4px">
          <div style="display:flex;gap:4px;align-items:center;flex-wrap:wrap;justify-content:flex-end">
            <span class="hint">Купить:</span>${bBtns}
            <button class="btn btn-s" data-a="marketBuy" data-id="${g.id}" data-n="${maxB}" ${maxB > 0 ? "" : "disabled"} title="Купить максимум: ${maxB} за ${bMaxCost.toFixed(1)} 🪙">Макс (${maxB})</button>
            <input type="number" class="mkt-in" data-side="buy" data-id="${g.id}" min="1" max="${Math.max(1, maxB)}" value="${maxB > 0 ? Math.min(10, maxB) : 0}" ${maxB > 0 ? "" : "disabled"} style="width:58px;padding:3px 6px;font-size:12px" aria-label="Количество покупки ${r[0]}">
            <button class="btn btn-s btn-g" data-a="marketBuyCustom" data-id="${g.id}" ${maxB > 0 ? "" : "disabled"} title="Купить указанное количество">✓</button>
          </div>
          <div style="display:flex;gap:4px;align-items:center;flex-wrap:wrap;justify-content:flex-end">
            <span class="hint">Продать:</span>${sBtns}
            <button class="btn btn-s" data-a="marketSell" data-id="${g.id}" data-n="${maxS}" ${maxS > 0 ? "" : "disabled"} title="Продать максимум: ${maxS} за +${sMaxGain.toFixed(1)} 🪙">Макс (${maxS})</button>
            <input type="number" class="mkt-in" data-side="sell" data-id="${g.id}" min="1" max="${Math.max(1, maxS)}" value="${maxS > 0 ? Math.min(10, maxS) : 0}" ${maxS > 0 ? "" : "disabled"} style="width:58px;padding:3px 6px;font-size:12px" aria-label="Количество продажи ${r[0]}">
            <button class="btn btn-s" data-a="marketSellCustom" data-id="${g.id}" ${maxS > 0 ? "" : "disabled"} title="Продать указанное количество">✓</button>
          </div>
        </div>
      </div>`;
    })
    .join("");

  const catBtns = Object.entries(cats)
    .map(
      ([id, label]) =>
        `<button class="fchip ${mktFilter === id ? "sel" : ""}" data-a="marketFilter" data-id="${id}">${label}</button>`,
    )
    .join("");

  openModal(`<h2>🪙 Купеческая лавка</h2>
    <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:10px">
      <div>Казна: <b class="gold mono" style="font-size:16px">${coins.toFixed(1)} 🪙</b> <span class="hint">(${fmt1((S.trend && S.trend.coins) || 0)}/сез.)</span></div>
      <div class="hint">Оборот в этом году: <b class="mono">${Math.round(S.marketUsed || 0)} / ${cap} 🪙</b> (осталось <b>${rem.toFixed(0)}</b>)</div>
    </div>
    <p class="hint" style="margin-bottom:10px">Курс: покупка <b>×${buyMult.toFixed(2)}</b> · продажа <b>×${sellMult.toFixed(2)}</b> (улучшается Банками и Портами; оборот сбрасывается каждый Новый год).</p>
    <div class="ch-filters" style="margin-bottom:10px">${catBtns}</div>
    <div class="dip-list" id="mktList" style="max-height:50vh;overflow-y:auto;padding-right:4px">${rowsHtml}</div>
    <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin-top:16px">
      <button class="btn" data-a="openWarehouse">📦 На склад</button>
      <button class="btn btn-p" data-a="modalClose">Закрыть</button>
    </div>`);

  const mktList = $("mktList");
  if (mktList) {
    mktList.addEventListener("input", (e) => {
      const inp = e.target.closest(".mkt-in");
      if (!inp) return;
      const lim =
        inp.dataset.side === "buy"
          ? marketMaxBuy(inp.dataset.id)
          : marketMaxSell(inp.dataset.id);
      if (lim <= 0) {
        inp.value = "0";
        return;
      }
      const raw = Math.floor(Number(inp.value) || 0);
      if (raw > lim) inp.value = String(lim);
      else if (inp.value !== "" && raw < 1) inp.value = "1";
    });
    mktList.addEventListener("keydown", (e) => {
      if (e.key !== "Enter") return;
      const inp = e.target.closest(".mkt-in");
      if (!inp) return;
      e.preventDefault();
      const act =
        inp.dataset.side === "buy" ? "marketBuyCustom" : "marketSellCustom";
      const btn =
        inp.parentElement &&
        inp.parentElement.querySelector(`[data-a="${act}"]`);
      if (btn && !btn.disabled) btn.click();
    });
  }
}

if (typeof module !== "undefined" && module.exports) {
  Object.assign(globalThis, {
    MARKET_GOODS,
    marketUnlocked,
    marketGoodsList,
    marketRates,
    marketPrice,
    marketAnnualCap,
    marketRemaining,
    marketMaxBuy,
    marketMaxSell,
    marketBuy,
    marketSell,
    openMarketModal,
  });
  module.exports = {
    MARKET_GOODS,
    marketUnlocked,
    marketGoodsList,
    marketRates,
    marketPrice,
    marketAnnualCap,
    marketRemaining,
    marketMaxBuy,
    marketMaxSell,
    marketBuy,
    marketSell,
    openMarketModal,
  };
}
