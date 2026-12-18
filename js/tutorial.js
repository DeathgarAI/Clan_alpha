"use strict";
import {
  BUILDINGS, TECHS,
} from "./data.js";
import {
  S, age, alive, foodUnits, ruler, stock,
} from "./state.js";
import {
  $,
} from "./core/dom.js";
import {
  esc,
} from "./core/format.js";
import {
  assigned, bcount, has, housingCap, popTotal, rulingDyn, toast,
} from "./util.js";
import {
  SFX,
} from "./audio.js";
import {
  T,
} from "./map.js";
import {
  heirCandidates,
} from "./people.js";
import {
  techGateStatus,
} from "./research.js";
import {
  hideTip,
} from "./tooltip.js";
import {
  closeModal, openModal,
} from "./modals.js";
import {
  D, renderPanel, renderTabs,
} from "./ui.js";

/* =======================================================================
   WELCOME + КОРОТКИЙ СТАРТОВЫЙ ТУР + СОВЕТНИК У КОСТРА
   -----------------------------------------------------------------------
   • rod_onboarded_v1 — флаг первого знакомства (показ Welcome/тура).
   • rod_advisor_v1   — настройки и список уже показанных советов Хранителя
     (хранится в localStorage, чтобы не менять формат сейвов v4).
   ======================================================================= */

const ONBOARD_KEY = "rod_onboarded_v1";
const ADV_KEY = "rod_advisor_v1";

function isFirstTimePlayer() {
  try {
    return !localStorage.getItem(ONBOARD_KEY);
  } catch (e) {
    return false;
  }
}
function markOnboarded() {
  try {
    localStorage.setItem(ONBOARD_KEY, "1");
  } catch (e) {}
}

/* === WELCOME =========================================================== */

function openWelcome() {
  openModal(
    `<div class="welcome">
    <div class="welcome-flame">🔥</div>
    <h2>У костра — новый народ</h2>
    <p class="lede">Двое у огня на дикой, неизведанной земле. Собирательство выручит всегда, но леса истощаются без посадок, зверь исчезает без загонов, а рыба — без прудов. Из этих искр может разгореться великая летопись, что дойдёт до чужих звёзд.</p>
    <div class="welcome-bullets">
      <div><b>🍖</b><span>Кормите народ каждый сезон — иначе начнутся голод и бунт</span></div>
      <div><b>⚒️</b><span>Стройте, развивайте ремёсла, накапливайте знания</span></div>
      <div><b>🧬</b><span>Сила рода передаётся ученикам и наследникам</span></div>
      <div><b>🗺️</b><span>Расширяйте владения — от костра до галактики</span></div>
    </div>
    <p class="welcome-note">⏸ Сейчас игра на паузе — осмотритесь. «Пробел» управляет паузой, клавиши 1–4 меняют скорость, M отключает звук. Остальные тонкости Хранитель подскажет уже по ходу игры.</p>
    <div class="welcome-actions">
      <button class="btn btn-p" data-a="welcomeTutorial">📖 Быстрое обучение</button>
      <button class="btn" data-a="welcomeSkip">Я сам разберусь</button>
    </div>
  </div>`,
    false,
  );
}

/* === КОРОТКИЙ СТАРТОВЫЙ ТУР (6 ШАГОВ) ================================== */

const TUTORIAL_META = {
  start: { title: "Старт: первые шаги", icon: "🔥" },
  dynasties: { title: "Роды и наём работников", icon: "🏛️" },
  world: { title: "Карта, вода и соседи", icon: "🗺️" },
  war: { title: "Война и оборона", icon: "⚔️" },
  upkeep: { title: "Содержание и Мастерская", icon: "🔧" },
};

