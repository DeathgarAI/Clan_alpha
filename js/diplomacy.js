"use strict";
import {
  NAMES_F, NAMES_M, SKILLS, STAGES,
} from "./data.js";
import {
  S, addRes, age, alive, byId, foodUnits, lvl, removeFood, ruler, stock,
} from "./state.js";
import {
  clamp,
} from "./core/calc.js";
import {
  esc, fmt,
} from "./core/format.js";
import {
  chance, irnd, pick,
} from "./core/rng.js";
import {
  canAddNamedToDyn, canReachPeace, canReachWar, giftCostFor, giftCostOf, has, housingCap, isPlayerControlled, kidsOf, log, maxTradeRoutes, militaryPower, namedWorkers, popTotal, prestige, realmPop, rulingDyn, scoutCost, scoutCostFor, submitted, toast, tradeCostOf, workersOf,
} from "./util.js";
import {
  SFX,
} from "./audio.js";
import {
  claimTerritory,
} from "./map.js";
import {
  killPerson, newPerson,
} from "./people.js";
import {
  aiDefensePower, aiWeapon, genEntity, loseAbstractWarriors, militaryPowerOnFront,
} from "./world.js";
import {
  addInfamy, aiDealEval, aiGiftDelta,
} from "./ai_diplomacy.js";
import {
  ensureAutoCfg,
} from "./automation.js";
import {
  D, markAll, renderAll,
} from "./ui.js";


/* ============================ ДИПЛОМАТИЯ: действия игрока по сущностям (перенесено из world.js) ============================ */
const DIP_CD_TICKS = 4; // 1 год (4 сезона)

function dipCdLeft(e, act) {
  if (!e || !e.cd || !e.cd[act]) return 0;
  return Math.max(0, e.cd[act] - S.tick);
}

function setDipCd(e, act, ticks = DIP_CD_TICKS) {
  if (!e) return;
  if (!e.cd) e.cd = {};
  e.cd[act] = S.tick + ticks;
}

function assimilationCost(e) {
  const pop = e ? e.pop || 10 : 10;
  const st = e ? e.stage || 0 : 0;
  const food = Math.round(30 + S.stage * 15 + Math.min(450, pop * 0.6));
  const kn = Math.round(15 + st * 15 + S.era * 4);
  return { food, kn };
}

function entScout(e, r, fail) {
  if (e.status !== "wild" && e.status !== "scouted")
    return fail("Сначала прекратите войну или текущие договоры");
  const c = typeof scoutCostFor === "function" ? scoutCostFor(e) : scoutCost();
  if (foodUnits() < c) return fail(`Разведчикам требуется ${c} ед. пищи`);
  removeFood(c);
  e.status = "scouted";
  S.knowledge += 2;
  log(
    "world",
    "🧭",
    `Разведка доносит: <b>${esc(e.name)}</b> (${STAGES[Math.min(e.stage, 10)][0].toLowerCase()}), жителей: ${fmt(e.pop)}, ${e.biome.water ? "есть водоём" : "без воды"}.`,
  );
  SFX.click();
  return;
}

function entGift(e, r, fail) {
  if (e.status === "wild")
    return fail("Сначала необходимо разведать этот народ");
  if (e.status === "war") return fail("Нельзя отправлять дары во время войны");
  const cd = dipCdLeft(e, "gift");
  if (cd > 0) return fail(`Дары можно отправлять раз в год (через ${cd} сез.)`);
  const isSub = ["vassal", "conquered"].includes(e.status);
  const relCap = isSub ? 75 : 35;
  if (e.rel >= relCap) {
    return fail(
      isSub
        ? "Лояльность подчинённого уже высока (≥ 75)"
        : "Дарами нельзя поднять отношения выше +35 — дальше сближайтесь торговлей и браком",
    );
  }
  const c =
    typeof giftCostFor === "function"
      ? giftCostFor(e)
      : typeof giftCostOf === "function"
        ? giftCostOf(e)
        : 10 + S.stage * 5;
  if (foodUnits() < c) return fail(`Для дара требуется ${c} ед. пищи`);
  removeFood(c);
  setDipCd(e, "gift");
  e.lastPacifyTick = S.tick;
  const gInfo =
    typeof aiGiftDelta === "function"
      ? aiGiftDelta(e, false, r)
      : {
          delta:
            8 +
            (r && r.alive ? Math.round(lvl(r, "dip") * 0.35) : 0) +
            (r && r.alive && r.traits.includes("charming") ? 3 : 0),
          note: "",
        };
  e.rel = clamp(Math.min(relCap, e.rel + gInfo.delta), -100, 100);
  log(
    "world",
    "🎁",
    `Дары отправлены соседям (${esc(e.name)}, −${c} 🍖, отн.: ${Math.round(e.rel)}${gInfo.note ? ` — ${gInfo.note}` : ""}).`,
  );
  return;
}

