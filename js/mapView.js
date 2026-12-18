"use strict";
import {
  ANIMALS, ERAS, REGIONS, RES, STAGES, TERRAIN,
} from "./data.js";
import {
  S, age, byId, canPay, foodUnits, ruler, stock,
} from "./state.js";
import {
  clamp,
} from "./core/calc.js";
import {
  $,
} from "./core/dom.js";
import {
  esc, fmt, fmt1,
} from "./core/format.js";
import {
  canReachPeace, canReachWar, giftCostFor, giftCostOf, has, isWaterCrossExtraCost, kidsOf, maxTradeRoutes, militaryPower, prestige, realmPop, scoutCost, scoutCostFor, submitted, tradeCostOf, workersOf,
} from "./util.js";
import {
  SFX,
} from "./audio.js";
import {
  BRIDGE_COSTS, animalSum, canBuildBridgeAt, cellAnimalCap, entAccess, entAtTile,
  fishSum, fishTable, mapScaleLabel, nearestEntToTile, pathToEnt, tileAt,
} from "./map.js";
import {
  aiDefensePower, militaryPowerOnFront, warFrontShare,
} from "./world.js";
import {
  assimilationCost, canAcceptPeace, dipCdLeft, giftCoinCostOf, vassalReq,
} from "./diplomacy.js";
import {
  aiAttitude, aiDealEval, aiDealTipHtml, aiDesires, aiGiftDelta,
} from "./ai_diplomacy.js";
import {
  autoUnlocked, isAutoOn,
} from "./automation.js";
import {
  nextStageName, reqEraForStage,
} from "./simulation.js";
import {
  hideTip, showTipAt,
} from "./tooltip.js";
import {
  AI_STRAT, resChips,
} from "./ui.js";


/* ============================ КАРТА: рендер canvas-карты, дипломатия/тайл-инфо, панель карты, зум/драг/анимация (перенесено из ui.js) ============================ */
/* ---------- КАРТА ---------- */
const OVERLAYS = [
  ["own", "👑 Владения"],
  ["diplomacy", "🕊️ Дипломатия"],
  ["trees", "🌲 Деревья"],
  ["animals", "🦌 Зверь"],
  ["fish", "🐟 Рыба"],
  ["min", "⛏️ Порода"],
];

function entStatusColor(status) {
  if (status === "war") return "#ff5c5c";
  if (["conquered", "assimilated", "vassal"].includes(status)) return "#6fd66f";
  if (status === "union") return "#5ce0c8";
  if (status === "ally") return "#8fd6a0";
  if (status === "trade") return "#59c8ff";
  if (status === "wild") return "#8a7f72";
  return "#ffc24d";
}

function mapHeaderHtml() {
  const m = S.map,
    sub = submitted().length,
    tot = S.world.ents.length;
  let html = `<div class="sect" style="margin-top:0">🗺️ ${REGIONS[Math.min(m.stage, REGIONS.length - 1)] || "Предел-" + m.stage} <button class="wiki-q" data-wl="world:map" title="О карте и масштабе">?</button></div>
 <p class="hint">Масштаб: ${m.size}×${m.size} уч. (клетка — ${mapScaleLabel(m.stage)}) · объединено соседей: <b>${sub}/${tot}</b> · престиж: <b>${Math.round(prestige())}</b></p>`;
  if (S.proclaimReady)
    html += `<div class="proclaim-banner"><button class="btn btn-p" data-a="proclaimOpen">👑 Провозгласить: ${nextStageName()}!</button></div>`;
  else if (tot > 0 && sub === tot && typeof reqEraForStage === "function") {
    const re = reqEraForStage(S.stage);
    if (S.era < re)
      html += `<div class="hint warn" style="margin-bottom:8px">⏳ Все соседи объединены! Для провозглашения строя «${nextStageName()}» достигните эпохи: <b>${ERAS[re][1]} ${ERAS[re][0]}</b>.</div>`;
    else if (S.stage === 7 && !S.launched)
      html += `<div class="hint warn" style="margin-bottom:8px">🚀 Все соседи объединены! Для перехода дальше постройте и запустите Ковчег.</div>`;
    else if (S.stage >= STAGES.length - 1)
      html += `<div class="hint ok" style="margin-bottom:8px">🌌 Все сектора галактики объединены под вашей короной! Достигнут высший предел строя.</div>`;
  }
  return html;
}

function diplomacyGuideHtml() {
  const statuses = [
    {
      icon: "❔",
      name: "Неизвестны",
      color: "#8a7f72",
      req: "Стартовое состояние новых племён и народов на краю карты.",
      givesUs:
        "Видна только отметка ❔ на карте. Договоры, торговля и война закрыты.",
      givesThem:
        "Живут и развиваются автономно; при вражде или голоде могут совершить набег (после набега раскрываются).",
      exit: "Отправить разведку («🧭 Разведать» за пищу) или изучить технологию «Спутник».",
      notes:
        "Численность, сила и запасы скрыты туманом до завершения разведки.",
    },
    {
      icon: "🧭",
      name: "Разведаны",
      color: "#ffc24d",
      req: "Проведена разведка, заключён мир после войны или разорвана торговля.",
      givesUs:
        "Открывает численность, военную мощь, эпоху и все дипломатические действия (дар, торговлю, союз, старшинство, ассимиляцию, брак, набег, войну).",
      givesThem:
        "Полная самостоятельность; при плохих отношениях (< −45) и перевесе сил могут объявить войну.",
      exit: "Заключить торговлю, союз, подчинить (вассалитет/ассимиляция) или объявить войну.",
      notes:
        "После белого мира или поражения действует перемирие (20–24 сезона), пока оно не кончится — набеги и война недоступны.",
    },
    {
      icon: "⚖️",
      name: "Торговля",
      color: "#59c8ff",
      req: "Сосед разведан, не воюет, отношения ≥ 10, есть свободный торговый путь и пища на караван.",
      givesUs:
        "Каждый сезон приносит особый ресурс соседа (+0.5 × множитель), пищу (+0.4 × множитель), знания (+0.15) и растит отношения (+0.3/сез. до +65).",
      givesThem: "Мирный обмен и рост доверия без потери независимости.",
      exit: "Кнопка «🚫 Разорвать» (возврат к «Разведаны») или переход к Союзу / Вассалитету / Ассимиляции.",
      notes:
        "Прибыль усиливают Порты, Паруса, Монета, Банки, Трирема, Дороги и навык Дипломатии. При множестве торговых путей действует убывающая отдача.",
    },
    {
      icon: "🕊️",
      name: "Союз",
      color: "#8fd6a0",
      req: "Отношения ≥ 50, сосед разведан и не в войне.",
      givesUs:
        "Надёжный мирный сосед (+0.5 к отношениям в год) и защита от его набегов.",
      givesThem:
        "Гарантия ненападения с вашей стороны (войну нельзя объявить до разрыва союза) и сохранение полной свободы.",
      exit: "Кнопка «🚫 Разорвать союз» (переводит в «Торговлю» и снижает отношения на −20) либо мирное объединение (Ассимиляция / Старшинство).",
      notes:
        "Важно: союз НЕ отдаёт земли и НЕ засчитывается в объединение региона для провозглашения нового строя.",
    },
    {
      icon: "⚔️",
      name: "Война",
      color: "#ff5c5c",
      req: "Наличие воинов (⚔️) и отсутствие перемирия; либо мятеж подчинённых / нападение враждебного соседа.",
      givesUs:
        "Ежесезонный бой по военной мощи (счёт −100..+100), опыт воинов ×2.5. При +100 — полная победа, захват земель, +5 к согласию, +10 к репутации рода.",
      givesThem:
        "Сражается каждый сезон. При −60 требует тяжёлую дань за мир, при −100 наносит разгром (забирает до 3 пограничных участков, 30% пищи и 20% материалов).",
      exit: "Победа (+100), белый мир «🏳️ Мир» (возможен при счёте ≥ −20, даёт перемирие на 20 сезонов и +10 к отн.) или выплата дани при поражении.",
      notes:
        "Правитель (или регент) может возглавить войско («👑 Возглавить»: +3 к счёту/сез., +4.5 с чертой «Храбрый»), рискуя здоровьем.",
    },
    {
      icon: "👑",
      name: "Вассалитет (Старшинство)",
      color: "#6fd66f",
      req: "Отношения ≥ 20, войско ≥ 90% их армии и высокий престиж (расход −30% от порога) либо силовой перевес ≥ 1.25×. Отношения падают на −30 (−10 у прочих подчинённых), при каждой смене правителя −15, а вассалы охлаждают свободных соседей.",
      givesUs:
        "Земли переходят в вашу зону добычи (может открыть воду), регулярная дань ресурсами/пищей/знаниями, +25% от армии вассала к вашей военной мощи, зачёт в объединение региона.",
      givesThem:
        "Сохраняет своё население, армию и внутреннюю автономию под старшинством сюзерена.",
      exit: "Мятеж вассала при падении лояльности (отношения < 25), низком согласии (< 40) или регентстве — вассал забирает земли и начинает войну.",
      notes:
        "Лояльность постепенно остывает каждый год (медленнее при высокой Дипломатии и «Феодализме»). Следите за меткой ⚠️ (< 25) и дарите дары («🎁 Умиротворить»).",
    },
    {
      icon: "🏳️",
      name: "Покорённые",
      color: "#6fd66f",
      req: "Военная победа (+100 к счёту войны) при отношениях ≤ 20.",
      givesUs:
        "Все земли в вашей зоне добычи, переселение ~15% жителей в ваше ядро, регулярная дань, зачёт в объединение региона.",
      givesThem:
        "Потеря внешней самостоятельности и передача угодий победителю.",
      exit: "Восстание (мятеж и война) при падении лояльности (< 25), низком согласии или слабой обороне.",
      notes:
        "Отношения остывают быстрее, чем у вассалов (1.5–4+ в год), и нет военного бонуса +25% к армии. Удерживаются высокой обороной (> 2.5× мощи) и дарами.",
    },
    {
      icon: "🤝",
      name: "Уния (Династическая лига)",
      color: "#5ce0c8",
      req: "Союз (🕊️) + отношения ≥ 80 + династический брак (💞) + престиж, знания и пища.",
      givesUs:
        "Равноправное объединение для провозглашения нового строя, торговый обмен и +15% мощи соседа к обороне.",
      givesThem:
        "Полная внутренняя автономия, отсутствие дани и сохранность собственной армии (не участвует в ваших наступательных войнах).",
      exit: "Кнопка «🚫 Разорвать унию» (возврат к Союзу, −30 отн., −5 ⚖️).",
      notes:
        "Надёжный дипломатический путь против сильных соседей вашего строя, которых невозможно вассализировать или ассимилировать.",
    },
    {
      icon: "🤝",
      name: "Ассимилированы",
      color: "#6fd66f",
      req: "Отношения ≥ 48 и согласие ≥ 45 (+ знания или пища); либо интеграция собственного вассала (5+ лет под властью, лояльность ≥ 70); либо победа в войне при отн. > 20.",
      givesUs:
        "Земли навсегда в вашей зоне добычи, переселение до ~30% населения в столицу, отношения сразу 100, стабильная дань, зачёт в объединение региона.",
      givesThem:
        "Вхождение в состав вашей державы на правах единого народа и прекращение войн.",
      exit: "При положительных отношениях не восстают (мятеж возможен лишь если отношения упадут ниже 0).",
      notes:
        "Самый надёжный способ объединения региона без постоянного риска восстаний.",
    },
  ];

  const cardsHtml = statuses
    .map(
      (s) => `<div class="card" style="border-left:3px solid ${s.color}">
      <div class="rec-head" style="margin-bottom:6px">
        <span class="ri">${s.icon}</span>
        <b style="color:${s.color};font-size:15px">${s.name}</b>
      </div>
      <div class="kv"><span><b>Требования</b></span><span style="text-align:right;max-width:70%">${s.req}</span></div>
      <div class="kv"><span><b>Даёт вам</b></span><span style="text-align:right;max-width:70%">${s.givesUs}</span></div>
      <div class="kv"><span><b>Даёт другой стороне</b></span><span style="text-align:right;max-width:70%">${s.givesThem}</span></div>
      <div class="kv"><span><b>Как выйти</b></span><span style="text-align:right;max-width:70%">${s.exit}</span></div>
      <div class="hint" style="margin-top:6px"><b>Особенности:</b> ${s.notes}</div>
    </div>`,
    )
    .join("");

  const compareHtml = `<div class="card" style="margin-bottom:10px;border-color:var(--acc1)">
    <div class="rec-head"><span class="ri">⚖️</span><b class="serif" style="font-size:17px">В чём разница: Ассимиляция и Вассалитет</b></div>
    <div class="grid-cards">
      <div class="person-card" style="border-color:rgba(111,214,111,.45)">
        <b style="color:var(--ok)">🤝 Ассимиляция</b>
        <div class="hint" style="margin-top:6px"><b>Население и культура:</b> до ~30% жителей переселяются в ваше поселение, народ культурно вливается в державу, отношения становятся 100.</div>
        <div class="hint" style="margin-top:4px"><b>Права:</b> единые законы и общая культура внутри державы без отдельной дипломатии.</div>
        <div class="hint" style="margin-top:4px"><b>Самостоятельность:</b> самостоятельность рода/народа полностью растворяется в вашей державе; при отн. ≥ 0 мятежи исключены.</div>
      </div>
      <div class="person-card" style="border-color:rgba(232,182,76,.45)">
        <b style="color:var(--gold)">👑 Вассалитет (Старшинство)</b>
        <div class="hint" style="margin-top:6px"><b>Обязательства:</b> вассал отдаёт земли в зону добычи, платит дань и добавляет <b>25% своей армии</b> к вашей военной мощи.</div>
        <div class="hint" style="margin-top:4px"><b>Права вассала:</b> сохраняет собственное население, армию и внутреннюю автономию.</div>
        <div class="hint" style="margin-top:4px"><b>Возможности сюзерена:</b> подчинение без войны (отн. ≥ 20, за престиж или силу), зачёт в объединение региона и военная поддержка.</div>
        <div class="hint" style="margin-top:4px"><b>Прекращение:</b> при падении лояльности (&lt; 25), низком согласии (&lt; 40) или регентстве вассал может поднять мятеж и вернуть независимость войной.</div>
      </div>
    </div>
  </div>`;

  return `${compareHtml}<div style="display:flex;flex-direction:column;gap:8px">${cardsHtml}</div>`;
}

