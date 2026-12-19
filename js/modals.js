"use strict";
import {
  BUILDINGS, DIFF, EVOLVE_LVL, ITEM_CAPS, JOBS, RECIPES,
  RES, SALVAGE, SKILLS, STAGES, TRAITS,
} from "./data.js";
import {
  S, age, alive, byId, canPay, foodUnits, lvl, ruler, stock,
} from "./state.js";
import {
  clamp,
} from "./core/calc.js";
import {
  $,
} from "./core/dom.js";
import {
  esc, fmt,
} from "./core/format.js";
import {
  bcount, canAddNamedToDyn, dynById, effBcount, has, housingCap, isPlayerControlled, isRecAutoOn, jobUnlocked, knMult, log, popTotal, prestige, realmPop, recId, recUnlocked, rulingDyn, stabilityState, toast, workersOf,
} from "./util.js";
import {
  loadPrefs,
} from "./storage.js";
import {
  SFX,
} from "./audio.js";
import {
  T,
} from "./map.js";
import {
  dynBorrowEval, getSuccLaw, heirCandidates, marriageCandidatesFor,
} from "./people.js";
import {
  canSalvageItem, constructCoeff, craftSupportStats, farmerFertilizerReq, farmerFertilizerShare, leatherScraperChance,
  salvageExcessCount,
} from "./economy/index.js";
import {
  autoUnlocked, ensureAutoCfg, getAutoLimit,
} from "./automation.js";
import {
  nextStageName,
} from "./simulation.js";
import {
  loadAdvisorState,
} from "./tutorial.js";
import {
  openWiki,
} from "./wiki.js";
import {
  gameOverFn, pauseGame,
} from "./app/boot.js";


/* ============================ МОДАЛЫ: openModal/closeModal, престолонаследие/провозглашение/победа/гейм-овер, настройки/авто/бонусы/склад/справка (перенесено из ui.js) ============================ */
let modalDismissable = true;

function openModal(html, dismissable = true) {
  modalDismissable = dismissable;
  $("modalBox").innerHTML = html;
  $("modalRoot").classList.add("on");
}

function closeModal() {
  $("modalRoot").classList.remove("on");
  if (typeof S !== "undefined" && S && !S.gameOver) {
    if (S.succession) {
      openSuccession(S.succession.cause);
      return;
    }
    if (S.pendingProclaim) {
      openProclaim();
      return;
    }
  }
}

function openSuccession(cause) {
  const deadR = byId(S.rulerId),
    heirs = heirCandidates(),
    r = byId(S.rulerId);
  let html = `<h2 class="bad">⚱️ Трон осиротел</h2><p class="lede">${esc(deadR ? deadR.name : "Правитель")} ${esc(cause)}.</p>`;
  if (heirs.length) {
    const lawName =
      typeof getSuccLaw === "function" && getSuccLaw() === "primogeniture"
        ? "Прямая кровь"
        : "Родовое старшинство";
    html += `<div class="sect">${r && r.dyn != null ? `Наследники рода · закон: ${lawName}` : "Наследники крови"}</div><div class="heir-grid">`;
    const rightfulId = heirs[0].id;
    const hasDes = !!(S.flags && S.flags.designatedHeir === rightfulId);
    heirs.slice(0, 8).forEach((h) => {
      const a = age(h),
        top = Object.keys(h.sk).sort((x, y) => h.sk[y] - h.sk[x])[0];
      const isRightful = h.id === rightfulId;
      const badge = isRightful
        ? `<div class="hint ok">👑 ${hasDes ? "Названый преемник" : "Законный преемник"} (${a < 16 ? "⚠ регентство" : "+5 ⚖️"})</div>`
        : `<div class="hint bad">⚠ В обход преемника: −${hasDes ? 25 : 20} ⚖️ · смута 4 г. (−15% добычи)</div>`;
      const pars = (h.parents || []).map(byId).filter(Boolean);
      const isChild = !!(deadR && h.parents && h.parents.includes(deadR.id));
      const isSib = !!(
        !isChild &&
        deadR &&
        deadR.parents &&
        h.parents &&
        h.parents.some((pid) => deadR.parents.includes(pid))
      );
      const relStr = isChild
        ? h.sex === "f"
          ? "Дочь правителя"
          : "Сын правителя"
        : isSib
          ? h.sex === "f"
            ? "Сестра правителя"
            : "Брат правителя"
          : "Сородич";
      const parStr = pars.length
        ? `<div class="hint">👪 от ${pars.map((x) => esc(x.name) + (x.alive ? "" : " †")).join(" и ")}</div>`
        : "";
      html += `<button class="heir-card" style="${isRightful ? "border-color:var(--gold)" : ""}" data-a="heir" data-id="${h.id}"><b class="serif" style="font-size:17px">${h.sex === "m" ? "👦" : "👧"} ${esc(h.name)}</b><div class="hint">${relStr} · ${a} лет · ${h.traits.map((t) => TRAITS[t][0]).join(", ") || "без черт"}</div>${parStr}${top ? `<div class="hint">${SKILLS[top][1]} ${SKILLS[top][0]} — ур. ${lvl(h, top)}</div>` : ""}${badge}</button>`;
    });
    html += `</div>`;
  } else {
    const dyns = S.dyn
      .map((d) => ({
        d,
        mem: alive().filter((p) => p.dyn === d.id),
      }))
      .filter((x) => x.mem.length > 0)
      .sort((a, b) => b.d.rep - a.d.rep);
    if (dyns.length) {
      html += `<p class="lede bad">Род прервался. Трон предлагается другим родам по репутации.</p><div class="heir-grid">`;
      dyns.forEach(({ d, mem }) => {
        const best = mem.sort((a, b) => {
          const aa = age(a) >= 16 ? 1 : 0,
            bb = age(b) >= 16 ? 1 : 0;
          if (aa !== bb) return bb - aa;
          return (
            lvl(b, "rule") * 3 +
            Object.values(b.sk).reduce((s, v) => s + v, 0) -
            (lvl(a, "rule") * 3 +
              Object.values(a.sk).reduce((s, v) => s + v, 0))
          );
        })[0];
        const isChild = age(best) < 16;
        html += `<button class="heir-card" data-a="dyn" data-id="${d.id}"><b class="serif" style="font-size:17px;color:${d.color}">🏛️ ${esc(d.name)}</b><div class="dyn-rep"><span class="hint">Репутация</span><span class="meter"><i style="width:${clamp(d.rep, 0, 100)}%"></i></span><b class="mono">${Math.round(d.rep)}</b></div><div class="hint" style="margin-top:6px">Кандидат: <b>${esc(best.name)}</b>, ${age(best)} лет${isChild ? " <span class='warn'>(регентство)</span>" : ""}</div></button>`;
      });
      html += `</div>`;
    } else {
      gameOverFn("Род прервался, и никто не оказался достоин костра власти.");
      return;
    }
  }
  html += `<div style="text-align:center;margin-top:12px"><button class="btn btn-s" data-wl="mechanics:dynasty">📖 О наследовании и регентстве</button></div>`;
  openModal(html, false);
}

function openProclaim() {
  openModal(
    `<div class="stage-rays"><div class="hint" style="letter-spacing:3px">РЕГИОН ОБЪЕДИНЁН</div>
 <div style="font-size:44px;margin:10px 0">${STAGES[Math.min(S.stage + 1, 10)][2]}</div>
 <div class="big">${esc(S.setName)} —<br>${nextStageName()}</div>
 <p class="lede" style="margin-top:12px">Вся прежняя земля станет зоной добычи (деревьев: ${fmt(T ? T.trees : 0)}, зверя: ${fmt(T ? T.animalTotal : 0)}, рыбы: ${T && T.water ? fmt(T.fishTotal) : 0}). Карта отдалится — откроются новый масштаб и новые народы.</p>
 <button class="btn btn-p" data-a="proclaim" style="font-size:16px;padding:13px 30px">👑 ПРОВОЗГЛАСИТЬ</button>
 <div style="margin-top:10px"><button class="btn btn-s" data-wl="world:proclaim">📖 Что изменится при провозглашении?</button></div></div>`,
    false,
  );
}