function entTrade(e, r, fail) {
  if (e.status !== "scouted")
    return fail("Торговлю можно открыть только с разведанным мирным соседом");
  if (typeof canReachPeace === "function" && !canReachPeace(e))
    return fail(
      "Путь к соседу преграждён водой — постройте мост на берегу или изготовьте плот/парус",
    );
  const cd = dipCdLeft(e, "trade");
  if (cd > 0) return fail(`Торговый договор можно обновить через ${cd} сез.`);
  if (e.rel < 10) return fail("Для открытия торговли нужны отношения ≥ 10");
  if (typeof aiDealEval === "function") {
    const ev = aiDealEval(e, "trade");
    if (!ev.ok) {
      return fail(
        `Сосед не видит смысла торговать сейчас (счёт ${ev.score}) — смотрите причины в подсказке`,
      );
    }
  }
  const used = S.world.ents.filter((x) => x.status === "trade").length;
  const maxR = typeof maxTradeRoutes === "function" ? maxTradeRoutes() : 99;
  if (used >= maxR) {
    return fail(
      `Достигнут предел торговых путей (${used}/${maxR}) — постройте Порт, изучите Монету/Дороги или закройте старый путь`,
    );
  }
  const c = typeof tradeCostOf === "function" ? tradeCostOf(e) : 12;
  if (foodUnits() + 1e-6 < c)
    return fail(`Для снаряжения каравана требуется ${c} ед. пищи`);
  removeFood(c);
  e.status = "trade";
  setDipCd(e, "trade");
  log(
    "world",
    "🤝",
    `Открыт торговый путь: <b>${esc(e.name)}</b> (−${c} 🍖 на караван).`,
  );
  return;
}

function entUntrade(e, r, fail) {
  if (e.status !== "trade") return fail("С этим народом не ведётся торговля");
  e.status = "scouted";
  setDipCd(e, "trade");
  return;
}

function entAlly(e, r, fail) {
  if (e.status === "wild")
    return fail("Сначала необходимо разведать этот народ");
  if (e.status === "war")
    return fail("Нельзя заключить союз во время войны — сначала заключите мир");
  if (e.status === "ally")
    return fail("Вы уже состоите в союзе с этим народом");
  if (["conquered", "assimilated", "vassal", "union"].includes(e.status))
    return fail("Этот народ уже в составе вашей державы или унии");
  if (typeof canReachPeace === "function" && !canReachPeace(e))
    return fail(
      "Путь преграждён водой — постройте мост или изготовьте плот/парус",
    );
  const cd = dipCdLeft(e, "ally");
  if (cd > 0) return fail(`Союзные переговоры доступны через ${cd} сез.`);
  if (e.rel < 50) return fail("Для союза нужны отношения ≥ 50");
  if (typeof aiDealEval === "function") {
    const ev = aiDealEval(e, "ally");
    if (!ev.ok) {
      return fail(
        `Сосед отказывается от союза (счёт ${ev.score}) — смотрите причины в подсказке`,
      );
    }
  }
  e.status = "ally";
  setDipCd(e, "ally");
  log(
    "world",
    "🕊️",
    `Заключён союз: <b>${esc(e.name)}</b>. Но союз — ещё не объединение.`,
  );
  return;
}

function entVassal(e, r, fail) {
  if (["assimilated", "conquered", "vassal", "union"].includes(e.status))
    return fail("Этот народ уже находится под вашей властью");
  if (e.status === "war") return fail("Сначала необходимо заключить мир");
  if (e.status === "wild")
    return fail("Сначала необходимо разведать этот народ");
  if (typeof canReachPeace === "function" && !canReachPeace(e))
    return fail(
      "Путь преграждён водой — постройте мост или изготовьте плот/парус",
    );
  if (e.rel < 20) return fail("Нужны отношения ≥ 20");
  const cd = dipCdLeft(e, "vassal");
  if (cd > 0) return fail(`Требовать старшинство можно через ${cd} сез.`);

  // 1. Проверка строя (титула)
  if (e.stage > S.stage) {
    return fail(
      `Их строй (${STAGES[Math.min(e.stage, 10)][0]}) выше вашего (${STAGES[Math.min(S.stage, 10)][0]}) — они не признают старшинство низшего правителя!`,
    );
  }

  // 2. Проверка масштаба населения
  const rPop = realmPop();
  if (e.pop > rPop * 1.3) {
    return fail(
      `Их народ (${fmt(e.pop)}) значительно превосходит всю вашу державу (${fmt(rPop)}) — великий народ не станет вассалом малого!`,
    );
  }

  // 3. Проверка соотношения армий
  const myMil = militaryPower();
  if (myMil < e.mil * 0.9) {
    return fail(
      `Для принуждения к старшинству нужна армия ≥ 90% их мощи (${(e.mil * 0.9).toFixed(1)}, у вас ${myMil.toFixed(1)})!`,
    );
  }

  const vr = vassalReq(e);
  const curPres = Math.round(prestige());
  const forceOk = prestige() >= vr.minPresForForce && myMil >= vr.minMil;
  if (prestige() < vr.need && !forceOk) {
    if (myMil >= vr.minMil) {
      return fail(
        `Силы достаточно (${myMil.toFixed(1)}/${vr.minMil.toFixed(1)}), но не хватает престижа: нужно ${vr.minPresForForce} для силового старшинства (сейчас ${curPres}) или ${vr.need} без опоры на войско`,
      );
    }
    if (prestige() >= vr.minPresForForce) {
      return fail(
        `Недостаточно военной мощи (${myMil.toFixed(1)} из ${vr.minMil.toFixed(1)}) или престижа (${curPres} из ${vr.need})`,
      );
    }
    return fail(
      `Нужно ${vr.need} престижа (сейчас ${curPres}) либо мощь ≥ ${vr.minMil.toFixed(1)} (${myMil.toFixed(1)}) при престиже ≥ ${vr.minPresForForce}`,
    );
  }
  S.prestigeSpent = (S.prestigeSpent || 0) + vr.cost;
  if (typeof addInfamy === "function") addInfamy(6);
  setDipCd(e, "vassal");
  e.status = "vassal";
  e.vassalSince = S.tick;
  e.rel = clamp(e.rel - 30, -100, 100);
  S.world.ents.forEach((o) => {
    if (o !== e && ["conquered", "vassal"].includes(o.status)) {
      o.rel = clamp(o.rel - 10, -100, 100);
    }
  });
  claimTerritory(e);
  log(
    "world",
    "👑",
    `<b>${esc(e.name)}</b> признаёт ваше старшинство (−${vr.cost} ⚜️, −30 к отн.; прочие подчинённые недовольны: −10).`,
  );
  toast(`${e.name} — вассал (−${vr.cost} ⚜️)`, "ok", "👑");
  return;
}

