"use strict";
import {
  S, addRes, lvl, ruler, stock,
} from "./state.js";
import {
  clamp,
} from "./core/calc.js";
import {
  bcount, has, knMult, log, rulingDyn,
} from "./util.js";
import {
  SFX,
} from "./audio.js";
import {
  registerEvents,
} from "./events.js";
import {
  D,
} from "./ui.js";


const EVENTS_ERA3 = [
  {
    id: "great_road",
    era: { min: 3, max: 4 },
    w: 4,
    cd: 44,
    cond: () => S.stage >= 1,
    title: "Мощение большого тракта",
    icon: "🛣️",
    text: () =>
      "В распутицу повозки вязнут на подступах к поселению. Инженеры и каменщики предлагают укрепить главный тракт и водостоки.",
    ch: [
      {
        t: "Вымостить камнем",
        h: () => {
          const sCost = 20 + S.stage * 8;
          const wCost = 10 + S.stage * 4;
          const kn = Math.round(24 * knMult());
          if (stock("stone") < sCost || stock("wood") < wCost)
            return `Нужно ${sCost} 🗿 камня и ${wCost} 🌲 дерева`;
          return `−${sCost} 🗿, −${wCost} 🌲 · +4 ⚖️, +${kn} 📚, +6 к отн. друзей${S.queue.length ? ", ускорит стройку" : ""}`;
        },
        disabled: () =>
          stock("stone") < 20 + S.stage * 8 || stock("wood") < 10 + S.stage * 4,
        fx: () => {
          const sCost = 20 + S.stage * 8;
          const wCost = 10 + S.stage * 4;
          if (stock("stone") < sCost || stock("wood") < wCost) return;
          addRes("stone", -sCost);
          addRes("wood", -wCost);
          S.stability = clamp(S.stability + 4, 0, 100);
          const kn = Math.round(24 * knMult());
          S.knowledge += kn;
          if (S.queue.length > 0)
            S.queue[0].left = Math.max(0.1, S.queue[0].left - 4);
          S.world.ents.forEach((e) => {
            if (["trade", "ally"].includes(e.status))
              e.rel = clamp(e.rel + 6, -100, 100);
          });
          log(
            "people",
            "🛣️",
            `Каменный тракт проложен! Повозки идут без задержек (+4 ⚖️, +${kn} 📚).`,
          );
          SFX.craft();
          D.world = 1;
          D.build = 1;
        },
      },
      {
        t: "Проложить деревянные гати",
        h: () => {
          const wCost = 18 + S.stage * 6;
          const kn = Math.round(10 * knMult());
          return stock("wood") >= wCost
            ? `−${wCost} 🌲 дерева · +2 ⚖️, +${kn} 📚, +3 к отн. торговцев`
            : `Не хватает дерева (нужно ${wCost} 🌲)`;
        },
        disabled: () => stock("wood") < 18 + S.stage * 6,
        fx: () => {
          const wCost = 18 + S.stage * 6;
          if (stock("wood") < wCost) return;
          addRes("wood", -wCost);
          S.stability = clamp(S.stability + 2, 0, 100);
          const kn = Math.round(10 * knMult());
          S.knowledge += kn;
          S.world.ents.forEach((e) => {
            if (e.status === "trade") e.rel = clamp(e.rel + 3, -100, 100);
          });
          log("people", "🪵", `Дорогу выстлали брёвнами (+2 ⚖️, +${kn} 📚).`);
          D.world = 1;
        },
      },
      {
        t: "Отложить до сухих времён",
        h: "Без затрат · −3 ⚖️ и недовольство торговцев (−3)",
        fx: () => {
          S.stability = clamp(S.stability - 3, 0, 100);
          S.world.ents.forEach((e) => {
            if (e.status === "trade") e.rel = clamp(e.rel - 3, -100, 100);
          });
          log("people", "🌧️", "Распутица замедлила обозы и вызвала ропот.");
        },
      },
    ],
  },
  {
    id: "temple_schism",
    era: { min: 3, max: 4 },
    w: 4,
    cd: 50,
    cond: () => has("philosophy") || bcount("temple") > 0,
    title: "Спор жрецов и философов",
    icon: "🦉",
    text: () =>
      "На площади спорят две школы мысли: жрецы требуют строгого соблюдения обрядов, а философы призывают поверять всё числом и опытом.",
    ch: [
      {
        t: "Поддержать философов и опыт",
        h: () => {
          const kn = Math.round((36 + S.era * 14) * knMult());
          return `+${kn} 📚 к науке, но жрецы недовольны (−5 ⚖️ согласия)`;
        },
        fx: () => {
          const kn = Math.round((36 + S.era * 14) * knMult());
          S.knowledge += kn;
          S.stability = clamp(S.stability - 5, 0, 100);
          log(
            "tech",
            "🦉",
            `Правитель встал на сторону философов и вольной мысли (+${kn} 📚, −5 ⚖️).`,
          );
          SFX.tech();
        },
      },
      {
        t: "Поддержать древние обряды",
        h: () => {
          const hCost = 4 + S.stage * 2;
          return stock("herbs") >= hCost
            ? `−${hCost} 🌿 трав для храмов · +8 ⚖️ согласия, +4 репутации рода`
            : "+5 ⚖️ согласия, +2 репутации рода";
        },
        fx: () => {
          const hCost = 4 + S.stage * 2;
          const usedHerbs = stock("herbs") >= hCost;
          if (usedHerbs) addRes("herbs", -hCost);
          S.stability = clamp(S.stability + (usedHerbs ? 8 : 5), 0, 100);
          const rd = rulingDyn();
          if (rd) rd.rep = clamp(rd.rep + (usedHerbs ? 4 : 2), 0, 200);
          log(
            "rod",
            "🏛️",
            "Уважение к заветам предков укрепило порядок в державе.",
          );
        },
      },
      {
        t: "Утвердить равный закон и диспут",
        cond: () => {
          const r = ruler();
          return (
            has("law") ||
            (r && (lvl(r, "rule") >= 4 || r.traits.includes("wise")))
          );
        },
        h: () => {
          const kn = Math.round((18 + S.era * 8) * knMult());
          return `Доступно по Праву/Мудрости: +4 ⚖️ и +${kn} 📚`;
        },
        fx: () => {
          const kn = Math.round((18 + S.era * 8) * knMult());
          S.stability = clamp(S.stability + 4, 0, 100);
          S.knowledge += kn;
          log(
            "rod",
            "📜",
            `Мудрый указ примирил храмы и учёные школы (+4 ⚖️, +${kn} 📚).`,
          );
          SFX.win();
        },
      },
    ],
  },
];

if (typeof registerEvents === "function") registerEvents(EVENTS_ERA3);
