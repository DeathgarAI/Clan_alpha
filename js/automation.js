"use strict";

/* ============================ АВТОМАТИЗАЦИЯ: конфигурация (умолчания, правила открытия, рубильники, лимиты, пресеты) (перенесено из util.js) ============================ */
/* === ОСНОВА СИСТЕМЫ АВТОМАТИЗАЦИИ === */
const AUTO_DEFAULTS = {
  master: true, // Главный рубильник (false = всё строго вручную)
  // Этап 2: базовая рутина
  idleAssign: "off", // Куда девать свободные руки (💤): "off" | "food" | "balanced" | "<jobId>"
  builderReserve: false, // Временно переводить 1–2 рабочих на активную стройку
  winterFood: false, // Зимой при минусе еды временно усиливать добычу пищи
  ecoGuard: false, // «Бережный промысел»: не добивать лес, дичь и рыбу в ноль
  craftLimits: true, // Лимиты в авто-крафте и защита минимального сырья
  craftLimitDef: 20, // Целевой запас по умолчанию для авто-крафта
  craftRawMin: 6, // Сколько базового сырья оставлять нетронутым
  autoFoodCraft: false, // Авто-переработка пищи (мука, хлеб, сыр)
  autoToolsCraft: false, // Авто-поддержание базовых инструментов (топоры/копья/сети/горшки)
  autoPourKn: false, // Автоматически вливать свободные знания (📚) в исследование
  autoChildJob: false, // Автоматически назначать самую подходящую профессию в 12 лет без ивента
  // Этап 3: делегирование по мере роста державы
  autoHousing: false, // Авто-постройка хижин при нехватке мест
  autoEvolve: false, // Авто-эволюция навыков на предельном уровне
  autoWarReinforce: false, // Во время войны автоматически добирать воинов из свободных рук
  autoScout: false, // Служба разведки (по 1 неизвестному ❔ в год при запасе еды)
  autoDiplomacy: false, // Послы: постепенное сближение с отмеченными соседями
  autoPacify: false, // Авто-умиротворение вассалов и покорённых дарами
  autoPacifyMinFood: 50, // Сколько пищи минимум оставлять на складе
  ambassadors: [], // ID соседей, с которыми работают послы
};

// TODO: для баланса можно перевести условия открытия (S.stage >= ...) на конкретные технологии (has("...")).
const AUTO_RULES = {
  idleAssign: {
    label: "Занять свободные руки работой",
    cat: "people",
    unlock: () => true,
    why: "",
  },
  builderReserve: {
    label: "Резерв строителей на стройку",
    cat: "people",
    unlock: () => true,
    why: "",
  },
  winterFood: {
    label: "Зимняя страховка по еде",
    cat: "people",
    unlock: () => true,
    why: "",
  },
  ecoGuard: {
    label: "Бережный промысел",
    cat: "people",
    unlock: () => true,
    why: "",
  },
  craftLimits: {
    label: "Лимиты и защита сырья",
    cat: "craft",
    unlock: () => true,
    why: "",
  },
  autoFoodCraft: {
    label: "Авто-переработка пищи",
    cat: "craft",
    unlock: () => true,
    why: "",
  },
  autoToolsCraft: {
    label: "Авто-поддержание инструментов",
    cat: "craft",
    unlock: () => true,
    why: "",
  },
  autoPourKn: {
    label: "Авто-вливание знаний в науку",
    cat: "tech",
    unlock: () => true,
    why: "",
  },
  autoChildJob: {
    label: "Автовыбор дела подросшим детям",
    cat: "people",
    unlock: () => true,
    why: "",
  },
  // TODO: возможно сделать открываемыми техами (construction, law, siege, writing, ocean)
  autoHousing: {
    label: "Авто-постройка хижин",
    cat: "settle",
    unlock: () => !S || S.stage >= 1,
    why: "Откроется со строя «Поселение»",
  },
  autoEvolve: {
    label: "Авто-эволюция навыков",
    cat: "people",
    unlock: () => !S || S.stage >= 1,
    why: "Откроется со строя «Поселение»",
  },
  autoWarReinforce: {
    label: "Авто-пополнение воинов на войне",
    cat: "war",
    unlock: () => !S || S.stage >= 1,
    why: "Откроется со строя «Поселение»",
  },
  autoScout: {
    label: "Авто разведка (❔)",
    cat: "world",
    unlock: () => !S || S.stage >= 2,
    why: "Откроется со строя «Город»",
  },
  autoDiplomacy: {
    label: "Послы (сближение с соседями)",
    cat: "world",
    unlock: () => !S || S.stage >= 2,
    why: "Откроется со строя «Город»",
  },
  autoPacify: {
    label: "Авто-умиротворение вассалов",
    cat: "world",
    unlock: () => true,
    why: "",
  },
};