function entRaid(e, r, fail) {
  if (workersOf("warrior").count === 0) return fail("Нужны воины");
  if (typeof canReachWar === "function" && !canReachWar(e))
    return fail(
      "Для набега через воду нужен построенный мост (или трирема/корабли)",
    );
  if (["conquered", "assimilated", "vassal", "union"].includes(e.status))
    return fail("Нельзя совершать набеги на подчинённые земли");
  if (e.truceUntil && S.tick < e.truceUntil)
    return fail("Действует перемирие!");
  if (e.lastRaidTick != null && S.tick - e.lastRaidTick < 3)
    return fail(
      "Земли соседа настороже — повторный набег возможен через " +
        (3 - (S.tick - e.lastRaidTick)) +
        " сез.",
    );
  if (foodUnits() < 5)
    return fail("Для похода требуется 5 ед. пищи на припасы отряду");

  removeFood(5);
  e.lastRaidTick = S.tick;
  e.rel = clamp(e.rel - 25, -100, 100);
  if (typeof addInfamy === "function") addInfamy(5);
  S.flags.lastCombat = S.tick;

  const rp = militaryPower(),
    tp = e.mil * 0.65;
  const winProb = clamp(rp / (rp + tp + 1), 0.15, 0.92);

  if (chance(winProb)) {
    const loot = Math.min(Math.max(1, e.pop * 0.12), (e.food || 0) * 0.35 + 6);
    addRes(e.spec, Math.max(0.5, loot * 0.3));
    addRes("meat", Math.max(1, loot * 0.5));
    const popLoss = Math.max(1, Math.round(e.pop * 0.08));
    e.pop = Math.max(0, e.pop - popLoss);
    namedWorkers("warrior").forEach((p) => {
      let sk = "war";
      while (SKILLS[sk] && SKILLS[sk][2] && p.sk[SKILLS[sk][2]] != null)
        sk = SKILLS[sk][2];
      p.sk[sk] = (p.sk[sk] || 0) + 4;
      if (chance(0.25)) {
        p.health = clamp(p.health - (8 + irnd(10)), 0, 100);
        if (p.health <= 0)
          killPerson(p, p.sex === "f" ? "пала в набеге" : "пал в набеге");
      }
    });
    if (e.pop < 1) {
      delete S.warScore[e.id];
      if (S.ui && S.ui.selEnt === e.id) S.ui.selEnt = null;
      if (S.autoCfg && Array.isArray(S.autoCfg.ambassadors)) {
        S.autoCfg.ambassadors = S.autoCfg.ambassadors.filter(
          (aid) => aid !== e.id,
        );
      }
      S.world.ents = S.world.ents.filter((x) => x !== e);
      log(
        "war",
        "🔥",
        `<b class="bad">Поселение уничтожено!</b> После вашего набега в землях <b>${esc(e.name)}</b> не осталось ни души.`,
      );
      toast(`Уничтожено: ${e.name}`, "info", "🔥");
      SFX.war();
    } else {
      e.mil = Math.max(1, e.mil * 0.9);
      e.food = Math.max(0, e.food - loot);
      log("war", "🗡️", `Набег на земли «${esc(e.name)}» увенчался успехом.`);
      SFX.war();
    }
  } else {
    const lost =
      typeof loseAbstractWarriors === "function" ? loseAbstractWarriors(1) : 0;
    if (lost > 0) {
      D.people = 1;
      D.status = 1;
    }
    S.stability = clamp(S.stability - 3, 0, 100);
    namedWorkers("warrior").forEach((p) => {
      let sk = "war";
      while (SKILLS[sk] && SKILLS[sk][2] && p.sk[SKILLS[sk][2]] != null)
        sk = SKILLS[sk][2];
      p.sk[sk] = (p.sk[sk] || 0) + 2;
      p.health = clamp(p.health - (14 + irnd(16)), 0, 100);
      if (p.health <= 0)
        killPerson(p, p.sex === "f" ? "пала в набеге" : "пал в набеге");
    });
    log("war", "💔", `Набег на земли «${esc(e.name)}» был отбит с потерями.`);
    SFX.error();
  }
  return;
}