const TUTORIALS = {
  start: [
    {
      target: null,
      title: "Обучение началось",
      text: "За пару минут я покажу главное у костра. Время сейчас на паузе — смело нажимайте на кнопки. А тонкости вроде других родов, дипломатии и войны Хранитель покажет мини-турами позже, когда вы с ними столкнётесь.",
    },
    {
      target: "#status",
      title: "Полоса статуса",
      text: "Пульс поселения: 👥 народ/места, 🍖 пища и баланс за сезон, 🌲 лес, 🦌 дичь, 🐟 рыба, 📚 знания, ⚖️ согласие (ниже 30 — риск бунта), ⚔️ мощь, ⚜️ престиж и 💤 свободные руки. Клик по 📌 закрепит нужные ресурсы прямо сюда.",
    },
    {
      target: "#objCard",
      title: "Путь рода",
      text: "Слева — цепочка задач вашего рода. Выполняйте цели одну за другой: они приносят награды и ведут от первого костра к великим державам и звёздам.",
    },
    {
      target: "#panel",
      title: "Управление народом",
      before: () => {
        if (S && S.ui.tab !== "people") {
          S.ui.tab = "people";
          if (typeof renderTabs === "function") renderTabs();
          if (typeof renderPanel === "function") renderPanel(true);
        }
      },
      text: "Здесь вы распределяете безымянных (кнопки −/+, замок 🔒 держит минимум) и именных своего рода. Совет: держите людей на одной работе — на 10-м уровне мастер основывает Род, а дети перенимают 48–74% опыта родителей и наставников.",
    },
    {
      target: "#tabs",
      title: "Откройте «Знания»",
      waitFor:
        "Чтобы открывать постройки, ремёсла и защиту от порчи еды, нужна наука. Нажмите на вкладку «📚 Знания» в верхней панели.",
      text: "Перед вами древо технологий по эпохам. Здесь открываются хранилища, земледелие, ремёсла и дальнейшее развитие.",
      require: () => S && S.ui.tab === "tech",
      done: "Раздел «Знания» открыт.",
    },
    {
      target: "#panel",
      title: "Запустите исследование",
      waitFor:
        "Выберите любую доступную технологию и нажмите «Изучать» (для начала отлично подойдёт «Сушка и хранение» — она откроет хранилища).",
      text: "Отлично! Теперь знания будут накапливаться каждый сезон, а следующие техи можно ставить в очередь цепочкой.",
      require: () => S && S.research != null,
      done: "Исследование запущено!",
    },
    {
      target: '[data-a="menu"]',
      title: "Настройки и автоматизация",
      text: "В меню (⚙️) находятся «🎛️ Настройки» (автопаузы, музыка, подсказки), «📦 Склад» и «🤖 Автоматизация» — там можно доверить рутину аппарату управления или оставить всё вручную.",
    },
    {
      target: ".speed-seg",
      title: "Запустите время",
      waitFor:
        "Всё готово к старту! Снимите игру с паузы: нажмите 1× (или клавишу «Пробел»).",
      text: "Время пошло! Клавиши 1–4 меняют скорость. Следите за пищей и согласием — а при появлении новых механик Хранитель предложит короткие подсказки прямо над панелью.",
      require: () => S && S.speed > 0,
      done: "Время пошло!",
    },
  ],

  dynasties: [
    {
      target: "#panel",
      title: "Свои и чужие рода",
      before: () => {
        if (!S) return;
        S.ui.tab = "rod";
        const rd = typeof rulingDyn === "function" ? rulingDyn() : null;
        const other = (S.dyn || []).find(
          (d) => d && d.alive !== false && (!rd || d.id !== rd.id),
        );
        if (other) S.ui.selDyn = other.id;
        if (typeof renderTabs === "function") renderTabs();
        if (typeof renderPanel === "function") renderPanel(true);
      },
      text: "Вы напрямую управляете только именными и безымянными своего правящего рода. Остальные рода живут автономно: сами назначают своих людей, развивают ремесло и ускоряют профильные технологии (до +35%).",
    },
    {
      target: '[data-a="openBorrow"]',
      fallbackTarget: "#panel",
      title: "Заём рабочей силы",
      text: "У любого стороннего рода можно временно запросить до 50% его взрослых безымянных. Бесплатный лимит зависит от соотношения вашей репутации и отношений, а сверх него людей можно нанять за еду или монеты.",
    },
    {
      target: "#panel",
      title: "Риск отзыва и браки",
      before: () => {
        if (!S) return;
        S.ui.tab = "people";
        if (typeof renderTabs === "function") renderTabs();
        if (typeof renderPanel === "function") renderPanel(true);
      },
      text: "В «Народе» заёмные работники отмечены значком 🤝. Если отношения упадут или в роду начнётся голод, через год они могут отозвать людей ровно с тех мест, где те заняты. Межродовые браки (💞) укрепляют союз и доверие (+15 к отн.).",
    },
  ],

  world: [
    {
      target: ".map-toolbar",
      fallbackTarget: "#panel",
      title: "Слои карты и вода",
      before: () => {
        if (!S) return;
        S.ui.tab = "map";
        S.ui.overlay = "diplomacy";
        if (typeof renderTabs === "function") renderTabs();
        if (typeof renderPanel === "function") renderPanel(true);
      },
      text: "Переключайте слои карты: Владения, Дипломатия, Деревья, Зверь, Рыба и Порода. Помните: рыбалка открывается только при наличии водоёма внутри ваших рамок — но чужой берег можно занять!",
    },
    {
      target: "#mapSubPanel",
      fallbackTarget: "#panel",
      title: "Дипломатия и Уния",
      text: "Неизвестных соседей (❔) нужно сперва разведать. Дары поднимают отношения до +35, торговля растит их до +65. Для объединения региона годятся война, вассалитет, ассимиляция или Уния равных (Союз + Брак + отн. ≥ 80).",
    },
    {
      target: "#stageBadge",
      fallbackTarget: "#status",
      title: "Провозглашение строя",
      text: "Когда все соседи региона объединены и достигнута нужная эпоха — откроется Провозглашение нового строя. Карта отдалится, а вся прежняя территория станет «Прежними землями» и продолжит снабжать державу ресурсами.",
    },
  ],

  war: [
    {
      target: "#warBanner",
      fallbackTarget: "#status",
      title: "Ход войны и счёт",
      text: "Бои идут каждый сезон автоматически, сдвигая счёт от −100 до +100. При +100 враг покорён, при −60 требует тяжёлую дань. Если счёт ≥ −20, всегда можно заключить белый мир. Кнопка «👑 Возглавить» даёт +3 к счёту/сез., но правителя может получить ранение в бою.",
    },
    {
      target: "#tabs",
      title: "Воины и вооружение",
      text: "Назначьте больше Воинов во вкладке «👥 Народ» (во время войны их опыт растёт в 2.5 раза!) и скуйте лучшее оружие и доспехи в «⚒️ Мастерской» — войско берёт снаряжение со склада автоматически.",
    },
  ],

  upkeep: [
    {
      target: "#panel",
      title: "Содержание и ремонт",
      before: () => {
        if (!S) return;
        S.ui.tab = "build";
        if (typeof renderTabs === "function") renderTabs();
        if (typeof renderPanel === "function") renderPanel(true);
      },
      text: "Постройки требуют годового ремонта и сезонного снабжения (уголь, дерево, травы, бумага, топливо). Производственные и общественные здания (Поля, Мастерскую, Шахту, Кузницу и др.) можно временно ставить на «⏸ Пауза» прямо в их карточке во вкладке «Стройка», а обветшавшие чинить кнопкой «🔧 Починить все».",
    },
    {
      target: "#tabs",
      title: "Зачем нужны Ремесленники",
      text: "Назначенные в «👥 Народе» Ремесленники (🧶) снижают поломку всех орудий труда и оружия до −65%, усиливают отдачу инструментов, сами чинят здания за ресурсы и ведут автокрафт еды и снаряжения.",
    },
  ],
};

