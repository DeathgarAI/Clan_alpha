/* economy/index.js — сборка экономики (план «Переезд на ES», раздел 3):
 * единая точка импорта для остальных модулей игры. Домены описаны в 5.1.
 * Порядок сезонных тиков регистрируется здесь же (раздел 4.2 плана,
 * реестр в economy/core.js). */
export {
  autoCraftTick, craftLeatherBatch, craftSupportStats, execCraftPlan, jobForRecipe, leatherScraperChance, planCostCraft, planCraft, planMaxCraft,
} from "./craft.js";
export {
  estFishYield, estHuntYield, farmerFertilizerReq, farmerFertilizerShare, planNeedJobs,
} from "./food.js";
export {
  applySpoilage, constructCoeff, consume, minerYields, produce, toolMult,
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