function entUnally(e, r, fail) {
  if (e.status !== "ally") return fail("Вы не состоите в союзе с этим народом");
  const used = S.world.ents.filter((x) => x.status === "trade").length;
  const maxR = typeof maxTradeRoutes === "function" ? maxTradeRoutes() : 99;
  e.status = used < maxR ? "trade" : "scouted";
  e.rel = clamp(e.rel - 20, -100, 100);
  if (typeof addInfamy === "function") addInfamy(8);
  setDipCd(e, "ally");
  log(
    "world",
    "🕊️",
    `Союз с народом <b>${esc(e.name)}</b> расторгнут. Отношения охладели (−20).`,
  );
  SFX.click();
  return;
}

function entWar(e, r, fail) {
  if (workersOf("warrior").count === 0) return fail("Нужны воины");
  if (typeof canReachWar === "function" && !canReachWar(e))
    return fail(
      "Для войны через воду нужен построенный мост (или трирема/корабли)",
    );
  if (e.status === "war") return fail("Вы уже ведёте войну с этим народом");
  if (e.status === "wild")
    return fail("Сначала необходимо разведать этот народ");
  if (["conquered", "assimilated", "vassal"].includes(e.status))
    return fail("Этот народ уже признал вашу власть");
  if (e.status === "union")
    return fail(
      "Нельзя объявить войну партнёру по унии — сначала расторгните унию",
    );
  if (e.status === "ally")
    return fail("Нельзя объявить войну союзнику — сначала расторгните союз");
  if (e.truceUntil && S.tick < e.truceUntil)
    return fail(
      "Действует перемирие (осталось " + (e.truceUntil - S.tick) + " сез.)",
    );
  const cd = dipCdLeft(e, "war");
  if (cd > 0) return fail(`Объявить войну этому народу можно через ${cd} сез.`);

  e.status = "war";
  e.isRebel = false;
  e.warStartTick = S.tick;
  e.defeatWarned = false;
  S.warScore[e.id] = 0;
  e.rel = clamp(e.rel - 40, -100, 100);
  if (typeof addInfamy === "function") addInfamy(10);
  setDipCd(e, "war");
  S.world.ents.forEach((o) => {
    if (o !== e && ["scouted", "trade", "ally"].includes(o.status))
      o.rel = clamp(o.rel - 8, -100, 100);
  });
  log(
    "war",
    "⚔️",
    `<b>${esc(S.setName)} объявляет войну! Цель: ${esc(e.name)}.</b>`,
  );
  SFX.war();
  return;
}

function canAcceptPeace(e) {
  if (!e || e.status !== "war") return { ok: false, why: "Война не ведётся" };
  const sc = (S && S.warScore && S.warScore[e.id]) || 0;

  if (sc < 0) {
    return { ok: false, why: "Враг побеждает по счёту (нужен счёт больше 0)" };
  }

  const our =
    typeof militaryPowerOnFront === "function"
      ? militaryPowerOnFront(e)
      : typeof militaryPower === "function"
        ? militaryPower()
        : 0;
  const their =
    typeof aiDefensePower === "function" ? aiDefensePower(e) : e.mil || 0;

  const warDur =
    e.warStartTick != null ? (S ? S.tick - e.warStartTick : 99) : 99;
  if (warDur < 8 && sc < 20) {
    const left = 3 - warDur;
    return {
      ok: false,
      why: `Война только началась — враг полон решимости (переговоры через ${left} сез. или при счёте ≥ 20)`,
    };
  }

  if (their > our * 1.1 && sc < 20) {
    return {
      ok: false,
      why: `Враг видит своё превосходство в силе (${their.toFixed(1)} vs ${our.toFixed(1)}) и отвергает мир! Нанесите поражение в боях (счёт ≥ 20) или увеличьте армию.`,
    };
  }

  if (e.isRebel && their >= our * 0.85 && sc < 30) {
    return {
      ok: false,
      why: `Восставшие верят в победу (${their.toFixed(1)} vs ${our.toFixed(1)}) и требуют свободы! Переломите ход войны (счёт ≥ 30).`,
    };
  }

  return { ok: true, why: "" };
}