const TUT_STEPS = TUTORIALS.start;

let activeTutId = "start";
let activeTutSteps = TUTORIALS.start;
let tutIndex = 0;
let tutActive = false;
let tutPollTimer = null;
let tutSavedSpeed = 0;

function currentTutStep() {
  return activeTutSteps && activeTutSteps[tutIndex];
}

function startTutorial(topicId = "start") {
  const id = TUTORIALS[topicId] ? topicId : "start";
  activeTutId = id;
  activeTutSteps = TUTORIALS[id];
  tutIndex = 0;
  tutActive = true;
  closeModal();
  if (typeof hideTip === "function") hideTip();
  hideAdvisorUI();
  if (S) {
    tutSavedSpeed = S.speed > 0 ? S.speed : S.prevSpeed || 1;
    S.prevSpeed = tutSavedSpeed;
    S.speed = 0;
    document
      .querySelectorAll(".spd")
      .forEach((b) => b.classList.toggle("sel", +b.dataset.id === 0));
  }
  ensureTutorialOverlay();
  renderTutorialStep();
  if (tutPollTimer) clearInterval(tutPollTimer);
  tutPollTimer = setInterval(() => {
    if (tutActive) checkTutRequirement();
  }, 400);
}

function endTutorial(skip) {
  tutActive = false;
  if (tutPollTimer) {
    clearInterval(tutPollTimer);
    tutPollTimer = null;
  }
  const ov = $("tutorialOverlay");
  if (ov) ov.classList.remove("on");
  if (activeTutId === "start") markOnboarded();
  if (!skip) {
    const st = loadAdvisorState();
    st.toursDone[activeTutId] = true;
    saveAdvisorState(st);
  }
  const meta = TUTORIAL_META[activeTutId] || TUTORIAL_META.start;
  if (S) {
    if (S.speed === 0) {
      const restore = tutSavedSpeed > 0 ? tutSavedSpeed : S.prevSpeed || 1;
      S.speed = restore;
      S.prevSpeed = restore;
      document
        .querySelectorAll(".spd")
        .forEach((b) => b.classList.toggle("sel", +b.dataset.id === restore));
    }
    tutSavedSpeed = 0;
    toast(
      activeTutId === "start"
        ? skip
          ? "Обучение пропущено. Пауза — клавиша «Пробел»."
          : "Обучение завершено. Да горит ваш костёр!"
        : skip
          ? `Мини-тур «${meta.title}» закрыт.`
          : `Мини-тур «${meta.title}» завершён!`,
      "ok",
      skip ? "⏭️" : meta.icon,
    );
    if (typeof renderAdvisor === "function") renderAdvisor();
  }
}

