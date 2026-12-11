// browser_check.js — проверка, что игра в "браузере" не сломана правками
// под тесты (safe-export блоками, моками и т.д.).
//
// Запуск из КОРНЯ проекта (рядом с index.html и папкой js/):
//   node browser_check.js
//
// Что делает:
//   1) читает index.html, выкидывает внешние <link> (шрифты, css — JSDOM их не грузит);
//   2) заменяет каждый <script src="js/X.js"></script> на инлайн <script>...</script>
//      с реальным кодом файла — чтобы JSDOM с runScripts:'dangerously' исполнил
//      их точно как браузер, не пытаясь грузить по http://localhost/;
//   3) в хуке beforeParse мокает AudioContext, requestAnimationFrame, matchMedia,
//      canvas.getContext — всё, что JSDOM не реализует из коробки;
//   4) после загрузки проверяет:
//      - typeof module === 'undefined' (safe-export блоки ДОЛЖНЫ пропускаться
//        в браузере — иначе игра сломана);
//      - все ключевые функции и данные доступны как глобальные (function-декларации
//        через window.<name>, const/let через window.eval — потому что в браузере
//        const на верхнем уровне <script> не становится свойством window);
//      - mulberry32(42) детерминирована;
//      - knMultAI({pop:250}) === 3;
//      - newGame() отрабатывает без ошибок, S.map/S.lands/T/S.rulerId/
//        S.world.ents/S.rngSeed заполняются.

// **Назначение.** Проверить, что safe-export блоки вида
// `if (typeof module !== 'undefined') { ... }` в `js/*.js` корректно
// пропускаются в браузере (где `module` не определён), и что после правок
// под тесты игра в браузере всё ещё стартует.

// Возвращает код 0 (всё ОК) или 1 (что-то сломано). Удобно ставить в CI.
// Пояснение от меня: CI - это обычный воркфлоу на гитхабе (пока не заморчаивайся)

const { JSDOM } = require("jsdom");
const fs = require("fs");
const path = require("path");

// Папка с index.html — та же, где лежит этот скрипт.
const root = __dirname;
let html = fs.readFileSync(path.join(root, "index.html"), "utf8");
// Убираем внешние CDN-ссылки (шрифты, css) — JSDOM не сможет их грузить.
html = html.replace(/<link[^>]*>/g, "");
// Заменяем <script src="js/X.js"></script> на инлайн.
html = html.replace(
  /<script src="js\/([a-zA-Z0-9_.-]+\.js)"><\/script>/g,
  (_, name) => {
    const code = fs.readFileSync(path.join(root, "js", name), "utf8");
    return `<script>\n${code}\n</script>`;
  },
);

const dom = new JSDOM(html, {
  runScripts: "dangerously",
  url: "http://localhost/",
  pretendToBeVisual: true,
  beforeParse(win) {
    // Мокаем ДО того, как скрипты начнут исполняться.
    class FakeAudioContext {
      constructor() {
        this.sampleRate = 44100;
        this.currentTime = 0;
        this.state = "running";
        this.destination = {};
      }
      createGain() {
        return {
          gain: {
            value: 0,
            setValueAtTime() {},
            linearRampToValueAtTime() {},
            exponentialRampToValueAtTime() {},
          },
          connect() {},
        };
      }
      createBiquadFilter() {
        return {
          type: "",
          frequency: { value: 0 },
          Q: { value: 0 },
          connect() {},
        };
      }
      createOscillator() {
        return {
          type: "",
          frequency: {
            value: 0,
            setValueAtTime() {},
            exponentialRampToValueAtTime() {},
          },
          connect() {},
          start() {},
          stop() {},
        };
      }
      createBufferSource() {
        return {
          buffer: null,
          loop: false,
          connect() {},
          start() {},
          stop() {},
        };
      }
      createBuffer() {
        return {
          getChannelData() {
            return new Float32Array(8);
          },
        };
      }
      resume() {
        return Promise.resolve();
      }
    }
    win.AudioContext = FakeAudioContext;
    win.webkitAudioContext = FakeAudioContext;
    win.requestAnimationFrame = (cb) => setTimeout(() => cb(Date.now()), 16);
    win.cancelAnimationFrame = (id) => clearTimeout(id);
    Object.defineProperty(win, "innerWidth", {
      value: 1280,
      configurable: true,
    });
    Object.defineProperty(win, "innerHeight", {
      value: 720,
      configurable: true,
    });
    win.matchMedia = () => ({
      matches: false,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
    });
    // Canvas getContext — JSDOM по умолчанию бросает "Not implemented".
    win.HTMLCanvasElement.prototype.getContext = () => ({
      clearRect() {},
      fillRect() {},
      beginPath() {},
      arc() {},
      fill() {},
      setTransform() {},
      save() {},
      restore() {},
      translate() {},
      scale() {},
      rotate() {},
      drawImage() {},
      fillText() {},
      measureText: () => ({ width: 0 }),
      createLinearGradient: () => ({ addColorStop() {} }),
      createRadialGradient: () => ({ addColorStop() {} }),
    });
  },
});