function entPeace(e, r, fail) {
  if (e.status !== "war")
    return fail("Заключить мир можно только во время войны");
  const chk = typeof canAcceptPeace === "function" ? canAcceptPeace(e) : null;
  if (chk && !chk.ok) return fail(chk.why);

  e.status = "scouted";
  e.truceUntil = S.tick + 20;
  e.rel = clamp(e.rel + 10, -100, 100);
  e.leads = false;
  e.defeatWarned = false;
  e.isRebel = false;
  delete e.warStartTick;
  if (S.warAlloc) delete S.warAlloc[e.id];
  S.warScore[e.id] = 0;
  log(
    "war",
    "🕊️",
    `Заключён белый мир с народом <b>${esc(e.name)}</b>. Объявлено перемирие.`,
  );
  SFX.click();
  return;
}

function entAssimilate(e, r, fail) {
  if (["assimilated", "conquered", "union"].includes(e.status))
    return fail("Этот народ уже окончательно вошёл в державу или унию");
  if (e.status === "war")
    return fail("Нельзя ассимилировать врага во время войны");
  if (e.status === "wild")
    return fail("Сначала необходимо разведать этот народ");
  if (typeof canReachPeace === "function" && !canReachPeace(e))
    return fail(
      "Путь преграждён водой — постройте мост или изготовьте плот/парус",
    );
  if (S.stability < 45) {
    return fail(
      `В вашей державе неспокойно (согласие ${Math.round(S.stability)}/45) — мирное слияние невозможно`,
    );
  }

  const fromVassal = e.status === "vassal";
  if (fromVassal) {
    const heldTicks = S.tick - (e.vassalSince || 0);
    if (heldTicks < 20) {
      return fail(
        `Для интеграции вассал должен пробыть под вашей рукой 5 лет (осталось ${20 - heldTicks} сез.)`,
      );
    }
    if (e.rel < 70) {
      return fail(
        `Для интеграции вассала поднимите его лояльность до ≥ 70 (сейчас ${Math.round(e.rel)})`,
      );
    }
  } else {
    if (e.stage > S.stage) {
      return fail(
        `Их строй (${STAGES[Math.min(e.stage, 10)][0]}) выше вашего — нельзя ассимилировать более развитый народ!`,
      );
    }
    const rPop = realmPop();
    const popMult = S.era > e.era ? 1.45 : 1.2;
    if (e.pop > rPop * popMult) {
      return fail(
        `Их народ (${fmt(e.pop)}) крупнее вашей державы (${fmt(rPop)}) — используйте «Унию» или ослабьте соседа!`,
      );
    }
    const minPres = (e.stage + 1) * 18;
    if (prestige() < minPres) {
      return fail(
        `Недостаточно престижа для ассимиляции (${Math.round(prestige())} из ${minPres})`,
      );
    }
    if (e.rel < 48) return fail("Для мирной ассимиляции нужны отношения ≥ 48");
  }

  const cd = dipCdLeft(e, "assimilate");
  if (cd > 0)
    return fail(`Переговоры об объединении доступны через ${cd} сез.`);

  const ac = assimilationCost(e);
  if (S.knowledge >= ac.kn) S.knowledge -= ac.kn;
  else if (foodUnits() + 1e-6 >= ac.food) removeFood(ac.food);
  else return fail(`Требуется ${ac.kn} 📚 знаний или ${ac.food} 🍖 пищи`);
  setDipCd(e, "assimilate");
  e.status = "assimilated";
  e.rel = 100;
  const rd = rulingDyn();
  if (rd) rd.rep = clamp(rd.rep + 4, 0, 200);
  const totalMigrants = e.joinedOnce ? 0 : Math.max(1, Math.round(e.pop * 0.3));
  e.joinedOnce = true;
  claimTerritory(e);

  if (totalMigrants > 0) {
    e.pop = Math.max(1, e.pop - totalMigrants);
    const freeRooms = Math.max(0, housingCap() - popTotal());
    // Сразу заселяем только тех, кому есть свободное жилье (не более 8 за раз)
    const immediate = Math.min(totalMigrants, Math.min(freeRooms, 8));
    const queued = totalMigrants - immediate;
    e.migrantsQueue = (e.migrantsQueue || 0) + queued;

    if (immediate > 0) {
      const migKids = immediate >= 4 ? Math.floor(immediate * 0.25) : 0;
      S.demo.a += immediate - migKids;
      S.demo.c += migKids;
      // Мягкий логарифмический шок интеграции
      const shock = Math.max(1, Math.round(Math.log2(1 + immediate)));
      S.stability = clamp(S.stability - shock, 0, 100);
    }

    let msg = `Народ <b>${esc(e.name)}</b> вливается в вашу державу.`;
    if (immediate > 0) {
      msg += ` В готовое жильё прибыло ${immediate} переселенцев (−${Math.max(1, Math.round(Math.log2(1 + immediate)))} ⚖️ адаптация).`;
    }
    if (queued > 0) {
      msg += ` Ещё <b>${queued}</b> чел. ждут постройки домов на своих землях.`;
    }
    log("world", "🤝", msg);
  }
  toast(`Соседи (${e.name}) присоединились`, "ok", "🤝");
  SFX.win();
  return;
}

