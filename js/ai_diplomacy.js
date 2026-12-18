"use strict";
/* ============================ ИИ ДИПЛОМАТИИ СОСЕДЕЙ ============================ */

function playerInfamy() {
  return clamp(Number(S && S.flags && S.flags.infamy) || 0, 0, 60);
}

function addInfamy(amt) {
  if (!S) return;
  if (!S.flags) S.flags = {};
  S.flags.infamy = clamp((S.flags.infamy || 0) + (Number(amt) || 0), 0, 60);
}

function decayInfamy() {
  if (!S || !S.flags || !(S.flags.infamy > 0)) return;
  const r = typeof ruler === "function" ? ruler() : null;
  const dipL = r && r.alive ? lvl(r, "dip") : 0;
  const step = 2 + Math.floor(dipL * 0.5);
  S.flags.infamy = Math.max(0, S.flags.infamy - step);
}

function aiAttitude(e) {
  if (!e) {
    return {
      id: "pragmatic",
      icon: "⚖️",
      n: "Расчётливый",
      cls: "inf",
      desc: "Ищет прямую выгоду",
    };
  }
  if (e.status === "war") {
    return {
      id: "hostile",
      icon: "⚔️",
      n: "Воинственный",
      cls: "bad",
      desc: "Готовится к войне с вами",
    };
  }
  if (e.status === "assimilated" || e.status === "union") {
    return {
      id: "friendly",
      icon: "🤝",
      n: "Единомышленник",
      cls: "ok",
      desc: "Входит в состав державы или унии",
    };
  }
  if (e.status === "vassal" || e.status === "conquered") {
    if ((e.rel || 0) < 25) {
      return {
        id: "hostile",
        icon: "😠",
        n: "Недовольный",
        cls: "bad",
        desc: "Низкая лояльность — замышляет мятеж",
      };
    }
    if ((e.rel || 0) >= 55) {
      return {
        id: "friendly",
        icon: "🤝",
        n: "Лояльный",
        cls: "ok",
        desc: "Исправно признаёт ваше старшинство",
      };
    }
    return {
      id: "wary",
      icon: "⚖️",
      n: "Покорный",
      cls: "warn",
      desc: "Держится в узде вашей силой",
    };
  }

  const p = e.personality || {};
  const aggr = p.aggr != null ? p.aggr : 0.4;
  const ind = p.industry != null ? p.industry : 0.5;
  const caut = p.caution != null ? p.caution : 0.4;
  const pop = Math.max(1, e.pop || 1);
  const food = e.food != null ? e.food : pop * 6;
  const hungry = (e.hunger || 0) > 0 || food < pop * 3;
  const mil = e.mil || 1;
  const rel = e.rel || 0;
  const infamy = playerInfamy();

  const myMil = typeof militaryPower === "function" ? militaryPower() : 0;
  const myDef = typeof defensePower === "function" ? defensePower() : 0;
  const hasOtherThreat =
    S &&
    S.world &&
    Array.isArray(S.world.ents) &&
    S.world.ents.some(
      (o) =>
        o !== e &&
        !["conquered", "assimilated", "vassal", "union"].includes(o.status) &&
        (o.mil || 0) > mil * 1.45 &&
        (o.personality ? o.personality.aggr : 0.4) > 0.5,
    );

  // 1. Напуганный: сильно уступает вашей армии или боится другого хищника
  if (
    rel > -50 &&
    (myMil > Math.max(2, mil * 1.45) || (hasOtherThreat && myMil >= mil * 0.9))
  ) {
    return {
      id: "threatened",
      icon: "😰",
      n: "Напуганный",
      cls: "warn",
      desc: "Опасается сильных армий и ищет безопасности в союзе или торговле",
    };
  }

  // 2. Воинственный: враждебность либо перекос в армию без голода
  if (
    rel < -25 ||
    (!hungry &&
      (e.strategy === "arm" || aggr >= 0.62) &&
      mil >= myDef * 0.7 &&
      rel < 40 &&
      !e.marriedInto)
  ) {
    return {
      id: "hostile",
      icon: "⚔️",
      n: "Воинственный",
      cls: "bad",
      desc: "Стремится к силе и считает мирные сделки невыгодными",
    };
  }

  // 3. Дружелюбный
  if (
    (rel >= 40 || (e.marriedInto && rel >= 15)) &&
    (infamy < 30 || rel >= 55)
  ) {
    return {
      id: "friendly",
      icon: "🤝",
      n: "Дружелюбный",
      cls: "ok",
      desc: "Доверяет вам и открыт к сближению",
    };
  }

  // 4. Настороженный
  if (infamy >= 18 || (caut >= 0.6 && rel < 20) || rel < 0) {
    return {
      id: "wary",
      icon: "🛡️",
      n: "Настороженный",
      cls: "warn",
      desc: "Сомневается в ваших намерениях и держит дистанцию",
    };
  }

  // 5. Расчётливый (по умолчанию при ровном интересе)
  if (ind >= 0.35 || hungry || rel >= 0) {
    return {
      id: "pragmatic",
      icon: "⚖️",
      n: "Расчётливый",
      cls: "inf",
      desc: "Смотрит на прямую выгоду для себя",
    };
  }

  return {
    id: "wary",
    icon: "🛡️",
    n: "Настороженный",
    cls: "warn",
    desc: "Сдержанно относится к чужакам",
  };
}