function showGameOver() {
  const st = S.stats;
  openModal(
    `<h2 class="bad">Летопись завершена</h2><p class="lede">${esc(S.gameOver.reason)}</p>
 <div class="statgrid"><div class="statbox"><b>${Math.floor(S.tick / 4) + 1}</b><span>лет</span></div><div class="statbox"><b>${st.generations}</b><span>поколений</span></div><div class="statbox"><b>${fmt(st.peakPop || popTotal())}</b><span>пик народа</span></div><div class="statbox"><b>${S.stage < STAGES.length ? STAGES[S.stage][0] : "Предел"}</b><span>строй</span></div><div class="statbox"><b>${Object.keys(S.tech).length}</b><span>знаний</span></div><div class="statbox"><b>${S.lands.length}</b><span>земель</span></div></div>
 <div style="text-align:center;margin-top:18px"><button class="btn btn-p" data-a="goTitle">🔥 Разжечь новый костёр</button></div>`,
    false,
  );
}

function showVictory() {
  SFX.stage();
  if (typeof pauseGame === "function") {
    pauseGame("Победа: Ковчег поколений достиг чужой звезды!");
  }
  log("sys", "🌌", "<b class='gold'>КОЛОНИЯ У ПРОКСИМЫ ОСНОВАНА.</b>");
  openModal(
    `<div class="stage-rays"><div style="font-size:52px;margin:12px 0">🛸✨</div><div class="big">РОД СРЕДИ ЗВЁЗ</div>
 <p class="lede" style="margin-top:12px">От двоих у костра — до семени рода у чужой звезды. Летопись не заканчивается.</p>
 <div style="text-align:center;margin-top:18px;display:flex;gap:10px;justify-content:center;flex-wrap:wrap"><button class="btn btn-p" data-a="endless">🌌 Править дальше</button><button class="btn" data-a="goTitle">🔥 Новая летопись</button></div></div>`,
    false,
  );
}

function openSettingsModal() {
  const p = typeof loadPrefs === "function" ? loadPrefs() : {};
  const adv =
    typeof loadAdvisorState === "function"
      ? loadAdvisorState()
      : { off: false };
  openModal(`<h2>🎛️ Настройки</h2>
 <p class="lede">Параметры автопаузы и уведомлений сохраняются в браузере и действуют во всех летописях.</p>
 <div class="set-list">
  <div class="set-row">
   <div><b>📚 Автопауза по науке</b><div class="hint">Останавливать время при завершении исследования</div></div>
   <select data-ch="pref" data-pref="pauseTech">
    <option value="off" ${p.pauseTech === "off" ? "selected" : ""}>Не ставить</option>
    <option value="chain" ${p.pauseTech === "chain" ? "selected" : ""}>В конце цепочки</option>
    <option value="each" ${p.pauseTech === "each" ? "selected" : ""}>После каждой техи</option>
   </select>
  </div>
  <div class="set-row">
   <div><b>🏗️ Автопауза по стройке</b><div class="hint">Останавливать время при завершении построек</div></div>
   <select data-ch="pref" data-pref="pauseBuild">
    <option value="off" ${p.pauseBuild === "off" ? "selected" : ""}>Не ставить</option>
    <option value="chain" ${p.pauseBuild === "chain" ? "selected" : ""}>Когда очередь пуста</option>
    <option value="each" ${p.pauseBuild === "each" ? "selected" : ""}>После каждой постройки</option>
   </select>
  </div>
  <label class="set-row set-chk">
   <div><b>🌅 Новая эпоха</b><div class="hint">Пауза при переходе в следующую эпоху</div></div>
   <input type="checkbox" data-ch="pref" data-pref="pauseEra" ${p.pauseEra ? "checked" : ""}>
  </label>
  <label class="set-row set-chk">
   <div><b>⚔️ Война и набеги</b><div class="hint">Пауза, если сосед напал или объявил войну</div></div>
   <input type="checkbox" data-ch="pref" data-pref="pauseWar" ${p.pauseWar ? "checked" : ""}>
  </label>
  <label class="set-row set-chk">
   <div><b>🍽️ Кризис (голод / риск бунта)</b><div class="hint">Пауза при начале голода или согласии ниже 30</div></div>
   <input type="checkbox" data-ch="pref" data-pref="pauseCrisis" ${p.pauseCrisis ? "checked" : ""}>
  </label>
  <div class="set-row">
   <div><b>⚱️ Автопауза при смерти</b><div class="hint">Останавливать время при утрате в семье или среди жителей</div></div>
   <select data-ch="pref" data-pref="pauseDeath">
    <option value="off" ${p.pauseDeath === "off" ? "selected" : ""}>Не ставить</option>
    <option value="family" ${!p.pauseDeath || p.pauseDeath === "family" ? "selected" : ""}>Супруг(а), дети, наследник, регент</option>
    <option value="all" ${p.pauseDeath === "all" ? "selected" : ""}>Любой именной житель</option>
   </select>
  </div>
  <label class="set-row set-chk">
   <div><b>🔊 Звук в игре</b><div class="hint">Костёр, ветер и звуковые эффекты</div></div>
   <input type="checkbox" data-ch="pref" data-pref="sfx" ${p.sfx !== false ? "checked" : ""}>
  </label>
  <label class="set-row set-chk">
   <div><b>🎵 Фоновая музыка</b><div class="hint">Мягкие генеративные мелодии эпох</div></div>
   <input type="checkbox" data-ch="pref" data-pref="music" ${p.music !== false ? "checked" : ""}>
  </label>
  <div class="set-row">
   <div><b>💬 Всплывающие подсказки</b><div class="hint">Подсказки при наведении на показатели, карточки и кнопки</div></div>
   <select data-ch="pref" data-pref="tipMode">
    <option value="off" ${p.tipMode === "off" ? "selected" : ""}>Откл</option>
    <option value="important" ${p.tipMode === "important" ? "selected" : ""}>Самые важные</option>
    <option value="all" ${!p.tipMode || p.tipMode === "all" ? "selected" : ""}>Вкл все</option>
   </select>
  </div>
  <label class="set-row set-chk">
   <div><b>💡 Советы Хранителя</b><div class="hint">Контекстные подсказки по ходу развития</div></div>
   <input type="checkbox" data-ch="prefAdv" ${!adv.off ? "checked" : ""}>
  </label>
 </div>
 <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin-top:16px">
  <button class="btn" data-a="autoMenu">🤖 Автоматизация</button>
  <button class="btn" data-a="resetPrefs">🔄 Сбросить по умолчанию</button>
  <button class="btn btn-p" data-a="modalClose">Готово</button>
 </div>`);
}