function dipStatusTip(e) {
  if (!e) return "";
  const spec =
    e.spec && RES[e.spec] ? `${RES[e.spec][1]} ${RES[e.spec][0]}` : "ресурс";
  const truce =
    e.truceUntil && S && S.tick < e.truceUntil
      ? `<br><span class='warn'>⏳ Перемирие ещё ${e.truceUntil - S.tick} сез.</span>`
      : "";
  const map = {
    wild: "<b>❔ Неизвестны</b><br>Земли скрыты туманом.<br>Отправьте разведку, чтобы открыть торговлю и дипломатию.",
    scouted: `<b>🧭 Разведаны</b><br>Независимый народ.<br>Доступны дары (до +35), торговля (отн. ≥ 10), союз (≥ 50), подчинение или война.${truce}`,
    trade: `<b>⚖️ Торговля</b><br>Даёт ресурс (${spec}), пищу и знания каждый сезон.<br>Растит отн. (+0.3/сез. до +65). Не засчитывается в объединение региона.`,
    ally: "<b>🕊️ Союз</b><br>Защита от набегов и +0.5 отн./год.<br><span class='warn'>Не отдаёт земли и не засчитывается в объединение региона</span> — нужна Ассимиляция, Вассалитет или Уния.",
    union: `<b>🤝 Уния (Лига равных)</b><br>• Идёт торговля (${spec}) и +15% мощи к вашей обороне<br>• Без дани и риска мятежа<br>• <span class='ok'>✓ Засчитывается в объединение региона</span>`,
    vassal:
      "<b>👑 Вассал</b><br>• Земли в вашей добыче, регулярная дань и +25% их армии к вашей мощи<br>• <span class='ok'>✓ Засчитывается в объединение региона</span><br>• <span class='warn'>Риск мятежа при отн. &lt; 25, войне или смене правителя (−15 отн.)</span>",
    conquered:
      "<b>🏳️ Покорены</b><br>• Земли в вашей добыче и регулярная дань (без их армии)<br>• <span class='ok'>✓ Засчитывается в объединение региона</span><br>• <span class='warn'>Лояльность падает быстрее, чем у вассалов — при отн. &lt; 25 риск мятежа</span>",
    assimilated:
      "<b>🤝 Ассимилированы</b><br>• Земли навсегда в вашей добыче, стабильная дань, переселенцы в столицу<br>• <span class='ok'>✓ Засчитывается в объединение региона</span><br>• Не бунтуют, пока отношения ≥ 0",
    war: "<b>⚔️ Война</b><br>Автобой каждый сезон по военной мощи (счёт −100…+100).<br>+100 — победа · ≥ −20 — возможен белый мир · −60 — требование дани",
  };
  return (map[e.status] || "").replace(/"/g, "&quot;");
}

function accessBadgeHtml(e) {
  if (!e || typeof entAccess !== "function") return "";
  const acc = entAccess(e);
  if (acc.mode === "space") return `<span class="chip">🌌 Космос</span>`;
  if (acc.mode === "land")
    return `<span class="chip" data-tip="Есть непрерывный сухопутный путь от ваших владений">🌿 По суше</span>`;
  if (acc.mode === "bridge")
    return `<span class="chip ok" data-tip="Путь к соседу проходит по построенному мосту">🌉 Через мост</span>`;
  const peaceOk =
    typeof canReachPeace === "function" ? canReachPeace(e) : false;
  const warOk = typeof canReachWar === "function" ? canReachWar(e) : false;
  if (peaceOk) {
    return `<span class="chip ok" data-tip="Переправа по воде на плотах/парусах открыта для торговли и мира${warOk ? "" : "<br><span class='warn'>Для войны и набегов всё ещё нужен мост!</span>"}">🛶 По воде${warOk ? "" : " (мир)"}</span>`;
  }
  if (acc.mode === "river") {
    const sp = acc.bridgeSpot;
    return `<span class="chip warn" data-tip="Отделены рекой (${acc.waterCrossings} кл. воды). Постройте мост на берегу или изготовьте 🛶 плот (для мира/торговли)">🌊 За рекой${sp ? ` (${sp.x}:${sp.y})` : ""}</span>`;
  }
  return `<span class="chip warn" data-tip="Отделены широкой водой (${acc.waterCrossings} кл.). Изготовьте 🛶 плот / ⛵ парус (для мира) или проложите мост">⛵ За водой</span>`;
}

function diplomacyCardHtml() {
  if (S.ui && S.ui.dipGuide) return diplomacyGuideHtml();
  const e = S.world.ents.find((x) => x.id === S.ui.selEnt);
  if (e) {
    const known = e.status !== "wild",
      subSt = ["conquered", "assimilated", "vassal"].includes(e.status),
      isUnion = e.status === "union";
    const stNames = {
      wild: "Неизвестны",
      scouted: "Разведаны",
      trade: "Торговля",
      ally: "Союз",
      union: "Уния",
      war: "ВОЙНА",
      vassal: "Вассал",
      conquered: "Покорены",
      assimilated: "Ассимилированы",
    };
    let html = `<div class="card"><div class="rec-head"><span class="ri">${known ? STAGES[Math.min(e.stage, 10)][2] : "❔"}</span><b class="serif" style="font-size:18px">${known ? esc(e.name) : "Неизвестный участок / племя"}</b><span class="tag" style="margin-left:auto;cursor:help" data-tip="${dipStatusTip(e)}" data-wiki="mechanics:trade">${stNames[e.status]}</span><button class="btn btn-s" data-a="clearEnt" title="К списку всех связей">← Все связи</button></div>`;
    if (known) {
      const r = ruler();
      const st = AI_STRAT[e.strategy] || AI_STRAT.grow;
      const att = typeof aiAttitude === "function" ? aiAttitude(e) : null;
      const desires = typeof aiDesires === "function" ? aiDesires(e) : [];
      html += `<div class="hint">${e.race !== "люди" ? "👽 " + e.race + " · " : ""}${STAGES[Math.min(e.stage, 10)][0]} · ${fmt(e.pop)} душ · ${ERAS[e.era][0]}${e.laggard ? " · <span class='warn'>отстают в развитии</span>" : ""}</div>
   <div class="hint">👑 ${esc(e.rulerName)}, ${e.rulerAge} · ⚖️ ${Math.round(e.stability)} · 🍖 ${fmt(e.food)} · ⚔️ ${e.mil.toFixed(1)} · координаты ${e.mx}:${e.my}</div>
   <div class="ai-mind">${att ? `<span class="chip ${att.cls || ""}" data-tip="<b>Настрой к вам: ${att.n}</b><br>${att.desc}">${att.icon} ${att.n}</span>` : ""}<span class="chip">${st[0]} ${st[1]}</span>${accessBadgeHtml(e)}<span class="chip">🌲 ${fmt(e.biome.trees)}</span><span class="chip">🦌 ${fmt(e.biome.animals)}</span><span class="chip ${e.biome.water ? "" : "lack"}">🐟 ${e.biome.water ? fmt(e.biome.fish) : "нет воды"}</span></div>
   ${desires.length ? `<div class="ai-mind" style="margin-top:5px"><span class="hint" style="align-self:center">Интересы:</span>${desires.map((d) => `<span class="chip ${d.cls}" data-tip="${esc(d.tip)}">${d.i} ${esc(d.t)}</span>`).join("")}</div>` : ""}
   <div class="hint" style="margin-top:6px">Отношения: <b>${Math.round(e.rel)}</b></div><div class="relbar"><i style="left:${(e.rel + 100) / 2}%"></i></div>`;
      if (!subSt && !isUnion && e.status !== "war" && e.stage <= S.stage) {
        const freeK =
          r && r.alive
            ? kidsOf(r.id).some((k) => age(k) >= 16 && k.spouse == null)
            : false;
        const canM = r && r.alive && (r.spouse == null || freeK);
        const marryHint =
          canM && !e.marriedInto && e.rel >= 0 ? " · 💞 брак даст +20" : "";
        const trHint =
          e.status === "trade"
            ? "идёт торговля +0.3/сез."
            : e.rel >= 10
              ? "можно открыть торговлю"
              : "";
        html += `<div class="hint" style="margin-bottom:4px">${
          e.rel < 48
            ? `🕊️ До мирной ассимиляции: отн. <b>${Math.round(e.rel)}/48</b>${trHint ? ` (${trHint})` : ""}${marryHint}`
            : S.stability < 45
              ? `⚠️ Для мирной ассимиляции нужно согласие ≥ 45 (сейчас ${Math.round(S.stability)})`
              : `<span class="ok">✨ Народ созрел для мирной ассимиляции без спада лояльности!</span>`
        }</div>`;
      }
      if (e.status === "war") {
        const sc = (S.warScore && S.warScore[e.id]) || 0;
        const sh = typeof warFrontShare === "function" ? warFrontShare(e) : 1;
        const our =
          typeof militaryPowerOnFront === "function"
            ? militaryPowerOnFront(e)
            : militaryPower();
        const their =
          typeof aiDefensePower === "function" ? aiDefensePower(e) : e.mil;
        const multiWar =
          S.world &&
          Array.isArray(S.world.ents) &&
          S.world.ents.filter((x) => x.status === "war").length > 1;
        const rW = ruler(),
          regW =
            S.flags && S.flags.regent && S.regentId != null
              ? byId(S.regentId)
              : null;
        const ldrW = S.flags && S.flags.regent ? regW : rW;
        const braveB =
          ldrW && ldrW.alive && ldrW.traits && ldrW.traits.includes("brave")
            ? 1.5
            : 0;
        const avgD =
          ((our - their) / (our + their + 1)) * 10 + (e.leads ? 3 + braveB : 0);
        const curPct = Math.round(sh * 100);
        const sliderHtml = multiWar
          ? `<div style="display:flex;align-items:center;gap:8px;margin:6px 0 4px;flex-wrap:wrap">
              <span class="hint">🎯 Доля армии:</span>
              <input type="range" class="war-alloc-slider" data-id="${e.id}" min="0" max="100" step="1" value="${curPct}" style="flex:1;min-width:120px;accent-color:var(--acc1)">
              <b class="mono alloc-val" data-id="${e.id}" style="font-size:12px;color:var(--acc1)">${curPct}% (${our.toFixed(1)} ⚔️)</b>
            </div>`
          : "";
        html += e.riverStandoff
          ? `${sliderHtml}<div class="hint warn" style="margin-top:6px">🌊 <b>Стояние у берегов:</b> счёт <b>${Math.round(sc)}</b>/100 · без моста боёв нет${e.bridgeProg > 0 ? ` · враг строит мост (${Math.min(99, Math.round(e.bridgeProg))}%)` : ""}</div>`
          : `${sliderHtml}<div class="hint war-subline" data-id="${e.id}" style="margin-top:6px">Ход войны: <b class="${sc >= 0 ? "ok" : "bad"}">${Math.round(sc)}</b>/100 · мощь фронта <b>${our.toFixed(1)}</b>${multiWar ? ` (${Math.round(sh * 100)}%)` : ""} vs <b>${their.toFixed(1)}</b> · прогноз: <b class="${avgD >= 0 ? "ok" : "bad"}">${fmt1(avgD)}/сез.</b></div>
        <div class="meter ${sc >= 0 ? "m-ok" : "m-bad"}" style="margin:6px 0 8px"><i style="width:${clamp(((sc + 100) / 200) * 100, 0, 100)}%"></i></div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px">
          <button class="btn btn-s" data-a="tab" data-id="people">👥 Нанять воинов</button>
          <button class="btn btn-s" data-a="tab" data-id="craft">⚒️ Скрафтить оружие</button>
        </div>`;
      }
      const acts = [];
      const A = (d, l, t, dis, c) => {
        const cdKey = d === "giftCoin" ? "gift" : d;
        const cd = typeof dipCdLeft === "function" ? dipCdLeft(e, cdKey) : 0;
        const lbl = cd > 0 ? `${l} (${cd})` : l;
        const tip =
          cd > 0
            ? `${t}<br><span class='warn'>⏳ Перезарядка: ${cd} сез.</span>`
            : t;
        acts.push(
          `<button class="btn btn-s ${c || ""}" data-a="ent" data-id="${e.id}" data-do="${d}" ${dis || cd > 0 ? "disabled" : ""} data-tip="${tip}">${lbl}</button>`,
        );
      };
      const reachPeace =
        typeof canReachPeace === "function" ? canReachPeace(e) : true;
      const reachWar =
        typeof canReachWar === "function" ? canReachWar(e) : true;
      const waterExtra =
        typeof isWaterCrossExtraCost === "function" && isWaterCrossExtraCost(e);
      const waterPeaceNote = !reachPeace
        ? "<br><span class='warn'>🌊 Нужен мост или 🛶 плот/⛵ парус</span>"
        : "";
      const waterWarNote = !reachWar
        ? "<br><span class='warn'>🌊 Для войны и набегов нужен построенный мост</span>"
        : "";
      const gCost =
        typeof giftCostFor === "function"
          ? giftCostFor(e)
          : typeof giftCostOf === "function"
            ? giftCostOf(e)
            : 10 + S.stage * 5;
      const gCoinCost =
        typeof giftCoinCostOf === "function"
          ? giftCoinCostOf(e)
          : Math.max(8, Math.round(gCost * 0.8));
      const marryCost = 12 + S.stage * 5;
      const freeKid =
        r && r.alive
          ? kidsOf(r.id).some((k) => age(k) >= 16 && k.spouse == null)
          : false;
      const canMarry = r && r.alive && (r.spouse == null || freeKid);

      if (isUnion) {
        html += `<div class="hint ok" style="margin-top:6px">🤝 Равноправная уния: даёт торговлю, +15% мощи соседа к обороне и засчитывается в объединение региона.</div>`;
        A(
          "ununion",
          "🚫 Разорвать унию",
          "Возврат к союзу (−30 отн., −5 ⚖️)",
          false,
        );
        if (canMarry) {
          A(
            "marry",
            r.spouse != null ? "💞 Брак (дети)" : "💞 Брак",
            `−${marryCost} пищи · отн. ≥ 0, +20 к отн.`,
            e.rel < 0 || foodUnits() < marryCost,
          );
        }
      } else if (!subSt) {
        if (e.status !== "war") {
          const gfInfo =
            typeof aiGiftDelta === "function"
              ? aiGiftDelta(e, false, r)
              : { delta: 8, note: "" };
          const gcInfo =
            typeof aiGiftDelta === "function"
              ? aiGiftDelta(e, true, r)
              : { delta: 8, note: "" };
          A(
            "gift",
            "🎁 Дар",
            e.rel >= 35
              ? "Дарами нельзя поднять отношения выше +35 (дальше — торговля и брак)"
              : `−${gCost} пищи${waterExtra ? " (×1.5 через воду без плота)" : ""} · +${gfInfo.delta} к отн. (до +35)${gfInfo.note ? ` · ${gfInfo.note}` : ""}`,
            e.rel >= 35 || foodUnits() < gCost,
          );
          if (has("coin")) {
            A(
              "giftCoin",
              "🪙 Дар золотом",
              e.rel >= 35
                ? "Дарами нельзя поднять отношения выше +35"
                : `−${gCoinCost} 🪙${waterExtra ? " (×1.5 через воду без плота)" : ""} · +${gcInfo.delta} к отн. (до +35)${gcInfo.note ? ` · ${gcInfo.note}` : ""}`,
              e.rel >= 35 || stock("coins") + 1e-6 < gCoinCost,
            );
          }
          if (e.status === "trade")
            A(
              "untrade",
              "🚫 Разорвать",
              "Остановить обмен (освободит торговый путь)",
              false,
            );
          else {
            const tCost =
              typeof tradeCostOf === "function" ? tradeCostOf(e) : 12;
            const tUsed = S.world.ents.filter(
              (x) => x.status === "trade",
            ).length;
            const tMax =
              typeof maxTradeRoutes === "function" ? maxTradeRoutes() : 99;
            const tradeEv =
              typeof aiDealEval === "function" ? aiDealEval(e, "trade") : null;
            const tradeTipExtra =
              tradeEv && typeof aiDealTipHtml === "function"
                ? aiDealTipHtml(tradeEv)
                : "";
            A(
              "trade",
              `⚖️ Торговля (${tCost} 🍖)`,
              `Путей: ${tUsed}/${tMax} · отн. ≥ 10 · −${tCost} 🍖 на караван · растит отн. (+0.3/сез. до +65)${waterPeaceNote}${tradeTipExtra}`,
              !reachPeace ||
                e.rel < 10 ||
                e.status !== "scouted" ||
                tUsed >= tMax ||
                foodUnits() < tCost ||
                (tradeEv && !tradeEv.ok),
            );
          }
          if (e.status === "ally")
            A("unally", "🚫 Разорвать союз", "−20 к отношениям", false);
          else {
            const allyEv =
              typeof aiDealEval === "function" ? aiDealEval(e, "ally") : null;
            const allyTipExtra =
              allyEv && typeof aiDealTipHtml === "function"
                ? aiDealTipHtml(allyEv)
                : "";
            A(
              "ally",
              "🕊️ Союз",
              `Отношения ≥ 50${waterPeaceNote}${allyTipExtra}`,
              !reachPeace || e.rel < 50 || (allyEv && !allyEv.ok),
            );
          }
          const vr = vassalReq(e);
          const vasMilOk = militaryPower() >= e.mil * 0.9;
          A(
            "vassal",
            "👑 Старшинство",
            `Путь силы: армия ${militaryPower().toFixed(1)}/${(e.mil * 0.9).toFixed(1)}, отн. ≥ 20, престиж ${Math.round(prestige())}/${vr.need} (расход −${vr.cost} ⚜️) или мощь ≥ ${vr.minMil.toFixed(1)} · Риски: −30 к отн., кризис при смене правителя (−15) и трение с соседями${waterPeaceNote}`,
            !reachPeace || e.rel < 20 || !vasMilOk,
          );
          const ac =
            typeof assimilationCost === "function"
              ? assimilationCost(e)
              : { food: 30 + S.stage * 10, kn: 15 };
          const popMult = S.era > e.era ? 1.45 : 1.2;
          const minPresA = (e.stage + 1) * 18;
          const assimBlocked =
            !reachPeace ||
            e.rel < 48 ||
            S.stability < 45 ||
            e.stage > S.stage ||
            e.pop > realmPop() * popMult ||
            prestige() < minPresA ||
            (S.knowledge < ac.kn && foodUnits() < ac.food);
          A(
            "assimilate",
            "🤝 Ассимилировать",
            `Главный путь (+4 реп. рода, без мятежей): отн. ≥ 48, согласие ≥ 45, престиж ≥ ${minPresA}, народ ≤ ${fmt(Math.floor(realmPop() * popMult))}, ${ac.kn} 📚 или ${ac.food} 🍖${waterPeaceNote}`,
            assimBlocked,
            "btn-g",
          );
          const uFood = Math.round(ac.food * 0.5);
          const unionOk =
            reachPeace &&
            e.status === "ally" &&
            e.rel >= 80 &&
            !!e.marriedInto &&
            e.stage <= S.stage &&
            prestige() >= vr.need &&
            S.knowledge >= ac.kn &&
            foodUnits() >= uFood;
          A(
            "union",
            "🤝 Уния",
            `Лига равных (Союз + Брак + отн. ≥ 80 + престиж ${Math.round(prestige())}/${vr.need} [−${vr.cost} ⚜️] + ${ac.kn} 📚 + ${uFood} 🍖)${waterPeaceNote}`,
            !unionOk,
            "btn-g",
          );
          A(
            "marry",
            r && r.spouse != null && freeKid ? "💞 Брак (дети)" : "💞 Брак",
            `−${marryCost} пищи · отн. ≥ 0, +20 к отн.${e.marriedInto ? " · родство есть" : " · откроет Унию"}${waterPeaceNote}`,
            !reachPeace || !canMarry || e.rel < 0 || foodUnits() < marryCost,
          );
          if (
            typeof autoUnlocked === "function" &&
            autoUnlocked("autoDiplomacy").ok
          ) {
            const isAmb =
              S.autoCfg &&
              Array.isArray(S.autoCfg.ambassadors) &&
              S.autoCfg.ambassadors.includes(e.id);
            acts.push(
              `<button class="btn btn-s ${isAmb ? "btn-p" : ""}" data-a="toggleAmb" data-id="${e.id}" data-tip="Послы раз в год укрепляют отношения дарами (до +35) и открывают торговлю">${isAmb ? "🕊️ Посол: ВКЛ" : "🕊️ Посол"}</button>`,
            );
          }
          if (e.status !== "ally") {
            const subKn = 20 + S.stage * 15,
              subFood = 25 + S.stage * 15;
            A(
              "subvert",
              "🗡️ Интрига",
              `Поддержать смуту (−${subKn} 📚, −${subFood} 🍖 · −25 ⚖️, −28% войска врага и шанс раскола; при провале — война)`,
              S.knowledge < subKn || foodUnits() < subFood,
              "btn-d",
            );
          }
          A(
            "raid",
            "🗡️ Набег",
            `Добыча; воины +опыт${waterWarNote}`,
            !reachWar || workersOf("warrior").count === 0,
            "btn-d",
          );
          A(
            "war",
            "⚔️ ВОЙНА",
            `Победа отдаст вам их земли${waterWarNote}`,
            !reachWar || workersOf("warrior").count === 0,
            "btn-d",
          );
        } else {
          const pChk =
            typeof canAcceptPeace === "function"
              ? canAcceptPeace(e)
              : { ok: (S.warScore && S.warScore[e.id]) >= 0, why: "" };
          A(
            "peace",
            "🏳️ Мир",
            pChk.ok ? "Белый мир и перемирие на 20 сезонов" : pChk.why,
            !pChk.ok,
          );
          if (e.leads) A("unlead", "🏕️ Вернуться", "Уйти с передовой", false);
          else {
            const isChild = r && r.alive && age(r) < 16;
            const reg = S.regentId != null ? byId(S.regentId) : null;
            const canLead = r && r.alive && (!isChild || (reg && reg.alive));
            const leadTip = isChild
              ? reg && reg.alive
                ? `+3 к счёту/сез., риск ранения регента (${esc(reg.name)})`
                : "Малолетний правитель без регента не может вести войска"
              : "+3 к счёту/сез., риск для жизни";
            A("lead", "👑 Возглавить", leadTip, !canLead, "btn-d");
          }
        }
      } else {
        const isPacify = ["vassal", "conquered"].includes(e.status);
        const relCap = isPacify ? 75 : 35;
        html += `<div class="hint ok" style="margin-top:6px">Их земли теперь часть вашей зоны добычи.</div>`;
        if (e.status !== "assimilated" && e.rel < 25)
          html += `<div class="hint warn" style="margin-top:4px">⚠ Низкая лояльность (${Math.round(e.rel)}) — возможен мятеж! Укрепляйте отношения дарами или держите сильное войско.</div>`;
        if (e.rel < relCap) {
          A(
            "gift",
            isPacify ? "🎁 Умиротворить" : "🎁 Дар",
            `−${gCost} пищи · +8 к отношениям (до ${relCap})`,
            foodUnits() < gCost,
          );
          if (has("coin")) {
            A(
              "giftCoin",
              "🪙 Дар золотом",
              `−${gCoinCost} 🪙 · +8 к отношениям (до ${relCap})`,
              stock("coins") + 1e-6 < gCoinCost,
            );
          }
        }
        if (e.status === "vassal") {
          const acV =
            typeof assimilationCost === "function"
              ? assimilationCost(e)
              : { food: 30 + S.stage * 10, kn: 15 };
          const heldTicks = S.tick - (e.vassalSince || 0);
          const intBlocked =
            heldTicks < 20 ||
            e.rel < 70 ||
            S.stability < 45 ||
            (S.knowledge < acV.kn && foodUnits() < acV.food);
          A(
            "assimilate",
            "🤝 Интегрировать",
            `Перевести вассала в единую державу (без риска мятежа, +4 реп. рода): срок ${Math.min(20, heldTicks)}/20 сез. (5 л.), лояльность ${Math.round(e.rel)}/70, согласие ≥ 45, ${acV.kn} 📚 или ${acV.food} 🍖`,
            intBlocked,
            "btn-g",
          );
        }
        if (canMarry)
          A(
            "marry",
            r.spouse != null ? "💞 Брак (дети)" : "💞 Брак",
            `−${marryCost} пищи · отн. ≥ 0, +20 к отн.`,
            e.rel < 0 || foodUnits() < marryCost,
          );
      }
      const accE = typeof entAccess === "function" ? entAccess(e) : null;
      if (
        accE &&
        (accE.mode === "river" || accE.mode === "sea") &&
        accE.bridgeSpot
      ) {
        acts.push(
          `<button class="btn btn-s" data-a="focusTile" data-x="${accE.bridgeSpot.x}" data-y="${accE.bridgeSpot.y}" data-tip="Показать на карте ближайший берег для переправы/моста">🧭 Берег (${accE.bridgeSpot.x}:${accE.bridgeSpot.y})</button>`,
        );
      }
      html += `<div class="ent-actions">${acts.join("")}</div>`;
    } else {
      const scE =
        typeof scoutCostFor === "function" ? scoutCostFor(e) : scoutCost();
      const wNote =
        typeof isWaterCrossExtraCost === "function" && isWaterCrossExtraCost(e)
          ? " <span class='warn'>(×1.5 через воду без плота/моста)</span>"
          : "";
      html += `<p class="hint">Земли (${e.mx}:${e.my}) скрыты туманом неизвестности. Отправьте разведчиков, чтобы открыть дипломатию и торговлю.${wNote}</p>
      <div class="ent-actions"><button class="btn btn-s btn-p" data-a="ent" data-id="${e.id}" data-do="scout" ${foodUnits() < scE ? "disabled" : ""}>🧭 Разведать (${scE} пищи)</button></div>`;
    }
    return html + `</div>`;
  }

  let out = "";
  const sel = S.ui.selTile;
  if (sel) {
    const t = tileAt(sel.x, sel.y);
    if (t && !t.owned) {
      const tr = TERRAIN[t.terr];
      const nearWild = nearestEntToTile(t.x, t.y, true);
      const nearAny = nearWild || nearestEntToTile(t.x, t.y, false);
      let extra = "";
      if (nearWild) {
        extra = `<div class="ent-actions">
          <button class="btn btn-s btn-p" data-a="ent" data-id="${nearWild.id}" data-do="scout">🧭 Разведать ближайшее племя (${scoutCost()} пищи)</button>
          <button class="btn btn-s" data-a="selEnt" data-id="${nearWild.id}">❔ Перейти к метке (${nearWild.mx}:${nearWild.my})</button>
        </div>`;
      } else if (nearAny) {
        extra = `<div class="ent-actions"><button class="btn btn-s" data-a="selEnt" data-id="${nearAny.id}">🕊️ Ближайший народ: ${esc(nearAny.name)}</button></div>`;
      }
      out += `<div class="card" style="margin-bottom:10px"><div class="rec-head"><span class="ri">❔</span><b>Участок ${t.x}:${t.y}</b><span class="tag" style="margin-left:auto">${tr.i} ${tr.n}</span></div>
        <p class="hint">На самой клетке нет стоянки, но вы можете разведать ближайшее племя или выбрать народ из списка ниже.</p>${extra}</div>`;
    }
  }

  const stNames = {
    scouted: "Разведаны",
    trade: "Торговля",
    ally: "Союз",
    union: "Уния",
    war: "ВОЙНА",
    vassal: "Вассал",
    conquered: "Покорены",
    assimilated: "Ассимилированы",
  };
  const stRank = {
    war: 0,
    ally: 1,
    trade: 2,
    scouted: 3,
    union: 4,
    vassal: 5,
    conquered: 6,
    assimilated: 7,
  };
  const knownEnts = S.world.ents
    .filter((x) => x.status !== "wild")
    .sort(
      (a, b) =>
        (stRank[a.status] ?? 9) - (stRank[b.status] ?? 9) || b.rel - a.rel,
    );
  const wildEnts = S.world.ents
    .filter((x) => x.status === "wild")
    .sort(
      (a, b) =>
        Math.hypot(a.mx - S.map.cx, a.my - S.map.cy) -
        Math.hypot(b.mx - S.map.cx, b.my - S.map.cy),
    );
  const sCost = scoutCost();

  const pacOn = typeof isAutoOn === "function" && isAutoOn("autoPacify");
  const pacMin =
    S.autoCfg && S.autoCfg.autoPacifyMinFood != null
      ? S.autoCfg.autoPacifyMinFood
      : 50;
  out += `<div class="card"><div class="rec-head" style="flex-wrap:wrap"><span class="ri">🕊️</span>Дипломатические связи<span style="margin-left:auto;display:flex;align-items:center;gap:6px"><button class="btn btn-s ${pacOn ? "btn-p" : ""}" data-a="togglePacify" data-tip="Автоматически слать дары вассалам и покорённым при отн. < 30 (оставляя на складе минимум ${pacMin} 🍖)">🎁 Авто-дары: ${pacOn ? "ВКЛ" : "ВЫКЛ"}</button><button class="btn btn-s" data-a="autoMenu" title="Настроить порог запасов пищи">⚙️</button><span class="tag">${knownEnts.length}/${S.world.ents.length} изв.</span></span></div>`;
  if (!knownEnts.length) {
    out += `<p class="hint">Пока вы не знаете ни одного соседа. Нажмите на метку ❔ на карте или отправьте разведчиков в неизвестные земли ниже.</p>`;
  } else {
    out += `<div class="dip-list">${knownEnts
      .map((x) => {
        const subSt = ["conquered", "assimilated", "vassal"].includes(x.status),
          isUnion = x.status === "union";
        const col = entStatusColor(x.status);
        const sc = S.warScore[x.id] || 0;
        const rPeaceX =
          typeof canReachPeace === "function" ? canReachPeace(x) : true;
        const gCost =
          typeof giftCostFor === "function"
            ? giftCostFor(x)
            : typeof giftCostOf === "function"
              ? giftCostOf(x)
              : 10 + S.stage * 5;
        const ac =
          typeof assimilationCost === "function"
            ? assimilationCost(x)
            : { food: 30 + S.stage * 10, kn: 15 };
        const canAssimPay = S.knowledge >= ac.kn || foodUnits() >= ac.food;
        const popMult = S.era > x.era ? 1.45 : 1.2;
        const minPresA = (x.stage + 1) * 18;
        const assimAllowed =
          S.stability >= 45 &&
          x.stage <= S.stage &&
          x.pop <= realmPop() * popMult &&
          prestige() >= minPresA;
        const vr = vassalReq(x);
        const cdG = typeof dipCdLeft === "function" ? dipCdLeft(x, "gift") : 0;
        const cdT = typeof dipCdLeft === "function" ? dipCdLeft(x, "trade") : 0;
        const cdAl = typeof dipCdLeft === "function" ? dipCdLeft(x, "ally") : 0;
        const cdV =
          typeof dipCdLeft === "function" ? dipCdLeft(x, "vassal") : 0;
        const cdAs =
          typeof dipCdLeft === "function" ? dipCdLeft(x, "assimilate") : 0;
        const gCoinCost =
          typeof giftCoinCostOf === "function"
            ? giftCoinCostOf(x)
            : Math.max(8, Math.round(gCost * 0.8));
        const isPacifyX = ["vassal", "conquered"].includes(x.status);
        const giftCapX = isPacifyX ? 75 : 35;
        const quickGift =
          !isUnion && x.status !== "war" && x.rel < giftCapX
            ? `<button class="btn btn-s" data-a="ent" data-id="${x.id}" data-do="gift" ${foodUnits() < gCost || cdG > 0 ? "disabled" : ""} data-tip="${isPacifyX ? "Умиротворить" : "Дар"} (−${gCost} пищи · +8 отн., до ${giftCapX})${cdG > 0 ? ` · ⏳ ${cdG} сез.` : ""}">🎁${cdG > 0 ? ` ${cdG}` : ""}</button>`
            : "";
        const quickGiftCoin =
          has("coin") && !isUnion && x.status !== "war" && x.rel < giftCapX
            ? `<button class="btn btn-s" data-a="ent" data-id="${x.id}" data-do="giftCoin" ${stock("coins") + 1e-6 < gCoinCost || cdG > 0 ? "disabled" : ""} data-tip="${isPacifyX ? "Умиротворить золотом" : "Дар золотом"} (−${gCoinCost} 🪙 · +8 отн., до ${giftCapX})${cdG > 0 ? ` · ⏳ ${cdG} сез.` : ""}">🪙${cdG > 0 ? ` ${cdG}` : ""}</button>`
            : "";
        const tCost = typeof tradeCostOf === "function" ? tradeCostOf(x) : 12;
        const tUsed = S.world.ents.filter((z) => z.status === "trade").length;
        const tMax =
          typeof maxTradeRoutes === "function" ? maxTradeRoutes() : 99;
        const wNeedX = !rPeaceX ? " · 🌊 нужен мост или 🛶 плот" : "";
        const tradeEvX =
          x.status === "scouted" && typeof aiDealEval === "function"
            ? aiDealEval(x, "trade")
            : null;
        const quickTrade =
          x.status === "scouted" && x.rel >= 10
            ? `<button class="btn btn-s" data-a="ent" data-id="${x.id}" data-do="trade" ${!rPeaceX || cdT > 0 || tUsed >= tMax || foodUnits() < tCost || (tradeEvX && !tradeEvX.ok) ? "disabled" : ""} data-tip="Открыть торговлю (−${tCost} 🍖 · путей ${tUsed}/${tMax})${wNeedX}${cdT > 0 ? ` · ⏳ ${cdT} сез.` : ""}${tradeEvX && typeof aiDealTipHtml === "function" ? aiDealTipHtml(tradeEvX) : ""}">⚖️</button>`
            : "";
        const allyEvX =
          !subSt &&
          !isUnion &&
          x.status !== "war" &&
          x.status !== "ally" &&
          typeof aiDealEval === "function"
            ? aiDealEval(x, "ally")
            : null;
        const quickAlly =
          !subSt && !isUnion && x.status !== "war" && x.status !== "ally"
            ? `<button class="btn btn-s" data-a="ent" data-id="${x.id}" data-do="ally" ${!rPeaceX || x.rel < 50 || cdAl > 0 || (allyEvX && !allyEvX.ok) ? "disabled" : ""} data-tip="Союз (нужны отн. ≥ 50)${wNeedX}${cdAl > 0 ? ` · ⏳ ${cdAl} сез.` : ""}${allyEvX && typeof aiDealTipHtml === "function" ? aiDealTipHtml(allyEvX) : ""}">🕊️</button>`
            : "";
        const quickVassal =
          !subSt && !isUnion && x.status !== "war"
            ? `<button class="btn btn-s" data-a="ent" data-id="${x.id}" data-do="vassal" ${!rPeaceX || x.rel < 20 || militaryPower() < x.mil * 0.9 || cdV > 0 ? "disabled" : ""} data-tip="Старшинство (путь силы: армия ≥ 90%, отн. ≥ 20, престиж ≥ ${vr.need} [−${vr.cost} ⚜️]; вассал теряет лояльность при смене правителя)${wNeedX}${cdV > 0 ? ` · ⏳ ${cdV} сез.` : ""}">👑</button>`
            : "";
        const heldV = S.tick - (x.vassalSince || 0);
        const quickAssim =
          !subSt && !isUnion && x.status !== "war"
            ? `<button class="btn btn-s btn-g" data-a="ent" data-id="${x.id}" data-do="assimilate" ${!rPeaceX || x.rel < 48 || !assimAllowed || !canAssimPay || cdAs > 0 ? "disabled" : ""} data-tip="Ассимилировать мирно (отн. ≥ 48, согласие ≥ 45, престиж ≥ ${minPresA}, ${ac.kn} 📚 или ${ac.food} 🍖)${wNeedX}${cdAs > 0 ? ` · ⏳ ${cdAs} сез.` : ""}">🤝</button>`
            : x.status === "vassal"
              ? `<button class="btn btn-s btn-g" data-a="ent" data-id="${x.id}" data-do="assimilate" ${!rPeaceX || heldV < 20 || x.rel < 70 || S.stability < 45 || !canAssimPay || cdAs > 0 ? "disabled" : ""} data-tip="Интегрировать вассала (${Math.min(20, heldV)}/20 сез., отн. ≥ 70, согласие ≥ 45, ${ac.kn} 📚 или ${ac.food} 🍖)${wNeedX}">🤝</button>`
              : "";
        const uFood = Math.round(ac.food * 0.5);
        const quickUnion =
          x.status === "ally"
            ? `<button class="btn btn-s btn-g" data-a="ent" data-id="${x.id}" data-do="union" ${!rPeaceX || x.rel < 80 || !x.marriedInto || x.stage > S.stage || prestige() < vr.need || S.knowledge < ac.kn || foodUnits() < uFood ? "disabled" : ""} data-tip="Уния равных (брак, отн. ≥ 80, престиж ≥ ${vr.need} [−${vr.cost} ⚜️], ${ac.kn} 📚, ${uFood} 🍖)${wNeedX}">🏛️</button>`
            : "";
        return `<div class="dip-row" style="border-left:3px solid ${col}">
          <div class="dip-meta">
            <div><b>${STAGES[Math.min(x.stage, 10)][2]} ${esc(x.name)}</b> ${(() => {
              const attX =
                typeof aiAttitude === "function" ? aiAttitude(x) : null;
              return attX
                ? `<span title="${attX.n}: ${attX.desc}" style="cursor:help">${attX.icon}</span>`
                : "";
            })()} <span class="tag" style="color:${col};border-color:${col}55;cursor:help" data-tip="${dipStatusTip(x)}" data-wiki="mechanics:trade">${stNames[x.status]}</span></div>
            <div class="hint">👥 ${fmt(x.pop)} · ⚔️ ${x.mil.toFixed(1)} · отн. <b class="${x.rel >= 20 ? "ok" : x.rel < 0 ? "bad" : ""}">${Math.round(x.rel)}</b>${(() => {
              const ax = typeof entAccess === "function" ? entAccess(x) : null;
              if (!ax || ax.mode === "space" || ax.mode === "land") return "";
              if (ax.mode === "bridge")
                return ' · <span class="ok" title="Через мост">🌉</span>';
              if (ax.mode === "river")
                return ' · <span class="warn" title="За рекой">🌊</span>';
              return ' · <span class="warn" title="За широкой водой">⛵</span>';
            })()}${subSt && x.status !== "assimilated" && x.rel < 25 ? ' <span class="warn" title="Опасность мятежа!">⚠️</span>' : ""}${x.status === "war" ? ` · <b class="${sc >= 0 ? "ok" : "bad"}">счёт ${Math.round(sc)}/100</b>` : ""} · ${x.mx}:${x.my}</div>
          </div>
          <div class="dip-btns">${quickGift}${quickGiftCoin}${quickTrade}${quickAlly}${quickVassal}${quickAssim}${quickUnion}<button class="btn btn-s btn-p" data-a="selEnt" data-id="${x.id}">Открыть</button></div>
        </div>`;
      })
      .join("")}</div>`;
  }
  out += `</div>`;

  if (wildEnts.length) {
    out += `<div class="card" style="margin-top:10px"><div class="rec-head"><span class="ri">🧭</span>Неизвестные рубежи<span class="tag" style="margin-left:auto">${wildEnts.length}</span></div>
      <p class="hint" style="margin-bottom:8px">Эти земли скрыты туманом — названия и сила племён откроются только после разведки.</p>
      <div class="dip-list">${wildEnts
        .map((w) => {
          const wt = tileAt(w.mx, w.my);
          const tr = wt ? TERRAIN[wt.terr] : null;
          return `<div class="dip-row">
            <div class="dip-meta">
              <b>❔ Земли у ${w.mx}:${w.my}</b>
              <div class="hint">${tr ? tr.i + " " + tr.n : "дальние земли"} · дикое племя</div>
            </div>
            <div class="dip-btns">
              <button class="btn btn-s" data-a="selEnt" data-id="${w.id}" title="Показать на карте">👁️</button>
              ${(() => {
                const scW =
                  typeof scoutCostFor === "function" ? scoutCostFor(w) : sCost;
                const wExtra =
                  typeof isWaterCrossExtraCost === "function" &&
                  isWaterCrossExtraCost(w);
                return `<button class="btn btn-s btn-p" data-a="ent" data-id="${w.id}" data-do="scout" ${foodUnits() < scW ? "disabled" : ""} ${wExtra ? 'data-tip="Через воду без плота/моста разведка обходится в 1.5 раза дороже"' : ""}>🧭 Разведать (${scW} 🍖${wExtra ? " 🌊" : ""})</button>`;
              })()}
            </div>
          </div>`;
        })
        .join("")}</div></div>`;
  }
  return out;
}

function ttxTable(map, defs, isFish, cell) {
  const keys = Object.keys(map).filter((k) => defs[k]);
  if (!keys.length)
    return `<p class="hint">${isFish ? "Водоём пуст или отсутствует." : "Зверь в округе выбит."}</p>`;
  return `<table class="ttx"><tr><th>Вид</th><th>Особей</th><th>Мясо</th>${isFish ? "" : "<th>Шкура</th>"}<th>Шанс</th><th>Риск</th><th>Прирост/год</th></tr>
 ${keys
   .sort((a, b) => map[b] - map[a])
   .map((k) => {
     const d = defs[k];
     const lim = cell
       ? isFish
         ? (cell.fishCap && cell.fishCap[k]) || d.cap
         : typeof cellAnimalCap === "function"
           ? cellAnimalCap(cell, k)
           : d.cap
       : d.cap;
     return `<tr data-tip="<b>${d.n}</b><br>${d.d}<br>Лимит этого участка: ${Math.floor(lim)}"><td>${d.i} ${d.n}</td><td>${Math.floor(map[k])}<span class="dim">/${Math.floor(lim)}</span></td><td>${d.meat}</td>${isFish ? "" : `<td>${d.hide}</td>`}<td>${Math.round(d.diff * 100)}%</td><td>${Math.round((d.danger || 0) * 100)}%</td><td>+${Math.round(d.regen * 100)}%</td></tr>`;
   })
   .join("")}</table>`;
}

function tileInfoHtml() {
  const sel = S.ui.selTile;
  if (sel == null)
    return `<p class="hint" style="margin-top:10px">Выберите участок на карте, чтобы увидеть его запасы и особенности добычи.</p>`;
  const t = tileAt(sel.x, sel.y);
  if (!t) return "";
  const tr = TERRAIN[t.terr];
  const owner = t.owned
    ? "<span class='tag' style='color:var(--ok)'>ваши владения</span>"
    : "<span class='tag'>чужая земля</span>";
  const ent = entAtTile(t.x, t.y, false);
  let html = `<div class="card" style="margin-top:11px"><div class="rec-head"><span class="ri">${tr.i}</span>${tr.n} · ${t.x}:${t.y} ${owner}${t.river ? ' <span class="tag">река</span>' : ""}${t.lake ? ' <span class="tag">озеро</span>' : ""}${t.bridge ? ` <span class="tag ok">🌉 ${t.bridge === "stone" ? "каменный мост" : "деревянный мост"}</span>` : ""}</div>`;
  if (ent) {
    html += `<div class="hint" style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px">
      <span>${ent.status === "wild" ? "❔ Здесь замечено неизвестное племя." : `${STAGES[Math.min(ent.stage, 10)][2]} Здесь живёт народ <b>${esc(ent.name)}</b> (численность: ${fmt(ent.pop)}).`}</span>
      <button class="btn btn-s btn-p" data-a="openEntDip" data-id="${ent.id}">${ent.status === "wild" ? "🧭 Разведать / Дипломатия" : "🕊️ Дипломатия"}</button>
    </div>`;
  }
  if (t.water && !S.map.space && typeof canBuildBridgeAt === "function") {
    if (t.bridge) {
      html += `<div style="margin:8px 0;display:flex;align-items:center;gap:8px;flex-wrap:wrap">
        <button class="btn btn-s btn-d" data-a="destroyBridge" data-x="${t.x}" data-y="${t.y}" data-tip="Разобрать переправу. Если мост вёл к мирному соседу или торговому партнёру — отношения упадут (−15…−25)">🔥 Разобрать мост</button>
        <span class="hint">Возврат материалов: ${t.bridge === "stone" ? "4 🗿" : "3 🌲"}</span>
      </div>`;
    } else {
      const bChk = canBuildBridgeAt(t.x, t.y);
      if (bChk.ok) {
        const wCost = BRIDGE_COSTS.wood;
        const sCost = BRIDGE_COSTS.stone;
        const canW = canPay(wCost);
        const canS = has("construction") && canPay(sCost);
        html += `<div class="card" style="margin:8px 0;padding:10px">
          <div style="font-weight:600;margin-bottom:6px">🌉 Построить мост</div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:6px">
            <button class="btn btn-s ${canW ? "btn-p" : ""}" data-a="buildBridge" data-x="${t.x}" data-y="${t.y}" data-kind="wood" ${canW ? "" : "disabled"}>🪵 Деревянный мост</button>
            <span class="chain" style="margin:0">${resChips(wCost)}</span>
          </div>
          ${
            has("construction")
              ? `<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
                  <button class="btn btn-s ${canS ? "btn-p" : ""}" data-a="buildBridge" data-x="${t.x}" data-y="${t.y}" data-kind="stone" ${canS ? "" : "disabled"}>🗿 Каменный мост</button>
                  <span class="chain" style="margin:0">${resChips(sCost)}</span>
                </div>`
              : ""
          }
        </div>`;
      } else {
        html += `<div class="hint" style="margin:6px 0">🌉 ${bChk.why}</div>`;
      }
    }
  }
  html += `<div class="tile-grid">
  <div class="res-chip"><span class="ri">🌲</span>Деревья<b>${Math.floor(t.trees)}/${Math.floor(t.treesMax)}</b></div>
  <div class="res-chip"><span class="ri">🍓</span>Ягодники<b>${(t.berry != null ? t.berry : t.berryCap).toFixed(1)}/${t.berryCap.toFixed(1)}</b></div>
  <div class="res-chip"><span class="ri">🍃</span>Волокно<b>${(t.fiber != null ? t.fiber : t.fiberCap).toFixed(1)}/${t.fiberCap.toFixed(1)}</b></div>
  <div class="res-chip"><span class="ri">🌿</span>Травы<b>${(t.herb != null ? t.herb : t.herbCap).toFixed(1)}/${t.herbCap.toFixed(1)}</b></div></div>`;
  const mins = Object.keys(t.min).filter((k) => t.min[k] >= 1 && RES[k]);
  if (mins.length)
    html += `<div class="chain" style="margin-top:9px">${mins.map((k) => `<span class="chip">${RES[k][1]} ${RES[k][0]} ${fmt(t.min[k])}</span>`).join("")}</div>`;
  html += `<div class="sect" style="font-size:14px">🦌 Дичь и особенности охоты</div>${ttxTable(t.animals, ANIMALS, false, t)}`;
  html += `<div class="sect" style="font-size:14px">🐟 Рыба и особенности лова</div>${t.water ? ttxTable(t.fish, fishTable(), true, t) : '<p class="hint">Водоёма нет — ловить нечего.</p>'}`;
  return html + `</div>`;
}

function mapSubPanelHtml() {
  let html = "";
  if (S.ui.overlay === "diplomacy") {
    const stRank = {
      war: 0,
      ally: 1,
      trade: 2,
      scouted: 3,
      union: 4,
      vassal: 5,
      conquered: 6,
      assimilated: 7,
    };
    const stIcon = {
      war: "⚔️",
      ally: "🕊️",
      trade: "⚖️",
      scouted: "🧭",
      union: "🤝",
      vassal: "👑",
      conquered: "🏳️",
      assimilated: "🤝",
    };
    const knownEnts = S.world.ents
      .filter((e) => e.status !== "wild")
      .sort(
        (a, b) =>
          (stRank[a.status] ?? 9) - (stRank[b.status] ?? 9) || b.rel - a.rel,
      );
    const wildCount = S.world.ents.length - knownEnts.length;
    const inGuide = !!(S.ui && S.ui.dipGuide);
    html += `<div class="region-chips">
      <button class="rchip ${S.ui.selEnt == null && !inGuide ? "sel" : ""}" data-a="clearEnt">📜 Все связи (${knownEnts.length}${wildCount ? ` · ❔ ${wildCount}` : ""})</button>
      <button class="rchip ${inGuide ? "sel" : ""}" data-a="dipGuide">📖 Справка</button>
      ${knownEnts
        .map(
          (e) =>
            `<button class="rchip ${S.ui.selEnt === e.id && !inGuide ? "sel" : ""}" data-a="selEnt" data-id="${e.id}" style="border-color:${entStatusColor(e.status)}66">${stIcon[e.status] || ""} ${esc(e.name)} <span class="mono" style="opacity:.75">${Math.round(e.rel)}</span></button>`,
        )
        .join("")}
    </div>`;
    html += diplomacyCardHtml();
  } else {
    html += `<div id="tileInfo">${tileInfoHtml()}</div>`;
    html += `<div class="sect">🏞️ Прежние земли (${S.lands.length})</div>`;
    if (!S.lands.length)
      html += `<p class="hint">Пока это первая земля рода. При провозглашении нового строя вся она целиком войдёт в зону добычи.</p>`;
    else
      html += S.lands
        .slice()
        .reverse()
        .map(
          (l) =>
            `<div class="land-row"><b>${esc(l.name)}</b><span class="hint">${l.area} уч. · строй ${l.stage}</span><span class="chip">🌲 ${fmt(l.trees)}</span><span class="chip">🦌 ${fmt(animalSum(l))}</span><span class="chip ${l.water ? "" : "lack"}">🐟 ${l.water ? fmt(fishSum(l)) : "—"}</span></div>`,
        )
        .join("");
  }
  return html;
}

function renderMapSubPanel() {
  const sub = $("mapSubPanel");
  if (sub) sub.innerHTML = mapSubPanelHtml();
}

const mapOwnedCount = () =>
  S && S.map && Array.isArray(S.map.tiles)
    ? S.map.tiles.filter((t) => t.owned).length
    : 0;

function viewMap() {
  const m = S.map;
  return `<div id="mapHeader">${mapHeaderHtml()}</div>
 <div class="map-toolbar">${OVERLAYS.map(([k, n]) => `<button class="ov-chip ${S.ui.overlay === k ? "sel" : ""}" data-a="overlay" data-id="${k}">${n}</button>`).join("")}
 <button class="ov-chip ${S.ui.mv.center !== false ? "sel" : ""}" id="mapCenterBtn" data-a="mapCenter" style="margin-left:auto" data-tip="При включении приближение, отдаление и обзор удерживают центр на вашем поселении">Центр: ${S.ui.mv.center !== false ? "вкл" : "выкл"}</button></div>
 <div class="map-shell"><canvas id="mapCanvas"></canvas>
  <div class="map-zoom"><button data-a="zoom" data-id="in" aria-label="Приблизить">+</button><button data-a="zoom" data-id="out" aria-label="Отдалить">−</button><button data-a="zoom" data-id="fit" aria-label="Вписать">⤢</button></div>
  <div class="map-scale" id="mapScale">${mapScaleLabel(m.stage)} · под контролем ${mapOwnedCount()}/${m.size * m.size}</div>
 </div>
 <div class="map-legend">${
   S.ui.overlay === "diplomacy"
     ? `<span><i style="background:var(--acc1)"></i>👑 вы</span><span><i style="background:#8a7f72"></i>❔ неизвестны</span><span><i style="background:#ffc24d"></i>🧭 разведаны</span><span><i style="background:#59c8ff"></i>⚖️ торговля</span><span><i style="background:#8fd6a0"></i>🕊️ союз</span><span><i style="background:#6fd66f"></i>🤝 подчинены</span><span><i style="background:#ff5c5c"></i>⚔️ война</span>`
     : `${Object.keys(TERRAIN)
         .filter((k) =>
           m.space
             ? ["void", "planet", "asteroid", "gas", "star", "water"].includes(
                 k,
               )
             : [
                 "water",
                 "forest",
                 "grass",
                 "hill",
                 "mount",
                 "marsh",
                 "sand",
               ].includes(k),
         )
         .map(
           (k) =>
             `<span><i style="background:${TERRAIN[k].c}"></i>${TERRAIN[k].i} ${TERRAIN[k].n}</span>`,
         )
         .join(
           "",
         )}<span><i style="background:var(--acc1)"></i>👑 ваше</span><span><i style="background:var(--bad)"></i>⚔️ война</span>`
 }</div>
 <div id="mapSubPanel">${mapSubPanelHtml()}</div>`;
}

let mapDrag = null;

function mapEntAt(px, py) {
  const g = mapGeom();
  if (!g || !S || !S.world) return null;
  const r = Math.max(10, Math.min(18, g.cs * 0.55));
  let best = null,
    bestD = Infinity;
  S.world.ents.forEach((e) => {
    const ex = g.ox + (e.mx + 0.5) * g.cs,
      ey = g.oy + (e.my + 0.5) * g.cs;
    const d = Math.hypot(px - ex, py - ey);
    if (d <= r && d < bestD) {
      best = e;
      bestD = d;
    }
  });
  return best;
}

function updateMapCenterBtn() {
  const btn = $("mapCenterBtn");
  if (!btn || !S || !S.ui || !S.ui.mv) return;
  const on = S.ui.mv.center !== false;
  btn.classList.toggle("sel", on);
  btn.textContent = `Центр: ${on ? "вкл" : "выкл"}`;
}

function bindMapCanvas() {
  const cv = $("mapCanvas");
  if (!cv || cv.dataset.bound) return;
  cv.dataset.bound = "1";
  const pos = (e) => {
    const r = cv.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const endDrag = () => {
    mapDrag = null;
    cv.classList.remove("drag");
  };
  cv.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    mapAnim.active = false;
    try {
      cv.setPointerCapture(e.pointerId);
    } catch (err) {}
    mapDrag = { ...pos(e), moved: 0, pointerId: e.pointerId };
    cv.classList.add("drag");
  });
  cv.addEventListener("pointermove", (e) => {
    const p = pos(e);
    if (mapDrag) {
      if (e.pointerId !== mapDrag.pointerId) return;
      if (e.pointerType === "mouse" && (e.buttons & 1) === 0) {
        endDrag();
        return;
      }
      const dx = p.x - mapDrag.x,
        dy = p.y - mapDrag.y;
      mapDrag.moved += Math.abs(dx) + Math.abs(dy);
      if (mapDrag.moved >= 6 && S.ui.mv.center !== false) {
        S.ui.mv.center = false;
        updateMapCenterBtn();
      }
      S.ui.mv.ox += dx;
      S.ui.mv.oy += dy;
      mapDrag.x = p.x;
      mapDrag.y = p.y;
      drawMap();
      return;
    }
    const ent = mapEntAt(p.x, p.y);
    const t = mapTileAt(p.x, p.y);
    if (ent) {
      if (ent.status === "wild") {
        showTipAt(
          e.clientX,
          e.clientY,
          `<b>❔ Неизвестный участок / племя</b><br><span class="dim">клик — разведать земли</span>`,
        );
      } else {
        showTipAt(
          e.clientX,
          e.clientY,
          `<b>${STAGES[Math.min(ent.stage, 10)][2]} ${esc(ent.name)}</b><br>Народ: ${fmt(ent.pop)} · отн. ${Math.round(ent.rel)}<br><span class="dim">клик — дипломатия</span>`,
        );
      }
      return;
    }
    if (t) {
      const tr = TERRAIN[t.terr];
      if (S.ui.overlay === "diplomacy" && !t.owned) {
        const inf = entAtTile(t.x, t.y, true);
        showTipAt(
          e.clientX,
          e.clientY,
          inf
            ? `<b>${STAGES[Math.min(inf.stage, 10)][2]} Владения «${esc(inf.name)}»</b><br><span class="dim">клик — дипломатия</span>`
            : `<b>❔ Неизвестные земли</b> (${tr.i} ${tr.n})<br><span class="dim">клик — осмотреть / разведать</span>`,
        );
      } else {
        showTipAt(
          e.clientX,
          e.clientY,
          `<b>${tr.i} ${tr.n}</b> ${t.owned ? "· ваш" : "· чужой"}${t.bridge ? ` · 🌉 мост` : ""}<br>🌲 ${Math.floor(t.trees)} · 🦌 ${Math.floor(animalSum(t))} · 🐟 ${t.water ? Math.floor(fishSum(t)) : "—"}<br><span class="dim">клик — подробности</span>`,
        );
      }
    } else hideTip();
  });
  cv.addEventListener("pointerup", (e) => {
    if (mapDrag && e.pointerId !== mapDrag.pointerId) return;
    cv.classList.remove("drag");
    if (mapDrag && mapDrag.moved < 6) {
      const p = pos(e);
      const entHit = mapEntAt(p.x, p.y);
      const t = mapTileAt(p.x, p.y);
      if (S.ui.overlay === "diplomacy") {
        S.ui.dipGuide = false;
        if (entHit) {
          S.ui.selEnt = entHit.id;
          S.ui.selTile = { x: entHit.mx, y: entHit.my };
        } else if (t) {
          S.ui.selTile = { x: t.x, y: t.y };
          const ent = entAtTile(t.x, t.y, true);
          S.ui.selEnt = ent ? ent.id : null;
        }
        renderMapSubPanel();
        drawMap();
        SFX.click();
      } else if (t) {
        S.ui.selTile = { x: t.x, y: t.y };
        const ent = entHit || entAtTile(t.x, t.y, false);
        if (ent) S.ui.selEnt = ent.id;
        renderMapSubPanel();
        drawMap();
        SFX.click();
      }
    }
    endDrag();
  });
  cv.addEventListener("pointercancel", endDrag);
  cv.addEventListener("pointerleave", () => {
    hideTip();
    if (mapDrag) endDrag();
  });
  cv.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      e.stopPropagation();
      hideTip();
      const p = pos(e);
      const factor = Math.exp(-clamp(e.deltaY, -180, 180) * 0.0014);
      zoomMap(factor, p.x, p.y);
    },
    { passive: false },
  );
}

