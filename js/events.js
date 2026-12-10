"use strict";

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
  const victim = pick(
    nonRuler.length && chance(0.75) ? nonRuler : candidates,
  );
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

const EVENTS = [
  {
    id: "wanderers",
    w: 5,
    cd: 20,
    cond: () => popTotal() < 40 && S.tick > 16,
    title: "Странники у костра",
    icon: "👣",
    wiki: "mechanics:food",
    text: () => "Из тумана выходит горстка путников — люди без рода и племени.",
    ch: [
      {
        t: "Принять",
        h: "+2–3 взрослых",
        fx: () => {
          const n = 2 + irnd(2);
          S.demo.a += n;
          S.stability = clamp(S.stability + 3, 0, 100);
          log(
            "people",
            "👣",
            `К вашему костру присоединились странники (${n} чел.).`,
          );
        },
      },
      {
        t: "Прогнать",
        h: "−согласие",
        fx: () => {
          S.stability = clamp(S.stability - 3, 0, 100);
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
        h: "Появится супруг(а)",
        fx: () => {
          const r = ruler();
          const nm = pick(r.sex === "m" ? NAMES_F : NAMES_M);
          const sp = newPerson({
            name: nm,
            sex: r.sex === "m" ? "f" : "m",
            age: 17 + irnd(6),
            sk: { craft: 30, gather: 25 },
            traits: ["kind"],
            dyn: r.dyn,
          });
          sp.spouse = r.id;
          r.spouse = sp.id;
          S.world.ents.forEach((e) => (e.rel = clamp(e.rel + 5, -100, 100)));
          log("rod", "💞", `Свадьба: ${esc(nm)}.`);
          SFX.birth();
        },
      },
      {
        t: "Не до того",
        h: "Род под угрозой",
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
      return r && r.alive && age(r) > 30;
    },
    title: "Хворь правителя",
    icon: "🤒",
    text: () => {
      const r = ruler();
      return `${esc(r.name)} ${r.sex === "f" ? "слегла" : "слёг"} с сильным жаром.`;
    },
    ch: [
      {
        t: "Лечить травами",
        h: "Проверка целителей",
        fx: () => {
          const r = ruler();
          const h = workersOf("healer");
          if (
            h.avg > 3 ||
            chance(0.5 + (r.traits.includes("lucky") ? 0.1 : 0))
          ) {
            r.health = clamp(r.health + 10, 0, 100);
            addRes("herbs", -Math.min(3, stock("herbs")));
            log("rod", "🌿", "Травы поставили правителя на ноги.");
          } else {
            r.health -= 30;
            if (r.health <= 0)
              killPerson(
                r,
                r.sex === "f" ? "угасла от болезни" : "угас от болезни",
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
        t: "Урезать пайки",
        h: "−согласие",
        fx: () => {
          S.stability = clamp(S.stability - 4, 0, 100);
          log("people", "❄️", "Впроголодь, зато все живы.");
        },
      },
      {
        t: "Отправить охотников",
        h: "Добыча мяса, но и риск травмы в мороз",
        fx: () => {
          let got = 0,
            misses = 0;
          for (let i = 0; i < 4; i++) {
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
    cond: () => S.era < 4,
    title: "Волчья стая",
    icon: "🐺",
    text: () =>
      stock("meat") >= 8
        ? "Голодные волки кружат у хижин."
        : "Голодные волки кружат у хижин, а мяса для откупа в запасах нет.",
    ch: [
      {
        t: "Отогнать от логова",
        h: () =>
          workersOf("warrior").count > 0
            ? "Шанс отбить без потерь (выше с отрядом и копьями)"
            : "Нет воинов — высокий риск потерь!",
        fx: () => {
          const wc = workersOf("warrior").count;
          if (wc > 0) {
            const winP = clamp(
              0.45 +
                wc * 0.15 +
                (stock("spear") >= 1 ? 0.1 : 0) +
                (has("dog") ? 0.1 : 0),
              0.5,
              0.92,
            );
            if (chance(winP)) {
              const rd = rulingDyn();
              if (rd) rd.rep = clamp(rd.rep + 2, 0, 200);
              S.stability = clamp(S.stability + 2, 0, 100);
              namedWorkers("warrior").forEach(
                (p) => (p.sk.war = (p.sk.war || 0) + 4),
              );
              log("war", "🐺", "Воины отогнали волчью стаю.");
            } else {
              namedWorkers("warrior").forEach(
                (p) => (p.sk.war = (p.sk.war || 0) + 2),
              );
              S.stability = clamp(S.stability - 3, 0, 100);
              wolfInflictInjury(
                stock("spear") >= 1 || bcount("walls") > 0,
                "Воины не удержали стаю, и звери прорвались:",
              );
            }
          } else if (S.demo.c > 0) {
            S.demo.c = Math.max(0, S.demo.c - 1);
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
        h: () =>
          stock("meat") >= 8 ? "−8 🍖 мяса" : "Нет мяса (нужно 8 🍖)",
        disabled: () => stock("meat") < 8,
        fx: () => {
          if (stock("meat") < 8) return;
          addRes("meat", -8);
          log("people", "🐺", "Стая отступила, получив добычу.");
        },
      },
      {
        t: "Отгонять факелами и палками",
        cond: () => stock("meat") < 8,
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
            const lost = wolfRaidStock(5, 10, shielded);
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
      if (!p || !p.alive) return "Раненый не дождался помощи.";
      return `Волки тяжело ранили <b>${esc(p.name)}</b> (−${v.dmg} ❤️, осталось ${Math.round(p.health)}/100). Без помощи рана может воспалиться.`;
    },
    ch: [
      {
        t: "Лечить у целителя с травами",
        h: () => {
          const h = workersOf("healer");
          if (h.count === 0) return "Нет назначенного целителя";
          if (stock("herbs") < 2) return "Не хватает трав (нужно 2 🌿)";
          const pct = Math.round(
            clamp(0.45 + h.avg * 0.08 + (has("medicine") ? 0.25 : 0), 0.45, 0.95) *
              100,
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
          namedWorkers("healer").forEach(
            (hl) => (hl.sk.heal = (hl.sk.heal || 0) + 15),
          );
          if (chance(pSuccess)) {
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
        cond: () => stock("cloth") >= 1 || stock("fiber") >= 2,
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
    ],
  },
  {
    id: "comet",
    w: 2,
    cd: 60,
    cond: () => true,
    title: "Комета",
    icon: "☄️",
    text: () => "Хвостатая звезда перечеркнула ночное небо.",
    ch: [
      {
        t: "Записать знамение",
        h: "+знания",
        fx: () => {
          S.knowledge += 8 + S.era * 3;
          log("tech", "☄️", "Знамение запечатлено для потомков.");
        },
      },
      {
        t: "Благословение",
        h: "+согласие",
        fx: () => {
          S.stability = clamp(S.stability + 6, 0, 100);
          log("rod", "☄️", "Народ принял знак с ликованием.");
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
          T.cells.forEach((c) => {
            c.min.flint = (c.min.flint || 0) + 40;
          });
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
      "Разведчики нашли воду за границей владений: озеро, полное рыбы. До него полдня пути, но берег принадлежит соседям.",
    ch: [
      {
        t: "Занять берег",
        h: "−согласие, рыбалка открыта",
        fx: () => {
          const m = S.map;
          let best = null;
          for (let i = 0; i < 300; i++) {
            const t = pick(m.tiles);
            if (t.water && !t.owned) {
              best = t;
              break;
            }
          }
          if (best) {
            claimRadius(best.x, best.y, 0);
            rebuildTerritory();
            S.stability = clamp(S.stability - 3, 0, 100);
            log(
              "world",
              "💧",
              "<b class='inf'>Берег занят.</b> Рыболовство открыто.",
            );
            SFX.splash();
            D.map = 1;
          } else toast("Воды рядом не нашлось", "warn");
        },
      },
      {
        t: "Не ссориться с соседями",
        h: "Ничего",
        fx: () => {
          log("world", "🚶", "Берег оставили чужому племени.");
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
        t: "Рассудить",
        h: "Проверка правления",
        fx: () => {
          const r = ruler();
          if ((r && lvl(r, "rule") > 4) || chance(0.6)) {
            S.stability = clamp(S.stability + 4, 0, 100);
            log("rod", "⚖️", "Спор рассудили по справедливости.");
          } else {
            S.stability = clamp(S.stability - 3, 0, 100);
            log("rod", "🗯️", "После спора остался неприятный осадок.");
          }
        },
      },
      {
        t: "Наказать обоих",
        h: "Страх",
        fx: () => {
          S.stability = clamp(S.stability + 1, 0, 100);
          log("rod", "🗯️", "Воцарилась тишина — настороженная и глухая.");
        },
      },
    ],
  },
  {
    id: "grumble",
    w: 8,
    cd: 30,
    cond: () => S.stability < 35 && S.unrest < 2,
    title: "Ропот",
    icon: "😠",
    wiki: "mechanics:stability",
    text: () => "Недовольство ползёт по хижинам.",
    ch: [
      {
        t: "Раздать запасы",
        h: "−25% пищи",
        fx: () => {
          FOOD_ORDER.forEach((f) => addRes(f, -stock(f) * 0.25));
          S.stability = clamp(S.stability + 12, 0, 100);
          S.unrest = 0;
          log("rod", "🍖", "Народ накормлен, и ропот утих.");
        },
      },
      {
        t: "Подавить силой",
        h: "Риск бунта",
        fx: () => {
          S.unrest++;
          S.stability = clamp(S.stability - 3, 0, 100);
          log("rod", "😠", "Ропот временно задавлен.");
          if (S.unrest >= 2) triggerEventById("rebellion", {});
        },
      },
    ],
  },
  {
    id: "rebellion",
    w: 10,
    cd: 10,
    cond: () => S.stability < 25 && S.unrest >= 2,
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
        h: "Войско против толпы",
        fx: () => {
          if (militaryPower() >= popTotal() * 0.35) {
            S.stability = 42;
            S.unrest = 0;
            S.demo.a = Math.max(0, S.demo.a - 2);
            namedWorkers("warrior").forEach(
              (p) => (p.sk.war = (p.sk.war || 0) + 15),
            );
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
        h: "−30% запасов",
        fx: () => {
          FOOD_ORDER.forEach((f) => addRes(f, -stock(f) * 0.3));
          for (const k in S.res)
            if (RES[k] && RES[k][2] !== "food") addRes(k, -stock(k) * 0.15);
          S.stability = 45;
          S.unrest = 0;
          log("rod", "🤝", "Заключён худой мир с толпой.");
        },
      },
      {
        t: "Казнить зачинщика",
        h: "Смерть жителя",
        fx: () => {
          const v = pick(
            alive().filter((p) => p.id !== S.rulerId && age(p) >= 16),
          );
          if (v)
            killPerson(
              v,
              v.sex === "f" ? "казнена как зачинщица" : "казнён как зачинщик",
            );
          S.stability = 36;
          S.unrest = 0;
          log("rod", "⚰️", "Народ притих.");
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
        t: "Обменять (15 пищи)",
        h: "+материал",
        fx: () => {
          if (foodUnits() < 15) {
            toast("Не хватает пищи", "warn");
            return;
          }
          removeFood(15);
          addRes(S.era >= 3 ? "ironOre" : "tinOre", 6);
          S.knowledge += 3;
          log("world", "🧳", "Торговец ушёл, оставив ценную руду.");
        },
      },
      {
        t: "Расспросить о дорогах",
        h: "+знания",
        fx: () => {
          S.knowledge += 6;
          log(
            "world",
            "🧳",
            "Хранители записали рассказы о далёких реках и морях.",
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
        t: "Принять",
        h: "+население",
        fx: () => {
          const n = 3 + irnd(4) + S.stage * 2;
          S.demo.a += n;
          FOOD_ORDER.forEach((f) => addRes(f, -stock(f) * 0.2));
          log("people", "🏚️", `Беженцы приняты у ваших костров (+${n} чел.).`);
        },
      },
      {
        t: "Закрыть границы",
        h: "−согласие",
        fx: () => {
          S.stability = clamp(S.stability - 2, 0, 100);
          log("people", "🏚️", "Беженцы побрели дальше вдоль реки.");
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
        h: "Строители спасают",
        fx: () => {
          if (workersOf("builder").count > 0 || bcount("field") > 1) {
            addRes("grain", 4);
            log("people", "🏜️", "Воду удалось отыскать в глубине земли.");
          } else {
            addRes("grain", -stock("grain") * 0.4);
            addRes("berries", -stock("berries") * 0.3);
            log("people", "🏜️", "Засуха забрала часть урожая.");
          }
        },
      },
      {
        t: "Молить о дожде",
        h: "Воля случая",
        fx: () => {
          if (chance(0.5)) {
            addRes("grain", 5);
            log("people", "🌧️", "Долгожданный дождь напоил поля.");
          } else {
            addRes("grain", -stock("grain") * 0.35);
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
        t: "Устроить пир (20 пищи)",
        h: "+согласие",
        fx: () => {
          if (foodUnits() < 20) {
            toast("Не хватает пищи", "warn");
            return;
          }
          removeFood(20);
          S.stability = clamp(S.stability + 10, 0, 100);
          const rd = rulingDyn();
          if (rd) rd.rep += 5;
          log("rod", "🎉", "Пир гремел до самого рассвета.");
        },
      },
      {
        t: "Сберечь припасы",
        h: "Бережливость",
        fx: () => {
          log("rod", "🌙", "Пир решили отложить ради запаса на будущее.");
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
    cd: 60,
    cond: () => {
      const r = ruler();
      return (
        r && r.alive && kidsOf(r.id).filter((k) => age(k) >= 16).length >= 2
      );
    },
    title: "Соперники крови",
    icon: "👥",
    text: () => {
      const ks = kidsOf(ruler().id).filter((k) => age(k) >= 16);
      return `${esc(ks[0].name)} и ${esc(ks[1].name)} спорят о праве на власть.`;
    },
    ch: [
      {
        t: "Назвать старшего",
        h: "Обида младшего",
        fx: () => {
          S.stability = clamp(S.stability + 3, 0, 100);
          const ks = kidsOf(ruler().id).filter((k) => age(k) >= 16);
          if (ks[1] && !ks[1].traits.includes("wrath"))
            ks[1].traits.push("wrath");
          log("rod", "👑", "Младший затаил обиду.");
        },
      },
      {
        t: "Пусть решит дело",
        h: "Оба крепнут",
        fx: () => {
          kidsOf(ruler().id)
            .filter((k) => age(k) >= 16)
            .forEach((k) => {
              for (const sk in k.sk) k.sk[sk] += 20;
            });
          S.stability = clamp(S.stability - 2, 0, 100);
          log("rod", "⚒️", "Пусть дела покажут, кто достойнее.");
        },
      },
    ],
  },
  {
    id: "plague",
    w: 2,
    cd: 80,
    cond: () => S.era >= 2 && popTotal() > 15,
    title: "Мор",
    icon: "☠️",
    wiki: "mechanics:food",
    text: () => "Чёрная хворь пришла по дальним тропам.",
    ch: [
      {
        t: "Карантин и травы",
        h: "Проверка целителей",
        fx: () => {
          const h = workersOf("healer");
          if (h.avg >= 4 || has("medicine")) {
            S.demo.a = Math.max(0, S.demo.a - 1);
            log("people", "🌿", "Целителям удалось остановить мор.");
          } else {
            const d = 2 + irnd(3) + Math.floor(S.demo.a * 0.06);
            S.demo.a = Math.max(0, S.demo.a - d);
            S.stability = clamp(S.stability - 8, 0, 100);
            log("people", "☠️", `Мор унёс жизни людей (${d} чел.).`);
          }
        },
      },
      {
        t: "Жечь очаги",
        h: "Жестоко",
        fx: () => {
          S.demo.a = Math.max(0, S.demo.a - 1);
          S.stability = clamp(S.stability - 4, 0, 100);
          addRes("hides", -stock("hides") * 0.3);
          log("people", "🔥", "Мор отступил перед огнём.");
        },
      },
    ],
  },
  {
    id: "goldvein",
    w: 2,
    cd: 60,
    cond: () => has("mining"),
    title: "Богатая жила",
    icon: "⛏️",
    text: () => "Руда в породе залегает густо, как мёд.",
    ch: [
      {
        t: "Расширить добычу",
        h: "+руда в угодьях",
        fx: () => {
          T.cells.forEach((c) => {
            if (c.min.stone) {
              c.min.copperOre = (c.min.copperOre || 0) + 60;
              if (has("iron_t")) c.min.ironOre = (c.min.ironOre || 0) + 60;
            }
          });
          rebuildTerritory();
          addRes("copperOre", 8);
          log("people", "⛏️", "Шахтёры с песней разрабатывают новую жилу.");
          D.map = 1;
        },
      },
    ],
  },
  {
    id: "fire",
    w: 2,
    cd: 70,
    cond: () => popTotal() > 6,
    title: "Пожар",
    icon: "🔥",
    text: () => "Огонь, что согревал и кормил племя, вырвался из-под контроля.",
    ch: [
      {
        t: "Тушить всем миром",
        h: "Потери малы",
        fx: () => {
          addRes("hides", -stock("hides") * 0.4);
          takeTrees(20);
          log("people", "🔥", "Пожар удалось отбить общими силами.");
          D.map = 1;
        },
      },
      {
        t: "Спасать людей",
        h: "Запасы и лес горят",
        fx: () => {
          addRes("hides", -stock("hides") * 0.8);
          addRes("wood", -stock("wood") * 0.4);
          takeTrees(90);
          S.stability = clamp(S.stability - 3, 0, 100);
          log("people", "🔥", "Люди спасены, но лес превратился в пепел.");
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
        h: "Отношения улучшатся",
        fx: () => {
          S.flags.contacted = 1;
          S.world.ents.forEach((e) => {
            if (e.race !== "люди") e.rel = clamp(e.rel + 35, -100, 100);
          });
          S.knowledge += 40;
          log("world", "👽", "Заключён первый договор между расами.");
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
    w: 4,
    cd: 25,
    cond: () => true,
    title: "Озарение",
    icon: "💡",
    text: () => "Кто-то из соплеменников сделал то, чего прежде не умел никто.",
    ch: [
      {
        t: "Закрепить открытие",
        h: "+знания, +опыт",
        fx: () => {
          S.knowledge += 5 + S.era * 4;
          const p = pick(
            alive().filter((x) => age(x) >= 12 && x.id !== S.rulerId),
          );
          if (p) {
            const sk = p.job ? JOBS[p.job].sk : "gather";
            p.sk[sk] = (p.sk[sk] || 0) + 30;
          }
          log("tech", "💡", "Случайное озарение стало прочным знанием.");
        },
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
        h: "−25% пищи, перемирие",
        fx: (v) => {
          FOOD_ORDER.forEach((f) => addRes(f, -stock(f) * 0.25));
          const e = S.world.ents.find((x) => x.id === v.eid);
          if (e) {
            e.status = "scouted";
            e.rel = clamp(e.rel - 15, -100, 100);
            e.leads = false;
          }
          S.stability = clamp(S.stability - 6, 0, 100);
          log("war", "🏳️", "Мир куплен ценой гордости.");
        },
      },
      {
        t: "Стоять насмерть",
        h: "Война продолжается",
        fx: () => {
          S.stability = clamp(S.stability - 4, 0, 100);
          log("war", "🛡️", "«Ни пяди родной земли!»");
        },
      },
    ],
  },
];
function triggerEventById(eid, vars) {
  const ev = EVENTS.find((e) => e.id === eid);
  if (!ev) return;
  S.pendingDecision = { eid, vars };
  renderDecision();
  SFX.event();
}
function maybeEvent() {
  if (S.pendingDecision || S.gameOver || S.succession) return;
  S.eventCd--;
  if (S.eventCd > 0) return;
  S.eventCd = (S.diff === "soft" ? 10 : 7) + irnd(8);
  const pool = EVENTS.filter(
    (e) =>
      e.w > 0 &&
      e.cond() &&
      !(S.regenUsed[e.id] && S.tick - S.regenUsed[e.id] < e.cd),
  );
  if (!pool.length) return;
  let tot = 0;
  pool.forEach((e) => (tot += e.w));
  let roll = rnd() * tot;
  for (const e of pool) {
    roll -= e.w;
    if (roll <= 0) {
      S.regenUsed[e.id] = S.tick;
      triggerEventById(e.id, {});
      return;
    }
  }
}
function resolveChoice(i) {
  const pd = S.pendingDecision;
  if (!pd) return;
  const ev = EVENTS.find((e) => e.id === pd.eid);
  if (!ev || !ev.ch[i]) return;
  const vars = pd.vars || {};
  if (ev.ch[i].disabled && ev.ch[i].disabled(vars)) return;
  S.pendingDecision = null;
  $("decision").innerHTML = "";
  ev.ch[i].fx(vars);
  rebuildTerritory();
  markAll();
  renderAll();
}
/* === БЕЗОПАСНЫЙ ЭКСПОРТ ДЛЯ VITEST (в браузере module не определён, блок пропускается) === */
/* === НЕ УДАЛЯТЬ, НУЖНО ДЛЯ ТЕСТИРОВАНИЯ === */
if (typeof module !== "undefined" && module.exports) {
  Object.assign(globalThis, {
    EVENTS,
    triggerEventById,
    maybeEvent,
    resolveChoice,
  });
  module.exports = { EVENTS, triggerEventById, maybeEvent, resolveChoice };
}
