"use strict";
import {
  JOBS, RES, SKILLS,
} from "./data.js";
import {
  S, addRes, alive, foodUnits, removeFood, stock,
} from "./state.js";
import {
  clamp,
} from "./core/calc.js";
import {
  esc,
} from "./core/format.js";
import {
  chance, pick,
} from "./core/rng.js";
import {
  bcount, has, knMult, log, namedWorkers, rulingDyn, workersOf,
} from "./util.js";
import {
  SFX,
} from "./audio.js";
import {
  T,
} from "./map.js";
import {
  completeBuildHead,
} from "./economy/index.js";
import {
  addEventPressure, clearEventPressure, eraFoodCost, eraScale, eraXpGain, registerEvents,
} from "./events.js";
import {
  D,
} from "./ui.js";


const EVENTS_ERA5 = [
  {
    id: "siege_gunpowder_trials",
    era: { min: 5, max: 7 },
    w: 5,
    cd: 44,
    cond: () => has("siege") || has("gunpowder") || has("musket_t"),
    title: "Испытание осадных машин и пороха",
    icon: "💥",
    wiki: "mechanics:war",
    prep: (v) => {
      v.usePowder = has("gunpowder") && stock("powder") >= 2;
      v.matCost = 3 + S.stage;
      v.wCost = eraScale(2);
      v.wFort = eraScale(3);
      v.knGain = Math.round(18 * knMult());
      v.knSafe = Math.round(8 * knMult());
    },
    text: () =>
      "Инженеры и стратеги выкатили на полигон новое орудие и расчёты огненного боя. Испытания потребуют металла или пороха, но сулят серьёзный прорыв.",
    ch: [
      {
        t: "Провести боевые стрельбы на полигоне",
        h: (v) => {
          const usePow = v.usePowder != null ? v.usePowder : has("gunpowder");
          const mc = v.matCost != null ? v.matCost : 3 + S.stage;
          const wc = v.wCost != null ? v.wCost : eraScale(2);
          const mKey = usePow ? "powder" : "iron";
          if (stock(mKey) < mc || stock("wood") < wc)
            return `Нужно ${mc} ${RES[mKey][1]} и ${wc} 🌲 дерева`;
          const atWar =
            S.world &&
            Array.isArray(S.world.ents) &&
            S.world.ents.some((e) => e.status === "war");
          return `−${mc} ${RES[mKey][1]}, −${wc} 🌲 · опыт воинам/инженерам${atWar ? ", +14 к счёту текущих войн" : ""}`;
        },
        disabled: (v) => {
          const usePow = v.usePowder != null ? v.usePowder : has("gunpowder");
          const mc = v.matCost != null ? v.matCost : 3 + S.stage;
          const wc = v.wCost != null ? v.wCost : eraScale(2);
          const mKey = usePow ? "powder" : "iron";
          return stock(mKey) < mc || stock("wood") < wc;
        },
        fx: (v) => {
          const usePow = v.usePowder != null ? v.usePowder : has("gunpowder");
          const mc = v.matCost != null ? v.matCost : 3 + S.stage;
          const wc = v.wCost != null ? v.wCost : eraScale(2);
          const mKey = usePow ? "powder" : "iron";
          if (stock(mKey) < mc || stock("wood") < wc) return;
          addRes(mKey, -mc);
          addRes("wood", -wc);
          const xp = eraXpGain(18);
          alive()
            .filter(
              (p) =>
                p.id !== S.rulerId && ["warrior", "engineer"].includes(p.job),
            )
            .forEach((p) => {
              let sk = JOBS[p.job].sk;
              while (SKILLS[sk] && SKILLS[sk][2] && p.sk[SKILLS[sk][2]] != null)
                sk = SKILLS[sk][2];
              p.sk[sk] = (p.sk[sk] || 0) + xp;
            });
          let warMoved = false;
          if (S.world && Array.isArray(S.world.ents)) {
            S.world.ents.forEach((w) => {
              if (w.status === "war") {
                S.warScore[w.id] = Math.min(99, (S.warScore[w.id] || 0) + 14);
                warMoved = true;
              }
            });
          }
          let hurtNote = "";
          const hasSpecs =
            workersOf("scientist").count + workersOf("engineer").count > 0;
          if (!hasSpecs && chance(0.3)) {
            const wPool = namedWorkers("warrior");
            if (wPool.length) {
              const wv = pick(wPool);
              wv.health = Math.max(15, wv.health - 15);
              hurtNote = ` При отдаче задело бойца (${esc(wv.name)}, −15 ❤️).`;
            }
          }
          log(
            "war",
            "💥",
            `Боевые испытания прошли грозно${warMoved ? " — передовые отряды получили перевес (+14 к счёту войны)" : ""}.${hurtNote}`,
          );
          SFX.war();
          D.world = 1;
        },
      },
      {
        t: "Укрепить башни и стропила строек",
        h: (v) => {
          const mc = v.matCost != null ? v.matCost : 3 + S.stage;
          const wf = v.wFort != null ? v.wFort : eraScale(3);
          const kn = v.knGain != null ? v.knGain : Math.round(18 * knMult());
          if (stock("iron") < mc || stock("wood") < wf)
            return `Нужно ${mc} ⛓️ железа и ${wf} 🌲 дерева`;
          return `−${mc} ⛓️, −${wf} 🌲 · починит стены, +${kn} 📚${S.queue.length ? ", ускорит стройку (−5 сез.)" : ""}`;
        },
        disabled: (v) =>
          stock("iron") < (v.matCost != null ? v.matCost : 3 + S.stage) ||
          stock("wood") < (v.wFort != null ? v.wFort : eraScale(3)),
        fx: (v) => {
          const mc = v.matCost != null ? v.matCost : 3 + S.stage;
          const wf = v.wFort != null ? v.wFort : eraScale(3);
          if (stock("iron") < mc || stock("wood") < wf) return;
          addRes("iron", -mc);
          addRes("wood", -wf);
          if (bcount("walls") > 0 && S.bldCond) S.bldCond.walls = 100;
          if (S.queue && S.queue.length > 0) {
            S.queue[0].left -= 5;
            if (S.queue[0].left <= 0 && typeof completeBuildHead === "function")
              completeBuildHead();
          }
          const kn = v.knGain != null ? v.knGain : Math.round(18 * knMult());
          S.knowledge += kn;
          log(
            "people",
            "🧱",
            `Осадные лебёдки и расчёты усилили стены и ускорили работы (+${kn} 📚).`,
          );
          SFX.craft();
          D.build = 1;
        },
      },
      {
        t: "Ограничиться чертежами и расчётами",
        h: (v) =>
          `Без затрат · +${v.knSafe != null ? v.knSafe : Math.round(8 * knMult())} 📚, +2 ⚖️`,
        fx: (v) => {
          const kn = v.knSafe != null ? v.knSafe : Math.round(8 * knMult());
          S.knowledge += kn;
          S.stability = clamp(S.stability + 2, 0, 100);
          log(
            "tech",
            "📐",
            `Полигон не запускали, зато расчёты легли в архив (+${kn} 📚, +2 ⚖️).`,
          );
        },
      },
    ],
  },
  {
    id: "printing_pamphlets",
    era: { min: 5, max: 8 },
    w: 5,
    cd: 42,
    cond: () => has("paper_t") || has("printing") || bcount("uni") > 0,
    title: "Печатные листовки и вольные диспуты",
    icon: "📜",
    wiki: "mechanics:knowledge",
    prep: (v) => {
      v.pFree = 4 + S.stage * 2;
      v.pState = 3 + S.stage;
      v.cFree = has("coin") ? 15 + S.stage * 5 : 0;
      v.cBan = has("coin") ? 10 + S.stage * 4 : 0;
      v.fBan = eraFoodCost(6);
      v.knFree = Math.round((45 + S.era * 16) * knMult());
      v.knState = Math.round((16 + S.era * 6) * knMult());
    },
    text: () =>
      "Дешёвая бумага и переписчики ускорили обмен мыслями: вместе с трактатами по городу разошлись колкие листовки о податях и знати.",
    ch: [
      {
        t: "Поощрить свободную печать и диспуты",
        h: (v) => {
          const pf = v.pFree != null ? v.pFree : 4 + S.stage * 2;
          const cf =
            v.cFree != null ? v.cFree : has("coin") ? 15 + S.stage * 5 : 0;
          const kn =
            v.knFree != null
              ? v.knFree
              : Math.round((45 + S.era * 16) * knMult());
          if (stock("paper") < pf || (cf > 0 && stock("coins") + 1e-6 < cf))
            return `Нужно ${pf} 📜 бумаги${cf > 0 ? ` и ${cf} 🪙` : ""}`;
          const bkNote = stock("book") < 10 ? ", +1–2 📖 книги" : "";
          return `−${pf} 📜${cf > 0 ? `, −${cf} 🪙` : ""} · +${kn} 📚${bkNote}, опыт учёным, −4 ⚖️`;
        },
        disabled: (v) => {
          const pf = v.pFree != null ? v.pFree : 4 + S.stage * 2;
          const cf =
            v.cFree != null ? v.cFree : has("coin") ? 15 + S.stage * 5 : 0;
          return stock("paper") < pf || (cf > 0 && stock("coins") + 1e-6 < cf);
        },
        fx: (v) => {
          const pf = v.pFree != null ? v.pFree : 4 + S.stage * 2;
          const cf =
            v.cFree != null ? v.cFree : has("coin") ? 15 + S.stage * 5 : 0;
          if (stock("paper") < pf || (cf > 0 && stock("coins") + 1e-6 < cf))
            return;
          addRes("paper", -pf);
          if (cf > 0) addRes("coins", -cf);
          const kn =
            v.knFree != null
              ? v.knFree
              : Math.round((45 + S.era * 16) * knMult());
          S.knowledge += kn;
          const room = Math.max(0, 10 - Math.floor(stock("book")));
          const addB = Math.min(room, has("printing") ? 2 : 1);
          if (addB > 0) addRes("book", addB);
          const xp = eraXpGain(16);
          namedWorkers("scientist").forEach((p) => {
            p.sk.sci = (p.sk.sci || 0) + xp;
          });
          S.stability = clamp(S.stability - 4, 0, 100);
          log(
            "tech",
            "📖",
            `Вольные споры зажгли умы (+${kn} 📚${addB > 0 ? `, +${addB} 📖` : ""}), но тревожат власть (−4 ⚖️).`,
          );
          SFX.tech();
        },
      },
      {
        t: "Печатать казённые своды и хроники",
        h: (v) => {
          const ps = v.pState != null ? v.pState : 3 + S.stage;
          const kn =
            v.knState != null
              ? v.knState
              : Math.round((16 + S.era * 6) * knMult());
          return stock("paper") >= ps
            ? `−${ps} 📜 бумаги · +5 ⚖️, +5 реп. рода, +${kn} 📚, гасит ропот`
            : `Не хватает бумаги (нужно ${ps} 📜)`;
        },
        disabled: (v) =>
          stock("paper") < (v.pState != null ? v.pState : 3 + S.stage),
        fx: (v) => {
          const ps = v.pState != null ? v.pState : 3 + S.stage;
          if (stock("paper") < ps) return;
          addRes("paper", -ps);
          const kn =
            v.knState != null
              ? v.knState
              : Math.round((16 + S.era * 6) * knMult());
          S.knowledge += kn;
          S.stability = clamp(S.stability + 5, 0, 100);
          const rd = rulingDyn();
          if (rd) rd.rep = clamp(rd.rep + 5, 0, 200);
          if (typeof clearEventPressure === "function")
            clearEventPressure("grumble");
          log(
            "rod",
            "📜",
            `Единые хроники и указы укрепили порядок (+5 ⚖️, +5 реп., +${kn} 📚).`,
          );
          SFX.win();
          D.rod = 1;
        },
      },
      {
        t: "Изъять листовки и закрыть лавки",
        h: (v) => {
          const cb =
            v.cBan != null ? v.cBan : has("coin") ? 10 + S.stage * 4 : 0;
          const fb = v.fBan != null ? v.fBan : eraFoodCost(6);
          if (cb > 0 ? stock("coins") + 1e-6 < cb : foodUnits() + 1e-6 < fb)
            return `Нужно ${cb > 0 ? `${cb} 🪙` : `${fb} ед. пищи`}`;
          return `−${cb > 0 ? `${cb} 🪙` : `${fb} пищи`} · +2 ⚖️ сейчас, но риск скрытого ропота`;
        },
        disabled: (v) => {
          const cb =
            v.cBan != null ? v.cBan : has("coin") ? 10 + S.stage * 4 : 0;
          const fb = v.fBan != null ? v.fBan : eraFoodCost(6);
          return cb > 0 ? stock("coins") + 1e-6 < cb : foodUnits() + 1e-6 < fb;
        },
        fx: (v) => {
          const cb =
            v.cBan != null ? v.cBan : has("coin") ? 10 + S.stage * 4 : 0;
          const fb = v.fBan != null ? v.fBan : eraFoodCost(6);
          if (cb > 0) {
            if (stock("coins") + 1e-6 < cb) return;
            addRes("coins", -cb);
          } else {
            if (foodUnits() + 1e-6 < fb) return;
            removeFood(fb);
          }
          S.stability = clamp(S.stability + 2, 0, 100);
          if (typeof addEventPressure === "function") {
            addEventPressure("grumble", {
              mult: 1.5,
              add: 3,
              ticks: 24,
              src: "censorship",
            });
          }
          log(
            "rod",
            "🔒",
            "Листовки изъяты, но втайне недовольство продолжает тлеть.",
          );
        },
      },
    ],
  },
  {
    id: "feudal_charter",
    era: { min: 5, max: 7 },
    w: 5,
    cd: 46,
    cond: () => has("feudalism") || bcount("palace") > 0,
    title: "Хартия поместий и рыцарского призыва",
    icon: "🏰",
    wiki: "mechanics:dynasty",
    prep: (v) => {
      v.cCharter = has("coin") ? 15 + S.stage * 5 : 0;
      v.fCharter = eraFoodCost(8);
      v.cCrown = 25 + S.stage * 10;
      v.gGain = eraScale(6);
    },
    text: () =>
      "Знатные роды добиваются закрепления наследных наделов в обмен на тяжёлую воинскую службу, а податные просят защиты от новых поборов.",
    ch: [
      {
        t: "Дать родам грамоту за воинскую службу",
        h: (v) => {
          const cc =
            v.cCharter != null
              ? v.cCharter
              : has("coin")
                ? 15 + S.stage * 5
                : 0;
          const fc = v.fCharter != null ? v.fCharter : eraFoodCost(8);
          if (cc > 0 ? stock("coins") + 1e-6 < cc : foodUnits() + 1e-6 < fc)
            return `Нужно ${cc > 0 ? `${cc} 🪙` : `${fc} ед. пищи`}`;
          const armNote = stock("armor") < 10 ? ", +1 🛡️ доспех" : "";
          return `−${cc > 0 ? `${cc} 🪙` : `${fc} пищи`} · +12 отн. родов, опыт воинам${armNote}, −3 ⚖️`;
        },
        disabled: (v) => {
          const cc =
            v.cCharter != null
              ? v.cCharter
              : has("coin")
                ? 15 + S.stage * 5
                : 0;
          const fc = v.fCharter != null ? v.fCharter : eraFoodCost(8);
          return cc > 0 ? stock("coins") + 1e-6 < cc : foodUnits() + 1e-6 < fc;
        },
        fx: (v) => {
          const cc =
            v.cCharter != null
              ? v.cCharter
              : has("coin")
                ? 15 + S.stage * 5
                : 0;
          const fc = v.fCharter != null ? v.fCharter : eraFoodCost(8);
          if (cc > 0) {
            if (stock("coins") + 1e-6 < cc) return;
            addRes("coins", -cc);
          } else {
            if (foodUnits() + 1e-6 < fc) return;
            removeFood(fc);
          }
          const rd = rulingDyn();
          const rdId = rd ? rd.id : null;
          if (Array.isArray(S.dyn)) {
            S.dyn.forEach((d) => {
              if (d && d.alive !== false && d.id !== rdId)
                d.relToRuler = clamp((d.relToRuler || 0) + 12, -100, 100);
            });
          }
          let gotA = false;
          if (stock("armor") < 10) {
            addRes("armor", 1);
            gotA = true;
          }
          const xp = eraXpGain(16);
          namedWorkers("warrior").forEach((p) => {
            let sk = "war";
            while (SKILLS[sk] && SKILLS[sk][2] && p.sk[SKILLS[sk][2]] != null)
              sk = SKILLS[sk][2];
            p.sk[sk] = (p.sk[sk] || 0) + xp;
          });
          S.stability = clamp(S.stability - 3, 0, 100);
          log(
            "rod",
            "🏰",
            `Роды принесли присягу в обмен на наделы (+12 отн. родов${gotA ? ", +1 🛡️ доспех" : ""}, −3 ⚖️).`,
          );
          SFX.win();
          D.rod = 1;
        },
      },
      {
        t: "Выкупить службу монетой в пользу короны",
        cond: () => has("coin"),
        h: (v) => {
          const cw = v.cCrown != null ? v.cCrown : 25 + S.stage * 10;
          return stock("coins") + 1e-6 >= cw
            ? `−${cw} 🪙 · +6 ⚖️, +10 реп. рода, снижает долг престижа`
            : `Не хватает монет (нужно ${cw} 🪙)`;
        },
        disabled: (v) =>
          stock("coins") + 1e-6 <
          (v.cCrown != null ? v.cCrown : 25 + S.stage * 10),
        fx: (v) => {
          const cw = v.cCrown != null ? v.cCrown : 25 + S.stage * 10;
          if (stock("coins") + 1e-6 < cw) return;
          addRes("coins", -cw);
          S.stability = clamp(S.stability + 6, 0, 100);
          const rd = rulingDyn();
          if (rd) rd.rep = clamp(rd.rep + 10, 0, 200);
          if (S.prestigeSpent > 0)
            S.prestigeSpent = Math.max(0, S.prestigeSpent - (12 + S.stage * 4));
          log(
            "rod",
            "👑",
            "Корона выкупила права на спорные наделы и укрепила авторитет (+6 ⚖️, +10 реп.).",
          );
          SFX.win();
          D.rod = 1;
        },
      },
      {
        t: "Оградить податных от лишних поборов",
        h: (v) =>
          `Без затрат · +6 ⚖️, +${v.gGain != null ? v.gGain : eraScale(6)} 🌾 зерна, но −8 отн. родов`,
        fx: (v) => {
          const gg = v.gGain != null ? v.gGain : eraScale(6);
          S.stability = clamp(S.stability + 6, 0, 100);
          addRes("grain", gg);
          const rd = rulingDyn();
          const rdId = rd ? rd.id : null;
          if (Array.isArray(S.dyn)) {
            S.dyn.forEach((d) => {
              if (d && d.alive !== false && d.id !== rdId)
                d.relToRuler = clamp((d.relToRuler || 0) - 8, -100, 100);
            });
          }
          log(
            "people",
            "🌾",
            `Податные дворы защищены законом (+6 ⚖️, +${gg} 🌾), но знать ропщет (−8 отн. родов).`,
          );
          D.rod = 1;
        },
      },
    ],
  },
  {
    id: "banking_guild_credit",
    era: { min: 6, max: 9 },
    w: 5,
    cd: 44,
    cond: () => has("banking") || (has("coin") && S.era >= 6),
    title: "Купеческий банк и векселя",
    icon: "🪙",
    wiki: "resources:coins",
    prep: (v) => {
      v.cInvest = 35 + S.stage * 15;
      v.cLoan = 20 + S.stage * 8;
      v.cTax = 30 + S.stage * 12;
      v.knGain = Math.round((28 + S.era * 10) * knMult());
    },
    text: () =>
      "Крупные меняльные дома предлагают выпустить общие торговые векселя и выдать ссуды цехам — если казна поддержит первый оборот.",
    ch: [
      {
        t: "Вложиться в торговые векселя",
        h: (v) => {
          const ci = v.cInvest != null ? v.cInvest : 35 + S.stage * 15;
          const kn =
            v.knGain != null
              ? v.knGain
              : Math.round((28 + S.era * 10) * knMult());
          return stock("coins") + 1e-6 >= ci
            ? `−${ci} 🪙 · сброс оборота Рынка, +${kn} 📚, +12 к отн. торговцев, +6 реп.`
            : `Не хватает монет (нужно ${ci} 🪙)`;
        },
        disabled: (v) =>
          stock("coins") + 1e-6 <
          (v.cInvest != null ? v.cInvest : 35 + S.stage * 15),
        fx: (v) => {
          const ci = v.cInvest != null ? v.cInvest : 35 + S.stage * 15;
          if (stock("coins") + 1e-6 < ci) return;
          addRes("coins", -ci);
          S.marketUsed = 0;
          const kn =
            v.knGain != null
              ? v.knGain
              : Math.round((28 + S.era * 10) * knMult());
          S.knowledge += kn;
          const rd = rulingDyn();
          if (rd) rd.rep = clamp(rd.rep + 6, 0, 200);
          S.world.ents.forEach((e) => {
            if (["trade", "ally", "union"].includes(e.status))
              e.rel = clamp(e.rel + 12, -100, 100);
          });
          log(
            "world",
            "🪙",
            `Вексельный оборот открыл новые торговые линии (лимит Рынка обновлён, +${kn} 📚, +6 реп.).`,
          );
          SFX.win();
          D.world = 1;
          D.rod = 1;
        },
      },
      {
        t: "Открыть ссуду цехам и мастерским",
        h: (v) => {
          const cl = v.cLoan != null ? v.cLoan : 20 + S.stage * 8;
          return stock("coins") + 1e-6 >= cl
            ? `−${cl} 🪙 · чинит мастерские/кузницы/фабрики до 100%, опыт мастерам, +3 ⚖️`
            : `Не хватает монет (нужно ${cl} 🪙)`;
        },
        disabled: (v) =>
          stock("coins") + 1e-6 <
          (v.cLoan != null ? v.cLoan : 20 + S.stage * 8),
        fx: (v) => {
          const cl = v.cLoan != null ? v.cLoan : 20 + S.stage * 8;
          if (stock("coins") + 1e-6 < cl) return;
          addRes("coins", -cl);
          if (!S.bldCond) S.bldCond = {};
          ["workshop", "forge", "factory", "power"].forEach((bid) => {
            if (bcount(bid) > 0) S.bldCond[bid] = 100;
          });
          const xp = eraXpGain(18);
          alive()
            .filter(
              (p) =>
                p.id !== S.rulerId &&
                ["craft", "smelter", "engineer"].includes(p.job),
            )
            .forEach((p) => {
              let sk = JOBS[p.job].sk;
              while (SKILLS[sk] && SKILLS[sk][2] && p.sk[SKILLS[sk][2]] != null)
                sk = SKILLS[sk][2];
              p.sk[sk] = (p.sk[sk] || 0) + xp;
            });
          S.stability = clamp(S.stability + 3, 0, 100);
          log(
            "people",
            "🛠️",
            "Льготные ссуды позволили обновить цеха и станки (+3 ⚖️).",
          );
          SFX.craft();
          D.build = 1;
        },
      },
      {
        t: "Обложить чрезвычайным сбором",
        h: (v) => {
          const ct = v.cTax != null ? v.cTax : 30 + S.stage * 12;
          return `+${ct} 🪙, но −5 ⚖️ и −10 к отн. торговых соседей`;
        },
        fx: (v) => {
          const ct = v.cTax != null ? v.cTax : 30 + S.stage * 12;
          addRes("coins", ct);
          S.stability = clamp(S.stability - 5, 0, 100);
          S.world.ents.forEach((e) => {
            if (e.status === "trade") e.rel = clamp(e.rel - 10, -100, 100);
          });
          log(
            "world",
            "🪙",
            `Чрезвычайный сбор пополнил казну (+${ct} 🪙), но отпугнул купцов (−5 ⚖️).`,
          );
          D.world = 1;
        },
      },
    ],
  },
  {
    id: "ocean_expedition",
    era: { min: 6, max: 8 },
    w: 4,
    cd: 48,
    cond: () => has("ocean") && T && T.water,
    title: "Кругосветное плавание",
    icon: "🧭",
    wiki: "mechanics:exploration",
    prep: (v) => {
      v.fFlag = eraFoodCost(10);
      v.fCargo = eraFoodCost(8);
      v.useSail = stock("sail") >= 1;
      v.cFlag = has("coin") ? 25 + S.stage * 8 : 0;
      v.clCost = 4 + S.stage * 2;
      v.wGuard = eraScale(4);
      v.knFlag = Math.round((55 + S.era * 18) * knMult());
      v.coinCargo = 40 + S.stage * 14;
      v.chemGain = 6 + S.stage * 3;
    },
    text: () =>
      "Океанские корабли готовы пересечь дальние моря. Адмиралы и учёные просят благословения на великую экспедицию.",
    ch: [
      {
        t: "Снарядить флагман с картографами",
        h: (v) => {
          const ff = v.fFlag != null ? v.fFlag : eraFoodCost(10);
          const cf =
            v.cFlag != null ? v.cFlag : has("coin") ? 25 + S.stage * 8 : 0;
          const kn =
            v.knFlag != null
              ? v.knFlag
              : Math.round((55 + S.era * 18) * knMult());
          const hasRig = stock("sail") >= 1 || stock("cloth") >= 4;
          if (
            foodUnits() + 1e-6 < ff ||
            !hasRig ||
            (cf > 0 && stock("coins") + 1e-6 < cf)
          ) {
            return `Нужно ${ff} пищи, 1 ⛵ (или 4 🧵)${cf > 0 ? `, ${cf} 🪙` : ""}`;
          }
          return `−${ff} пищи, −${stock("sail") >= 1 ? "1 ⛵" : "4 🧵"}${cf > 0 ? `, −${cf} 🪙` : ""} · раскроет всех ❔ соседей, +${kn} 📚, +8 реп.`;
        },
        disabled: (v) => {
          const ff = v.fFlag != null ? v.fFlag : eraFoodCost(10);
          const cf =
            v.cFlag != null ? v.cFlag : has("coin") ? 25 + S.stage * 8 : 0;
          const hasRig = stock("sail") >= 1 || stock("cloth") >= 4;
          return (
            foodUnits() + 1e-6 < ff ||
            !hasRig ||
            (cf > 0 && stock("coins") + 1e-6 < cf)
          );
        },
        fx: (v) => {
          const ff = v.fFlag != null ? v.fFlag : eraFoodCost(10);
          const cf =
            v.cFlag != null ? v.cFlag : has("coin") ? 25 + S.stage * 8 : 0;
          if (foodUnits() + 1e-6 < ff || (cf > 0 && stock("coins") + 1e-6 < cf))
            return;
          if (stock("sail") >= 1) addRes("sail", -1);
          else if (stock("cloth") >= 4) addRes("cloth", -4);
          else return;
          removeFood(ff);
          if (cf > 0) addRes("coins", -cf);
          let rev = 0;
          S.world.ents.forEach((e) => {
            if (e.status === "wild") {
              e.status = "scouted";
              rev++;
            }
          });
          const kn =
            v.knFlag != null
              ? v.knFlag
              : Math.round((55 + S.era * 18) * knMult());
          S.knowledge += kn;
          const rd = rulingDyn();
          if (rd) rd.rep = clamp(rd.rep + 8, 0, 200);
          const xp = eraXpGain(20);
          alive()
            .filter(
              (p) =>
                p.id !== S.rulerId && ["sailor", "scientist"].includes(p.job),
            )
            .forEach((p) => {
              let sk = JOBS[p.job].sk;
              while (SKILLS[sk] && SKILLS[sk][2] && p.sk[SKILLS[sk][2]] != null)
                sk = SKILLS[sk][2];
              p.sk[sk] = (p.sk[sk] || 0) + xp;
            });
          log(
            "world",
            "🌍",
            `Флагман обогнул край света!${rev ? ` Открыты все неизвестные земли (${rev}).` : ""} +${kn} 📚, +8 реп.`,
          );
          SFX.stage();
          D.world = 1;
          D.map = 1;
          D.rod = 1;
        },
      },
      {
        t: "Отправить торговую карраку за грузом",
        h: (v) => {
          const fc = v.fCargo != null ? v.fCargo : eraFoodCost(8);
          const cl = v.clCost != null ? v.clCost : 4 + S.stage * 2;
          const cg = v.coinCargo != null ? v.coinCargo : 40 + S.stage * 14;
          const ch = v.chemGain != null ? v.chemGain : 6 + S.stage * 3;
          if (foodUnits() + 1e-6 < fc || stock("cloth") < cl)
            return `Нужно ${fc} ед. пищи и ${cl} 🧵 ткани`;
          return `−${fc} пищи, −${cl} 🧵 · ${has("coin") ? `+${cg} 🪙, ` : ""}+${ch} 🧂, +${ch} 🟡, +8 отн. соседей`;
        },
        disabled: (v) =>
          foodUnits() + 1e-6 < (v.fCargo != null ? v.fCargo : eraFoodCost(8)) ||
          stock("cloth") < (v.clCost != null ? v.clCost : 4 + S.stage * 2),
        fx: (v) => {
          const fc = v.fCargo != null ? v.fCargo : eraFoodCost(8);
          const cl = v.clCost != null ? v.clCost : 4 + S.stage * 2;
          if (foodUnits() + 1e-6 < fc || stock("cloth") < cl) return;
          removeFood(fc);
          addRes("cloth", -cl);
          const cg = v.coinCargo != null ? v.coinCargo : 40 + S.stage * 14;
          const ch = v.chemGain != null ? v.chemGain : 6 + S.stage * 3;
          if (has("coin")) addRes("coins", cg);
          addRes("saltpeter", ch);
          addRes("sulfur", ch);
          S.world.ents.forEach((e) => {
            if (["scouted", "trade", "ally", "union"].includes(e.status))
              e.rel = clamp(e.rel + 8, -100, 100);
          });
          log(
            "world",
            "⛵",
            `Торговая каррака привезла заморские грузы (${has("coin") ? `+${cg} 🪙, ` : ""}+${ch} 🧂, +${ch} 🟡).`,
          );
          SFX.win();
          D.world = 1;
        },
      },
      {
        t: "Укрепить порты и береговую стражу",
        h: (v) => {
          const wg = v.wGuard != null ? v.wGuard : eraScale(4);
          return stock("wood") >= wg
            ? `−${wg} 🌲 · починит порт до 100%, +4 ⚖️, опыт морякам`
            : `Не хватает дерева (нужно ${wg} 🌲)`;
        },
        disabled: (v) =>
          stock("wood") < (v.wGuard != null ? v.wGuard : eraScale(4)),
        fx: (v) => {
          const wg = v.wGuard != null ? v.wGuard : eraScale(4);
          if (stock("wood") < wg) return;
          addRes("wood", -wg);
          if (bcount("port") > 0 && S.bldCond) S.bldCond.port = 100;
          S.stability = clamp(S.stability + 4, 0, 100);
          const xp = eraXpGain(14);
          namedWorkers("sailor").forEach((p) => {
            p.sk.sail = (p.sk.sail || 0) + xp;
          });
          log(
            "people",
            "⚓",
            "Флот оставили дома — причалы обновлены, берега под надёжной охраной (+4 ⚖️).",
          );
          D.build = 1;
        },
      },
    ],
  },
];

if (typeof registerEvents === "function") registerEvents(EVENTS_ERA5);
