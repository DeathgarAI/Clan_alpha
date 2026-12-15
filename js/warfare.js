"use strict";
/* ============================ ВОЕННОЕ ДЕЛО И СНАРЯЖЕНИЕ АРМИИ ============================ */

function armyEquipmentBreakdown(warriorsCount = 0) {
  const count = Math.max(0, Math.floor(Number(warriorsCount) || 0));
  if (count <= 0) {
    return {
      count: 0,
      musket: 0,
      steelsword: 0,
      bronzesword: 0,
      spear: 0,
      unarmed: 0,
      powderReq: 0,
      powderRatio: 1,
      musketBonus: 2.2,
      weaponMult: 1,
      summary: "Без оружия",
      summaryShort: "без ор.",
    };
  }

  let rem = count;
  const musketsInStock = typeof stock === "function" ? stock("musket") : 0;
  const musket = Math.min(rem, musketsInStock);
  rem -= musket;

  const steelInStock = typeof stock === "function" ? stock("steelsword") : 0;
  const steelsword = Math.min(rem, steelInStock);
  rem -= steelsword;

  const bronzeInStock = typeof stock === "function" ? stock("bronzesword") : 0;
  const bronzesword = Math.min(rem, bronzeInStock);
  rem -= bronzesword;

  const spearInStock = typeof stock === "function" ? stock("spear") : 0;
  const spear = Math.min(rem, spearInStock);
  rem -= spear;

  const unarmed = rem;

  const powderReq = musket * 0.25;
  const powderInStock = typeof stock === "function" ? stock("powder") : 0;
  const powderRatio =
    powderReq > 0 ? clamp(powderInStock / powderReq, 0, 1) : 1;
  const musketBonus = musket > 0 ? 0.7 + 1.5 * powderRatio : 2.2;

  const totalBonus =
    musket * musketBonus + steelsword * 1.4 + bronzesword * 0.7 + spear * 0.25;
  const weaponMult = 1 + totalBonus / count;

  const parts = [];
  if (musket > 0) {
    const pwTag =
      powderRatio < 1 ? ` (${Math.round(powderRatio * 100)}% 💥)` : "";
    parts.push(`${musket} 🔫${pwTag}`);
  }
  if (steelsword > 0) parts.push(`${steelsword} ⚔️`);
  if (bronzesword > 0) parts.push(`${bronzesword} 🗡️`);
  if (spear > 0) parts.push(`${spear} 🔱`);
  if (unarmed > 0) parts.push(`${unarmed} без ор.`);

  return {
    count,
    musket,
    steelsword,
    bronzesword,
    spear,
    unarmed,
    powderReq,
    powderRatio,
    musketBonus,
    weaponMult,
    summary: parts.join(" + ") || "Без оружия",
    summaryShort: parts.join(" "),
  };
}

function calculateMilitaryPower() {
  if (typeof S === "undefined" || !S) return 0;
  const w =
    typeof workersOf === "function"
      ? workersOf("warrior")
      : { count: 0, avg: 0 };
  if (w.count === 0) return 0;
  let p = w.count * (typeof skillMult === "function" ? skillMult(w.avg) : 1);
  const eq = armyEquipmentBreakdown(w.count);
  p *= eq.weaponMult;

  if (typeof has === "function") {
    if (has("chariot")) p *= 1.2;
    if (has("siege")) p *= 1.2;
    if (has("aviation")) p *= 1.3;
  }
  p *= 0.7 + ((S.stability || 0) / 100) * 0.5;
  const r = typeof ruler === "function" ? ruler() : null;
  if (r && r.traits && r.traits.includes("wrath")) p *= 1.1;
  if ((S.hunger || 0) > 0) p *= S.hunger > 1 ? 0.45 : 0.65;
  if (S.flags && S.flags.armyUnpaid) p *= 0.75;
  if (S.world && Array.isArray(S.world.ents)) {
    S.world.ents.forEach((e) => {
      if (e.status === "vassal") p += (e.mil || 0) * 0.25;
    });
  }
  return p;
}

function spendBattlePowder(customMuskets = null) {
  if (typeof S === "undefined" || !S) return 0;
  if (!S.flags) S.flags = {};
  const wc = typeof workersOf === "function" ? workersOf("warrior").count : 0;
  const eq = armyEquipmentBreakdown(wc);
  const mCount = customMuskets != null ? customMuskets : eq.musket;
  if (mCount <= 0) {
    S.flags.powderOutWarned = false;
    return 0;
  }
  const req = mCount * 0.25;
  const available = typeof stock === "function" ? stock("powder") : 0;
  const spent = Math.min(available, req);
  if (spent > 0 && typeof addRes === "function") {
    addRes("powder", -spent);
  }
  if (!S.trend) S.trend = {};
  if (!S.trend.upkeep) S.trend.upkeep = {};
  S.trend.upkeep.powder = (S.trend.upkeep.powder || 0) + spent;

  if (spent < req && !S.flags.powderOutWarned) {
    S.flags.powderOutWarned = true;
    if (typeof log === "function") {
      log(
        "war",
        "💥",
        "<b class='warn'>Не хватает пороха для мушкетов!</b> Воины перешли в штыковой рукопашный бой (+70% мощи вместо +220%).",
      );
    }
  } else if (spent >= req) {
    S.flags.powderOutWarned = false;
  }
  return spent;
}

if (typeof module !== "undefined" && module.exports) {
  Object.assign(globalThis, {
    armyEquipmentBreakdown,
    calculateMilitaryPower,
    spendBattlePowder,
  });
  module.exports = {
    armyEquipmentBreakdown,
    calculateMilitaryPower,
    spendBattlePowder,
  };
}