function ensureTutorialOverlay() {
  let ov = $("tutorialOverlay");
  if (!ov) {
    ov = document.createElement("div");
    ov.id = "tutorialOverlay";
    ov.innerHTML = `
      <div class="tut-spot" id="tutSpot"></div>
      <div class="tut-card" id="tutCard">
        <div class="tut-head">
          <span class="tut-progress" id="tutProgress"></span>
          <button class="tut-skip" data-a="tutorialSkip" title="Прервать обучение">Пропустить ✕</button>
        </div>
        <h3 id="tutTitle"></h3>
        <p id="tutText"></p>
        <div class="tut-done" id="tutDone" style="display:none">✓ Готово!</div>
        <div class="tut-actions">
          <button class="btn btn-s" data-a="tutorialPrev" id="tutPrevBtn">← Назад</button>
          <span class="tut-dots" id="tutDots"></span>
          <button class="btn btn-p btn-s" data-a="tutorialNext" id="tutNextBtn">Далее →</button>
        </div>
      </div>`;
    document.body.append(ov);
  }
  ov.classList.add("on");
}

function isStepDone(i) {
  const step = activeTutSteps[i];
  if (!step || !step.require) return true;
  try {
    return !!step.require();
  } catch (e) {
    return false;
  }
}

function checkTutRequirement() {
  if (!tutActive) return;
  const step = activeTutSteps[tutIndex];
  if (!step || !step.require) return;
  const done = isStepDone(tutIndex);
  const btn = $("tutNextBtn");
  const doneEl = $("tutDone");
  if (!btn) return;
  btn.disabled = !done;
  btn.classList.toggle("btn-p", done);
  btn.classList.toggle("btn-locked", !done);
  if (doneEl) {
    doneEl.style.display = done ? "block" : "none";
    if (step.done) doneEl.textContent = "✓ " + step.done;
  }
  const textEl = $("tutText");
  if (textEl) {
    textEl.textContent = done ? step.text : step.waitFor || step.text;
  }
}

function renderTutorialStep() {
  if (!tutActive) return;
  if (typeof hideTip === "function") hideTip();
  const step = activeTutSteps[tutIndex];
  if (!step) {
    endTutorial(false);
    return;
  }
  if (typeof step.before === "function") {
    try {
      step.before();
    } catch (e) {}
  }

  const meta = TUTORIAL_META[activeTutId];
  $("tutProgress").textContent =
    `${activeTutId !== "start" && meta ? `${meta.icon} ` : ""}Шаг ${tutIndex + 1} из ${activeTutSteps.length}`;
  $("tutTitle").textContent = step.title;
  $("tutNextBtn").textContent =
    tutIndex === activeTutSteps.length - 1
      ? activeTutId === "start"
        ? "В путь! 🔥"
        : "Понятно ✓"
      : "Далее →";
  $("tutPrevBtn").disabled = tutIndex === 0;
  $("tutDots").innerHTML = activeTutSteps
    .map((_, i) => `<i class="${i === tutIndex ? "on" : ""}"></i>`)
    .join("");

  const spot = $("tutSpot");
  const card = $("tutCard");

  let el = step.target ? document.querySelector(step.target) : null;
  if (!el && step.fallbackTarget) {
    el = document.querySelector(step.fallbackTarget);
  }
  if (el) {
    if (true) {
      const r = el.getBoundingClientRect();
      const pad = 6;
      spot.style.left = r.left - pad + "px";
      spot.style.top = r.top - pad + "px";
      spot.style.width = r.width + pad * 2 + "px";
      spot.style.height = r.height + pad * 2 + "px";
      spot.style.display = "block";

      const cardW = Math.min(380, window.innerWidth - 24);
      const cardH = 240;
      let x = r.left + r.width / 2 - cardW / 2;
      let y = r.bottom + 14;
      if (y + cardH > window.innerHeight - 10) y = r.top - cardH - 14;
      if (y < 10) y = 10;
      if (x < 10) x = 10;
      if (x + cardW > window.innerWidth - 10)
        x = window.innerWidth - cardW - 10;
      card.style.left = x + "px";
      card.style.top = y + "px";
      card.style.width = cardW + "px";
      card.classList.remove("centered");
    } else {
      spot.style.display = "none";
      card.classList.add("centered");
      card.style.left = "";
      card.style.top = "";
      card.style.width = "";
    }
  } else {
    spot.style.display = "none";
    card.classList.add("centered");
    card.style.left = "";
    card.style.top = "";
    card.style.width = "";
  }

  const hasReq = !!step.require;
  const done = isStepDone(tutIndex);
  const textEl = $("tutText");
  const doneEl = $("tutDone");
  const btn = $("tutNextBtn");

  if (hasReq) {
    textEl.textContent = done ? step.text : step.waitFor || step.text;
    if (doneEl) {
      doneEl.style.display = done ? "block" : "none";
      if (step.done) doneEl.textContent = "✓ " + step.done;
    }
    btn.disabled = !done;
    btn.classList.toggle("btn-p", done);
    btn.classList.toggle("btn-locked", !done);
  } else {
    textEl.textContent = step.text;
    if (doneEl) doneEl.style.display = "none";
    btn.disabled = false;
    btn.classList.add("btn-p");
    btn.classList.remove("btn-locked");
  }
}