function entMarryForPerson(e, target, fail) {
  if (!target || !target.alive) return fail("Персонаж не найден");
  /* Династический брак — только для своих. */
  if (typeof isPlayerControlled === "function" && !isPlayerControlled(target))
    return fail("Сватовство доступно только для своего рода");
  if (target.spouse != null) {
    return fail(
      target.id === S.rulerId
        ? "У правителя уже есть пара, а свободных взрослых детей нет"
        : `${target.name} уже в браке`,
    );
  }
  if (age(target) < 16) return fail("Для брака нужно достичь 16 лет");
  const tDyn = target.dyn != null ? target.dyn : null;
  const canNamed =
    typeof canAddNamedToDyn === "function"
      ? canAddNamedToDyn(tDyn, target.id === S.rulerId ? 2 : 0)
      : alive().length < (target.id === S.rulerId ? 28 : 26);
  if (!canNamed)
    return fail(
      "В роду достигнут предел именных (26) — выберите пару среди своих",
    );
  if (e.status === "wild")
    return fail("Сначала необходимо разведать этот народ");
  if (e.status === "war") return fail("Нельзя заключить брак во время войны");
  if (typeof canReachPeace === "function" && !canReachPeace(e))
    return fail(
      "Путь преграждён водой — постройте мост или изготовьте плот/парус",
    );
  if (e.rel < 0)
    return fail("При плохих отношениях (ниже 0) брачный союз невозможен");
  const marryCost = 12 + S.stage * 5;
  if (foodUnits() + 1e-6 < marryCost)
    return fail(`Для свадебного пира требуется ${marryCost} ед. пищи`);
  removeFood(marryCost);
  const nm = pick(target.sex === "m" ? NAMES_F : NAMES_M);
  const sp = newPerson({
    name: nm,
    sex: target.sex === "m" ? "f" : "m",
    age: clamp(age(target) - 2 + irnd(6), 18, 36),
    sk: { lore: 30 + irnd(30) },
    traits: ["kind"],
    dyn: target.dyn,
  });
  sp.spouse = target.id;
  target.spouse = sp.id;
  e.marriedInto = true;
  e.rel = clamp(e.rel + 20, -100, 100);
  log(
    "rod",
    "💞",
    `Династический брак: <b>${esc(target.name)}</b> и <b>${esc(nm)}</b> из земель «${esc(e.name)}» (+20 к отн.).`,
  );
  SFX.birth();
  return true;
}

function entMarry(e, r, fail) {
  let target = r;
  if (target && target.spouse != null) {
    const freeKid = kidsOf(target.id)
      .filter((k) => age(k) >= 16 && k.spouse == null)
      .sort((a, b) => age(b) - age(a))[0];
    if (freeKid) target = freeKid;
  }
  return entMarryForPerson(e, target, fail);
}

function entLead(e, r, fail) {
  if (
    ["wild", "conquered", "assimilated", "vassal", "union"].includes(e.status)
  )
    return fail("Возглавить поход можно только в войне с противником");
  if (!r || !r.alive) return fail("Нет правителя, чтобы возглавить поход");
  // Правитель/регент физически может находиться только на одном фронте
  S.world.ents.forEach((x) => {
    x.leads = false;
  });
  if (age(r) < 16) {
    const regent = S.regentId != null ? byId(S.regentId) : null;
    if (!regent || !regent.alive)
      return fail("Малолетний правитель не может вести войско без регента");
    e.leads = true;
    log(
      "war",
      "👑",
      `Регент <b>${esc(regent.name)}</b> лично возглавляет войска в землях <b>${esc(e.name)}</b>.`,
    );
    return;
  }
  e.leads = true;
  log(
    "war",
    "👑",
    `${esc(r ? r.name : "Правитель")} лично возглавляет поход в землях <b>${esc(e.name)}</b>.`,
  );
  return;
}

function entUnlead(e, r, fail) {
  e.leads = false;
  return;
}

function entUnion(e, r, fail) {
  if (["assimilated", "conquered", "vassal", "union"].includes(e.status))
    return fail("Этот народ уже в составе вашей державы или унии");
  if (e.status !== "ally")
    return fail("Для создания Унии сначала нужен Союз (🕊️)");
  if (typeof canReachPeace === "function" && !canReachPeace(e))
    return fail(
      "Путь преграждён водой — постройте мост или изготовьте плот/парус",
    );
  if (e.rel < 80)
    return fail("Для Унии нужны отношения ≥ 80 (торгуйте и заключите брак)");
  if (!e.marriedInto)
    return fail("Уния требует династического брака с этим народом (💞)");
  if (e.stage > S.stage)
    return fail("Нельзя заключить унию с державой более высокого строя");
  const cd = dipCdLeft(e, "union");
  if (cd > 0) return fail(`Переговоры об унии доступны через ${cd} сез.`);

  const vr = vassalReq(e);
  const ac = assimilationCost(e);
  const presNeed = vr.need;
  const presCost = vr.cost;
  const knCost = ac.kn;
  const fCost = Math.round(ac.food * 0.5);

  if (prestige() < presNeed) {
    return fail(
      `Недостаточно престижа для Унии (${Math.round(prestige())} из ${presNeed})`,
    );
  }
  if (S.knowledge < knCost || foodUnits() + 1e-6 < fCost) {
    return fail(
      `Для договора об Унии требуется ${knCost} 📚 знаний и ${fCost} 🍖 пищи`,
    );
  }

  S.prestigeSpent = (S.prestigeSpent || 0) + presCost;
  S.knowledge -= knCost;
  removeFood(fCost);
  e.status = "union";
  setDipCd(e, "union");
  log(
    "world",
    "🤝",
    `<b>${esc(S.setName)}</b> и <b>${esc(e.name)}</b> заключили равноправную <b>Династическую унию</b> (−${presCost} ⚜️, −${knCost} 📚, −${fCost} 🍖).`,
  );
  toast(`Создана Уния: ${e.name}`, "ok", "🤝");
  SFX.win();
  return;
}

