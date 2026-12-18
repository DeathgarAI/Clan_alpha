"use strict";
import {
  JOBS, RES, SKILLS,
} from "./data.js";
import {
  S, addRes, age, alive, foodUnits, lvl, removeFood, ruler, stock,
} from "./state.js";
import {
  clamp,
} from "./core/calc.js";
import {
  pick,
} from "./core/rng.js";
import {
  bcount, capJobsToAdults, has, housingCap, knMult, livingDynasties, log, namedWorkers, popTotal, rulingDyn,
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
  addEventPressure, clearEventPressure, eraFoodCost, eraMetalOffer, eraScale, eraXpGain,
  registerEvents,
} from "./events.js";
import {
  D,
} from "./ui.js";


const EVENTS_ERA4 = [
  {
    id: "antiquity_wonder",
    era: { min: 4, max: 5 },
    w: 4,
    cd: 55,
    cond: () => has("concrete") || has("law") || bcount("palace") > 0,
    title: "Великое творение зодчих",
    icon: "🏛️",
    text: () =>
      "Зодчие предлагают возвести на главной площади памятник в честь державы и её предков — на зависть всем соседним народам.",
    ch: [
      {
        t: "Возвести мраморный монумент",
        h: () => {
          const sCost = 25 + S.stage * 10;
          const m = eraMetalOffer(5 + S.stage * 2);
          const kn = Math.round((35 + S.era * 12) * knMult());
          if (stock("stone") < sCost)
            return `Не хватает камня (нужно ${sCost} 🗿)`;
          if (!m)
            return `Нужен металл для отделки (${5 + S.stage * 2} стали/железа/бронзы)`;
          return `−${sCost} 🗿, −${m[1]} ${RES[m[0]][1]} · +10 ⚖️, +15 реп. рода, +${kn} 📚`;
        },
        disabled: () =>
          stock("stone") < 25 + S.stage * 10 || !eraMetalOffer(5 + S.stage * 2),
        fx: () => {
          const sCost = 25 + S.stage * 10;
          const m = eraMetalOffer(5 + S.stage * 2);
          if (stock("stone") < sCost || !m) return;
          addRes("stone", -sCost);
          addRes(m[0], -m[1]);
          S.stability = clamp(S.stability + 10, 0, 100);
          const rd = rulingDyn();
          if (rd) rd.rep = clamp(rd.rep + 15, 0, 200);
          const kn = Math.round((35 + S.era * 12) * knMult());
          S.knowledge += kn;
          log(
            "rod",
            "🏛️",
            `Великий монумент воздвигнут на главной площади (+10 ⚖️, +15 реп., +${kn} 📚)!`,
          );
          SFX.stage();
          D.rod = 1;
        },
      },
      {
        t: "Поставить скромный обелиск",
        h: () => {
          const sCost = 12 + S.stage * 4;
          return stock("stone") >= sCost
            ? `−${sCost} 🗿 камня · +4 ⚖️, +5 реп. рода`
            : `Не хватает камня (нужно ${sCost} 🗿)`;
        },
        disabled: () => stock("stone") < 12 + S.stage * 4,
        fx: () => {
          const sCost = 12 + S.stage * 4;
          if (stock("stone") < sCost) return;
          addRes("stone", -sCost);
          S.stability = clamp(S.stability + 4, 0, 100);
          const rd = rulingDyn();
          if (rd) rd.rep = clamp(rd.rep + 5, 0, 200);
          log(
            "rod",
            "🗿",
            "Скромный обелиск украсил площадь (+4 ⚖️, +5 реп.).",
          );
          D.rod = 1;
        },
      },
      {
        t: "Сберечь камень для дела",
        h: "Без затрат · +1 ⚖️",
        fx: () => {
          S.stability = clamp(S.stability + 1, 0, 100);
          log("people", "🗿", "От лишнего украшения решили воздержаться.");
        },
      },
    ],
  },
  {
    id: "senate_codex",
    era: { min: 4, max: 5 },
    w: 4,
    cd: 50,
    cond: () => has("law") || bcount("palace") > 0,
    title: "Свод законов державы",
    icon: "📜",
    wiki: "mechanics:dynasty",
    text: () =>
      "Законоведы собрали старые обычаи и судебные решения в единый устав. От выбора правителя зависит, на что сделает ставку государство.",
    ch: [
      {
        t: "Закон о наместниках и мире в землях",
        h: () => {
          const fCost = 10 + S.stage * 4;
          const hasSubs = S.world.ents.some((e) =>
            ["vassal", "conquered"].includes(e.status),
          );
          if (foodUnits() + 1e-6 < fCost)
            return `Нужно ${fCost} ед. пищи для гонцов`;
          return hasSubs
            ? `−${fCost} пищи · +10 к лояльности всех вассалов и покорённых, +5 ⚖️`
            : `−${fCost} пищи · +6 ⚖️ и +6 к отн. мирных соседей`;
        },
        disabled: () => foodUnits() + 1e-6 < 10 + S.stage * 4,
        fx: () => {
          const fCost = 10 + S.stage * 4;
          if (foodUnits() + 1e-6 < fCost) return;
          removeFood(fCost);
          let subs = 0;
          const hasSubs = S.world.ents.some((e) =>
            ["vassal", "conquered"].includes(e.status),
          );
          S.world.ents.forEach((e) => {
            if (hasSubs && ["vassal", "conquered"].includes(e.status)) {
              e.rel = clamp(e.rel + 10, -100, 100);
            } else if (
              !hasSubs &&
              ["scouted", "trade", "ally"].includes(e.status)
            ) {
              e.rel = clamp(e.rel + 6, -100, 100);
            }
          });
          S.stability = clamp(S.stability + (hasSubs ? 5 : 6), 0, 100);
          log(
            "world",
            "📜",
            "Утверждён единый устав наместников — порядок и доверие укрепились.",
          );
          SFX.win();
          D.world = 1;
        },
      },
      {
        t: "Хартия учёных школ",
        h: () => {
          const fCost = 14 + S.stage * 5;
          const kn = Math.round((42 + S.era * 12) * knMult());
          return foodUnits() + 1e-6 >= fCost
            ? `−${fCost} пищи · +${kn} 📚, но знать недовольна (−3 ⚖️)`
            : `Не хватает пищи (нужно ${fCost})`;
        },
        disabled: () => foodUnits() + 1e-6 < 14 + S.stage * 5,
        fx: () => {
          const fCost = 14 + S.stage * 5;
          if (foodUnits() + 1e-6 < fCost) return;
          removeFood(fCost);
          const kn = Math.round((42 + S.era * 12) * knMult());
          S.knowledge += kn;
          S.stability = clamp(S.stability - 3, 0, 100);
          log(
            "tech",
            "🎓",
            `Учёные школы получили особые права и жалование (+${kn} 📚, −3 ⚖️).`,
          );
          SFX.tech();
        },
      },
      {
        t: "Воинский и морской устав",
        h: () => {
          const m = eraMetalOffer(5 + S.stage * 2);
          return m
            ? `−${m[1]} ${RES[m[0]][1]} · +15 опыта воинам и морякам, +5 реп. рода`
            : `Нужен металл (${5 + S.stage * 2} стали/железа/бронзы)`;
        },
        disabled: () => !eraMetalOffer(5 + S.stage * 2),
        fx: () => {
          const m = eraMetalOffer(5 + S.stage * 2);
          if (!m) return;
          addRes(m[0], -m[1]);
          const rd = rulingDyn();
          if (rd) rd.rep = clamp(rd.rep + 5, 0, 200);
          alive()
            .filter(
              (p) =>
                p.id !== S.rulerId && ["warrior", "sailor"].includes(p.job),
            )
            .forEach((p) => {
              let sk = JOBS[p.job].sk;
              while (SKILLS[sk] && SKILLS[sk][2] && p.sk[SKILLS[sk][2]] != null)
                sk = SKILLS[sk][2];
              p.sk[sk] = (p.sk[sk] || 0) + 15;
            });
          log(
            "war",
            "⚔️",
            "Воинский устав поднял выучку отрядов и мореходов (+5 реп. рода).",
          );
          SFX.win();
          D.rod = 1;
        },
      },
    ],
  },
  {
    id: "glass_optics",
    era: { min: 4, max: 7 },
    w: 5,
    cd: 42,
    cond: () => has("glass_t") || stock("glass") >= 2,
    title: "Мастер-стеклодув и линзы",
    icon: "🔮",
    prep: (v) => {
      v.gOpt = 2 + Math.floor(S.stage / 2);
      v.bOpt = 1 + Math.floor(S.stage / 3);
      v.wCost = eraScale(2);
      v.knGain = Math.round((28 + S.era * 10) * knMult());
      v.coinGain = 18 + S.stage * 8;
    },
    text: () =>
      "В мастерской научились отливать прозрачный хрусталь и шлифовать линзы. На партию претендуют учёные, купцы и горожане.",
    ch: [
      {
        t: "Отлить линзы для обсерватории",
        h: (v) => {
          const g = v.gOpt != null ? v.gOpt : 2 + Math.floor(S.stage / 2);
          const b = v.bOpt != null ? v.bOpt : 1 + Math.floor(S.stage / 3);
          const kn =
            v.knGain != null
              ? v.knGain
              : Math.round((28 + S.era * 10) * knMult());
          if (stock("glass") < g || stock("bronze") < b)
            return `Нужно ${g} 🔮 стекла и ${b} 🥉 бронзы`;
          const spyNote =
            stock("spyglass") < 3 ? ", +1 🔍 подзорная труба" : "";
          return `−${g} 🔮, −${b} 🥉 · +${kn} 📚, опыт учёным${spyNote}`;
        },
        disabled: (v) =>
          stock("glass") <
            (v.gOpt != null ? v.gOpt : 2 + Math.floor(S.stage / 2)) ||
          stock("bronze") <
            (v.bOpt != null ? v.bOpt : 1 + Math.floor(S.stage / 3)),
        fx: (v) => {
          const g = v.gOpt != null ? v.gOpt : 2 + Math.floor(S.stage / 2);
          const b = v.bOpt != null ? v.bOpt : 1 + Math.floor(S.stage / 3);
          if (stock("glass") < g || stock("bronze") < b) return;
          addRes("glass", -g);
          addRes("bronze", -b);
          const kn =
            v.knGain != null
              ? v.knGain
              : Math.round((28 + S.era * 10) * knMult());
          S.knowledge += kn;
          let gotSpy = false;
          if (stock("spyglass") < 3) {
            addRes("spyglass", 1);
            gotSpy = true;
          }
          const xp = eraXpGain(15);
          alive()
            .filter(
              (p) =>
                p.id !== S.rulerId && ["scientist", "keeper"].includes(p.job),
            )
            .forEach((p) => {
              let sk = JOBS[p.job].sk;
              while (SKILLS[sk] && SKILLS[sk][2] && p.sk[SKILLS[sk][2]] != null)
                sk = SKILLS[sk][2];
              p.sk[sk] = (p.sk[sk] || 0) + xp;
            });
          log(
            "tech",
            "🔍",
            `Шлифованные линзы расширили кругозор учёных (+${kn} 📚${gotSpy ? ", собрана 🔍 подзорная труба" : ""}).`,
          );
          SFX.tech();
        },
      },
      {
        t: "Продать хрусталь заезжим купцам",
        h: (v) => {
          const g = v.gOpt != null ? v.gOpt : 2 + Math.floor(S.stage / 2);
          const cg = v.coinGain != null ? v.coinGain : 18 + S.stage * 8;
          if (stock("glass") < g) return `Нужно ${g} 🔮 стекла`;
          return has("coin")
            ? `−${g} 🔮 · +${cg} 🪙, +6 к отн. торговых соседей`
            : `−${g} 🔮 · +${Math.round((14 + S.era * 5) * knMult())} 📚, +6 к отн. мирных соседей`;
        },
        disabled: (v) =>
          stock("glass") <
          (v.gOpt != null ? v.gOpt : 2 + Math.floor(S.stage / 2)),
        fx: (v) => {
          const g = v.gOpt != null ? v.gOpt : 2 + Math.floor(S.stage / 2);
          if (stock("glass") < g) return;
          addRes("glass", -g);
          let gainStr = "";
          if (has("coin")) {
            const cg = v.coinGain != null ? v.coinGain : 18 + S.stage * 8;
            addRes("coins", cg);
            gainStr = `+${cg} 🪙`;
          } else {
            const kn = Math.round((14 + S.era * 5) * knMult());
            S.knowledge += kn;
            gainStr = `+${kn} 📚`;
          }
          S.world.ents.forEach((e) => {
            if (["scouted", "trade", "ally", "union"].includes(e.status))
              e.rel = clamp(e.rel + 6, -100, 100);
          });
          log(
            "world",
            "🔮",
            `Тонкая стеклянная посуда разошлась по соседним дворам (${gainStr}, +6 к отн.).`,
          );
          SFX.win();
          D.world = 1;
        },
      },
      {
        t: "Застеклить окна кварталов и храмов",
        h: (v) => {
          const g = v.gOpt != null ? v.gOpt : 2 + Math.floor(S.stage / 2);
          const wc = v.wCost != null ? v.wCost : eraScale(2);
          if (stock("glass") < g || stock("wood") < wc)
            return `Нужно ${g} 🔮 стекла и ${wc} 🌲 дерева`;
          return `−${g} 🔮, −${wc} 🌲 · +5 ⚖️, +10 ❤️ именным, чинит дома/храмы`;
        },
        disabled: (v) =>
          stock("glass") <
            (v.gOpt != null ? v.gOpt : 2 + Math.floor(S.stage / 2)) ||
          stock("wood") < (v.wCost != null ? v.wCost : eraScale(2)),
        fx: (v) => {
          const g = v.gOpt != null ? v.gOpt : 2 + Math.floor(S.stage / 2);
          const wc = v.wCost != null ? v.wCost : eraScale(2);
          if (stock("glass") < g || stock("wood") < wc) return;
          addRes("glass", -g);
          addRes("wood", -wc);
          S.stability = clamp(S.stability + 5, 0, 100);
          alive().forEach((p) => (p.health = clamp(p.health + 10, 0, 100)));
          if (!S.bldCond) S.bldCond = {};
          ["quarter", "house", "temple"].forEach((bid) => {
            if (bcount(bid) > 0)
              S.bldCond[bid] = Math.min(100, (S.bldCond[bid] ?? 100) + 20);
          });
          log(
            "people",
            "🏠",
            "Светлые окна в рамах согрели дома и храмы (+5 ⚖️, +10 ❤️).",
          );
          SFX.craft();
          D.build = 1;
        },
      },
    ],
  },
  {
    id: "aqueduct_dispute",
    era: { min: 4, max: 7 },
    w: 5,
    cd: 44,
    cond: () => has("aqueduct") || bcount("field") > 0,
    title: "Спор о большом водоводе",
    icon: "💧",
    prep: (v) => {
      v.sCost = eraScale(4);
      v.fCost = eraScale(2);
      v.iCost = 2 + S.stage;
      v.cCost = has("coin") ? 12 + S.stage * 5 : 0;
      v.wCost = eraScale(3);
      v.gGain = 10 + S.stage * 5;
      v.hGain = 4 + S.stage * 2;
      v.flGain = 6 + S.stage * 3;
    },
    text: () =>
      "Каменщики подвели к поселению высокий водовод. Теперь земледельцы, жители кварталов и мастера спорят, куда пустить основной поток.",
    ch: [
      {
        t: "Направить воду на орошение полей",
        h: (v) => {
          const sc = v.sCost != null ? v.sCost : eraScale(4);
          const fc = v.fCost != null ? v.fCost : eraScale(2);
          if (stock("stone") < sc || stock("flint") < fc)
            return `Нужно ${sc} 🗿 камня и ${fc} 🔸 кремня`;
          const gg = v.gGain != null ? v.gGain : 10 + S.stage * 5;
          const hg = v.hGain != null ? v.hGain : 4 + S.stage * 2;
          return `−${sc} 🗿, −${fc} 🔸 · +${gg} 🌾 зерна, +${hg} 🌿 трав, опыт земледельцам`;
        },
        disabled: (v) =>
          stock("stone") < (v.sCost != null ? v.sCost : eraScale(4)) ||
          stock("flint") < (v.fCost != null ? v.fCost : eraScale(2)),
        fx: (v) => {
          const sc = v.sCost != null ? v.sCost : eraScale(4);
          const fc = v.fCost != null ? v.fCost : eraScale(2);
          if (stock("stone") < sc || stock("flint") < fc) return;
          addRes("stone", -sc);
          addRes("flint", -fc);
          const gg = v.gGain != null ? v.gGain : 10 + S.stage * 5;
          const hg = v.hGain != null ? v.hGain : 4 + S.stage * 2;
          addRes("grain", gg);
          addRes("herbs", hg);
          const xp = eraXpGain(15);
          alive()
            .filter(
              (p) =>
                p.id !== S.rulerId && ["farmer", "builder"].includes(p.job),
            )
            .forEach((p) => {
              let sk = JOBS[p.job].sk;
              while (SKILLS[sk] && SKILLS[sk][2] && p.sk[SKILLS[sk][2]] != null)
                sk = SKILLS[sk][2];
              p.sk[sk] = (p.sk[sk] || 0) + xp;
            });
          log(
            "people",
            "🌾",
            `Оросительные каналы напоили поля (+${gg} 🌾, +${hg} 🌿).`,
          );
          SFX.splash();
        },
      },
      {
        t: "Провести воду к жилым кварталам и баням",
        h: (v) => {
          const sc = v.sCost != null ? v.sCost : eraScale(4);
          const cc =
            v.cCost != null ? v.cCost : has("coin") ? 12 + S.stage * 5 : 0;
          const wc = v.wCost != null ? v.wCost : eraScale(3);
          if (stock("stone") < sc) return `Нужно ${sc} 🗿 камня`;
          if (cc > 0 && stock("coins") + 1e-6 < cc)
            return `Нужно ${cc} 🪙 монет`;
          if (cc === 0 && stock("wood") < wc) return `Нужно ${wc} 🌲 дерева`;
          return `−${sc} 🗿, −${cc > 0 ? `${cc} 🪙` : `${wc} 🌲`} · +5 ⚖️, +12 ❤️, чинит жильё и отводит мор`;
        },
        disabled: (v) => {
          const sc = v.sCost != null ? v.sCost : eraScale(4);
          const cc =
            v.cCost != null ? v.cCost : has("coin") ? 12 + S.stage * 5 : 0;
          const wc = v.wCost != null ? v.wCost : eraScale(3);
          return (
            stock("stone") < sc ||
            (cc > 0 ? stock("coins") + 1e-6 < cc : stock("wood") < wc)
          );
        },
        fx: (v) => {
          const sc = v.sCost != null ? v.sCost : eraScale(4);
          const cc =
            v.cCost != null ? v.cCost : has("coin") ? 12 + S.stage * 5 : 0;
          const wc = v.wCost != null ? v.wCost : eraScale(3);
          if (stock("stone") < sc) return;
          if (cc > 0) {
            if (stock("coins") + 1e-6 < cc) return;
            addRes("coins", -cc);
          } else {
            if (stock("wood") < wc) return;
            addRes("wood", -wc);
          }
          addRes("stone", -sc);
          S.stability = clamp(S.stability + 5, 0, 100);
          alive().forEach((p) => (p.health = clamp(p.health + 12, 0, 100)));
          if (!S.bldCond) S.bldCond = {};
          if (bcount("quarter") > 0) S.bldCond.quarter = 100;
          if (bcount("house") > 0) S.bldCond.house = 100;
          if (typeof clearEventPressure === "function") {
            clearEventPressure("plague");
            clearEventPressure("rulerSick");
          }
          log(
            "people",
            "💧",
            "Чистая вода в фонтанах и банях оздоровила кварталы (+5 ⚖️, +12 ❤️).",
          );
          SFX.splash();
          D.build = 1;
        },
      },
      {
        t: "Отдать напор под мельницы и кузни",
        h: (v) => {
          const sc = Math.max(1, (v.sCost != null ? v.sCost : eraScale(4)) - 1);
          const ic = v.iCost != null ? v.iCost : 2 + S.stage;
          const fl = v.flGain != null ? v.flGain : 6 + S.stage * 3;
          if (stock("stone") < sc || stock("iron") < ic)
            return `Нужно ${sc} 🗿 камня и ${ic} ⛓️ железа`;
          return `−${sc} 🗿, −${ic} ⛓️ · +${fl} 🥣 муки${S.queue.length ? ", ускорит стройку (−4 сез.)" : ""}, опыт мастерам`;
        },
        disabled: (v) => {
          const sc = Math.max(1, (v.sCost != null ? v.sCost : eraScale(4)) - 1);
          const ic = v.iCost != null ? v.iCost : 2 + S.stage;
          return stock("stone") < sc || stock("iron") < ic;
        },
        fx: (v) => {
          const sc = Math.max(1, (v.sCost != null ? v.sCost : eraScale(4)) - 1);
          const ic = v.iCost != null ? v.iCost : 2 + S.stage;
          if (stock("stone") < sc || stock("iron") < ic) return;
          addRes("stone", -sc);
          addRes("iron", -ic);
          const fl = v.flGain != null ? v.flGain : 6 + S.stage * 3;
          addRes("flour", fl);
          if (bcount("mill") > 0 && S.bldCond) S.bldCond.mill = 100;
          if (S.queue && S.queue.length > 0) {
            S.queue[0].left -= 4;
            if (S.queue[0].left <= 0 && typeof completeBuildHead === "function")
              completeBuildHead();
          }
          const xp = eraXpGain(14);
          alive()
            .filter(
              (p) =>
                p.id !== S.rulerId &&
                ["craft", "smelter", "builder"].includes(p.job),
            )
            .forEach((p) => {
              let sk = JOBS[p.job].sk;
              while (SKILLS[sk] && SKILLS[sk][2] && p.sk[SKILLS[sk][2]] != null)
                sk = SKILLS[sk][2];
              p.sk[sk] = (p.sk[sk] || 0) + xp;
            });
          log(
            "people",
            "⚙️",
            `Водяные колёса завертели жернова и кузнечные молоты (+${fl} 🥣).`,
          );
          SFX.craft();
          D.build = 1;
        },
      },
    ],
  },
  {
    id: "quarter_fever",
    era: { min: 4, max: 8 },
    w: 4,
    cd: 46,
    cond: () =>
      bcount("quarter") > 0 || (popTotal() > housingCap() && S.era >= 4),
    title: "Теснота и лихорадка в кварталах",
    icon: "🤒",
    prep: (v) => {
      v.hCost = 3 + S.stage;
      v.sCost = eraScale(3);
      v.cCost = has("coin") ? 10 + S.stage * 4 : 0;
      v.fCost = eraFoodCost(6);
    },
    text: () =>
      "В многолюдных кварталах после дождей застоялась вода, и по улицам пошла болотная лихорадка.",
    ch: [
      {
        t: "Созвать лекарей и вымостить стоки",
        h: (v) => {
          const hc = v.hCost != null ? v.hCost : 3 + S.stage;
          const sc = v.sCost != null ? v.sCost : eraScale(3);
          const cc =
            v.cCost != null ? v.cCost : has("coin") ? 10 + S.stage * 4 : 0;
          if (
            stock("herbs") < hc ||
            stock("stone") < sc ||
            (cc > 0 && stock("coins") + 1e-6 < cc)
          ) {
            return `Нужно ${hc} 🌿 трав, ${sc} 🗿 камня${cc > 0 ? ` и ${cc} 🪙` : ""}`;
          }
          return `−${hc} 🌿, −${sc} 🗿${cc > 0 ? `, −${cc} 🪙` : ""} · +3 ⚖️, +6 ❤️, опыт целителям`;
        },
        disabled: (v) => {
          const hc = v.hCost != null ? v.hCost : 3 + S.stage;
          const sc = v.sCost != null ? v.sCost : eraScale(3);
          const cc =
            v.cCost != null ? v.cCost : has("coin") ? 10 + S.stage * 4 : 0;
          return (
            stock("herbs") < hc ||
            stock("stone") < sc ||
            (cc > 0 && stock("coins") + 1e-6 < cc)
          );
        },
        fx: (v) => {
          const hc = v.hCost != null ? v.hCost : 3 + S.stage;
          const sc = v.sCost != null ? v.sCost : eraScale(3);
          const cc =
            v.cCost != null ? v.cCost : has("coin") ? 10 + S.stage * 4 : 0;
          if (
            stock("herbs") < hc ||
            stock("stone") < sc ||
            (cc > 0 && stock("coins") + 1e-6 < cc)
          )
            return;
          addRes("herbs", -hc);
          addRes("stone", -sc);
          if (cc > 0) addRes("coins", -cc);
          S.stability = clamp(S.stability + 3, 0, 100);
          alive().forEach((p) => (p.health = clamp(p.health + 6, 0, 100)));
          const xp = eraXpGain(18);
          namedWorkers("healer").forEach((hl) => {
            let sk = "heal";
            while (SKILLS[sk] && SKILLS[sk][2] && hl.sk[SKILLS[sk][2]] != null)
              sk = SKILLS[sk][2];
            hl.sk[sk] = (hl.sk[sk] || 0) + xp;
          });
          if (typeof clearEventPressure === "function")
            clearEventPressure("plague");
          log(
            "people",
            "🌿",
            "Стоки вымостили камнем, а лекари быстро сбили жар (+3 ⚖️, +6 ❤️).",
          );
          SFX.win();
          D.people = 1;
        },
      },
      {
        t: "Оцепить квартал стражей",
        h: (v) => {
          const fc = v.fCost != null ? v.fCost : eraFoodCost(6);
          return foodUnits() + 1e-6 >= fc
            ? `−${fc} ед. пищи на пайки · −4 ⚖️, сдержит хворь`
            : `Не хватает пищи (нужно ${fc})`;
        },
        disabled: (v) =>
          foodUnits() + 1e-6 < (v.fCost != null ? v.fCost : eraFoodCost(6)),
        fx: (v) => {
          const fc = v.fCost != null ? v.fCost : eraFoodCost(6);
          if (foodUnits() + 1e-6 < fc) return;
          removeFood(fc);
          S.stability = clamp(S.stability - 4, 0, 100);
          const pool = alive().filter(
            (p) => p.id !== S.rulerId && age(p) >= 12,
          );
          if (pool.length) {
            const pat = pick(pool);
            pat.health = Math.max(15, pat.health - 10);
          }
          log(
            "people",
            "🛡️",
            "Запертый на карантин квартал пережил вспышку без большого мора, но люди ропщут (−4 ⚖️).",
          );
        },
      },
      {
        t: "Не закрывать улицы",
        h: "Без затрат · −6 ⚖️, ослабление здоровья и риск мора",
        fx: () => {
          S.stability = clamp(S.stability - 6, 0, 100);
          alive().forEach((p) => (p.health = Math.max(10, p.health - 6)));
          if (S.demo && S.demo.a > 2) {
            S.demo.a--;
            S.stats.deaths++;
            if (typeof capJobsToAdults === "function") capJobsToAdults();
          }
          if (typeof addEventPressure === "function") {
            addEventPressure("plague", {
              mult: 2.2,
              add: 4,
              ticks: 28,
              relaxCond: true,
              src: "quarter_fever",
            });
          }
          log(
            "people",
            "🤒",
            "Лихорадка затянулась и унесла силы жителей (−6 ⚖️). Смрад грозит перерасти в мор.",
          );
          D.people = 1;
        },
      },
    ],
  },
  {
    id: "treasury_audit",
    era: { min: 4, max: 8 },
    w: 5,
    cd: 44,
    cond: () => has("coin") && (bcount("palace") > 0 || stock("coins") >= 25),
    title: "Большой аудит казны",
    icon: "🪙",
    wiki: "resources:coins",
    prep: (v) => {
      const r = ruler();
      const lawBonus =
        has("law") || (r && (lvl(r, "rule") >= 4 || r.traits.includes("wise")));
      v.auditGain = lawBonus ? 32 + S.stage * 12 : 18 + S.stage * 8;
      v.guildCost = 10 + S.stage * 4;
      v.forgiveCost = 15 + S.stage * 6;
    },
    text: () =>
      "Сборщики податей уверяют, что часть торговых пошлин и недоимок оседает в сундуках цеховых родов и у откупщиков.",
    ch: [
      {
        t: "Провести жёсткую ревизию податей",
        h: (v) => {
          const ag = v.auditGain != null ? v.auditGain : 24 + S.stage * 10;
          return `+${ag} 🪙 в казну, но −4 ⚖️ и −10 к отн. других родов`;
        },
        fx: (v) => {
          const ag = v.auditGain != null ? v.auditGain : 24 + S.stage * 10;
          addRes("coins", ag);
          S.stability = clamp(S.stability - 4, 0, 100);
          const rd = rulingDyn();
          const rdId = rd ? rd.id : null;
          if (Array.isArray(S.dyn)) {
            S.dyn.forEach((d) => {
              if (d && d.alive !== false && d.id !== rdId)
                d.relToRuler = clamp((d.relToRuler || 0) - 10, -100, 100);
            });
          }
          log(
            "rod",
            "🪙",
            `Ревизоры вернули недоимки в казну (+${ag} 🪙), но знать недовольна (−4 ⚖️, −10 отн. родов).`,
          );
          D.rod = 1;
        },
      },
      {
        t: "Перезаключить откуп с гильдиями",
        h: (v) => {
          const gc = v.guildCost != null ? v.guildCost : 10 + S.stage * 4;
          return stock("coins") + 1e-6 >= gc
            ? `−${gc} 🪙 · сбрасывает 50% лимита Рынка, +6 к отн. торговцев, +5 отн. родов`
            : `Не хватает монет (нужно ${gc} 🪙)`;
        },
        disabled: (v) =>
          stock("coins") + 1e-6 <
          (v.guildCost != null ? v.guildCost : 10 + S.stage * 4),
        fx: (v) => {
          const gc = v.guildCost != null ? v.guildCost : 10 + S.stage * 4;
          if (stock("coins") + 1e-6 < gc) return;
          addRes("coins", -gc);
          S.marketUsed = Math.floor((S.marketUsed || 0) * 0.5);
          S.world.ents.forEach((e) => {
            if (["trade", "ally", "union"].includes(e.status))
              e.rel = clamp(e.rel + 6, -100, 100);
          });
          const rd = rulingDyn();
          const rdId = rd ? rd.id : null;
          if (Array.isArray(S.dyn)) {
            S.dyn.forEach((d) => {
              if (d && d.alive !== false && d.id !== rdId)
                d.relToRuler = clamp((d.relToRuler || 0) + 5, -100, 100);
            });
          }
          log(
            "world",
            "⚖️",
            "Новый торговый откуп оживил ярмарки (годовой оборот рынка расширен).",
          );
          SFX.win();
          D.world = 1;
          D.rod = 1;
        },
      },
      {
        t: "Простить недоимки и устроить раздачу",
        h: (v) => {
          const fc = v.forgiveCost != null ? v.forgiveCost : 15 + S.stage * 6;
          return stock("coins") + 1e-6 >= fc
            ? `−${fc} 🪙 · +6 ⚖️, +5 реп. рода, +10 отн. родов, +8 лояльности подчинённым`
            : `Не хватает монет (нужно ${fc} 🪙)`;
        },
        disabled: (v) =>
          stock("coins") + 1e-6 <
          (v.forgiveCost != null ? v.forgiveCost : 15 + S.stage * 6),
        fx: (v) => {
          const fc = v.forgiveCost != null ? v.forgiveCost : 15 + S.stage * 6;
          if (stock("coins") + 1e-6 < fc) return;
          addRes("coins", -fc);
          S.stability = clamp(S.stability + 6, 0, 100);
          const rd = rulingDyn();
          const rdId = rd ? rd.id : null;
          if (rd) rd.rep = clamp(rd.rep + 5, 0, 200);
          if (Array.isArray(S.dyn)) {
            S.dyn.forEach((d) => {
              if (d && d.alive !== false && d.id !== rdId)
                d.relToRuler = clamp((d.relToRuler || 0) + 10, -100, 100);
            });
          }
          S.world.ents.forEach((e) => {
            if (["vassal", "conquered"].includes(e.status))
              e.rel = clamp(e.rel + 8, -100, 100);
          });
          log(
            "rod",
            "🎁",
            "Милость правителя и списание долгов укрепили доверие к короне (+6 ⚖️, +5 реп.).",
          );
          SFX.win();
          D.rod = 1;
          D.world = 1;
        },
      },
    ],
  },
  {
    id: "trireme_squadron",
    era: { min: 4, max: 7 },
    w: 4,
    cd: 46,
    cond: () => (has("trireme") || bcount("port") > 0) && T && T.water,
    title: "Дальняя эскадра",
    icon: "⛵",
    wiki: "mechanics:water",
    prep: (v) => {
      v.fCost = eraFoodCost(8);
      v.wCost = eraScale(3);
      v.pCost = has("coin") ? 14 + S.stage * 5 : 3 + S.stage;
      v.cCost = 4 + S.stage * 2;
      v.knGain = Math.round((24 + S.era * 10) * knMult());
      v.coinGain = 26 + S.stage * 10;
    },
    text: () =>
      "На верфях снаряжена эскадра лёгких судов. Капитаны ждут приказа — идти за край карты, охранять воды или вести купеческий караван.",
    ch: [
      {
        t: "Отправить эскадру за горизонт",
        h: (v) => {
          const fc = v.fCost != null ? v.fCost : eraFoodCost(8);
          const wc = v.wCost != null ? v.wCost : eraScale(3);
          const kn =
            v.knGain != null
              ? v.knGain
              : Math.round((24 + S.era * 10) * knMult());
          if (foodUnits() + 1e-6 < fc || stock("wood") < wc)
            return `Нужно ${fc} ед. пищи и ${wc} 🌲 дерева`;
          return `−${fc} пищи, −${wc} 🌲 · откроет до 2 соседей, +${kn} 📚, опыт морякам, редкое сырьё`;
        },
        disabled: (v) =>
          foodUnits() + 1e-6 < (v.fCost != null ? v.fCost : eraFoodCost(8)) ||
          stock("wood") < (v.wCost != null ? v.wCost : eraScale(3)),
        fx: (v) => {
          const fc = v.fCost != null ? v.fCost : eraFoodCost(8);
          const wc = v.wCost != null ? v.wCost : eraScale(3);
          if (foodUnits() + 1e-6 < fc || stock("wood") < wc) return;
          removeFood(fc);
          addRes("wood", -wc);
          const kn =
            v.knGain != null
              ? v.knGain
              : Math.round((24 + S.era * 10) * knMult());
          S.knowledge += kn;
          let revealed = 0;
          S.world.ents.forEach((e) => {
            if (e.status === "wild" && revealed < 2) {
              e.status = "scouted";
              revealed++;
            }
          });
          const rareKey = has("glass_t") ? "glass" : "copperOre";
          const rareAmt = 4 + S.stage * 2;
          addRes(rareKey, rareAmt);
          const xp = eraXpGain(16);
          namedWorkers("sailor").forEach((p) => {
            p.sk.sail = (p.sk.sail || 0) + xp;
          });
          log(
            "world",
            "🧭",
            `Эскадра вернулась из дальних вод${revealed ? ` (открыто земель: ${revealed})` : ""}: +${kn} 📚, +${rareAmt} ${RES[rareKey][1]}.`,
          );
          SFX.win();
          D.world = 1;
          D.map = 1;
        },
      },
      {
        t: "Боевое патрулирование проливов",
        h: (v) => {
          const pc =
            v.pCost != null
              ? v.pCost
              : has("coin")
                ? 14 + S.stage * 5
                : 3 + S.stage;
          const useC = has("coin");
          if (useC ? stock("coins") + 1e-6 < pc : stock("iron") < pc)
            return `Нужно ${pc} ${useC ? "🪙 монет" : "⛓️ железа"}`;
          return `−${pc} ${useC ? "🪙" : "⛓️"} · отпугнёт набеги на 2 г., +5 реп. рода, опыт воинам/морякам`;
        },
        disabled: (v) => {
          const pc =
            v.pCost != null
              ? v.pCost
              : has("coin")
                ? 14 + S.stage * 5
                : 3 + S.stage;
          return has("coin") ? stock("coins") + 1e-6 < pc : stock("iron") < pc;
        },
        fx: (v) => {
          const pc =
            v.pCost != null
              ? v.pCost
              : has("coin")
                ? 14 + S.stage * 5
                : 3 + S.stage;
          if (has("coin")) {
            if (stock("coins") + 1e-6 < pc) return;
            addRes("coins", -pc);
          } else {
            if (stock("iron") < pc) return;
            addRes("iron", -pc);
          }
          S.world.ents.forEach((e) => {
            e.lastAiRaidTick = S.tick;
          });
          const rd = rulingDyn();
          if (rd) rd.rep = clamp(rd.rep + 5, 0, 200);
          const xp = eraXpGain(15);
          alive()
            .filter(
              (p) =>
                p.id !== S.rulerId && ["warrior", "sailor"].includes(p.job),
            )
            .forEach((p) => {
              let sk = JOBS[p.job].sk;
              while (SKILLS[sk] && SKILLS[sk][2] && p.sk[SKILLS[sk][2]] != null)
                sk = SKILLS[sk][2];
              p.sk[sk] = (p.sk[sk] || 0) + xp;
            });
          log(
            "war",
            "⛵",
            "Боевые триремы разогнали пиратов и прикрыли побережье (+5 реп.).",
          );
          SFX.win();
          D.rod = 1;
        },
      },
      {
        t: "Снарядить купеческий конвой",
        h: (v) => {
          const cc = v.cCost != null ? v.cCost : 4 + S.stage * 2;
          const cg = v.coinGain != null ? v.coinGain : 26 + S.stage * 10;
          if (stock("cloth") < cc) return `Нужно ${cc} 🧵 ткани`;
          return `−${cc} 🧵 · ${has("coin") ? `+${cg} 🪙` : `+${Math.round((20 + S.era * 8) * knMult())} 📚`}, +8 к отн. мирных соседей`;
        },
        disabled: (v) =>
          stock("cloth") < (v.cCost != null ? v.cCost : 4 + S.stage * 2),
        fx: (v) => {
          const cc = v.cCost != null ? v.cCost : 4 + S.stage * 2;
          if (stock("cloth") < cc) return;
          addRes("cloth", -cc);
          let gainStr = "";
          if (has("coin")) {
            const cg = v.coinGain != null ? v.coinGain : 26 + S.stage * 10;
            addRes("coins", cg);
            gainStr = `+${cg} 🪙`;
          } else {
            const kn = Math.round((20 + S.era * 8) * knMult());
            S.knowledge += kn;
            gainStr = `+${kn} 📚`;
          }
          S.world.ents.forEach((e) => {
            if (["scouted", "trade", "ally", "union"].includes(e.status))
              e.rel = clamp(e.rel + 8, -100, 100);
          });
          log(
            "world",
            "🚢",
            `Торговый конвой сбыл полотно в дальних гаванях (${gainStr}, +8 к отн.).`,
          );
          SFX.win();
          D.world = 1;
        },
      },
    ],
  },
  {
    id: "vassal_diet",
    era: { min: 4, max: 8 },
    w: 5,
    cd: 46,
    cond: () =>
      (S.world &&
        Array.isArray(S.world.ents) &&
        S.world.ents.some((e) =>
          ["vassal", "union", "ally"].includes(e.status),
        )) ||
      (typeof livingDynasties === "function" && livingDynasties().length >= 3),
    title: "Большой съезд вассалов и знати",
    icon: "👑",
    wiki: "mechanics:dynasty",
    prep: (v) => {
      v.fCost = eraFoodCost(10);
      v.fSmall = eraFoodCost(6);
      v.cCost = has("coin") ? 16 + S.stage * 6 : 0;
      v.iCost = 2 + S.stage;
      v.coinGain = 20 + S.stage * 8;
    },
    text: () =>
      "Ко двору съехались старейшины знатных родов и послы союзных земель. На повестке — границы, вольности и размер дани.",
    ch: [
      {
        t: "Подтвердить вольности и дать приём",
        h: (v) => {
          const fc = v.fCost != null ? v.fCost : eraFoodCost(10);
          const cc =
            v.cCost != null ? v.cCost : has("coin") ? 16 + S.stage * 6 : 0;
          if (
            foodUnits() + 1e-6 < fc ||
            (cc > 0 && stock("coins") + 1e-6 < cc)
          ) {
            return `Нужно ${fc} ед. пищи${cc > 0 ? ` и ${cc} 🪙` : ""}`;
          }
          return `−${fc} пищи${cc > 0 ? `, −${cc} 🪙` : ""} · +12 лояльности вассалам/союзникам, +10 отн. родов, +5 ⚖️`;
        },
        disabled: (v) => {
          const fc = v.fCost != null ? v.fCost : eraFoodCost(10);
          const cc =
            v.cCost != null ? v.cCost : has("coin") ? 16 + S.stage * 6 : 0;
          return (
            foodUnits() + 1e-6 < fc || (cc > 0 && stock("coins") + 1e-6 < cc)
          );
        },
        fx: (v) => {
          const fc = v.fCost != null ? v.fCost : eraFoodCost(10);
          const cc =
            v.cCost != null ? v.cCost : has("coin") ? 16 + S.stage * 6 : 0;
          if (foodUnits() + 1e-6 < fc || (cc > 0 && stock("coins") + 1e-6 < cc))
            return;
          removeFood(fc);
          if (cc > 0) addRes("coins", -cc);
          S.world.ents.forEach((e) => {
            if (["vassal", "conquered", "ally", "union"].includes(e.status))
              e.rel = clamp(e.rel + 12, -100, 100);
          });
          const rd = rulingDyn();
          const rdId = rd ? rd.id : null;
          if (Array.isArray(S.dyn)) {
            S.dyn.forEach((d) => {
              if (d && d.alive !== false && d.id !== rdId)
                d.relToRuler = clamp((d.relToRuler || 0) + 10, -100, 100);
            });
          }
          S.stability = clamp(S.stability + 5, 0, 100);
          log(
            "world",
            "🤝",
            "Съезд прошёл в согласии: вольности подтверждены, верность земель и родов окрепла (+5 ⚖️).",
          );
          SFX.win();
          D.world = 1;
          D.rod = 1;
        },
      },
      {
        t: "Потребовать твёрдой дани и поставок",
        h: (v) => {
          const cg = v.coinGain != null ? v.coinGain : 20 + S.stage * 8;
          return `${has("coin") ? `+${cg} 🪙, ` : ""}+сырьё и снижение долга престижа · −10 лояльности вассалам, −6 отн. родов, −4 ⚖️`;
        },
        fx: (v) => {
          const cg = v.coinGain != null ? v.coinGain : 20 + S.stage * 8;
          if (has("coin")) addRes("coins", cg);
          const sub = S.world.ents.find((e) =>
            ["vassal", "conquered", "ally", "union"].includes(e.status),
          );
          const rKey = sub && sub.spec && RES[sub.spec] ? sub.spec : "iron";
          const rAmt = 3 + S.stage;
          addRes(rKey, rAmt);
          if (S.prestigeSpent > 0)
            S.prestigeSpent = Math.max(0, S.prestigeSpent - (8 + S.stage * 3));
          S.world.ents.forEach((e) => {
            if (["vassal", "conquered"].includes(e.status))
              e.rel = clamp(e.rel - 10, -100, 100);
          });
          const rd = rulingDyn();
          const rdId = rd ? rd.id : null;
          if (Array.isArray(S.dyn)) {
            S.dyn.forEach((d) => {
              if (d && d.alive !== false && d.id !== rdId)
                d.relToRuler = clamp((d.relToRuler || 0) - 6, -100, 100);
            });
          }
          S.stability = clamp(S.stability - 4, 0, 100);
          log(
            "world",
            "👑",
            `Съезд обязал внести внеочередные сборы (${has("coin") ? `+${cg} 🪙, ` : ""}+${rAmt} ${RES[rKey][1]}), но недовольство выросло (−4 ⚖️).`,
          );
          D.world = 1;
          D.rod = 1;
        },
      },
      {
        t: "Созвать турнир полководцев и послов",
        h: (v) => {
          const fs = v.fSmall != null ? v.fSmall : eraFoodCost(6);
          const ic = v.iCost != null ? v.iCost : 2 + S.stage;
          if (foodUnits() + 1e-6 < fs || stock("iron") < ic)
            return `Нужно ${fs} ед. пищи и ${ic} ⛓️ железа`;
          return `−${fs} пищи, −${ic} ⛓️ · +6 реп. рода, опыт воинам и правителю`;
        },
        disabled: (v) =>
          foodUnits() + 1e-6 < (v.fSmall != null ? v.fSmall : eraFoodCost(6)) ||
          stock("iron") < (v.iCost != null ? v.iCost : 2 + S.stage),
        fx: (v) => {
          const fs = v.fSmall != null ? v.fSmall : eraFoodCost(6);
          const ic = v.iCost != null ? v.iCost : 2 + S.stage;
          if (foodUnits() + 1e-6 < fs || stock("iron") < ic) return;
          removeFood(fs);
          addRes("iron", -ic);
          const rd = rulingDyn();
          if (rd) rd.rep = clamp(rd.rep + 6, 0, 200);
          const xp = eraXpGain(15);
          namedWorkers("warrior").forEach((p) => {
            let sk = "war";
            while (SKILLS[sk] && SKILLS[sk][2] && p.sk[SKILLS[sk][2]] != null)
              sk = SKILLS[sk][2];
            p.sk[sk] = (p.sk[sk] || 0) + xp;
          });
          const r = ruler();
          if (r && r.alive) {
            let rsk = "rule";
            while (
              SKILLS[rsk] &&
              SKILLS[rsk][2] &&
              r.sk[SKILLS[rsk][2]] != null
            )
              rsk = SKILLS[rsk][2];
            r.sk[rsk] = (r.sk[rsk] || 0) + 10;
          }
          log(
            "rod",
            "⚔️",
            "Турнир прославил воинов и показал стать правящего дома (+6 реп.).",
          );
          SFX.win();
          D.rod = 1;
        },
      },
    ],
  },
];

if (typeof registerEvents === "function") registerEvents(EVENTS_ERA4);