let mapAnim = { active: false, tz: 1, tox: 0, toy: 0, raf: 0 };

function centerOffsetFor(z) {
  const cv = $("mapCanvas");
  if (!cv || !S || !S.map) return { ox: 0, oy: 0 };
  const w = cv.clientWidth || 600,
    h = cv.clientHeight || 420,
    m = S.map;
  const cs = (Math.min(w, h) / m.size) * z;
  return {
    ox: (m.size / 2 - (m.cx + 0.5)) * cs,
    oy: (m.size / 2 - (m.cy + 0.5)) * cs,
  };
}

function animateMapTo(tz, tox, toy) {
  mapAnim.tz = tz;
  mapAnim.tox = tox;
  mapAnim.toy = toy;
  mapAnim.active = true;
  if (mapAnim.raf) return;
  const step = () => {
    mapAnim.raf = 0;
    if (!mapAnim.active || !S || !S.ui || !S.ui.mv || S.ui.tab !== "map") {
      mapAnim.active = false;
      return;
    }
    const v = S.ui.mv;
    const dz = mapAnim.tz - v.z,
      dx = mapAnim.tox - v.ox,
      dy = mapAnim.toy - v.oy;
    if (Math.abs(dz) < 0.002 && Math.abs(dx) < 0.3 && Math.abs(dy) < 0.3) {
      v.z = mapAnim.tz;
      v.ox = mapAnim.tox;
      v.oy = mapAnim.toy;
      mapAnim.active = false;
      drawMap();
      return;
    }
    v.z += dz * 0.28;
    v.ox += dx * 0.28;
    v.oy += dy * 0.28;
    drawMap();
    mapAnim.raf = requestAnimationFrame(step);
  };
  mapAnim.raf = requestAnimationFrame(step);
}

