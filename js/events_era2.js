"use strict";
import {
  FOOD_ORDER, JOBS, RES, SKILLS,
} from "./data.js";
import {
  S, addRes, age, alive, foodUnits, removeFood, stock,
} from "./state.js";
import {
  clamp,
} from "./core/calc.js";
import {
  esc,
} from "./core/format.js";
import {
  chance, irnd, pick,
} from "./core/rng.js";
import {
  bcount, has, knMult, log, militaryPower, namedWorkers, popTotal, rulingDyn, workersOf,
} from "./util.js";
import {
  SFX,
} from "./audio.js";
import {
  T, plantTrees, rebuildTerritory, stockAnimals, stockFish, takeTrees,
} from "./map.js";
import {
  killPerson,
} from "./people.js";
import {
  eraFoodCost, eraMetalOffer, eraScale, eraXpGain, hasEventPressure, registerEvents,
} from "./events.js";
import {
  D,
} from "./ui.js";


function applyForeignMasterLesson() {
  const pool = alive().filter(
    (p) =>
      p.id !== S.rulerId &&
      age(p) >= 12 &&
      ["smelter", "builder", "craft", "miner", "knap"].includes(p.job),
  );
  const targets = (
    pool.length
      ? pool
      : alive().filter((p) => p.id !== S.rulerId && age(p) >= 12 && p.job)
  ).slice(0, 3);
  targets.forEach((p) => {
    let sk = JOBS[p.job].sk;
    while (SKILLS[sk] && SKILLS[sk][2] && p.sk[SKILLS[sk][2]] != null)
      sk = SKILLS[sk][2];
    p.sk[sk] = (p.sk[sk] || 0) + 35;
  });
  const kn = Math.round((18 + S.era * 6) * knMult());
  S.knowledge += kn;
  log(
    "tech",
    "🧙",
    `Заморский мастер обучил ремесленников (${targets.map((x) => esc(x.name)).join(", ")}) и оставил чертежи (+${kn} 📚).`,
  );
  SFX.tech();
  D.people = 1;
}

