/* economy/index.js — сборка экономики (план «Переезд на ES», раздел 3):
 * единая точка импорта для остальных модулей игры. Домены описаны в 5.1.
 * Порядок сезонных тиков привязывается здесь же (раздел 4.2 плана,
 * реестр и фазы — в economy/core.js). */
import {
  consume, produce, registerSeasonTick, registerSubTick, runSeasonTicks, runSubTicks,
} from "./core.js";
import {
  autoCraftTick,
} from "./craft.js";
import {
  autoHousingTick, buildSubTick, buildTick,
} from "./build.js";
import {
  autoWorkersTick,
} from "./workers.js";
import {
  upkeepTick,
} from "./upkeep.js";

/* === Регистрация сезонных тиков (план 4.2) ===
 * Порядок ИСПОЛНЕНИЯ задаётся списками фаз SEASON_PHASES в economy/core.js
 * и не зависит от порядка этих вызовов. Привязка имён к функциям — здесь. */
registerSeasonTick("autoWorkersTick", autoWorkersTick);
registerSeasonTick("upkeepTick", upkeepTick);
registerSeasonTick("produce", produce);
registerSeasonTick("consume", consume);
registerSeasonTick("autoCraftTick", autoCraftTick);
registerSeasonTick("buildTick", buildTick);
registerSeasonTick("autoHousingTick", autoHousingTick);
registerSubTick("buildSubTick", buildSubTick);

export {
  autoCraftTick, craftLeatherBatch, craftSupportStats, execCraftPlan, jobForRecipe, leatherScraperChance, planCostCraft, planCraft, planMaxCraft,
} from "./craft.js";
export {
  estFishYield, estHuntYield, farmerFertilizerReq, farmerFertilizerShare, planNeedJobs,
} from "./food.js";
export {
  applySpoilage, constructCoeff, consume, minerYields, produce, runSeasonTicks, runSubTicks, toolMult,
} from "./core.js";
export {
  autoWorkersTick, enforceJobLocks,
} from "./workers.js";
export {
  toolWearTick,
} from "./tools.js";
export {
  autoHousingTick, buildSpeedNow, buildSubTick, buildTick, completeBuildHead, moveBuildQueue,
} from "./build.js";
export {
  canDemolishBuilding, canSalvageItem, demolishBuilding, demolishRefund, getUpkeepYearRecipe, maxDemolishCount, repairAllBuildings, salvageExcessCount, salvageItem, upkeepTick,
} from "./upkeep.js";
