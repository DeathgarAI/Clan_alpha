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
  { id: "paper", base: 6.0, reqTech: "paper_t" },
  { id: "book", base: 24.0, reqTech: "paper_t" },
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
  return Math.round(
    80 +
      (S.stage || 0) * 60 +
      effBcount("port") * 50 +
      routes * 35 +
      (has("banking") ? 120 : 0),
  );
}

function marketRemaining() {
  if (!S) return 0;
  return Math.max(0, marketAnnualCap() - (S.marketUsed || 0));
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
      const bBtns = [1, 5, 10]
        .map((q) => {
          const c = Math.round(bP * q * 100) / 100;
          const ok = coins + 1e-6 >= c && rem + 1e-6 >= c;
          return `<button class="btn btn-s ${ok && q === 1 ? "btn-g" : ""}" data-a="marketBuy" data-id="${g.id}" data-n="${q}" ${ok ? "" : "disabled"} title="Купить ${q} за ${c.toFixed(1)} 🪙">+${q}</button>`;
        })
        .join("");
      const sBtns = [1, 5, 10]
        .map((q) => {
          const gain = Math.round(sP * q * 100) / 100;
          const ok = have + 1e-6 >= q && rem + 1e-6 >= gain;
          return `<button class="btn btn-s" data-a="marketSell" data-id="${g.id}" data-n="${q}" ${ok ? "" : "disabled"} title="Продать ${q} за +${gain.toFixed(1)} 🪙">−${q}</button>`;
        })
        .join("");
      return `<div class="dip-row">
        <div class="dip-meta">
          <div><b>${r[1]} ${r[0]}</b> <span class="hint mono">(на складе: ${fmt(have)})</span></div>
          <div class="hint">Покупка: <b class="warn">${bP.toFixed(1)} 🪙</b> · Продажа: <b class="ok">${sP.toFixed(1)} 🪙</b></div>
        </div>
        <div class="dip-btns">
          <span class="hint">Купить:</span>${bBtns}
          <span class="hint" style="margin-left:4px">Продать:</span>${sBtns}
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
    <div class="dip-list" style="max-height:50vh;overflow-y:auto;padding-right:4px">${rowsHtml}</div>
    <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin-top:16px">
      <button class="btn" data-a="openWarehouse">📦 На склад</button>
      <button class="btn btn-p" data-a="modalClose">Закрыть</button>
    </div>`);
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
    marketBuy,
    marketSell,
    openMarketModal,
  };
}