const EVENTS_ERA2 = [
  {
    id: "clan_dispute",
    era: { min: 1, max: 6 },
    w: 5,
    cd: 36,
    cond: () =>
      Array.isArray(S.dyn) &&
      S.dyn.filter((d) => d && d.alive !== false).length >= 2,
    title: "Распря знатных родов",
    icon: "🏛️",
    wiki: "mechanics:dynasty",
    text: () => {
      const rd =
        rulingDyn() || S.dyn.find((d) => d && d.alive !== false) || S.dyn[0];
      const other = S.dyn
        .filter((d) => d && d.alive !== false && d.id !== rd.id)
        .sort((a, b) => b.rep - a.rep)[0];
      if (!other) return "Распря между родами утихла.";
      return `<b style="color:${other.color}">${esc(other.name)}</b> требует большего влияния в совете и лучших угодий, оспаривая первенство <b style="color:${rd.color}">${esc(rd.name)}</b>.`;
    },
    ch: [
      {
        t: "Поддержать правящий род",
        h: () => {
          const rd =
            rulingDyn() ||
            S.dyn.find((d) => d && d.alive !== false) ||
            S.dyn[0];
          return `${esc(rd.name)} +10 реп., соперники −8 реп., −4 ⚖️ согласия`;
        },
        fx: () => {
          const rd =
            rulingDyn() ||
            S.dyn.find((d) => d && d.alive !== false) ||
            S.dyn[0];
          const other = S.dyn
            .filter((d) => d && d.alive !== false && d.id !== rd.id)
            .sort((a, b) => b.rep - a.rep)[0];
          rd.rep = clamp(rd.rep + 10, 0, 200);
          if (other) {
            other.rep = clamp(other.rep - 8, 0, 200);
            other.relToRuler = clamp((other.relToRuler || 0) - 15, -100, 100);
          }
          S.stability = clamp(S.stability - 4, 0, 100);
          log(
            "rod",
            "👑",
            `Правитель поддержал <b>${esc(rd.name)}</b> в споре родов; ${other ? esc(other.name) : "соперники"} отступили с обидой.`,
          );
          D.rod = 1;
        },
      },

      {
        t: "Уступить часть мест соперникам",
        h: () => {
          const rd =
            rulingDyn() ||
            S.dyn.find((d) => d && d.alive !== false) ||
            S.dyn[0];
          const other = S.dyn
            .filter((d) => d && d.alive !== false && d.id !== rd.id)
            .sort((a, b) => b.rep - a.rep)[0];
          return `${other ? esc(other.name) : "Род"} +10 реп., ${esc(rd.name)} −6 реп., +4 ⚖️ согласия`;
        },
        fx: () => {
          const rd =
            rulingDyn() ||
            S.dyn.find((d) => d && d.alive !== false) ||
            S.dyn[0];
          const other = S.dyn
            .filter((d) => d && d.alive !== false && d.id !== rd.id)
            .sort((a, b) => b.rep - a.rep)[0];
          rd.rep = Math.max(1, rd.rep - 6);
          if (other) {
            other.rep = clamp(other.rep + 10, 0, 200);
            other.relToRuler = clamp((other.relToRuler || 0) + 15, -100, 100);
          }
          S.stability = clamp(S.stability + 4, 0, 100);
          log(
            "rod",
            "⚖️",
            `Совет расширен: <b>${other ? esc(other.name) : "соперники"}</b> получили голос, народ одобрил уступку (+4 ⚖️).`,
          );
          D.rod = 1;
        },
      },
      {
        t: "Скрепить союз дарами и пиром",
        h: () => {
          const fCost = 15 + S.stage * 8;
          const m = eraMetalOffer(4 + S.stage * 2);
          const kn = Math.round(12 * knMult());
          if (foodUnits() + 1e-6 < fCost)
            return `Не хватает пищи (нужно ${fCost})`;
          if (!m)
            return `Нужен металл для даров (${4 + S.stage * 2} стали/железа/бронзы/меди)`;
          return `−${fCost} пищи, −${m[1]} ${RES[m[0]][1]} · оба рода +5 реп., +6 ⚖️, +${kn} 📚`;
        },
        disabled: () =>
          foodUnits() + 1e-6 < 15 + S.stage * 8 ||
          !eraMetalOffer(4 + S.stage * 2),
        fx: () => {
          const fCost = 15 + S.stage * 8;
          const m = eraMetalOffer(4 + S.stage * 2);
          if (foodUnits() + 1e-6 < fCost || !m) return;
          removeFood(fCost);
          addRes(m[0], -m[1]);
          const rd =
            rulingDyn() ||
            S.dyn.find((d) => d && d.alive !== false) ||
            S.dyn[0];
          const other = S.dyn
            .filter((d) => d && d.alive !== false && d.id !== rd.id)
            .sort((a, b) => b.rep - a.rep)[0];
          rd.rep = clamp(rd.rep + 5, 0, 200);
          if (other) {
            other.rep = clamp(other.rep + 5, 0, 200);
            other.relToRuler = clamp((other.relToRuler || 0) + 12, -100, 100);
          }
          S.stability = clamp(S.stability + 6, 0, 100);
          const kn = Math.round(12 * knMult());
          S.knowledge += kn;
          log(
            "rod",
            "🤝",
            `Договор родов скреплён дарами и общим пиром (+5 реп. обоим, +6 ⚖️, +${kn} 📚).`,
          );
          SFX.win();
          D.rod = 1;
        },
      },
    ],
  },
  {
    id: "foreign_master",
    era: { min: 2, max: 4 },
    w: 5,
    cd: 34,
    cond: () =>
      alive().some((p) => p.id !== S.rulerId && age(p) >= 12 && p.job),
    title: "Заморский мастер",
    icon: "🧙",
    text: () =>
      "В поселение прибыл странствующий ремесленник из далёких земель. Он готов раскрыть тонкости плавки, кладки и счёта — если достойно оплатить его труд.",
    ch: [
      {
        t: "Нанять наставником для мастеров",
        h: () => {
          const fCost = 10 + S.stage * 4;
          const m = eraMetalOffer(5 + S.stage * 3);
          const kn = Math.round((18 + S.era * 6) * knMult());
          if (foodUnits() + 1e-6 < fCost)
            return `Не хватает пищи (нужно ${fCost})`;
          if (!m)
            return `Нужен металл (${5 + S.stage * 3} стали/железа/бронзы/меди)`;
          return `−${fCost} пищи, −${m[1]} ${RES[m[0]][1]} · +35 опыта работникам, +${kn} 📚`;
        },
        disabled: () =>
          foodUnits() + 1e-6 < 10 + S.stage * 4 ||
          !eraMetalOffer(5 + S.stage * 3),
        fx: () => {
          const fCost = 10 + S.stage * 4;
          const m = eraMetalOffer(5 + S.stage * 3);
          if (foodUnits() + 1e-6 < fCost || !m) return;
          removeFood(fCost);
          addRes(m[0], -m[1]);
          applyForeignMasterLesson();
        },
      },
      {
        t: "Нанять наставником за монеты",
        cond: () => has("coin") || stock("coins") > 0,
        h: () => {
          const cCost = 25 + S.stage * 15;
          const kn = Math.round((18 + S.era * 6) * knMult());
          return stock("coins") + 1e-6 >= cCost
            ? `−${cCost} 🪙 монет · +35 опыта работникам, +${kn} 📚`
            : `Не хватает монет (нужно ${cCost} 🪙)`;
        },
        disabled: () => stock("coins") + 1e-6 < 25 + S.stage * 15,
        fx: () => {
          const cCost = 25 + S.stage * 15;
          if (stock("coins") + 1e-6 < cCost) return;
          addRes("coins", -cCost);
          applyForeignMasterLesson();
        },
      },
      {
        t: "Записать его трактаты",
        h: () => {
          const fCost = 14 + S.stage * 5;
          const kn = Math.round((32 + S.era * 14) * knMult());
          return foodUnits() + 1e-6 >= fCost
            ? `−${fCost} ед. пищи · +${kn} 📚 к науке`
            : `Не хватает пищи (нужно ${fCost})`;
        },
        disabled: () => foodUnits() + 1e-6 < 14 + S.stage * 5,
        fx: () => {
          const fCost = 14 + S.stage * 5;
          if (foodUnits() + 1e-6 < fCost) return;
          removeFood(fCost);
          const kn = Math.round((32 + S.era * 14) * knMult());
          S.knowledge += kn;
          log(
            "tech",
            "📜",
            `Учёные записали все секреты странствующего мастера (+${kn} 📚).`,
          );
          SFX.tech();
        },
      },
      {
        t: "Отпустить с миром",
        h: "Без затрат · +3 📚 за беседу у костра",
        fx: () => {
          S.knowledge += 3;
          log("people", "🚶", "Заморский мастер переночевал и пошёл дальше.");
        },
      },
    ],
  },
  {
    id: "satrap_unrest",
    era: { min: 2, max: 4 },
    w: 5,
    cd: 38,
    cond: () =>
      S.world &&
      Array.isArray(S.world.ents) &&
      S.world.ents.some((e) => ["vassal", "conquered"].includes(e.status)),
    title: "Ропот в подчинённых землях",
    icon: "⚖️",
    wiki: "mechanics:trade",
    text: () => {
      const e = S.world.ents
        .filter((x) => ["vassal", "conquered"].includes(x.status))
        .sort((a, b) => a.rel - b.rel)[0];
      return `Старейшины земли <b>${esc(e.name)}</b> (лояльность ${Math.round(e.rel)}) жалуются на тяжесть дани и грозят закрыть ворота.`;
    },
    ch: [
      {
        t: "Смягчить дань и одарить старейшин",
        h: () => {
          const fCost = 15 + S.stage * 7;
          return foodUnits() + 1e-6 >= fCost
            ? `−${fCost} ед. пищи · +18 к лояльности соседа`
            : `Не хватает пищи (нужно ${fCost})`;
        },
        disabled: () => foodUnits() + 1e-6 < 15 + S.stage * 7,
        fx: () => {
          const fCost = 15 + S.stage * 7;
          const e = S.world.ents
            .filter((x) => ["vassal", "conquered"].includes(x.status))
            .sort((a, b) => a.rel - b.rel)[0];
          if (!e || foodUnits() + 1e-6 < fCost) return;
          removeFood(fCost);
          e.rel = clamp(e.rel + 18, -100, 100);
          log(
            "world",
            "🎁",
            `Посланцы успокоили старейшин <b>${esc(e.name)}</b> (+18 к лояльности).`,
          );
          D.world = 1;
        },
      },
      {
        t: "Привести гарнизон к порядку",
        h: () => {
          const wc = workersOf("warrior").count;
          if (wc < 1) return "Нет воинов!";
          const e = S.world.ents
            .filter((x) => ["vassal", "conquered"].includes(x.status))
            .sort((a, b) => a.rel - b.rel)[0];
          const rp = militaryPower(),
            tp = Math.max(4, (e ? e.mil : 4) * 0.8);
          const pct = Math.round(clamp(rp / (rp + tp), 0.25, 0.92) * 100);
          return `Шанс успеха ${pct}% · перемирие, +8 к отн. и опыт воинам / риск мятежа!`;
        },
        disabled: () => workersOf("warrior").count < 1,
        fx: () => {
          const e = S.world.ents
            .filter((x) => ["vassal", "conquered"].includes(x.status))
            .sort((a, b) => a.rel - b.rel)[0];
          if (!e || workersOf("warrior").count < 1) return;
          const rp = militaryPower(),
            tp = Math.max(4, e.mil * 0.8);
          const winP = clamp(rp / (rp + tp), 0.25, 0.92);
          if (chance(winP)) {
            e.rel = clamp(e.rel + 8, -100, 100);
            e.truceUntil = S.tick + 16;
            namedWorkers("warrior").forEach((p) => {
              let sk = "war";
              while (SKILLS[sk] && SKILLS[sk][2] && p.sk[SKILLS[sk][2]] != null)
                sk = SKILLS[sk][2];
              p.sk[sk] = (p.sk[sk] || 0) + 8;
            });
            log(
              "war",
              "🛡️",
              `Гарнизон навёл порядок в землях <b>${esc(e.name)}</b> (+8 к лояльности).`,
            );
          } else {
            e.rel = clamp(e.rel - 18, -100, 100);
            S.stability = clamp(S.stability - 4, 0, 100);
            log(
              "war",
              "🔥",
              `Жёсткие меры лишь озлобили народ <b>${esc(e.name)}</b> (−18 к лояльности).`,
            );
            SFX.war();
          }
          D.world = 1;
        },
      },
      {
        t: "Пропустить мимо ушей",
        h: "Без затрат · −14 к лояльности соседа, −2 ⚖️",
        fx: () => {
          const e = S.world.ents
            .filter((x) => ["vassal", "conquered"].includes(x.status))
            .sort((a, b) => a.rel - b.rel)[0];
          if (e) e.rel = clamp(e.rel - 14, -100, 100);
          S.stability = clamp(S.stability - 2, 0, 100);
          log(
            "world",
            "😠",
            `Недовольство в землях <b>${e ? esc(e.name) : "вассала"}</b> осталось без ответа.`,
          );
          D.world = 1;
        },
      },
    ],
  },
  {
    id: "bronze_iron_expedition",
    era: { min: 2, max: 4 },
    w: 4,
    cd: 42,
    cond: () =>
      !!eraMetalOffer(4 + S.stage * 2) ||
      stock("cloth") >= 6 + S.stage * 2 ||
      stock("hides") >= 6 + S.stage * 2,
    title: "Дальний караван",
    icon: "🐪",
    text: () =>
      "В дальние пределы отправляется купеческий караван. Излишки металла и полотна можно выгодно обменять на редкие манускрипты и провизию.",
    ch: [
      {
        t: "Снарядить богатый караван",
        h: () => {
          const m = eraMetalOffer(4 + S.stage * 2);
          const cCost = 6 + S.stage * 2;
          const useCloth = !m && stock("cloth") >= cCost;
          const kn = Math.round((42 + S.era * 16) * knMult());
          const gGain = 14 + S.stage * 6;
          if (!m && !useCloth)
            return `Нужно ${4 + S.stage * 2} металла или ${cCost} 🧵 ткани`;
          const payStr = m ? `${m[1]} ${RES[m[0]][1]}` : `${cCost} 🧵`;
          return `−${payStr} · +${kn} 📚, +${gGain} 🌾 зерна, +8 к отн. мирных соседей`;
        },
        disabled: () =>
          !eraMetalOffer(4 + S.stage * 2) && stock("cloth") < 6 + S.stage * 2,
        fx: () => {
          const m = eraMetalOffer(4 + S.stage * 2);
          const cCost = 6 + S.stage * 2;
          if (m) addRes(m[0], -m[1]);
          else if (stock("cloth") >= cCost) addRes("cloth", -cCost);
          else return;
          const kn = Math.round((42 + S.era * 16) * knMult());
          const gGain = 14 + S.stage * 6;
          S.knowledge += kn;
          addRes("grain", gGain);
          S.world.ents.forEach((e) => {
            if (["scouted", "trade", "ally"].includes(e.status))
              e.rel = clamp(e.rel + 8, -100, 100);
          });
          log(
            "world",
            "🐪",
            `Дальний караван вернулся с редкими свитками и зерном (+${kn} 📚, +${gGain} 🌾).`,
          );
          SFX.win();
          D.world = 1;
        },
      },
      {
        t: "Продать шкуры и глину",
        h: () => {
          const cost = 6 + S.stage * 2;
          const kn = Math.round((16 + S.era * 6) * knMult());
          const hasH = stock("hides") >= cost;
          const hasC = stock("clay") >= cost;
          if (!hasH && !hasC)
            return `Нужно ${cost} 🦌 шкур или ${cost} 🏺 глины`;
          return `−${cost} ${hasH ? "🦌" : "🏺"} · +${kn} 📚, +8 🍖`;
        },
        disabled: () => {
          const cost = 6 + S.stage * 2;
          return stock("hides") < cost && stock("clay") < cost;
        },
        fx: () => {
          const cost = 6 + S.stage * 2;
          if (stock("hides") >= cost) addRes("hides", -cost);
          else if (stock("clay") >= cost) addRes("clay", -cost);
          else return;
          const kn = Math.round((16 + S.era * 6) * knMult());
          S.knowledge += kn;
          addRes("meat", 8);
          log(
            "world",
            "🐪",
            `Караван удачно сбыл ремесленное сырьё (+${kn} 📚, +8 🍖).`,
          );
        },
      },
      {
        t: "Оставить товары на складе",
        h: "Без затрат · +1 ⚖️ за бережливость",
        fx: () => {
          S.stability = clamp(S.stability + 1, 0, 100);
          log("world", "📦", "Караван решили не отправлять.");
        },
      },
    ],
  },
  {
    id: "festival_games",
    era: { min: 2, max: 4 },
    w: 4,
    cd: 40,
    cond: () => popTotal() >= 12,
    title: "Игры и состязания",
    icon: "🏆",
    text: () =>
      "Народ просит устроить большие состязания — померяться силой в беге, метании копья и мудрости у общего костра.",
    ch: [
      {
        t: "Устроить великие игры",
        h: () => {
          const fCost = 18 + S.stage * 8;
          const wCost = 4 + S.stage * 2;
          if (foodUnits() + 1e-6 < fCost || stock("wood") < wCost)
            return `Нужно ${fCost} ед. пищи и ${wCost} 🌲 дерева`;
          return `−${fCost} пищи, −${wCost} 🌲 · +8 ⚖️, +8 реп. рода, +12 опыта воинам/мастерам, +6 к отн. соседей`;
        },
        disabled: () =>
          foodUnits() + 1e-6 < 18 + S.stage * 8 ||
          stock("wood") < 4 + S.stage * 2,
        fx: () => {
          const fCost = 18 + S.stage * 8;
          const wCost = 4 + S.stage * 2;
          if (foodUnits() + 1e-6 < fCost || stock("wood") < wCost) return;
          removeFood(fCost);
          addRes("wood", -wCost);
          S.stability = clamp(S.stability + 8, 0, 100);
          const rd = rulingDyn();
          if (rd) rd.rep = clamp(rd.rep + 8, 0, 200);
          alive()
            .filter(
              (p) =>
                p.id !== S.rulerId &&
                age(p) >= 12 &&
                ["warrior", "hunt", "builder", "craft"].includes(p.job),
            )
            .forEach((p) => {
              let sk = JOBS[p.job].sk;
              while (SKILLS[sk] && SKILLS[sk][2] && p.sk[SKILLS[sk][2]] != null)
                sk = SKILLS[sk][2];
              p.sk[sk] = (p.sk[sk] || 0) + 12;
            });
          S.world.ents.forEach((e) => {
            if (["scouted", "trade", "ally"].includes(e.status))
              e.rel = clamp(e.rel + 6, -100, 100);
          });
          log(
            "rod",
            "🏆",
            "Великие игры прославили державу среди соседей и закалили молодых бойцов (+8 ⚖️, +8 реп.).",
          );
          SFX.win();
          D.world = 1;
          D.rod = 1;
        },
      },
      {
        t: "Провести спор мудрецов и певцов",
        h: () => {
          const fCost = 8 + S.stage * 3;
          const kn = Math.round((22 + S.era * 10) * knMult());
          return foodUnits() + 1e-6 >= fCost
            ? `−${fCost} пищи · +${kn} 📚, +3 ⚖️, +12 опыта хранителям/учёным`
            : `Не хватает пищи (нужно ${fCost})`;
        },
        disabled: () => foodUnits() + 1e-6 < 8 + S.stage * 3,
        fx: () => {
          const fCost = 8 + S.stage * 3;
          if (foodUnits() + 1e-6 < fCost) return;
          removeFood(fCost);
          const kn = Math.round((22 + S.era * 10) * knMult());
          S.knowledge += kn;
          S.stability = clamp(S.stability + 3, 0, 100);
          alive()
            .filter(
              (p) =>
                p.id !== S.rulerId && ["keeper", "scientist"].includes(p.job),
            )
            .forEach((p) => {
              let sk = JOBS[p.job].sk;
              while (SKILLS[sk] && SKILLS[sk][2] && p.sk[SKILLS[sk][2]] != null)
                sk = SKILLS[sk][2];
              p.sk[sk] = (p.sk[sk] || 0) + 12;
            });
          log(
            "tech",
            "📜",
            `Поэтические и учёные диспуты принесли новые мысли (+${kn} 📚, +3 ⚖️).`,
          );
          SFX.tech();
        },
      },
      {
        t: "Ограничиться тихим обрядом",
        h: "Без затрат · +1 ⚖️",
        fx: () => {
          S.stability = clamp(S.stability + 1, 0, 100);
          log("rod", "🕯️", "Память предков почтили без больших расходов.");
        },
      },
    ],
  },
  {
    id: "tin_shortage",
    era: { min: 2, max: 4 },
    w: 5,
    cd: 38,
    cond: () => has("copper_t") || has("bronze_t") || bcount("forge") > 0,
    title: "Оловянный путь",
    icon: "⚪",
    text: () =>
      "Медь плавится исправно, но олово — камень редкий. Бродячие рудознатцы указывают на дальние скалы, где блестит оловянная порода.",
    ch: [
      {
        t: "Снарядить артель рудознатцев",
        h: () => {
          const fCost = eraFoodCost(8);
          const hasTool = stock("bronzetool") >= 1 || stock("axe") >= 1;
          const tCost = eraScale(3);
          if (foodUnits() + 1e-6 < fCost)
            return `Не хватает пищи (нужно ${fCost})`;
          if (!hasTool && stock("cord") < tCost)
            return `Нужен инструмент (🔨/🔧) или ${tCost} ➰ верёвки`;
          const ore = eraScale(5);
          return `−${fCost} пищи, −${hasTool ? (stock("bronzetool") >= 1 ? "1 🔧" : "1 🔨") : `${tCost} ➰`} · +${ore} ⚪ олова, +жила в породе`;
        },
        disabled: () =>
          foodUnits() + 1e-6 < eraFoodCost(8) ||
          (stock("bronzetool") < 1 &&
            stock("axe") < 1 &&
            stock("cord") < eraScale(3)),
        fx: () => {
          const fCost = eraFoodCost(8);
          const hasBt = stock("bronzetool") >= 1;
          const hasAx = !hasBt && stock("axe") >= 1;
          const tCost = eraScale(3);
          if (foodUnits() + 1e-6 < fCost) return;
          if (hasBt) addRes("bronzetool", -1);
          else if (hasAx) addRes("axe", -1);
          else if (stock("cord") >= tCost) addRes("cord", -tCost);
          else return;

          removeFood(fCost);
          const ore = eraScale(5);
          addRes("tinOre", ore);

          const land = T.cells.filter((c) => !c.water);
          const hills = land.filter(
            (c) => c.terr === "hill" || c.terr === "mount",
          );
          const pool = (hills.length ? hills : land).slice(0, 2);
          pool.forEach((c) => {
            c.min.tinOre = (c.min.tinOre || 0) + eraScale(25);
          });
          rebuildTerritory();

          const xp = eraXpGain(18);
          alive()
            .filter(
              (p) =>
                p.id !== S.rulerId &&
                ["miner", "smelter", "knap"].includes(p.job),
            )
            .forEach((p) => {
              let sk = JOBS[p.job].sk;
              while (SKILLS[sk] && SKILLS[sk][2] && p.sk[SKILLS[sk][2]] != null)
                sk = SKILLS[sk][2];
              p.sk[sk] = (p.sk[sk] || 0) + xp;
            });

          log(
            "people",
            "⚪",
            `Артель принесла ${ore} ед. оловянной руды и открыла новую жилу в угодьях.`,
          );
          SFX.craft();
          D.map = 1;
          D.people = 1;
        },
      },
      {
        t: "Выменять руду у горцев на утварь и кожу",
        h: () => {
          const pCost = Math.min(3, 1 + Math.floor(S.stage / 2));
          const lCost = eraScale(3);
          const tin = eraScale(4);
          const cop = eraScale(3);
          if (stock("pot") >= pCost)
            return `−${pCost} 🥘 горшков · +${tin} ⚪, +${cop} 🌰`;
          if (stock("leather") >= lCost)
            return `−${lCost} 👢 кожи · +${tin} ⚪, +${cop} 🌰`;
          return `Нужно ${pCost} 🥘 горшков или ${lCost} 👢 кожи`;
        },
        disabled: () =>
          stock("pot") < Math.min(3, 1 + Math.floor(S.stage / 2)) &&
          stock("leather") < eraScale(3),
        fx: () => {
          const pCost = Math.min(3, 1 + Math.floor(S.stage / 2));
          const lCost = eraScale(3);
          if (stock("pot") >= pCost) addRes("pot", -pCost);
          else if (stock("leather") >= lCost) addRes("leather", -lCost);
          else return;
          const tin = eraScale(4),
            cop = eraScale(3);
          addRes("tinOre", tin);
          addRes("copperOre", cop);
          log(
            "world",
            "⚖️",
            `Обмен с горцами принёс +${tin} ⚪ оловянной и +${cop} 🌰 медной руды.`,
          );
        },
      },
      {
        t: "Испытать новые меха и жар в кузнице",
        h: () => {
          const cCost = eraScale(3);
          const kn = Math.round((14 + S.era * 6) * knMult());
          return stock("coal") >= cCost
            ? `−${cCost} ⚫ угля · +${kn} 📚, +опыт металлургам`
            : `Не хватает угля (нужно ${cCost} ⚫)`;
        },
        disabled: () => stock("coal") < eraScale(3),
        fx: () => {
          const cCost = eraScale(3);
          if (stock("coal") < cCost) return;
          addRes("coal", -cCost);
          const kn = Math.round((14 + S.era * 6) * knMult());
          S.knowledge += kn;
          const xp = eraXpGain(16);
          namedWorkers("smelter").forEach((p) => {
            let sk = "smelt";
            while (SKILLS[sk] && SKILLS[sk][2] && p.sk[SKILLS[sk][2]] != null)
              sk = SKILLS[sk][2];
            p.sk[sk] = (p.sk[sk] || 0) + xp;
          });
          log(
            "tech",
            "🔥",
            `Опыты в кузнице научили лучше управлять жаром (+${kn} 📚).`,
          );
          SFX.tech();
        },
      },
    ],
  },
  {
    id: "clay_tablets",
    era: { min: 2, max: 4 },
    w: 5,
    cd: 36,
    cond: () => has("writing") || bcount("library") > 0,
    title: "Свод на глиняных табличках",
    icon: "🏺",
    wiki: "mechanics:knowledge",
    text: () =>
      "Бумаги ещё нет, а память рода ширится. Хранители и учёные просят обожжённой глины или выделанных кож, чтобы свести все знания воедино.",
    ch: [
      {
        t: "Обжечь клинописные таблички",
        h: () => {
          const clCost = eraScale(6);
          const coCost = eraScale(2);
          const kn = Math.round((28 + S.era * 12) * knMult());
          if (stock("clay") < clCost || stock("coal") < coCost)
            return `Нужно ${clCost} 🏺 глины и ${coCost} ⚫ угля`;
          return `−${clCost} 🏺, −${coCost} ⚫ · +${kn} 📚, +5 реп. рода, опыт учёным`;
        },
        disabled: () =>
          stock("clay") < eraScale(6) || stock("coal") < eraScale(2),
        fx: () => {
          const clCost = eraScale(6),
            coCost = eraScale(2);
          if (stock("clay") < clCost || stock("coal") < coCost) return;
          addRes("clay", -clCost);
          addRes("coal", -coCost);
          const kn = Math.round((28 + S.era * 12) * knMult());
          S.knowledge += kn;
          const rd = rulingDyn();
          if (rd) rd.rep = clamp(rd.rep + 5, 0, 200);
          const xp = eraXpGain(16);
          alive()
            .filter(
              (p) =>
                p.id !== S.rulerId && ["keeper", "scientist"].includes(p.job),
            )
            .forEach((p) => {
              let sk = JOBS[p.job].sk;
              while (SKILLS[sk] && SKILLS[sk][2] && p.sk[SKILLS[sk][2]] != null)
                sk = SKILLS[sk][2];
              p.sk[sk] = (p.sk[sk] || 0) + xp;
            });
          log(
            "tech",
            "🏺",
            `Полки заполнились обожжёнными табличками законов и расчётов (+${kn} 📚, +5 реп.).`,
          );
          SFX.tech();
          D.rod = 1;
        },
      },
      {
        t: "Сшить кожаные свитки и накормить писцов",
        h: () => {
          const lCost = eraScale(3);
          const fCost = eraScale(3);
          const hasBread = stock("bread") >= fCost;
          const hasCheese = !hasBread && stock("cheese") >= fCost;
          const kn = Math.round((24 + S.era * 10) * knMult());
          if (stock("leather") < lCost || (!hasBread && !hasCheese))
            return `Нужно ${lCost} 👢 кожи и ${fCost} 🍞 хлеба или 🧀 сыра`;
          return `−${lCost} 👢, −${fCost} ${hasBread ? "🍞" : "🧀"} · +${kn} 📚, +4 ⚖️ согласия`;
        },
        disabled: () =>
          stock("leather") < eraScale(3) ||
          (stock("bread") < eraScale(3) && stock("cheese") < eraScale(3)),
        fx: () => {
          const lCost = eraScale(3),
            fCost = eraScale(3);
          if (stock("leather") < lCost) return;
          if (stock("bread") >= fCost) addRes("bread", -fCost);
          else if (stock("cheese") >= fCost) addRes("cheese", -fCost);
          else return;
          addRes("leather", -lCost);
          const kn = Math.round((24 + S.era * 10) * knMult());
          S.knowledge += kn;
          S.stability = clamp(S.stability + 4, 0, 100);
          log(
            "rod",
            "📜",
            `Свитки летописи на тонкой коже укрепили память народа (+${kn} 📚, +4 ⚖️).`,
          );
          SFX.tech();
        },
      },
      {
        t: "Заучить предания устно",
        h: () => `Без затрат · +${Math.round(6 * knMult())} 📚`,
        fx: () => {
          const kn = Math.round(6 * knMult());
          S.knowledge += kn;
          log(
            "tech",
            "🕯️",
            `Хранители повторили старинные сказания (+${kn} 📚).`,
          );
        },
      },
    ],
  },
  {
    id: "flood_harbor",
    era: { min: 2, max: 4 },
    w: 4,
    cd: 42,
    cond: () => T && T.water,
    title: "Большая вода и ход рыбы",
    icon: "🌊",
    wiki: "mechanics:water",
    text: () =>
      "Большая вода разлилась по берегам: течение подмывает причалы, но в тихие заводи зашёл невиданный косяк рыбы.",
    ch: [
      {
        t: "Перекрыть заводь сетями",
        h: () => {
          const canFish = workersOf("fish").count > 0 || stock("net") >= 1;
          if (!canFish) return "Нужен хотя бы 1 рыбак или 🕸️ сеть";
          const catchAmt = eraScale(10);
          return `+${catchAmt} 🐟 рыбы, +опыт рыбакам (шанс износа сети/причала)`;
        },
        disabled: () => workersOf("fish").count === 0 && stock("net") < 1,
        fx: () => {
          const catchAmt = eraScale(10);
          addRes("fish", catchAmt);
          const xp = eraXpGain(14);
          namedWorkers("fish").forEach((p) => {
            let sk = "fish";
            while (SKILLS[sk] && SKILLS[sk][2] && p.sk[SKILLS[sk][2]] != null)
              sk = SKILLS[sk][2];
            p.sk[sk] = (p.sk[sk] || 0) + xp;
          });
          let note = "";
          if (stock("net") >= 1 && chance(0.35)) {
            addRes("net", -1);
            note = " Одна сеть порвалась в течении.";
          } else if (bcount("port") > 0 && S.bldCond) {
            S.bldCond.port = Math.max(25, (S.bldCond.port ?? 100) - 10);
            note = " Причал немного подмыло.";
          }
          log(
            "people",
            "🐟",
            `Рыбаки вытянули богатый улов (+${catchAmt} 🐟).${note}`,
          );
          SFX.splash();
          D.build = 1;
        },
      },
      {
        t: "Укрепить запруды и расчистить нерест",
        h: () => {
          const wCost = eraScale(6);
          const cCost = eraScale(2);
          if (stock("wood") < wCost || stock("cord") < cCost)
            return `Нужно ${wCost} 🌲 дерева и ${cCost} ➰ верёвки`;
          const fishAdd = eraScale(18);
          return `−${wCost} 🌲, −${cCost} ➰ · +${fishAdd} 🐟 в водоёмы, +3 ⚖️${bcount("port") > 0 ? ", починит порт" : ""}`;
        },
        disabled: () =>
          stock("wood") < eraScale(6) || stock("cord") < eraScale(2),
        fx: () => {
          const wCost = eraScale(6),
            cCost = eraScale(2);
          if (stock("wood") < wCost || stock("cord") < cCost) return;
          addRes("wood", -wCost);
          addRes("cord", -cCost);
          const fishAdd = eraScale(18);
          stockFish(fishAdd);
          if (bcount("port") > 0 && S.bldCond) S.bldCond.port = 100;
          if (bcount("fishpond") > 0 && S.bldCond) S.bldCond.fishpond = 100;
          S.stability = clamp(S.stability + 3, 0, 100);
          log(
            "people",
            "🐠",
            `Берега укреплены, а запруды наполнились мальком (+${fishAdd} рыбы в угодья, +3 ⚖️).`,
          );
          SFX.splash();
          D.map = 1;
          D.build = 1;
        },
      },
      {
        t: "Выслать парусные ладьи на разведку берегов",
        cond: () => bcount("port") > 0 || stock("sail") >= 1,
        h: () => {
          const kn = Math.round((20 + S.era * 8) * knMult());
          return `Есть порт/парус: +${kn} 📚, +8 к отн. мирных соседей, +опыт морякам`;
        },
        fx: () => {
          const kn = Math.round((20 + S.era * 8) * knMult());
          S.knowledge += kn;
          S.world.ents.forEach((e) => {
            if (["scouted", "trade", "ally"].includes(e.status))
              e.rel = clamp(e.rel + 8, -100, 100);
          });
          const xp = eraXpGain(15);
          namedWorkers("sailor").forEach((p) => {
            p.sk.sail = (p.sk.sail || 0) + xp;
          });
          log(
            "world",
            "⛵",
            `Ладьи обошли разлившиеся берега и привезли новые карты (+${kn} 📚).`,
          );
          SFX.win();
          D.world = 1;
        },
      },
    ],
  },
  {
    id: "herd_fair",
    era: { min: 2, max: 4 },
    w: 4,
    cd: 40,
    cond: () => has("domestication") || bcount("pen") > 0 || stock("bone") >= 5,
    title: "Ярмарка стад и резчиков",
    icon: "🦴",
    text: () =>
      "Пастухи пригнали приплод к загонам, а косторезы принесли полные короба кости. Можно навести порядок в хозяйстве и запастись впрок.",
    ch: [
      {
        t: "Пустить кость в ремесло и упряжь",
        h: () => {
          const bCost = eraScale(4);
          const wCost = eraScale(3);
          const kn = Math.round((12 + S.era * 4) * knMult());
          if (stock("bone") < bCost || stock("wood") < wCost)
            return `Нужно ${bCost} 🦴 кости и ${wCost} 🌲 дерева`;
          return `−${bCost} 🦴, −${wCost} 🌲 · +4 ⚖️, +${kn} 📚, опыт пастухам и ремесленникам`;
        },
        disabled: () =>
          stock("bone") < eraScale(4) || stock("wood") < eraScale(3),
        fx: () => {
          const bCost = eraScale(4),
            wCost = eraScale(3);
          if (stock("bone") < bCost || stock("wood") < wCost) return;
          addRes("bone", -bCost);
          addRes("wood", -wCost);
          S.stability = clamp(S.stability + 4, 0, 100);
          const kn = Math.round((12 + S.era * 4) * knMult());
          S.knowledge += kn;
          const xp = eraXpGain(14);
          alive()
            .filter(
              (p) =>
                p.id !== S.rulerId &&
                ["craft", "herder", "rancher", "farmer"].includes(p.job),
            )
            .forEach((p) => {
              let sk = JOBS[p.job].sk;
              while (SKILLS[sk] && SKILLS[sk][2] && p.sk[SKILLS[sk][2]] != null)
                sk = SKILLS[sk][2];
              p.sk[sk] = (p.sk[sk] || 0) + xp;
            });
          log(
            "people",
            "🦴",
            `Из кости вырезали иглы, гребни и детали упряжи (+4 ⚖️, +${kn} 📚).`,
          );
          SFX.craft();
        },
      },
      {
        t: "Сварить выдержанный сыр из молока",
        h: () => {
          const mCost = eraScale(5);
          const hCost = Math.max(1, Math.floor(eraScale(1)));
          const chGain = eraScale(3);
          if (stock("milk") < mCost || stock("herbs") < hCost)
            return `Нужно ${mCost} 🥛 молока и ${hCost} 🌿 трав`;
          return `−${mCost} 🥛, −${hCost} 🌿 · +${chGain} 🧀 сыра (хранится годами), +3 ⚖️`;
        },
        disabled: () =>
          stock("milk") < eraScale(5) ||
          stock("herbs") < Math.max(1, Math.floor(eraScale(1))),
        fx: () => {
          const mCost = eraScale(5),
            hCost = Math.max(1, Math.floor(eraScale(1)));
          if (stock("milk") < mCost || stock("herbs") < hCost) return;
          addRes("milk", -mCost);
          addRes("herbs", -hCost);
          const chGain = eraScale(3);
          addRes("cheese", chGain);
          S.stability = clamp(S.stability + 3, 0, 100);
          log(
            "people",
            "🧀",
            `Партия выдержанного сыра с травами уложена в хранилища (+${chGain} 🧀, +3 ⚖️).`,
          );
          SFX.craft();
        },
      },
      {
        t: "Выпустить молодняк в угодья",
        h: () => {
          const cost = eraScale(5);
          const hasG = stock("grain") >= cost;
          const hasF = !hasG && stock("fiber") >= cost;
          const addA = eraScale(6);
          if (!hasG && !hasF)
            return `Нужно ${cost} 🌾 зерна или ${cost} 🍃 волокна`;
          return `−${cost} ${hasG ? "🌾" : "🍃"} · +${addA} зверя в угодья, +${eraScale(2)} 🦌 шкур`;
        },
        disabled: () =>
          stock("grain") < eraScale(5) && stock("fiber") < eraScale(5),
        fx: () => {
          const cost = eraScale(5);
          if (stock("grain") >= cost) addRes("grain", -cost);
          else if (stock("fiber") >= cost) addRes("fiber", -cost);
          else return;
          const addA = eraScale(6);
          const hGain = eraScale(2);
          stockAnimals(addA);
          addRes("hides", hGain);
          log(
            "people",
            "🦌",
            `Молодняк выпущен на вольные тропы (+${addA} дичи в угодьях, +${hGain} 🦌 шкур).`,
          );
          D.map = 1;
        },
      },
    ],
  },
  {
    id: "charcoal_grove",
    era: { min: 2, max: 4 },
    w: 4,
    cd: 44,
    cond: () =>
      T && T.trees > 25 && (has("copper_t") || workersOf("wood").count > 0),
    title: "Угольные ямы и старая дубрава",
    icon: "⚫",
    text: () =>
      "Печи плавилен прожорливы: углежоги просят срубить и выжечь старую дубраву, а лесничие и травники призывают сберечь рощу.",
    ch: [
      {
        t: "Выжечь большую угольную яму",
        h: () => {
          const tCost = eraScale(8);
          if (T.trees < tCost + 5)
            return `В угодьях мало леса (нужно > ${tCost + 5} дер.)`;
          return `−${tCost} дер. в лесу · +${eraScale(6)} ⚫ угля, +${eraScale(5)} 🥢 палок, −3 ⚖️`;
        },
        disabled: () => !T || T.trees < eraScale(8) + 5,
        fx: () => {
          const tCost = eraScale(8);
          if (!T || T.trees < tCost + 5) return;
          takeTrees(tCost);
          const cGain = eraScale(6),
            sGain = eraScale(5);
          addRes("coal", cGain);
          addRes("sticks", sGain);
          S.stability = clamp(S.stability - 3, 0, 100);
          let note = "";
          const cand = alive().filter(
            (p) => p.id !== S.rulerId && age(p) >= 12,
          );
          if (cand.length && chance(0.25)) {
            const v = pick(cand);
            v.health = Math.max(10, v.health - 15);
            note = ` ${esc(v.name)} надышался угаром (−15 ❤️).`;
          }
          log(
            "people",
            "⚫",
            `Угольная яма дала жар для кузниц (+${cGain} ⚫, +${sGain} 🥢, −${tCost} дер.).${note}`,
          );
          D.map = 1;
        },
      },
      {
        t: "Пережечь валежник и посадить молодую рощу",
        h: () => {
          const sCost = eraScale(5);
          const fCost = eraScale(3);
          if (stock("sticks") < sCost || stock("fiber") < fCost)
            return `Нужно ${sCost} 🥢 палок и ${fCost} 🍃 волокна`;
          const trAdd = eraScale(10);
          return `−${sCost} 🥢, −${fCost} 🍃 · +${trAdd} дер. в лес, +${eraScale(2)} ⚫ угля, +3 ⚖️`;
        },
        disabled: () =>
          stock("sticks") < eraScale(5) || stock("fiber") < eraScale(3),
        fx: () => {
          const sCost = eraScale(5),
            fCost = eraScale(3);
          if (stock("sticks") < sCost || stock("fiber") < fCost) return;
          addRes("sticks", -sCost);
          addRes("fiber", -fCost);
          const trAdd = eraScale(10);
          const cGain = eraScale(2);
          plantTrees(trAdd);
          addRes("coal", cGain);
          S.stability = clamp(S.stability + 3, 0, 100);
          const xp = eraXpGain(14);
          alive()
            .filter(
              (p) => p.id !== S.rulerId && ["forester", "wood"].includes(p.job),
            )
            .forEach((p) => {
              let sk = JOBS[p.job].sk;
              while (SKILLS[sk] && SKILLS[sk][2] && p.sk[SKILLS[sk][2]] != null)
                sk = SKILLS[sk][2];
              p.sk[sk] = (p.sk[sk] || 0) + xp;
            });
          log(
            "people",
            "🌱",
            `Валежник сожгли с толком, а вырубку засадили саженцами (+${trAdd} дер., +${cGain} ⚫, +3 ⚖️).`,
          );
          D.map = 1;
        },
      },
      {
        t: "Отдать рощу травникам и собирателям",
        h: () =>
          `Без затрат · +${eraScale(4)} 🌿 трав, +${eraScale(5)} 🍃 волокна, опыт целителям`,
        fx: () => {
          const hGain = eraScale(4),
            fGain = eraScale(5);
          addRes("herbs", hGain);
          addRes("fiber", fGain);
          const xp = eraXpGain(12);
          namedWorkers("healer").forEach((p) => {
            let sk = "heal";
            while (SKILLS[sk] && SKILLS[sk][2] && p.sk[SKILLS[sk][2]] != null)
              sk = SKILLS[sk][2];
            p.sk[sk] = (p.sk[sk] || 0) + xp;
          });
          log(
            "people",
            "🌿",
            `В сбережённой дубраве собрали полный запас целебных трав (+${hGain} 🌿, +${fGain} 🍃).`,
          );
        },
      },
    ],
  },
  {
    id: "chariot_muster",
    era: { min: 2, max: 4 },
    w: 4,
    cd: 46,
    cond: () => has("chariot") || has("wheel_t") || stock("wheel") >= 1,
    title: "Смотр колесниц и обозов",
    icon: "☸️",
    wiki: "mechanics:war",
    text: () =>
      "Колёсные мастера выкатили лёгкие повозки и боевые колесницы. Решается, куда направить колёсный обоз — на рубежи, в стройку или в мастерскую.",
    ch: [
      {
        t: "Провести смотр колесниц на границе",
        h: () => {
          const fCost = eraFoodCost(6);
          const wCost = eraScale(2);
          if (foodUnits() + 1e-6 < fCost || stock("wood") < wCost)
            return `Нужно ${fCost} ед. пищи и ${wCost} 🌲 дерева`;
          return `−${fCost} пищи, −${wCost} 🌲 · отпугнёт набеги на 2 г., +6 реп. рода, опыт воинам`;
        },
        disabled: () =>
          foodUnits() + 1e-6 < eraFoodCost(6) || stock("wood") < eraScale(2),
        fx: () => {
          const fCost = eraFoodCost(6),
            wCost = eraScale(2);
          if (foodUnits() + 1e-6 < fCost || stock("wood") < wCost) return;
          removeFood(fCost);
          addRes("wood", -wCost);
          const rd = rulingDyn();
          if (rd) rd.rep = clamp(rd.rep + 6, 0, 200);
          S.world.ents.forEach((e) => {
            e.lastAiRaidTick = S.tick;
          });
          const xp = eraXpGain(16);
          namedWorkers("warrior").forEach((p) => {
            let sk = "war";
            while (SKILLS[sk] && SKILLS[sk][2] && p.sk[SKILLS[sk][2]] != null)
              sk = SKILLS[sk][2];
            p.sk[sk] = (p.sk[sk] || 0) + xp;
          });
          log(
            "war",
            "☸️",
            "Грохот колесниц вдоль рубежей отбил у соседей охоту к набегам на ближайшие годы (+6 реп.).",
          );
          SFX.win();
          D.rod = 1;
        },
      },
      {
        t: "Оковать повозки для каменоломен и строек",
        h: () => {
          const m = eraMetalOffer(eraScale(2));
          if (!m)
            return `Нужен металл (${eraScale(2)} стали/железа/бронзы/меди)`;
          const stGain = eraScale(6);
          return `−${m[1]} ${RES[m[0]][1]} · +${stGain} 🗿 камня${S.queue.length ? ", ускорит стройку" : ""}, опыт строителям`;
        },
        disabled: () => !eraMetalOffer(eraScale(2)),
        fx: () => {
          const m = eraMetalOffer(eraScale(2));
          if (!m) return;
          addRes(m[0], -m[1]);
          const stGain = eraScale(6);
          addRes("stone", stGain);
          if (S.queue.length > 0)
            S.queue[0].left = Math.max(0.1, S.queue[0].left - 3);
          const xp = eraXpGain(15);
          alive()
            .filter(
              (p) =>
                p.id !== S.rulerId &&
                ["builder", "miner", "knap"].includes(p.job),
            )
            .forEach((p) => {
              let sk = JOBS[p.job].sk;
              while (SKILLS[sk] && SKILLS[sk][2] && p.sk[SKILLS[sk][2]] != null)
                sk = SKILLS[sk][2];
              p.sk[sk] = (p.sk[sk] || 0) + xp;
            });
          log(
            "people",
            "🏗️",
            `Окованные повозки подвезли грузы из карьеров (+${stGain} 🗿).`,
          );
          SFX.craft();
          D.build = 1;
        },
      },
      {
        t: "Испытать новые оси в мастерской",
        h: () => {
          const wCost = eraScale(3),
            cCost = eraScale(2);
          const kn = Math.round((16 + S.era * 6) * knMult());
          if (stock("wood") < wCost || stock("cord") < cCost)
            return `Нужно ${wCost} 🌲 дерева и ${cCost} ➰ верёвки`;
          const wheelBonus = stock("wheel") < 3 ? ", +1 ☸️ колесо" : "";
          return `−${wCost} 🌲, −${cCost} ➰ · +${kn} 📚${wheelBonus}`;
        },
        disabled: () =>
          stock("wood") < eraScale(3) || stock("cord") < eraScale(2),
        fx: () => {
          const wCost = eraScale(3),
            cCost = eraScale(2);
          if (stock("wood") < wCost || stock("cord") < cCost) return;
          addRes("wood", -wCost);
          addRes("cord", -cCost);
          const kn = Math.round((16 + S.era * 6) * knMult());
          S.knowledge += kn;
          let gotW = false;
          if (stock("wheel") < 3) {
            addRes("wheel", 1);
            gotW = true;
          }
          log(
            "tech",
            "☸️",
            `Испытание новых осей дало точные чертежи (+${kn} 📚${gotW ? ", собрано ☸️ колесо" : ""}).`,
          );
          SFX.tech();
        },
      },
    ],
  },
  {
    id: "nomad_threat",
    era: { min: 2, max: 4 },
    w: 4,
    cd: 46,
    cond: () =>
      popTotal() >= 15 ||
      (typeof hasEventPressure === "function" &&
        hasEventPressure("nomad_threat")),
    title: "Всадники на рубежах",
    icon: "🐎",
    wiki: "mechanics:war",
    text: (v) =>
      v && v.fromPressure
        ? "Слухи о ваших полных складах и казне долетели до степи: конный отряд кочевников прощупывает рубежи, высматривая добычу."
        : "На горизонте поднялась пыль: конный отряд кочевников прощупывает ваши рубежи, высматривая добычу.",
    ch: [
      {
        t: "Вывести войско на перехват",
        h: () => {
          if (workersOf("warrior").count < 1) return "Нет воинов!";
          const rp = militaryPower(),
            tp = 8 + S.stage * 10;
          const pct = Math.round(clamp(rp / (rp + tp), 0.2, 0.92) * 100);
          return `Шанс победы ${pct}% · добыча шкур/мяса, +15 опыта воинам, +6 реп. рода`;
        },
        disabled: () => workersOf("warrior").count < 1,
        fx: () => {
          if (workersOf("warrior").count < 1) return;
          S.flags.lastCombat = S.tick;
          const rp = militaryPower(),
            tp = 8 + S.stage * 10;
          const winP = clamp(rp / (rp + tp), 0.2, 0.92);
          if (chance(winP)) {
            const loot = 8 + S.stage * 4;
            addRes("hides", loot);
            addRes("meat", loot);
            const rd = rulingDyn();
            if (rd) rd.rep = clamp(rd.rep + 6, 0, 200);
            S.stability = clamp(S.stability + 3, 0, 100);
            namedWorkers("warrior").forEach((p) => {
              let sk = "war";
              while (SKILLS[sk] && SKILLS[sk][2] && p.sk[SKILLS[sk][2]] != null)
                sk = SKILLS[sk][2];
              p.sk[sk] = (p.sk[sk] || 0) + 15;
            });
            log(
              "war",
              "⚔️",
              `Отряд кочевников разбит у рубежей! Захвачены трофеи (+${loot} 🦌, +${loot} 🍖, +6 реп.).`,
            );
            SFX.win();
          } else {
            if ((S.jobs.warrior || 0) > 0 && S.demo.a > 0) {
              S.jobs.warrior--;
              S.demo.a--;
              S.stats.deaths++;
            }
            namedWorkers("warrior").forEach((p) => {
              p.health = clamp(p.health - (14 + irnd(16)), 0, 100);
              if (p.health <= 0)
                killPerson(
                  p,
                  p.sex === "f"
                    ? "пала в стычке с кочевниками"
                    : "пал в стычке с кочевниками",
                );
            });
            S.stability = clamp(S.stability - 6, 0, 100);
            log(
              "war",
              "💔",
              "Кочевники прорвали заслон и ушли с награбленным, ранив защитников (−6 ⚖️).",
            );
            SFX.war();
          }
          D.people = 1;
        },
      },
      {
        t: "Нанять их в дозор и перенять приёмы",
        h: () => {
          const m = eraMetalOffer(4 + S.stage * 2);
          const cCost = 6 + S.stage * 3;
          const kn = Math.round((14 + S.era * 5) * knMult());
          if (!m && stock("cloth") < cCost)
            return `Нужно ${4 + S.stage * 2} металла или ${cCost} 🧵 ткани`;
          const payStr = m ? `${m[1]} ${RES[m[0]][1]}` : `${cCost} 🧵`;
          return `−${payStr} · мир, +${kn} 📚, +8 опыта воинам`;
        },
        disabled: () =>
          !eraMetalOffer(4 + S.stage * 2) && stock("cloth") < 6 + S.stage * 3,
        fx: () => {
          const m = eraMetalOffer(4 + S.stage * 2);
          const cCost = 6 + S.stage * 3;
          if (m) addRes(m[0], -m[1]);
          else if (stock("cloth") >= cCost) addRes("cloth", -cCost);
          else return;
          const kn = Math.round((14 + S.era * 5) * knMult());
          S.knowledge += kn;
          namedWorkers("warrior").forEach((p) => {
            let sk = "war";
            while (SKILLS[sk] && SKILLS[sk][2] && p.sk[SKILLS[sk][2]] != null)
              sk = SKILLS[sk][2];
            p.sk[sk] = (p.sk[sk] || 0) + 8;
          });
          log(
            "world",
            "🐎",
            `Всадники приняли плату, поделились приёмами верхового боя и ушли (+${kn} 📚).`,
          );
          SFX.tech();
        },
      },
      {
        t: "Укрыться в поселении",
        h: () =>
          bcount("walls") > 0
            ? "Стены защитят людей: −10% зерна/ягод, −4 ⚖️"
            : "Без стен разграбят окраины: −20% запасов пищи, −6 ⚖️",
        fx: () => {
          const hasW = bcount("walls") > 0;
          if (hasW) {
            addRes("grain", -stock("grain") * 0.1);
            addRes("berries", -stock("berries") * 0.1);
            S.stability = clamp(S.stability - 4, 0, 100);
            log(
              "war",
              "🧱",
              "Стены уберегли жителей, хоть кочевники и потоптали внешние поля.",
            );
          } else {
            FOOD_ORDER.forEach((f) => addRes(f, -stock(f) * 0.2));
            S.stability = clamp(S.stability - 6, 0, 100);
            log(
              "war",
              "🔥",
              "Без стен всадники разграбили окраинные амбары (−20% пищи, −6 ⚖️).",
            );
            SFX.raid();
          }
        },
      },
    ],
  },
  {
    id: "dynasty_monopoly",
    era: { min: 1, max: 6 },
    w: 4,
    cd: 42,
    cond: () => {
      if (!Array.isArray(S.dyn)) return false;
      const cnt = {};
      return S.dyn.some((d) => {
        if (!d || d.alive === false || !d.spec) return false;
        cnt[d.spec] = (cnt[d.spec] || 0) + 1;
        return cnt[d.spec] >= 2;
      });
    },
    title: "Тяжба цеховых родов",
    icon: "⚖️",
    wiki: "mechanics:dynasty",
    text: () => {
      const bySp = {};
      S.dyn.forEach((d) => {
        if (d && d.alive !== false && d.spec)
          (bySp[d.spec] || (bySp[d.spec] = [])).push(d);
      });
      const pair = Object.values(bySp).find((a) => a.length >= 2);
      if (!pair) return "Два рода спорят о первенстве в общем деле.";
      pair.sort((a, b) => b.rep - a.rep);
      const spName = JOBS[pair[0].spec] ? JOBS[pair[0].spec].n : pair[0].spec;
      return `<b style="color:${pair[0].color}">${esc(pair[0].name)}</b> и <b style="color:${pair[1].color}">${esc(pair[1].name)}</b> делят одно ремесло («${spName}») и требуют у правителя закрепить за ними первенство в деле.`;
    },
    ch: [
      {
        t: "Признать первенство старшего рода",
        h: "Сильнейший род +8 реп., соперник −6 реп., +2 ⚖️ согласия",
        fx: () => {
          const rd = rulingDyn();
          const bySp = {};
          S.dyn.forEach((d) => {
            if (d && d.alive !== false && d.spec)
              (bySp[d.spec] || (bySp[d.spec] = [])).push(d);
          });
          const pair = Object.values(bySp).find((a) => a.length >= 2);
          if (!pair) return;
          pair.sort((a, b) => b.rep - a.rep);
          const [w, l] = pair;
          w.rep = clamp(w.rep + 8, 0, 200);
          l.rep = Math.max(1, l.rep - 6);
          if (!rd || w.id !== rd.id)
            w.relToRuler = clamp((w.relToRuler || 0) + 12, -100, 100);
          if (!rd || l.id !== rd.id)
            l.relToRuler = clamp((l.relToRuler || 0) - 14, -100, 100);
          S.stability = clamp(S.stability + 2, 0, 100);
          log(
            "rod",
            "🏛️",
            `В споре цехов поддержан <b>${esc(w.name)}</b> (+8 реп.); <b>${esc(l.name)}</b> отступил недовольным.`,
          );
          D.rod = 1;
        },
      },
      {
        t: "Поддержать младший род против монополии",
        h: "Младший род +8 реп. (+14 к отн.), старший −12 к отн.",
        fx: () => {
          const rd = rulingDyn();
          const bySp = {};
          S.dyn.forEach((d) => {
            if (d && d.alive !== false && d.spec)
              (bySp[d.spec] || (bySp[d.spec] = [])).push(d);
          });
          const pair = Object.values(bySp).find((a) => a.length >= 2);
          if (!pair) return;
          pair.sort((a, b) => b.rep - a.rep);
          const [w, l] = pair;
          l.rep = clamp(l.rep + 8, 0, 200);
          if (!rd || l.id !== rd.id)
            l.relToRuler = clamp((l.relToRuler || 0) + 14, -100, 100);
          if (!rd || w.id !== rd.id)
            w.relToRuler = clamp((w.relToRuler || 0) - 12, -100, 100);
          log(
            "rod",
            "⚖️",
            `Правитель ограничил монополию: <b>${esc(l.name)}</b> получил поддержку и защиту (+8 реп.).`,
          );
          D.rod = 1;
        },
      },
      {
        t: "Свести мастеров к обмену опытом",
        h: () => {
          const fCost = 10 + S.stage * 5;
          const kn = Math.round((15 + S.era * 6) * knMult());
          return foodUnits() + 1e-6 >= fCost
            ? `−${fCost} пищи · оба рода +4 реп., +12 к мастерству, +${kn} 📚, +4 ⚖️`
            : `Не хватает пищи (нужно ${fCost})`;
        },
        disabled: () => foodUnits() + 1e-6 < 10 + S.stage * 5,
        fx: () => {
          const fCost = 10 + S.stage * 5;
          if (foodUnits() + 1e-6 < fCost) return;
          removeFood(fCost);
          const bySp = {};
          S.dyn.forEach((d) => {
            if (d && d.alive !== false && d.spec)
              (bySp[d.spec] || (bySp[d.spec] = [])).push(d);
          });
          const pair = Object.values(bySp).find((a) => a.length >= 2);
          if (pair) {
            pair.slice(0, 2).forEach((x) => {
              x.rep = clamp(x.rep + 4, 0, 200);
              if (!x.skillPool) x.skillPool = {};
              x.skillPool[x.spec] = Math.min(
                360,
                (x.skillPool[x.spec] || 0) + 12,
              );
              x.relToRuler = clamp((x.relToRuler || 0) + 8, -100, 100);
            });
          }
          const kn = Math.round((15 + S.era * 6) * knMult());
          S.knowledge += kn;
          S.stability = clamp(S.stability + 4, 0, 100);
          log(
            "tech",
            "🤝",
            `Совет мастеров примирил соперничающие рода (+12 к цеховому опыту, +${kn} 📚, +4 ⚖️).`,
          );
          SFX.tech();
          D.rod = 1;
        },
      },
    ],
  },
  {
    id: "dynasty_gift_council",
    era: { min: 1, max: 6 },
    w: 4,
    cd: 38,
    cond: () => {
      const rd = rulingDyn();
      return (
        rd &&
        Array.isArray(S.dyn) &&
        S.dyn.some((d) => d && d.alive !== false && d.id !== rd.id)
      );
    },
    title: "Просьба рода о покровительстве",
    icon: "🕯️",
    wiki: "mechanics:dynasty",
    text: () => {
      const rd = rulingDyn();
      const other = S.dyn
        .filter((d) => d && d.alive !== false && (!rd || d.id !== rd.id))
        .sort((a, b) => (a.relToRuler || 0) - (b.relToRuler || 0))[0];
      return `Старейшины <b style="color:${other.color}">${esc(other.name)}</b> (отношения ${Math.round(other.relToRuler || 0)}) ждут знака расположения от правящего очага.`;
    },
    ch: [
      {
        t: "Устроить приём и укрепить союз",
        h: () => {
          const fCost = 10 + S.stage * 5;
          return foodUnits() + 1e-6 >= fCost
            ? `−${fCost} пищи · +18 к отношениям с родом, +4 реп. роду, +3 ⚖️`
            : `Не хватает пищи (нужно ${fCost})`;
        },
        disabled: () => foodUnits() + 1e-6 < 10 + S.stage * 5,
        fx: () => {
          const fCost = 10 + S.stage * 5;
          const rd = rulingDyn();
          const other = S.dyn
            .filter((d) => d && d.alive !== false && (!rd || d.id !== rd.id))
            .sort((a, b) => (a.relToRuler || 0) - (b.relToRuler || 0))[0];
          if (!other || foodUnits() + 1e-6 < fCost) return;
          removeFood(fCost);
          other.relToRuler = clamp((other.relToRuler || 0) + 18, -100, 100);
          other.rep = clamp(other.rep + 4, 0, 200);
          S.stability = clamp(S.stability + 3, 0, 100);
          log(
            "rod",
            "🤝",
            `Тёплый приём укрепил союз с <b>${esc(other.name)}</b> (+18 к отношениям, +3 ⚖️).`,
          );
          D.rod = 1;
        },
      },
      {
        t: "Напомнить о первенстве правителя",
        h: "Правящий род +4 реп., но проситель охладеет (−10 к отношениям)",
        fx: () => {
          const rd = rulingDyn();
          const other = S.dyn
            .filter((d) => d && d.alive !== false && (!rd || d.id !== rd.id))
            .sort((a, b) => (a.relToRuler || 0) - (b.relToRuler || 0))[0];
          if (rd) rd.rep = clamp(rd.rep + 4, 0, 200);
          if (other)
            other.relToRuler = clamp((other.relToRuler || 0) - 10, -100, 100);
          log(
            "rod",
            "👑",
            `Старейшин <b>${other ? esc(other.name) : "рода"}</b> отпустили с сухим напоминанием о старшинстве.`,
          );
          D.rod = 1;
        },
      },
    ],
  },
];

if (typeof registerEvents === "function") registerEvents(EVENTS_ERA2);