function openAutoModal() {
  if (!S) return;
  if (typeof ensureAutoCfg === "function") ensureAutoCfg(S);
  const c = S.autoCfg;
  const masterOff = !c.master;
  const jobOpts = Object.keys(JOBS)
    .filter((j) => jobUnlocked(j))
    .map(
      (j) =>
        `<option value="${j}" ${c.idleAssign === j ? "selected" : ""}>${JOBS[j].i} Назначать: ${JOBS[j].n}</option>`,
    )
    .join("");

  const chkRow = (key, icon, title, desc, rerender = false) => {
    const un = autoUnlocked(key);
    const val = !!c[key];
    return `<label class="set-row set-chk" style="${!un.ok || masterOff ? "opacity:.62" : ""}">
      <div><b>${icon} ${title}</b><div class="hint">${desc}${!un.ok ? ` · <span class="warn">🔒 ${un.why}${val ? " (отмечено)" : ""}</span>` : ""}</div></div>
      <input type="checkbox" data-ch="autoCfg" data-k="${key}" ${val ? "checked" : ""} ${!un.ok || masterOff ? "disabled" : ""} ${rerender ? 'data-rerender="1"' : ""}>
    </label>`;
  };

  // Рецепты, для которых можно задать лимит / авто-переключение
  const hasMillRec = RECIPES.some(
    (x) => x.id === "flour_mill" && recUnlocked(x) && bcount("mill") > 0,
  );
  const craftRecs = RECIPES.filter(
    (r) =>
      recUnlocked(r) &&
      !(hasMillRec && r.o === "flour" && !r.id) &&
      ((r.auto && bcount(r.auto) > 0) ||
        ["flour", "bread", "cheese", "leather", "bonemeal"].includes(r.o)),
  );
  const craftLimitsHtml = craftRecs.length
    ? `<div class="grid-cards" style="margin-top:8px">${craftRecs
        .map((r) => {
          const out = RES[r.o];
          const rk = typeof recId === "function" ? recId(r) : r.id || r.o;
          const lim = getAutoLimit(r.o);
          const isToggle = !!r.auto;
          const bldReady = isToggle && effBcount(r.auto) > 0;
          const chkOn =
            isToggle &&
            (typeof isRecAutoOn === "function" ? isRecAutoOn(r) : !!S.auto[rk]);
          const bldName =
            isToggle && BUILDINGS[r.auto] ? BUILDINGS[r.auto].n : r.auto;
          return `<div class="card" style="padding:8px 10px;display:flex;align-items:center;gap:8px;justify-content:space-between">
            <span>${out[1]} <b>${out[0]}</b>${r.label ? ` <span class="hint">(${r.label})</span>` : ""} <span class="hint mono">(есть ${fmt(stock(r.o))})</span></span>
            <span style="display:flex;align-items:center;gap:6px">
              ${isToggle ? `<input type="checkbox" data-ch="auto" data-id="${rk}" ${chkOn ? "checked" : ""} ${masterOff || !bldReady ? "disabled" : ""} title="${bldReady ? "Включить авто-производство" : `Требуется постройка «${bldName}»`}">` : ""}
              <input type="number" min="0" max="9999" value="${lim}" data-ch="autoLim" data-id="${r.o}" ${masterOff || !c.craftLimits ? "disabled" : ""} style="width:68px;padding:3px 6px" title="Держать до N шт.">
            </span>
          </div>`;
        })
        .join("")}</div>`
    : `<p class="hint">Индивидуальные лимиты появятся после открытия Кузницы, Мельницы, Фабрики или пищевых ремёсел.</p>`;

  const ambList = (S.world && Array.isArray(S.world.ents) ? S.world.ents : [])
    .filter(
      (e) =>
        e.status !== "wild" &&
        e.status !== "war" &&
        !["conquered", "assimilated", "vassal", "union"].includes(e.status),
    )
    .map((e) => {
      const active = c.ambassadors.includes(e.id);
      return `<button class="btn btn-s ${active ? "btn-p" : ""}" data-a="toggleAmb" data-id="${e.id}" data-modal="1" ${masterOff || !autoUnlocked("autoDiplomacy").ok ? "disabled" : ""}>${active ? "🕊️ " : ""}${esc(e.name)} (${Math.round(e.rel)})</button>`;
    })
    .join("");

  openModal(`<h2>🤖 Автоматизация</h2>
    <p class="lede">Настройте, какую рутину берёт на себя аппарат управления, а что вы делаете сами.</p>
    <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap;margin-bottom:12px">
      <button class="btn btn-s" data-a="autoPreset" data-id="manual">🖐️ Всё вручную</button>
      <button class="btn btn-s btn-p" data-a="autoPreset" data-id="balanced">⚖️ Сбалансировано</button>
      <button class="btn btn-s" data-a="autoPreset" data-id="full">🤖 Всё на автомат</button>
    </div>

    <div class="set-list">
      <label class="set-row set-chk" style="border-color:var(--acc1)">
        <div><b>⚡ Главный рубильник автоматизации</b><div class="hint">Если выключено — вся автоматика спит, включая авто-крафт</div></div>
        <input type="checkbox" data-ch="autoCfg" data-k="master" data-rerender="1" ${c.master ? "checked" : ""}>
      </label>

      <div class="sect" style="margin:10px 0 4px">👥 Народ, угодья и наука</div>
      <div class="set-row" style="${masterOff ? "opacity:.62" : ""}">
        <div><b>💤 Свободные руки</b><div class="hint">Куда направлять новых взрослых работников без дела</div></div>
        <select data-ch="autoCfg" data-k="idleAssign" ${masterOff ? "disabled" : ""}>
          <option value="off" ${c.idleAssign === "off" ? "selected" : ""}>Не трогать</option>
          <option value="food" ${c.idleAssign === "food" ? "selected" : ""}>🍖 На добычу пищи</option>
          <option value="balanced" ${c.idleAssign === "balanced" ? "selected" : ""}>🧠 Умное автораспределение</option>
          ${jobOpts}
        </select>
      </div>
      ${chkRow("builderReserve", "🏗️", "Резерв строителей", "Переводить до 2 рабочих на активную стройку и возвращать после")}
      ${chkRow("winterFood", "❄️", "Зимняя страховка по еде", "Зимой при нехватке пищи временно усиливать её добычу")}
      ${chkRow("ecoGuard", "🌲", "Бережный промысел", "Не выбивать лес (<15), зверя и рыбу (<2 в клетке) в ноль")}
      ${chkRow("autoPourKn", "📚", "Авто-вливание знаний", "Направлять свободные знания в текущее исследование")}
      ${chkRow("autoChildJob", "🎓", "Автовыбор дела подросшим детям", "Не показывать событие в 12 лет — автоматически назначать наиболее подходящую профессию")}

      <div class="sect" style="margin:10px 0 4px">⚒️ Мастерская и лимиты</div>
      ${chkRow("craftLimits", "⚖️", "Лимиты запасов и защита сырья", "Не производить сверх цели и беречь минимальный запас сырья", true)}
      <div class="set-row" style="${masterOff || !c.craftLimits ? "opacity:.62" : ""}">
        <div><b>📦 Лимит по умолчанию / НЗ сырья</b><div class="hint">Целевой запас (шт.) и неприкосновенный минимум базового сырья</div></div>
        <span style="display:flex;gap:6px;align-items:center">
          <input type="number" min="0" max="9999" value="${c.craftLimitDef}" data-ch="autoCfg" data-k="craftLimitDef" data-rerender="1" ${masterOff || !c.craftLimits ? "disabled" : ""} style="width:68px;padding:4px 6px" title="Лимит по умолчанию">
          <input type="number" min="0" max="500" value="${c.craftRawMin}" data-ch="autoCfg" data-k="craftRawMin" ${masterOff || !c.craftLimits ? "disabled" : ""} style="width:60px;padding:4px 6px" title="Минимум сырья">
        </span>
      </div>
      ${chkRow("autoFoodCraft", "🍞", "Авто-переработка пищи", `Молоть зерно (через Мельницу), печь хлеб (Пекарня/Пекари/Очаг) и делать сыр (для ручного крафта нужны 🧶 Ремесленники: ${workersOf("craft").count})`, true)}
      ${chkRow("autoToolsCraft", "🔨", "Авто-поддержка инструментов", `Поддерживать корзины, горшки, ловушки, топоры, копья, сети и одежду (нужны 🧶 Ремесленники: ${workersOf("craft").count})`)}
    </div>

    ${craftLimitsHtml}

    <div class="set-list" style="margin-top:10px">
      <div class="sect" style="margin:10px 0 4px">🏛️ Делегирование по мере роста</div>
      ${chkRow("autoHousing", "🏠", "Авто-постройка хижин", "Закладывать хижину, когда жильцов становится >= мест")}
      ${chkRow("autoEvolve", "🧬", "Авто-эволюция навыков", `Переводить навык на следующую ступень на ${EVOLVE_LVL}-м уровне`)}
      ${chkRow("autoWarReinforce", "⚔️", "Мобилизация во время войны", "Добирать воинов из свободных рук и распускать после мира")}
      ${chkRow("autoScout", "🧭", "Служба разведки (❔)", "Открывать по 1 неизвестному соседу в год при запасе еды")}
      ${chkRow("autoDiplomacy", "🕊️", "Послы (сближение с соседями)", "Раз в год укреплять отношения дарами до 65 и открывать торговлю")}
      ${chkRow("autoPacify", "🎁", "Авто-умиротворение подчинённых", "Шлёт дары вассалам и покорённым при отношениях ниже 30", true)}
      <div class="set-row" style="${masterOff || !c.autoPacify ? "opacity:.62" : ""}">
        <div>
          <b>🍖 Мин. запас пищи для умиротворения</b>
          <div class="hint">Дары не тратят еду ниже этого порога (сейчас дар стоит ${10 + S.stage * 5} 🍖)</div>
        </div>
        <span style="display:flex;align-items:center;gap:8px;flex-shrink:0">
          ${(() => {
            const pVal = Math.max(0, Number(c.autoPacifyMinFood) || 0);
            const pMax = Math.max(500, (S.stage + 1) * 400, pVal);
            const pStep = S.stage >= 3 ? 25 : 10;
            return `<input type="range" min="0" max="${pMax}" step="${pStep}" value="${pVal}" data-ch="autoCfg" data-k="autoPacifyMinFood" ${masterOff || !c.autoPacify ? "disabled" : ""} oninput="this.nextElementSibling.textContent=this.value+' 🍖'" style="width:130px;padding:0;accent-color:var(--acc1)"><b class="mono" style="min-width:64px;text-align:right">${pVal} 🍖</b>`;
          })()}
        </span>
      </div>
    </div>

    ${
      autoUnlocked("autoDiplomacy").ok
        ? `<div style="margin-top:10px"><div class="hint" style="margin-bottom:6px">Отмеченные послы (если никто не выбран — послы работают с самым дружелюбным соседом):</div><div style="display:flex;gap:6px;flex-wrap:wrap">${ambList || '<span class="hint">Нет доступных разведанных соседей</span>'}</div></div>`
        : ""
    }

    <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin-top:16px">
      <button class="btn" data-a="settingsMenu">🎛️ К настройкам</button>
      <button class="btn btn-p" data-a="modalClose">Готово</button>
    </div>`);
}