function mapGeom() {
  const cv = $("mapCanvas");
  if (!cv) return null;
  const w = cv.clientWidth,
    h = cv.clientHeight,
    m = S.map,
    v = S.ui.mv;
  const base = Math.min(w, h) / m.size;
  const cs = base * v.z;
  const ox = (w - cs * m.size) / 2 + v.ox,
    oy = (h - cs * m.size) / 2 + v.oy;
  return { w, h, cs, ox, oy };
}

function mapTileAt(px, py) {
  const g = mapGeom();
  if (!g) return null;
  const x = Math.floor((px - g.ox) / g.cs),
    y = Math.floor((py - g.oy) / g.cs);
  return tileAt(x, y);
}

function zoomMap(f, px, py) {
  const g = mapGeom();
  if (!g) return;
  const v = S.ui.mv;
  const curZ = mapAnim.active ? mapAnim.tz : v.z;
  const curOx = mapAnim.active ? mapAnim.tox : v.ox;
  const curOy = mapAnim.active ? mapAnim.toy : v.oy;
  const nz = clamp(curZ * f, 0.6, 6);
  let targetOx = curOx,
    targetOy = curOy;
  if (v.center !== false) {
    const co = centerOffsetFor(nz);
    targetOx = co.ox;
    targetOy = co.oy;
  } else if (px != null) {
    const base = Math.min(g.w, g.h) / S.map.size;
    const cs1 = base * curZ;
    const ox1 = (g.w - cs1 * S.map.size) / 2 + curOx;
    const oy1 = (g.h - cs1 * S.map.size) / 2 + curOy;
    const wx = (px - ox1) / cs1,
      wy = (py - oy1) / cs1;
    const cs2 = base * nz;
    const ox2 = (g.w - cs2 * S.map.size) / 2,
      oy2 = (g.h - cs2 * S.map.size) / 2;
    targetOx = px - (ox2 + wx * cs2);
    targetOy = py - (oy2 + wy * cs2);
  }
  animateMapTo(nz, targetOx, targetOy);
}