function aiDesires(e) {
  if (!e) return [];
  const att = aiAttitude(e);
  const pop = Math.max(1, e.pop || 1);
  const food = e.food != null ? e.food : pop * 6;
  const infamy = playerInfamy();
  const out = [];

  if ((e.hunger || 0) > 0 || food < pop * 3.2) {
    out.push({
      i: "🍖",
      t: "Нужна пища",
      cls: "ok",
      tip: "С радостью примет провизию (+14 отн. за дар) и охотно откроет торговлю",
    });
  } else if (food > pop * 7.5 && att.id !== "friendly") {
    out.push({
      i: "📦",
      t: "Амбары полны",
      cls: "dim",
      tip: "В еде не нуждается — к продовольственным дарам равнодушен",
    });
  }

  if (
    typeof has === "function" &&
    has("coin") &&
    (att.id === "pragmatic" || (e.stage || 0) >= 2) &&
    att.id !== "hostile"
  ) {
    out.push({
      i: "🪙",
      t: "Ценит монеты",
      cls: "inf",
      tip: "Золотой дар действует эффективнее обычной провизии",
    });
  }

  if (att.id === "hostile") {
    out.push({
      i: "⚔️",
      t: "Жаждет похода",
      cls: "bad",
      tip: "Откажет в торговле и союзе, пока не столкнётся с нуждой или превосходящей армией",
    });
  } else if (att.id === "threatened") {
    out.push({
      i: "🛡️",
      t: "Ищет защиты",
      cls: "warn",
      tip: "Опасается угроз и охотнее пойдёт на союз и торговлю",
    });
  }

  if (infamy >= 15 && !["assimilated", "union"].includes(e.status)) {
    out.push({
      i: "🔥",
      t: "Помнит войны",
      cls: "bad",
      tip: `Насторожен вашей экспансией (дурная слава: ${Math.round(infamy)})`,
    });
  }

  if (e.spec && typeof RES !== "undefined" && RES[e.spec]) {
    out.push({
      i: RES[e.spec][1],
      t: `Сбывает: ${RES[e.spec][0]}`,
      cls: "",
      tip: "Особый товар этого народа при активной торговле",
    });
  }

  return out.slice(0, 4);
}

