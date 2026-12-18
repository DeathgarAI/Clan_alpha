"use strict";
/* economy/tools.js — износ инструментов (план «Переезд на ES», 5.1,
 * задача № 4): выделено из economy.js. toolWearTick вызывается из
 * produce() при каждом сезоне добычи. */
import {
  S, addRes, foodUnits, stock,
} from "../state.js";
import {
  chance,
} from "../core/rng.js";
import {
  effBcount, workersOf,
} from "../util.js";
import {
  entAccess,
} from "../map.js";

import {
  craftSupportStats,
} from "./craft.js";

function toolWearTick(s, heat) {
  const cs = craftSupportStats();
  const wearMult = 1 - cs.wearSave;
  let fieldFixes = cs.count;
  const wear = (id, prob) => {
    if (stock(id) >= 1 && prob > 0 && chance(Math.min(0.9, prob * wearMult))) {
      if (fieldFixes > 0 && (stock("bone") >= 1 || stock("sticks") >= 2)) {
        fieldFixes--;
        addRes(stock("bone") >= 1 ? "bone" : "sticks", -1);
        return;
      }
      addRes(id, -1);
    }
  };
  const axeUsers = workersOf("wood").count + workersOf("knap").count;
  if (axeUsers > 0) {
    wear("axe", 0.02 * Math.min(axeUsers, stock("axe")));
    wear("bronzetool", 0.01 * Math.min(axeUsers, stock("bronzetool") * 2));
  }
  const hunters = workersOf("hunt").count;
  if (hunters > 0) wear("spear", 0.03 * Math.min(hunters, stock("spear")));
  const fishers = workersOf("fish").count;
  if (fishers > 0) wear("net", 0.03 * Math.min(fishers, stock("net")));
  const farmers = workersOf("farmer").count;
  if (farmers > 0) wear("plow", 0.015 * Math.min(farmers, stock("plow")));
  const sailors = workersOf("sailor").count;
  if (sailors > 0) wear("sail", 0.015 * Math.min(sailors, stock("sail")));
  const spyUsers =
    workersOf("scientist").count +
    sailors +
    (S.world && Array.isArray(S.world.ents)
      ? S.world.ents.filter((e) => e.status === "trade" || e.status === "union")
          .length
      : 0);
  if (spyUsers > 0 && stock("spyglass") >= 1) {
    wear("spyglass", 0.012 * Math.min(3, stock("spyglass")));
  }
  if (stock("trap") >= 1) wear("trap", 0.02 * Math.min(6, stock("trap")));
  if (
    stock("raft") >= 1 &&
    stock("sail") < 1 &&
    effBcount("port") < 1 &&
    S.world &&
    Array.isArray(S.world.ents) &&
    typeof entAccess === "function"
  ) {
    const waterRoutes = S.world.ents.filter((e) => {
      if (e.status !== "trade" && e.status !== "union") return false;
      const m = entAccess(e).mode;
      return m === "river" || m === "sea";
    }).length;
    if (waterRoutes > 0) wear("raft", 0.015 * Math.min(3, waterRoutes));
  }
  if (foodUnits() > 0) {
    wear("basket", 0.008 * Math.min(4, stock("basket")));
    wear("pot", 0.004 * Math.min(4, stock("pot")));
  }
  if (heat > 1 && workersOf("warrior").count > 0) {
    const wc = workersOf("warrior").count;
    for (const wId of ["musket", "steelsword", "bronzesword", "spear"]) {
      if (stock(wId) >= 1) {
        wear(wId, 0.03 * Math.min(wc, stock(wId)));
        break;
      }
    }
    wear("armor", 0.02 * Math.min(wc, stock("armor")));
  }
}
export {
  toolWearTick,
};
