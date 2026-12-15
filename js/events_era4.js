"use strict";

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
];

if (typeof registerEvents === "function") registerEvents(EVENTS_ERA4);

if (typeof module !== "undefined" && module.exports) {
  Object.assign(globalThis, { EVENTS_ERA4 });
  module.exports = { EVENTS_ERA4 };
}