function aiGiftDelta(e, isCoin, r) {
  if (!e) return 8;
  const isSub = e.status === "vassal" || e.status === "conquered";
  const pop = Math.max(1, e.pop || 1);
  const food = e.food != null ? e.food : pop * 6;
  const hungry = (e.hunger || 0) > 0 || food < pop * 3;
  const wellFed = food >= pop * 4.5 && (e.hunger || 0) === 0;
  const att = aiAttitude(e);

  let base = 8;
  let note = "";

  if (!isCoin && hungry) {
    base = 14;
    note = "спасительная пища в нужду";
  } else if (!isSub && !isCoin && att.id === "hostile" && wellFed) {
    base = 3;
    note = "сытый воинственный сосед презирает подачки едой";
  } else if (isCoin && (att.id === "pragmatic" || (e.stage || 0) >= 2)) {
    base = 11;
    note = "звонкая монета ценится высоко";
  }

  const dipB = r && r.alive ? Math.round(lvl(r, "dip") * 0.35) : 0;
  const charmB =
    r && r.alive && r.traits && r.traits.includes("charming") ? 3 : 0;
  return { delta: base + dipB + charmB, note };
}

function aiDealEval(e, type) {
  if (!e) return { ok: false, score: -99, reasons: [] };
  const att = aiAttitude(e);
  const p = e.personality || {};
  const ind = p.industry != null ? p.industry : 0.5;
  const caut = p.caution != null ? p.caution : 0.4;
  const pop = Math.max(1, e.pop || 1);
  const food = e.food != null ? e.food : pop * 6;
  const hungry = (e.hunger || 0) > 0 || food < pop * 3.5;
  const fullSafe = food > pop * 8 && (e.hunger || 0) === 0;
  const rel = e.rel || 0;
  const mil = e.mil || 1;
  const myMil = typeof militaryPower === "function" ? militaryPower() : 0;
  const infamy = playerInfamy();
  const r = typeof ruler === "function" ? ruler() : null;
  const dipL = r && r.alive ? lvl(r, "dip") : 0;

  const reasons = [];
  const add = (val, label) => {
    const v = Math.round(val);
    if (v !== 0) reasons.push([v, label]);
  };

  if (type === "trade") {
    add(-5, "Осторожность к новым путям");
    add(rel * 0.6, `Отношения (${Math.round(rel)})`);

    if ((e.hunger || 0) > 0) add(30, "Острая нехватка пищи");
    else if (hungry) add(18, "Нуждается в провизии");
    else if (fullSafe && caut >= 0.55) add(-15, "Сытая замкнутость");

    if (att.id === "hostile") add(-35, "Воинственный настрой");
    else if (att.id === "wary") add(-15, "Настороженный настрой");
    else if (att.id === "pragmatic") add(15, "Прагматичный расчёт");
    else if (att.id === "friendly") add(15, "Дружелюбный настрой");
    else if (att.id === "threatened") add(20, "Опасается вашей силы");

    if (ind >= 0.6) add(10, "Предприимчивый нрав");
    if (
      (typeof has === "function" && has("coin")) ||
      (typeof effBcount === "function" && effBcount("port") > 0)
    ) {
      add(10, "Развитая торговля (Монета / Порт)");
    }
    if (e.marriedInto) add(12, "Династическое родство");
    if (dipL > 0) add(Math.min(12, dipL * 2), `Дипломатия ур. ${dipL}`);
    if (infamy >= 10)
      add(-Math.round(infamy * 0.5), "Опасается вашей агрессии");
  } else if (type === "ally") {
    add(-10, "Нежелание связывать себя союзом");
    add((rel - 30) * 0.7, `Отношения (${Math.round(rel)})`);

    if (att.id === "hostile") add(-45, "Воинственный настрой");
    else if (att.id === "wary") add(-15, "Настороженный настрой");
    else if (att.id === "pragmatic") add(5, "Выгода партнёрства");
    else if (att.id === "friendly") add(20, "Дружелюбный настрой");
    else if (att.id === "threatened") add(25, "Ищет защиты в союзе");

    if (myMil < mil * 0.55) add(-25, "Ваше войско слишком слабо");
    else if (myMil >= mil * 1.1) add(10, "Уважает вашу военную мощь");

    if (e.status === "trade") add(10, "Действующая торговля");
    if (e.marriedInto) add(15, "Династический брак");
    if (dipL > 0) add(Math.min(12, dipL * 2), `Дипломатия ур. ${dipL}`);
    if (infamy >= 10)
      add(-Math.round(infamy * 0.5), "Опасается вашей агрессии");
  }

  const score = reasons.reduce((s, x) => s + x[0], 0);
  return { ok: score >= 0, score, reasons };
}