function openBonusesModal() {
  if (!S) return;
  const house = popTotal();
  const cap = housingCap();
  const wc = workersOf("warrior").count;
  const hunters = workersOf("hunt").count;
  const fishers = workersOf("fish").count;
  const woodAndStone = workersOf("wood").count + workersOf("knap").count;
  const farmers = workersOf("farmer").count;
  const sailors = workersOf("sailor").count;
  const r = ruler();
  const regent =
    S.flags && S.flags.regent && S.regentId != null ? byId(S.regentId) : null;
  const leader = regent && regent.alive ? regent : r;
  const dipLvl = leader && leader.alive ? lvl(leader, "dip") : 0;
  const ruleLvl = leader && leader.alive ? lvl(leader, "rule") : 0;

  // Расчёт порчи
  const storeDiscount = Math.round(effBcount("store") * 10);
  const hearthDiscount = Math.round(effBcount("hearth") * 5);
  const basketCount = Math.min(4, stock("basket"));
  const basketDiscount = basketCount * 2;
  const potCount = Math.min(4, stock("pot"));
  const potDiscount = potCount * 3;
  const dryingDiscount = has("drying") ? 10 : 0;
  const totalSpoilProtection = Math.min(
    85,
    storeDiscount +
      hearthDiscount +
      basketDiscount +
      potDiscount +
      dryingDiscount,
  );

  // Одежда
  const clothesNeeded = Math.ceil(house * 0.3);
  const clothed = stock("clothes") >= clothesNeeded;

  // Оружие
  let weaponText = "Без оружия (база)";
  let weaponBonus = "+0%";
  if (stock("musket") > 0) {
    weaponText = `Мушкеты (${stock("musket")} шт.)`;
    weaponBonus = `+${Math.round(220 * Math.min(1, stock("musket") / Math.max(1, wc)))}%`;
  } else if (stock("steelsword") > 0) {
    weaponText = `Стальные мечи (${stock("steelsword")} шт.)`;
    weaponBonus = `+${Math.round(140 * Math.min(1, stock("steelsword") / Math.max(1, wc)))}%`;
  } else if (stock("bronzesword") > 0) {
    weaponText = `Бронзовые мечи (${stock("bronzesword")} шт.)`;
    weaponBonus = `+${Math.round(70 * Math.min(1, stock("bronzesword") / Math.max(1, wc)))}%`;
  } else if (stock("spear") > 0) {
    weaponText = `Копья (${stock("spear")} шт.)`;
    weaponBonus = `+${Math.round(25 * Math.min(1, stock("spear") / Math.max(1, wc)))}%`;
  }

  const row = (name, icon, have, max, effect, active, note = "") => `
    <div class="bon-row ${active ? "active" : ""}">
      <div class="bon-name"><span class="ri">${icon}</span><b>${name}</b> ${have != null ? `<span class="mono hint">(${have}${max ? `/${max}` : ""})</span>` : ""}</div>
      <div class="bon-val ${active ? "ok" : "dim"}">${effect}</div>
      ${note ? `<div class="bon-note">${note}</div>` : ""}
    </div>`;

  openModal(`<h2>⚡ Сводка бонусов державы</h2>
    <p class="lede">В игре действует <b>общественный инвентарь</b>: предметы лежат на складе и автоматически усиливают поселение, производство и армию без ручной экипировки.</p>

    <div class="sect" style="margin-top:0">📦 Складское оснащение и утварь</div>
    <div class="bon-list">
      ${row("Корзины", "🧺", stock("basket"), 4, `−${basketDiscount}% порчи`, basketCount > 0, "Каждая корзина снижает порчу еды на −2% (до 4 шт.)")}
      ${row("Горшки", "🥘", stock("pot"), 4, `−${potDiscount}% порчи`, potCount > 0, "Каждый горшок снижает порчу еды на −3% (до 4 шт.)")}
      ${row("Ловушки", "🕸️", stock("trap"), 6, `+${(Math.min(6, stock("trap")) * 0.4).toFixed(1)} 🍖/сез.`, stock("trap") > 0, "Пассивная добыча мяса: +0.4/сез. за штуку (до 6 шт.)")}
      ${(() => {
        const noHearth = effBcount("hearth") === 0;
        const wMult = ((clothed ? 1.1 : 1.3) + (noHearth ? 0.1 : 0)).toFixed(1);
        return row(
          "Одежда",
          "🧥",
          stock("clothes"),
          clothesNeeded,
          clothed
            ? `Зима: ×${wMult} еды (комфорт)`
            : `Зима: ×${wMult} еды (холод)`,
          clothed,
          `Нужно одеть от 30% народа (${clothesNeeded} шт.)${noHearth ? " · без очага +0.1" : ""}`,
        );
      })()}
      ${(() => {
        const axes = stock("axe") + stock("bronzetool") * 2;
        const tb =
          typeof craftSupportStats === "function"
            ? craftSupportStats().toolBoost
            : 1;
        const wBon = Math.round(
          20 * Math.min(2, axes / Math.max(1, woodAndStone)) * tb,
        );
        return row(
          "Топоры / орудия",
          "🔨",
          axes,
          woodAndStone * 2,
          `+${wBon}% добычи`,
          axes > 0,
          "Ускоряют лесорубов и камнетёсов до +40% (с ремесленниками выше)",
        );
      })()}
      ${(() => {
        const scNeed = Math.max(1, workersOf("craft").count);
        const scChance =
          typeof leatherScraperChance === "function"
            ? Math.round(leatherScraperChance() * 100)
            : 0;
        return row(
          "Скребки",
          "🔪",
          stock("scraper"),
          scNeed,
          scChance > 0 ? `+${scChance}% шанс ×2 кожи` : "Нет эффекта",
          scChance > 0,
          "До 1 на ремесленника; изнашиваются при выделке шкур",
        );
      })()}
      ${row("Копья охотников", "🔱", stock("spear"), hunters, `+${Math.round(25 * Math.min(1, stock("spear") / Math.max(1, hunters)))}% к охоте`, stock("spear") > 0 && hunters > 0, "Оснащение до 1 копья на охотника")}
      ${row("Рыбацкие сети", "🕸️", stock("net"), fishers * 4, `+${Math.round(20 * Math.min(4, stock("net") / Math.max(1, fishers)))}% к лову`, stock("net") > 0 && fishers > 0, "До 4 сетей на одного рыбака (+20% за сеть)")}
      ${row("Плуги", "🐂", stock("plow"), 3, `+${Math.round(30 * Math.min(3, stock("plow")))}% к урожаю`, stock("plow") > 0, "До 3 плугов (+30% к зерну за каждый)")}
      ${(() => {
        const fShare =
          typeof farmerFertilizerShare === "function"
            ? farmerFertilizerShare()
            : 0;
        const fReq =
          typeof farmerFertilizerReq === "function"
            ? farmerFertilizerReq(farmers)
            : 0;
        return row(
          "Костяная мука",
          "🪴",
          stock("bonemeal"),
          null,
          fShare > 0 ? `+${Math.round(25 * fShare)}% к урожаю` : "Нет запаса",
          fShare > 0 && farmers > 0,
          farmers > 0
            ? `Расход земледельцев: ${fReq.toFixed(2)}/сез. (зимой в 2 раза меньше)`
            : "Открывается с Земледелием; тратится при работе земледельцев",
        );
      })()}
      ${row("Колёса", "☸️", stock("wheel"), 3, `+${Math.round(15 * Math.min(3, stock("wheel")))}% скорости`, stock("wheel") > 0, "Ускоряют стройку до +45% (по +15% за колесо)")}
      ${row("Паруса", "⛵", stock("sail"), 3, `+${Math.round(20 * Math.min(3, stock("sail")))}% выгоды`, stock("sail") > 0, "Усиливают торговлю и мореходов (до 3 парусов)")}
      ${row(
        "Подзорные трубы",
        "🔍",
        stock("spyglass"),
        3,
        stock("spyglass") > 0
          ? `+${Math.min(3, stock("spyglass")) * 2}% 📚 · +${Math.min(3, stock("spyglass")) * 8}% торг. · −${Math.min(3, stock("spyglass")) * 8}% развед.`
          : "Нет эффекта",
        stock("spyglass") > 0,
        "До 3 шт.: ускоряют науку, торговлю и удешевляют разведку",
      )}
      ${row("Книги", "📖", stock("book"), 10, `+${Math.round(2 * Math.min(10, stock("book")))}% к науке`, stock("book") > 0, "Каждая книга ускоряет прирост знаний на +2% (до 10 шт.)")}
      ${row("Доспехи", "🛡️", stock("armor"), 10, `+${Math.min(10, stock("armor")) * 4} к обороне`, stock("armor") > 0, "По +4 к обороне поселения за комплект (до 10 шт.)")}
      ${row("Оружие воинов", "🗡️", null, null, `${weaponText} → ${weaponBonus}`, stock("musket") + stock("steelsword") + stock("bronzesword") + stock("spear") > 0 && wc > 0, "Воины берут лучшее доступное оружие со склада")}
    </div>

    <div class="sect">🦠 Защита припасов от порчи: <b>${totalSpoilProtection}%</b> (макс. 85%)</div>
    <div class="meter m-ok" style="margin-bottom:12px"><i style="width:${(totalSpoilProtection / 85) * 100}%"></i></div>

    <div class="sect">🏗️ Эффекты строений</div>
    <div class="bon-list">
      ${row("Очаг", "🔥", bcount("hearth"), 1, `${(effBcount("hearth") * 0.5).toFixed(1)} 📚/сез. · −${hearthDiscount}% порчи`, effBcount("hearth") > 0)}
      ${row("Хранилища", "📦", bcount("store"), 5, `−${storeDiscount}% порчи еды`, effBcount("store") > 0, "По −10% порчи за каждое здание")}
      ${row("Шахты", "⛏️", bcount("mine"), 5, `+${Math.round(effBcount("mine") * 50)}% к добыче руд`, effBcount("mine") > 0, "По +50% к выработке шахтёров (1.5 🌲/сез.)")}
      ${row("Стены", "🧱", bcount("walls"), 3, `+${Math.round(effBcount("walls") * 8)} к обороне`, effBcount("walls") > 0, "По +8 к защите от набегов")}
      ${row("Порты", "⚓", bcount("port"), 2, `+${Math.round(effBcount("port") * 50)}% к торговле`, effBcount("port") > 0, "По +50% к прибыли со сделок")}
      ${row("Библиотеки", "📚", bcount("library"), 3, `+${(effBcount("library") * 1.5).toFixed(1)} 📚/сез.`, effBcount("library") > 0, "Также дают +20% к выработке учёных")}
      ${row("Университеты", "🎓", bcount("uni"), 3, `+${(effBcount("uni") * 4).toFixed(1)} 📚/сез.`, effBcount("uni") > 0, "Также дают +30% к выработке учёных")}
      ${row("Электростанции", "⚡", bcount("power"), 2, `+${Math.round(effBcount("power") * 15)}% к производству`, effBcount("power") > 0, "Общий множитель ко всем профессиям")}
      ${row("Дворцы и храмы", "🏛️", bcount("palace") + bcount("temple"), null, `+${Math.round(effBcount("palace") * 3 + effBcount("temple") * 5)} к согласию`, effBcount("palace") + effBcount("temple") > 0, "Поддерживают порядок и приносят престиж")}
    </div>

    <div class="sect">📚 Наука, технологии и культура</div>
    <div class="bon-list">
      ${row("Множитель от населения", "👥", null, null, `×${knMult().toFixed(2)} к знаниям`, knMult() > 1, `Растёт от душ в державе: ${fmt(realmPop())}`)}
      ${row("Научные технологии", "💡", null, null, `+${(has("math") ? 15 : 0) + (has("printing") ? 20 : 0) + (has("internet") ? 30 : 0)}% к знаниям`, has("math") || has("printing") || has("internet"), "Математика (+15%), Печатный станок (+20%), Сеть (+30%)")}
      ${row("Скорость стройки", "🏗️", null, null, `×${constructCoeff().toFixed(2)} (макс. ×6.0)`, constructCoeff() > 1, "Каменное дело строителей + технологии стройки")}
      ${row("Робототехника", "🤖", null, null, has("robotics") ? "+20% ко всему" : "Не изучено", has("robotics"), "Глобальный бонус выработки")}
      ${row("Охотничья собака", "🐕", null, null, has("dog") ? "+15% к охоте" : "Не приручена", has("dog"))}
      ${row("Военные техи", "⚔️", null, null, `×${((has("chariot") ? 1.2 : 1) * (has("siege") ? 1.2 : 1) * (has("aviation") ? 1.3 : 1)).toFixed(2)} к мощи`, has("chariot") || has("siege") || has("aviation"), "Колесницы, осадное дело, авиация")}
    </div>

    <div class="sect">👑 Правитель, дипломатия и мир</div>
    <div class="bon-list">
      ${(() => {
        const stInfo =
          typeof stabilityState === "function"
            ? stabilityState()
            : {
                tier: 2,
                name: "⚖️ Спокойствие",
                prod: 1,
                build: 1,
                kn: 1,
                birth: 1,
              };
        const pStr = (m) => {
          const d = Math.round((m - 1) * 100);
          return (d >= 0 ? "+" : "−") + Math.abs(d) + "%";
        };
        const effStr =
          stInfo.tier === 2
            ? "Норма (0%)"
            : `Добыча ${pStr(stInfo.prod)}, Стройка ${pStr(stInfo.build)}, Наука ${pStr(stInfo.kn)}, Рост ${pStr(stInfo.birth)}`;
        return row(
          "Согласие народа",
          "⚖️",
          Math.round(S.stability),
          100,
          `${stInfo.name}: ${effStr}`,
          stInfo.tier >= 3,
          "85+ Воодушевление (+10%), 70+ Благоденствие (+5%), <45 Брожение, <30 Смута",
        );
      })()}
      ${row("Правление и дипломатия", "👑", null, null, `+${((ruleLvl + dipLvl) * 0.4).toFixed(1)} к согласию`, ruleLvl + dipLvl > 0, `Правление ур. ${ruleLvl}, Дипломатия ур. ${dipLvl}`)}
      ${row("Дипломатия правителя", "🤝", null, null, `+${dipLvl * 2}% к торговле / дарам`, dipLvl > 0, "Снижает риск мятежей вассалов")}
      ${row("Черты лидера", "🎭", null, null, leader && leader.traits.length ? leader.traits.map((t) => (TRAITS[t] ? TRAITS[t][0] : t)).join(", ") : "Без черт", leader && leader.traits.length > 0)}
      ${row("Сложность мира", "⚖️", null, null, DIFF[S.diff].food !== 1 ? `Еда ×${DIFF[S.diff].food}, Наука ×${DIFF[S.diff].kn}` : "1.0 (честный баланс)", true, `Смертность ×${DIFF[S.diff].mort}, агрессия ×${DIFF[S.diff].aggr}`)}
      ${row("Престиж державы", "⚜️", null, null, `${Math.round(prestige())} ед.`, prestige() > 0, "От строя, прежних земель, дворцов/храмов/университетов, техов и репутации рода")}
    </div>

    <div style="text-align:center;margin-top:16px">
      <button class="btn btn-p" data-a="modalClose">Закрыть</button>
    </div>`);
}