function repositionTutorial() {
  if (tutActive) renderTutorialStep();
}

window.addEventListener("resize", repositionTutorial);
window.addEventListener("scroll", repositionTutorial, true);
document.addEventListener(
  "click",
  () => {
    if (tutActive) setTimeout(checkTutRequirement, 50);
  },
  true,
);
document.addEventListener(
  "keyup",
  () => {
    if (tutActive) setTimeout(checkTutRequirement, 30);
  },
  true,
);

/* === РЕАКТИВНЫЙ «СОВЕТНИК У КОСТРА» ==================================== */

const ADVISOR_TIPS = [
  {
    id: "autumnPrep",
    icon: "🍂",
    title: "Осень — пора готовиться к зиме",
    text: "Следующим сезоном наступит зима: ягоды принесут менее половины урожая, а расход пищи вырастет на 30%. Запасите еду впрок, поставьте рыбаков у воды и по возможности сшейте одежду.",
    wiki: "mechanics:seasons",
    tab: "settle",
    tabLabel: "🏕️ Проверить запасы",
    cond: () => S.tick >= 2 && S.tick % 4 === 2 && foodUnits() < popTotal() * 4,
  },
  {
    id: "firstToolTip",
    icon: "🔨",
    title: "Пора изготовить каменный топор",
    text: "На складе достаточно кремня, палок и волокна. Сделайте в «Мастерской» остриё, верёвку и соберите первый топор: он ускорит работу лесорубов и камнетёсов сразу на +20%.",
    wiki: "resources:axe",
    tab: "craft",
    tabLabel: "⚒️ В «Мастерскую»",
    cond: () =>
      S.tick >= 1 &&
      stock("axe") === 0 &&
      (stock("sharp") > 0 || stock("flint") >= 2) &&
      (stock("cord") > 0 || stock("fiber") >= 2) &&
      stock("sticks") >= 1,
  },
  {
    id: "idleWorkers",
    icon: "💤",
    title: "Появились свободные руки",
    text: "В племени есть взрослые работники без дела (значок 💤 в полосе статуса). Направьте их на работу во вкладке «Народ» — например, на сбор ягод или на рыбалку, если рядом есть вода.",
    wiki: "jobs:gather",
    tab: "people",
    tabLabel: "👥 В «Народ»",
    cond: () => S.tick >= 2 && assigned().abstractFree > 0,
  },
  {
    id: "firstWinter",
    icon: "❄️",
    title: "Наступила зима",
    text: "Зимой ягоды приносят меньше половины обычного урожая, а без тёплой одежды люди тратят на 30% больше еды. Следите за балансом 🍖 и при нехватке переключите часть работников на рыбалку или охоту.",
    wiki: "mechanics:seasons",
    tab: "people",
    tabLabel: "👥 Проверить работы",
    cond: () => S.tick >= 3 && S.tick % 4 === 3,
  },
  {
    id: "housingFull",
    icon: "🏠",
    title: "Не хватает жилья",
    text: "Жителей стало столько же или больше, чем мест в хижинах (🏠). Перенаселение останавливает рождение детей и портит согласие — заложите новую хижину во вкладке «Поселение».",
    wiki: "buildings:hut",
    tab: "settle",
    tabLabel: "🏕️ В «Поселение»",
    cond: () =>
      S.tick >= 4 &&
      popTotal() >= housingCap() &&
      !S.queue.some((q) => q.id === "hut"),
  },
  {
    id: "noWater",
    icon: "💧",
    title: "Во владениях нет водоёма",
    text: "На ваших землях сейчас нет ни реки, ни озера, поэтому рыбалка закрыта. Выход к воде откроется, когда вы займёте берег у соседей (через покорение, вассалитет или событие).",
    wiki: "mechanics:water",
    tab: "map",
    tabLabel: "🗺️ На карту",
    cond: () => S.tick >= 6 && typeof T !== "undefined" && T && !T.water,
  },
  {
    id: "researchIdle",
    icon: "📚",
    title: "Наука простаивает",
    text: "Сейчас не выбрано ни одного исследования, и знания просто копятся в запас. Выберите новую технологию во вкладке «Знания», а накопленный запас можно влить туда кнопкой ⚡.",
    wiki: "mechanics:knowledge",
    tab: "tech",
    tabLabel: "📚 В «Знания»",
    cond: () =>
      S.tick >= 8 &&
      !S.research &&
      S.knowledge >= 15 &&
      TECHS.some(
        (t) =>
          !has(t[0]) &&
          (!t[4] || has(t[4])) &&
          (typeof techGateStatus !== "function" || techGateStatus(t[0]).ok),
      ),
  },
  {
    id: "firstApprentice",
    icon: "🎓",
    title: "Подрастает ученик",
    text: "Одному из детей исполнилось 6 лет — теперь он может перенимать 30% опыта у наставника. Благодаря менторству ремёсла и мастерство рода не теряются со смертью стариков.",
    wiki: "mechanics:legacy",
    tab: "people",
    tabLabel: "👥 В «Народ»",
    cond: () => alive().some((p) => age(p) >= 6 && age(p) < 16),
  },
  {
    id: "depleting",
    icon: "🌲",
    title: "Природные угодья истощаются",
    text: "Лес, дичь и рыба в этом мире конечны: естественный прирост не поспевает за добычей. Чтобы не остаться без ресурсов, изучите «Лесопосадки», «Одомашнивание» или «Разведение рыбы».",
    wiki: "mechanics:gather",
    tab: "tech",
    tabLabel: "📚 К технологиям",
    cond: () =>
      S.tick >= 8 &&
      typeof T !== "undefined" &&
      T &&
      (T.trees < 50 || T.animalTotal < 12 || (T.water && T.fishTotal < 25)),
  },
  {
    id: "firstNeighbor",
    icon: "🌍",
    title: "Первые соседи на карте",
    text: "Разведка открыла соседний народ. С ним можно торговать, заключить союз или подчинить себе. Чтобы провозгласить новый строй, нужно объединить всех соседей в регионе.",
    wiki: "world:neighbors",
    tour: "world",
    tab: "map",
    tabOverlay: "diplomacy",
    tabLabel: "🕊️ В «Дипломатию»",
    cond: () =>
      S.world &&
      S.world.ents.some(
        (e) =>
          e.status === "scouted" || e.status === "trade" || e.status === "ally",
      ),
  },
  {
    id: "heirRisk",
    icon: "👑",
    title: "Правитель без наследника",
    text: "Правителю уже за 35, а преемника в роду пока нет. Если правитель умрёт без наследника и других родов в державе ещё нет, летопись прервётся.",
    wiki: "mechanics:dynasty",
    tab: "rod",
    tabLabel: "🏛️ В «Род»",
    cond: () => {
      const r = ruler();
      return r && r.alive && age(r) >= 36 && heirCandidates().length === 0;
    },
  },
  {
    id: "foreignDynastyBorn",
    icon: "🏛️",
    title: "В поселении появился сторонний род",
    text: "Помимо правящего рода, в державе возник самостоятельный род со своим ремеслом. Чужие именные сами выбирают дело, а у самого рода во вкладке «🏛️ Род» можно временно занять до 50% его безымянных работников по силе вашей репутации.",
    wiki: "mechanics:dynasty",
    tour: "dynasties",
    tab: "rod",
    tabLabel: "🏛️ К родам",
    cond: () => {
      const rd = rulingDyn();
      return (
        Array.isArray(S.dyn) &&
        S.dyn.some((d) => d && d.alive !== false && (!rd || d.id !== rd.id))
      );
    },
  },
  {
    id: "firstWarTip",
    icon: "⚔️",
    title: "Началась война",
    text: "Бои с врагом идут автоматически каждый сезон. Нанимайте воинов во вкладке «👥 Народ», куйте оружие и следите за счётом войны в красной полосе сверху.",
    wiki: "mechanics:war",
    tour: "war",
    tab: "people",
    tabLabel: "👥 Нанять воинов",
    cond: () =>
      S.world &&
      Array.isArray(S.world.ents) &&
      S.world.ents.some((e) => e.status === "war"),
  },
  {
    id: "firstUpkeepTip",
    icon: "🔧",
    title: "Содержание построек и износ",
    text: "Постройки со временем ветшают и требуют годового ремонта или сезонных припасов. Ненужные здания можно ставить на паузу, а Ремесленники в «Народе» защищают орудия от поломок.",
    wiki: "mechanics:upkeep",
    tour: "upkeep",
    tab: "build",
    tabLabel: "🏗️ В «Стройку»",
    cond: () => {
      const hasToggleable = Object.keys(BUILDINGS).some(
        (id) =>
          bcount(id) > 0 &&
          BUILDINGS[id].upkeep &&
          BUILDINGS[id].upkeep.toggleable,
      );
      if (!hasToggleable) return false;
      return (
        (S.trend &&
          Array.isArray(S.trend.upkeepLack) &&
          S.trend.upkeepLack.length > 0) ||
        (S.bldCond &&
          Object.keys(S.bldCond).some(
            (id) => bcount(id) > 0 && S.bldCond[id] < 90,
          ))
      );
    },
  },
  {
    id: "laborRecallRisk",
    icon: "⚠️",
    title: "Род грозит отозвать работников",
    text: "Один из родов, давший вам безымянных работников, недоволен или терпит нужду. Укрепите отношения браком или уступкой, либо верните людей заранее, чтобы не потерять рабочие руки внезапно.",
    wiki: "mechanics:dynasty",
    tab: "rod",
    tabLabel: "🏛️ Открыть «Род»",
    cond: () =>
      Array.isArray(S.dyn) &&
      S.dyn.some((d) => d && d.alive !== false && d.recallWarn),
  },
];