function entUnunion(e, r, fail) {
  if (e.status !== "union") return fail("Вы не состоите в унии с этим народом");
  e.status = "ally";
  e.rel = clamp(e.rel - 30, -100, 100);
  S.stability = clamp(S.stability - 5, 0, 100);
  if (typeof addInfamy === "function") addInfamy(10);
  setDipCd(e, "union");
  if (S.proclaimReady && submitted().length < S.world.ents.length) {
    S.proclaimReady = false;
    S.pendingProclaim = false;
  }
  log(
    "world",
    "💔",
    `Династическая уния с народом <b>${esc(e.name)}</b> расторгнута (−30 отн., −5 ⚖️).`,
  );
  SFX.click();
  return;
}

function entSubvert(e, r, fail) {
  if (e.status === "wild")
    return fail("Сначала необходимо разведать этот народ");
  if (["conquered", "assimilated", "vassal", "union"].includes(e.status))
    return fail("Нельзя вести интриги против подчинённых и партнёров");
  if (e.status === "ally")
    return fail(
      "Нельзя вести интриги против союзника — сначала расторгните союз",
    );
  const cd = dipCdLeft(e, "subvert");
  if (cd > 0) return fail(`Новую интригу можно подготовить через ${cd} сез.`);

  const knCost = 20 + S.stage * 15;
  const fCost = 25 + S.stage * 15;
  if (S.knowledge < knCost || foodUnits() + 1e-6 < fCost) {
    return fail(
      `Для подкупа недовольных требуется ${knCost} 📚 знаний и ${fCost} 🍖 пищи`,
    );
  }

  S.knowledge -= knCost;
  removeFood(fCost);
  setDipCd(e, "subvert", 20);

  const dipL = r && r.alive ? lvl(r, "dip") + lvl(r, "rule") * 0.5 : 0;
  const pWin = clamp(
    0.45 + dipL * 0.03 - ((e.stability || 50) - 50) * 0.005,
    0.2,
    0.85,
  );

  if (chance(pWin)) {
    e.stability = clamp((e.stability || 50) - 25, 0, 100);
    e.warriors = Math.max(1, Math.round((e.warriors || 1) * 0.72));
    e.mil = Math.max(1, e.mil * 0.72);
    e.rel = clamp(e.rel - 20, -100, 100);

    let splitDone = false;
    if (
      e.pop >= 24 &&
      e.stability < 35 &&
      S.world.ents.length < 12 &&
      typeof genEntity === "function"
    ) {
      const splinter = genEntity(e.stage, 2, irnd(6), 6, false);
      if (splinter) {
        const takePop = Math.max(6, Math.round(e.pop * 0.3));
        e.pop = Math.max(6, e.pop - takePop);
        splinter.pop = takePop;
        splinter.food = takePop * 5;
        splinter.warriors = Math.max(1, Math.round(takePop * 0.12));
        splinter.mil =
          splinter.warriors *
          (1 + splinter.era * 0.16) *
          (typeof aiWeapon === "function" ? aiWeapon(splinter.era) : 1.5);
        splinter.status = "scouted";
        splinter.rel = 15;
        S.world.ents.push(splinter);
        splitDone = true;
        log(
          "world",
          "🔥",
          `<b class="ok">Раскол в землях соседа!</b> Внутренняя смута отколола от <b>${esc(e.name)}</b> новый народ — <b>${esc(splinter.name)}</b> (${fmt(takePop)} душ)!`,
        );
        toast(`Раскол: отделились ${splinter.name}!`, "ok", "🔥");
      }
    }
    if (!splitDone) {
      log(
        "world",
        "🗡️",
        `Интрига удалась: в землях <b>${esc(e.name)}</b> вспыхнула смута (−25 ⚖️, войско ослабло на 28%).`,
      );
      toast(`Смута у соседа: ${e.name}`, "ok", "🗡️");
    }
    SFX.win();
  } else {
    e.rel = -100;
    if (e.status !== "war") {
      e.status = "war";
      e.defeatWarned = false;
      S.warScore[e.id] = 0;
    }
    log(
      "war",
      "⚔️",
      `<b class="bad">Заговор раскрыт!</b> Народ <b>${esc(e.name)}</b> поймал ваших лазутчиков и объявил вам войну!`,
    );
    toast(`Заговор раскрыт: война с ${e.name}!`, "bad", "⚔️");
    SFX.war();
  }
  return;
}