let whFilter = "all";

let whSearch = "";

function openWarehouseModal(filter, search) {
  if (!S) return;
  if (filter) whFilter = filter;
  if (search != null) whSearch = search;
  if (!Array.isArray(S.pinnedRes)) S.pinnedRes = [];

  const cats = {
    all: "Все",
    food: "🍖 Пища",
    mat: "🌲 Материалы",
    tool: "🔨 Орудия",
    weapon: "⚔️ Оружие",
    mach: "⚙️ Машины/Космос",
  };

  const knownKeys = Object.keys(S.seen)
    .filter((k) => RES[k])
    .sort(
      (a, b) =>
        (S.pinnedRes.includes(b) ? 1 : 0) - (S.pinnedRes.includes(a) ? 1 : 0) ||
        stock(b) - stock(a),
    );

  const whListHtml = () => {
    const q = whSearch.trim().toLowerCase();
    const filtered = knownKeys.filter((k) => {
      const r = RES[k];
      if (whFilter !== "all" && r[2] !== whFilter) return false;
      if (q) {
        const matchName = r[0].toLowerCase().includes(q);
        const matchDesc = r[5].toLowerCase().includes(q);
        if (!matchName && !matchDesc) return false;
      }
      return true;
    });
    if (!filtered.length) {
      return `<p class="hint" style="grid-column:1/-1;text-align:center;padding:20px 0">Ресурсов по выбранному фильтру не найдено.</p>`;
    }
    return filtered
      .map((k) => {
        const r = RES[k];
        const isPinned = S.pinnedRes.includes(k);
        const pinFull = S.pinnedRes.length >= 8;
        const unlockedRecs = RECIPES.filter((x) => x.o === k && recUnlocked(x));
        if (k === "flour" && unlockedRecs.length > 1 && effBcount("mill") > 0) {
          unlockedRecs.sort((a, b) => b.q - a.q);
        }
        const rec = unlockedRecs.find((x) => canPay(x.in)) || unlockedRecs[0];
        const recKey = rec ? rec.id || rec.o : k;
        const canCraft = rec && canPay(rec.in);
        const cap = typeof ITEM_CAPS !== "undefined" ? ITEM_CAPS[k] : null;
        const isMaxed = cap != null && stock(k) >= cap;
        const isFood = r[2] === "food";
        const spoilNote =
          isFood && r[3] > 0
            ? `· <span class="bad">портится ${r[3]}/год</span>`
            : "";
        const nutNote =
          isFood && r[4] > 0
            ? `· <span class="inf">сытность ${r[4]}</span>`
            : "";
        let salvHtml = "";
        const haveInt = Math.floor(stock(k) + 1e-6);
        if (typeof SALVAGE !== "undefined" && SALVAGE[k] && haveInt >= 1) {
          const sp = SALVAGE[k];
          const sChk =
            typeof canSalvageItem === "function"
              ? canSalvageItem(k, 1)
              : { ok: true, why: "" };
          const out1 = Object.entries(sp.out)
            .map(([ok, ov]) => `${ov} ${RES[ok][1]}`)
            .join(", ");
          const verb = sp.forge ? "Переплавить" : "Разобрать";
          const sIcon = sp.forge ? "🔥" : "♻️";
          salvHtml += `<button class="btn btn-s btn-d" data-a="salvage" data-id="${k}" data-n="1" ${sChk.ok ? "" : "disabled"} data-tip="${esc(sChk.ok ? `${verb} 1 шт. → ${out1}` : sChk.why)}">${sIcon} ${verb}</button>`;
          if (sChk.ok && typeof salvageExcessCount === "function") {
            const ex = salvageExcessCount(k);
            if (ex >= 2) {
              const outAll = Object.entries(sp.out)
                .map(([ok, ov]) => `${ov * ex} ${RES[ok][1]}`)
                .join(", ");
              salvHtml += `<button class="btn btn-s btn-d" data-a="salvage" data-id="${k}" data-n="${ex}" data-tip="${esc(`${verb} все лишние (${ex} шт.) → ${outAll}`)}">${sIcon} Лишнее (${ex})</button>`;
            }
          }
        }

        return `<div class="card wh-card ${isPinned ? "pinned" : ""}">
          <div class="wh-top">
            <span class="ri" style="font-size:24px">${r[1]}</span>
            <div style="flex:1;min-width:120px">
              <b>${r[0]}</b> <span class="tag">${cats[r[2]] || r[2]}</span>
              <div class="hint">${r[5]}</div>
              <div class="hint" style="margin-top:2px">${nutNote} ${spoilNote}</div>
            </div>
            <div class="wh-stock">
              <span class="mono" style="font-size:18px;font-weight:700">${fmt(stock(k))}${cap != null ? `<span style="font-size:12px;opacity:.65">/${cap}</span>` : ""}</span>
              ${isMaxed ? `<div class="tag ok" style="margin-top:2px;font-size:10px">предел</div>` : ""}
            </div>
          </div>
          <div class="wh-actions" style="flex-wrap:wrap">
            <button class="btn btn-s ${isPinned ? "btn-p" : ""}" data-a="togglePin" data-id="${k}" ${!isPinned && pinFull ? "disabled" : ""} data-tip="${isPinned ? "Снять с верхней панели" : pinFull ? "Лимит 8/8 достигнут" : "Закрепить на верхней панели"}">${isPinned ? "📌 В шапке" : "📌 Закрепить"}</button>
            ${rec ? (isMaxed ? `<button class="btn btn-s" disabled title="Достигнут предел бонуса">Предел (${cap})</button>` : `<button class="btn btn-s ${canCraft ? "btn-g" : ""}" data-a="craft" data-id="${recKey}" data-n="1" ${canCraft ? "" : "disabled"} data-tip="Создать 1 шт.">⚒️ Скрафтить</button>`) : ""}
            ${salvHtml}
          </div>
        </div>`;
      })
      .join("");
  };

  const catBtns = Object.entries(cats)
    .map(
      ([catId, label]) =>
        `<button class="fchip ${whFilter === catId ? "sel" : ""}" data-a="whFilter" data-id="${catId}">${label}</button>`,
    )
    .join("");

  openModal(`<h2>📦 Склад и казна</h2>
    <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:12px">
      <div class="hint">📌 Закреплено в шапке: <b class="${S.pinnedRes.length >= 8 ? "warn" : "ok"}">${S.pinnedRes.length} / 8</b></div>
      <div style="display:flex;gap:6px">
        ${S.pinnedRes.length ? `<button class="btn btn-s" data-a="clearPins">Очистить закрепленное</button>` : ""}
        <input id="whSearchIn" placeholder="🔍 Поиск ресурса…" value="${esc(whSearch)}" style="width:160px;padding:4px 8px;font-size:12px">
      </div>
    </div>
    <div class="ch-filters" style="margin-bottom:12px">${catBtns}</div>
    <div class="wh-grid" id="whGrid">${whListHtml()}</div>
    <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin-top:16px">
      ${has("coin") ? `<button class="btn btn-p" data-a="openMarket">🪙 Рынок купцов</button>` : ""}
      <button class="btn" data-a="bonusesMenu">⚡ Эффекты утвари</button>
      <button class="btn" data-a="modalClose">Закрыть</button>
    </div>`);

  const si = $("whSearchIn");
  if (si) {
    si.addEventListener("input", (e) => {
      whSearch = e.target.value;
      const g = $("whGrid");
      if (g) g.innerHTML = whListHtml();
    });
  }
}

