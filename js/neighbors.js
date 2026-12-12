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

function autoWorldTick(newYear) {
  if (!S || !S.world || !Array.isArray(S.world.ents)) return;
  if (!S.autoCfg || !S.autoCfg.master) return;

  // 1. Служба разведки (по 1 неизвестному племени в год при запасе еды)
  if (newYear && typeof isAutoOn === "function" && isAutoOn("autoScout")) {
    const target = S.world.ents.find((e) => e.status === "wild");
    if (target) {
      const cost = scoutCost();
      const safeFood = Math.max(cost + 10, (S.trend.need || popTotal()) * 2.5);
      if (foodUnits() >= safeFood) {
        removeFood(cost);
        target.status = "scouted";
        S.knowledge += 2;
        log(
          "world",
          "🧭",
          `Служба разведки: открыт народ <b>${esc(target.name)}</b> (жителей: ${fmt(target.pop)}).`,
        );
        D.world = 1;
        D.map = 1;
      }
    }
  }

  // 2. Послы (раз в год, сближение с отмеченными соседями до отношений 65)
  if (newYear && typeof isAutoOn === "function" && isAutoOn("autoDiplomacy")) {
    const validTarget = (e) =>
      e &&
      e.status !== "wild" &&
      e.status !== "war" &&
      !["conquered", "assimilated", "vassal"].includes(e.status);

    if (Array.isArray(S.autoCfg.ambassadors)) {
      const remaining = [];
      for (const id of S.autoCfg.ambassadors) {
        const ent = S.world.ents.find((x) => x.id === id);
        if (validTarget(ent)) {
          remaining.push(id);
        } else if (ent) {
          const reason = ["conquered", "assimilated", "vassal"].includes(
            ent.status,
          )
            ? "земли присоединены"
            : ent.status === "war"
              ? "началась война"
              : "цель недоступна";
          log(
            "world",
            "🕊️",
            `Посол отозван: народ <b>${esc(ent.name)}</b> (${reason}).`,
          );
          D.world = 1;
        }
      }
      S.autoCfg.ambassadors = remaining;
    }

    let targets = [];
    if (S.autoCfg.ambassadors && S.autoCfg.ambassadors.length > 0) {
      targets = S.autoCfg.ambassadors
        .map((id) => S.world.ents.find((x) => x.id === id))
        .filter(validTarget);
    } else {
      const best = S.world.ents
        .filter((e) => validTarget(e) && e.rel < 65)
        .sort((a, b) => b.rel - a.rel)[0];
      if (best) targets = [best];
    }

    let sent = 0;
    for (const e of targets) {
      if (sent >= 2) break;
      if (e.status === "scouted" && e.rel >= 0) {
        e.status = "trade";
        log("world", "🤝", `Послы открыли торговлю: <b>${esc(e.name)}</b>.`);
        D.world = 1;
        D.map = 1;
      }
      if (e.rel < 65) {
        const cost = 10 + S.stage * 5;
        const safeFood = Math.max(cost * 2, (S.trend.need || popTotal()) * 4);
        if (foodUnits() < safeFood) break;
        removeFood(cost);
        e.rel = clamp(e.rel + 8, -100, 100);
        sent++;
        log(
          "world",
          "🕊️",
          `Послы укрепили отношения с народом <b>${esc(e.name)}</b> (${Math.round(e.rel)}).`,
        );
        D.world = 1;
      }
    }
  }
  // 3. Авто-умиротворение вассалов и покорённых при просадке отношений (< 30)
  if (typeof isAutoOn === "function" && isAutoOn("autoPacify")) {
    const giftCost = 10 + S.stage * 5;
    const minKeep = Math.max(0, Number(S.autoCfg.autoPacifyMinFood) || 0);
    const r = ruler();
    const dipB = r && r.alive ? Math.round(lvl(r, "dip") * 0.35) : 0;
    const charmB =
      r && r.alive && r.traits && r.traits.includes("charming") ? 3 : 0;
    const targets = S.world.ents
      .filter((e) => ["vassal", "conquered"].includes(e.status) && e.rel < 30)
      .sort((a, b) => a.rel - b.rel);
    let sentPacify = 0;
    for (const e of targets) {
      if (sentPacify >= 2) break;
      if (foodUnits() - giftCost < minKeep) break;
      removeFood(giftCost);
      e.rel = clamp(e.rel + 8 + dipB + charmB, -100, 100);
      sentPacify++;
      log(
        "world",
        "🎁",
        `Авто-умиротворение: отправлены дары в <b>${esc(e.name)}</b> (отн. ${Math.round(e.rel)}).`,
      );
      D.world = 1;
    }
  }
}

/* === БЕЗОПАСНЫЙ ЭКСПОРТ ДЛЯ VITEST (в браузере module не определён, блок пропускается) === */
/* === НЕ УДАЛЯТЬ, НУЖНО ДЛЯ ТЕСТИРОВАНИЯ === */
if (typeof module !== "undefined" && module.exports) {
  Object.assign(globalThis, {
    toggleAmbassador,
    autoWorldTick,
  });
  module.exports = {
    toggleAmbassador,
    autoWorldTick,
  };
}