let activeAdvisorId = null;
let advCooldownTick = 0;
let advGameRef = null;

function loadAdvisorState() {
  try {
    const raw = localStorage.getItem(ADV_KEY);
    if (raw) {
      const d = JSON.parse(raw);
      if (d && typeof d === "object")
        return {
          off: !!d.off,
          seen: d.seen && typeof d.seen === "object" ? d.seen : {},
          toursDone:
            d.toursDone && typeof d.toursDone === "object" ? d.toursDone : {},
        };
    }
  } catch (e) {}
  return { off: false, seen: {}, toursDone: {} };
}

function saveAdvisorState(st) {
  try {
    localStorage.setItem(ADV_KEY, JSON.stringify(st));
  } catch (e) {}
}

function ensureAdvisorEl() {
  let el = $("advisor");
  if (!el) {
    const center = $("center");
    const panel = $("panel");
    if (!center || !panel) return null;
    el = document.createElement("div");
    el.id = "advisor";
    center.insertBefore(el, panel);
  }
  return el;
}

function hideAdvisorUI() {
  const el = $("advisor");
  if (el) el.innerHTML = "";
}

function renderAdvisor() {
  if (typeof S === "undefined" || !S || S.__testMode) return;
  if (advGameRef !== S) {
    advGameRef = S;
    activeAdvisorId = null;
    advCooldownTick = 0;
  }

  const blocked =
    tutActive ||
    S.gameOver ||
    S.pendingDecision ||
    S.succession ||
    S.pendingProclaim ||
    ($("modalRoot") && $("modalRoot").classList.contains("on"));
  if (blocked) {
    hideAdvisorUI();
    return;
  }

  const st = loadAdvisorState();
  if (st.off) {
    hideAdvisorUI();
    return;
  }

  if (!activeAdvisorId) {
    if (S.tick < advCooldownTick) {
      hideAdvisorUI();
      return;
    }
    const next = ADVISOR_TIPS.find((t) => {
      if (st.seen[t.id]) return false;
      try {
        return !!t.cond();
      } catch (e) {
        return false;
      }
    });
    if (next) activeAdvisorId = next.id;
  }

  if (!activeAdvisorId) {
    hideAdvisorUI();
    return;
  }
  const tipDef = ADVISOR_TIPS.find((t) => t.id === activeAdvisorId);
  if (!tipDef) {
    activeAdvisorId = null;
    hideAdvisorUI();
    return;
  }

  const el = ensureAdvisorEl();
  if (!el) return;

  const showTabBtn =
    tipDef.tab &&
    S.ui &&
    (S.ui.tab !== tipDef.tab ||
      (tipDef.tabOverlay && S.ui.overlay !== tipDef.tabOverlay));
  el.innerHTML = `<div class="advisor">
    <div class="adv-head">
      <span class="adv-tag">🕯️ Совет Хранителя</span>
      <button class="adv-close" data-adv="dismiss" title="Скрыть совет">✕</button>
    </div>
    <h4>${tipDef.icon} ${esc(tipDef.title)}</h4>
    <p>${esc(tipDef.text)}</p>
    <div class="adv-actions">
      ${tipDef.tour && TUTORIALS[tipDef.tour] ? `<button class="btn btn-p btn-s" data-adv="tour" data-tour="${tipDef.tour}">🎓 Показать (${TUTORIALS[tipDef.tour].length} ш.)</button>` : ""}
      <button class="btn ${tipDef.tour ? "" : "btn-p "}btn-s" data-adv="dismiss">✓ Понятно</button>
      ${showTabBtn ? `<button class="btn btn-s" data-adv="tab" data-tab="${tipDef.tab}" data-overlay="${tipDef.tabOverlay || ""}">${tipDef.tabLabel}</button>` : ""}
      ${tipDef.wiki ? `<button class="btn btn-s" data-wl="${tipDef.wiki}">📖 Подробнее в Кодексе</button>` : ""}
      <button class="adv-off" data-adv="off">Отключить советы</button>
    </div>
  </div>`;
}