function openMarriageModal(pid) {
  if (!S) return;
  const p = byId(pid != null ? pid : S.rulerId);
  if (!p || !p.alive) return;
  const curSp = p.spouse != null ? byId(p.spouse) : null;
  if (curSp && curSp.alive) return;
  if (p.spouse != null) p.spouse = null;
  /* Сватовство — только для СВОЕГО рода (правящий род и безродные).
   * В UI кнопки для чужих родов скрыты, но действие блокируем и здесь:
   * прямой вызов / клик по устаревшему DOM не должен находить пару
   * чужим людям. */
  if (typeof isPlayerControlled === "function" && !isPlayerControlled(p)) {
    toast("Сватовство доступно только для своего рода", "warn", "💞");
    SFX.error();
    return;
  }

  const locals =
    typeof marriageCandidatesFor === "function" ? marriageCandidatesFor(p) : [];
  const marryCost = 12 + S.stage * 5;
  const neighbors = (S.world && Array.isArray(S.world.ents) ? S.world.ents : [])
    .filter((e) => e.status !== "wild" && e.status !== "war")
    .sort((a, b) => b.rel - a.rel);

  const pDyn = p.dyn != null ? p.dyn : null;
  const cap = 26 + (p.id === S.rulerId ? 2 : 0);
  const popFull =
    typeof canAddNamedToDyn === "function"
      ? !canAddNamedToDyn(pDyn, p.id === S.rulerId ? 2 : 0)
      : alive().length >= cap;
  const cdLeft =
    S.flags && S.flags.lastOutsideMarryTick != null
      ? Math.max(0, 4 - (S.tick - S.flags.lastOutsideMarryTick))
      : 0;
  const canOutside =
    !popFull && cdLeft === 0 && foodUnits() + 1e-6 >= marryCost;

  const localsHtml = locals.length
    ? `<div class="heir-grid">${locals
        .map((c) => {
          const top = Object.keys(c.sk || {}).sort(
            (a, b) => c.sk[b] - c.sk[a],
          )[0];
          const dyn = c.dyn != null ? S.dyn.find((d) => d.id === c.dyn) : null;
          const dynNote =
            p.dyn != null && c.dyn == null
              ? `<span class="ok">Войдёт в род</span>`
              : p.dyn != null && c.dyn != null && p.dyn !== c.dyn
                ? `<span style="color:${dyn ? dyn.color : "var(--gold)"}">${dyn ? esc(dyn.name) : "Другой род"} (+3 реп.)</span>`
                : dyn
                  ? `<span style="color:${dyn.color}">${esc(dyn.name)}</span>`
                  : "Без рода";
          return `<button class="heir-card" data-a="marryLocal" data-pid="${p.id}" data-cid="${c.id}">
            <b>${c.sex === "m" ? "♂" : "♀"} ${esc(c.name)}</b> <span class="hint">· ${age(c)} лет</span>
            <div class="hint">${dynNote}</div>
            <div class="hint">${(c.traits || []).map((t) => TRAITS[t][0]).join(", ") || "без черт"}</div>
            ${top && SKILLS[top] ? `<div class="hint">${SKILLS[top][1]} ${SKILLS[top][0]} — ур. ${lvl(c, top)}</div>` : ""}
          </button>`;
        })
        .join("")}</div>`
    : `<p class="hint">Подходящей свободной пары в поселении нет (учитываются возраст 16–55 и запрет близкородственных браков).</p>`;

  const nbHtml = neighbors.length
    ? `<div class="dip-list" style="margin-top:8px">${neighbors
        .map((e) => {
          const ok = !popFull && e.rel >= 0 && foodUnits() + 1e-6 >= marryCost;
          const stNames = {
            scouted: "развед.",
            trade: "торг.",
            ally: "союз",
            vassal: "вассал",
            conquered: "покор.",
            assimilated: "ассим.",
          };
          return `<div class="dip-row">
            <div class="dip-meta">
              <b>${STAGES[Math.min(e.stage, 10)][2]} ${esc(e.name)}</b> <span class="tag">${stNames[e.status] || e.status}</span>
              <div class="hint">Отн. <b class="${e.rel >= 0 ? "ok" : "bad"}">${Math.round(e.rel)}</b> · ${e.rel < 0 ? "нужны отношения ≥ 0" : `+20 к отн.`}</div>
            </div>
            <button class="btn btn-s ${ok ? "btn-p" : ""}" data-a="marryEnt" data-pid="${p.id}" data-eid="${e.id}" ${ok ? "" : "disabled"}>💞 Свадьба (${marryCost} 🍖)</button>
          </div>`;
        })
        .join("")}</div>`
    : `<p class="hint">Разведанных мирных соседей пока нет.</p>`;

  openModal(`<h2>💞 Поиск пары</h2>
    <p class="lede">Подбор супруга(и) для: <b>${esc(p.name)}</b> (${age(p)} лет)${p.id === S.rulerId ? " · правитель" : ""}.</p>

    <div class="sect" style="margin-top:0">👥 Внутри поселения (бесплатно)</div>
    ${localsHtml}

    <div class="sect">🌍 Династический брак с соседями</div>
    ${popFull ? `<p class="hint warn">Достигнут лимит именных в роду (${cap}) — возможен только брак внутри поселения.</p>` : nbHtml}

    <div class="sect">👣 Пригласить путника со стороны</div>
    <div class="card" style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap">
      <div class="hint">Позвать пару из дальних земель на свадебный пир (−${marryCost} 🍖)${cdLeft > 0 ? ` · <span class="warn">доступно через ${cdLeft} сез.</span>` : ""}</div>
      <button class="btn btn-s ${canOutside ? "btn-g" : ""}" data-a="marryOutside" data-pid="${p.id}" ${canOutside ? "" : "disabled"}>💞 Позвать пару (${marryCost} 🍖)</button>
    </div>

    <div style="text-align:center;margin-top:16px">
      <button class="btn" data-a="modalClose">Закрыть</button>
    </div>`);
}