function drawMap() {
  const cv = $("mapCanvas");
  if (!cv || !S || !S.map) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = cv.clientWidth || 600,
    h = cv.clientHeight || 420;
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(h * dpr);
  }
  const ctx = cv.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const g = mapGeom();
  if (!g) return;
  ctx.clearRect(0, 0, w, h);
  const cs = getComputedStyle(document.body),
    acc = cs.getPropertyValue("--acc1").trim() || "#ff9d45",
    acc2 = cs.getPropertyValue("--acc2").trim() || "#ff5c33";
  const m = S.map,
    ov = S.ui.overlay,
    dip = ov === "diplomacy";
  const maxTrees = Math.max(1, ...m.tiles.map((t) => t.treesMax));

  for (let i = 0; i < m.tiles.length; i++) {
    const t = m.tiles[i],
      x = g.ox + t.x * g.cs,
      y = g.oy + t.y * g.cs;
    if (x + g.cs < 0 || y + g.cs < 0 || x > w || y > h) continue;
    const tr = TERRAIN[t.terr];
    ctx.fillStyle = tr.c;
    ctx.globalAlpha = t.owned ? 1 : dip ? 0.36 : 0.5;
    ctx.fillRect(x, y, g.cs + 0.5, g.cs + 0.5);
    ctx.globalAlpha = 1;

    if (dip && !t.owned) {
      const inf = entAtTile(t.x, t.y, true);
      if (inf) {
        ctx.fillStyle = entStatusColor(inf.status);
        ctx.globalAlpha = 0.24;
        ctx.fillRect(x, y, g.cs + 0.5, g.cs + 0.5);
        ctx.globalAlpha = 0.65;
        ctx.strokeStyle = entStatusColor(inf.status);
        ctx.lineWidth = 1;
        ctx.strokeRect(x + 0.5, y + 0.5, g.cs - 1, g.cs - 1);
        ctx.globalAlpha = 1;
      }
    }

    let heat = 0,
      col = null;
    if (ov === "trees" && t.treesMax > 0) {
      heat = t.trees / maxTrees;
      col = "#7ef07e";
    } else if (ov === "animals") {
      heat = clamp(animalSum(t) / 70, 0, 1);
      col = "#ffc24d";
    } else if (ov === "fish" && t.water) {
      heat = clamp(fishSum(t) / 500, 0, 1);
      col = "#7de8ff";
    } else if (ov === "min") {
      heat = clamp(
        Object.values(t.min).reduce((s, v) => s + v, 0) / 1600,
        0,
        1,
      );
      col = "#e8a13c";
    }
    if (col && heat > 0.02) {
      ctx.fillStyle = col;
      ctx.globalAlpha = 0.12 + heat * 0.55;
      ctx.fillRect(x, y, g.cs + 0.5, g.cs + 0.5);
      ctx.globalAlpha = 1;
    }
    if (t.owned) {
      ctx.strokeStyle = acc;
      ctx.globalAlpha = dip ? 0.75 : 0.55;
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, y + 0.5, g.cs - 1, g.cs - 1);
      ctx.globalAlpha = 1;
    }
    if (g.cs > 13 && t.water && (t.river || t.lake) && !t.bridge) {
      ctx.fillStyle = "rgba(255,255,255,.5)";
      ctx.font = `${Math.min(11, g.cs * 0.5)}px serif`;
      ctx.textAlign = "center";
      ctx.fillText(t.river ? "〰" : "◍", x + g.cs / 2, y + g.cs * 0.68);
    }
    if (t.bridge) {
      const l = tileAt(t.x - 1, t.y),
        r = tileAt(t.x + 1, t.y),
        u = tileAt(t.x, t.y - 1),
        d = tileAt(t.x, t.y + 1);
      const horiz =
        (l && (!l.water || l.bridge)) || (r && (!r.water || r.bridge));
      const vert =
        (u && (!u.water || u.bridge)) || (d && (!d.water || d.bridge));
      const spanW = Math.max(4, g.cs * 0.34);
      ctx.save();
      ctx.fillStyle = t.bridge === "stone" ? "#b8b2a6" : "#b57a42";
      ctx.strokeStyle = t.bridge === "stone" ? "#5a564e" : "#5e3a1a";
      ctx.lineWidth = 1.2;
      if (horiz || !vert) {
        ctx.fillRect(x, y + (g.cs - spanW) / 2, g.cs, spanW);
        ctx.strokeRect(x, y + (g.cs - spanW) / 2, g.cs, spanW);
      }
      if (vert) {
        ctx.fillRect(x + (g.cs - spanW) / 2, y, spanW, g.cs);
        ctx.strokeRect(x + (g.cs - spanW) / 2, y, spanW, g.cs);
      }
      ctx.restore();
    }
  }

  const cx = g.ox + (m.cx + 0.5) * g.cs,
    cy = g.oy + (m.cy + 0.5) * g.cs;

  S.world.ents.forEach((e) => {
    const sub = ["conquered", "assimilated", "vassal", "union"].includes(
      e.status,
    );
    if (!dip && e.status !== "war") return;
    if (!["trade", "ally", "war"].includes(e.status) && !sub) return;
    const x = g.ox + (e.mx + 0.5) * g.cs,
      y = g.oy + (e.my + 0.5) * g.cs;
    const acc = typeof entAccess === "function" ? entAccess(e) : null;
    const pts = typeof pathToEnt === "function" ? pathToEnt(e) : null;
    const blocked = acc && (acc.mode === "river" || acc.mode === "sea");
    ctx.save();
    ctx.beginPath();
    ctx.setLineDash(blocked ? [3, 6] : sub ? [] : [5, 5]);
    if (pts && pts.length >= 2 && !blocked) {
      ctx.moveTo(
        g.ox + (pts[0].x + 0.5) * g.cs,
        g.oy + (pts[0].y + 0.5) * g.cs,
      );
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(
          g.ox + (pts[i].x + 0.5) * g.cs,
          g.oy + (pts[i].y + 0.5) * g.cs,
        );
      }
    } else {
      ctx.moveTo(cx, cy);
      ctx.lineTo(x, y);
    }
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#080604";
    ctx.globalAlpha = 0.85;
    ctx.lineWidth = e.status === "war" ? 4.2 : 3.4;
    ctx.stroke();

    ctx.strokeStyle = blocked ? "#7de8ff" : entStatusColor(e.status);
    ctx.globalAlpha = blocked ? 0.9 : e.status === "war" ? 0.95 : 0.9;
    ctx.lineWidth = e.status === "war" ? 2 : 1.6;
    ctx.stroke();
    if (blocked && g.cs > 12) {
      ctx.setLineDash([]);
      ctx.globalAlpha = 0.85;
      ctx.font = `${Math.min(12, g.cs * 0.45)}px serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("🌊", (cx + x) / 2, (cy + y) / 2);
    }
    ctx.restore();
  });

  S.world.ents.forEach((e) => {
    const x = g.ox + (e.mx + 0.5) * g.cs,
      y = g.oy + (e.my + 0.5) * g.cs;
    if (x < -20 || y < -20 || x > w + 20 || y > h + 20) return;
    const col = entStatusColor(e.status);
    const r = Math.max(dip ? 7 : 5, Math.min(14, g.cs * (dip ? 0.48 : 0.42)));
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 7);
    ctx.fillStyle = "rgba(8,5,3,.86)";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = col;
    ctx.stroke();
    if (e.status === "war" || (dip && e.status === "wild")) {
      const pulse =
        (Math.sin(performance.now() / (e.status === "war" ? 300 : 650)) + 1) /
        2;
      ctx.beginPath();
      ctx.arc(x, y, r + 3 + pulse * 4, 0, 7);
      ctx.strokeStyle =
        e.status === "war"
          ? `rgba(255,92,92,${0.55 - pulse * 0.35})`
          : `rgba(255,194,77,${0.45 - pulse * 0.25})`;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    if (g.cs > 10) {
      ctx.fillStyle = "#f2e9dc";
      ctx.font = `${Math.min(12, r * 1.2)}px serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(
        e.status === "wild" ? "❔" : STAGES[Math.min(e.stage, 10)][2],
        x,
        y + 0.5,
      );
    }
    if (dip && g.cs > 24 && e.status !== "wild") {
      ctx.fillStyle = "#f2e9dc";
      ctx.font = "10px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(e.name.slice(0, 14), x, y + r + 11);
    }
    if (S.ui.selEnt === e.id) {
      ctx.beginPath();
      ctx.arc(x, y, r + 6, 0, 7);
      ctx.strokeStyle = acc2;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  });

  const pr = Math.max(8, Math.min(16, g.cs * 0.6));
  const pulse = (Math.sin(performance.now() / 700) + 1) / 2;
  ctx.beginPath();
  ctx.arc(cx, cy, pr + 4 + pulse * 5, 0, 7);
  ctx.strokeStyle = "rgba(255,157,69," + (0.45 - pulse * 0.3) + ")";
  ctx.lineWidth = 2;
  ctx.stroke();
  const grd = ctx.createRadialGradient(cx, cy, 1, cx, cy, pr);
  grd.addColorStop(0, acc);
  grd.addColorStop(1, acc2);
  ctx.beginPath();
  ctx.arc(cx, cy, pr, 0, 7);
  ctx.fillStyle = grd;
  ctx.fill();
  ctx.fillStyle = "#1a1006";
  ctx.font = `${Math.min(15, pr * 1.1)}px serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("👑", cx, cy + 1);

  if (S.ui.selTile) {
    const t = tileAt(S.ui.selTile.x, S.ui.selTile.y);
    if (t) {
      ctx.strokeStyle = acc2;
      ctx.lineWidth = 2.5;
      ctx.strokeRect(
        g.ox + t.x * g.cs + 1,
        g.oy + t.y * g.cs + 1,
        g.cs - 2,
        g.cs - 2,
      );
    }
  }
  ctx.textBaseline = "alphabetic";
  const ms = $("mapScale");
  if (ms)
    ms.textContent = `${mapScaleLabel(m.stage)} · ${Math.round((S.ui.mv.z || 1) * 100)}% · под контролем ${mapOwnedCount()}/${m.size * m.size}`;
}

export {
  animateMapTo, bindMapCanvas, centerOffsetFor, drawMap, mapGeom, mapHeaderHtml,
  mapOwnedCount, mapSubPanelHtml, renderMapSubPanel, updateMapCenterBtn, viewMap, zoomMap,
};