function aiDealTipHtml(ev) {
  if (!ev || !Array.isArray(ev.reasons)) return "";
  const cls = ev.ok ? "ok" : "bad";
  const head = `<br><b class="${cls}">Счёт воли соседа: ${ev.score >= 0 ? "+" + ev.score : ev.score} (${ev.ok ? "согласится" : "откажет"})</b>`;
  const list = ev.reasons
    .slice()
    .sort((a, b) => Math.abs(b[0]) - Math.abs(a[0]))
    .slice(0, 5)
    .map(
      ([v, lbl]) =>
        `<span class="${v >= 0 ? "ok" : "bad"}">${v >= 0 ? "+" + v : v}</span> ${esc(lbl)}`,
    )
    .join("<br>");
  return `${head}<div class="tip-sec">${list}</div>`.replace(/"/g, "&quot;");
}

function aiBreakPactsTick(e) {
  if (!S || !e) return;
  if (e.truceUntil && S.tick < e.truceUntil) return;
  const att = aiAttitude(e);

  if (e.status === "trade") {
    const ev = aiDealEval(e, "trade");
    const wantBreak =
      (e.rel || 0) < -10 ||
      (att.id === "hostile" && ev.score <= -20 && chance(0.25));
    if (wantBreak) {
      e.status = "scouted";
      if (typeof setDipCd === "function") setDipCd(e, "trade", 8);
      log(
        "world",
        "🚫",
        `<b class="warn">${esc(e.name)} разорвал торговый договор!</b> (${(e.rel || 0) < -10 ? "отношения испорчены" : "сосед перешёл к вражде и не видит смысла в обмене"}).`,
      );
      D.world = 1;
      D.map = 1;
    }
  } else if (e.status === "ally") {
    const wantBreak =
      (e.rel || 0) < 10 ||
      (att.id === "hostile" && (e.rel || 0) < 35 && chance(0.2));
    if (wantBreak) {
      e.status = "scouted";
      if (typeof setDipCd === "function") setDipCd(e, "ally", 12);
      e.rel = clamp((e.rel || 0) - 10, -100, 100);
      log(
        "world",
        "💔",
        `<b class="bad">${esc(e.name)} разорвал союз!</b> Сосед сменил курс и отдалился от вашей державы.`,
      );
      if (typeof toast === "function")
        toast(`${e.name} разорвал союз!`, "warn", "💔");
      D.world = 1;
      D.map = 1;
    }
  }
}

/* === БЕЗОПАСНЫЙ ЭКСПОРТ ДЛЯ VITEST (в браузере module не определён, блок пропускается) === */
/* === НЕ УДАЛЯТЬ, НУЖНО ДЛЯ ТЕСТИРОВАНИЯ === */
if (typeof module !== "undefined" && module.exports) {
  Object.assign(globalThis, {
    playerInfamy,
    addInfamy,
    decayInfamy,
    aiAttitude,
    aiDesires,
    aiGiftDelta,
    aiDealEval,
    aiDealTipHtml,
    aiBreakPactsTick,
  });
  module.exports = {
    playerInfamy,
    addInfamy,
    decayInfamy,
    aiAttitude,
    aiDesires,
    aiGiftDelta,
    aiDealEval,
    aiDealTipHtml,
    aiBreakPactsTick,
  };
}