function openBorrowModal(dynId) {
  if (!S) return;
  const rd = rulingDyn();
  const d =
    typeof dynById === "function"
      ? dynById(dynId)
      : S.dyn.find((x) => x.id === dynId);
  if (!rd || !d || d.alive === false || d.id === rd.id) return;

  const ev =
    typeof dynBorrowEval === "function"
      ? dynBorrowEval(d)
      : {
          maxLend: 0,
          maxCap: 0,
          curLent: 0,
          canGrant: 0,
          blockedWhy: "",
          costFood: 5,
          costCoins: 3,
        };
  const rel = Math.round(d.relToRuler || 0);
  const srcKey = "dyn_" + d.id;
  const srcMap = (S.jobsBySource && S.jobsBySource[srcKey]) || {};
  const busyChips = Object.keys(srcMap)
    .filter((j) => srcMap[j] > 0 && JOBS[j])
    .map(
      (j) =>
        `<span class="chip">${JOBS[j].i} ${JOBS[j].n} ×${srcMap[j]}</span>`,
    )
    .join("");

  const freeBtns =
    ev.canGrant > 0
      ? [1, 5, ev.canGrant]
          .filter((v, i, a) => v > 0 && v <= ev.canGrant && a.indexOf(v) === i)
          .map(
            (n) =>
              `<button class="btn btn-s btn-g" data-a="borrowWorkers" data-id="${d.id}" data-n="${n}" data-pay="0">+${n}${n === ev.canGrant && n > 1 ? " (макс)" : ""}</button>`,
          )
          .join("")
      : `<span class="hint warn">${ev.blockedWhy || "Без дополнительной платы род сейчас не выделит новых работников."}</span>`;

  const paidAvail = Math.max(0, ev.maxLend - ev.canGrant);
  const canDeal = rel >= -25 && paidAvail > 0;
  const paidNote = has("coin")
    ? `${ev.costCoins} 🪙 или ${ev.costFood} 🍖 за 1 чел.`
    : `${ev.costFood} 🍖 за 1 чел.`;

  openModal(`<h2 style="color:${d.color}">👷 Работники рода: ${esc(d.name)}</h2>
    <p class="lede">Временное привлечение безымянных работников под управление правителя. Люди остаются подданными своего рода и при потере доверия могут быть отозваны.</p>
    <div class="statgrid" style="margin-bottom:12px">
      <div class="statbox"><b>${Math.round(rd.rep)} vs ${Math.round(d.rep)}</b><span>репутация (ваша / рода)</span></div>
      <div class="statbox"><b class="${rel >= 15 ? "ok" : rel < 0 ? "bad" : ""}">${rel}</b><span>отношения с родом</span></div>
      <div class="statbox"><b>${ev.curLent} / ${ev.maxCap}</b><span>занято вами (лимит 50%)</span></div>
      <div class="statbox"><b class="ok">${ev.canGrant}</b><span>готовы дать по доверию</span></div>
    </div>
    ${d.recallWarn ? `<div class="heir-warn" style="margin-bottom:12px">⚠️ <b>Угроза отзыва!</b> Род недоволен (отношения, голод или падение авторитета) и в следующем году может отозвать половину или всех работников.</div>` : ""}

    <div class="sect" style="margin-top:0">🤝 Запрос по авторитету и доверию</div>
    <div class="card" style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap">
      <span class="hint">Бесплатно, пока хватает репутации и отношений.</span>
      <div style="display:flex;gap:6px;flex-wrap:wrap">${freeBtns}</div>
    </div>

    ${
      ev.maxLend > 0
        ? `<div class="sect">⚖️ Наём и уступки (до ${ev.maxLend} чел.)</div>
           <div class="card" style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap">
             <div class="hint">Сверх лимита доверия: <b>${paidNote}</b> (укрепляет отношения).${rel < -25 ? " <span class='bad'>Отклонено: отношения &lt; −25.</span>" : ""}</div>
             <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
               <input id="borrowQtyIn" type="number" min="1" max="${ev.maxLend}" value="${Math.min(5, ev.maxLend)}" style="width:68px;padding:4px 6px" ${rel < -25 ? "disabled" : ""}>
               <button class="btn btn-s btn-p" data-a="borrowCustom" data-id="${d.id}" data-pay="1" ${!canDeal && ev.canGrant === 0 ? "disabled" : ""}>Нанять</button>
             </div>
           </div>`
        : ""
    }

    ${
      ev.curLent > 0
        ? `<div class="sect">↩️ В вашем распоряжении (${ev.curLent} чел.)</div>
           <div class="card">
             <div class="chain" style="margin-bottom:8px">${busyChips || '<span class="hint">Сейчас в свободном резерве (💤)</span>'}</div>
             <div style="display:flex;gap:6px;flex-wrap:wrap">
               <button class="btn btn-s" data-a="releaseWorkers" data-id="${d.id}" data-n="1">Вернуть 1</button>
               ${ev.curLent >= 5 ? `<button class="btn btn-s" data-a="releaseWorkers" data-id="${d.id}" data-n="5">Вернуть 5</button>` : ""}
               <button class="btn btn-s btn-d" data-a="releaseWorkers" data-id="${d.id}" data-n="${ev.curLent}">Вернуть всех (${ev.curLent})</button>
             </div>
           </div>`
        : ""
    }

    <div style="text-align:center;margin-top:16px">
      <button class="btn" data-a="modalClose">Закрыть</button>
    </div>`);
}