const giftCoinCostOf = (e) =>
  Math.max(
    8,
    Math.round(
      (typeof giftCostFor === "function" ? giftCostFor(e) : giftCostOf(e)) *
        0.8,
    ),
  );

function entGiftCoin(e, r, fail) {
  if (!has("coin")) return fail("Требуется технология «Монета»");
  if (e.status === "wild")
    return fail("Сначала необходимо разведать этот народ");
  if (e.status === "war") return fail("Нельзя отправлять дары во время войны");
  const cd = dipCdLeft(e, "gift");
  if (cd > 0) return fail(`Дары можно отправлять раз в год (через ${cd} сез.)`);
  const isSub = ["vassal", "conquered"].includes(e.status);
  const relCap = isSub ? 75 : 35;
  if (e.rel >= relCap) {
    return fail(
      isSub
        ? "Лояльность подчинённого уже высока (≥ 75)"
        : "Дарами нельзя поднять отношения выше +35 — дальше сближайтесь торговлей и браком",
    );
  }
  const c = giftCoinCostOf(e);
  if (stock("coins") + 1e-6 < c)
    return fail(`Для дара требуется ${c} 🪙 монет`);
  addRes("coins", -c);
  setDipCd(e, "gift");
  e.lastPacifyTick = S.tick;
  const gInfo =
    typeof aiGiftDelta === "function"
      ? aiGiftDelta(e, true, r)
      : {
          delta:
            8 +
            (r && r.alive ? Math.round(lvl(r, "dip") * 0.35) : 0) +
            (r && r.alive && r.traits.includes("charming") ? 3 : 0),
          note: "",
        };
  e.rel = clamp(Math.min(relCap, e.rel + gInfo.delta), -100, 100);
  log(
    "world",
    "🪙",
    `Золотые дары отправлены соседям (${esc(e.name)}, −${c} 🪙, отн.: ${Math.round(e.rel)}${gInfo.note ? ` — ${gInfo.note}` : ""}).`,
  );
  return;
}

const ENT_ACTION_HANDLERS = {
  scout: entScout,
  gift: entGift,
  giftCoin: entGiftCoin,
  trade: entTrade,
  untrade: entUntrade,
  ally: entAlly,
  vassal: entVassal,
  raid: entRaid,
  unally: entUnally,
  war: entWar,
  peace: entPeace,
  assimilate: entAssimilate,
  marry: entMarry,
  lead: entLead,
  unlead: entUnlead,
  union: entUnion,
  ununion: entUnunion,
  subvert: entSubvert,
};

function entAction(id, act) {
  const e = S.world.ents.find((x) => x.id === id);
  if (!e) return;
  const r = ruler(),
    fail = (m) => {
      toast(m, "warn");
      SFX.error();
      return false;
    };
  const h = ENT_ACTION_HANDLERS[act];
  if (h) {
    if (h(e, r, fail) === false) return;
  }
  markAll();
  renderAll();
}

/* ============================ ДИПЛОМАТИЯ: требования для вассализации (перенесено из util.js) ============================ */
function vassalReq(e) {
  const amb =
    e && e.personality && e.personality.ambition != null
      ? e.personality.ambition
      : 0.5;
  const myPop =
    S && typeof realmPop === "function" ? Math.max(10, realmPop()) : 10;
  const myMil =
    S && typeof militaryPower === "function" ? Math.max(1, militaryPower()) : 1;

  // Базовый престиж от строя и амбиций
  const baseStage = (e.stage + 1) * 20 + amb * 15;
  // Коэффициент размера: если сосед многочисленнее нас, престижа нужно в разы больше
  const popRatio = Math.max(0.5, (e.pop || 10) / myPop);
  // Коэффициент военной угрозы
  const milRatio = Math.max(0.5, (e.mil || 1) / myMil);

  const need = Math.round(
    (baseStage + popRatio * 25 + milRatio * 20) * (0.8 + amb * 0.4),
  );
  const cost = Math.max(6, Math.round(need * 0.3));
  const minMil = (e.mil || 1) * 1.25;
  const minPresForForce = Math.round(need * 0.6);
  return { need, cost, minMil, minPresForForce };
}

/* === ПЕРЕНЕСЕНО из neighbors.js === */
function toggleAmbassador(id) {
  if (!S) return false;
  if (typeof ensureAutoCfg === "function") ensureAutoCfg(S);
  const arr = S.autoCfg.ambassadors;
  const idx = arr.indexOf(id);
  if (idx >= 0) {
    arr.splice(idx, 1);
    return false;
  }
  arr.push(id);
  return true;
}

export {
  assimilationCost, canAcceptPeace, dipCdLeft, entAction, entGiftCoin, entMarryForPerson,
  entRaid, entSubvert, entUnion, entUnunion, giftCoinCostOf, setDipCd,
  toggleAmbassador, vassalReq,
};