function dismissAdvisor() {
  if (!activeAdvisorId) return;
  const st = loadAdvisorState();
  st.seen[activeAdvisorId] = true;
  saveAdvisorState(st);
  activeAdvisorId = null;
  advCooldownTick = S ? S.tick + 2 : 0;
  hideAdvisorUI();
}

function openAdvisorSettings() {
  const st = loadAdvisorState();
  const seenCount = Object.keys(st.seen).length;
  openModal(`<h2>💡 Советы Хранителя</h2>
    <p class="lede">Контекстные подсказки появляются над основной панелью, когда в жизни народа возникает новая ситуация (первая зима, нехватка жилья, истощение леса и т. д.).</p>
    <div class="kv"><span>Состояние</span><b class="${st.off ? "warn" : "ok"}">${st.off ? "Отключены" : "Включены"}</b></div>
    <div class="kv"><span>Просмотрено советов</span><b class="mono">${seenCount} / ${ADVISOR_TIPS.length}</b></div>
    <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin-top:16px">
      ${
        st.off
          ? `<button class="btn btn-p" data-adv="enable">Включить советы</button>`
          : `<button class="btn" data-adv="offModal">Отключить советы</button>`
      }
      <button class="btn" data-adv="reset" ${seenCount === 0 ? "disabled" : ""}>🔄 Сбросить показанные</button>
      <button class="btn" data-a="modalClose">Закрыть</button>
    </div>`);
}