setTimeout(() => {
  const w = dom.window;
  let ok = true;
  // В браузере const/let на верхнем уровне <script> НЕ становятся свойствами window
  // (в отличие от function-деклараций). Поэтому проверяем доступность через
  // eval в глобальном контексте, а не через w.<name>.
  const evalGlobal = (expr) => {
    try {
      return w.eval(expr);
    } catch (e) {
      return undefined;
    }
  };
  const isDef = (v) => typeof v !== "undefined";
  const checks = [
    [
      'typeof module === "undefined" (safe-export блок пропущён)',
      typeof w.module === "undefined",
    ],
    ["RES defined (global lexical)", isDef(evalGlobal("RES"))],
    ["ANIMALS defined", isDef(evalGlobal("ANIMALS"))],
    ["FISH defined", isDef(evalGlobal("FISH"))],
    ["XENOFISH defined", isDef(evalGlobal("XENOFISH"))],
    ["MAP_SCALE defined", isDef(evalGlobal("MAP_SCALE"))],
    ["T === null before newGame (lexical let)", evalGlobal("T") === null],
    ["jobReady defined", typeof w.jobReady === "function"],
    ["skillMult defined", isDef(evalGlobal("skillMult"))],
    ["knMultAI defined", typeof w.knMultAI === "function"],
    ["autoWorldTick defined", typeof w.autoWorldTick === "function"],
    ["toggleAmbassador defined", typeof w.toggleAmbassador === "function"],
    [
      "WIKI has no NaN in articles",
      (() => {
        const W = evalGlobal("WIKI");
        if (!W) return false;
        for (const c of Object.values(W))
          for (const a of Object.values(c.articles))
            if (/\bNaN\b/.test(a.body)) return false;
        return true;
      })(),
    ],
    ["pickTribeSpot defined", typeof w.pickTribeSpot === "function"],
    ["biomeOf defined", typeof w.biomeOf === "function"],
    ["mulberry32 defined", typeof w.mulberry32 === "function"],
    ["setRng defined", typeof w.setRng === "function"],
    ["newGame defined", typeof w.newGame === "function"],
    ["knMultAI({pop:250}) === 3", w.knMultAI && w.knMultAI({ pop: 250 }) === 3],
    [
      "mulberry32(42)() === mulberry32(42)() (детерминизм)",
      w.mulberry32 && w.mulberry32(42)() === w.mulberry32(42)(),
    ],
  ];
  for (const [name, cond] of checks) {
    const pass = !!cond;
    if (!pass) ok = false;
    console.log(`${pass ? "OK " : "FAIL"}  ${name}`);
  }

  // Пробуем newGame() — DOM уже весь на месте из настоящего index.html.
  try {
    const inName = w.document.getElementById("inName");
    const inSet = w.document.getElementById("inSet");
    if (inName) inName.value = "Тестер";
    if (inSet) inSet.value = "Тест-поселение";
    w.newGame();
    // S — это let в main.js, не становится свойством window. Читаем через eval.
    const S = evalGlobal("S");
    const T = evalGlobal("T");
    const post = [
      ["S is object after newGame", typeof S === "object" && S !== null],
      [
        "S.map populated (genMap worked)",
        S && S.map && typeof S.map.size === "number",
      ],
      ["S.lands is array", S && Array.isArray(S.lands)],
      [
        "T populated (rebuildTerritory worked)",
        T && typeof T.trees === "number",
      ],
      ["S.rulerId set", S && S.rulerId != null],
      [
        "S.world.ents has neighbors (genRegion worked)",
        S && S.world.ents && S.world.ents.length > 0,
      ],
      ["S.rngSeed set (seeded RNG)", S && typeof S.rngSeed === "number"],
      [
        "autoWorldTick runs cleanly",
        (() => {
          w.autoWorldTick(true);
          return true;
        })(),
      ],
    ];
    for (const [name, cond] of post) {
      const pass = !!cond;
      if (!pass) ok = false;
      console.log(`${pass ? "OK " : "FAIL"}  ${name}`);
    }
  } catch (e) {
    ok = false;
    console.log("FAIL  newGame() threw:", e.message);
    console.log(e.stack && e.stack.split("\n").slice(0, 5).join("\n"));
  }

  console.log(ok ? "\n=== Браузер НЕ сломан ===" : "\n=== Браузер сломан ===");
  process.exit(ok ? 0 : 1);
}, 500);
