// debug_balance.js — отладочный скрипт для теста "hard: больше смертей, чем soft".
//
// Запуск из КОРНЯ проекта:
//   node debug_balance.js
//
// Что делает:
//   1) поднимает то же тестовое окружение, что и vitest (через
//      scripts/headless.mjs: JSDOM + загрузка игры), хелперы берёт прямым
//      импортом из test/helpers.js;
//   2) прогоняет 200 тиков на нескольких сидах для каждой сложности (soft/hard);
//   3) печатает сравнительную таблицу: для каждого сида — число смертей/рождений,
//      была ли игра окончена (gameOver), выполняется ли assertion
//      deathsHard >= deathsSoft.
//
// Зачем понадобилось:
//   Тест "баланс сложностей > hard: больше смертей, чем soft" с исходным
//   seed=13 падал. Этот скрипт показал почему: на hard при seed=13 игра
//   заканчивалась game over ("Народ вымер") очень рано — задолго до того, как
//   успевало набраться столько же смертей, сколько soft накапливал за полный
//   прогон в 200 тиков. На seed=2024 обе сложности доживают до конца, и
//   более высокая смертность hard (DIFF.hard.mort=1.5 vs soft.mort=0.55)
//   успевает проявиться — тогда assertion проходит.
//
// Можно использовать как шаблон для расследования подобных хрупких тестов:
//   меняешь seed-ы, число тиков, сравниваемые метрики — и видишь, где баланс
//   ломается и почему.

// **Назначение.** Расследовать хрупкий тест
// «баланс сложностей > hard: больше смертей, чем soft». Тест гоняет 200
// тиков на одном сиде для `soft` и `hard` и проверяет
// `deathsHard >= deathsSoft`. С исходным `seed=13` это падало — скрипт
// помог понять почему.

// Безголовый загрузчик игры (JSDOM + тестовое окружение + загрузка игры).
// Хелперы и игровые модули — динамическим import'ом ПОСЛЕ него: в графе есть
// module-level доступ к DOM, а после headless модули уже в кэше.
await import("./scripts/headless.mjs");
const { newGameForTests, tickLogicOnly } = await import("./test/helpers.js");
const util = await import("./js/util.js");
const { popTotal } = util;
const state = await import("./js/state.js");
const { alive } = state;

function run(diff, seed, ticks) {
  newGameForTests({ seed, diff });
  const S = state.S; // текущее состояние (newGameForTests → setS); тики его мутируют
  for (let i = 0; i < ticks; i++) tickLogicOnly();
  return {
    diff,
    seed,
    deaths: S.stats.deaths,
    births: S.stats.births,
    pop: popTotal(),
    aliveCount: alive().length,
    hunger: S.hunger,
    knowledge: S.knowledge,
    tick: S.tick,
    gameOver: S.gameOver ? S.gameOver.reason : null,
  };
}

const ticks = 200;
// Для командной строки:
//   node debug_balance.js              → 50 сидов (0..49)
//   node debug_balance.js 100          → 100 сидов (0..99)
//   node debug_balance.js 100 200      → 100 сидов начиная с 200 (200..299)
const N = parseInt(process.argv[2]) || 50;
const startSeed = parseInt(process.argv[3]) || 0;
const seeds = Array.from({ length: N }, (_, i) => i + startSeed);

// Накопители для агрегатов
const hardDeaths = [],
  softDeaths = [];
const hardRates = [],
  softRates = [];
let hardSurvived = 0,
  softSurvived = 0;
let hardGEsoft = 0; // сколько сидов raw deaths hard >= soft
let hardRateGEsoft = 0; // сколько сидов rate hard >= soft (per-tick)

console.log(
  "Сравнение soft vs hard за " +
    ticks +
    " тиков, " +
    N +
    " сидов (0.." +
    (N - 1) +
    ")",
);
console.log("─".repeat(95));
console.log(
  "seed  hard(d/b/rate/GO)            soft(d/b/rate/GO)            raw   rate",
);
console.log("─".repeat(95));