document.addEventListener("click", (e) => {
  const adv = e.target.closest("[data-adv]");
  if (!adv) return;
  const act = adv.dataset.adv;
  if (act === "dismiss") {
    dismissAdvisor();
    if (typeof SFX !== "undefined") SFX.click();
  } else if (act === "tour") {
    const tid = adv.dataset.tour;
    dismissAdvisor();
    startTutorial(tid);
    if (typeof SFX !== "undefined") SFX.click();
  } else if (act === "off" || act === "offModal") {
    const st = loadAdvisorState();
    st.off = true;
    saveAdvisorState(st);
    activeAdvisorId = null;
    hideAdvisorUI();
    if (act === "offModal") closeModal();
    if (typeof toast === "function")
      toast(
        "Советы Хранителя отключены. Вернуть их можно в меню ⚙️.",
        "info",
        "🕯️",
      );
  } else if (act === "enable") {
    const st = loadAdvisorState();
    st.off = false;
    saveAdvisorState(st);
    closeModal();
    if (typeof toast === "function")
      toast("Советы Хранителя включены.", "ok", "💡");
    renderAdvisor();
  } else if (act === "reset") {
    saveAdvisorState({ off: false, seen: {} });
    activeAdvisorId = null;
    advCooldownTick = 0;
    closeModal();
    if (typeof toast === "function")
      toast("История советов сброшена.", "ok", "🔄");
    renderAdvisor();
  } else if (act === "tab") {
    const tab = adv.dataset.tab;
    if (S && tab) {
      S.ui.tab = tab;
      if (adv.dataset.overlay) S.ui.overlay = adv.dataset.overlay;
      if (tab === "log") S.ui.unread = 0;
      D.tabs = 1;
      renderTabs();
      renderPanel(true);
      renderAdvisor();
      if (typeof SFX !== "undefined") SFX.click();
    }
  }
});

/* setTutIndex — сеттер шага обучения: tutIndex меняется из main.js. */
function setTutIndex(v) {
  tutIndex = v;
}

export {
  ADVISOR_TIPS, TUTORIALS, TUTORIAL_META, TUT_STEPS, activeTutSteps, currentTutStep,
  endTutorial, isFirstTimePlayer, loadAdvisorState, markOnboarded, openAdvisorSettings, openWelcome,
  renderAdvisor, renderTutorialStep, saveAdvisorState, setTutIndex, startTutorial, tutActive,
  tutIndex,
};
