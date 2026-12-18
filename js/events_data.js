"use strict";
import {
  ANIMALS, FOOD_ORDER, JOBS, NAMES_F, NAMES_M, RES,
  SKILLS, TRAITS,
} from "./data.js";
import {
  S, addRes, age, alive, byId, foodUnits, lvl, removeFood, ruler, stock,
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
  bcount, capJobsToAdults, has, housingCap, isPlayerControlled, jlvl, jobReady, kidsOf, knMult, log, militaryPower, namedWorkers, popTotal, rulingDyn, toast, workersOf,
} from "./util.js";
import {
  saveGamePrefs,
} from "./storage.js";
import {
  SFX,
} from "./audio.js";
import {
  T, claimRadius, huntOnce, nearestEntToTile, rebuildTerritory, takeTrees,
} from "./map.js";
import {
  heirCandidates, heirRelationLabel, killPerson, newPerson,
} from "./people.js";
import {
  assignApprentices, bestJobFor, evolvePersonJob, rankJobsFor,
} from "./professions.js";
import {
  ensureAutoCfg,
} from "./automation.js";
import {
  hasEventPressure, triggerEventById,
} from "./events.js";
import {
  D,
} from "./ui.js";


/* ============================ ДАННЫЕ ИВЕНТОВ: массив EVENTS + хелперы волчьих рейдов wolfRaidStock/wolfInflictInjury (перенесено из events.js; оркестратор triggerEventById/maybeEvent/resolveChoice + era-инфра остаются в events.js) ============================ */
const EVENTS = [
  {
    id: "evolveChoice",
    w: 0,
    cond: () => false,
    title: "Выбор новой стези",
    icon: "🧬",
    wiki: "mechanics:legacy",
    text: (v) => {
      const p = byId(v.pid);
      if (!p || !p.alive) return "Мастер скончался до совершения выбора.";
      const curJ = JOBS[p.job] ? JOBS[p.job].n : "ремесленник";
      return `<b>${esc(p.name)}</b> достигает вершины мастерства в деле «${curJ}». Перед мастером открывается выбор нового жизненного пути.`;
    },
    ch: [
      {
        t: (v) => v.opt1Title || "Первый путь",
        cond: (v) => !!v.opt1Job && !!byId(v.pid) && byId(v.pid).alive,
        h: (v) =>
          `Освоить профессию «${JOBS[v.opt1Job] ? JOBS[v.opt1Job].n : v.opt1Job}» и открыть её поселению`,
        fx: (v) => {
          const p = byId(v.pid);
          if (
            p &&
            p.alive &&
            v.opt1Job &&
            typeof evolvePersonJob === "function"
          ) {
            evolvePersonJob(p, v.opt1Job);
          }
        },
      },
      {
        t: (v) => v.opt2Title || "Второй путь",
        cond: (v) => !!v.opt2Job && !!byId(v.pid) && byId(v.pid).alive,
        h: (v) =>
          `Освоить профессию «${JOBS[v.opt2Job] ? JOBS[v.opt2Job].n : v.opt2Job}» и открыть её поселению`,
        fx: (v) => {
          const p = byId(v.pid);
          if (
            p &&
            p.alive &&
            v.opt2Job &&
            typeof evolvePersonJob === "function"
          ) {
            evolvePersonJob(p, v.opt2Job);
          }
        },
      },
      {
        t: "Остаться в текущей профессии",
        cond: (v) => !!byId(v.pid) && byId(v.pid).alive,
        h: "Отложить эволюцию и продолжать привычный труд",
        fx: (v) => {
          const p = byId(v.pid);
          if (p) {
            p.evolveDeclinedJob = p.job;
            if (typeof log === "function") {
              log(
                "people",
                "⏳",
                `${esc(p.name)} решает пока продолжать своё привычное ремесло.`,
              );
            }
          }
        },
      },
      {
        t: "Помянуть мастера",
        cond: (v) => !byId(v.pid) || !byId(v.pid).alive,
        h: "Мастер не дожил до выбора",
        fx: () => {},
      },
    ],
  },
  {
    id: "wanderers",
    w: 5,
    cd: 20,
    cond: () => popTotal() < 40 && popTotal() < housingCap() && S.tick > 16,
    title: "Странники у костра",
    icon: "👣",
    wiki: "mechanics:food",
    text: () => "Из тумана выходит горстка путников — люди без рода и племени.",
    ch: [
      {
        t: "Принять",
        h: () => {
          const free = Math.max(0, housingCap() - popTotal());
          if (free <= 0) return "Нет свободных мест в жилье";
          if (free === 1) return "+1 взрослый (+2 ⚖️)";
          if (free === 2) return "+2 взрослых (+2 ⚖️)";
          return "+2–3 взрослых (+2 ⚖️)";
        },
        disabled: () => housingCap() <= popTotal(),
        fx: () => {
          const free = Math.max(0, housingCap() - popTotal());
          const n = Math.min(2 + irnd(2), free);
          if (n <= 0) return;
          S.demo.a += n;
          S.stability = clamp(S.stability + 2, 0, 100);
          log(
            "people",
            "👣",
            `К вашему костру присоединились странники (${n} чел.).`,
          );
          D.people = 1;
          D.settle = 1;
          D.status = 1;
        },
      },
      {
        t: "Прогнать",
        h: "Отказ чужакам (−2 ⚖️)",
        fx: () => {
          S.stability = clamp(S.stability - 2, 0, 100);
          log("people", "🚶", "Странники ушли обратно в туман.");
        },
      },
    ],
  },
  {
    id: "matchmake",
    w: 6,
    cd: 30,
    cond: () => {
      const r = ruler();
      return r && r.alive && r.spouse == null && age(r) < 50;
    },
    title: "Сватовство",
    icon: "💞",
    wiki: "mechanics:dynasty",
    text: () => "Старейшины предлагают брачный союз с соседним племенем.",
    ch: [
      {
        t: "Сыграть свадьбу",
        h: (v) => {
          const cost =
            v.dueFood != null
              ? v.dueFood
              : Math.max(12 + S.stage * 5, Math.round(popTotal() * 1.0));
          return foodUnits() + 1e-6 >= cost
            ? `−${cost} ед. пищи · супруг(а), союз с соседом (+20 отн.)`
            : `Не хватает пищи на свадебный пир (нужно ${cost})`;
        },
        disabled: (v) => {
          const cost =
            v.dueFood != null
              ? v.dueFood
              : Math.max(12 + S.stage * 5, Math.round(popTotal() * 1.0));
          return foodUnits() + 1e-6 < cost;
        },
        fx: (v) => {
          const cost =
            v.dueFood != null
              ? v.dueFood
              : Math.max(12 + S.stage * 5, Math.round(popTotal() * 1.0));
          if (foodUnits() + 1e-6 < cost) return;
          removeFood(cost);
          const r = ruler();
          if (!r || !r.alive) return;
          const nm = pick(r.sex === "m" ? NAMES_F : NAMES_M);
          const sp = newPerson({
            name: nm,
            sex: r.sex === "m" ? "f" : "m",
            age: 17 + irnd(6),
            sk: { craft: 24, gather: 20 },
            traits: ["kind"],
            dyn: r.dyn,
          });
          sp.spouse = r.id;
          r.spouse = sp.id;
          const candidates = S.world.ents.filter(
            (e) =>
              e.status !== "war" &&
              !["conquered", "assimilated"].includes(e.status),
          );
          const targetNb = candidates.length ? pick(candidates) : null;
          if (targetNb) {
            targetNb.rel = clamp(targetNb.rel + 20, -100, 100);
            if (targetNb.status === "wild") targetNb.status = "scouted";
            log(
              "rod",
              "💞",
              `Династический брак: <b>${esc(nm)}</b> из земель «${esc(targetNb.name)}». Отношения с соседом окрепли (+20).`,
            );
          } else {
            log(
              "rod",
              "💞",
              `Свадьба: у очага появилась пара — <b>${esc(nm)}</b>.`,
            );
          }
          SFX.birth();
          D.rod = 1;
          D.people = 1;
        },
      },
      {
        t: "Не до того",
        h: "Род остаётся без пары",
        fx: () => {
          log("rod", "🚶", "Сватовство отклонено.");
        },
      },
    ],
  },
  {
    id: "rulerSick",
    w: 4,
    cd: 40,
    cond: () => {
      const r = ruler();
      return (
        r &&
        r.alive &&
        (age(r) > 30 ||
          (typeof hasEventPressure === "function" &&
            hasEventPressure("rulerSick")))
      );
    },
    title: "Хворь правителя",
    icon: "🤒",
    text: (v) => {
      const r = ruler();
      const note =
        v && (v.fromPressure === "bone_dump" || v.fromPressure === "food_rot")
          ? "Из-за нечистот в поселении "
          : "";
      return `${note}${esc(r.name)} ${r.sex === "f" ? "слегла" : "слёг"} с сильным жаром.`;
    },
    ch: [
      {
        t: "Лечить травами",
        h: (v) => {
          const needH = v.dueHerbs != null ? v.dueHerbs : 2 + S.stage;
          if (stock("herbs") + 1e-6 < needH)
            return `Нет трав (нужно ${needH} 🌿)`;
          const he = workersOf("healer");
          const r = ruler();
          const bestNamed = he.named.reduce(
            (max, p) => Math.max(max, lvl(p, "heal")),
            0,
          );
          const pct = Math.round(
            clamp(
              0.4 +
                (bestNamed > 0
                  ? Math.min(0.35, bestNamed * 0.07)
                  : he.count > 0
                    ? 0.08
                    : 0) +
                (has("medicine") ? 0.15 : 0) +
                (r && r.traits.includes("lucky") ? 0.08 : 0),
              0.4,
              0.95,
            ) * 100,
          );
          return `−${needH} 🌿 травы · шанс успеха ${pct}% (зависит от уровня целителя)`;
        },
        disabled: (v) => {
          const needH = v.dueHerbs != null ? v.dueHerbs : 2 + S.stage;
          return stock("herbs") + 1e-6 < needH;
        },
        fx: (v) => {
          const needH = v.dueHerbs != null ? v.dueHerbs : 2 + S.stage;
          const r = ruler();
          if (!r || !r.alive || stock("herbs") + 1e-6 < needH) return;
          addRes("herbs", -needH);
          const he = workersOf("healer");
          const bestNamed = he.named.reduce(
            (max, p) => Math.max(max, lvl(p, "heal")),
            0,
          );
          const pSuccess = clamp(
            0.4 +
              (bestNamed > 0
                ? Math.min(0.35, bestNamed * 0.07)
                : he.count > 0
                  ? 0.08
                  : 0) +
              (has("medicine") ? 0.15 : 0) +
              (r.traits.includes("lucky") ? 0.08 : 0),
            0.4,
            0.95,
          );
          if (chance(pSuccess)) {
            namedWorkers("healer").forEach((hl) => {
              let sk = "heal";
              while (
                SKILLS[sk] &&
                SKILLS[sk][2] &&
                hl.sk[SKILLS[sk][2]] != null
              )
                sk = SKILLS[sk][2];
              hl.sk[sk] = (hl.sk[sk] || 0) + 6;
            });
            r.health = clamp(r.health + 10, 0, 100);
            log(
              "rod",
              "🌿",
              "Травы поставили правителя на ноги (+10 ❤️, целители получили опыт).",
            );
          } else {
            r.health -= 30;
            log(
              "rod",
              "🤒",
              "Травы не сбили жар — состояние правителя ухудшилось.",
            );
            if (r.health <= 0)
              killPerson(
                r,
                r.sex === "f" ? "умерла от болезни" : "умер от болезни",
              );
          }
        },
      },
      {
        t: "Уповать на духов",
        h: "Риск",
        fx: () => {
          const r = ruler();
          S.stability = clamp(S.stability + 4, 0, 100);
          if (chance(0.55)) r.health = clamp(r.health + 5, 0, 100);
          else {
            r.health -= 25;
            if (r.health <= 0)
              killPerson(
                r,
                r.sex === "f" ? "угасла от болезни" : "угас от болезни",
              );
          }
        },
      },
    ],
  },
  {
    id: "winter",
    w: 4,
    cd: 16,
    cond: () => S.tick % 4 === 3,
    title: "Суровая зима",
    icon: "❄️",
    wiki: "mechanics:seasons",
    text: () => "Мороз трещит в костях, сугробы намело по пояс.",
    ch: [
      {
        t: "Строгий учёт и рационирование",
        h: "Безопасно: неприкосновенный запас еды (−2 ⚖️, без риска для людей)",
        fx: () => {
          S.stability = clamp(S.stability - 2, 0, 100);
          if (S.hunger > 0) S.hunger = 0;
          const conserved = Math.max(4, Math.round(popTotal() * 0.4));
          if (conserved > 0) {
            addRes("grain", Math.round(conserved * 0.5));
            addRes("berries", Math.round(conserved * 0.5));
          }
          log(
            "people",
            "❄️",
            `Ввели строгий учёт пайков: выдан неприкосновенный запас (+${conserved} ед. пищи), люди ропщут (−2 ⚖️), но никто не рискует в пурге.`,
          );
        },
      },
      {
        t: "Отправить охотников",
        h: "Добыча мяса, но и риск травмы в мороз",
        fx: () => {
          let got = 0,
            misses = 0;
          const tries = 4 + S.stage;
          for (let i = 0; i < tries; i++) {
            const r = huntOnce(0.75);
            if (r && !r.miss) {
              got += ANIMALS[r.sp].meat;
              addRes("meat", ANIMALS[r.sp].meat);
              addRes("hides", ANIMALS[r.sp].hide);
            } else misses++;
          }
          log(
            "people",
            "🍖",
            got > 0
              ? `Зимняя охота принесла ${got.toFixed(0)} ед. мяса.`
              : "Охотники вернулись из пурги с пустыми руками.",
          );
          if (misses > 0 && chance(0.35)) {
            const hunters = namedWorkers("hunt");
            const pool = hunters.length
              ? hunters
              : alive().filter((p) => p.id !== S.rulerId && age(p) >= 12);
            if (pool.length) {
              const v = pick(pool);
              const dmg = 18 + irnd(18);
              v.health -= dmg;
              S.stability = clamp(S.stability - 2, 0, 100);
              log(
                "people",
                "🥶",
                `Лютый мороз на охоте: <b>${esc(v.name)}</b> ${v.sex === "f" ? "обморозилась" : "обморозился"} (−${dmg} ❤️).`,
              );
              if (v.health <= 0)
                killPerson(
                  v,
                  v.sex === "f"
                    ? "замёрзла на зимней охоте"
                    : "замёрз на зимней охоте",
                );
            } else if (S.demo.a > 0 && chance(0.25)) {
              S.demo.a--;
              S.stats.deaths++;
              S.stability = clamp(S.stability - 2, 0, 100);
              log("people", "💀", "Один из охотников не вернулся из метели.");
            }
          }
        },
      },
    ],
  },
  {
    id: "wolves",
    w: 3,
    cd: 25,
    cond: () =>
      S.era < 4 ||
      (typeof hasEventPressure === "function" && hasEventPressure("wolves")),
    title: "Волчья стая",
    icon: "🐺",
    text: (v) => {
      const dm =
        v.dueMeat != null
          ? v.dueMeat
          : Math.max(8, Math.round(popTotal() * 0.8) + S.stage * 4);
      const pref =
        v && v.fromPressure === "bone_dump"
          ? "Запах свалки у стен привлёк падальщиков: голодные волки кружат у хижин"
          : "Голодные волки кружат у хижин";
      return stock("meat") + 1e-6 >= dm
        ? `${pref}.`
        : `${pref}, а мяса для откупа (нужно ${dm} 🍖) в запасах нет.`;
    },
    ch: [
      {
        t: "Отогнать от логова",
        h: () => {
          const namedW = namedWorkers("warrior").length;
          const totalW = workersOf("warrior").count;
          if (totalW === 0) return "Нет воинов — стая нападёт на беззащитных!";
          if (namedW === 0)
            return "Только ополченцы: слабый отпор, риск потерь среди бойцов";
          return `Воины готовы (${namedW} опытных бойцов)`;
        },
        fx: () => {
          const namedW = namedWorkers("warrior").length;
          const wc = workersOf("warrior").count;
          if (wc > 0) {
            const winP = clamp(
              0.35 +
                namedW * 0.15 +
                (wc - namedW) * 0.06 +
                (stock("spear") >= 1 ? 0.1 : 0) +
                (has("dog") ? 0.1 : 0),
              0.4,
              0.92,
            );
            if (chance(winP)) {
              const rd = rulingDyn();
              if (rd && namedW > 0) rd.rep = clamp(rd.rep + 2, 0, 200);
              S.stability = clamp(S.stability + 2, 0, 100);
              namedWorkers("warrior").forEach((p) => {
                let sk = "war";
                while (
                  SKILLS[sk] &&
                  SKILLS[sk][2] &&
                  p.sk[SKILLS[sk][2]] != null
                )
                  sk = SKILLS[sk][2];
                p.sk[sk] = (p.sk[sk] || 0) + 4;
              });
              if (namedW === 0 && S.demo.a > 0 && chance(0.2)) {
                S.demo.a--;
                if ((S.jobs.warrior || 0) > 0) S.jobs.warrior--;
                S.stats.deaths++;
                log(
                  "war",
                  "🐺",
                  "Волчью стаю отогнали, но один из ополченцев погиб в схватке.",
                );
              } else {
                log("war", "🐺", "Воины отогнали волчью стаю.");
              }
            } else {
              namedWorkers("warrior").forEach((p) => {
                let sk = "war";
                while (
                  SKILLS[sk] &&
                  SKILLS[sk][2] &&
                  p.sk[SKILLS[sk][2]] != null
                )
                  sk = SKILLS[sk][2];
                p.sk[sk] = (p.sk[sk] || 0) + 2;
                p.health = clamp(p.health - (12 + irnd(14)), 0, 100);
              });
              if (namedW === 0 && S.demo.a > 0) {
                S.demo.a--;
                if ((S.jobs.warrior || 0) > 0) S.jobs.warrior--;
                S.stats.deaths++;
              }
              S.stability = clamp(S.stability - 3, 0, 100);
              wolfInflictInjury(
                stock("spear") >= 1 || bcount("walls") > 0,
                "Защитники не удержали стаю, и волки ворвались в лагерь:",
              );
            }
          } else if (S.demo.c > 0) {
            S.demo.c = Math.max(0, S.demo.c - 1);
            S.stats.deaths++;
            S.stability = clamp(S.stability - 5, 0, 100);
            log("people", "💀", "Волки утащили ребёнка.");
          } else {
            const kids = alive().filter((p) => age(p) < 12);
            if (kids.length && chance(0.4)) {
              const v = pick(kids);
              S.stability = clamp(S.stability - 5, 0, 100);
              killPerson(
                v,
                v.sex === "f" ? "утащена волками" : "утащен волками",
              );
            } else {
              S.stability = clamp(S.stability - 4, 0, 100);
              wolfInflictInjury(false, "Без воинов люди бросились врассыпную:");
            }
          }
        },
      },
      {
        t: "Откупиться мясом",
        h: (v) => {
          const dm =
            v.dueMeat != null
              ? v.dueMeat
              : Math.max(8, Math.round(popTotal() * 0.8) + S.stage * 4);
          return stock("meat") + 1e-6 >= dm
            ? `−${dm} 🍖 мяса`
            : `Нет мяса (нужно ${dm} 🍖)`;
        },
        disabled: (v) => {
          const dm =
            v.dueMeat != null
              ? v.dueMeat
              : Math.max(8, Math.round(popTotal() * 0.8) + S.stage * 4);
          return stock("meat") + 1e-6 < dm;
        },
        fx: (v) => {
          const dm =
            v.dueMeat != null
              ? v.dueMeat
              : Math.max(8, Math.round(popTotal() * 0.8) + S.stage * 4);
          if (stock("meat") + 1e-6 < dm) return;
          addRes("meat", -dm);
          log("people", "🐺", `Стая отступила, получив добычу (−${dm} 🍖).`);
        },
      },
      {
        t: "Отгонять факелами и палками",
        cond: (v) => {
          const dm =
            v.dueMeat != null
              ? v.dueMeat
              : Math.max(8, Math.round(popTotal() * 0.8) + S.stage * 4);
          return stock("meat") + 1e-6 < dm;
        },
        h: () => {
          const parts = ["Без мяса — риск травмы или потерь"];
          if (has("dog")) parts.push("🐕 псы +30%");
          if (stock("spear") >= 1 || bcount("walls") > 0)
            parts.push("🔱/🧱 защита");
          return parts.join(" · ");
        },
        fx: () => {
          if (has("dog") && chance(0.3)) {
            S.stability = clamp(S.stability + 2, 0, 100);
            log(
              "people",
              "🐕",
              "Псы подняли громкий лай и помогли отбить волчью стаю без потерь.",
            );
            return;
          }
          const shielded = stock("spear") >= 1 || bcount("walls") > 0;
          if (chance(0.5)) {
            wolfInflictInjury(shielded);
          } else {
            const lost = wolfRaidStock(
              5 + S.stage * 3,
              10 + S.stage * 5,
              shielded,
            );
            if (lost.length) {
              S.stability = clamp(S.stability - 2, 0, 100);
              log(
                "people",
                "📦",
                `Отгоняя волков, люди упустили часть запасов: ${lost.join(", ")}.`,
              );
            } else {
              // Случай В: склад пуст — стая набрасывается на людей
              S.stability = clamp(S.stability - 4, 0, 100);
              wolfInflictInjury(
                shielded,
                "На складе не оказалось припасов, и волки бросились на людей:",
              );
            }
          }
        },
      },
    ],
  },
  {
    id: "wolfInjury",
    w: 0,
    cond: () => false,
    title: "Рваная рана",
    icon: "🩹",
    wiki: "jobs:healer",
    text: (v) => {
      const p = byId(v.pid);
      if (!p || !p.alive) return "Раненый не дождался помощи и скончался.";
      return `Волки тяжело ранили <b>${esc(p.name)}</b> (−${v.dmg} ❤️, осталось ${Math.round(p.health)}/100). Без помощи рана может воспалиться.`;
    },
    ch: [
      {
        t: "Лечить у целителя с травами",
        cond: (v) => {
          const p = byId(v.pid);
          return !!(p && p.alive);
        },
        h: () => {
          const h = workersOf("healer");
          if (h.count === 0) return "Нет назначенного целителя";
          if (stock("herbs") < 2) return "Не хватает трав (нужно 2 🌿)";
          const pct = Math.round(
            clamp(
              0.45 + h.avg * 0.08 + (has("medicine") ? 0.25 : 0),
              0.45,
              0.95,
            ) * 100,
          );
          return `−2 🌿 травы · шанс успеха ${pct}%`;
        },
        disabled: () => workersOf("healer").count === 0 || stock("herbs") < 2,
        fx: (v) => {
          const p = byId(v.pid);
          if (!p || !p.alive) return;
          if (workersOf("healer").count === 0 || stock("herbs") < 2) return;
          addRes("herbs", -2);
          const h = workersOf("healer");
          const pSuccess = clamp(
            0.45 + h.avg * 0.08 + (has("medicine") ? 0.25 : 0),
            0.45,
            0.95,
          );
          if (chance(pSuccess)) {
            const hList = namedWorkers("healer")
              .sort((a, b) => jlvl(b, "healer") - jlvl(a, "healer"))
              .slice(0, 2);
            const xp = 6 / Math.max(1, hList.length);
            hList.forEach((hl) => {
              let sk = "heal";
              while (
                SKILLS[sk] &&
                SKILLS[sk][2] &&
                hl.sk[SKILLS[sk][2]] != null
              )
                sk = SKILLS[sk][2];
              hl.sk[sk] = (hl.sk[sk] || 0) + xp;
            });
            const heal = 18 + Math.round(h.avg * 2) + (has("medicine") ? 8 : 0);
            p.health = clamp(p.health + heal, 0, 100);
            log(
              "people",
              "🌿",
              `Целители промыли рану и поставили <b>${esc(p.name)}</b> на ноги (+${heal} ❤️).`,
            );
          } else {
            p.health = clamp(p.health - 10, 0, 100);
            log(
              "people",
              "🤒",
              `Несмотря на травы, рана у <b>${esc(p.name)}</b> воспалилась (−10 ❤️).`,
            );
            if (p.health <= 0)
              killPerson(
                p,
                p.sex === "f"
                  ? "скончалась от волчьей раны"
                  : "скончался от волчьей раны",
              );
          }
        },
      },
      {
        t: "Перевязать своими силами",
        cond: (v) => {
          const p = byId(v.pid);
          return (
            !!(p && p.alive) && (stock("cloth") >= 1 || stock("fiber") >= 2)
          );
        },
        h: () =>
          stock("cloth") >= 1
            ? "−1 🧵 ткань · шанс 55%"
            : "−2 🍃 волокно · шанс 45%",
        fx: (v) => {
          const p = byId(v.pid);
          if (!p || !p.alive) return;
          const useCloth = stock("cloth") >= 1;
          if (useCloth) addRes("cloth", -1);
          else if (stock("fiber") >= 2) addRes("fiber", -2);
          else return;
          if (chance(useCloth ? 0.55 : 0.45)) {
            p.health = clamp(p.health + 10, 0, 100);
            log(
              "people",
              "🩹",
              `Повязка остановила кровь: <b>${esc(p.name)}</b> идёт на поправку (+10 ❤️).`,
            );
          } else {
            p.health = clamp(p.health - 12, 0, 100);
            log(
              "people",
              "🤒",
              `Повязка не уберегла от жара — состояние <b>${esc(p.name)}</b> ухудшилось (−12 ❤️).`,
            );
            if (p.health <= 0)
              killPerson(
                p,
                p.sex === "f"
                  ? "скончалась от волчьей раны"
                  : "скончался от волчьей раны",
              );
          }
        },
      },
      {
        t: "Прижечь огнём и ждать",
        cond: (v) => {
          const p = byId(v.pid);
          return !!(p && p.alive);
        },
        h: (v) => {
          const p = byId(v.pid);
          return p && p.traits.includes("tough")
            ? "Без затрат · черта «Крепкий» поможет"
            : "Без затрат · высокий риск жара (−15 ❤️)";
        },
        fx: (v) => {
          const p = byId(v.pid);
          if (!p || !p.alive) return;
          const baseOk = p.traits.includes("tough")
            ? 0.65
            : p.traits.includes("frail")
              ? 0.2
              : 0.35;
          if (chance(baseOk)) {
            p.health = clamp(p.health + 4, 0, 100);
            log(
              "people",
              "🔥",
              `Прижигание помогло: <b>${esc(p.name)}</b> переносит рану на ногах (+4 ❤️).`,
            );
          } else {
            p.health = clamp(p.health - 15, 0, 100);
            log(
              "people",
              "🤒",
              `Начался сильный жар — состояние <b>${esc(p.name)}</b> ухудшилось (−15 ❤️).`,
            );
            if (p.health <= 0)
              killPerson(
                p,
                p.sex === "f"
                  ? "скончалась от заражения крови"
                  : "скончался от заражения крови",
              );
          }
        },
      },
      {
        t: "Оплакать погибшего",
        cond: (v) => {
          const p = byId(v.pid);
          return !p || !p.alive;
        },
        h: "Раненого не успели спасти",
        fx: () => {
          log(
            "people",
            "🕯️",
            "Память погибшего от волчьих ран почтили у костра.",
          );
        },
      },
    ],
  },
  {
    id: "comet",
    w: 2,
    cd: 75,
    cond: () => true,
    title: "Комета",
    icon: "☄️",
    text: () =>
      "Хвостатая звезда перечеркнула ночное небо — в хижинах шепчутся о дурном знаке.",
    ch: [
      {
        t: "Записать и изучить знамение",
        h: (v) => {
          const dp =
            v.duePaper != null ? v.duePaper : 1 + Math.floor(S.stage / 2);
          const kn =
            v.knGain != null
              ? v.knGain
              : Math.round((6 + S.era * 4) * knMult());
          return has("paper_t") && stock("paper") >= dp
            ? `−${dp} 📜 бумага, −1 ⚖️ · +${kn} 📚`
            : `Суеверия волнуют людей (−3 ⚖️) · +${kn} 📚`;
        },
        fx: (v) => {
          const dp =
            v.duePaper != null ? v.duePaper : 1 + Math.floor(S.stage / 2);
          const kn =
            v.knGain != null
              ? v.knGain
              : Math.round((6 + S.era * 4) * knMult());
          S.knowledge += kn;
          if (has("paper_t") && stock("paper") >= dp) {
            addRes("paper", -dp);
            S.stability = clamp(S.stability - 1, 0, 100);
          } else {
            S.stability = clamp(S.stability - 3, 0, 100);
          }
          log(
            "tech",
            "☄️",
            `Знамение запечатлено для потомков (+${kn} 📚), но в народе тревожатся.`,
          );
        },
      },
      {
        t: "Умилостивить небо",
        h: (v) => {
          const mf =
            v.minFood != null
              ? v.minFood
              : Math.max(10, Math.round(popTotal() * 1.0) + S.stage * 5);
          const cost =
            v.dueFood != null
              ? v.dueFood
              : Math.max(mf, Math.round(foodUnits() * 0.08));
          return foodUnits() + 1e-6 >= cost
            ? `−${cost} ед. пищи (8%, мин. ${mf}) · +5 ⚖️ согласия`
            : `Не хватает пищи (нужно ${cost})`;
        },
        disabled: (v) => {
          const mf =
            v.minFood != null
              ? v.minFood
              : Math.max(10, Math.round(popTotal() * 1.0) + S.stage * 5);
          const cost =
            v.dueFood != null
              ? v.dueFood
              : Math.max(mf, Math.round(foodUnits() * 0.08));
          return foodUnits() + 1e-6 < cost;
        },
        fx: (v) => {
          const mf =
            v.minFood != null
              ? v.minFood
              : Math.max(10, Math.round(popTotal() * 1.0) + S.stage * 5);
          const cost =
            v.dueFood != null
              ? v.dueFood
              : Math.max(mf, Math.round(foodUnits() * 0.08));
          if (foodUnits() + 1e-6 < cost) return;
          removeFood(cost);
          S.stability = clamp(S.stability + 5, 0, 100);
          log(
            "rod",
            "☄️",
            `Обряд и общая трапеза успокоили народ (−${cost} ед. пищи).`,
          );
        },
      },
      {
        t: "Не придавать значения",
        h: "Без затрат · лёгкая тревога (−2 ⚖️)",
        fx: () => {
          S.stability = clamp(S.stability - 2, 0, 100);
          log(
            "rod",
            "☄️",
            "Хвостатая звезда ещё долго тревожила разговоры у костров.",
          );
        },
      },
    ],
  },
  {
    id: "flintvein",
    w: 3,
    cd: 40,
    cond: () => S.era < 3,
    title: "Кремнёвая жила",
    icon: "🔸",
    text: () =>
      "Дети нашли склон, где кремень выходит на поверхность целыми пластами.",
    ch: [
      {
        t: "Разработать",
        h: "+запас в угодьях",
        fx: () => {
          const land = T.cells.filter((c) => !c.water);
          const pool = (land.length ? land : T.cells).slice();
          for (let i = 0; i < 3 && pool.length; i++) {
            const c = pool.splice(irnd(pool.length), 1)[0];
            c.min.flint = (c.min.flint || 0) + 40;
          }
          rebuildTerritory();
          addRes("flint", 12);
          log("people", "🔸", "Богатая жила даёт скол за сколом.");
          D.map = 1;
        },
      },
      {
        t: "Отдать мастерам",
        h: "+опыт камнетёсу",
        fx: () => {
          addRes("flint", 6);
          const k = namedWorkers("knap")[0];
          if (k) {
            k.sk.knap = (k.sk.knap || 0) + 40;
            log(
              "people",
              "🔸",
              `${esc(k.name)} оттачивает мастерство на лучшем кремне.`,
            );
          }
        },
      },
    ],
  },
  {
    id: "newwater",
    w: 3,
    cd: 70,
    cond: () => !T.water,
    title: "Родник за холмом",
    icon: "💧",
    wiki: "mechanics:water",
    text: () =>
      "Разведчики нашли воду за границей владений: водоём, полный рыбы. Берег удобный, но на эти угодья претендуют соседи.",
    ch: [
      {
        t: "Занять берег силой",
        h: "Откроет рыбалку · −4 ⚖️ и удар по отношениям с соседом (−25)",
        fx: () => {
          const m = S.map;
          const unownedWater = m.tiles.filter((t) => t.water && !t.owned);
          if (!unownedWater.length) {
            toast("Воды рядом не нашлось", "warn");
            return;
          }
          unownedWater.sort(
            (a, b) =>
              Math.hypot(a.x - m.cx, a.y - m.cy) -
              Math.hypot(b.x - m.cx, b.y - m.cy),
          );
          const best = unownedWater[0];
          claimRadius(best.x, best.y, 0);
          rebuildTerritory();
          S.stability = clamp(S.stability - 4, 0, 100);

          const neighbor = nearestEntToTile(best.x, best.y, false);
          if (neighbor) {
            neighbor.rel = clamp(neighbor.rel - 25, -100, 100);
            if (neighbor.status === "wild") neighbor.status = "scouted";
            log(
              "world",
              "💧",
              `<b class='inf'>Берег занят!</b> Вы захватили водоём у народа <b>${esc(neighbor.name)}</b> (отношения: ${Math.round(neighbor.rel)}). Рыболовство открыто.`,
            );
          } else {
            log(
              "world",
              "💧",
              "<b class='inf'>Берег занят.</b> Рыболовство открыто.",
            );
          }
          SFX.splash();
          D.map = 1;
          D.settle = 1;
        },
      },
      {
        t: "Не ссориться с соседями",
        h: "+1 ⚖️, мирные отношения сохранены",
        fx: () => {
          const m = S.map;
          const unownedWater = m.tiles.filter((t) => t.water && !t.owned);
          if (unownedWater.length) {
            unownedWater.sort(
              (a, b) =>
                Math.hypot(a.x - m.cx, a.y - m.cy) -
                Math.hypot(b.x - m.cx, b.y - m.cy),
            );
            const neighbor = nearestEntToTile(
              unownedWater[0].x,
              unownedWater[0].y,
              false,
            );
            if (neighbor) neighbor.rel = clamp(neighbor.rel + 5, -100, 100);
          }
          S.stability = clamp(S.stability + 1, 0, 100);
          log("world", "🚶", "Берег оставили соседям ради мира на границе.");
        },
      },
    ],
  },
  {
    id: "dispute",
    w: 3,
    cd: 25,
    cond: () => popTotal() > 4,
    title: "Спор у очага",
    icon: "🗯️",
    text: () => "Две семьи не поделили лучшее место у огня.",
    ch: [
      {
        t: "Рассудить по справедливости",
        h: () => {
          const r = ruler();
          const skilled =
            r &&
            (lvl(r, "rule") >= 3 ||
              r.traits.includes("wise") ||
              r.traits.includes("kind"));
          return skilled
            ? "Мудрый суд (+5 ⚖️, опыт правления)"
            : "Рискнуть (шанс 40%): успех +4 ⚖️ / обида суда −4 ⚖️ и ропот";
        },
        fx: () => {
          const r = ruler();
          const skilled =
            r &&
            (lvl(r, "rule") >= 3 ||
              r.traits.includes("wise") ||
              r.traits.includes("kind"));
          const winP = skilled ? 0.9 : 0.4;
          if (chance(winP)) {
            S.stability = clamp(S.stability + (skilled ? 5 : 4), 0, 100);
            if (r) r.sk.rule = (r.sk.rule || 0) + 8;
            log("rod", "⚖️", "Спор рассудили по справедливости.");
          } else {
            S.stability = clamp(S.stability - 4, 0, 100);
            S.unrest = Math.min(3, (S.unrest || 0) + 1);
            log(
              "rod",
              "🗯️",
              "Суд показался предвзятым — после спора затаился ропот.",
            );
          }
        },
      },
      {
        t: "Наказать обоих спорщиков",
        h: () => {
          const hasCand = alive().some(
            (p) =>
              p.id !== S.rulerId && age(p) >= 14 && !p.traits.includes("wrath"),
          );
          return hasCand
            ? "Порядок (+2 ⚖️), но 50% риск злобы (черта «Гневливый»)"
            : "Некого винить — наказание вызовет обиду (−2 ⚖️)";
        },
        fx: () => {
          const cand = alive().filter(
            (p) =>
              p.id !== S.rulerId && age(p) >= 14 && !p.traits.includes("wrath"),
          );
          if (!cand.length) {
            S.stability = clamp(S.stability - 2, 0, 100);
            log(
              "rod",
              "🗯️",
              "Суровое наказание без разбора лишь озлобило народ (−2 ⚖️).",
            );
            return;
          }
          S.stability = clamp(S.stability + 2, 0, 100);
          if (S.unrest < 2) S.unrest = 0;
          if (chance(0.5)) {
            const v = pick(cand);
            v.traits.push("wrath");
            log(
              "rod",
              "🗯️",
              `Воцарился порядок, но несправедливое наказание ожесточило <b>${esc(v.name)}</b> (черта «Гневливый»).`,
            );
          } else {
            log(
              "rod",
              "🗯️",
              "Обоих спорщиков сурово осадили — воцарилась настороженная тишина.",
            );
          }
        },
      },
    ],
  },
  {
    id: "grumble",
    w: 8,
    cd: 30,
    cond: () =>
      (S.stability < 35 && (S.unrest < 2 || S.stability < 30)) ||
      (typeof hasEventPressure === "function" && hasEventPressure("grumble")),
    title: "Ропот",
    icon: "😠",
    wiki: "mechanics:stability",
    text: (v) =>
      v &&
      (v.fromPressure === "hoarded_food" || v.fromPressure === "hoarded_coins")
        ? "Люди ропщут, видя переполненные склады и сундуки без отдачи — недовольство ползёт по хижинам."
        : "Недовольство ползёт по хижинам.",
    ch: [
      {
        t: "Раздать запасы",
        h: (v) => {
          const minFood =
            v.minFood != null
              ? v.minFood
              : Math.max(4, Math.round(popTotal() * 0.5));
          const take =
            v.dueFood != null
              ? v.dueFood
              : Math.max(minFood, Math.round(foodUnits() * 0.25));
          if (foodUnits() + 1e-6 < take)
            return `Не хватает пищи на складе (нужно ${take} ед.)`;
          return `−${take} ед. пищи (25%, мин. ${minFood}) · +12 ⚖️`;
        },
        disabled: (v) => {
          const minFood =
            v.minFood != null
              ? v.minFood
              : Math.max(4, Math.round(popTotal() * 0.5));
          const take =
            v.dueFood != null
              ? v.dueFood
              : Math.max(minFood, Math.round(foodUnits() * 0.25));
          return foodUnits() + 1e-6 < take;
        },
        fx: (v) => {
          const minFood =
            v.minFood != null
              ? v.minFood
              : Math.max(4, Math.round(popTotal() * 0.5));
          const take =
            v.dueFood != null
              ? v.dueFood
              : Math.max(minFood, Math.round(foodUnits() * 0.25));
          if (foodUnits() + 1e-6 < take) return;
          removeFood(take);
          S.stability = clamp(S.stability + 12, 0, 100);
          S.unrest = 0;
          log("rod", "🍖", "Народ накормлен, и ропот утих.");
        },
      },
      {
        t: "Подавить силой",
        h: "−3 ⚖️ · при ропоте ≥ 2 и согласии < 35 вспыхнет бунт",
        fx: () => {
          S.unrest = Math.min(3, (S.unrest || 0) + 1);
          S.stability = clamp(S.stability - 3, 0, 100);
          if (S.unrest >= 2 && S.stability < 35) {
            log("rod", "😠", "Подавление переполнило чашу терпения!");
            triggerEventById("rebellion", {});
          } else {
            log(
              "rod",
              "😠",
              S.unrest >= 2
                ? "Ропот задавлен, но напряжение на грани бунта."
                : "Ропот временно задавлен.",
            );
          }
        },
      },
    ],
  },
  {
    id: "rebellion",
    w: 10,
    cd: 10,
    cond: () =>
      (S.stability < 25 && S.unrest >= 2) ||
      (S.stability < 30 && S.unrest >= 3),
    title: "ВОССТАНИЕ",
    icon: "🔥",
    wiki: "mechanics:stability",
    text: () => {
      const r = ruler();
      return `Толпа с копьями окружила жилище, где укрывается ${esc(r ? r.name : "правитель")}.`;
    },
    ch: [
      {
        t: "Подавить",
        h: "Войско против толпы (без опыта, потери до 2 чел.)",
        fx: () => {
          if (militaryPower() >= popTotal() * 0.35) {
            S.stability = 42;
            S.unrest = 0;
            const lost = Math.min(S.demo.a, 2);
            if (lost > 0) {
              S.demo.a -= lost;
              S.stats.deaths += lost;
              let ab = S.demo.a;
              for (const j in S.jobs) {
                const take = Math.min(S.jobs[j], ab);
                S.jobs[j] = take;
                ab -= take;
              }
            }
            log("war", "🔥", "Восстание подавлено силой.");
          } else {
            const r = ruler();
            if (r)
              killPerson(
                r,
                r.sex === "f"
                  ? "свергнута и убита восставшими"
                  : "свергнут и убит восставшими",
              );
          }
        },
      },
      {
        t: "Уступить",
        h: (v) => {
          const minFood =
            v.minFood != null
              ? v.minFood
              : Math.max(4, Math.round(popTotal() * 0.5));
          let mats = 0;
          for (const k in S.res)
            if (RES[k] && RES[k][2] !== "food") mats += stock(k);
          if (
            v.canPay === false ||
            (v.canPay == null && foodUnits() < minFood && mats < 8)
          )
            return `Нечем откупиться (нужно ${minFood} ед. пищи или 8 материалов)`;
          const df =
            v.dueFood != null ? v.dueFood : Math.round(foodUnits() * 0.3);
          return `−${df} ед. пищи, −15% материалов`;
        },
        disabled: (v) => {
          const minFood =
            v.minFood != null
              ? v.minFood
              : Math.max(4, Math.round(popTotal() * 0.5));
          let mats = 0;
          for (const k in S.res)
            if (RES[k] && RES[k][2] !== "food") mats += stock(k);
          if (
            v.canPay === false ||
            (v.canPay == null && foodUnits() < minFood && mats < 8)
          )
            return true;
          if (v.dueFood != null && foodUnits() + 1e-6 < v.dueFood) return true;
          if (v.dueMats)
            for (const k in v.dueMats)
              if (stock(k) + 1e-6 < v.dueMats[k]) return true;
          return false;
        },
        fx: (v) => {
          if (v.dueFood != null) {
            if (v.dueFood > 0) removeFood(Math.min(foodUnits(), v.dueFood));
          } else {
            const minFood = Math.max(4, Math.round(popTotal() * 0.5));
            if (foodUnits() >= minFood)
              removeFood(Math.max(minFood, foodUnits() * 0.3));
            else FOOD_ORDER.forEach((f) => addRes(f, -stock(f) * 0.3));
          }
          if (v.dueMats) {
            for (const k in v.dueMats) addRes(k, -v.dueMats[k]);
          } else {
            for (const k in S.res)
              if (RES[k] && RES[k][2] !== "food") addRes(k, -stock(k) * 0.15);
          }
          S.stability = 45;
          S.unrest = 0;
          log("rod", "🤝", "Заключён худой мир с толпой.");
        },
      },
      {
        t: "Казнить зачинщика",
        h: () =>
          alive().some((p) => p.id !== S.rulerId && age(p) >= 16) ||
          S.demo.a > 0
            ? "Смерть взрослого жителя · согласие до 36"
            : "Нет взрослых зачинщиков для казни",
        disabled: () =>
          !alive().some((p) => p.id !== S.rulerId && age(p) >= 16) &&
          S.demo.a <= 0,
        fx: () => {
          const pool = alive().filter(
            (p) => p.id !== S.rulerId && age(p) >= 16,
          );
          const v = pool.length ? pick(pool) : null;
          if (v) {
            killPerson(
              v,
              v.sex === "f" ? "казнена как зачинщица" : "казнён как зачинщик",
            );
            S.stability = 36;
            S.unrest = 0;
            log("rod", "⚰️", "Народ притих.");
          } else if (S.demo.a > 0) {
            S.demo.a--;
            S.stats.deaths++;
            if (typeof capJobsToAdults === "function") capJobsToAdults();
            S.stability = 36;
            S.unrest = 0;
            log("rod", "⚰️", "Зачинщик казнён — народ притих.");
          } else {
            S.stability = clamp(S.stability - 5, 0, 100);
            log("rod", "🔥", "Казнить некого — бунт разгорается сильнее.");
          }
        },
      },
    ],
  },
  {
    id: "trader",
    w: 3,
    cd: 35,
    cond: () => S.era >= 1,
    title: "Дальний торговец",
    icon: "🧳",
    text: () =>
      `Заезжий купец предлагает ${S.era >= 3 ? "железную руду" : "олово"} в обмен на провизию.`,
    ch: [
      {
        t: (v) => {
          const df = v.dueFoodBig != null ? v.dueFoodBig : 15 + S.stage * 8;
          return `Обменять (${df} пищи)`;
        },
        h: (v) => {
          const df = v.dueFoodBig != null ? v.dueFoodBig : 15 + S.stage * 8;
          const og =
            v.oreGain != null ? v.oreGain : 6 + S.stage * 4 + S.era * 2;
          const kn =
            v.knBig != null ? v.knBig : Math.round((4 + S.era * 3) * knMult());
          return foodUnits() + 1e-6 >= df
            ? `−${df} ед. пищи · +${og} ${S.era >= 3 ? "🌑 железной руды" : "⚪ олова"}, +${kn} 📚`
            : `Не хватает пищи (нужно ${df})`;
        },
        disabled: (v) => {
          const df = v.dueFoodBig != null ? v.dueFoodBig : 15 + S.stage * 8;
          return foodUnits() + 1e-6 < df;
        },
        fx: (v) => {
          const df = v.dueFoodBig != null ? v.dueFoodBig : 15 + S.stage * 8;
          const og =
            v.oreGain != null ? v.oreGain : 6 + S.stage * 4 + S.era * 2;
          const kn =
            v.knBig != null ? v.knBig : Math.round((4 + S.era * 3) * knMult());
          if (foodUnits() + 1e-6 < df) return;
          removeFood(df);
          addRes(S.era >= 3 ? "ironOre" : "tinOre", og);
          S.knowledge += kn;
          log(
            "world",
            "🧳",
            `Торговец ушёл, оставив руду (+${og}) и записи о ремесле (+${kn} 📚).`,
          );
        },
      },
      {
        t: (v) => {
          const df = v.dueFoodSmall != null ? v.dueFoodSmall : 5 + S.stage * 3;
          return `Угостить и расспросить (${df} пищи)`;
        },
        h: (v) => {
          const df = v.dueFoodSmall != null ? v.dueFoodSmall : 5 + S.stage * 3;
          const kn =
            v.knSmall != null
              ? v.knSmall
              : Math.round((3 + S.era * 2) * knMult());
          return foodUnits() + 1e-6 >= df
            ? `−${df} ед. пищи · купец откроет одного соседа (разведка) и пути (+${kn} 📚)`
            : `Не хватает пищи (нужно ${df})`;
        },
        disabled: (v) => {
          const df = v.dueFoodSmall != null ? v.dueFoodSmall : 5 + S.stage * 3;
          return foodUnits() + 1e-6 < df;
        },
        fx: (v) => {
          const df = v.dueFoodSmall != null ? v.dueFoodSmall : 5 + S.stage * 3;
          const kn =
            v.knSmall != null
              ? v.knSmall
              : Math.round((3 + S.era * 2) * knMult());
          if (foodUnits() + 1e-6 < df) return;
          removeFood(df);
          S.knowledge += kn;
          const wild = S.world.ents.find((e) => e.status === "wild");
          if (wild) {
            wild.status = "scouted";
            log(
              "world",
              "🧳",
              `Купец поведал о народе <b>${esc(wild.name)}</b> и путях через горы (+${kn} 📚).`,
            );
            D.world = 1;
            D.map = 1;
          } else {
            log(
              "world",
              "🧳",
              `Купец поделился рассказами о далёких торговых путях (+${kn} 📚).`,
            );
          }
        },
      },
      {
        t: "Отпустить без сделки",
        h: (v) => {
          const kn =
            v.knTiny != null ? v.knTiny : Math.max(1, Math.round(1 * knMult()));
          return `Без затрат · пара дорожных слухов (+${kn} 📚)`;
        },
        fx: (v) => {
          const kn =
            v.knTiny != null ? v.knTiny : Math.max(1, Math.round(1 * knMult()));
          S.knowledge += kn;
          log(
            "world",
            "🧳",
            `Купец переночевал у костра и отправился дальше (+${kn} 📚).`,
          );
        },
      },
    ],
  },
  {
    id: "refugees",
    w: 3,
    cd: 40,
    cond: () => S.world.ents.some((e) => e.status === "war") || S.stage > 0,
    title: "Беженцы",
    icon: "🏚️",
    text: () => "Чужая война срывает людей с насиженных мест.",
    ch: [
      {
        t: "Принять беженцев",
        h: (v) => {
          const minFood = v.minFood != null ? v.minFood : 10 + S.stage * 3;
          const cost =
            v.dueFood != null
              ? v.dueFood
              : Math.max(minFood, Math.round(foodUnits() * 0.25));
          if (foodUnits() + 1e-6 < cost)
            return `Не хватает пищи на размещение (нужно ${cost})`;
          return `−${cost} ед. пищи (25%, мин. ${minFood}) · взрослые работники`;
        },
        disabled: (v) => {
          const minFood = v.minFood != null ? v.minFood : 10 + S.stage * 3;
          const cost =
            v.dueFood != null
              ? v.dueFood
              : Math.max(minFood, Math.round(foodUnits() * 0.25));
          return foodUnits() + 1e-6 < cost;
        },
        fx: (v) => {
          const minFood = v.minFood != null ? v.minFood : 10 + S.stage * 3;
          const cost =
            v.dueFood != null
              ? v.dueFood
              : Math.max(minFood, Math.round(foodUnits() * 0.25));
          if (foodUnits() + 1e-6 < cost) return;
          removeFood(cost);
          const n = 3 + irnd(3) + S.stage;
          S.demo.a += n;
          const over = popTotal() > housingCap();
          if (over) S.stability = clamp(S.stability - 3, 0, 100);
          else S.stability = clamp(S.stability + 1, 0, 100);
          log(
            "people",
            "🏚️",
            `Беженцы приняты у ваших костров (+${n} чел., на размещение ушло ${Math.round(cost)} ед. пищи).${over ? " В хижинах стало тесно (−3 ⚖️)." : ""}`,
          );
        },
      },
      {
        t: "Закрыть границы",
        h: "Без затрат еды · горечь совести (−3 ⚖️)",
        fx: () => {
          S.stability = clamp(S.stability - 3, 0, 100);
          log(
            "people",
            "🏚️",
            "Беженцев не впустили — они побрели дальше вдоль реки.",
          );
        },
      },
    ],
  },
  {
    id: "drought",
    w: 3,
    cd: 35,
    cond: () => S.tick % 4 === 1 && S.era >= 1,
    title: "Засуха",
    icon: "🏜️",
    text: () => "Небо пылает, словно раскалённая бронза.",
    ch: [
      {
        t: "Копать колодцы",
        h: () =>
          workersOf("builder").count > 0 || has("aqueduct")
            ? "Строители/акведук смягчат потерю (−10% зерна/ягод, −1 ⚖️)"
            : "Без строителей большой риск потерь (−40% урожая, −5 ⚖️)",
        fx: () => {
          if (workersOf("builder").count > 0 || has("aqueduct")) {
            addRes("grain", -stock("grain") * 0.1);
            addRes("berries", -stock("berries") * 0.1);
            S.stability = clamp(S.stability - 1, 0, 100);
            log(
              "people",
              "🏜️",
              "Воду удалось отыскать в глубине земли — основная часть урожая спасена.",
            );
          } else {
            addRes("grain", -stock("grain") * 0.4);
            addRes("berries", -stock("berries") * 0.3);
            S.stability = clamp(S.stability - 5, 0, 100);
            log("people", "🏜️", "Засуха забрала часть урожая.");
          }
        },
      },
      {
        t: "Молить о дожде",
        h: () =>
          bcount("temple") > 0
            ? "Храм повышает шанс (65%) спасти урожай"
            : "Воля случая (50/50 спасти урожай или потерять −35% зерна и -25% ягод и −5 ⚖️)",
        fx: () => {
          const rainP = bcount("temple") > 0 ? 0.65 : 0.5;
          if (chance(rainP)) {
            S.stability = clamp(S.stability + 2, 0, 100);
            log(
              "people",
              "🌧️",
              "Долгожданный дождь напоил поля — урожай спасён.",
            );
          } else {
            addRes("grain", -stock("grain") * 0.35);
            addRes("berries", -stock("berries") * 0.25);
            S.stability = clamp(S.stability - 5, 0, 100);
            log("people", "🏜️", "Небо так и осталось сухим и медным.");
          }
        },
      },
    ],
  },
  {
    id: "feast",
    w: 3,
    cd: 30,
    cond: () => foodUnits() > popTotal() * 4,
    title: "Пир",
    icon: "🎉",
    text: () => "Запасы полны, а осень выдалась на редкость щедрой.",
    ch: [
      {
        t: (v) => {
          const minFood =
            v.minFood != null
              ? v.minFood
              : Math.max(15, Math.round(popTotal() * 2));
          const cost =
            v.dueFood != null
              ? v.dueFood
              : Math.max(minFood, Math.round(foodUnits() * 0.15));
          return `Устроить пир (${cost} пищи)`;
        },
        h: (v) => {
          const minFood =
            v.minFood != null
              ? v.minFood
              : Math.max(15, Math.round(popTotal() * 2));
          const cost =
            v.dueFood != null
              ? v.dueFood
              : Math.max(minFood, Math.round(foodUnits() * 0.15));
          return foodUnits() + 1e-6 >= cost
            ? `−${cost} ед. пищи (15%, мин. ${minFood}) · +10 ⚖️ согласия, +5 репутации рода`
            : `Не хватает пищи (нужно ${cost})`;
        },
        disabled: (v) => {
          const minFood =
            v.minFood != null
              ? v.minFood
              : Math.max(15, Math.round(popTotal() * 2));
          const cost =
            v.dueFood != null
              ? v.dueFood
              : Math.max(minFood, Math.round(foodUnits() * 0.15));
          return foodUnits() + 1e-6 < cost;
        },
        fx: (v) => {
          const minFood =
            v.minFood != null
              ? v.minFood
              : Math.max(15, Math.round(popTotal() * 2));
          const cost =
            v.dueFood != null
              ? v.dueFood
              : Math.max(minFood, Math.round(foodUnits() * 0.15));
          if (foodUnits() + 1e-6 < cost) return;
          removeFood(cost);
          S.stability = clamp(S.stability + 10, 0, 100);
          const rd = rulingDyn();
          if (rd) rd.rep = clamp(rd.rep + 5, 0, 200);
          log(
            "rod",
            "🎉",
            `Пир гремел до самого рассвета (−${cost} ед. пищи).`,
          );
        },
      },
      {
        t: "Сберечь припасы",
        h: () => `Сохранить пищу · +${4 + S.era} 📚 (учёт и сушка)`,
        fx: () => {
          const kn = 4 + S.era;
          S.knowledge += kn;
          log(
            "rod",
            "🌙",
            `Пир отложили ради запаса на будущее — учёт припасов принёс +${kn} 📚.`,
          );
        },
      },
    ],
  },
  {
    id: "apprentice",
    w: 3,
    cd: 30,
    cond: () =>
      alive().some((p) => age(p) >= 6 && age(p) < 16 && p.apprenticeOf == null),
    title: "Юный ученик",
    icon: "🎓",
    wiki: "mechanics:legacy",
    text: () =>
      "Подросток ходит по пятам за мастером, перенимая каждое движение рук.",
    ch: [
      {
        t: "Взять в ученики",
        h: "30% опыта учителя",
        fx: () => {
          assignApprentices();
          const k = alive().find((p) => p.apprenticeOf != null);
          if (k) {
            const t = byId(k.apprenticeOf);
            log(
              "people",
              "🎓",
              `${esc(k.name)} становится учеником мастера (${esc(t ? t.name : "наставника")}).`,
            );
          } else log("people", "🎓", "Свободных наставников сейчас нет.");
        },
      },
      {
        t: "Пусть подрастёт",
        h: "Ничего",
        fx: () => {
          log("people", "🚶", "Всему своё время.");
        },
      },
    ],
  },
  {
    id: "heirRivalry",
    w: 3,
    cd: 90,
    cond: () => {
      const r = ruler();
      return (
        r && r.alive && kidsOf(r.id).filter((k) => age(k) >= 16).length >= 2
      );
    },
    title: "Соперники крови",
    icon: "👥",
    text: () => {
      const ks = kidsOf(ruler().id)
        .filter((k) => age(k) >= 16)
        .sort((a, b) => age(b) - age(a));
      if (ks.length < 2) return "Спор о праве на власть утих.";
      return `${esc(ks[0].name)} и ${esc(ks[1].name)} спорят о праве на власть. Вы можете поддержать старшего или выбрать другого наследника.`;
    },
    extraHtml: () => {
      const r = ruler();
      if (!r) return "";
      const ks = kidsOf(r.id)
        .filter((k) => age(k) >= 16)
        .sort((a, b) => age(b) - age(a));
      if (ks.length < 2) return "";
      return `<div style="margin:8px 0 10px"><select id="decHeirSel" style="max-width:100%;width:100%">${ks
        .map((k, idx) => {
          const top = Object.keys(k.sk).sort((a, b) => k.sk[b] - k.sk[a])[0];
          const topTxt = top ? ` · ${SKILLS[top][1]} ур. ${lvl(k, top)}` : "";
          return `<option value="${k.id}" ${idx === 0 ? "selected" : ""}>${k.sex === "m" ? "♂" : "♀"} ${esc(k.name)} (${age(k)} л., правление ур. ${lvl(k, "rule")}${topTxt})${idx === 0 ? " — старший" : ""}</option>`;
        })
        .join("")}</select></div>`;
    },
    ch: [
      {
        t: "👑 Назвать выбранного преемником",
        h: "Выбранный — наследник (+12 к правлению). Старший при обходе озлобится (−2 ⚖️), иначе +3 ⚖️",
        fx: (v) => {
          const r = ruler();
          if (!r) return;
          const ks = kidsOf(r.id)
            .filter((k) => age(k) >= 16)
            .sort((a, b) => age(b) - age(a));
          if (!ks.length) return;
          const chosen =
            (v.pickedHeir && ks.find((k) => k.id === v.pickedHeir)) || ks[0];
          const isEldest = chosen.id === ks[0].id;
          if (!S.flags) S.flags = {};
          S.flags.designatedHeir = chosen.id;
          chosen.sk.rule = (chosen.sk.rule || 0) + 12;
          if (isEldest) {
            S.stability = clamp(S.stability + 3, 0, 100);
            if (ks[1] && !ks[1].traits.includes("wrath"))
              ks[1].traits.push("wrath");
            log(
              "rod",
              "👑",
              `Старший наследник <b>${esc(chosen.name)}</b> назван преемником; младший затаил обиду.`,
            );
          } else {
            S.stability = clamp(S.stability - 2, 0, 100);
            if (!ks[0].traits.includes("wrath")) ks[0].traits.push("wrath");
            log(
              "rod",
              "👑",
              `Преемником в обход старшинства назван(а) <b>${esc(chosen.name)}</b>; старший <b>${esc(ks[0].name)}</b> озлоблен (−2 ⚖️).`,
            );
          }
        },
      },
      {
        t: "Пусть решит дело",
        h: "Соперники получат +8 опыта в одном навыке, но −6 ⚖️ и вражда",
        fx: () => {
          const ks = kidsOf(ruler().id)
            .filter((k) => age(k) >= 16)
            .sort((a, b) => age(b) - age(a))
            .slice(0, 2);
          ks.forEach((k, idx) => {
            let sk = k.job
              ? JOBS[k.job].sk
              : Object.keys(k.sk).length
                ? pick(Object.keys(k.sk))
                : "gather";
            while (SKILLS[sk] && SKILLS[sk][2] && k.sk[SKILLS[sk][2]] != null)
              sk = SKILLS[sk][2];
            k.sk[sk] = (k.sk[sk] || 0) + 8;
            const tr = idx === 0 ? "ambitious" : "wrath";
            if (!k.traits.includes(tr)) k.traits.push(tr);
          });
          S.stability = clamp(S.stability - 6, 0, 100);
          log(
            "rod",
            "⚒️",
            "Соперничество закалило наследников в деле, но распря расколола двор.",
          );
        },
      },
    ],
  },
  {
    id: "dynastyHeirClash",
    w: 5,
    cd: 60,
    cond: () => {
      const r = ruler();
      if (!r || !r.alive || r.dyn == null) return false;
      const top = heirCandidates()[0];
      if (!top || (top.parents && top.parents.includes(r.id))) return false;
      return kidsOf(r.id).some((k) => k.dyn === r.dyn && age(k) >= 16);
    },
    title: "Кровь или старшинство рода",
    icon: "👑",
    wiki: "mechanics:dynasty",
    prep: (v) => {
      const r = ruler();
      const top = heirCandidates()[0];
      const kid = r
        ? kidsOf(r.id)
            .filter((k) => k.dyn === r.dyn && age(k) >= 16)
            .sort((a, b) => age(b) - age(a))[0]
        : null;
      v.rivalId = top ? top.id : null;
      v.kidId = kid ? kid.id : null;
    },
    text: (v) => {
      const r = ruler(),
        kid = byId(v.kidId),
        rv = byId(v.rivalId);
      if (!r || !kid || !kid.alive || !rv || !rv.alive)
        return "Спор о первенстве внутри рода утих сам собой.";
      const rel =
        typeof heirRelationLabel === "function"
          ? heirRelationLabel(r, rv).toLowerCase()
          : "сородич";
      return `По обычному старшинству рода трон после вас должен перейти к ${rv.sex === "f" ? "вашей родственнице" : "вашему сородичу"} — <b>${esc(rv.name)}</b> (${rel}, ${age(rv)} л., правл. ${lvl(rv, "rule")}). Но ваше взрослое дитя <b>${esc(kid.name)}</b> (${age(kid)} л.) требует закрепить престол по прямой крови.`;
    },
    ch: [
      {
        t: (v) => {
          const kid = byId(v.kidId);
          return `👑 Назвать преемником: ${kid ? esc(kid.name) : "дитя"}`;
        },
        cond: (v) => {
          const k = byId(v.kidId),
            rv = byId(v.rivalId);
          return !!(k && k.alive && rv && rv.alive);
        },
        h: (v) => {
          const k = byId(v.kidId),
            rv = byId(v.rivalId);
          return `${k ? esc(k.name) : "Дитя"} станет законным преемником (+10 к правлению) · −5 ⚖️, обида сородича (${rv ? esc(rv.name) : ""})`;
        },
        fx: (v) => {
          const k = byId(v.kidId),
            rv = byId(v.rivalId);
          if (!k || !k.alive) return;
          if (!S.flags) S.flags = {};
          S.flags.designatedHeir = k.id;
          k.sk.rule = (k.sk.rule || 0) + 10;
          S.stability = clamp(S.stability - 5, 0, 100);
          if (
            rv &&
            rv.alive &&
            rv.traits &&
            !rv.traits.includes("wrath") &&
            chance(0.65)
          )
            rv.traits.push("wrath");
          log(
            "rod",
            "👑",
            `Правитель вопреки обычаю назвал(а) преемником своё дитя — <b>${esc(k.name)}</b>; ${rv ? esc(rv.name) : "старейшины"} в гневе (−5 ⚖️).`,
          );
          D.rod = 1;
        },
      },
      {
        t: (v) => {
          const rv = byId(v.rivalId);
          return `🏛️ Подтвердить право рода: ${rv ? esc(rv.name) : "старший"}`;
        },
        cond: (v) => {
          const k = byId(v.kidId),
            rv = byId(v.rivalId);
          return !!(k && k.alive && rv && rv.alive);
        },
        h: (v) => {
          const k = byId(v.kidId);
          return `Верность традиции (+4 ⚖️, +5 реп. рода), но ${k ? esc(k.name) : "дитя"} может затаить амбиции`;
        },
        fx: (v) => {
          const k = byId(v.kidId),
            rv = byId(v.rivalId);
          if (!rv || !rv.alive) return;
          if (!S.flags) S.flags = {};
          S.flags.designatedHeir = rv.id;
          S.stability = clamp(S.stability + 4, 0, 100);
          const rd = rulingDyn();
          if (rd) rd.rep = clamp(rd.rep + 5, 0, 200);
          if (k && k.alive && k.traits && !k.traits.includes("ambitious"))
            k.traits.push("ambitious");
          log(
            "rod",
            "🏛️",
            `Подтверждено старшинство рода: преемником остаётся <b>${esc(rv.name)}</b> (+4 ⚖️, +5 реп.).`,
          );
          D.rod = 1;
        },
      },
      {
        t: "⏳ Оставить решение судьбе",
        cond: (v) => {
          const k = byId(v.kidId),
            rv = byId(v.rivalId);
          return !!(k && k.alive && rv && rv.alive);
        },
        h: (v) => {
          const rv = byId(v.rivalId);
          return `Без изменений сейчас (выбор в обход ${rv ? esc(rv.name) : "старшего"} после смерти вызовет смуту)`;
        },
        fx: () => {
          log(
            "rod",
            "🕯️",
            "Правитель уклонился от выбора преемника при жизни.",
          );
        },
      },
      {
        t: "Продолжить",
        cond: (v) => {
          const k = byId(v.kidId),
            rv = byId(v.rivalId);
          return !k || !k.alive || !rv || !rv.alive;
        },
        h: "Один из претендентов не дожил до решения",
        fx: () => {},
      },
    ],
  },
  {
    id: "plague",
    w: 2,
    cd: 80,
    cond: () =>
      (S.era >= 2 && popTotal() > 15) ||
      (typeof hasEventPressure === "function" && hasEventPressure("plague")),
    title: "Мор",
    icon: "☠️",
    wiki: "mechanics:food",
    text: (v) =>
      v && (v.fromPressure === "bone_dump" || v.fromPressure === "food_rot")
        ? "Смрад от свалки и порченых запасов принёс беду: в поселении вспыхнула чёрная хворь."
        : "Чёрная хворь пришла по дальним тропам.",
    ch: [
      {
        t: "Карантин и травы",
        h: (v) => {
          const needH = v.dueHerbs != null ? v.dueHerbs : 4 + S.stage * 2;
          if (stock("herbs") + 1e-6 < needH)
            return `Не хватает трав (нужно ${needH} 🌿)`;
          const h = workersOf("healer");
          const best = h.named.reduce(
            (max, p) => Math.max(max, lvl(p, "heal")),
            0,
          );
          const pct = Math.round(
            clamp(
              0.35 +
                (best > 0
                  ? Math.min(0.35, best * 0.08)
                  : h.count > 0
                    ? 0.08
                    : 0) +
                (has("medicine") ? 0.25 : 0),
              0.35,
              0.95,
            ) * 100,
          );
          return `−${needH} 🌿 травы · шанс остановить мор ${pct}% (ценой 1 жизни, −2 ⚖️)`;
        },
        disabled: (v) => {
          const needH = v.dueHerbs != null ? v.dueHerbs : 4 + S.stage * 2;
          return stock("herbs") + 1e-6 < needH;
        },
        fx: (v) => {
          const needH = v.dueHerbs != null ? v.dueHerbs : 4 + S.stage * 2;
          if (stock("herbs") + 1e-6 < needH) return;
          addRes("herbs", -needH);
          const h = workersOf("healer");
          const best = h.named.reduce(
            (max, p) => Math.max(max, lvl(p, "heal")),
            0,
          );
          const pStop = clamp(
            0.35 +
              (best > 0
                ? Math.min(0.35, best * 0.08)
                : h.count > 0
                  ? 0.08
                  : 0) +
              (has("medicine") ? 0.25 : 0),
            0.35,
            0.95,
          );
          if (chance(pStop)) {
            namedWorkers("healer").forEach((hl) => {
              let sk = "heal";
              while (
                SKILLS[sk] &&
                SKILLS[sk][2] &&
                hl.sk[SKILLS[sk][2]] != null
              )
                sk = SKILLS[sk][2];
              hl.sk[sk] = (hl.sk[sk] || 0) + 6;
            });
            if (S.demo.a > 0) {
              S.demo.a--;
              S.stats.deaths++;
            }
            S.stability = clamp(S.stability - 2, 0, 100);
            log(
              "people",
              "🌿",
              "Целителям и карантину удалось остановить мор ценой одной жизни (+опыт лекарям).",
            );
          } else {
            const d = 2 + irnd(3) + Math.floor(S.demo.a * 0.06);
            S.demo.a = Math.max(0, S.demo.a - d);
            S.stats.deaths += d;
            S.stability = clamp(S.stability - 8, 0, 100);
            log(
              "people",
              "☠️",
              `Мор прорвал карантин и унёс жизни людей (${d} чел.).`,
            );
          }
          D.people = 1;
        },
      },
      {
        t: "Жечь очаги мора",
        h: "Без трав · жертва 1 чел., −30% шкур, −4 ⚖️ согласия",
        fx: () => {
          S.demo.a = Math.max(0, S.demo.a - 1);
          S.stats.deaths++;
          S.stability = clamp(S.stability - 4, 0, 100);
          addRes("hides", -stock("hides") * 0.3);
          log(
            "people",
            "🔥",
            "Мор отступил перед огнём, но имущество пострадало.",
          );
          D.people = 1;
        },
      },
    ],
  },
  {
    id: "goldvein",
    w: 2,
    cd: 160,
    cond: () =>
      has("mining") &&
      workersOf("miner").count > 0 &&
      T &&
      T.cells.some((c) => c.min.stone) &&
      (!S.flags.goldveinTick || S.tick - S.flags.goldveinTick >= 160),
    title: "Богатая жила",
    icon: "⛏️",
    text: () =>
      "Шахтёры наткнулись на глубокую расселину, где руда залегает густо, но свод ненадёжен.",
    ch: [
      {
        t: "Глубокая разработка",
        h: "Больше руды в породе и добыче, но −2 ⚖️ и риск обвала",
        fx: () => {
          S.flags.goldveinTick = S.tick;
          const addOre = 40 + S.stage * 20;
          const stoneCells = T.cells.filter((c) => c.min.stone).slice(0, 3);
          stoneCells.forEach((c) => {
            c.min.copperOre = (c.min.copperOre || 0) + addOre;
            if (has("iron_t")) c.min.ironOre = (c.min.ironOre || 0) + addOre;
          });
          rebuildTerritory();
          const miners = workersOf("miner");
          addRes(
            "copperOre",
            Math.min(20 + S.stage * 5, 3 + miners.count * 2 + S.stage * 3),
          );
          S.stability = clamp(S.stability - 2, 0, 100);
          log("people", "⛏️", "Шахтёры вгрызлись в глубокую жилу.");
          if (chance(0.35)) {
            const mPool = namedWorkers("miner");
            const pool = mPool.length
              ? mPool
              : alive().filter((p) => p.id !== S.rulerId && age(p) >= 12);
            if (pool.length) {
              const v = pick(pool);
              const dmg = 20 + irnd(18);
              v.health -= dmg;
              S.stability = clamp(S.stability - 3, 0, 100);
              log(
                "people",
                "🪨",
                `Обвал в забое! <b>${esc(v.name)}</b> ${v.sex === "f" ? "пострадала" : "пострадал"} (−${dmg} ❤️).`,
              );
              if (v.health <= 0)
                killPerson(
                  v,
                  v.sex === "f"
                    ? "погибла при обвале в шахте"
                    : "погиб при обвале в шахте",
                );
            } else if (S.demo.a > 0 && chance(0.25)) {
              S.demo.a--;
              if ((S.jobs.miner || 0) > 0) S.jobs.miner--;
              S.stats.deaths++;
              S.stability = clamp(S.stability - 3, 0, 100);
              log(
                "people",
                "💀",
                "Обвал в забое унёс жизнь одного из шахтёров.",
              );
            }
          }
          D.map = 1;
        },
      },
      {
        t: "Укрепить своды брёвнами",
        h: (v) => {
          const dw = v.dueWood != null ? v.dueWood : 6 + S.stage * 4;
          return stock("wood") + 1e-6 >= dw
            ? `−${dw} 🌲 дерево · безопасно, прирост руды`
            : `Не хватает дерева (нужно ${dw} 🌲)`;
        },
        disabled: (v) => {
          const dw = v.dueWood != null ? v.dueWood : 6 + S.stage * 4;
          return stock("wood") + 1e-6 < dw;
        },
        fx: (v) => {
          const dw = v.dueWood != null ? v.dueWood : 6 + S.stage * 4;
          if (stock("wood") + 1e-6 < dw) return;
          S.flags.goldveinTick = S.tick;
          addRes("wood", -dw);
          const addOre = 25 + S.stage * 15;
          T.cells
            .filter((c) => c.min.stone)
            .slice(0, 2)
            .forEach((c) => {
              c.min.copperOre = (c.min.copperOre || 0) + addOre;
              if (has("iron_t")) c.min.ironOre = (c.min.ironOre || 0) + addOre;
            });
          rebuildTerritory();
          addRes("copperOre", 3 + S.stage * 2);
          S.stability = clamp(S.stability + 1, 0, 100);
          log(
            "people",
            "⛏️",
            "Своды укрепили лесом и осторожно выбрали верхнюю руду.",
          );
          D.map = 1;
        },
      },
      {
        t: "Завалить опасный ход",
        h: "Без затрат и без риска",
        fx: () => {
          log("people", "⛏️", "Ненадёжный штрек закрыли от греха подальше.");
        },
      },
    ],
  },
  {
    id: "fire",
    w: 2,
    cd: 70,
    cond: () =>
      popTotal() > 6 ||
      (typeof hasEventPressure === "function" && hasEventPressure("fire")),
    title: "Пожар",
    icon: "🔥",
    text: (v) =>
      v && v.fromPressure === "dry_pile"
        ? "Искра перекинулась на неразобранные сухие завалы — огонь вырвался из-под контроля!"
        : "Огонь, что согревал и кормил племя, вырвался из-под контроля.",
    ch: [
      {
        t: "Тушить всем миром",
        h: "Меньше потерь (−35% шкур, −20 дер.), но опасность ожогов и гибели",
        fx: () => {
          addRes("hides", -stock("hides") * 0.35);
          takeTrees(20);
          const cand = alive().filter(
            (p) => p.id !== S.rulerId && age(p) >= 12,
          );
          if (cand.length && chance(0.55)) {
            const v = pick(cand);
            const dmg = 22 + irnd(25);
            v.health -= dmg;
            S.stability = clamp(S.stability - 2, 0, 100);
            log(
              "people",
              "🔥",
              `В битве с огнём <b>${esc(v.name)}</b> ${v.sex === "f" ? "обожглась" : "обжёгся"} (−${dmg} ❤️).`,
            );
            if (v.health <= 0)
              killPerson(
                v,
                v.sex === "f" ? "сгорела в пожаре" : "сгорел в пожаре",
              );
          } else if (S.demo.a > 0 && chance(0.35)) {
            S.demo.a--;
            S.stats.deaths++;
            S.stability = clamp(S.stability - 2, 0, 100);
            log("people", "💀", "Один из жителей погиб, сдерживая стену огня.");
          } else {
            log("people", "🔥", "Пожар удалось отбить общими силами.");
          }
          D.map = 1;
        },
      },
      {
        t: "Спасать людей",
        h: (v) => {
          const dh =
            v.dueHides != null
              ? v.dueHides
              : Math.round(stock("hides") * 0.7 * 10) / 10;
          const dw =
            v.dueWood != null
              ? v.dueWood
              : Math.round(stock("wood") * 0.35 * 10) / 10;
          return `Без жертв и +2 ⚖️, но −${dh} 🦌 шкур, −${dw} 🌲 дерева и −75 дер.`;
        },
        disabled: (v) =>
          (v.dueHides != null && stock("hides") + 1e-6 < v.dueHides) ||
          (v.dueWood != null && stock("wood") + 1e-6 < v.dueWood),
        fx: (v) => {
          const dh = v.dueHides != null ? v.dueHides : stock("hides") * 0.7;
          const dw = v.dueWood != null ? v.dueWood : stock("wood") * 0.35;
          addRes("hides", -dh);
          addRes("wood", -dw);
          takeTrees(75);
          S.stability = clamp(S.stability + 2, 0, 100);
          log(
            "people",
            "🔥",
            "Люди выведены из огня целыми, хоть запасы и лес сильно пострадали.",
          );
          D.map = 1;
        },
      },
    ],
  },
  {
    id: "omen_elders",
    w: 2,
    cd: 90,
    cond: () => {
      const r = ruler();
      return r && r.alive && age(r) > 52 && kidsOf(r.id).length === 0;
    },
    title: "Совет старейшин",
    icon: "🕯️",
    wiki: "mechanics:dynasty",
    text: () => "«Виски уже седые, а колыбель всё ещё пуста».",
    ch: [
      {
        t: "Прислушаться",
        h: "Шанс наследника",
        fx: () => {
          S.flags.heirAdvice = 1;
          S.stability = clamp(S.stability + 2, 0, 100);
          log("rod", "🕯️", "Народ одобрил мудрость правителя.");
        },
      },
      {
        t: "Отмахнуться",
        h: "Гордыня",
        fx: () => {
          S.stability = clamp(S.stability - 3, 0, 100);
          log("rod", "🕯️", "Старейшины ушли ни с чем.");
        },
      },
    ],
  },
  {
    id: "contact",
    w: 6,
    cd: 90,
    cond: () => S.stage >= 8 && !S.flags.contacted,
    title: "Первый контакт",
    icon: "👽",
    text: () =>
      "Сигнал пришёл не с земли. Чужой разум предлагает провести границу — или начать войну.",
    ch: [
      {
        t: "Мир между расами",
        h: (v) =>
          `Отношения улучшатся, +${v && v.knGain != null ? v.knGain : Math.round((40 + S.era * 15) * knMult())} 📚`,
        fx: (v) => {
          S.flags.contacted = 1;
          S.world.ents.forEach((e) => {
            if (e.race !== "люди") e.rel = clamp(e.rel + 35, -100, 100);
          });
          const kn =
            (v && v.knGain) != null
              ? v.knGain
              : Math.round((40 + S.era * 15) * knMult());
          S.knowledge += kn;
          log(
            "world",
            "👽",
            `Заключён первый договор между расами (+${kn} 📚).`,
          );
        },
      },
      {
        t: "Война за звёзды",
        h: "Чужие станут врагами",
        fx: () => {
          S.flags.contacted = 1;
          S.world.ents.forEach((e) => {
            if (e.race !== "люди") {
              e.rel = -70;
              e.personality.aggr = 1;
            }
          });
          log("war", "👽", "<b class='bad'>Началась война рас.</b>");
          SFX.war();
        },
      },
    ],
  },
  {
    id: "inspiration",
    w: 3,
    cd: 55,
    cond: () => true,
    title: "Озарение",
    icon: "💡",
    text: () => "Кто-то из соплеменников додумался до нового приёма в деле.",
    ch: [
      {
        t: "Записать открытие",
        h: (v) => {
          const dp =
            v.duePaper != null ? v.duePaper : 1 + Math.floor(S.stage / 2);
          const df = v.dueFlint != null ? v.dueFlint : 2 + S.stage * 2;
          const kn =
            v.knGain != null
              ? v.knGain
              : Math.round((5 + S.era * 4) * knMult());
          return has("paper_t")
            ? stock("paper") >= dp
              ? `−${dp} 📜 бумага · +${kn} 📚 (без опыта)`
              : `Нужна бумага (${dp} 📜)`
            : stock("flint") >= df
              ? `−${df} 🔸 кремень · +${kn} 📚 (без опыта)`
              : `Нужен кремень (${df} 🔸)`;
        },
        disabled: (v) => {
          const dp =
            v.duePaper != null ? v.duePaper : 1 + Math.floor(S.stage / 2);
          const df = v.dueFlint != null ? v.dueFlint : 2 + S.stage * 2;
          return has("paper_t") ? stock("paper") < dp : stock("flint") < df;
        },
        fx: (v) => {
          const dp =
            v.duePaper != null ? v.duePaper : 1 + Math.floor(S.stage / 2);
          const df = v.dueFlint != null ? v.dueFlint : 2 + S.stage * 2;
          if (has("paper_t")) {
            if (stock("paper") < dp) return;
            addRes("paper", -dp);
          } else {
            if (stock("flint") < df) return;
            addRes("flint", -df);
          }
          const kn =
            v.knGain != null
              ? v.knGain
              : Math.round((5 + S.era * 4) * knMult());
          S.knowledge += kn;
          log("tech", "💡", `Догадку запечатлели на будущее (+${kn} 📚).`);
        },
      },
      {
        t: "Опробовать в мастерской",
        h: (v) => {
          const cost =
            v.dueFood != null
              ? v.dueFood
              : Math.max(2, Math.round(popTotal() * 0.25) + S.stage * 2);
          return !alive().some((x) => age(x) >= 12 && x.id !== S.rulerId)
            ? "Нет свободных жителей для обучения"
            : foodUnits() + 1e-6 >= cost
              ? `−${cost} ед. пищи · опыт одному жителю`
              : `Не хватает пищи (нужно ${cost})`;
        },
        disabled: (v) => {
          const cost =
            v.dueFood != null
              ? v.dueFood
              : Math.max(2, Math.round(popTotal() * 0.25) + S.stage * 2);
          return (
            foodUnits() + 1e-6 < cost ||
            !alive().some((x) => age(x) >= 12 && x.id !== S.rulerId)
          );
        },
        fx: (v) => {
          const cost =
            v.dueFood != null
              ? v.dueFood
              : Math.max(2, Math.round(popTotal() * 0.25) + S.stage * 2);
          const cand = alive().filter(
            (x) => age(x) >= 12 && x.id !== S.rulerId,
          );
          if (foodUnits() + 1e-6 < cost || !cand.length) return;
          removeFood(cost);
          const working = cand.filter((x) => x.job);
          const p = pick(working.length ? working : cand);
          let sk = p.job ? JOBS[p.job].sk : "gather";
          while (SKILLS[sk] && SKILLS[sk][2] && p.sk[SKILLS[sk][2]] != null)
            sk = SKILLS[sk][2];
          const cur = p.sk[sk] || 0;
          const gain = cur < 180 ? Math.min(18, 180 - cur) : 6;
          p.sk[sk] = cur + gain;
          log(
            "tech",
            "💡",
            `${esc(p.name)} отточил(а) новый приём (+${Math.round(gain)} опыта в «${SKILLS[sk][0]}»).`,
          );
        },
      },
      {
        t: "Обсудить у костра",
        h: (v) => {
          const kn =
            v.knSmall != null
              ? v.knSmall
              : Math.max(2, Math.round(2 * knMult()));
          return `Без затрат · +${kn} 📚`;
        },
        fx: (v) => {
          const kn =
            v.knSmall != null
              ? v.knSmall
              : Math.max(2, Math.round(2 * knMult()));
          S.knowledge += kn;
          log(
            "tech",
            "💡",
            `Короткий спор у костра оставил крупицу знаний (+${kn} 📚).`,
          );
        },
      },
    ],
  },
  {
    id: "childGrown",
    w: 0,
    cond: () => false,
    title: "Время выбрать дело",
    icon: "🎓",
    wiki: "mechanics:legacy",
    text: (v) => {
      const p = byId(v.pid);
      if (!p || !p.alive)
        return "Подросток скончался, не дождавшись выбора дела.";
      const ranked = rankJobsFor(p);
      const best = ranked[0] || "gather";
      const topSk = Object.keys(p.sk || {})
        .filter((k) => p.sk[k] >= 6)
        .sort((a, b) => p.sk[b] - p.sk[a])
        .slice(0, 3)
        .map((k) => `${SKILLS[k][1]} ${SKILLS[k][0]} (ур. ${lvl(p, k)})`)
        .join(", ");
      const tr = (p.traits || [])
        .map((t) => (TRAITS[t] ? TRAITS[t][0] : t))
        .join(", ");
      const d = p.dyn != null ? S.dyn.find((x) => x.id === p.dyn) : null;
      return `<b>${esc(p.name)}</b> ${p.sex === "f" ? "достигла" : "достиг"} ${age(p)} лет — пора встать приступить делу.${topSk ? `<br><span class="hint">Навыки: ${topSk}</span>` : ""}${tr ? `<br><span class="hint">Черты: ${tr}${d ? ` · род: <span style="color:${d.color}">${esc(d.name)}</span>` : ""}</span>` : ""}<br><span class="ok">Рекомендовано: ${JOBS[best].i} ${JOBS[best].n}</span>`;
    },
    extraHtml: (v) => {
      const p = byId(v.pid);
      if (!p || !p.alive) return "";
      const ranked = rankJobsFor(p);
      const opts = ranked
        .map((j, idx) => {
          const lv = jlvl(p, j);
          const rec = idx === 0 ? " ★ (рекомендуется)" : "";
          return `<option value="${j}" ${idx === 0 ? "selected" : ""}>${JOBS[j].i} ${JOBS[j].n}${lv > 0 ? ` — ур. ${lv}` : ""}${rec}</option>`;
        })
        .join("");
      return `<div style="margin:8px 0 10px"><select id="decJobSel" style="max-width:100%;width:100%">${opts}</select></div>`;
    },
    ch: [
      {
        t: "✓ Назначить выбранную",
        cond: (v) => {
          const p = byId(v.pid);
          return !!(p && p.alive);
        },
        h: "Направить подростка на выбранное в списке занятие",
        fx: (v) => {
          const p = byId(v.pid);
          if (!p || !p.alive) return;
          const best = bestJobFor(p);
          const picked =
            v.pickedJob && JOBS[v.pickedJob] && jobReady(v.pickedJob).ok
              ? v.pickedJob
              : best;
          p.job = picked;
          p.pendingJobPick = false;
          p.mentorName = null;
          log(
            "people",
            JOBS[picked].i,
            `<b>${esc(p.name)}</b> ${p.sex === "f" ? "приступила" : "приступил"} к делу: <b>${JOBS[picked].n}</b>.`,
          );
          D.people = 1;
        },
      },
      {
        t: "⏳ Оставить без дела",
        cond: (v) => {
          const p = byId(v.pid);
          return !!(p && p.alive);
        },
        h: (v) => {
          const p = byId(v.pid);
          return p &&
            typeof isPlayerControlled === "function" &&
            !isPlayerControlled(p)
            ? "Подросток другого рода: его род сам выберет дело позже"
            : "Назначить позже во вкладке «Народ»";
        },
        fx: (v) => {
          const p = byId(v.pid);
          if (!p || !p.alive) return;
          p.pendingJobPick = false;
          log(
            "people",
            "💤",
            `<b>${esc(p.name)}</b> пока ${p.sex === "f" ? "оставлена" : "оставлен"} без постоянного дела.`,
          );
          D.people = 1;
        },
      },
      {
        t: "🤖 Назначать автоматически",
        cond: (v) => {
          const p = byId(v.pid);
          return !!(p && p.alive);
        },
        h: "Отдать лучшее дело сейчас и включить автовыбор для будущих детей",
        fx: (v) => {
          const p = byId(v.pid);
          if (!p || !p.alive) return;
          if (typeof ensureAutoCfg === "function") ensureAutoCfg(S);
          S.autoCfg.master = true;
          S.autoCfg.autoChildJob = true;
          if (typeof saveGamePrefs === "function") saveGamePrefs();
          const best = bestJobFor(p);
          p.job = best;
          p.pendingJobPick = false;
          p.mentorName = null;
          alive().forEach((q) => {
            if (q.pendingJobPick && !q.job) {
              q.pendingJobPick = false;
              q.job = bestJobFor(q);
            }
          });
          log(
            "people",
            JOBS[best].i,
            `<b>${esc(p.name)}</b> ${p.sex === "f" ? "направлена" : "направлен"} к делу: <b>${JOBS[best].n}</b> (включён автовыбор).`,
          );
          toast("Автовыбор профессий детям включён", "info", "🤖");
          D.people = 1;
        },
      },
      {
        t: "Помянуть у костра",
        cond: (v) => {
          const p = byId(v.pid);
          return !p || !p.alive;
        },
        h: "Ребёнок не дожил до выбора дела",
        fx: () => {},
      },
    ],
  },
  {
    id: "defeat",
    w: 0,
    cond: () => false,
    title: "Поражение",
    icon: "🏳️",
    wiki: "mechanics:war",
    text: (v) => `Войска державы ${esc(v.en)} теснят ваши отряды.`,
    ch: [
      {
        t: "Отдать дань за мир",
        h: (v) => {
          if (v.canTribute === false)
            return "Склад пуст и нечем откупиться — остаётся стоять насмерть";
          const df =
            v.dueFood != null
              ? v.dueFood
              : Math.max(20 + S.stage * 15, Math.round(foodUnits() * 0.2));
          const parts = [];
          if (df > 0) parts.push(`−${df} ед. пищи`);
          if (v.dueMats && Object.keys(v.dueMats).length)
            parts.push("−15% материалов");
          if (v.takeLand) parts.push("−1 погран. земля");
          const stabLoss = v.hasFood === false ? 8 : 6;
          return `${parts.join(", ")} · перемирие, +15 к отн. (не ниже −10), −${stabLoss} ⚖️`;
        },
        disabled: (v) => {
          if (v.canTribute === false) return true;
          if (
            v.dueFood != null &&
            v.dueFood > 0 &&
            foodUnits() + 1e-6 < v.dueFood
          )
            return true;
          if (v.dueMats)
            for (const k in v.dueMats)
              if (stock(k) + 1e-6 < v.dueMats[k]) return true;
          return false;
        },
        fx: (v) => {
          if (v.canTribute === false) return;
          const beforeFood = foodUnits();
          if (v.dueFood != null) {
            if (v.dueFood > 0) removeFood(Math.min(foodUnits(), v.dueFood));
          } else {
            removeFood(
              Math.min(
                foodUnits(),
                Math.max(20 + S.stage * 15, foodUnits() * 0.2),
              ),
            );
          }
          const paidFood = Math.max(0, beforeFood - foodUnits());
          if (v.dueMats) {
            for (const k in v.dueMats) addRes(k, -v.dueMats[k]);
          } else {
            for (const k in S.res)
              if (RES[k] && RES[k][2] !== "food") addRes(k, -stock(k) * 0.15);
          }
          const e = S.world.ents.find((x) => x.id === v.eid);
          if (v.takeLand && S.map && Array.isArray(S.map.tiles)) {
            const outer = S.map.tiles
              .filter(
                (t) =>
                  t.owned &&
                  (Math.abs(t.x - S.map.cx) > 1 ||
                    Math.abs(t.y - S.map.cy) > 1),
              )
              .sort((a, b) =>
                e
                  ? Math.hypot(a.x - e.mx, a.y - e.my) -
                    Math.hypot(b.x - e.mx, b.y - e.my)
                  : 0,
              );
            if (outer.length) {
              outer[0].owned = false;
              rebuildTerritory();
              D.map = 1;
            }
          }
          if (e) {
            e.status = "scouted";
            e.truceUntil = S.tick + 24;
            e.food += paidFood;
            e.rel = clamp(Math.max(-10, e.rel + 15), -100, 100);
            e.leads = false;
            e.defeatWarned = false;
            S.warScore[e.id] = 0;
          }
          S.stability = clamp(
            S.stability - (v.hasFood === false ? 8 : 6),
            0,
            100,
          );
          log(
            "war",
            "🏳️",
            `Держава <b>${esc(v.en)}</b> приняла тяжёлую дань${v.takeLand ? " и пограничную землю" : ""}, отведя войско. Заключён мир.`,
          );
        },
      },
      {
        t: "Стоять насмерть",
        h: "Потери бойцов, ранения воинов, вражда углубляется (−6 ⚖️)",
        fx: (v) => {
          S.stability = clamp(S.stability - 6, 0, 100);
          S.flags.lastCombat = S.tick;
          const e = S.world.ents.find((x) => x.id === v.eid);
          if (e) {
            e.rel = clamp(e.rel - 15, -100, 100);
            e.mil *= 1.1;
          }
          if ((S.jobs.warrior || 0) > 0) {
            S.jobs.warrior--;
            if (S.demo.a > 0) S.demo.a--;
            S.stats.deaths++;
          } else if (S.demo.a > 0) {
            S.demo.a--;
            S.stats.deaths++;
          }
          namedWorkers("warrior").forEach((p) => {
            p.health = clamp(p.health - (16 + irnd(20)), 0, 100);
            if (p.health <= 0)
              killPerson(
                p,
                p.sex === "f"
                  ? "пала в ожесточённом бою"
                  : "пал в ожесточённом бою",
              );
          });
          log(
            "war",
            "🛡️",
            "«Ни пяди родной земли!» Защитники понесли потери, но не сдались.",
          );
          SFX.war();
        },
      },
    ],
  },
];