function ensureAutoCfg(s) {
  if (!s || typeof s !== "object") return;
  if (!s.auto || typeof s.auto !== "object") s.auto = {};
  if (!s.autoLim || typeof s.autoLim !== "object") s.autoLim = {};
  if (!s.autoMem || typeof s.autoMem !== "object") s.autoMem = {};
  s.autoCfg = Object.assign({}, AUTO_DEFAULTS, s.autoCfg || {});
  s.autoCfg.ambassadors = Array.isArray(s.autoCfg.ambassadors)
    ? s.autoCfg.ambassadors.slice()
    : [];
}

function autoUnlocked(key) {
  const rule = AUTO_RULES[key];
  if (!rule) return { ok: false, why: "Неизвестная опция" };
  const ok = !!rule.unlock();
  return { ok, why: ok ? "" : rule.why };
}

function isAutoOn(key) {
  if (!S || !S.autoCfg || !S.autoCfg.master) return false;
  if (!autoUnlocked(key).ok) return false;
  const v = S.autoCfg[key];
  return typeof v === "string" ? v !== "off" && v !== "" : !!v;
}

function getAutoLimit(resId) {
  if (!S || !S.autoCfg) return AUTO_DEFAULTS.craftLimitDef;
  const v = S.autoLim && S.autoLim[resId];
  if (typeof v === "number" && v >= 0) return v;
  if (resId === "coins") return Math.max(100, S.autoCfg.craftLimitDef * 5);
  return S.autoCfg.craftLimitDef;
}

function setAutoLimit(resId, val) {
  if (!S) return;
  ensureAutoCfg(S);
  const n = Math.max(0, Math.round(Number(val) || 0));
  S.autoLim[resId] = n;
}

function applyAutoPreset(mode) {
  if (!S) return;
  ensureAutoCfg(S);
  const keep = {
    craftLimitDef: S.autoCfg.craftLimitDef,
    craftRawMin: S.autoCfg.craftRawMin,
    autoPacifyMinFood: S.autoCfg.autoPacifyMinFood,
    ambassadors: S.autoCfg.ambassadors.slice(),
  };
  if (mode === "manual") {
    Object.assign(
      S.autoCfg,
      AUTO_DEFAULTS,
      {
        master: false,
        craftLimits: false,
      },
      keep,
    );
  } else if (mode === "balanced") {
    if (S.auto) {
      delete S.auto.flour_mill;
      delete S.auto.bread;
    }
    Object.assign(
      S.autoCfg,
      AUTO_DEFAULTS,
      {
        master: true,
        idleAssign: "food",
        builderReserve: true,
        winterFood: true,
        ecoGuard: true,
        craftLimits: true,
        autoFoodCraft: true,
        autoPourKn: true,
        autoChildJob: true,
        autoHousing: true,
      },
      keep,
    );
  } else if (mode === "full") {
    if (S.auto) {
      delete S.auto.flour_mill;
      delete S.auto.bread;
    }
    Object.assign(
      S.autoCfg,
      AUTO_DEFAULTS,
      {
        master: true,
        idleAssign: "balanced",
        builderReserve: true,
        winterFood: true,
        ecoGuard: true,
        craftLimits: true,
        autoFoodCraft: true,
        autoToolsCraft: true,
        autoPourKn: true,
        autoChildJob: true,
        autoHousing: true,
        autoEvolve: true,
        autoWarReinforce: true,
        autoScout: true,
        autoDiplomacy: true,
        autoPacify: true,
      },
      keep,
    );
  }
}

/* === БЕЗОПАСНЫЙ ЭКСПОРТ ДЛЯ VITEST (в браузере module не определён, блок пропускается) === */
/* === НЕ УДАЛЯТЬ, НУЖНО ДЛЯ ТЕСТИРОВАНИЯ === */
if (typeof module !== "undefined" && module.exports) {
  Object.assign(globalThis, {
    AUTO_DEFAULTS,
    AUTO_RULES,
    ensureAutoCfg,
    autoUnlocked,
    isAutoOn,
    getAutoLimit,
    setAutoLimit,
    applyAutoPreset,
  });
  module.exports = {
    AUTO_DEFAULTS,
    AUTO_RULES,
    ensureAutoCfg,
    autoUnlocked,
    isAutoOn,
    getAutoLimit,
    setAutoLimit,
    applyAutoPreset,
  };
}