for (let idx = 0; idx < seeds.length; idx++) {
  const seed = seeds[idx];
  const hard = run("hard", seed, ticks);
  const soft = run("soft", seed, ticks);
  const hardRate = hard.deaths / Math.max(1, hard.tick); // смертей на дожитый тик
  const softRate = soft.deaths / Math.max(1, soft.tick);

  hardDeaths.push(hard.deaths);
  softDeaths.push(soft.deaths);
  hardRates.push(hardRate);
  softRates.push(softRate);
  if (!hard.gameOver) hardSurvived++;
  if (!soft.gameOver) softSurvived++;
  if (hard.deaths >= soft.deaths) hardGEsoft++;
  if (hardRate >= softRate) hardRateGEsoft++;

  if (idx < 10) {
    // печать только первых 10 строк, дальше — агрегаты
    const fmt = (r) =>
      `${String(r.deaths).padStart(2)}/${String(r.births).padStart(2)}/` +
      `${(r.deaths / Math.max(1, r.tick)).toFixed(3)}/` +
      `${r.gameOver ? "GO@" + r.tick : "ok"}`;
    const raw = hard.deaths >= soft.deaths ? "PASS" : "FAIL";
    const rate = hardRate >= softRate ? "PASS" : "FAIL";
    console.log(
      String(seed).padEnd(5) +
        "hard(" +
        fmt(hard).padEnd(26) +
        ")  " +
        "soft(" +
        fmt(soft).padEnd(26) +
        ")  " +
        raw.padEnd(5) +
        rate,
    );
  }
}
if (N > 10)
  console.log("  ... (ещё " + (N - 10) + " сидов, см. агрегаты ниже)");

console.log("─".repeat(95));

const avg = (a) => (a.reduce((s, v) => s + v, 0) / a.length).toFixed(3);
const med = (a) => {
  const s = [...a].sort((x, y) => x - y);
  return s[Math.floor(s.length / 2)].toFixed(3);
};

console.log("\n=== Агрегаты по " + N + " сидам ===");
console.log(
  "Hard: avg deaths=" +
    avg(hardDeaths) +
    ", median=" +
    med(hardDeaths) +
    ", avg rate=" +
    avg(hardRates) +
    " death/tick, survived " +
    hardSurvived +
    "/" +
    N,
);
console.log(
  "Soft: avg deaths=" +
    avg(softDeaths) +
    ", median=" +
    med(softDeaths) +
    ", avg rate=" +
    avg(softRates) +
    " death/tick, survived " +
    softSurvived +
    "/" +
    N,
);
console.log(
  "\nraw  hard.deaths >= soft.deaths:   " +
    hardGEsoft +
    "/" +
    N +
    " сидов (" +
    ((100 * hardGEsoft) / N).toFixed(0) +
    "%)",
);
console.log(
  "rate hard.death/tick >= soft:      " +
    hardRateGEsoft +
    "/" +
    N +
    " сидов (" +
    ((100 * hardRateGEsoft) / N).toFixed(0) +
    "%)",
);

console.log("\nВывод:");
console.log(
  "- raw deaths: hard в среднем " +
    avg(hardDeaths) +
    " vs soft " +
    avg(softDeaths) +
    ".",
);
console.log(
  "- per-tick rate: hard " +
    avg(hardRates) +
    " vs soft " +
    avg(softRates) +
    " — сравнение,",
);
console.log("  не зависящее от того, на каком тике наступил game over.");
console.log(
  "- hard выживает " +
    hardSurvived +
    "/" +
    N +
    " прогонов, soft " +
    softSurvived +
    "/" +
    N +
    ".",
);
console.log(
  "- Если rate hard >= soft в большинстве сидов — баланс смертности работает.",
);
console.log(
  "  Если raw часто FAIL, а rate PASS — проблема в раннем game over,",
);
console.log(
  "  а не в смертности. Тогда тест «hard: больше смертей» надо менять на",
);
console.log(
  "  «hard: больше смертности на тик» или «hard: меньше выживаемость».",
);