function wolfRaidStock(minLoss = 5, maxLoss = 10, protectTools = false) {
  const basePool = [
    "hides",
    "leather",
    "berries",
    "fish",
    "grain",
    "flour",
    "bread",
    "cheese",
    "herbs",
    "fiber",
    "sticks",
    "cord",
  ];
  const toolPool = ["basket", "net", "trap", "clothes", "axe", "spear"];
  const pool = (protectTools ? basePool : basePool.concat(toolPool)).filter(
    (k) => Math.floor(stock(k)) >= 1,
  );
  if (!pool.length) return [];
  let left = minLoss + irnd(maxLoss - minLoss + 1);
  const lost = {};
  let guard = 0;
  while (left > 0 && pool.length && guard++ < 24) {
    const idx = irnd(pool.length);
    const k = pool[idx];
    const have = Math.floor(stock(k));
    if (have <= 0) {
      pool.splice(idx, 1);
      continue;
    }
    const take = Math.min(have, left, 2 + irnd(4));
    addRes(k, -take);
    lost[k] = (lost[k] || 0) + take;
    left -= take;
    if (Math.floor(stock(k)) < 1) pool.splice(idx, 1);
  }
  return Object.entries(lost).map(
    ([k, v]) => `${RES[k][1]} ${RES[k][0]} ×${v}`,
  );
}

function wolfInflictInjury(shielded = false, note = "") {
  let candidates = alive().filter((p) => age(p) >= 12);
  if (!candidates.length) candidates = alive();
  if (!candidates.length) return;
  const nonRuler = candidates.filter((p) => p.id !== S.rulerId);
  const victim = pick(nonRuler.length && chance(0.75) ? nonRuler : candidates);
  let dmg = 25 + irnd(21); // 25..45
  if (shielded) dmg = Math.max(10, Math.round(dmg * 0.5));
  const prevHp = victim.health;
  victim.health = Math.max(5, Math.round(prevHp - dmg)); // защита от мгновенной смерти
  const actualDmg = Math.max(1, Math.round(prevHp - victim.health));
  log(
    "people",
    "🐺",
    `${note ? note + " " : ""}<b>${esc(victim.name)}</b> ${victim.sex === "f" ? "получила" : "получил"} рану от волков (−${actualDmg} ❤️).`,
  );
  triggerEventById("wolfInjury", { pid: victim.id, dmg: actualDmg });
}

export {
  EVENTS,
};