function showHelp() {
  // Кодекс мира — теперь это полноценная вики. См. js/wiki.js → openWiki().
  if (typeof openWiki === "function") {
    openWiki();
    return;
  }
  // Fallback (если wiki.js не подгрузился)
  openModal(`<h2>📖 Кодекс мира</h2>
 <div class="help-sec"><h4>🗺️ I. Карта и масштаб</h4><p>Земля генерируется случайно: реки, озёра, леса, холмы, топи и породы. С каждым новым строем карта отдаляется (9×9 → 33×33), а <b>вся прежняя территория целиком становится зоной добычи</b> — её леса, дичь, рыба и ископаемые продолжают снабжать державу. Покорённые и присоединённые соседи отдают свои участки.</p></div>
 <div class="help-sec"><h4>🦌 II. Конечность и возобновление</h4><p>Деревья вырубаются, дичь выбивается, рыба вылавливается. Естественный прирост невелик: лес +1.5%/год, зверь и рыба восстанавливаются постепенно и вымирают при популяции ниже 1. Возобновление дают <b>Лесопосадки</b> (лесничий + питомник), <b>Одомашнивание</b> (загон возвращает зверя), <b>Разведение рыбы</b> (рыбовод + пруды).</p></div>
 <div class="help-sec"><h4>🎮 Управление</h4><p>Пробел — пауза · 1–4 — скорость · M — звук. Карта: колесо — масштаб, перетаскивание — обзор, щелчок — сведения об участке.</p></div>
 <div style="text-align:center"><button class="btn btn-p" data-a="modalClose">Вернуться к костру</button></div>`);
}

export {
  closeModal, modalDismissable, openAutoModal, openBonusesModal, openBorrowModal, openMarriageModal,
  openModal, openProclaim, openSettingsModal, openSuccession, openWarehouseModal, showGameOver,
  showHelp, showVictory,
};
